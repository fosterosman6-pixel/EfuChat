// EfuChat call-token server (Cloudflare Worker).
// POST /token  { channel }  with  Authorization: Bearer <Firebase ID token>
// Replies { token, appId, expiresIn } for Agora RTC, uid 0, publisher.
// POST /notify { kind: 'message' | 'call', id }  (same auth) sends push notifications through FCM.
// Secrets/vars: AGORA_APP_ID, AGORA_APP_CERT (secret), FIREBASE_PROJECT_ID,
//   GCP_PROVIDER (projects/N/locations/global/workloadIdentityPools/P/providers/X), PUSH_SA (service account email).
// KV binding KEYS holds this Worker's own signing key. Google trusts that key through Workload Identity
// Federation (issuer = this Worker's URL, keys at /jwks), so no Google key file is needed.

const TOKEN_SECONDS = 3600;
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let jwks = null;
let jwksAt = 0;

const enc = new TextEncoder();
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });

function b64urlToBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

/** Checks a Firebase Auth ID token and returns its uid, or throws. */
async function verifyFirebase(idToken, projectId) {
  const [h, p, sig] = idToken.split('.');
  if (!sig) throw new Error('bad token');
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h)));
  const claims = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== 'RS256') throw new Error('bad alg');
  if (claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}`) throw new Error('wrong project');
  if (!(claims.exp > now) || !(claims.iat <= now + 300) || !claims.sub) throw new Error('expired');
  if (!jwks || Date.now() - jwksAt > 3600_000) {
    jwks = (await (await fetch(JWKS_URL)).json()).keys;
    jwksAt = Date.now();
  }
  const jwk = jwks.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('unknown key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(sig), enc.encode(`${h}.${p}`));
  if (!ok) throw new Error('bad signature');
  return claims.sub;
}

// ---------- Agora AccessToken2 ("007"), RTC service ----------
class Buf {
  constructor() { this.parts = []; }
  u16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, true); this.parts.push(b); return this; }
  u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); this.parts.push(b); return this; }
  bytes(b) { this.u16(b.length); this.parts.push(b); return this; }
  str(s) { return this.bytes(enc.encode(s)); }
  map32(m) { const keys = Object.keys(m).map(Number).sort((a, b) => a - b); this.u16(keys.length); for (const k of keys) this.u16(k).u32(m[k]); return this; }
  pack() { const n = this.parts.reduce((a, p) => a + p.length, 0); const out = new Uint8Array(n); let o = 0; for (const p of this.parts) { out.set(p, o); o += p.length; } return out; }
}
const concat = (...a) => new Buf().parts.concat(a) && (() => { const b = new Buf(); b.parts = a; return b.pack(); })();

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, msg));
}

async function zlib(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Same layout as Agora's RtcTokenBuilder2.buildTokenWithUid (role publisher). */
export async function rtcToken(appId, appCert, channel, uid, expire, issueTs = Math.floor(Date.now() / 1000), salt = 1 + Math.floor(Math.random() * 99999999)) {
  const priv = { 1: expire, 2: expire, 3: expire, 4: expire }; // join, publish audio, video, data
  const service = new Buf().u16(1).map32(priv).str(channel).str(uid === 0 ? '' : String(uid)).pack();
  const info = concat(new Buf().str(appId).u32(issueTs).u32(expire).u32(salt).u16(1).pack(), service);
  let signing = await hmac(new Buf().u32(issueTs).pack(), enc.encode(appCert));
  signing = await hmac(new Buf().u32(salt).pack(), signing);
  const signature = await hmac(signing, info);
  return '007' + b64(await zlib(concat(new Buf().bytes(signature).pack(), info)));
}


// ---------- keyless Google access (Workload Identity Federation) ----------
const ISSUER_SUB = 'efuchat-worker';
const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlJson = (o) => b64url(enc.encode(JSON.stringify(o)));

async function signingKey(env) {
  const saved = await env.KEYS.get('signing-key', 'json');
  if (saved) return saved;
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const kid = crypto.randomUUID();
  const key = { kid, privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey), publicJwk: await crypto.subtle.exportKey('jwk', pair.publicKey) };
  await env.KEYS.put('signing-key', JSON.stringify(key));
  return key;
}

async function publicJwks(env) {
  const k = await signingKey(env);
  const { kty, n, e } = k.publicJwk;
  return { keys: [{ kty, n, e, kid: k.kid, alg: 'RS256', use: 'sig' }] };
}

let google = { token: '', exp: 0 };
async function googleToken(env, origin) {
  if (google.token && Date.now() < google.exp - 60_000) return google.token;
  const k = await signingKey(env);
  const now = Math.floor(Date.now() / 1000);
  const audience = `//iam.googleapis.com/${env.GCP_PROVIDER}`;
  const head = b64urlJson({ alg: 'RS256', typ: 'JWT', kid: k.kid });
  const body = b64urlJson({ iss: origin, sub: ISSUER_SUB, aud: audience, iat: now, exp: now + 600 });
  const priv = await crypto.subtle.importKey('jwk', k.privateJwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', priv, enc.encode(`${head}.${body}`)));
  const sts = await fetch('https://sts.googleapis.com/v1/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      grantType: 'urn:ietf:params:oauth:grant-type:token-exchange',
      audience,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
      subjectToken: `${head}.${body}.${b64url(sig)}`,
      subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
    }),
  });
  const fed = await sts.json();
  if (!sts.ok) throw new Error(`sts: ${JSON.stringify(fed)}`);
  const sa = await fetch(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${env.PUSH_SA}:generateAccessToken`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${fed.access_token}` },
    body: JSON.stringify({ scope: ['https://www.googleapis.com/auth/cloud-platform'] }),
  });
  const at = await sa.json();
  if (!sa.ok) throw new Error(`impersonate: ${JSON.stringify(at)}`);
  google = { token: at.accessToken, exp: Date.parse(at.expireTime) };
  return google.token;
}

