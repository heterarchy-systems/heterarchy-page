import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import type { ActivityId, SnapshotId, WorkspaceId } from '../../shared/ids';
import type {
  ConsoleItemMeta,
  ConsoleProjectItem,
  ForgeDagProgressResponse,
} from '../api/types';
import type { DraftThreadTurn } from '../components/center/scheduledNavigation';
import type {
  ActiveThreadView,
  CodeDiffFileView,
  DagRunHistoryItem,
  DagRunView,
  DagStateView,
  ThreadSummary,
} from '../components/types/uiModels';
import type { RawWorkspaceDagRunsState, WorkspaceRecord } from './appContracts';
import { applyMonotonicWorkspaceDagRunsUpdate } from './appStateHelpers';
import { consoleProjectToWorkspaceRecord } from './workspaceRecordMappers';

export interface WorkspaceDomainSeed {
  readonly initialProject?: ConsoleProjectItem | undefined;
  readonly initialThread?: ActiveThreadView | undefined;
  readonly initialDagState?: DagStateView | undefined;
  readonly initialDagRun?: DagRunView | undefined;
  readonly initialDiffFiles?: readonly CodeDiffFileView[] | undefined;
}

export function useWorkspaceDomainState(seed: WorkspaceDomainSeed) {
  // The test seed acts as a real selected project: its record exists and it is the active workspace.
  const [workspaces, setWorkspaces] = useState<readonly WorkspaceRecord[]>(() =>
    seed.initialProject === undefined ? [] : [consoleProjectToWorkspaceRecord(seed.initialProject)],
  );
  const [localDrafts, setLocalDrafts] = useState<readonly WorkspaceRecord[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<WorkspaceId | null>(
    seed.initialProject?.workspaceId ?? null,
  );
  const [rawWorkspaceDagRuns, setRawWorkspaceDagRuns] = useState<RawWorkspaceDagRunsState>({
    status: 'idle',
    workspaceId: null,
    runs: [],
    error: null,
  });
  const setRawWorkspaceDagRunsMonotonic = useCallback(
    (update: SetStateAction<RawWorkspaceDagRunsState>): void => {
      setRawWorkspaceDagRuns((previous) => applyMonotonicWorkspaceDagRunsUpdate(previous, update));
    },
    [],
  );

  const workspaceDetailControllerRef = useRef<AbortController | null>(null);
  const singleDagRunInspectControllerRef = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      workspaceDetailControllerRef.current?.abort();
      singleDagRunInspectControllerRef.current?.abort();
    },
    [],
  );

  const [activeThreadId, setActiveThreadId] = useState<string | null>(
    seed.initialThread?.threadId ?? null,
  );
  const activeThreadIdRef = useRef<string | null>(seed.initialThread?.threadId ?? null);
  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
  }, [activeThreadId]);

  const [draftThreads, setDraftThreads] = useState<readonly DraftThreadTurn[]>([]);
  const [threadsByWorkspace, setThreadsByWorkspace] = useState<
    ReadonlyMap<string, readonly ThreadSummary[]>
  >(() => new Map());

  const [dagState, setDagState] = useState<DagStateView>(seed.initialDagState ?? { kind: 'none' });
  const [dagProgress, setDagProgress] = useState<ForgeDagProgressResponse | null>(null);
  const [dagProgressLoading, setDagProgressLoading] = useState(false);
  const [dagProgressError, setDagProgressError] = useState<string | null>(null);
  const dagGoalActivityMapRef = useRef<Map<string, ActivityId>>(new Map());
  const [governanceRevision, setGovernanceRevision] = useState<number | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<SnapshotId | null>(null);

  const [dagRun, setDagRun] = useState<DagRunView | null>(seed.initialDagRun ?? null);
  const [dagRunHistory, setDagRunHistory] = useState<readonly DagRunView[]>(
    seed.initialDagRun !== undefined ? [seed.initialDagRun] : [],
  );
  const [diffFiles, setDiffFiles] = useState<readonly CodeDiffFileView[]>(
    seed.initialDiffFiles ?? [],
  );
  const [isConverging, setIsConverging] = useState(false);
  const [isSettling, setIsSettling] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [pausedRunIds, setPausedRunIds] = useState<readonly string[]>([]);
  const [dagHistory, setDagHistory] = useState<readonly DagRunHistoryItem[]>([]);
  const [activeDagRunId, setActiveDagRunId] = useState<string | null>(null);
  const [selectedDagMemberId, setSelectedDagMemberId] = useState<string | null>(null);

  const consoleItemMetaByKeyRef = useRef<Map<string, ConsoleItemMeta>>(new Map());
  const openGovernanceProjectRef = useRef<(projectId: string) => void>(() => {});
  const setActiveThreadIdRefValue = useCallback((id: string | null): void => {
    activeThreadIdRef.current = id;
  }, []);
  const registerOpenGovernanceProject = useCallback((handler: (projectId: string) => void): void => {
    openGovernanceProjectRef.current = handler;
  }, []);

  return {
    workspaces, setWorkspaces, localDrafts, setLocalDrafts,
    activeWorkspaceId, setActiveWorkspaceId,
    rawWorkspaceDagRuns, setRawWorkspaceDagRuns, setRawWorkspaceDagRunsMonotonic,
    workspaceDetailControllerRef, singleDagRunInspectControllerRef,
    activeThreadId, setActiveThreadId, activeThreadIdRef, setActiveThreadIdRefValue,
    draftThreads, setDraftThreads, threadsByWorkspace, setThreadsByWorkspace,
    dagState, setDagState, dagProgress, setDagProgress,
    dagProgressLoading, setDagProgressLoading, dagProgressError, setDagProgressError,
    dagGoalActivityMapRef, governanceRevision, setGovernanceRevision,
    selectedNodeId, setSelectedNodeId, selectedSnapshotId, setSelectedSnapshotId,
    dagRun, setDagRun, dagRunHistory, setDagRunHistory, diffFiles, setDiffFiles,
    isConverging, setIsConverging, isSettling, setIsSettling, gateError, setGateError,
    pausedRunIds, setPausedRunIds, dagHistory, setDagHistory,
    activeDagRunId, setActiveDagRunId, selectedDagMemberId, setSelectedDagMemberId,
    consoleItemMetaByKeyRef, openGovernanceProjectRef, registerOpenGovernanceProject,
  };
}

export type WorkspaceDomainState = ReturnType<typeof useWorkspaceDomainState>;
