import { getBreakers } from '../core/breaker.js';

// Dependency-free Prometheus text format (0.0.4) exporter.
const reqCounts = new Map();
const costMicros = new Map();
const piiCounts = new Map();
let savedMicrosTotal = 0;
let hedgedWinsTotal = 0;

const TTFT_BUCKETS = [100, 250, 500, 1000, 2500, 5000];
const ttftCounts = new Array(TTFT_BUCKETS.length + 1).fill(0);
let ttftSum = 0;
let ttftCount = 0;

const inc = (map, key, val = 1) => map.set(key, (map.get(key) ?? 0) + val);
const esc = (v) => String(v ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');

export function recordRequest({ tier, cache, status, ttftMs, costMicros: cost = 0, baselineMicros = 0, hedged = false, piiTypes = [] }) {
  inc(reqCounts, `tier="${esc(tier)}",cache="${esc(cache)}",status="${esc(status)}"`);
  if (cost > 0) inc(costMicros, `tier="${esc(tier)}"`, cost);
  if (baselineMicros > cost) savedMicrosTotal += baselineMicros - cost;
  if (hedged && status === 'ok') hedgedWinsTotal++;
  for (const t of piiTypes) inc(piiCounts, `type="${esc(t)}"`);

  if (typeof ttftMs === 'number' && Number.isFinite(ttftMs)) {
    ttftSum += ttftMs;
    ttftCount++;
    let placed = false;
    for (let i = 0; i < TTFT_BUCKETS.length; i++) {
      if (ttftMs <= TTFT_BUCKETS[i]) { ttftCounts[i]++; placed = true; break; }
    }
    if (!placed) ttftCounts[TTFT_BUCKETS.length]++;
  }
}

export function renderPrometheus() {
  const lines = [
    '# HELP llmgw_requests_total Total gateway requests by tier, cache status, and outcome',
    '# TYPE llmgw_requests_total counter',
  ];
  for (const [labels, v] of reqCounts) lines.push(`llmgw_requests_total{${labels}} ${v}`);

  lines.push('# HELP llmgw_cost_micros_total Total billed micro-USD by tier', '# TYPE llmgw_cost_micros_total counter');
  for (const [labels, v] of costMicros) lines.push(`llmgw_cost_micros_total{${labels}} ${v}`);

  lines.push('# HELP llmgw_saved_micros_total Total micro-USD saved vs all-premium baseline', '# TYPE llmgw_saved_micros_total counter', `llmgw_saved_micros_total ${savedMicrosTotal}`);
  lines.push('# HELP llmgw_hedged_wins_total Requests served via hedged backup attempt', '# TYPE llmgw_hedged_wins_total counter', `llmgw_hedged_wins_total ${hedgedWinsTotal}`);

  lines.push('# HELP llmgw_pii_redactions_total PII entities redacted before LLM egress', '# TYPE llmgw_pii_redactions_total counter');
  for (const [labels, v] of piiCounts) lines.push(`llmgw_pii_redactions_total{${labels}} ${v}`);

  lines.push('# HELP llmgw_ttft_ms Time to first token histogram in milliseconds', '# TYPE llmgw_ttft_ms histogram');
  let cum = 0;
  for (let i = 0; i < TTFT_BUCKETS.length; i++) {
    cum += ttftCounts[i];
    lines.push(`llmgw_ttft_ms_bucket{le="${TTFT_BUCKETS[i]}"} ${cum}`);
  }
  cum += ttftCounts[TTFT_BUCKETS.length];
  lines.push(`llmgw_ttft_ms_bucket{le="+Inf"} ${cum}`, `llmgw_ttft_ms_sum ${ttftSum}`, `llmgw_ttft_ms_count ${ttftCount}`);

  lines.push('# HELP llmgw_breaker_state Circuit breaker state (0=closed, 1=open, 2=half-open)', '# TYPE llmgw_breaker_state gauge');
  for (const [id, state] of getBreakers()) {
    const val = state === 'open' ? 1 : state === 'half' ? 2 : 0;
    lines.push(`llmgw_breaker_state{model="${esc(id)}"} ${val}`);
  }
  return lines.join('\n') + '\n';
}
