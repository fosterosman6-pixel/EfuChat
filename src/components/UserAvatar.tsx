import { doc, getDoc } from '@react-native-firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../lib/firebase';
import { Avatar } from './ui';

/** Profile photos already looked up this session (uid → photo, or null for none). */
const cache = new Map<string, string | null>();
const waiting = new Map<string, Promise<string | null>>();

function photoOf(uid: string): Promise<string | null> {
  if (cache.has(uid)) return Promise.resolve(cache.get(uid)!);
  let p = waiting.get(uid);
  if (!p) {
    p = getDoc(doc(db, 'users', uid)).then(
      (s) => {
        const url = (s.exists() ? (s.data()?.photoURL as string | undefined) : undefined) ?? null;
        cache.set(uid, url);
        waiting.delete(uid);
        return url;
      },
      () => {
        waiting.delete(uid);
        return null;
      },
    );
    waiting.set(uid, p);
  }
  return p;
}

/** A person's round photo, looked up by their id (initials until it loads, or when they have none). */
export function UserAvatar({ uid, name, size = 44, rounded, uri }: { uid?: string; name: string; size?: number; rounded?: number; uri?: string | null }) {
  const [photo, setPhoto] = useState<string | null | undefined>(uri ?? (uid ? cache.get(uid) : undefined));
  useEffect(() => {
    if (uri !== undefined || !uid) return;
    let live = true;
    photoOf(uid).then((p) => live && setPhoto(p));
    return () => {
      live = false;
    };
  }, [uid, uri]);
  return <Avatar name={name} size={size} rounded={rounded} uri={uri ?? photo} />;
}
