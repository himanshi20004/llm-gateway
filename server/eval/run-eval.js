// Evaluation harness: proves cost-vs-quality routing and measures cache threshold trade-offs.
// Usage:
//   node eval/run-eval.js            # human-readable report
//   node eval/run-eval.js --json     # machine-readable JSON
import { ROUTING_EVAL, CACHE_EVAL_PAIRS } from './dataset.js';
import { heuristicScore, blend, tierFromScore } from '../src/core/classifier.js';
import { knnScore, EXEMPLARS } from '../src/core/knn.js';
import { localEmbed, cosine } from '../src/core/embeddings.js';
import { CATALOG, tierRank, cost, estTokens } from '../src/config/catalog.js';

// Real published per-1M-token prices (USD) for comparison alongside notional catalog prices.
const PUBLISHED_PRICES = {
  cheap: CATALOG['openai:gpt-4o-mini'],     // $0.15 in / $0.60 out
  mid: CATALOG['openai:gpt-4o'],            // $2.50 in / $10.00 out
  premium: CATALOG['anthropic:claude-opus-5-5'], // $5.00 in / $25.00 out
};
const NOTIONAL_PRICES = {
  cheap: CATALOG['groq:cheap'],             // $0.10 in / $0.40 out (notional)
  mid: CATALOG['groq:mid'],                 // $1.00 in / $4.00 out (notional)
  premium: CATALOG['groq:premium'],         // $5.00 in / $20.00 out (notional)
};

const bank = EXEMPLARS.map((e) => ({ ...e, vec: localEmbed(e.text) }));

function scorePrompt(prompt) {
  const msgs = [{ role: 'user', content: prompt }];
  const h = heuristicScore(msgs, { maxTokens: 1024 });
  const k = knnScore(localEmbed(prompt), bank);
  const { score, reasons } = blend(h, k);
  return { score, reasons, inTok: estTokens(msgs) };
}

function evalRouter(chooseTier, priceTable) {
  let capable = 0;
  let exact = 0;
  let totalCost = 0;
  let premiumCost = 0;

  for (const item of ROUTING_EVAL) {
    const chosen = chooseTier(item);
    const inTok = estTokens([{ role: 'user', content: item.prompt }]);
    if (tierRank(chosen) >= tierRank(item.minTier)) capable++;
    if (chosen === item.minTier) exact++;
    totalCost += cost(priceTable[chosen], inTok, item.estOutTok);
    premiumCost += cost(priceTable.premium, inTok, item.estOutTok);
  }

  const n = ROUTING_EVAL.length;
  return {
    capablePct: Number(((capable / n) * 100).toFixed(1)),
    exactPct: Number(((exact / n) * 100).toFixed(1)),
    costUsd: Number((totalCost / 1e6).toFixed(6)),
    premiumUsd: Number((premiumCost / 1e6).toFixed(6)),
    savedPct: Number((((premiumCost - totalCost) / premiumCost) * 100).toFixed(1)),
  };
}

// Deterministic pseudo-random baseline (fixed seed for reproducibility)
let seed = 42;
const nextRand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const randomTiers = ROUTING_EVAL.map(() => ['cheap', 'mid', 'premium'][Math.floor(nextRand() * 3)]);

const scored = ROUTING_EVAL.map((item) => ({ item, ...scorePrompt(item.prompt) }));

// 1. Compare Auto vs Premium-only vs Random across both price tables
const strategies = {
  auto_notional: evalRouter((_, i) => tierFromScore(scored[ROUTING_EVAL.indexOf(_)].score), NOTIONAL_PRICES),
  premium_notional: evalRouter(() => 'premium', NOTIONAL_PRICES),
  random_notional: evalRouter((item) => randomTiers[ROUTING_EVAL.indexOf(item)], NOTIONAL_PRICES),
  auto_published: evalRouter((item) => tierFromScore(scored[ROUTING_EVAL.indexOf(item)].score), PUBLISHED_PRICES),
  premium_published: evalRouter(() => 'premium', PUBLISHED_PRICES),
  random_published: evalRouter((item) => randomTiers[ROUTING_EVAL.indexOf(item)], PUBLISHED_PRICES),
};