// ---------- Firestore REST (reads only) ----------
function fsValue(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsValue);
  if ('mapValue' in v) return fsFields(v.mapValue.fields || {});
  return null;
}
const fsFields = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fsValue(v)]));
async function fsGet(env, token, path) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`firestore ${r.status}`);
  return fsFields((await r.json()).fields || {});
}

/** `msg` may be a function of the person's pushTokens doc, to send a different push to newer app builds. */
async function sendPush(env, token, to, msgOrFn) {
  const doc = await fsGet(env, token, `pushTokens/${to}`);
  const tokens = Array.isArray(doc?.tokens) ? doc.tokens.slice(-5) : [];
  const msg = typeof msgOrFn === 'function' ? msgOrFn(doc || {}) : msgOrFn;
  const dead = [];
  let ok = 0;
  await Promise.all(
    tokens.map((t) =>
      fetch(`https://fcm.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/messages:send`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: { ...msg, token: t } }),
      })
        .then(async (r) => {
          if (r.ok) return void ok++;
          const text = (await r.text()).slice(0, 300);
          // The app was uninstalled or reinstalled on that phone: this token will never work again.
          if (r.status === 404 || /UNREGISTERED|NotRegistered/.test(text)) dead.push(t);
          else console.error('fcm', r.status, text);
        })
        .catch((e) => console.error('fcm fetch', String(e))),
    ),
  );
  if (dead.length) await removeTokens(env, token, to, dead).catch((e) => console.error('token cleanup', String(e)));
  console.log('push', to, 'tokens', tokens.length, 'delivered', ok, 'removed', dead.length);
  return ok;
}

