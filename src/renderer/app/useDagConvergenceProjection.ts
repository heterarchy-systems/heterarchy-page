import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  parseDagRunId,
  parseWorkspaceId,
  type DagRunId,
  type WorkspaceId,
} from '../../shared/ids';
import type { GatewayClient } from '../api/gatewayClient';
import type {
  ConsoleDagRunConvergenceResponse,
  EdgeDispatchedPromptReceipt,
} from '../api/types';
import type { DagRunView } from '../components/types/uiModels';

export type DagConvergenceClient = Partial<
  Pick<GatewayClient, 'getDagRunConvergence' | 'getEdgeDispatchedPromptReceipt'>
>;

export interface UseDagConvergenceProjectionParams {
  readonly client: DagConvergenceClient;
  readonly workspaceId: string | null | undefined;
  readonly dagRunId: string | null | undefined;
  readonly enabled: boolean;
  readonly refreshKey?: string | number | undefined;
}

export interface UseDagConvergenceProjectionResult {
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
  readonly onRequestEdgeReceipt: ((eventSeq: number) => void) | undefined;
}

interface ScopedRunIds {
  readonly workspaceId: WorkspaceId;
  readonly dagRunId: DagRunId;
  readonly runKey: string;
}

function parseScopedRunIds(
  rawWorkspaceId: string | null | undefined,
  rawDagRunId: string | null | undefined,
): ScopedRunIds | null {
  if (!rawWorkspaceId || !rawDagRunId) {
    return null;
  }
  const normalizedRunId = rawDagRunId.startsWith('dag-run-')
    ? rawDagRunId.slice('dag-run-'.length)
    : rawDagRunId;
  try {
    const workspaceId = parseWorkspaceId(rawWorkspaceId);
    const dagRunId = parseDagRunId(normalizedRunId);
    return { workspaceId, dagRunId, runKey: `${workspaceId}:${dagRunId}` };
  } catch {
    return null;
  }
}

function mergeReceiptLists(
  baseReceipts: readonly EdgeDispatchedPromptReceipt[],
  extraReceipts: readonly EdgeDispatchedPromptReceipt[],
): readonly EdgeDispatchedPromptReceipt[] {
  if (extraReceipts.length === 0) {
    return baseReceipts;
  }
  const bySeq = new Map<number, EdgeDispatchedPromptReceipt>();
  for (const receipt of baseReceipts) {
    bySeq.set(receipt.eventSeq, receipt);
  }
  for (const receipt of extraReceipts) {
    bySeq.set(receipt.eventSeq, receipt);
  }
  return [...bySeq.values()].sort((a, b) => a.eventSeq - b.eventSeq);
}

/**
 * Fetches and caches `/convergence` projections and on-demand `#seq` prompt receipts
 * scoped strictly by `(workspaceId, dagRunId)` so runs never leak across switches
 * and active runs stay synchronized across refreshes and polling ticks.
 */
