import { doc, getDoc } from '@react-native-firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';

/** Verified flags already read this session (uid → flag). Admin sets users/{uid}.verified; the person cannot change it. */
const cache = new Map<string, boolean>();

/** Live-ish verified flag for a person: starts from the flag saved on the post, then reads the account. */
export function useVerifiedFlag(uid: string | undefined, saved?: boolean): boolean {
  const [flag, setFlag] = useState<boolean>(() => (uid && cache.has(uid) ? cache.get(uid)! : !!saved));
  useEffect(() => {
    if (!uid) return;
    if (cache.has(uid)) {
      setFlag(cache.get(uid)!);
      return;
    }
    let live = true;
    getDoc(doc(db, 'users', uid)).then(
      (s) => {
        const v = !!(s.exists() ? (s.data()?.verified as boolean | undefined) : false);
        cache.set(uid, v);
        if (live) setFlag(v);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [uid]);
  return flag;
}
