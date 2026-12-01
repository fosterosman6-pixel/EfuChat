import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from '@react-native-firebase/firestore';
import { db } from './firebase';
import { shrinkPhoto } from './media';
import { deleteReelFile, uploadVideo } from './reels';
import type { Comment, Post, UserProfile } from './types';

export type Feed = 'For you' | 'Following' | 'Near me';

const toPost = (d: { id: string; data: () => unknown }) => ({ id: d.id, ...(d.data() as object) }) as Post;

/** Words starting with # become lowercase hashtags (max 10). */
export function hashtagsIn(text: string) {
  const tags = (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((t) => t.slice(1).toLowerCase());
  return [...new Set(tags)].slice(0, 10);
}

/**
 * Live feed. "Following" uses Firestore's `in` filter, which takes up to 30 ids,
 * so it shows the 30 people followed most recently.
 */
export function subscribeFeed(
  feed: Feed,
  opts: { following: string[]; town?: string; blocked: Set<string> },
  cb: (posts: Post[]) => void,
) {
  const base = collection(db, 'posts');
  let q;
  if (feed === 'Following') {
    if (opts.following.length === 0) {
      cb([]);
      return () => {};
    }
    q = query(base, where('status', '==', 'live'), where('uid', 'in', opts.following.slice(0, 30)), orderBy('createdAt', 'desc'), limit(50));
  } else if (feed === 'Near me' && opts.town) {
    q = query(base, where('status', '==', 'live'), where('town', '==', opts.town), orderBy('createdAt', 'desc'), limit(50));
  } else {
    q = query(base, where('status', '==', 'live'), orderBy('createdAt', 'desc'), limit(50));
  }
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map(toPost).filter((p) => !opts.blocked.has(p.uid))),
    () => cb([]),
  );
}

export function subscribePost(id: string, cb: (p: Post | null) => void) {
  return onSnapshot(doc(db, 'posts', id), (s) => cb(s.exists() ? toPost(s) : null), () => cb(null));
}

export function subscribeUserPosts(uid: string, me: string, cb: (p: Post[]) => void) {
  const base = collection(db, 'posts');
  // Others may only list live posts; you also see your own hidden ones.
  const q =
    uid === me
      ? query(base, where('uid', '==', uid), orderBy('createdAt', 'desc'), limit(60))
      : query(base, where('uid', '==', uid), where('status', '==', 'live'), orderBy('createdAt', 'desc'), limit(60));
  return onSnapshot(q, (s) => cb(s.docs.map(toPost)), () => cb([]));
}

export function postsWithTag(tag: string) {
  return getDocs(
    query(collection(db, 'posts'), where('status', '==', 'live'), where('hashtags', 'array-contains', tag), orderBy('createdAt', 'desc'), limit(50)),
  ).then((s) => s.docs.map(toPost));
}

export const MAX_POST_PHOTOS = 4;
export const MAX_POST_VIDEO_SECONDS = 180;

export type PostExtras = {
  /** local photo files (up to 4), or */
  photos?: string[];
  /** one local video file (already trimmed / edited) */
  video?: string;
  /** the town to show on the post; null = no place */
  town?: string | null;
  onProgress?: (p: number) => void;
};