export function useDagConvergenceProjection({
  client,
  workspaceId,
  dagRunId,
  enabled,
  refreshKey,
}: UseDagConvergenceProjectionParams): UseDagConvergenceProjectionResult {
  const scopedIds = useMemo(
    () => parseScopedRunIds(workspaceId, dagRunId),
    [workspaceId, dagRunId],
  );
  const runKey = scopedIds?.runKey ?? null;

  const [projectionByRunKey, setProjectionByRunKey] = useState<
    ReadonlyMap<string, ConsoleDagRunConvergenceResponse>
  >(() => new Map());
  const [extraReceiptsByRunKey, setExtraReceiptsByRunKey] = useState<
    ReadonlyMap<string, readonly EdgeDispatchedPromptReceipt[]>
  >(() => new Map());

  const attemptedEdgeKeysRef = useRef<Set<string>>(new Set());
  const edgeControllersRef = useRef<Map<string, AbortController>>(new Map());

  useEffect(() => {
    const fetchConvergence = client.getDagRunConvergence;
    if (!enabled || scopedIds === null || fetchConvergence === undefined) {
      return undefined;
    }
    const { workspaceId: wsId, dagRunId: runId, runKey: activeRunKey } = scopedIds;
    const prefix = `${activeRunKey}:`;
    for (const key of attemptedEdgeKeysRef.current) {
      if (key.startsWith(prefix)) {
        attemptedEdgeKeysRef.current.delete(key);
      }
    }

    const controller = new AbortController();
    void fetchConvergence
      .call(client, wsId, runId, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) {
          return;
        }
        setProjectionByRunKey((prev) => {
          const next = new Map(prev);
          next.set(activeRunKey, response);
          return next;
        });
      })
      .catch(() => undefined);

    return () => {
      controller.abort();
    };
  }, [client, enabled, scopedIds, refreshKey]);

  useEffect(() => {
    const controllers = edgeControllersRef.current;
    return () => {
      for (const controller of controllers.values()) {
        controller.abort();
      }
      controllers.clear();
    };
  }, [runKey, enabled]);

  const baseProjection = runKey !== null ? (projectionByRunKey.get(runKey) ?? null) : null;
  const extraReceipts = useMemo(
    () => (runKey !== null ? (extraReceiptsByRunKey.get(runKey) ?? []) : []),
    [extraReceiptsByRunKey, runKey],
  );

  const convergenceProjection = useMemo((): ConsoleDagRunConvergenceResponse | null => {
    if (scopedIds === null) {
      return null;
    }
    if (baseProjection === null) {
      if (extraReceipts.length === 0) {
        return null;
      }
      return {
        workspaceId: scopedIds.workspaceId,
        dagRunId: scopedIds.dagRunId,
        convergenceLoop: null,
        rounds: [],
        promptReceipts: extraReceipts,
      };
    }
    if (extraReceipts.length === 0) {
      return baseProjection;
    }
    return {
      ...baseProjection,
      promptReceipts: mergeReceiptLists(baseProjection.promptReceipts, extraReceipts),
    };
  }, [baseProjection, extraReceipts, scopedIds]);

  const requestEdgeReceipt = useCallback(
    (eventSeq: number): void => {
      const fetchEdgeReceipt = client.getEdgeDispatchedPromptReceipt;
      if (!enabled || scopedIds === null || fetchEdgeReceipt === undefined) {
        return;
      }
      const alreadyLoaded =
        convergenceProjection?.promptReceipts.some((r) => r.eventSeq === eventSeq) === true;
      if (alreadyLoaded) {
        return;
      }
      const attemptKey = `${scopedIds.runKey}:${String(eventSeq)}`;
      if (attemptedEdgeKeysRef.current.has(attemptKey)) {
        return;
      }
      attemptedEdgeKeysRef.current.add(attemptKey);
      const controller = new AbortController();
      edgeControllersRef.current.set(attemptKey, controller);

      void fetchEdgeReceipt
        .call(client, scopedIds.workspaceId, scopedIds.dagRunId, eventSeq, controller.signal)
        .then((receipt) => {
          if (controller.signal.aborted) {
            return;
          }
          setExtraReceiptsByRunKey((prev) => {
            const next = new Map(prev);
            const current = next.get(scopedIds.runKey) ?? [];
            next.set(scopedIds.runKey, mergeReceiptLists(current, [receipt]));
            return next;
          });
        })
        .catch(() => {
          if (controller.signal.aborted) {
            attemptedEdgeKeysRef.current.delete(attemptKey);
          }
        })
        .finally(() => {
          if (edgeControllersRef.current.get(attemptKey) === controller) {
            edgeControllersRef.current.delete(attemptKey);
          }
        });
    },
    [client, convergenceProjection?.promptReceipts, enabled, scopedIds],
  );

  const onRequestEdgeReceipt =
    enabled && scopedIds !== null && client.getEdgeDispatchedPromptReceipt !== undefined
      ? requestEdgeReceipt
      : undefined;

  return { convergenceProjection, onRequestEdgeReceipt };
}

export function useFullScreenStudioConvergence(params: {
  readonly client: DagConvergenceClient;
  readonly linkedDagRun: DagRunView | null;
  readonly activeWorkspace: { readonly workspaceId: string; readonly isLocalDraft: boolean } | null;
  readonly projectedWaveDag: { readonly dagRunId: string } | null;
  readonly effectiveActiveDagRunId: string | null;
  readonly dagStudioOpen: boolean;
  readonly centerView: string;
  readonly gatewayHealth: string;
  readonly refreshNonce: number;
}): UseDagConvergenceProjectionResult {
  const workspaceId =
    params.linkedDagRun?.workspaceId ??
    (params.activeWorkspace !== null && !params.activeWorkspace.isLocalDraft
      ? params.activeWorkspace.workspaceId
      : null);
  const dagRunId =
    params.linkedDagRun?.dagRunId ??
    params.projectedWaveDag?.dagRunId ??
    params.effectiveActiveDagRunId;
  const enabled =
    params.dagStudioOpen &&
    (params.centerView === 'empty' || params.centerView === 'thread') &&
    params.gatewayHealth === 'online';
  const refreshKey = `${String(params.refreshNonce)}:${String(
    params.linkedDagRun?.committedSeenWatermark ?? 0,
  )}:${String(params.linkedDagRun?.totalTurnsUsed ?? 0)}:${params.linkedDagRun?.state ?? 'none'}`;

  return useDagConvergenceProjection({
    client: params.client,
    workspaceId,
    dagRunId,
    enabled,
    refreshKey,
  });
}
