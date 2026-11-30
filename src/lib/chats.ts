import {
  addDoc,
  arrayRemove,
  arrayUnion,
  deleteDoc,
  deleteField,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from '@react-native-firebase/firestore';
import { decryptChat, decryptMessages, encryptPayload, encryptTextFor, encryptText, makeGroupKeys, makeInviteSeal, joinWrap, rememberGroupKey, wrapCurrentGroupKey } from './e2ee';
import { db } from './firebase';
import { notify } from './push';
import type { Chat, Message, ReplyRef, UserProfile } from './types';

export type Person = Pick<UserProfile, 'uid' | 'name'> & Partial<UserProfile>;

/** One direct chat per pair of people: the id is both uids, sorted. */
/** Runs async work on each snapshot but only delivers the newest result, so a slow decrypt never overwrites a newer one. */
function latest<T, R>(work: (x: T) => Promise<R>, cb: (r: R) => void) {
  let n = 0;
  return (x: T) => {
    const mine = ++n;
    work(x).then((r) => mine === n && cb(r), () => {});
  };
}

export function directChatId(a: string, b: string) {
  return [a, b].sort().join('_');
}

export function chatTitle(chat: Chat, me: string) {
  if (chat.type === 'group') return chat.groupName ?? 'Group';
  const other = chat.members.find((m) => m !== me) ?? me;
  return chat.names[other] ?? 'EfuChat user';
}

/** My chats, newest first. If the sorted query fails (e.g. an index problem), loads unsorted and sorts on the phone. */
export function subscribeChats(uid: string, cb: (chats: Chat[]) => void, onError?: (message: string) => void) {
  const toChats = (docs: { id: string; data: () => unknown }[]) => docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as Chat);
  const time = (c: Chat) => (c.updatedAt as { toMillis?: () => number } | null | undefined)?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
  const deliver = latest((cs: Chat[]) => Promise.all(cs.map(decryptChat)), cb);
  let fallback: (() => void) | null = null;
  const unsub = onSnapshot(
    query(collection(db, 'chats'), where('members', 'array-contains', uid), orderBy('updatedAt', 'desc'), limit(100)),
    (snap) => deliver(toChats(snap.docs)),
    (e) => {
      fallback?.();
      fallback = onSnapshot(
        query(collection(db, 'chats'), where('members', 'array-contains', uid), limit(150)),
        (snap) => deliver(toChats(snap.docs).sort((a, b) => time(b) - time(a))),
        (e2) => onError?.(String(e2?.message ?? e?.message ?? 'Could not load chats')),
      );
    },
  );
  return () => {
    unsub();
    fallback?.();
  };
}

export function subscribeChat(chatId: string, cb: (chat: Chat | null) => void) {
  const deliver = latest((c: Chat | null) => (c ? decryptChat(c) : Promise.resolve(null)), cb);
  return onSnapshot(doc(db, 'chats', chatId), (snap) => deliver(snap.exists() ? ({ id: snap.id, ...snap.data() } as Chat) : null));
}

/** Newest 200 messages. If the sorted query fails, loads unsorted and sorts on the phone; reports errors. */
export function subscribeMessages(chatId: string, cb: (msgs: Message[]) => void, onError?: (message: string) => void) {
  const toMsgs = (docs: { id: string; data: () => unknown }[]) => docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as Message);
  const time = (m: Message) => (m.createdAt as { toMillis?: () => number } | null | undefined)?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
  const deliver = latest((ms: Message[]) => decryptMessages(chatId, ms), cb);
  let fallback: (() => void) | null = null;
  const unsub = onSnapshot(
    query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'desc'), limit(200)),
    (snap) => deliver(toMsgs(snap.docs)),
    (e) => {
      fallback?.();
      fallback = onSnapshot(
        query(collection(db, 'chats', chatId, 'messages'), limit(300)),
        (snap) => deliver(toMsgs(snap.docs).sort((a, b) => time(b) - time(a)).slice(0, 200)),
        (e2) => onError?.(String(e2?.message ?? e?.message ?? 'Could not load messages')),
      );
    },
  );
  return () => {
    unsub();
    fallback?.();
  };
}

