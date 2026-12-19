import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';

// Integration tests require real MongoDB and Redis (run in CI or locally with RUN_INTEGRATION=true).
// Without RUN_INTEGRATION=true, skip cleanly so `npm test` still works offline/without DBs.
const RUN = process.env.RUN_INTEGRATION === 'true';

if (!RUN) {
  test('integration suite skipped (set RUN_INTEGRATION=true with MongoDB & Redis)', { skip: true }, () => {});
} else {
  const { default: mongoose } = await import('mongoose');
  const { connectMongo } = await import('../src/lib/mongo.js');
  const { redis } = await import('../src/lib/redis.js');
  const { takeRequestToken, reserve, settle, currentSpend, spendKey } = await import('../src/lib/limits.js');
  const { cacheContext, store, lookupExact, lookupSemantic } = await import('../src/core/semanticCache.js');
  const { localEmbed } = await import('../src/core/embeddings.js');
  const { buildApp } = await import('../src/app.js');
  const svc = await import('../src/services/admin.js');

  let server;
  let baseUrl;

  before(async () => {
    await connectMongo();
    await redis.ping();
    await redis.flushdb();
    await mongoose.connection.dropDatabase();
    const app = buildApp();
    await new Promise((res) => { server = app.listen(0, '127.0.0.1', res); });
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((res) => server?.close(res) ?? res());
    await mongoose.disconnect();
    await redis.quit();
  });

  test('Redis Lua tokenBucket enforces RPM and returns retryAfterSec when exhausted', async () => {
    const tid = 'test-rl-tenant';
    const r1 = await takeRequestToken(tid, 2);
    const r2 = await takeRequestToken(tid, 2);
    const r3 = await takeRequestToken(tid, 2);
    assert.equal(r1.allowed, true);
    assert.equal(r2.allowed, true);
    assert.equal(r3.allowed, false);
    assert.ok(r3.retryAfterSec >= 1);
  });

  test('Redis Lua budgetReserve & budgetSettle enforce limits and never go negative', async () => {
    const tid = 'test-budget-tenant';
    const limit = 1000;
    const ok1 = await reserve(tid, 600, limit);
    assert.equal(ok1.ok, true);
    assert.equal(ok1.spent, 600);

    const deny = await reserve(tid, 500, limit);
    assert.equal(deny.ok, false);

    await settle(spendKey(tid), -400); // refund over-reservation
    assert.equal(await currentSpend(tid), 200);

    await settle(spendKey(tid), -9999); // clamp at 0
    assert.equal(await currentSpend(tid), 0);
  });

  test('Semantic cache isolates tenants via key namespace and AES-GCM AAD', async () => {
    const req = { model: 'auto', messages: [{ role: 'user', content: 'What is 2+2?' }], temperature: 0.2 };
    const ctx = cacheContext(req);
    const emb = localEmbed('What is 2+2?');
    const entry = { content: '4', model: 'mock-cheap', tier: 'cheap', inTok: 5, outTok: 1, at: Date.now() };

    await store({ tenantId: 'tenant-A', ctx, text: 'What is 2+2?', emb, eid: 'local', entry });

    const hitA = await lookupExact('tenant-A', ctx, 'What is 2+2?');
    assert.equal(hitA?.entry.content, '4');

    const semA = await lookupSemantic('tenant-A', ctx, emb, 'local', 0.95);
    assert.equal(semA?.entry.content, '4');

    // Cross-tenant lookup must miss
    assert.equal(await lookupExact('tenant-B', ctx, 'What is 2+2?'), null);
    assert.equal(await lookupSemantic('tenant-B', ctx, emb, 'local', 0.95), null);
  });

  test('End-to-end HTTP: auth, chat completion, exact cache hit, budget 402, and suspend 403', async () => {
    // 1. Missing auth -> 401
    const unauth = await fetch(`${baseUrl}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(unauth.status, 401);

    // 2. Create tenant + API key via admin API
    const adminHeaders = { 'content-type': 'application/json', 'x-admin-key': process.env.ADMIN_API_KEY };
    const tRes = await fetch(`${baseUrl}/admin/tenants`, {
      method: 'POST', headers: adminHeaders,
      body: JSON.stringify({ name: 'ci-tenant', monthlyBudgetUsd: 5, rpm: 60 }),
    });
    assert.equal(tRes.status, 201);
    const tenant = await tRes.json();

    const kRes = await fetch(`${baseUrl}/admin/tenants/${tenant.id}/keys`, { method: 'POST', headers: adminHeaders, body: '{}' });
    assert.equal(kRes.status, 201);
    const { apiKey } = await kRes.json();

    // 3. First completion -> miss, served by mock
    const body = JSON.stringify({ model: 'auto', messages: [{ role: 'user', content: 'What is the capital of France?' }] });
    const c1 = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` }, body,
    });
    assert.equal(c1.status, 200);
    assert.equal(c1.headers.get('x-gateway-cache'), 'miss');
    const j1 = await c1.json();
    assert.ok(j1.choices[0].message.content.includes('Mock answer'));

    // Wait briefly for async fire-and-forget cache store
    await new Promise((r) => setTimeout(r, 150));

    // 4. Second identical completion -> cache hit
    const c2 = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` }, body,
    });
    assert.equal(c2.status, 200);
    assert.equal(c2.headers.get('x-gateway-cache'), 'hit-exact');

    // 4.5 Embeddings & Prometheus /metrics
    const embRes = await fetch(`${baseUrl}/v1/embeddings`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ input: ['hello world', 'second input'] }),
    });
    assert.equal(embRes.status, 200);
    const embJson = await embRes.json();
    assert.equal(embJson.data.length, 2);

    const metRes = await fetch(`${baseUrl}/metrics`);
    assert.equal(metRes.status, 200);
    assert.ok((await metRes.text()).includes('llmgw_requests_total'));

    // 5. Exhaust budget -> 402
    await svc.updateTenant(tenant.id, { monthlyBudgetUsd: 0 });
    await redis.del(`rl:${tenant.id}`);
    // Bypass auth cache by creating a second key or testing with x-gateway-no-cache after TTL:
    const k2Res = await fetch(`${baseUrl}/admin/tenants/${tenant.id}/keys`, { method: 'POST', headers: adminHeaders, body: '{}' });
    const { apiKey: apiKey2 } = await k2Res.json();
    const over = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey2}`, 'x-gateway-no-cache': '1' },
      body,
    });
    assert.equal(over.status, 402);

    // 6. Suspend tenant -> 403
    await svc.updateTenant(tenant.id, { status: 'suspended' });
    const k3Res = await fetch(`${baseUrl}/admin/tenants/${tenant.id}/keys`, { method: 'POST', headers: adminHeaders, body: '{}' });
    const { apiKey: apiKey3 } = await k3Res.json();
    const susp = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey3}` }, body,
    });
    assert.equal(susp.status, 403);
  });
}
