import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from '@react-native-firebase/firestore';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import nacl from 'tweetnacl';
import * as core from './e2eeCore';
import { db } from './firebase';
import type { Chat, Message } from './types';

/**
 * End-to-end encryption glue. The private key lives only in the phone's secure storage (and, sealed
 * with the person's PIN, in users/{uid}/e2ee/backup, which only that person can read).
 * Crypto itself is in e2eeCore.ts (tested by scripts/test-e2ee.ts).
 */
nacl.setPRNG((x, n) => x.set(getRandomBytes(n)));

export const CANNOT_READ = '🔒 This message cannot be read on this phone';

let myUid: string | null = null;
let mySk: Uint8Array | null = null;
const pkCache = new Map<string, Uint8Array>();
const keyCache = new Map<string, Uint8Array>();
const mediaKeys = new Map<string, string>();

let resolveReady: () => void = () => {};
const readyP = new Promise<void>((res) => (resolveReady = res));
/** Resolves once the first startE2ee has finished, so reads do not race the key loading. */
export const whenE2eeReady = () => readyP;

const skName = (uid: string) => `efuchat_e2ee_sk_${uid}`;

export type E2eeStatus = 'ready' | 'needs_pin' | 'needs_backup';

/** Called after sign-in. Makes or loads this phone's key and publishes the public key. */
export async function startE2ee(uid: string): Promise<E2eeStatus> {
  try {
    return await startInner(uid);
  } finally {
    resolveReady();
  }
}

async function startInner(uid: string): Promise<E2eeStatus> {
  if (myUid !== uid) {
    myUid = uid;
    mySk = null;
    pkCache.clear();
    keyCache.clear();
  }
  const stored = await SecureStore.getItemAsync(skName(uid));
  const profile = await getDoc(doc(db, 'users', uid));
  const publishedPk = profile.get('e2eePk') as string | undefined;
  if (stored) {
    mySk = core.unb64(stored);
    const pk = core.b64(core.publicFromSecret(mySk));
    if (publishedPk === pk) return (await hasBackup(uid)) ? 'ready' : 'needs_backup';
    // The profile has another key (the key was reset elsewhere): this phone's key no longer matches.
    if (publishedPk) {
      mySk = null;
      await SecureStore.deleteItemAsync(skName(uid));
      return 'needs_pin';
    }
    await publishKey(uid, pk);
    return (await hasBackup(uid)) ? 'ready' : 'needs_backup';
  }
  if (publishedPk) return 'needs_pin'; // a key exists elsewhere: restore it with the PIN, or reset
  await createKey(uid);
  return 'needs_backup';
}

async function createKey(uid: string) {
  const kp = core.newIdentity();
  await publishKey(uid, core.b64(kp.publicKey));
  await SecureStore.setItemAsync(skName(uid), core.b64(kp.secretKey));
  mySk = kp.secretKey;
  keyCache.clear();
}

const publishKey = (uid: string, pk: string) => updateDoc(doc(db, 'users', uid), { e2eePk: pk });
const backupRef = (uid: string) => doc(db, 'users', uid, 'e2ee', 'backup');

async function hasBackup(uid: string) {
  return getDoc(backupRef(uid)).then((s) => s.exists(), () => false);
}

export const isPinOk = (pin: string) => /^\d{6,12}$/.test(pin);

/** Seals the private key with the PIN and stores it, so a new phone can get the chats back. */
export async function savePinBackup(pin: string) {
  if (!myUid || !mySk) throw new Error('Encryption is not ready');
  if (!isPinOk(pin)) throw new Error('Use 6 to 12 digits');
  const sealed = await core.sealSecret(mySk, pin);
  await setDoc(backupRef(myUid), { ...sealed, v: 1, updatedAt: serverTimestamp() });
}

/** New phone: opens the stored backup with the PIN. Throws "Wrong PIN" if it does not open. */
export async function restoreWithPin(pin: string) {
  if (!myUid) throw new Error('Encryption is not ready');
  const snap = await getDoc(backupRef(myUid));
  if (!snap.exists()) throw new Error('No backup found');
  let sk: Uint8Array;
  try {
    sk = await core.openSecret(snap.data() as { salt: string; box: string }, pin);
  } catch {
    throw new Error('Wrong PIN');
  }
  const profile = await getDoc(doc(db, 'users', myUid));
  if (core.b64(core.publicFromSecret(sk)) !== profile.get('e2eePk')) throw new Error('This backup is out of date');
  await SecureStore.setItemAsync(skName(myUid), core.b64(sk));
  mySk = sk;
  keyCache.clear();
}