/** Creates the direct chat if it does not exist yet, and returns its id. */
export async function openDirectChat(me: Person, other: Person) {
  const id = directChatId(me.uid, other.uid);
  const ref = doc(db, 'chats', id);
  // A chat that does not exist yet can come back as "permission denied" on older rules; treat it as missing.
  const exists = await getDoc(ref).then((s) => s.exists(), () => false);
  if (!exists) {
    await setDoc(ref, {
      type: 'direct',
      members: [me.uid, other.uid],
      names: { [me.uid]: me.name, [other.uid]: other.name },
      unread: { [me.uid]: 0, [other.uid]: 0 },
      updatedAt: serverTimestamp(),
    });
  }
  return id;
}

export async function sendMessage(chat: Chat, from: string, text: string, opts: { replyTo?: ReplyRef; forwarded?: boolean } = {}) {
  const body = text.trim();
  if (!body) return;
  await postMessage(chat, from, { text: body, type: 'text' }, body, opts);
}

/** Writes a message of any kind, then bumps the chat's preview, unread counts and notifications. */
export async function postMessage(
  chat: Chat,
  from: string,
  fields: { text: string; type: Message['type']; media?: Message['media']; call?: Message['call']; location?: Message['location']; contact?: Message['contact']; money?: Message['money'] },
  preview: string,
  opts: { replyTo?: ReplyRef; forwarded?: boolean } = {},
) {
  // Money cards and call lines are written from checked server records, so they stay readable; everything else is sealed on the phone.
  const open = fields.type === 'money' || fields.type === 'call';
  const { media, ...rest } = fields;
  let sealed: Record<string, unknown>;
  if (open) {
    sealed = { ...fields, ...(opts.replyTo ? { replyTo: { ...opts.replyTo, text: opts.replyTo.text.slice(0, 200) } } : {}) };
  } else {
    const { id, kind, ...mediaRest } = media ?? ({} as NonNullable<Message['media']>);
    const payload = {
      text: rest.text,
      ...(opts.replyTo ? { replyTo: { ...opts.replyTo, text: opts.replyTo.text.slice(0, 200) } } : {}),
      ...(rest.location ? { location: rest.location } : {}),
      ...(rest.contact ? { contact: rest.contact } : {}),
      ...(media ? { media: mediaRest } : {}),
      ...(opts.forwarded ? { forwarded: true } : {}),
    };
    sealed = { type: rest.type, text: '', ...(await encryptPayload(chat, payload)), ...(media ? { media: { id, kind } } : {}) };
  }
  const previewSeal = await encryptText(chat, preview);
  await addDoc(collection(db, 'chats', chat.id, 'messages'), {
    from,
    ...sealed,
    createdAt: serverTimestamp(),
    readBy: [from],
  });
  const bumps: Record<string, unknown> = {
    lastMessage: { text: '', ...previewSeal, from, at: serverTimestamp() },
    updatedAt: serverTimestamp(),
    [`typing.${from}`]: deleteField(),
  };
  for (const m of chat.members) if (m !== from) bumps[`unread.${m}`] = increment(1);
  await updateDoc(doc(db, 'chats', chat.id), bumps);
  notify('message', chat.id);
}

/** Marks me as typing in this chat. Callers throttle this to one write every few seconds. */
export function setTyping(chatId: string, uid: string, on: boolean) {
  return updateDoc(doc(db, 'chats', chatId), { [`typing.${uid}`]: on ? serverTimestamp() : deleteField() });
}

/** Names of people (other than me) who typed in the last 6 seconds. */
export function whoIsTyping(chat: Chat | null, me: string) {
  if (!chat?.typing) return [];
  const now = Date.now();
  return Object.entries(chat.typing)
    .filter(([uid, ts]) => uid !== me && ts && now - ts.toDate().getTime() < 6000)
    .map(([uid]) => chat.names[uid] ?? 'Someone');
}

/** Adds, changes or (with null) removes my reaction. */
export function react(chatId: string, msgId: string, uid: string, emoji: string | null) {
  return updateDoc(doc(db, 'chats', chatId, 'messages', msgId), { [`reactions.${uid}`]: emoji ?? deleteField() });
}

export async function deleteForEveryone(chat: Chat, msg: Message, isLatest: boolean) {
  await updateDoc(doc(db, 'chats', chat.id, 'messages', msg.id), { deleted: true, text: '', enc: deleteField() });
  if (isLatest) {
    const sealed = await encryptText(chat, 'This message was deleted');
    await updateDoc(doc(db, 'chats', chat.id), { 'lastMessage.text': '', 'lastMessage.enc': sealed.enc, ...(sealed.kv ? { 'lastMessage.kv': sealed.kv } : {}) });
  }
  if (chat.pinned?.id === msg.id) await updateDoc(doc(db, 'chats', chat.id), { pinned: null });
}

