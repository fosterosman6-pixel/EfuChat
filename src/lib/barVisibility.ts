import { useCallback, useRef, useSyncExternalStore } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

// Shared "is the bottom bar hidden" flag. Scrolling up hides the bar, scrolling down shows it.
// A movement must add up to 30 px in one direction before it counts, and events are ignored for
// 300 ms after a change, so wobbles and bounces do not make the bar flicker.
const TRIGGER = 30;
const QUIET_MS = 300;
let hidden = false;
let quietUntil = 0;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
const setHidden = (v: boolean) => {
  if (v === hidden) return;
  hidden = v;
  quietUntil = Date.now() + QUIET_MS;
  subs.forEach((f) => f());
};

export function useBarHidden() {
  return useSyncExternalStore(subscribe, () => hidden);
}

/** Show the bar again (used when the person changes tab). */
export function showBar() {
  setHidden(false);
}

type NativeSyncEvent = NativeSyntheticEvent<NativeScrollEvent>;

/** Scroll handler for one list. Each list keeps its own offset and its own running total. */
export function useBarScroll() {
  const last = useRef(0);
  const run = useRef(0);
  return useCallback((e: NativeSyncEvent) => {
    const y = e.nativeEvent.contentOffset.y;
    const dy = y - last.current;
    last.current = y;
    if (y <= 0) {
      run.current = 0;
      return setHidden(false);
    }
    if (Date.now() < quietUntil) return;
    // Reset the running total when the direction changes.
    if (run.current !== 0 && Math.sign(run.current) !== Math.sign(dy)) run.current = 0;
    run.current += dy;
    if (run.current <= -TRIGGER) {
      run.current = 0;
      setHidden(true);
    } else if (run.current >= TRIGGER) {
      run.current = 0;
      setHidden(false);
    }
  }, []);
}
