import { useSyncExternalStore } from 'react';

const MINUTE_MS = 60_000;

const listeners = new Set<() => void>();
let nowMs = Date.now();
let timer: ReturnType<typeof setInterval> | null = null;

function tick(): void {
  nowMs = Date.now();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (timer === null) {
    // One interval serves every subscriber; refresh on (re)start so the first paint is current.
    nowMs = Date.now();
    timer = setInterval(tick, MINUTE_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

function getSnapshot(): number {
  // While nobody is subscribed the interval is stopped; refresh lazily (at most once a minute)
  // so a newly mounted row does not render against a long-stale clock.
  if (timer === null) {
    const fresh = Date.now();
    if (fresh - nowMs >= MINUTE_MS) nowMs = fresh;
  }
  return nowMs;
}

/** Wall-clock milliseconds that advance once a minute, shared by every relative-age label. */
export function useMinuteClock(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