/** Publishes a post: text, a poll, up to 4 photos or 1 video, and an optional town. Returns the post id. */
export async function createPost(me: UserProfile, text: string, poll?: string[], extras: PostExtras = {}) {
  const body = text.trim();
  const options = (poll ?? []).map((o) => o.trim()).filter(Boolean).slice(0, 4);
  const isPoll = options.length >= 2;
  const photos = (extras.photos ?? []).slice(0, MAX_POST_PHOTOS);
  if (!body && !isPoll && !photos.length && !extras.video) return null;

  const media: { path: string; type: 'image' | 'video' }[] = [];
  if (extras.video) {
    media.push({ type: 'video', path: await uploadVideo(me, extras.video, extras.onProgress) });
  } else {
    for (let i = 0; i < photos.length; i++) {
      const img = await shrinkPhoto(photos[i]);
      const ref = await addDoc(collection(db, 'postMedia'), { owner: me.uid, data: img.base64, createdAt: serverTimestamp() });
      media.push({ type: 'image', path: `postMedia/${ref.id}` });
      extras.onProgress?.((i + 1) / photos.length);
    }
  }
  const town = extras.town === undefined ? me.town : extras.town;
  const ref = await addDoc(collection(db, 'posts'), {
    uid: me.uid,
    author: { name: me.name, verified: me.verified ?? false, ...(me.handle ? { handle: me.handle } : {}) },
    kind: isPoll ? 'poll' : 'post',
    text: body,
    media: isPoll ? [] : media,
    ...(isPoll ? { poll: { options, votes: options.map(() => 0), endsAt: Timestamp.fromMillis(Date.now() + 24 * 3600_000) } } : {}),
    hashtags: hashtagsIn(body),
    ...(town ? { town } : {}),
    visibility: 'everyone',
    counts: { likes: 0, comments: 0, reposts: 0, views: 0, tips: 0 },
    status: 'live',
    featured: false,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

/** Deletes a post and its photos or video. */
export async function deletePost(id: string) {
  const s = await getDoc(doc(db, 'posts', id));
  await deleteDoc(doc(db, 'posts', id));
  const media = (s.data()?.media ?? []) as { path: string; type: string }[];
  for (const m of media) {
    if (m.path?.startsWith('postMedia/')) await deleteDoc(doc(db, 'postMedia', m.path.slice(10))).catch(() => {});
    else if (m.path?.startsWith('reels/')) await deleteReelFile(m.path).catch(() => {});
  }
}

const postPhotos = new Map<string, string>();
/** A post photo as a data URI (kept for this session). */
export async function postPhoto(path: string) {
  const hit = postPhotos.get(path);
  if (hit) return hit;
  const s = await getDoc(doc(db, 'postMedia', path.replace(/^postMedia\//, '')));
  const uri = `data:image/jpeg;base64,${(s.data()?.data as string | undefined) ?? ''}`;
  if (postPhotos.size > 40) postPhotos.delete(postPhotos.keys().next().value as string);
  postPhotos.set(path, uri);
  return uri;
}

/* ---------- likes, votes, counts ---------- */

export async function isLiked(postId: string, uid: string) {
  return (await getDoc(doc(db, 'posts', postId, 'likes', uid))).exists();
}

export function setLiked(postId: string, uid: string, liked: boolean) {
  const ref = doc(db, 'posts', postId, 'likes', uid);
  return liked ? setDoc(ref, { createdAt: serverTimestamp() }) : deleteDoc(ref);
}

export async function myVote(postId: string, uid: string): Promise<number | null> {
  const v = await getDoc(doc(db, 'posts', postId, 'votes', uid));
  return v.exists() ? (v.data()?.option as number) : null;
}

export function vote(postId: string, uid: string, option: number) {
  return setDoc(doc(db, 'posts', postId, 'votes', uid), { option, createdAt: serverTimestamp() });
}

/**
 * Like and comment totals counted from the database.
 * The server functions also keep counts on each post; this works before they are deployed.
 */
export async function liveCounts(postId: string) {
  const [likes, comments] = await Promise.all([
    getCountFromServer(collection(db, 'posts', postId, 'likes')),
    getCountFromServer(query(collection(db, 'posts', postId, 'comments'), where('status', '==', 'live'))),
  ]);
  return { likes: likes.data().count, comments: comments.data().count };
}

/* ---------- comments ---------- */

export function subscribeComments(postId: string, cb: (c: Comment[]) => void) {
  const q = query(collection(db, 'posts', postId, 'comments'), where('status', '==', 'live'), orderBy('createdAt', 'asc'), limit(200));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Comment)), () => cb([]));
}

export function addComment(postId: string, me: UserProfile, text: string, parentId?: string) {
  const body = text.trim();
  if (!body) return Promise.resolve();
  return addDoc(collection(db, 'posts', postId, 'comments'), {
    uid: me.uid,
    name: me.name,
    text: body.slice(0, 1000),
    ...(parentId ? { parentId } : {}),
    likes: 0,
    status: 'live',
    createdAt: serverTimestamp(),
  });
}

export function deleteComment(postId: string, commentId: string) {
  return deleteDoc(doc(db, 'posts', postId, 'comments', commentId));
}

/** "2h", "3d", "21 Nov". */
export function ago(ts: { toDate: () => Date } | null | undefined) {
  if (!ts) return 'now';
  const s = (Date.now() - ts.toDate().getTime()) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return ts.toDate().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

// ---------- who saw a post ----------
const viewedThisSession = new Set<string>();

/** Records once that I saw someone else's post (my name, time). Repeats are ignored. */
export function markPostViewed(post: Pick<Post, 'id' | 'uid'>, me: Pick<UserProfile, 'uid' | 'name'>) {
  if (post.uid === me.uid || viewedThisSession.has(post.id)) return;
  viewedThisSession.add(post.id);
  setDoc(doc(db, 'posts', post.id, 'views', me.uid), { name: (me.name || 'EfuChat user').slice(0, 80), at: serverTimestamp() }).catch(() => {});
}

export async function postViewCount(postId: string) {
  const s = await getCountFromServer(collection(db, 'posts', postId, 'views'));
  return s.data().count;
}

export type PostViewer = { uid: string; name: string; at: { toDate: () => Date } | null };
export async function postViewers(postId: string): Promise<PostViewer[]> {
  const s = await getDocs(query(collection(db, 'posts', postId, 'views'), orderBy('at', 'desc'), limit(300)));
  return s.docs.map((d) => ({ uid: d.id, name: (d.data().name as string) ?? 'EfuChat user', at: (d.data().at as PostViewer['at']) ?? null }));
}
