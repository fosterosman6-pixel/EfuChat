import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp, where } from '@react-native-firebase/firestore';
import { getDownloadURL, putFile, ref as storageRef } from '@react-native-firebase/storage';
import { db, storage } from './firebase';
import { hashtagsIn } from './posts';
import type { Post, UserProfile } from './types';

/**
 * Reels need file storage (the Blaze plan). Until it is switched on, keep this false:
 * the Reels tab shows "coming soon" and the + menu does not offer Reel.
 * Turn it on after Blaze is on and `firebase deploy --only storage` has run.
 */
export const REELS_ENABLED = false;

export const MAX_REEL_SECONDS = 60;

/** Newest live reels, without people I blocked. */
export async function loadReels(blocked: Set<string>): Promise<Post[]> {
  const s = await getDocs(query(collection(db, 'posts'), where('kind', '==', 'reel'), where('status', '==', 'live'), orderBy('createdAt', 'desc'), limit(30)));
  return s.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as Post).filter((p) => !blocked.has(p.uid) && p.media[0]?.path);
}

/** Playable address of a reel's video file. */
export function reelUrl(path: string) {
  return getDownloadURL(storageRef(storage, path));
}

/** Uploads the video, then publishes the reel. `onProgress` gets 0 to 1. */
export async function createReel(me: UserProfile, uri: string, caption: string, onProgress?: (p: number) => void) {
  const path = `posts/${me.uid}/reel-${Date.now()}.mp4`;
  const task = putFile(storageRef(storage, path), uri, { contentType: 'video/mp4' });
  task.on('state_changed', (s: { bytesTransferred: number; totalBytes: number }) => onProgress?.(s.totalBytes ? s.bytesTransferred / s.totalBytes : 0));
  await task;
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
