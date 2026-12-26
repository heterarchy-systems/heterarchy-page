import { useCallback, useEffect, useRef } from 'react';

/**
 * Returns a getter for the signal of the current scope. The signal aborts when a scope value changes or
 * the component unmounts, so a late answer for the previous scope can be dropped.
 */
export function useScopeSignal(owner: unknown, scopeId: string | null | undefined): () => AbortSignal | undefined {
  const controllerRef = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    return () => { controller.abort(); };
  }, [owner, scopeId]);
  return useCallback(() => controllerRef.current?.signal, []);
}