export async function pinMessage(chatId: string, msg: Message | null) {
  if (!msg) return updateDoc(doc(db, 'chats', chatId), { pinned: null });
  const sealed = await encryptTextFor(chatId, msg.text.slice(0, 200));
  return updateDoc(doc(db, 'chats', chatId), { pinned: { id: msg.id, text: '', from: msg.from, ...sealed } });
}

// ---------- groups ----------

export async function createGroup(me: Person, people: Person[], name: string, adminsOnly: boolean) {
  const members = [me.uid, ...people.map((p) => p.uid)];
  const names: Record<string, string> = { [me.uid]: me.name };
  const unread: Record<string, number> = {};
  for (const p of people) names[p.uid] = p.name;
  for (const m of members) unread[m] = 0;
  // Everyone must have a public key; the group key is made here and wrapped for each member.
  const { gk, entry } = await makeGroupKeys(members, 1);
  const ref = await addDoc(collection(db, 'chats'), {
    gv: 1,
    gkeys: { '1': entry },
    type: 'group',
    groupName: name.trim(),
    members,
    names,
    unread,
    admins: [me.uid],
    adminsOnly,
    createdBy: me.uid,
    lastMessage: { text: `${me.name} created the group`, from: me.uid, at: serverTimestamp() },
    updatedAt: serverTimestamp(),
  });
  rememberGroupKey(ref.id, 1, gk);
  return ref.id;
}

export async function addGroupMembers(chat: Chat, people: Person[]) {
  // New people get the current group key, wrapped for them (they read from this key on).
  const { epoch, wrapped, by } = await wrapCurrentGroupKey(chat, people.map((p) => p.uid));
  const bumps: Record<string, unknown> = { members: arrayUnion(...people.map((p) => p.uid)), updatedAt: serverTimestamp() };
  for (const p of people) {
    bumps[`names.${p.uid}`] = p.name;
    bumps[`unread.${p.uid}`] = 0;
    bumps[`gkeys.${epoch}.keys.${p.uid}`] = wrapped[p.uid];
    bumps[`gkeys.${epoch}.from.${p.uid}`] = by;
  }
  return updateDoc(doc(db, 'chats', chat.id), bumps);
}

/** Removing someone starts a new key for the people who stay, so the removed person cannot read what comes next. */
export async function removeGroupMember(chatId: string, uid: string) {
  const snap = await getDoc(doc(db, 'chats', chatId));
  const chat = snap.data() as Chat | undefined;
  const stay = (chat?.members ?? []).filter((m) => m !== uid);
  const next = (chat?.gv ?? 1) + 1;
  const { gk, entry } = await makeGroupKeys(stay, next);
  rememberGroupKey(chatId, next, gk);
  return updateDoc(doc(db, 'chats', chatId), { members: arrayRemove(uid), admins: arrayRemove(uid), gv: next, [`gkeys.${next}`]: entry });
}

export function leaveGroup(chatId: string, uid: string) {
  return updateDoc(doc(db, 'chats', chatId), { members: arrayRemove(uid) });
}

export function setGroupAdmin(chatId: string, uid: string, admin: boolean) {
  return updateDoc(doc(db, 'chats', chatId), { admins: admin ? arrayUnion(uid) : arrayRemove(uid) });
}

export function updateGroup(
  chatId: string,
  data: { groupName?: string; adminsOnly?: boolean; adminsEdit?: boolean; photoURL?: string | null; description?: string },
) {
  return updateDoc(doc(db, 'chats', chatId), data);
}

export function setMuted(chatId: string, uid: string, muted: boolean) {
  return updateDoc(doc(db, 'chats', chatId), { [`muted.${uid}`]: muted });
}

/** Who may change a group's name, photo and description. */
export const canEditGroup = (chat: Chat | null, uid: string) => !!chat && (chat.adminsEdit === false || !!chat.admins?.includes(uid));

export const isAdmin = (chat: Chat | null, uid: string) => !!chat?.admins?.includes(uid);

export async function markRead(chatId: string, uid: string) {
  await updateDoc(doc(db, 'chats', chatId), { [`unread.${uid}`]: 0, [`readAt.${uid}`]: serverTimestamp() });
}

/** Looks a person up by phone number through the phoneIndex collection. */
export async function findUserByPhone(phoneE164: string): Promise<UserProfile | null> {
  const idx = await getDoc(doc(db, 'phoneIndex', phoneE164));
  const uid = idx.exists() ? (idx.data()?.uid as string | undefined) : undefined;
  if (!uid) return null;
  const u = await getDoc(doc(db, 'users', uid));
  return u.exists() ? ({ uid: u.id, ...u.data() } as UserProfile) : null;
}

