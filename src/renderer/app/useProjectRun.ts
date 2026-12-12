import { useLayoutEffect, useRef, useState } from 'react';
import type { DagRunId } from '../../shared/ids';
import { safeParseDagRunId, type WorkspaceRecord } from './appContracts';
import type { RailDestination } from '../components/rail/LeftIconRail';

interface Options {
  readonly workspace: WorkspaceRecord | null;
  readonly view: RailDestination;
  readonly online: boolean;
  readonly inspect: (workspace: WorkspaceRecord, id: DagRunId, signal: AbortSignal) => Promise<boolean>;
  readonly show: (workspace: WorkspaceRecord, id: DagRunId) => void;
}

/** Home, board, schedule and run list all name an exact run. Never reinterpret a missing run as a goal. */
export function useProjectRun({ workspace, view, online, inspect, show }: Options) {
  const pending = useRef<AbortController | null>(null);
  const [notice, setNotice] = useState<'opening' | 'error' | null>(null);
  const cancel = (): void => {
    pending.current?.abort();
    pending.current = null;
    setNotice(null);
  };
  useLayoutEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
    setNotice(null);
  }, [workspace?.projectId, workspace?.workspaceId, view, online]);

  const open = (rawId: string, expectedWorkspace?: string): void => {
    cancel();
    const id = safeParseDagRunId(rawId.replace(/^dag-run-/, ''));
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
      if (ok) show(workspace, id);
    });
  };
  return { open, cancel, notice };
}
