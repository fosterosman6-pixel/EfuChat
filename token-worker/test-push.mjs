// Local test of /notify for calls: newer phones get a data push (they ring full screen themselves), older ones the
// plain notification, and tokens Firebase says are dead are removed. Run: node token-worker/test-push.mjs
import assert from 'node:assert';
import { webcrypto as crypto } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'push-'));
writeFileSync(join(dir, 'worker.mjs'), readFileSync(new URL('./worker.js', import.meta.url)));
const worker = (await import(join(dir, 'worker.mjs'))).default;

const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64u = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
async function idToken(uid) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64u({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${b64u({ aud: 'proj', iss: 'https://securetoken.google.com/proj', sub: uid, iat: now, exp: now + 3600 })}`;
  const sig = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, Buffer.from(body))).toString('base64url');
  return `${body}.${sig}`;
}

// fake Google: Firestore docs, FCM (one token is dead), and the keyless token exchange
const S = (v) => ({ stringValue: v });
const docs = {
  'calls/call1': { from: S('caller111111'), to: S('callee222222'), status: S('ringing'), kind: S('video'), fromName: S('Grace Banda') },
  'pushTokens/callee222222': { tokens: { arrayValue: { values: [S('deadtok'), S('livetok')] } }, callRing: { booleanValue: true } },
  'calls/call2': { from: S('caller111111'), to: S('old333333333'), status: S('ringing'), kind: S('voice'), fromName: S('Grace Banda') },
  'pushTokens/old333333333': { tokens: { arrayValue: { values: [S('oldtok')] } } },
};
const sent = [];
const commits = [];
globalThis.fetch = async (u, init = {}) => {
  u = String(u);
  if (u.includes('googleapis.com/service_accounts')) return new Response(JSON.stringify({ keys: [jwk] }));
  if (u.startsWith('https://sts.googleapis.com')) return new Response(JSON.stringify({ access_token: 'fed' }));
  if (u.includes('iamcredentials')) return new Response(JSON.stringify({ accessToken: 'ga', expireTime: new Date(Date.now() + 3600e3).toISOString() }));
  if (u.includes('/documents:commit')) { commits.push(JSON.parse(init.body)); return new Response('{}'); }
  const m = u.match(/documents\/(.+)$/);
  if (m) return docs[m[1]] ? new Response(JSON.stringify({ fields: docs[m[1]] })) : new Response('{}', { status: 404 });
  if (u.includes('fcm.googleapis.com')) {
    const msg = JSON.parse(init.body).message;
    sent.push(msg);
    return msg.token === 'deadtok' ? new Response('{"error":{"code":404,"message":"NotRegistered","status":"NOT_FOUND"}}', { status: 404 }) : new Response('{}');
  }
  throw new Error('unexpected fetch ' + u);
};
const store = new Map();
const KEYS = { async get(k, t) { const v = store.get(k); return v && t === 'json' ? JSON.parse(v) : v ?? null; }, async put(k, v) { store.set(k, v); } };
const env = { KEYS, FIREBASE_PROJECT_ID: 'proj', GCP_PROVIDER: 'p', PUSH_SA: 'sa@x', AGORA_APP_ID: 'a', AGORA_APP_CERT: 'b' };
const notify = async (uid, body) => worker.fetch(new Request('https://w.test/notify', { method: 'POST', headers: { authorization: `Bearer ${await idToken(uid)}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }), env);

// 1. newer phone: data-only "call_ring", dead token removed, counts only the delivered one
let r = await notify('caller111111', { kind: 'call', id: 'call1' });
assert.equal(r.status, 200);
assert.equal((await r.json()).sent, 1, 'only the live token counts');
const ring = sent.filter((m) => m.token === 'livetok')[0];
assert.equal(ring.data.kind, 'call_ring');
assert.equal(ring.data.callKind, 'video');
assert.equal(ring.notification, undefined, 'no system notification: the phone rings itself');
assert.equal(commits.length, 1);
assert.deepEqual(commits[0].writes[0].transform.fieldTransforms[0].removeAllFromArray.values, [{ stringValue: 'deadtok' }]);

// 2. older app build: still the plain ringing notification on the calls channel
sent.length = 0;
r = await notify('caller111111', { kind: 'call', id: 'call2' });
assert.equal((await r.json()).sent, 1);
assert.equal(sent[0].data.kind, 'call');
assert.equal(sent[0].android.notification.channel_id, 'calls');

// 3. someone else cannot ring for a call that is not theirs
r = await notify('callee222222', { kind: 'call', id: 'call1' });
assert.equal(r.status, 403);

// 4. call ended unanswered: newer phone gets a data push that stops the ring and says missed
docs['calls/call1'].status = S('missed');
sent.length = 0;
r = await notify('caller111111', { kind: 'call_end', id: 'call1' });
const end = sent.find((m) => m.token === 'livetok');
assert.equal(end.data.kind, 'call_end');
assert.equal(end.data.missed, '1');
assert.equal(end.notification, undefined);

console.log('push tests passed');
