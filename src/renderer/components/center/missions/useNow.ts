import { useEffect, useState } from 'react';

const TICK_MS = 30_000;

/**
 * The client clock, re-read every 30 seconds. It only explains what is possible now and disables
 * controls with that reason; the server still decides every timing rule.
 */
export function useNow(): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, TICK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  return nowMs;
}