/** Forgot the PIN or lost the phone with no backup: start fresh. Old messages cannot be read again. */
export async function resetEncryption() {
  if (!myUid) throw new Error('Encryption is not ready');
  await createKey(myUid);
}

export const e2eeReady = () => !!mySk;

/** My own and other people's public keys, for the security code screen. */
export async function publicKeyOf(uid: string): Promise<Uint8Array> {
  const hit = pkCache.get(uid);
  if (hit) return hit;
  const pk = (await getDoc(doc(db, 'users', uid))).get('e2eePk') as string | undefined;
  if (!pk) throw new NotReady(uid);
  const bytes = core.unb64(pk);
  pkCache.set(uid, bytes);
  return bytes;
}

export class NotReady extends Error {
  constructor(public uid: string) {
    super('This person has not turned on private messages yet. Ask them to open EfuChat.');
  }
}

export async function codeFor(otherUid: string) {
  if (!myUid || !mySk) throw new Error('Encryption is not ready');
  return core.securityCode(core.publicFromSecret(mySk), await publicKeyOf(otherUid));
}

async function loadChat(chatId: string): Promise<Chat> {
  const s = await getDoc(doc(db, 'chats', chatId));
  if (!s.exists()) throw new Error('chat missing');
  return { id: s.id, ...s.data() } as Chat;
}

/** The key for a chat (direct: from both people's keys; group: the unwrapped group key for that epoch). */
async function chatKey(chatId: string, kv?: number, known?: Chat): Promise<{ key: Uint8Array; kv?: number }> {
  if (!myUid || !mySk) throw new Error('Encryption is not ready');
  const chat = known ?? (await loadChat(chatId));
  if (chat.type === 'direct') {
    const other = chat.members.find((m) => m !== myUid) ?? myUid;
    const ck = `d:${chatId}:${other}`;
    let key = keyCache.get(ck);
    if (!key) {
      key = core.directKey(await publicKeyOf(other), mySk);
      keyCache.set(ck, key);
    }
    return { key };
  }
  const epoch = kv ?? chat.gv ?? 1;
  const ck = `g:${chatId}:${epoch}`;
  let key = keyCache.get(ck);
  if (!key) {
    let entry = chat.gkeys?.[String(epoch)];
    if (!entry?.keys?.[myUid]) {
      const fresh = await loadChat(chatId);
      entry = fresh.gkeys?.[String(epoch)];
    }
    const wrapped = entry?.keys?.[myUid];
    if (!entry || !wrapped) throw new Error('no key for this phone');
    // "from" says who wrapped each key (people added later, or who joined by a link); older entries use "by".
    key = core.unwrapKey(wrapped, await publicKeyOf(entry.from?.[myUid] ?? entry.by), mySk);
    keyCache.set(ck, key);
  }
  return { key, kv: epoch };
}

// ---------- groups ----------

/** A fresh group key for the given members, wrapped for each. Used when creating a group and when someone is removed. */
export async function makeGroupKeys(memberUids: string[], epoch: number) {
  if (!myUid || !mySk) throw new Error('Encryption is not ready');
  const gk = core.newGroupKey();
  const keys: Record<string, string> = {};
  for (const uid of memberUids) keys[uid] = core.wrapKey(gk, await publicKeyOf(uid), mySk);
  keyCache.set(`g:new:${epoch}`, gk);
  return { gk, entry: { by: myUid, keys } };
}

/** Wraps the current group key for new members (they read from this epoch on). */
export async function wrapCurrentGroupKey(chat: Chat, newUids: string[]) {
  if (!myUid || !mySk) throw new Error('Encryption is not ready');
  const { key, kv } = await chatKey(chat.id, undefined, chat);
  const wrapped: Record<string, string> = {};
  for (const uid of newUids) wrapped[uid] = core.wrapKey(key, await publicKeyOf(uid), mySk);
  return { epoch: kv ?? 1, wrapped, by: myUid };
}

/** Invite link: seals the current group key with a new secret. The secret goes only into the link. */
export async function makeInviteSeal(chat: Chat) {
  const { key, kv } = await chatKey(chat.id, undefined, chat);
  const secret = core.newInviteSecret();
  return { secret, sealed: core.sealForInvite(key, secret), epoch: kv ?? 1 };
}