/** "08:41", "Yesterday" or a short weekday, like the mockups. */
export function shortTime(ts: { toDate: () => Date } | null | undefined) {
  if (!ts) return '';
  const d = ts.toDate();
  const now = new Date();
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (days === 0) return d.toTimeString().slice(0, 5);
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString('en-GB', { weekday: 'short' });
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}


// ---------- invite links ----------

export const INVITE_BASE = 'https://efulogistixtech.com/efuchat/join#';
/** The code in a link is "chatId.inviteId.secret". */
export const inviteLink = (chatId: string, inviteId: string, secret: string) => `${INVITE_BASE}${chatId}.${inviteId}.${secret}`;
export function parseInviteCode(text: string): { chatId: string; inviteId: string; secret: string } | null {
  const m = text.trim().match(/(?:join[#/])?([A-Za-z0-9]{10,40})\.([A-Za-z0-9]{10,40})\.([A-Za-z0-9_-]{20,30})\s*$/);
  return m ? { chatId: m[1], inviteId: m[2], secret: m[3] } : null;
}

/** Admin: the group's current invite (at most one), if there is one. The secret is not stored, so a lost link means "Reset link". */
export async function currentInvite(chatId: string) {
  const snap = await getDocs(query(collection(db, 'chats', chatId, 'invites'), limit(5)));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as { epoch: number }) }))[0] ?? null;
}

/** Admin: replaces any old invite with a new one and returns the link. Show or copy it now: only this phone knows the secret. */
export async function createInvite(chat: Chat, me: string) {
  const old = await getDocs(query(collection(db, 'chats', chat.id, 'invites'), limit(10)));
  await Promise.all(old.docs.map((d) => deleteDoc(d.ref)));
  const { secret, sealed, epoch } = await makeInviteSeal(chat);
  const ref = await addDoc(collection(db, 'chats', chat.id, 'invites'), { sealed, epoch, name: chat.groupName ?? 'Group', createdBy: me, createdAt: serverTimestamp() });
  return inviteLink(chat.id, ref.id, secret);
}

export async function revokeInvites(chatId: string) {
  const old = await getDocs(query(collection(db, 'chats', chatId, 'invites'), limit(10)));
  await Promise.all(old.docs.map((d) => deleteDoc(d.ref)));
}

/** Anyone with the code: what group is this? (name only) */
export async function previewInvite(code: { chatId: string; inviteId: string }) {
  const s = await getDoc(doc(db, 'chats', code.chatId, 'invites', code.inviteId));
  if (!s.exists()) return null;
  return s.data() as { sealed: string; epoch: number; name: string };
}

/** Join a group with a link. The group key is opened with the secret in the link and wrapped for this phone. */
export async function joinByInvite(me: Person, code: { chatId: string; inviteId: string; secret: string }) {
  // already in the group? just open it (a non-member cannot read the group, so that read fails and is ignored)
  const mine = await getDoc(doc(db, 'chats', code.chatId)).catch(() => null);
  if (mine?.exists() && (mine.data() as Chat).members.includes(me.uid)) return code.chatId;
  const inv = await previewInvite(code);
  if (!inv) throw new Error('This link is no longer valid.');
  const { gk, wrapped, by } = await joinWrap(inv.sealed, code.secret);
  await updateDoc(doc(db, 'chats', code.chatId), {
    members: arrayUnion(me.uid),
    [`names.${me.uid}`]: me.name,
    [`unread.${me.uid}`]: 0,
    [`gkeys.${inv.epoch}.keys.${me.uid}`]: wrapped,
    [`gkeys.${inv.epoch}.from.${me.uid}`]: by,
    joinVia: code.inviteId,
  });
  rememberGroupKey(code.chatId, inv.epoch, gk);
  return code.chatId;
}

// ---------- search (on this phone: messages are sealed, so the server cannot search them) ----------

export async function searchMessages(chatId: string, text: string, max = 1000): Promise<Message[]> {
  const needle = text.trim().toLowerCase();
  if (needle.length < 2) return [];
  const snap = await getDocs(query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'desc'), limit(max)));
  const msgs = await decryptMessages(chatId, snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as Message));
  return msgs.filter((m) => !m.deleted && m.text && !m.text.startsWith('🔒') && m.text.toLowerCase().includes(needle));
}
