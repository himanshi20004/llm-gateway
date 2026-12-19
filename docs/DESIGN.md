# Architecture & Failure Mode Design (`docs/DESIGN.md`)

## 1. Core Architectural Choices

### Decision Graph vs. Streaming Hot Path
- **Control plane ([`core/plan.js`](../server/src/core/plan.js)):** A LangGraph `StateGraph` (`guard → exact → semantic → classify → budget`) models discrete, testable decision steps with early exits (`400`, cache hit, `403`, `402`).
- **Data plane ([`core/hedge.js`](../server/src/core/hedge.js)):** Token streaming is kept *outside* LangGraph in a dependency-free async generator so byte-level hedging, idle timeouts, and `AbortController` cancellation have zero framework overhead and can be unit-tested deterministically.

### Atomic Budgets in Redis Lua ([`lib/redis.js`](../server/src/lib/redis.js))
- Checking and incrementing spend in two separate Redis commands creates a TOCTOU race under concurrency.
- `budgetReserve` checks `spent + estimate <= limit` and increments in a single atomic Lua execution, reserving the **worst-case** cost across the tier's fallback chain.
- `finalize()` settles the exact difference (`actual - reserved`) once streaming finishes. If Redis is wiped, `npm run reconcile` rebuilds monthly spend keys from MongoDB `UsageLog`.

### DPDP-Ready Privacy & Tenant Cache Isolation ([`core/guard.js`](../server/src/core/guard.js), [`core/semanticCache.js`](../server/src/core/semanticCache.js))
- **Before LLM egress:** `redactMessages()` masks India-specific PII (**Aadhaar, PAN, UPI IDs, Indian phone numbers**) plus emails, cards, SSNs, and API keys when `PII_REDACT=true`.
- **At rest in Redis:** Every cached completion is encrypted with **AES-256-GCM** using `tenantId` as Additional Authenticated Data (`AAD`), preventing cross-tenant cache poisoning or leakage even if Redis keys are swapped.

---

## 2. Failure Modes & Blast Radius

| Failure | Behavior | Recovery |
|---|---|---|
| **Redis down / unreachable** | **Fail closed.** Rate limiting (`rateLimitTenant`) returns `503`; budget reservation (`plan.js`) throws `503`. No unbudgeted spend is possible. | Automatic on Redis reconnect; if Redis memory was wiped, run `npm run reconcile` to restore monthly spend from MongoDB `UsageLog`. |
| **MongoDB down** | Existing keys cached in the 15s in-process `authCache` continue briefly; new key lookups fail `503`. Live streams still complete; `UsageLog` / `CacheAudit` background writes log errors without crashing requests. | Automatic on Mongo reconnect. |
| **Primary provider slow (> 2.5s TTFT)** | `hedgedStream` launches the next candidate in the tier's fallback chain concurrently. First token wins; the slower attempt is immediately aborted via `AbortController`. | Transparent to client (`x-gateway-hedged: 1`). |
| **Provider returns 429 / 5xx** | Retryable errors trigger immediate failover to the next candidate. After 5 failures in 30s, `CircuitBreaker` opens for 20s and skips that model without wasting latency. | Half-open state allows a single probe after `openMs` (20s). |
| **Upstream stalls mid-stream** | `idleMs` (20s default) aborts the stalled stream, emits an SSE `error` event (cannot fail over once tokens have been sent), and settles only the tokens actually streamed. | Client retries request. |
| **Client disconnects early** | `res.on('close')` triggers `AbortController.abort()`, cancelling all upstream provider streams immediately so no further tokens are billed. | Budget reservation is settled to actual streamed tokens (or refunded `0` if pre-first-token). |
