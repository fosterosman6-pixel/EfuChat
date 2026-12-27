import { useCallback, useRef, useSyncExternalStore } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

// Shared "is the bottom bar hidden" flag. Scrolling up hides the bar, scrolling down shows it,
// and a list that stands still leaves it where it is.
let hidden = false;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
const setHidden = (v: boolean) => {
  if (v === hidden) return;
  hidden = v;
  subs.forEach((f) => f());
};

export function useBarHidden() {
  return useSyncExternalStore(subscribe, () => hidden);
}

/** Show the bar again (used when the person changes tab). */
export function showBar() {
  setHidden(false);
}

/** Scroll handler for one list. Each list keeps its own last offset, so switching tabs does not confuse it. */
export function useBarScroll() {
  const last = useRef(0);
  return useCallback((e: NativeSyncEvent) => {
    const y = e.nativeEvent.contentOffset.y;
    const dy = y - last.current;
    last.current = y;
    if (y <= 0) return setHidden(false);
    if (Math.abs(dy) < 4) return;
    setHidden(dy < 0);
  }, []);
}

type NativeSyncEvent = NativeSyntheticEvent<NativeScrollEvent>;
