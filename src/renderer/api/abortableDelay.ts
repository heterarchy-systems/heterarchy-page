/** Resolves true once `delayMs` has passed, false as soon as `signal` aborts. */
export function abortableDelay(delayMs: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted === true) return Promise.resolve(false);
  if (delayMs <= 0) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    const finish = (): void => {
      globalThis.clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      resolve(signal?.aborted !== true);
    };
    const timer = globalThis.setTimeout(finish, delayMs);
    signal?.addEventListener('abort', finish, { once: true });
  });
}
