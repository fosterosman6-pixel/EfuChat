// Local test of the reel routes with an in-memory bucket and a fake Firebase login. Run: node token-worker/test-reels.mjs
import assert from 'node:assert';
import { webcrypto as crypto } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'reel-'));
writeFileSync(join(dir, 'worker.mjs'), readFileSync(new URL('./worker.js', import.meta.url)));
const worker = (await import(join(dir, 'worker.mjs'))).default;

const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, ...a) => (String(u).includes('googleapis.com/service_accounts') ? new Response(JSON.stringify({ keys: [jwk] })) : realFetch(u, ...a));
const b64u = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
async function token(uid, aud = 'proj') {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64u({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${b64u({ aud, iss: `https://securetoken.google.com/${aud}`, sub: uid, iat: now, exp: now + 3600 })}`;
  const sig = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, Buffer.from(body))).toString('base64url');
  return `${body}.${sig}`;
}
// in-memory bucket with the parts of the R2 interface the Worker uses
const store = new Map();
const REELS = {
  async head(k) { const v = store.get(k); return v ? { size: v.data.length, httpMetadata: v.meta } : null; },
  async get(k, o) {
    const v = store.get(k); if (!v) return null;
    let off = 0, len = v.data.length, range;
    if (o?.range) { const r = o.range; off = r.suffix !== undefined ? Math.max(0, v.data.length - r.suffix) : r.offset ?? 0; len = r.suffix !== undefined ? v.data.length - off : r.length ?? v.data.length - off; range = r; }
    return { body: new Blob([v.data.slice(off, off + len)]).stream(), range };
  },
  async put(k, body, o) { const buf = Buffer.from(await new Response(body).arrayBuffer()); store.set(k, { data: buf, meta: o.httpMetadata }); return { size: buf.length }; },
  async delete(k) { store.delete(k); },
  async list(o) { return { objects: [...store.keys()].filter((k) => k.startsWith(o.prefix)).slice(0, o.limit).map((key) => ({ key })) }; },
};
const env = { REELS, FIREBASE_PROJECT_ID: 'proj' };
const call = (path, init = {}) => worker.fetch(new Request('https://w.test' + path, init), env);
const video = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));
const A = await token('userAAAAAAAA1'), B = await token('userBBBBBBBB2');

// upload needs a login, the right type and a size
assert.strictEqual((await call('/reel/up', { method: 'PUT', headers: { 'content-type': 'video/mp4' }, body: video })).status, 401);
assert.strictEqual((await call('/reel/up', { method: 'PUT', headers: { authorization: 'Bearer ' + (await token('x1x1x1x1', 'other')), 'content-type': 'video/mp4' }, body: video })).status, 401, 'token for another project');
assert.strictEqual((await call('/reel/up', { method: 'PUT', headers: { authorization: 'Bearer ' + A, 'content-type': 'text/html' }, body: '<script>' })).status, 415);
assert.strictEqual((await call('/reel/up', { method: 'PUT', headers: { authorization: 'Bearer ' + A, 'content-type': 'image/svg+xml' }, body: '<svg/>' })).status, 415);
assert.strictEqual((await call('/reel/up', { method: 'PUT', headers: { authorization: 'Bearer ' + A, 'content-type': 'video/mp4', 'content-length': String(101 * 1024 * 1024) }, body: video })).status, 413, 'over 100 MB');
const up = await call('/reel/up', { method: 'PUT', headers: { authorization: 'Bearer ' + A, 'content-type': 'video/mp4', 'content-length': String(video.length) }, body: video });
assert.strictEqual(up.status, 200);
const { path } = await up.json();
assert(/^reels\/userAAAAAAAA1\/[a-z0-9]+\.mp4$/.test(path), path);
// playback: whole file, then ranges
const url = '/reel/' + path.slice('reels/'.length);
let r = await call(url);
assert.strictEqual(r.status, 200); assert.strictEqual(r.headers.get('content-type'), 'video/mp4'); assert.strictEqual(r.headers.get('accept-ranges'), 'bytes');
assert.deepStrictEqual(Buffer.from(await r.arrayBuffer()), video);
r = await call(url, { headers: { range: 'bytes=100-199' } });
assert.strictEqual(r.status, 206); assert.strictEqual(r.headers.get('content-range'), 'bytes 100-199/5000');
assert.deepStrictEqual(Buffer.from(await r.arrayBuffer()), video.subarray(100, 200));
r = await call(url, { headers: { range: 'bytes=4900-' } });
assert.strictEqual(r.status, 206); assert.strictEqual(r.headers.get('content-range'), 'bytes 4900-4999/5000');
r = await call(url, { headers: { range: 'bytes=-50' } });
assert.strictEqual(r.status, 206); assert.strictEqual(r.headers.get('content-range'), 'bytes 4950-4999/5000');
assert.strictEqual((await call('/reel/userAAAAAAAA1/missing.mp4')).status, 404);
assert.strictEqual((await call('/reel/userAAAAAAAA1/..%2F..%2Fx.mp4')).status, 404);
// only the owner can delete
assert.strictEqual((await call(url, { method: 'DELETE', headers: { authorization: 'Bearer ' + B } })).status, 403);
assert.strictEqual(store.size, 1);
assert.strictEqual((await call(url, { method: 'DELETE', headers: { authorization: 'Bearer ' + A } })).status, 200);
assert.strictEqual(store.size, 0);
// one person cannot upload without limit
for (let i = 0; i < 50; i++) store.set(`reels/userAAAAAAAA1/fill${i}.mp4`, { data: Buffer.from([1]), meta: {} });
r = await call('/reel/up', { method: 'PUT', headers: { authorization: 'Bearer ' + A, 'content-type': 'video/mp4', 'content-length': String(video.length) }, body: video });
assert.strictEqual(r.status, 429);
r = await call('/reel/up', { method: 'PUT', headers: { authorization: 'Bearer ' + B, 'content-type': 'video/mp4', 'content-length': String(video.length) }, body: video });
assert.strictEqual(r.status, 200); // another person is not blocked
store.clear();
// reels are off until the bucket is bound
const none = await worker.fetch(new Request('https://w.test' + url), { FIREBASE_PROJECT_ID: 'proj' });
assert.strictEqual(none.status, 503);
console.log('reel worker tests passed');
