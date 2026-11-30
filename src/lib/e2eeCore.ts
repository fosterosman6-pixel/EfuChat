import nacl from 'tweetnacl';
import { scrypt } from 'scrypt-js';

/**
 * End-to-end encryption core: no phone, database or network code in here, so it can be tested on its own.
 * - Identity: one box key pair per person (public key on the profile, private key only on the phone).
 * - Direct chat key: nacl.box.before(their public key, my private key); the same 32 bytes on both phones.
 * - Group key: one random 32-byte key per "epoch"; wrapped (boxed) separately for each member.
 * - Message: secretbox with a fresh random 24-byte nonce. Wire format "e1:" + base64(nonce + ciphertext).
 * - PIN backup: the private key sealed with a key scrypt-derived from the PIN.
 */
export const PREFIX = 'e1:';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function b64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
}
export function unb64(s: string): Uint8Array {
  const clean = s.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64.indexOf(clean[i]), b = B64.indexOf(clean[i + 1]), c = i + 2 < clean.length ? B64.indexOf(clean[i + 2]) : 0, d = i + 3 < clean.length ? B64.indexOf(clean[i + 3]) : 0;
    if (a < 0 || b < 0 || c < 0 || d < 0) throw new Error('bad base64');
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}
const utf8 = (s: string) => {
  const e = encodeURIComponent(s), out: number[] = [];
  for (let i = 0; i < e.length; i++) {
    if (e[i] === '%') { out.push(parseInt(e.slice(i + 1, i + 3), 16)); i += 2; } else out.push(e.charCodeAt(i));
  }
  return new Uint8Array(out);
};
const unutf8 = (b: Uint8Array) => {
  let s = '';
  for (const x of b) s += '%' + x.toString(16).padStart(2, '0');
  return decodeURIComponent(s);
};

export const newIdentity = () => nacl.box.keyPair();
export const publicFromSecret = (sk: Uint8Array) => nacl.box.keyPair.fromSecretKey(sk).publicKey;
export const directKey = (theirPk: Uint8Array, mySk: Uint8Array) => nacl.box.before(theirPk, mySk);
export const newGroupKey = () => nacl.randomBytes(32);

function seal(key: Uint8Array, data: Uint8Array) {
  const nonce = nacl.randomBytes(24);
  const box = nacl.secretbox(data, nonce, key);
  const out = new Uint8Array(24 + box.length);
  out.set(nonce);
  out.set(box, 24);
  return out;
}
function unseal(key: Uint8Array, data: Uint8Array) {
  const opened = nacl.secretbox.open(data.slice(24), data.slice(0, 24), key);
  if (!opened) throw new Error('cannot decrypt');
  return opened;
}

export function encryptJson(key: Uint8Array, value: unknown): string {
  return PREFIX + b64(seal(key, utf8(JSON.stringify(value))));
}
export function decryptJson<T = unknown>(key: Uint8Array, wire: string): T {
  if (!wire.startsWith(PREFIX)) throw new Error('not encrypted');
  return JSON.parse(unutf8(unseal(key, unb64(wire.slice(PREFIX.length))))) as T;
}

/** Encrypts raw bytes (a photo or voice note); returns a base64 string and the one-off key. */
export function encryptFile(bytesB64: string) {
  const key = nacl.randomBytes(32);
  return { data: b64(seal(key, unb64(bytesB64))), key: b64(key) };
}
export function decryptFile(dataB64: string, keyB64: string): string {
  return b64(unseal(unb64(keyB64), unb64(dataB64)));
}

/** Invite links: the group key sealed with a secret that only lives in the link (never sent to the server). */
export const newInviteSecret = () => b64(nacl.randomBytes(16)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function inviteKey(secret: string) {
  return nacl.hash(utf8('efuchat-invite:' + secret)).slice(0, 32);
}
export const sealForInvite = (groupKey: Uint8Array, secret: string) => b64(seal(inviteKey(secret), groupKey));
export const openFromInvite = (sealed: string, secret: string) => unseal(inviteKey(secret), unb64(sealed));

/** Wraps a group key for one member (boxed from the sender to that member). */
export function wrapKey(groupKey: Uint8Array, memberPk: Uint8Array, mySk: Uint8Array): string {
  const nonce = nacl.randomBytes(24);
  const box = nacl.box(groupKey, nonce, memberPk, mySk);
  const out = new Uint8Array(24 + box.length);
  out.set(nonce);
  out.set(box, 24);
  return b64(out);
}
export function unwrapKey(wrapped: string, senderPk: Uint8Array, mySk: Uint8Array): Uint8Array {
  const raw = unb64(wrapped);
  const opened = nacl.box.open(raw.slice(24), raw.slice(0, 24), senderPk, mySk);
  if (!opened) throw new Error('cannot unwrap key');
  return opened;
}

/** PIN -> 32-byte key. N=2^15 makes each guess slow; a long PIN is still the real protection. */
export async function pinKey(pin: string, salt: Uint8Array, N = 1 << 15) {
  return scrypt(utf8(pin), salt, N, 8, 1, 32);
}
export async function sealSecret(sk: Uint8Array, pin: string, N?: number) {
  const salt = nacl.randomBytes(16);
  const key = await pinKey(pin, salt, N);
  return { salt: b64(salt), box: b64(seal(key, sk)) };
}
export async function openSecret(backup: { salt: string; box: string }, pin: string, N?: number) {
  const key = await pinKey(pin, unb64(backup.salt), N);
  return unseal(key, unb64(backup.box));
}

/** Eight groups of five digits that both people see for the same two public keys. */
export function securityCode(pkA: Uint8Array, pkB: Uint8Array): string[] {
  const [x, y] = b64(pkA) < b64(pkB) ? [pkA, pkB] : [pkB, pkA];
  const joined = new Uint8Array(x.length + y.length);
  joined.set(x);
  joined.set(y, x.length);
  let h: Uint8Array = nacl.hash(joined);
  for (let i = 0; i < 1000; i++) h = nacl.hash(h);
  const groups: string[] = [];
  for (let i = 0; i < 8; i++) {
    const n = (h[i * 4] * 16777216 + h[i * 4 + 1] * 65536 + h[i * 4 + 2] * 256 + h[i * 4 + 3]) % 100000;
    groups.push(String(n).padStart(5, '0'));
  }
  return groups;
}
