// Local test of the back-office routes with a fake Firestore and fake Google sign-in. Run: node token-worker/test-erp.mjs
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'erp-'));
writeFileSync(join(dir, 'worker.mjs'), readFileSync(new URL('./worker.js', import.meta.url)));
const worker = (await import(join(dir, 'worker.mjs'))).default;

const KEY = 'test-key-123';
const P = 'proj';
const base = `projects/${P}/databases/(default)/documents`;
const t = (iso) => ({ timestampValue: iso });
const doc = (path, fields) => ({ name: `${base}/${path}`, fields });
// 2,100 extra active users so paging past 1,000 is exercised.
const many = Array.from({ length: 2100 }, (_, i) => doc(`users/m${String(i).padStart(5, '0')}`, { lastActiveAt: t('2026-11-29T10:00:00Z') }));
const db = new Map([
  ['users/a', { name: 'Ann', accountType: 'business', createdAt: '2026-11-29T08:00:00Z', lastActiveAt: '2026-11-29T09:00:00Z', sales: 4 }],
  ['users/b', { name: 'Ben', createdAt: '2025-01-01T08:00:00Z', lastActiveAt: '2025-02-01T09:00:00Z' }],
]);
const priv = { a: { phone: '+265991000001', on: true }, b: { phone: '+265881000002', on: false, at: '2026-11-29T12:00:00Z' } };
for (const d of many) priv[d.name.split('/').pop()] = { phone: `+26599${d.name.slice(-5)}00`, on: false };
const calls = [];

globalThis.fetch = async (u, init = {}) => {
  u = String(u);
  if (u.includes('sts.googleapis.com')) return new Response(JSON.stringify({ access_token: 'fed' }));
  if (u.includes('iamcredentials')) return new Response(JSON.stringify({ accessToken: 'g', expireTime: new Date(Date.now() + 3600e3).toISOString() }));
  const body = JSON.parse(init.body || '{}');
  calls.push({ u, body });
  if (u.endsWith(':runAggregationQuery')) {
    const q = body.structuredAggregationQuery;
    const c = q.structuredQuery.from[0].collectionId;
    const v = c === 'users' ? 1 : c === 'listings' ? 2 : c === 'reports' ? 3 : c === 'private' ? 1 : null;
    if (q.aggregations[0].sum) return new Response(JSON.stringify([{ result: { aggregateFields: { v: { integerValue: '1500' } } } }]));
    // listings: a progress message (no result) comes first, as Firestore may send
    if (c === 'listings') return new Response(JSON.stringify([{ readTime: '2026-11-30T00:00:00Z' }, { result: { aggregateFields: { v: { integerValue: String(v) } } } }]));
    return new Response(JSON.stringify([{ result: { aggregateFields: { v: { integerValue: String(v) } } } }]));
  }
  if (u.endsWith(':runQuery')) {
    const q = body.structuredQuery;
    const f = q.where.fieldFilter.field.fieldPath;
    let rows = [];
    if (f === 'lastActiveAt') rows = [doc('users/a', { lastActiveAt: t('2026-11-29T09:00:00Z') }), ...many];
    if (f === 'settings.companyMessagesAt') rows = [doc('users/b/private/account', { settings: { mapValue: { fields: { companyMessagesAt: t(priv.b.at) } } } })];
    if (f === 'createdAt') rows = [doc('users/a', { createdAt: t('2026-11-29T08:00:00Z') })];
    let start = 0;
    if (q.startAt) start = rows.findIndex((r) => r.name === q.startAt.values[1].referenceValue) + 1;
    return new Response(JSON.stringify(rows.slice(start, start + q.limit).map((document) => ({ document }))));
  }
  if (u.endsWith(':batchGet')) {
    return new Response(JSON.stringify(body.documents.map((name) => {
      const path = name.slice(base.length + 1);
      const m = /^users\/([^/]+)(\/private\/account)?$/.exec(path);
      const uid = m[1];
      if (m[2]) { const p = priv[uid]; return p ? { found: { name, fields: { phone: { stringValue: p.phone }, settings: { mapValue: { fields: { companyMessages: { booleanValue: p.on } } } } } } } : { missing: name }; }
      const x = db.get(path) || (uid.startsWith('m') ? { name: 'M' } : null);
      if (!x) return { missing: name };
      const fields = { name: { stringValue: x.name } };
      if (x.accountType) fields.accountType = { stringValue: x.accountType };
      if (x.createdAt) fields.createdAt = t(x.createdAt);
      if (x.lastActiveAt) fields.lastActiveAt = t(x.lastActiveAt);
      if (x.sales) fields.counts = { mapValue: { fields: { sales: { integerValue: String(x.sales) } } } };
      return { found: { name, fields } };
    })));
  }
  throw new Error(`unexpected fetch ${u}`);
};

const kv = new Map();
const env = { FIREBASE_PROJECT_ID: P, GCP_PROVIDER: 'x', PUSH_SA: 'sa@x', ERP_KEY_HASH: createHash('sha256').update(KEY).digest('hex'), KEYS: { get: async (k, ty) => (kv.has(k) ? (ty === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => kv.set(k, v) } };
const call = (path, body, key) => worker.fetch(new Request(`https://w.example${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'x-erp-key': key } : {}) }, body: JSON.stringify(body) }), env);

// refused without the key, with a wrong key, and when no hash is set
assert.equal((await call('/erp/summary', {})).status, 401);
assert.equal((await call('/erp/summary', {}, 'wrong')).status, 401);
assert.equal((await worker.fetch(new Request('https://w.example/erp/summary', { method: 'POST', headers: { 'x-erp-key': KEY }, body: '{}' }), { ...env, ERP_KEY_HASH: '' })).status, 401);
assert.equal(calls.length, 0, 'nothing read before the key is checked');

// summary: Malawi day range and every count
const s = await (await call('/erp/summary', { p_day: '2026-11-29' }, KEY)).json();
assert.deepEqual(s, { day: '2026-11-29', stats: { active_users: 1, new_users: 1, listings_new: 2, reports_open: 3, market_fees: 1500, messages_opted_in: 1 } });
const rangeQ = calls.find((c) => c.u.endsWith(':runAggregationQuery') && c.body.structuredAggregationQuery.structuredQuery.where.compositeFilter);
assert.equal(rangeQ.body.structuredAggregationQuery.structuredQuery.where.compositeFilter.filters[0].fieldFilter.value.timestampValue, '2026-11-28T22:00:00.000Z');

// people: paging past 1,000, consent change included, sorted by phone, p_after and p_limit
const all = await (await call('/erp/people', { p_since: '2026-11-29T00:00:00Z', p_limit: 5000 }, KEY)).json();
assert.equal(all.length, 2102, 'every active person plus the one who changed consent');
assert.ok(all.every((p, i) => i === 0 || all[i - 1].phone < p.phone), 'sorted by phone');
const ann = all.find((p) => p.name === 'Ann');
assert.deepEqual(ann, { phone: '+265991000001', name: 'Ann', role: 'business', joined_at: '2026-11-29T08:00:00.000Z', last_active_at: '2026-11-29T09:00:00.000Z', count: 4, messages_consent: true });
assert.ok(all.some((p) => p.name === 'Ben' && p.messages_consent === false), 'consent change brings Ben in');
const page = await (await call('/erp/people', { p_since: '2026-11-29T00:00:00Z', p_after: all[9].phone, p_limit: 3 }, KEY)).json();
assert.deepEqual(page.map((p) => p.phone), all.slice(10, 13).map((p) => p.phone));
console.log('erp worker tests passed');
