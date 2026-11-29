import { deleteMyReelFiles } from './reels';
import { getAuth, signInWithPhoneNumber } from '@react-native-firebase/auth';
import { collection, deleteDoc, doc, getDocs, limit, query, updateDoc, arrayRemove, where, getDoc } from '@react-native-firebase/firestore';
import { forgetKey } from './e2ee';
import { auth, db } from './firebase';

/** Firebase only allows deleting a login soon after signing in; older than this we ask for a new SMS code first. */
const FRESH_MS = 4 * 60_000;

export function needsFreshSignIn() {
  const t = getAuth().currentUser?.metadata?.lastSignInTime;
  return !t || Date.now() - new Date(t).getTime() > FRESH_MS;
}

/** Sends a new SMS code to the number on this account. Returns the confirmation to finish with. */
export async function sendFreshCode() {
  const phone = getAuth().currentUser?.phoneNumber;
  if (!phone) throw new Error('No phone number on this account.');
  return signInWithPhoneNumber(auth, phone);
}

async function deleteAll(col: string, field: string, uid: string) {
  const snap = await getDocs(query(collection(db, col), where(field, '==', uid), limit(400)));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
}

/**
 * Deletes my account from the phone: profile, username, phone lookup, posts, stories, listings, key backup,
 * leaves my groups, then removes the login. Messages in other people's chats stay, but without the key they can never be read.
 * Safe to run again if it stops half way. Payment and order records are kept (the law requires it).
 */
export async function deleteMyAccount() {
  const user = getAuth().currentUser;
  if (!user) throw new Error('Not signed in');
  const uid = user.uid;
  const phone = user.phoneNumber;

  // leave my groups
  const chats = await getDocs(query(collection(db, 'chats'), where('members', 'array-contains', uid), limit(200)));
  await Promise.all(
    chats.docs.filter((d) => d.get('type') === 'group').map((d) => updateDoc(d.ref, { members: arrayRemove(uid) }).catch(() => {})),
  );

  // what I published (reel video files first, while I am still signed in)
  await deleteMyReelFiles(uid).catch(() => {});
  await Promise.all([deleteAll('posts', 'uid', uid), deleteAll('stories', 'uid', uid), deleteAll('listings', 'sellerUid', uid)]);

  // my own small records
  const profile = await getDoc(doc(db, 'users', uid)).catch(() => null);
  const handle = profile?.get('handle') as string | undefined;
  for (const sub of ['following', 'notifications', 'blocks', 'saved']) {
    const s = await getDocs(collection(db, 'users', uid, sub)).catch(() => null);
    if (s) await Promise.all(s.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
  }
  await Promise.all([
    deleteDoc(doc(db, 'users', uid, 'e2ee', 'backup')),
    deleteDoc(doc(db, 'users', uid, 'private', 'account')),
    deleteDoc(doc(db, 'pushTokens', uid)),
    deleteDoc(doc(db, 'payouts', uid)),
    deleteDoc(doc(db, 'shops', uid)),
    ...(handle ? [deleteDoc(doc(db, 'handles', handle))] : []),
    ...(phone ? [deleteDoc(doc(db, 'phoneIndex', phone))] : []),
  ].map((p) => p.catch(() => {})));

  await forgetKey(uid);
  await deleteDoc(doc(db, 'users', uid)); // the profile goes last, so a stopped run can be repeated
  await user.delete();
}
