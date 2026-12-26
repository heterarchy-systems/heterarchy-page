import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { DagRunId } from '../../shared/ids';
import { type WorkspaceRecord } from './appContracts';
import type { RailDestination } from '../components/rail/LeftIconRail';
import { tryParseDagRunId } from '../api/snapshotOutputHelpers';

export interface OpenProjectRunOptions {
  readonly targetNodeId?: string | null | undefined;
  readonly expectedProjectId?: string | null | undefined;
  readonly afterProjectSwitch?: boolean | undefined;
}

interface QueuedProjectRunTarget {
  readonly rawId: string;
  readonly expectedWorkspace: string | undefined;
  readonly expectedProjectId: string | null;
  readonly targetNodeId: string | null;
}

interface Options {
  readonly workspace: WorkspaceRecord | null;
  readonly view: RailDestination;
  readonly online: boolean;
  readonly inspect: (workspace: WorkspaceRecord, id: DagRunId, signal: AbortSignal) => Promise<boolean>;
  readonly show: (workspace: WorkspaceRecord, id: DagRunId, targetNodeId: string | null) => void;
}

function matchesQueuedTarget(
  target: QueuedProjectRunTarget | null,
  workspace: WorkspaceRecord | null,
): target is QueuedProjectRunTarget {
  if (target === null || workspace === null) return false;
  if (target.expectedWorkspace !== undefined && target.expectedWorkspace !== workspace.workspaceId) {
    return false;
  }
  return target.expectedProjectId === null || target.expectedProjectId === workspace.projectId;
}

/** Home, board, schedule and run list all name an exact run. Never reinterpret a missing run as a goal. */
export function useProjectRun({ workspace, view, online, inspect, show }: Options) {
  const pending = useRef<AbortController | null>(null);
  const queuedRef = useRef<QueuedProjectRunTarget | null>(null);
  const [notice, setNotice] = useState<'opening' | 'error' | null>(null);

  const abortPending = useCallback((): void => {
    pending.current?.abort();
    pending.current = null;
    setNotice(null);
  }, []);

  const cancel = useCallback((): void => {
    queuedRef.current = null;
    abortPending();
  }, [abortPending]);

  useLayoutEffect(() => () => {
    abortPending();
  }, [abortPending, workspace?.projectId, workspace?.workspaceId, view, online]);

  const startOpen = useCallback((rawId: string, expectedWorkspace?: string, targetNodeId: string | null = null): void => {
    abortPending();
    const id = tryParseDagRunId(rawId.replace(/^dag-run-/, ''));
    if (!online || workspace === null || id === null ||
        (expectedWorkspace !== undefined && expectedWorkspace !== workspace.workspaceId)) {
      setNotice('error');
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setNotice('opening');
    void inspect(workspace, id, controller.signal).then((ok) => {
      if (controller.signal.aborted) return;
      pending.current = null;
      setNotice(ok ? null : 'error');
      if (ok) show(workspace, id, targetNodeId);
    });
  }, [abortPending, inspect, online, show, workspace]);

  const flushQueuedTarget = useEffectEvent((): void => {
    const target = queuedRef.current;
    if (!matchesQueuedTarget(target, workspace)) return;
    queuedRef.current = null;
    startOpen(target.rawId, target.expectedWorkspace, target.targetNodeId);
  });

  useEffect(() => {
    flushQueuedTarget();
  }, [workspace?.projectId, workspace?.workspaceId, view, online]);

  const open = useCallback((rawId: string, expectedWorkspace?: string, options?: OpenProjectRunOptions): void => {
    if (options?.afterProjectSwitch === true) {
      queuedRef.current = {
        rawId,
        expectedWorkspace,
        expectedProjectId: options.expectedProjectId ?? null,
        targetNodeId: options.targetNodeId ?? null,
      };
      return;
    }
    queuedRef.current = null;
    startOpen(rawId, expectedWorkspace, options?.targetNodeId ?? null);
  }, [startOpen]);

  return { open, cancel, notice };
}
