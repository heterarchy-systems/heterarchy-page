import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

type DagShutdownPhase =
  | { readonly kind: 'requesting'; readonly startedAtMs: number }
  | { readonly kind: 'error'; readonly message: string };

function removeRunIdPhase(
  prev: Readonly<Record<string, DagShutdownPhase>>,
  targetRunId: string,
): Readonly<Record<string, DagShutdownPhase>> {
  if (prev[targetRunId] === undefined) {
    return prev;
  }
  return Object.fromEntries(Object.entries(prev).filter(([runId]) => runId !== targetRunId));
}

function extractShutdownErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

export function useDagShutdownControl(params: {
  readonly currentRunId: string;
  readonly isRunAborted: boolean;
  readonly onShutdownDagRun: ((dagRunId: string) => void | Promise<void>) | undefined;
}): {
  readonly isShutdownRequesting: boolean;
  readonly shutdownErrorMessage: string | null;
  readonly handleTriggerShutdown: () => Promise<void>;
} {
  const { currentRunId, isRunAborted, onShutdownDagRun } = params;
  const { t } = useTranslation();
  const [shutdownPhaseByRunId, setShutdownPhaseByRunId] = useState<
    Readonly<Record<string, DagShutdownPhase>>
  >({});
  const inFlightShutdownIdsRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const rawShutdownPhase = shutdownPhaseByRunId[currentRunId];
  const isShutdownRequesting = !isRunAborted && rawShutdownPhase?.kind === 'requesting';
  const shutdownErrorMessage =
    !isRunAborted && rawShutdownPhase?.kind === 'error' ? rawShutdownPhase.message : null;

  const setErrorPhase = (runId: string, message: string): void => {
    setShutdownPhaseByRunId((prev) => ({
      ...prev,
      [runId]: { kind: 'error', message },
    }));
  };

  const handleTriggerShutdown = async (): Promise<void> => {
    if (isRunAborted || inFlightShutdownIdsRef.current.has(currentRunId)) {
      return;
    }
    inFlightShutdownIdsRef.current.add(currentRunId);
    setShutdownPhaseByRunId((prev) => ({
      ...prev,
      [currentRunId]: { kind: 'requesting', startedAtMs: Date.now() },
    }));
    if (onShutdownDagRun === undefined) {
      inFlightShutdownIdsRef.current.delete(currentRunId);
      setErrorPhase(currentRunId, t('dag.studio.shutdownHandlerMissing'));
      return;
    }
    try {
      await onShutdownDagRun(currentRunId);
      if (isMountedRef.current) {
        setShutdownPhaseByRunId((prev) => removeRunIdPhase(prev, currentRunId));
      }
    } catch (error: unknown) {
      if (isMountedRef.current) {
        setErrorPhase(
          currentRunId,
          extractShutdownErrorMessage(error, t('dag.studio.shutdownUnconfirmed')),
        );
      }
    } finally {
      inFlightShutdownIdsRef.current.delete(currentRunId);
    }
  };

  return { isShutdownRequesting, shutdownErrorMessage, handleTriggerShutdown };
}
