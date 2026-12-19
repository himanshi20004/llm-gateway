# Cost-Aware LLM Gateway

An OpenAI-compatible gateway that sits between your apps and LLM providers and enforces **per-tenant budgets**, **routes each prompt to the cheapest model that can handle it**, **caches answers safely**, and **survives slow or failing providers** with hedged requests and circuit breakers.

🌐 **Live Console:** [https://llm-gateway-five-tau.vercel.app/](https://llm-gateway-five-tau.vercel.app/)

Stack: Node.js + Express, MongoDB (Mongoose), Redis (Lua), React dashboard. LangChain provider adapters, a LangGraph decision pipeline, and an MCP server (+ a LangGraph FinOps agent that uses it).

## Why This vs. LiteLLM / Portkey / Helicone?

| Capability | Generic Proxies (LiteLLM / Helicone) | Cost-Aware LLM Gateway |
|---|---|---|
| **DPDP-Ready PII Redaction** | Optional plugins / paid tiers | **Built-in by default** (`PII_REDACT=true`): masks Aadhaar, PAN, UPI, and secrets *before* prompts leave to external LLMs |
| **Provable Cost-Quality Routing** | Static fallback lists or opaque routing | **Reproducible eval harness** (`npm run eval`, [docs/EVAL.md](docs/EVAL.md)): **90.0% quality retained** at **28.9%–34.9% cost savings** |
| **Budget & Cache Isolation** | Best-effort counters / shared cache | **Fail-closed Redis Lua** atomic reservations + **AES-256-GCM** per-tenant encrypted cache (tenant AAD) |
| **Observability & Chargeback** | Separate paid add-ons | Native **Prometheus `/metrics`**, [Grafana dashboard](docs/grafana-dashboard.json), 80%/100% budget webhooks, and `x-gateway-team`/`project` tags |

See [docs/DESIGN.md](docs/DESIGN.md) for architecture decisions and failure modes (Redis/Mongo outages, mid-stream errors, circuit breakers).

## Screenshots

### Usage & Savings Analytics
![Usage Dashboard](docs/usage-dashboard.png)

### Tenant & Budget Management
![Tenants Dashboard](docs/tenants-dashboard.png)

## Architecture

```
client ─► Express ─► auth (HMAC key) ─► tenant rate limit (Redis token bucket)
                       │
                       ▼   LangGraph decision pipeline
                 guard ─► exact cache ─► embed + semantic cache ─► classify ─► budget reserve (Redis Lua)
                   │          │ hit            │ hit                  │             │ reject 402
                   ▼          ▼                ▼                      ▼             ▼
                reject 400   serve from cache (encrypted, per tenant)      chain of models for the tier
                                                                                │
                                          hedgedStream: failover + hedge + idle timeout + circuit breakers
                                                                                │
                                   SSE / JSON ◄── LangChain provider (Anthropic / OpenAI / mock)
                                                                                │
                              finalize (async): settle budget · usage log · cache write · cache audit
```

| Path | Role |
|---|---|
| `server/src/core/plan.js` | LangGraph state machine (guard → cache → classify → budget) |
| `server/src/core/hedge.js` | Hedged requests, failover, idle timeout (dependency-free, unit tested) |
| `server/src/core/classifier.js`, `knn.js` | Explainable complexity scoring + embedding kNN |
| `server/src/lib/redis.js` | Lua: token bucket, atomic budget reserve/settle |
| `server/src/core/semanticCache.js` | Per-tenant AES-256-GCM encrypted exact + semantic cache |
| `server/src/services/mcpServer.js` | MCP tools (read-only by default) |
| `server/src/services/finops.js` | LangGraph ReAct agent over the MCP tools |
| `web/` | React console: tenants, usage, streaming playground |

## Zero-cost setup (everything free)

Nothing here needs a paid account or a credit card.

| Piece | Free choice | Notes |
|---|---|---|
| LLMs | **Groq free plan** (hosted, fast), **Ollama** (local), or the built-in mock | Paid APIs are blocked while `FREE_ONLY=true` |
| Database | MongoDB 7 in Docker | Community edition, free |
| Cache / limits | Redis 7 in Docker | Free to self-host |
| Embeddings | Built-in hashing (`local`) or `nomic-embed-text` via Ollama | Groq has no embeddings API |
| Frontend / tooling | Node.js, Vite, React | Open source |
| Hosting | Your own laptop | No cloud needed |

**Fallback order:** Groq first (fast), then local Ollama if enabled. A Groq rate-limit (HTTP 429) or outage fails over automatically, which is exactly what the circuit breaker and failover chain are for.

**How the guard works:** `FREE_ONLY=true` is the default. Anthropic and OpenAI models are removed from every fallback chain at startup, pinned requests for them are rejected, `EMBEDDINGS=openai` fails config validation, and the FinOps agent only uses Groq or local models.

**Groq caveats (read these):**
- Groq is free only while your account stays on the free plan. Code cannot verify that, so never add billing or upgrade the account.
- Free-tier limits and model ids change without notice. Check https://console.groq.com/docs/models and edit `GROQ_MODEL_*` if a model is retired.
- Prompts sent through Groq leave your machine. For private data use Ollama only (leave `GROQ_API_KEY` empty).

**Ollama hardware:** `llama3.2:3b` needs about 2-3 GB RAM and `qwen2.5:7b` about 5-6 GB. CPU-only works, just slowly.

Costs shown in the console are **notional**: free models cost $0, so `catalog.js` assigns pretend prices to make budgets and "savings vs premium" demonstrable.

## Quickstart

Prerequisites (all free): Node.js 20+, MongoDB & Redis (free cloud via MongoDB Atlas + Upstash, or local Docker), and a free Groq key (or leave empty to use the built-in mock provider in dev).

```bash
# 1. Server
cd server
npm install
npm run setup               # creates ../.env with generated secrets, prints your admin key
#    then edit ../.env: set MONGO_URI, REDIS_URL, and GROQ_API_KEY (optional)
npm run seed                # creates a demo tenant, prints its API key ONCE
npm run dev                 # http://localhost:8080

# 2. Dashboard (second terminal)
cd web && npm install && npm run dev     # http://localhost:5173, sign in with the admin key
```

No key and no Ollama? Leave both off and the built-in mock provider runs automatically in development.

Use it from any OpenAI SDK by changing only the base URL:

```js
import OpenAI from 'openai';
const client = new OpenAI({ baseURL: 'http://localhost:8080/v1', apiKey: 'gw_...' });
const r = await client.chat.completions.create({ model: 'auto', messages: [{ role: 'user', content: 'Hi' }] });
```

`model` can be `auto`, a tier (`cheap|mid|premium`), or a catalog id. Response headers show the decision: `x-gateway-tier`, `x-gateway-model`, `x-gateway-cache`, `x-gateway-hedged`, `x-gateway-pii-redacted`, `server-timing`. Send `x-gateway-no-cache: 1` to bypass the cache, and `x-gateway-team` / `x-gateway-project` for chargeback tags.

Supported OpenAI-compatible endpoints: `POST /v1/chat/completions` (including `stream`, `response_format`, `tools`, `tool_choice`), `POST /v1/embeddings`, `GET /v1/models`, plus `GET /metrics` (Prometheus) and `GET /readyz`. Not supported: multimodal content arrays and `n > 1`.

## Demo the resilience features (mock provider)

```bash
ENABLE_OLLAMA=false ENABLE_MOCK=true MOCK_SLOW_MODELS=mock:cheap MOCK_FIRST_TOKEN_MS=6000 HEDGE_AFTER_MS=800 npm run dev   # first token slow -> hedge wins
ENABLE_OLLAMA=false ENABLE_MOCK=true MOCK_FAIL_MODELS=mock:cheap npm run dev                                                 # 503s -> failover, breaker opens
```

## Security model

| Threat | Control | Where |
|---|---|---|
| Stolen database leaks API keys | Only an HMAC-SHA256 (with server pepper) of the 256-bit secret is stored; plaintext shown once | `lib/crypto.js`, `services/admin.js` |
| Key guessing / timing attacks | Constant-time compare, hash computed even for unknown key ids, per-IP limit on the auth path | `routes/auth.js` |
| Weak or missing secrets | Zod-validated config; process exits on bad secrets | `config/config.js` |
| NoSQL injection | zod validation + `sanitizeFilter` + ObjectId regex | `lib/mongo.js`, `routes/admin.js` |
| Prototype pollution via `model` | `Object.hasOwn` allowlist, never `in` | `config/chains.js` |
| Runaway spend | Atomic budget reservation priced at the dearest fallback, settled to actuals; per-tenant max tier; **fail closed** if Redis is down | `lib/redis.js`, `core/plan.js` |
| Cross-tenant cache leakage / poisoning | Tenant-namespaced keys, AES-GCM with tenant AAD, context-hash match (same system prompt/history), only successful completions cached | `core/semanticCache.js` |
| PII in cache or logs | Sensitive prompts never cached; usage logs hold only a prompt hash and counters | `core/guard.js`, `lib/models.js` |
| Wrong cached answer | Per-route threshold, `x-gateway-no-cache`, shadow audit of sampled hits | `services/finalize.js` |
| Abuse / oversized input | Body limit, message/length caps, zod schemas, per-tenant RPM | `app.js`, `routes/chat.js` |
| Provider error leakage | Generic client errors, details only in server logs | `routes/chat.js` |
| CORS / clickjacking / sniffing | Origin allowlist, helmet defaults | `app.js` |
| Prompt injection into the ops agent | Read-only tool allowlist, MCP writes off by default, confirm flag + cap on the one write tool | `services/mcpServer.js`, `services/finops.js` |

## Benchmarking (for your resume numbers)

```bash
# Gateway overhead: mock provider with zero latency
ENABLE_MOCK=true MOCK_BASE_MS=0 MOCK_TOKEN_MS=0 npm start
GATEWAY_KEY=gw_... npm run bench -- http://localhost:8080 2000 50
GATEWAY_KEY=gw_... npm run bench -- http://localhost:8080 2000 50 --cache     # cache-hit path
```

Savings: the console's Usage tab compares real spend with an all-premium baseline for the same tokens. See the reproducible routing & cache evaluation in [docs/EVAL.md](docs/EVAL.md) (`cd server && npm run eval`), which reports quality retained vs. cost saved across both notional and real published prices.

## Known limitations (and what to do next)

- **Prices are notional.** Local models cost $0; the catalog prices only make budgets and savings demonstrable. If you ever turn `FREE_ONLY` off, replace paid-model prices and ids with the providers' real ones.
- **Hashing embedder is lexical.** It catches near-duplicates only. Use `EMBEDDINGS=openai` for semantic matching, and tune `CACHE_THRESHOLD` against your own data.
- **Cache search is a bounded linear scan** (50 entries per context). At scale use Atlas Vector Search or RediSearch HNSW.
- **No mid-stream failover.** Once tokens reach the client, a failure is surfaced as an SSE error event.
- **Redis is the budget source of truth;** if it is wiped, run `cd server && npm run reconcile` to rebuild monthly spend counters from MongoDB `UsageLog`.
- **Per-instance state:** circuit breakers and the auth cache are in-process; IP rate limits use the in-memory store (use `rate-limit-redis` for multiple instances).
- Dashboard needs a real CSP and TLS from your reverse proxy in production; admin auth is a single shared key. Replace with SSO/RBAC for real use.
- **Verified end-to-end:** Live deployment verified on Render + Vercel with MongoDB Atlas, Upstash Redis, and Groq (`openai/gpt-oss-20b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-120b`), plus GitHub Actions CI running syntax checks, unit tests, and integration tests against MongoDB 7 and Redis 7. Note that cost savings on free-tier Groq models are **simulated** using notional prices in `catalog.js`.
