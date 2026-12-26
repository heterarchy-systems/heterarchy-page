import { useEffect, useState } from 'react';
import { WireDecodeError } from '../../../shared/decode';
import type { GatewayClient } from '../../api/gatewayClient';
import { isAbortError } from '../../api/gatewayErrors';
import type { DagRun, DagRunInspection } from '../../api/types';

export type ProjectRunsClient = Pick<
  GatewayClient,
  'listDagRuns' | 'listDagRunEvents' | 'streamSnapshotOutput'
> &
  Partial<
    Pick<
      GatewayClient,
      | 'inspectDagRun'
      | 'getDagRunConvergence'
      | 'getEdgeDispatchedPromptReceipt'
      | 'getDagRunUsage'
    >
  >;

export interface InspectedExecutionRunState {
  readonly inspection: DagRunInspection | null;
  readonly scopeError: boolean;
  readonly loading: boolean;
}

interface ScopedInspectionSlot {
  readonly key: string;
  readonly inspection: DagRunInspection | null;
  readonly scopeError: boolean;
  readonly loading: boolean;
}

export function isInspectionScopeValid(
  inspection: DagRunInspection,
  expectedWorkspaceId: string,
  expectedDagRunId: string,
): boolean {
  if (
    inspection.run.workspaceId !== expectedWorkspaceId ||
    inspection.run.dagRunId !== expectedDagRunId
  ) {
    return false;
  }
  const hasForeignMember = inspection.members.some(
    (member) =>
      member.workspaceId !== expectedWorkspaceId || member.dagRunId !== expectedDagRunId,
  );
  if (hasForeignMember) {
    return false;
  }
  if (
    inspection.verificationPanel !== null &&
    (inspection.verificationPanel.workspaceId !== expectedWorkspaceId ||
      inspection.verificationPanel.dagRunId !== expectedDagRunId)
  ) {
    return false;
  }
  return !inspection.verdicts.some((verdict) => verdict.dagRunId !== expectedDagRunId);
}

function isScopeRejectionError(error: unknown): boolean {
  return error instanceof WireDecodeError && error.path === 'dagRun.inspection';
}

/**
 * Automatically hydrates full `DagRunInspection` for the active run in `ProjectRunsView`.
 * Enforces a fail-closed workspace/run mismatch guard so foreign inspections are never
 * hydrated into member rosters or verdicts.
 */
export function useInspectedExecutionRun(params: {
  readonly client: ProjectRunsClient;
  readonly run: DagRun;
  readonly online: boolean;
  readonly refreshKey: number;
}): InspectedExecutionRunState {
  const { client, run, online, refreshKey } = params;
  const runKey = `${run.workspaceId}:${run.dagRunId}`;
  const [slot, setSlot] = useState<ScopedInspectionSlot>({
    key: runKey,
    inspection: null,
    scopeError: false,
    loading: false,
  });

  useEffect(() => {
    const inspect = client.inspectDagRun;
    if (!online || inspect === undefined) {
      return undefined;
    }
    const controller = new AbortController();
    const { signal } = controller;
    let active = true;

    void inspect
      .call(client, run.workspaceId, run.dagRunId, signal)
      .then((result) => {
        if (!active || signal.aborted) {
          return;
        }
        if (!isInspectionScopeValid(result, run.workspaceId, run.dagRunId)) {
          setSlot({ key: runKey, inspection: null, scopeError: true, loading: false });
          return;
        }
        setSlot({ key: runKey, inspection: result, scopeError: false, loading: false });
      })
      .catch((error: unknown) => {
        if (!active || isAbortError(error, signal)) {
          return;
        }
        if (isScopeRejectionError(error)) {
          setSlot({ key: runKey, inspection: null, scopeError: true, loading: false });
          return;
        }
        setSlot((prev) =>
          prev.key === runKey
            ? { ...prev, loading: false }
            : { key: runKey, inspection: null, scopeError: false, loading: false },
        );
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [client, online, run.workspaceId, run.dagRunId, run.revision, refreshKey, runKey]);

  if (slot.key !== runKey) {
    return { inspection: null, scopeError: false, loading: online && client.inspectDagRun !== undefined };
  }
  return {
    inspection: slot.inspection,
    scopeError: slot.scopeError,
    loading: slot.loading,
  };
}