// 2. Sweep THRESHOLDS to plot quality-retained vs cost-saved curve
const thresholdSweep = [];
for (const cheap of [0.20, 0.28, 0.32, 0.38, 0.45]) {
  for (const mid of [0.50, 0.58, 0.62, 0.68, 0.75]) {
    if (cheap >= mid) continue;
    const r = evalRouter((item) => tierFromScore(scored[ROUTING_EVAL.indexOf(item)].score, { cheap, mid }), NOTIONAL_PRICES);
    const pub = evalRouter((item) => tierFromScore(scored[ROUTING_EVAL.indexOf(item)].score, { cheap, mid }), PUBLISHED_PRICES);
    thresholdSweep.push({
      cheap,
      mid,
      capablePct: r.capablePct,
      exactPct: r.exactPct,
      savedNotionalPct: r.savedPct,
      savedPublishedPct: pub.savedPct,
    });
  }
}

// 3. Sweep CACHE_THRESHOLD on local hashing embedder
const pairSims = CACHE_EVAL_PAIRS.map((p) => ({
  ...p,
  sim: cosine(localEmbed(p.a), localEmbed(p.b)),
}));

const cacheSweep = [0.80, 0.85, 0.90, 0.92, 0.95, 0.97, 0.99].map((th) => {
  const pos = pairSims.filter((p) => p.sameIntent);
  const neg = pairSims.filter((p) => !p.sameIntent);
  const tp = pos.filter((p) => p.sim >= th).length;
  const fp = neg.filter((p) => p.sim >= th).length;
  const nearDupHit = pos.filter((p) => p.kind === 'near_dup' && p.sim >= th).length;
  const paraHit = pos.filter((p) => p.kind === 'paraphrase' && p.sim >= th).length;
  return {
    threshold: th,
    hitRatePct: Number(((tp / pos.length) * 100).toFixed(1)),
    nearDupPct: Number(((nearDupHit / 8) * 100).toFixed(1)),
    paraphrasePct: Number(((paraHit / 8) * 100).toFixed(1)),
    falsePositivePct: Number(((fp / neg.length) * 100).toFixed(1)),
    fpCount: fp,
  };
});

// Misrouted breakdown for transparency
const underProvisioned = scored
  .filter(({ item, score }) => tierRank(tierFromScore(score)) < tierRank(item.minTier))
  .map(({ item, score, reasons }) => ({ id: item.id, minTier: item.minTier, got: tierFromScore(score), score: Number(score.toFixed(3)), reasons }));

const report = { datasetSize: ROUTING_EVAL.length, cachePairs: CACHE_EVAL_PAIRS.length, strategies, thresholdSweep, cacheSweep, underProvisioned };

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`\n=== Routing Evaluation (${ROUTING_EVAL.length} prompts: 10 cheap, 10 mid, 10 premium) ===`);
  console.table({
    'Auto (Notional)': strategies.auto_notional,
    'Random (Notional)': strategies.random_notional,
    'Premium (Notional)': strategies.premium_notional,
    'Auto (Published)': strategies.auto_published,
    'Random (Published)': strategies.random_published,
    'Premium (Published)': strategies.premium_published,
  });

  console.log('\n=== THRESHOLDS Sweep (Quality Retained vs Cost Saved) ===');
  console.table(thresholdSweep);

  console.log('\n=== Under-provisioned Prompts at Default Thresholds (0.32 / 0.62) ===');
  console.table(underProvisioned);

  console.log('\n=== Cache Threshold Sweep (Local Hashing Embedder, 24 pairs) ===');
  console.table(cacheSweep);
}
