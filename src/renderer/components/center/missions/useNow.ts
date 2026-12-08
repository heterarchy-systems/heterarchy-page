import { useEffect, useState } from 'react';

const TICK_MS = 30_000;

/**
 * The client clock, re-read every `tickMs` (30 seconds by default). It only explains what is possible now
 * and disables controls with that reason; the server still decides every timing rule.
 */
export function useNow(tickMs: number = TICK_MS): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, tickMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [tickMs]);
  return nowMs;
}
