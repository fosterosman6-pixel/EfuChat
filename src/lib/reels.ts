import { getAuth } from '@react-native-firebase/auth';
import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp, where } from '@react-native-firebase/firestore';
import Constants from 'expo-constants';
import { File, UploadType } from 'expo-file-system';
import { db } from './firebase';
import { hashtagsIn } from './posts';
import type { Post, UserProfile } from './types';

/**
 * Reel videos are kept in a free file bucket behind the EfuChat Worker (token-worker/), not in Firebase
 * Storage. Keep this false until the Worker has the REELS bucket bound (see token-worker/README.md) and
 * the new app build is out.
 */
export const REELS_ENABLED = true;

/** The Worker's address, taken from the call-token address in app.json. */
const WORKER = (((Constants.expoConfig?.extra ?? {}) as { callTokenUrl?: string }).callTokenUrl ?? '').replace(/\/token\/?$/, '');

export const MAX_REEL_SECONDS = 60;

/** Newest live reels, without people I blocked. */
export async function loadReels(blocked: Set<string>): Promise<Post[]> {
  const s = await getDocs(query(collection(db, 'posts'), where('kind', '==', 'reel'), where('status', '==', 'live'), orderBy('createdAt', 'desc'), limit(30)));
  return s.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as Post).filter((p) => !blocked.has(p.uid) && p.media[0]?.path);
}

/** Playable address of a reel's video file (the Worker supports seeking). `path` is `reels/{uid}/{file}`. */
export function reelUrl(path: string) {
  if (!WORKER || !/^reels\/[A-Za-z0-9]+\/[A-Za-z0-9_-]+\.(mp4|mov|3gp|webm)$/.test(path)) return Promise.reject(new Error('bad reel path'));
  return Promise.resolve(`${WORKER}/reel/${path.slice('reels/'.length)}`);
}

/** Removes one of my reel files. Best effort: the post itself is deleted separately. */
export async function deleteReelFile(path: string) {
  const user = getAuth().currentUser;
  if (!user || !WORKER || !path.startsWith(`reels/${user.uid}/`)) return;
  await fetch(`${WORKER}/reel/${path.slice('reels/'.length)}`, { method: 'DELETE', headers: { authorization: `Bearer ${await user.getIdToken()}` } }).catch(() => {});
}

/** Removes the video files of all my reels (used when I delete my account). */
export async function deleteMyReelFiles(uid: string) {
  const s = await getDocs(query(collection(db, 'posts'), where('uid', '==', uid), where('kind', '==', 'reel'), limit(500))).catch(() => null);
  if (!s) return;
  for (const d of s.docs) {
    const path = (d.get('media') as { path?: string }[] | undefined)?.[0]?.path;
    if (path) await deleteReelFile(path);
  }
}

/** Uploads a video file (reels and video stories); returns its `reels/{uid}/{file}` path. `onProgress` gets 0 to 1. */
export async function uploadVideo(me: UserProfile, uri: string, onProgress?: (p: number) => void) {
  const user = getAuth().currentUser;
  if (!user || user.uid !== me.uid) throw new Error('Not signed in');
  if (!WORKER) throw new Error('Videos are not set up yet');
  const res = await new File(uri).upload(`${WORKER}/reel/up`, {
    httpMethod: 'PUT',
    uploadType: UploadType.BINARY_CONTENT,
    headers: { authorization: `Bearer ${await user.getIdToken()}`, 'content-type': 'video/mp4' },
    onProgress: (s) => onProgress?.(s.totalBytes ? s.bytesSent / s.totalBytes : 0),
  });
  const up = (() => { try { return JSON.parse(res.body) as { path?: string; error?: string }; } catch { return {} as { path?: string; error?: string }; } })();
  if (res.status !== 200 || !up.path) throw new Error(up.error ?? `Upload failed (${res.status})`);
  return up.path;
}

/** Uploads the video, then publishes the reel. `onProgress` gets 0 to 1. */
export async function createReel(me: UserProfile, uri: string, caption: string, onProgress?: (p: number) => void) {
  const path = await uploadVideo(me, uri, onProgress);
  const text = caption.trim().slice(0, 2000);
  const ref = await addDoc(collection(db, 'posts'), {
    uid: me.uid,
    author: { name: me.name, verified: me.verified ?? false, ...(me.handle ? { handle: me.handle } : {}) },
    kind: 'reel',
    text,
    media: [{ path, type: 'video' }],
    hashtags: hashtagsIn(text),
    ...(me.town ? { town: me.town } : {}),
    visibility: 'everyone',
    counts: { likes: 0, comments: 0, reposts: 0, views: 0, tips: 0 },
    status: 'live',
    featured: false,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}