/** Takes dead tokens out of pushTokens/{uid} without touching tokens added meanwhile. */
async function removeTokens(env, token, uid, dead) {
  const name = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/pushTokens/${uid}`;
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents:commit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ writes: [{ transform: { document: name, fieldTransforms: [{ fieldPath: 'tokens', removeAllFromArray: { values: dead.map((t) => ({ stringValue: t })) } }] } }] }),
  });
  if (!r.ok) throw new Error(`firestore ${r.status} ${(await r.text()).slice(0, 200)}`);
}

const first = (n) => String(n || 'Someone').split(' ')[0];

/** Signs the account out on every phone: old sign-ins stop working, and pushes stop. */
async function signOutAll(env, origin, uid) {
  const token = await googleToken(env, origin);
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/accounts:update`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ localId: uid, validSince: String(Math.floor(Date.now() / 1000)) }),
  });
  if (!r.ok) throw new Error(`revoke ${r.status}`);
  await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/pushTokens/${uid}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token}` },
  }).catch(() => null);
}

async function notify(env, origin, uid, kind, id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) return { status: 400, body: { error: 'bad id' } };
  const token = await googleToken(env, origin);
  if (kind === 'message') {
    const chat = await fsGet(env, token, `chats/${id}`);
    if (!chat || !Array.isArray(chat.members) || !chat.members.includes(uid)) return { status: 403, body: { error: 'not in chat' } };
    const last = chat.lastMessage || {};
    if (last.from !== uid) return { status: 200, body: { sent: 0 } };
    const names = chat.names || {};
    const group = chat.type === 'group';
    const title = group ? chat.groupName || 'Group' : names[uid] || 'EfuChat';
    const text = String(last.text || 'New message').slice(0, 180);
    const body = group ? `${first(names[uid])}: ${text}` : text;
    let sent = 0;
    const muted = chat.muted || {};
    for (const to of chat.members.filter((m) => m !== uid && !muted[m])) {
      sent += await sendPush(env, token, to, {
        notification: { title, body },
        data: { kind: 'message', chatId: id },
        android: { priority: 'HIGH', notification: { channel_id: 'messages', tag: id, sound: 'default', icon: 'notification_icon', color: '#0A2253' } },
      });
    }
    return { status: 200, body: { sent } };
  }
  if (kind === 'call') {
    const call = await fsGet(env, token, `calls/${id}`);
    if (!call || call.from !== uid) return { status: 403, body: { error: 'not your call' } };
    if (call.status !== 'ringing' || (call.createdAt && Date.now() - call.createdAt > 60_000)) return { status: 200, body: { sent: 0 } };
    // A real notification message, so Android itself rings it on the "calls" channel even when the
    // app is minimized or swiped away (no app code has to be running). The data still lets a
    // running app open the call screen straight away.
    const video = call.kind === 'video';
    const fromName = String(call.fromName || 'EfuChat');
    const data = { kind: 'call', callId: id, fromName, callKind: video ? 'video' : 'voice' };
    const sent = await sendPush(env, token, call.to, (d) =>
      d.callRing === true
        ? // Newer app: a data push; the phone itself shows a ringing, full-screen call (lock screen, app closed).
          { data: { ...data, kind: 'call_ring' }, android: { priority: 'HIGH', ttl: '45s' } }
        : {
            notification: { title: fromName, body: video ? '📹 Incoming video call' : '📞 Incoming voice call' },
            data,
            android: {
              priority: 'HIGH',
              ttl: '45s',
              notification: { channel_id: 'calls', tag: `call-${id}`, sound: 'efuchat_ring', notification_priority: 'PRIORITY_MAX', visibility: 'PUBLIC', sticky: true, icon: 'notification_icon', color: '#0A2253' },
            },
          },
    );
    return { status: 200, body: { sent } };
  }
  if (kind === 'call_end') {
    const call = await fsGet(env, token, `calls/${id}`);
    if (!call || call.from !== uid) return { status: 403, body: { error: 'not your call' } };
    if (call.status === 'ringing') return { status: 200, body: { sent: 0 } };
    // Replace the ringing notification (same tag) with a quiet "missed call" when nobody answered.
    const missed = call.status === 'missed' || call.status === 'cancelled';
    const title = String(call.fromName || 'EfuChat');
    const body = call.kind === 'video' ? 'Missed video call' : 'Missed voice call';
    const sent = await sendPush(env, token, call.to, (d) =>
      d.callRing === true
        ? // Newer app: a data push stops its own ringing and shows the missed call itself.
          { data: { kind: 'call_end', callId: id, ...(missed ? { missed: '1', fromName: title, body } : {}) }, android: { priority: 'HIGH', ttl: '60s' } }
        : {
            ...(missed ? { notification: { title, body } } : {}),
            data: { kind: 'call_end', callId: id },
            android: { priority: 'HIGH', ttl: '60s', ...(missed ? { notification: { channel_id: 'messages', tag: `call-${id}`, icon: 'notification_icon', color: '#0A2253' } } : {}) },
          },
    );
    return { status: 200, body: { sent } };
  }
  return { status: 400, body: { error: 'bad kind' } };
}


// ---------- Send money (PayChangu, Airtel Money / TNM Mpamba) ----------
// No balance is held: the sender's mobile money is charged, and as soon as that succeeds the same
// amount is paid out to the receiver's mobile money number. Needs the PAYCHANGU_SECRET secret.
const PC = 'https://api.paychangu.com';
const MAX_SEND = 500000; // MWK per transfer
function toFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
}
async function fsPatch(env, token, path, data) {
  const mask = Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}?${mask}`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFs(v)])) }),
  });
  if (!r.ok) throw new Error(`firestore write ${r.status} ${(await r.text()).slice(0, 200)}`);
}
async function pc(env, path, init = {}) {
  const r = await fetch(`${PC}${path}`, {
    ...init,
    headers: { accept: 'application/json', 'content-type': 'application/json', authorization: `Bearer ${env.PAYCHANGU_SECRET}`, ...(init.headers || {}) },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) console.error('paychangu', path, r.status, JSON.stringify(body).slice(0, 300));
  return { ok: r.ok, status: r.status, body };
}
async function operatorId(env, kind) {
  const cached = await env.KEYS.get(`pc-op-${kind}`);
  if (cached) return cached;
  const { body } = await pc(env, '/mobile-money');
  const list = Array.isArray(body?.data) ? body.data : [];
  const want = kind === 'airtel' ? /airtel/i : /tnm|mpamba/i;
  const op = list.find((o) => want.test(o.name || ''));
  if (!op) throw new Error(`operator ${kind} not found`);
  await env.KEYS.put(`pc-op-${kind}`, op.ref_id, { expirationTtl: 86400 });
  return op.ref_id;
}
const localNumber = (m) => {
  const d = String(m || '').replace(/\D/g, '');
  return d.startsWith('265') ? `0${d.slice(3)}` : d.startsWith('0') ? d : `0${d}`;
};
const opOf = (m) => (/^0(99|98|97|96|95)/.test(localNumber(m)) ? 'airtel' : /^0(88|89|87|86|85)/.test(localNumber(m)) ? 'tnm' : null);

async function payStart(env, origin, uid, body) {
  if (!env.PAYCHANGU_SECRET) return { status: 503, body: { error: 'not_ready', message: 'Send money is being set up.' } };
  const amount = Math.round(Number(body.amount));
  const to = String(body.to || '');
  const from = localNumber(body.fromMobile);
  if (!(amount >= 100 && amount <= MAX_SEND)) return { status: 400, body: { error: 'amount', message: `Send between MK 100 and MK ${MAX_SEND.toLocaleString()}.` } };
  if (!to || to === uid) return { status: 400, body: { error: 'to' } };
  const fromOp = opOf(from);
  if (!fromOp || from.length !== 10) return { status: 400, body: { error: 'from', message: 'Use an Airtel Money (099…) or TNM Mpamba (088…) number.' } };
  const token = await googleToken(env, origin);
  const [sender, receiver, payout] = await Promise.all([fsGet(env, token, `users/${uid}`), fsGet(env, token, `users/${to}`), fsGet(env, token, `payouts/${to}`)]);
  if (!sender || sender.status !== 'active' || !receiver) return { status: 403, body: { error: 'not allowed' } };
  if (!payout?.mobile || !opOf(payout.mobile)) return { status: 409, body: { error: 'no_receiver_number', message: `${receiver.name || 'They'} hasn't added a mobile money number yet.` } };
  const id = `EC-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`.toUpperCase();
  await fsPatch(env, token, `payments/${id}`, {
    from: uid, to, fromName: sender.name || '', toName: receiver.name || '', amount, currency: 'MWK',
    fromMobile: `${from.slice(0, 3)}••••${from.slice(-3)}`, fromOperator: fromOp, toOperator: opOf(payout.mobile),
    note: String(body.note || '').slice(0, 120), chatId: String(body.chatId || '').slice(0, 200),
    members: [uid, to], status: 'charging', createdAt: new Date(), updatedAt: new Date(),
  });
  const charge = await pc(env, '/mobile-money/payments/initialize', {
    method: 'POST',
    body: JSON.stringify({ mobile: from, mobile_money_operator_ref_id: await operatorId(env, fromOp), amount: String(amount), charge_id: id, first_name: (sender.name || '').split(' ')[0] || undefined }),
  });
  if (!charge.ok) {
    await fsPatch(env, token, `payments/${id}`, { status: 'failed', updatedAt: new Date() });
    return { status: 502, body: { error: 'charge_failed', message: charge.body?.message || 'Mobile money did not accept the request.', id } };
  }
  return { status: 200, body: { id, status: 'charging' } };
}

/** Checks the charge; once it succeeded, pays the receiver (once). Safe to call again and again. */
async function payStatus(env, origin, uid, id) {
  if (!env.PAYCHANGU_SECRET) return { status: 503, body: { error: 'not_ready' } };
  const token = await googleToken(env, origin);
  const p = await fsGet(env, token, `payments/${id}`);
  if (!p || !(p.members || []).includes(uid)) return { status: 404, body: { error: 'not found' } };
  if (['paid', 'failed', 'payout_failed'].includes(p.status)) return { status: 200, body: { id, status: p.status } };
  if (p.status === 'charging') {
    const v = await pc(env, `/mobile-money/payments/${encodeURIComponent(id)}/verify`);
    const st = String(v.body?.data?.status || v.body?.status || '').toLowerCase();
    if (['failed', 'cancelled', 'canceled', 'declined', 'expired'].includes(st)) {
      await fsPatch(env, token, `payments/${id}`, { status: 'failed', updatedAt: new Date() });
      return { status: 200, body: { id, status: 'failed' } };
    }
    if (st !== 'success' && st !== 'successful') return { status: 200, body: { id, status: 'charging' } };
    // Charged: claim the payout step so it only ever runs once.
    if (await env.KEYS.get(`pay-out-${id}`)) return { status: 200, body: { id, status: 'paying' } };
    await env.KEYS.put(`pay-out-${id}`, '1', { expirationTtl: 30 * 86400 });
    await fsPatch(env, token, `payments/${id}`, { status: 'paying', updatedAt: new Date() });
    const payout = await fsGet(env, token, `payouts/${p.to}`);
    const out = await pc(env, '/mobile-money/payouts/initialize', {
      method: 'POST',
      body: JSON.stringify({ mobile: localNumber(payout?.mobile), mobile_money_operator_ref_id: await operatorId(env, opOf(payout?.mobile)), amount: String(p.amount), charge_id: `${id}-OUT` }),
    });
    const done = out.ok ? 'paid' : 'payout_failed';
    await fsPatch(env, token, `payments/${id}`, { status: done, updatedAt: new Date() });
    if (done === 'paid') await sendPush(env, token, p.to, { notification: { title: `${p.fromName || 'Someone'} sent you MK ${Number(p.amount).toLocaleString()}`, body: 'It is on its way to your mobile money.' }, android: { priority: 'HIGH', notification: { channel_id: 'messages' } } }).catch(() => {});
    return { status: 200, body: { id, status: done } };
  }
  return { status: 200, body: { id, status: p.status } };
}


// ---------- Reels: video files kept in the R2 bucket bound as env.REELS ----------
const REEL_MAX_BYTES = 100 * 1024 * 1024;
const REEL_MAX_PER_USER = 50; // one person cannot fill the free bucket
const REEL_TYPES = ['video/mp4', 'video/quicktime', 'video/3gpp', 'video/webm'];
const REEL_KEY = /^reels\/([A-Za-z0-9]{6,64})\/([A-Za-z0-9_-]{1,64}\.(?:mp4|mov|3gp|webm))$/;
const reelHeaders = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, range', 'access-control-allow-methods': 'GET, PUT, DELETE', 'access-control-expose-headers': 'content-range, accept-ranges, content-length' };

/** Public playback with Range support, so the video can start and seek without a full download. */
async function reelGet(request, env, key) {
  if (!env.REELS) return json({ error: 'reels not set up' }, 503);
  const range = request.headers.get('range');
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  let opts;
  if (m && (m[1] || m[2])) opts = { range: m[1] === '' ? { suffix: Number(m[2]) } : m[2] === '' ? { offset: Number(m[1]) } : { offset: Number(m[1]), length: Number(m[2]) - Number(m[1]) + 1 } };
  const head = await env.REELS.head(key);
  if (!head) return json({ error: 'not found' }, 404);
  const obj = await env.REELS.get(key, opts);
  if (!obj) return json({ error: 'not found' }, 404);
  const size = head.size;
  const h = new Headers({ ...reelHeaders, 'content-type': head.httpMetadata?.contentType || 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' });
  if (opts) {
    const r = obj.range || {};
    const start = r.offset ?? (r.suffix !== undefined ? Math.max(0, size - r.suffix) : 0);
    const len = r.length ?? (r.suffix !== undefined ? Math.min(size, r.suffix) : size - start);
    h.set('content-range', `bytes ${start}-${start + len - 1}/${size}`);
    h.set('content-length', String(len));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set('content-length', String(size));
  return new Response(obj.body, { status: 200, headers: h });
}

/** PUT /reel/up uploads for the signed-in person only; DELETE /reel/{uid}/{file} removes their own file. */
async function reelWrite(request, env, uid, pathname) {
  if (!env.REELS) return json({ error: 'reels not set up' }, 503);
  if (request.method === 'PUT' && pathname === '/reel/up') {
    const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!REEL_TYPES.includes(type)) return json({ error: 'only video files are allowed' }, 415);
    const len = Number(request.headers.get('content-length') || 0);
    if (!len || len > REEL_MAX_BYTES) return json({ error: 'video must be under 100 MB' }, 413);
    const mine = await env.REELS.list({ prefix: `reels/${uid}/`, limit: REEL_MAX_PER_USER });
    if (mine.objects.length >= REEL_MAX_PER_USER) return json({ error: `You have ${REEL_MAX_PER_USER} reels. Delete one to add another.` }, 429);
    const ext = type === 'video/quicktime' ? 'mov' : type === 'video/3gpp' ? '3gp' : type === 'video/webm' ? 'webm' : 'mp4';
    const rnd = crypto.getRandomValues(new Uint8Array(9)).reduce((a, b) => a + b.toString(36).padStart(2, '0'), '');
    const key = `reels/${uid}/${Date.now().toString(36)}${rnd}.${ext}`;
    const obj = await env.REELS.put(key, request.body, { httpMetadata: { contentType: type } });
    if (obj.size > REEL_MAX_BYTES) { await env.REELS.delete(key); return json({ error: 'video must be under 100 MB' }, 413); }
    return json({ path: key, size: obj.size });
  }
  if (request.method === 'DELETE') {
    const key = pathname.slice(1).replace(/^reel\//, 'reels/');
    const m = REEL_KEY.exec(key);
    if (!m || m[1] !== uid) return json({ error: 'not allowed' }, 403);
    await env.REELS.delete(key);
    return json({ ok: true });
  }
  return json({ error: 'not found' }, 404);
}


// ---------- Back office (ERP) for EfuLogistix and Technologies: read-only summaries ----------
// POST /erp/summary { p_day } and POST /erp/people { p_since, p_after?, p_limit? } with header X-Erp-Key.
// The key is checked against ERP_KEY_HASH (secret: SHA-256 hex of the key); the key itself is kept
// only in the back office settings. Both routes only read; never chats, posts or money details.
const DAY_MS = 24 * 3600_000;
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function erpAllowed(env, got) {
  if (!env.ERP_KEY_HASH || !got) return false;
  const h = hex(await crypto.subtle.digest('SHA-256', enc.encode(got)));
  const want = String(env.ERP_KEY_HASH).toLowerCase();
  if (h.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}
const fsDocs = (env) => `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const ts = (ms) => ({ timestampValue: new Date(ms).toISOString() });
const ff = (field, op, value) => ({ fieldFilter: { field: { fieldPath: field }, op, value } });
const where = (...f) => (f.length === 1 ? f[0] : { compositeFilter: { op: 'AND', filters: f } });
async function fsPost(env, token, path, body) {
  const r = await fetch(`https://firestore.googleapis.com/v1/${fsDocs(env)}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`firestore ${path} ${r.status} ${(await r.text()).slice(0, 800)}`);
  return r.json();
}
async function fsAggregate(env, token, collectionId, all, filter, agg = { count: {} }) {
  const out = await fsPost(env, token, ':runAggregationQuery', {
    structuredAggregationQuery: { structuredQuery: { from: [{ collectionId, allDescendants: all }], ...(filter ? { where: filter } : {}) }, aggregations: [{ alias: 'v', ...agg }] },
  });
  // The answer can come after progress messages that carry no result.
  const hit = (Array.isArray(out) ? out : []).find((m) => m?.result?.aggregateFields?.v);
  return Number(fsValue(hit?.result?.aggregateFields?.v)) || 0;
}
/** Every document matching, read in pages of 1,000 so nobody is cut off. */
async function fsAll(env, token, collectionId, all, filter, orderField) {
  const docs = [];
  let cursor = null;
  for (;;) {
    const q = { from: [{ collectionId, allDescendants: all }], where: filter, orderBy: [{ field: { fieldPath: orderField } }, { field: { fieldPath: '__name__' } }], limit: 1000 };
    if (cursor) q.startAt = { values: cursor, before: false };
    const rows = (await fsPost(env, token, ':runQuery', { structuredQuery: q })).filter((x) => x.document).map((x) => x.document);
    docs.push(...rows);
    if (rows.length < 1000) return docs;
    const last = rows[rows.length - 1];
    const raw = orderField.split('.').reduce((f, k, i) => (i === 0 ? f?.[k] : f?.mapValue?.fields?.[k]), last.fields);
    cursor = [raw, { referenceValue: last.name }];
  }
}
function malawiDay(v) {
  const day = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);
  const from = Date.parse(`${day}T00:00:00+02:00`);
  return { day, from, to: from + DAY_MS };
}
export async function erpSummary(env, origin, body) {
  const { day, from, to } = malawiDay(body?.p_day);
  const token = await googleToken(env, origin);
  const range = (f) => where(ff(f, 'GREATER_THAN_OR_EQUAL', ts(from)), ff(f, 'LESS_THAN', ts(to)));
  // One missing index must not hide every number: a failed count shows 0 and is named in `warnings`.
  const warnings = [];
  const safe = (name, p) => p.catch((e) => { console.error('erp stat failed', name, String(e).slice(0, 300)); warnings.push(name); return 0; });
  const [active, joined, listings, reports, optedIn, fees] = await Promise.all([
    safe('active_users', fsAggregate(env, token, 'users', false, range('lastActiveAt'))),
    safe('new_users', fsAggregate(env, token, 'users', false, range('createdAt'))),
    safe('listings_new', fsAggregate(env, token, 'listings', false, range('createdAt'))),
    safe('reports_open', fsAggregate(env, token, 'reports', false, ff('status', 'EQUAL', { stringValue: 'open' }))),
    // The "Messages from EfuLogistix and Technologies" switch (settings.companyMessages) in users/{uid}/private/account.
    safe('messages_opted_in', fsAggregate(env, token, 'private', true, ff('settings.companyMessages', 'EQUAL', { booleanValue: true }))),
    safe('market_fees', fsAggregate(env, token, 'ledger', false, range('createdAt'), { sum: { field: { fieldPath: 'feeMWK' } } })),
  ]);
  if (warnings.length >= 6) throw new Error('every stat failed: ' + warnings.join(','));
  return { day, stats: { active_users: active, new_users: joined, listings_new: listings, reports_open: reports, market_fees: fees, messages_opted_in: optedIn }, ...(warnings.length ? { warnings } : {}) };
}
export async function erpPeople(env, origin, body) {
  const sinceMs = Date.parse(String(body?.p_since ?? ''));
  const since = ts(Number.isFinite(sinceMs) ? sinceMs : 0);
  const after = typeof body?.p_after === 'string' ? body.p_after : '';
  const limit = Math.max(1, Math.min(Number(body?.p_limit) || 1000, 5000));
  const token = await googleToken(env, origin);
  const [active, joined, consent] = await Promise.all([
    fsAll(env, token, 'users', false, ff('lastActiveAt', 'GREATER_THAN_OR_EQUAL', since), 'lastActiveAt'),
    fsAll(env, token, 'users', false, ff('createdAt', 'GREATER_THAN_OR_EQUAL', since), 'createdAt'),
    fsAll(env, token, 'private', true, ff('settings.companyMessagesAt', 'GREATER_THAN_OR_EQUAL', since), 'settings.companyMessagesAt'),
  ]);
  const base = fsDocs(env);
  const uidOf = (name) => name.slice(base.length + 1).split('/')[1];
  const uids = new Set([...active, ...joined].map((d) => uidOf(d.name)));
  for (const p of consent) if (/\/users\/[^/]+\/private\/account$/.test(p.name)) uids.add(uidOf(p.name));
  const ids = [...uids];
  const docs = new Map();
  for (let i = 0; i < ids.length; i += 150) {
    const part = ids.slice(i, i + 150);
    const names = part.flatMap((u) => [`${base}/users/${u}`, `${base}/users/${u}/private/account`]);
    for (const r of await fsPost(env, token, ':batchGet', { documents: names })) if (r.found) docs.set(r.found.name, fsFields(r.found.fields || {}));
  }
  const iso = (ms) => (typeof ms === 'number' && Number.isFinite(ms) ? new Date(ms).toISOString() : null);
  return ids
    .map((u) => ({ u: docs.get(`${base}/users/${u}`), p: docs.get(`${base}/users/${u}/private/account`) }))
    .filter(({ u, p }) => u && p && typeof p.phone === 'string')
    .map(({ u, p }) => ({
      phone: p.phone,
      name: u.name ?? null,
      role: u.accountType ?? 'personal',
      joined_at: iso(u.createdAt),
      last_active_at: iso(u.lastActiveAt),
      count: Number(u.counts?.sales) || 0,
      messages_consent: p.settings?.companyMessages === true,
    }))
    .filter((x) => x.phone > after)
    .sort((a, b) => (a.phone < b.phone ? -1 : a.phone > b.phone ? 1 : 0))
    .slice(0, limit);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = url.origin;
    if (request.method === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, range', 'access-control-allow-methods': 'POST, GET, PUT, DELETE' } });
    // OpenID discovery, so Google can check the tokens this Worker signs for itself.
    if (request.method === 'GET' && url.pathname === '/.well-known/openid-configuration')
      return json({ issuer: origin, jwks_uri: `${origin}/jwks`, id_token_signing_alg_values_supported: ['RS256'], response_types_supported: ['id_token'], subject_types_supported: ['public'] });
    if (request.method === 'GET' && url.pathname === '/jwks') return json(await publicJwks(env));
    const reelPath = /^\/reel\/([A-Za-z0-9]{6,64})\/([A-Za-z0-9_-]{1,64}\.(?:mp4|mov|3gp|webm))$/.exec(url.pathname);
    if (reelPath && (request.method === 'GET' || request.method === 'HEAD')) return reelGet(request, env, `reels/${reelPath[1]}/${reelPath[2]}`);
    if ((request.method === 'PUT' && url.pathname === '/reel/up') || (request.method === 'DELETE' && reelPath)) {
      let ruid;
      try {
        ruid = await verifyFirebase((request.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), env.FIREBASE_PROJECT_ID);
      } catch (e) {
        return json({ error: 'sign in required' }, 401);
      }
      return reelWrite(request, env, ruid, url.pathname);
    }
    if (request.method === 'POST' && (url.pathname === '/erp/summary' || url.pathname === '/erp/people')) {
      if (!(await erpAllowed(env, request.headers.get('x-erp-key') || ''))) return json({ error: 'no' }, 401);
      const body = await request.json().catch(() => ({}));
      try {
        return json(url.pathname === '/erp/summary' ? await erpSummary(env, origin, body) : await erpPeople(env, origin, body));
      } catch (e) {
        console.error('erp failed', String(e));
        return json({ error: 'not available' }, 502);
      }
    }
    if (request.method !== 'POST' || !['/token', '/notify', '/signout-all', '/pay/start', '/pay/status'].includes(url.pathname)) return json({ error: 'not found' }, 404);
    let uid;
    try {
      const auth = request.headers.get('authorization') || '';
      uid = await verifyFirebase(auth.replace(/^Bearer\s+/i, ''), env.FIREBASE_PROJECT_ID);
    } catch (e) {
      return json({ error: 'sign in required' }, 401);
    }
    if (url.pathname === '/signout-all') {
      try {
        await signOutAll(env, origin, uid);
        return json({ ok: true });
      } catch (e) {
        console.error('signout-all failed', String(e));
        return json({ error: 'not available' }, 502);
      }
    }
    if (url.pathname === '/pay/start' || url.pathname === '/pay/status') {
      const body = await request.json().catch(() => ({}));
      try {
        const r = url.pathname === '/pay/start' ? await payStart(env, origin, uid, body) : await payStatus(env, origin, uid, String(body.id || ''));
        return json(r.body, r.status);
      } catch (e) {
        console.error('pay failed', String(e));
        return json({ error: 'pay_error', message: 'Payment service is not available right now.' }, 502);
      }
    }
    if (url.pathname === '/notify') {
      const { kind, id } = await request.json().catch(() => ({}));
      try {
        const r = await notify(env, origin, uid, kind, id);
        return json(r.body, r.status);
      } catch (e) {
        console.error('notify failed', String(e));
        return json({ error: 'push not available' }, 502);
      }
    }
    if (!env.AGORA_APP_CERT) return json({ error: 'AGORA_APP_CERT secret is not set' }, 500);
    const { channel } = await request.json().catch(() => ({}));
    if (typeof channel !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(channel)) return json({ error: 'bad channel' }, 400);
    const token = await rtcToken(env.AGORA_APP_ID, env.AGORA_APP_CERT, channel, 0, TOKEN_SECONDS);
    return json({ token, appId: env.AGORA_APP_ID, expiresIn: TOKEN_SECONDS });
  },
};
