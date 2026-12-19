// Reconciles Redis monthly spend counters from MongoDB UsageLog (source of truth for billing history).
// Usage: npm run reconcile
import mongoose from 'mongoose';
import { connectMongo } from '../src/lib/mongo.js';
import { redis } from '../src/lib/redis.js';
import { UsageLogModel } from '../src/lib/models.js';
import { spendKey } from '../src/lib/limits.js';

await connectMongo();
await redis.ping();

const now = new Date();
const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

const rows = await UsageLogModel.aggregate([
  { $match: { ts: { $gte: monthStart }, status: 'ok', costMicros: { $gt: 0 } } },
  { $group: { _id: '$tenantId', totalMicros: { $sum: '$costMicros' } } },
]);

for (const r of rows) {
  const k = spendKey(String(r._id));
  await redis.set(k, Math.round(r.totalMicros), 'EX', 35 * 86400);
  console.log(`Reconciled ${k} = ${Math.round(r.totalMicros)} micros ($${(r.totalMicros / 1e6).toFixed(4)})`);
}

console.log(`Done. Reconciled ${rows.length} tenant(s).`);
await mongoose.disconnect();
await redis.quit();