/** Joining by link: opens the group key with the link secret and wraps it for myself. */
export async function joinWrap(sealed: string, secret: string) {
  if (!myUid || !mySk) throw new Error('Encryption is not ready');
  const gk = core.openFromInvite(sealed, secret);
  return { gk, wrapped: core.wrapKey(gk, core.publicFromSecret(mySk), mySk), by: myUid };
}

/** Remember a freshly made key so the creator can use it before the chat document comes back. */
export function rememberGroupKey(chatId: string, epoch: number, gk: Uint8Array) {
  keyCache.set(`g:${chatId}:${epoch}`, gk);
}

// ---------- messages ----------

type Payload = {
  text?: string;
  replyTo?: { id: string; from: string; name: string; text: string };
  location?: Message['location'];
  contact?: Message['contact'];
  media?: Record<string, unknown>;
  forwarded?: boolean;
};

export async function encryptPayload(chat: Chat, payload: Payload) {
  const { key, kv } = await chatKey(chat.id, undefined, chat);
  return { enc: core.encryptJson(key, payload), ...(kv ? { kv } : {}) };
}

/** Encrypts a short text (chat-list preview, pinned message). */
export async function encryptText(chat: Chat, text: string) {
  const { key, kv } = await chatKey(chat.id, undefined, chat);
  return { enc: core.encryptJson(key, { text }), ...(kv ? { kv } : {}) };
}
export async function encryptTextFor(chatId: string, text: string) {
  const { key, kv } = await chatKey(chatId);
  return { enc: core.encryptJson(key, { text }), ...(kv ? { kv } : {}) };
}

async function readText(chat: Chat, enc: string, kv?: number) {
  try {
    const { key } = await chatKey(chat.id, kv, chat);
    return (core.decryptJson(key, enc) as { text?: string }).text ?? '';
  } catch {
    return CANNOT_READ;
  }
}

/** Turns stored messages back into readable ones. Messages without "enc" (money, calls, deleted) pass through. */
export async function decryptMessages(chatId: string, msgs: Message[]): Promise<Message[]> {
  if (!msgs.some((m) => m.enc)) return msgs;
  await readyP;
  let chat: Chat | undefined;
  try {
    chat = await loadChat(chatId);
  } catch {
    // fall through: each message then shows as unreadable
  }
  return Promise.all(
    msgs.map(async (m) => {
      if (!m.enc) return m;
      try {
        const { key } = await chatKey(chatId, m.kv, chat);
        const p = core.decryptJson<Payload>(key, m.enc);
        const media = m.media ? ({ ...m.media, ...(p.media ?? {}) } as Message['media']) : undefined;
        if (media && typeof p.media?.key === 'string') mediaKeys.set(`${chatId}/${media.id}`, p.media.key);
        return { ...m, text: p.text ?? '', replyTo: p.replyTo, location: p.location, contact: p.contact, media, ...(p.forwarded ? { forwarded: true } : {}) };
      } catch {
        return { ...m, text: CANNOT_READ };
      }
    }),
  );
}

/** Chat-list preview and pinned message, readable. */
export async function decryptChat(chat: Chat): Promise<Chat> {
  if (!chat.lastMessage?.enc && !chat.pinned?.enc) return chat;
  await readyP;
  const out = { ...chat };
  if (chat.lastMessage?.enc) out.lastMessage = { ...chat.lastMessage, text: await readText(chat, chat.lastMessage.enc, chat.lastMessage.kv) };
  if (chat.pinned?.enc) out.pinned = { ...chat.pinned, text: await readText(chat, chat.pinned.enc, chat.pinned.kv) };
  return out;
}

// ---------- files ----------

/** Encrypts a photo or file for upload; the returned key goes inside the encrypted message. */
export const encryptFile = (b64data: string) => core.encryptFile(b64data);

export function mediaKeyFor(chatId: string, mediaId: string) {
  return mediaKeys.get(`${chatId}/${mediaId}`);
}
export const decryptFile = (data: string, key: string) => core.decryptFile(data, key);

/** Delete my account: forget this phone's key. (The sealed backup is deleted by account.ts.) */
export async function forgetKey(uid: string) {
  await SecureStore.deleteItemAsync(skName(uid)).catch(() => {});
  mySk = null;
  keyCache.clear();
}
