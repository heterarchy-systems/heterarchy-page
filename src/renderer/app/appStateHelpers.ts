import type { SetStateAction } from 'react';
import type { ConsoleProjectItem, DagRun } from '../api/types';
import type { RailDestination } from '../components/rail/LeftIconRail';
import type { DagRunHistoryItem, DagRunView } from '../components/types/uiModels';
import type { RawWorkspaceDagRunsState, WorkspaceRecord } from './appContracts';
import {
  mergeWorkspaceDagRunSnapshot,
  observeTerminalWorkspaceDagRun,
} from './workspaceLoaders';
import { consoleProjectToWorkspaceRecord } from './workspaceRecordMappers';
import { findProjectRecord } from './projectSelection';

export const PROJECT_BLOCK_DESTINATIONS: ReadonlySet<RailDestination> = new Set([
  'home',
  'executions',
  'thread',
  'discussion',
  'scheduled',
  'organization',
  'project_settings',
]);

export const CONSOLE_HUB_REFRESH_VIEWS: ReadonlySet<RailDestination> = new Set([
  'skills',
  'scheduled',
  'project_settings',
]);

export function resolveLedgerOrganizationName(
  ledger: { readonly organization: { readonly displayName: string } } | null,
): string | null {
  return ledger !== null ? ledger.organization.displayName : null;
}

export function resolveSelectedWorkspaceId(
  project: { readonly workspaceId: string } | null,
): string | null {
  return project !== null ? project.workspaceId : null;
}

export function stripDagRunPrefix(targetDagOrRunId: string): string {
  return targetDagOrRunId.startsWith('dag-run-')
    ? targetDagOrRunId.slice('dag-run-'.length)
    : targetDagOrRunId;
}

export function applyMonotonicWorkspaceDagRunsUpdate(
  previous: RawWorkspaceDagRunsState,
  update: SetStateAction<RawWorkspaceDagRunsState>,
): RawWorkspaceDagRunsState {
  const next = typeof update === 'function' ? update(previous) : update;
  return mergeWorkspaceDagRunSnapshot(previous, next);
}

export function dispatchObservedTerminalDagRun(
  selectedWorkspaceId: string | null,
  run: DagRun,
  setRuns: (update: SetStateAction<RawWorkspaceDagRunsState>) => void,
): void {
  if (selectedWorkspaceId !== run.workspaceId) return;
  setRuns((previous) => observeTerminalWorkspaceDagRun(previous, run));
}

export function resolveProjectRecordForItem(
  workspaces: readonly WorkspaceRecord[],
  project: ConsoleProjectItem,
): WorkspaceRecord {
  return findProjectRecord(workspaces, project) ?? consoleProjectToWorkspaceRecord(project);
}

export interface DagStudioGoalTargetResolution {
  readonly matchedDagRun: DagRunView | null;
  readonly activeDagRunId: string | null;
  readonly uninspectedRawRun: DagRun | null;
  readonly resolvedGoalId: string | null;
}

export function resolveDagStudioGoalTarget(params: {
  readonly targetGoalOrRunId: string | undefined;
  readonly activeWorkspaceId: string | null;
  readonly dagRunHistory: readonly DagRunView[];
  readonly rawWorkspaceDagRuns: RawWorkspaceDagRunsState;
  readonly dagHistory: readonly DagRunHistoryItem[];
}): DagStudioGoalTargetResolution {
  const target = params.targetGoalOrRunId;
  if (target === undefined) {
    return { matchedDagRun: null, activeDagRunId: null, uninspectedRawRun: null, resolvedGoalId: null };
  }
  const normalizedRunId = stripDagRunPrefix(target);
  const matchedDagRun = params.dagRunHistory.find(
    (r) => r.dagRunId === normalizedRunId && r.workspaceId === params.activeWorkspaceId,
  );
  if (matchedDagRun !== undefined) {
    return {
      matchedDagRun,
      activeDagRunId: `dag-run-${matchedDagRun.dagRunId}`,
      uninspectedRawRun: null,
      resolvedGoalId: null,
    };
  }
  const matchedRawRun =
    params.rawWorkspaceDagRuns.status === 'loaded' &&
    params.rawWorkspaceDagRuns.workspaceId === params.activeWorkspaceId
      ? params.rawWorkspaceDagRuns.runs.find((r) => r.dagRunId === normalizedRunId)
      : undefined;
  if (matchedRawRun !== undefined) {
    return {
      matchedDagRun: null,
      activeDagRunId: `dag-run-${matchedRawRun.dagRunId}`,
      uninspectedRawRun: matchedRawRun,
      resolvedGoalId: null,
    };
  }
  const matchedHistory = params.dagHistory.find(
    (d) => d.dagRunId === target || d.goalId === target,
  );
  if (matchedHistory !== undefined) {
    return {
      matchedDagRun: null,
      activeDagRunId: matchedHistory.dagRunId,
      uninspectedRawRun: null,
      resolvedGoalId: matchedHistory.goalId,
    };
  }
  return {
    matchedDagRun: null,
    activeDagRunId: null,
    uninspectedRawRun: null,
    resolvedGoalId: target.startsWith('dag-') ? target.slice(4) : target,
  };
}

export function triggerRailViewRefreshes(params: {
  readonly view: RailDestination;
  readonly skipInitialFetch: boolean | undefined;
  readonly isOnline: boolean;
  readonly cliSettingsIsNull: boolean;
  readonly refreshDaemonLogs: () => Promise<void> | void;
  readonly refreshBrokerAndOAuth: () => Promise<void> | void;
  readonly refreshCliSettings: () => Promise<void> | void;
  readonly refreshRuntimeSettings: () => Promise<void> | void;
  readonly refreshDiscussionPersonas: () => Promise<void> | void;
  readonly refreshNativeOrganizations: () => Promise<void> | void;
  readonly refreshConsoleHub: () => Promise<void> | void;
  readonly refreshDiscussionSessions: () => Promise<void> | void;
  readonly refreshQuotaUsage: () => void;
}): void {
  if (params.skipInitialFetch === true) return;
  if (params.view === 'settings') {
    void params.refreshDaemonLogs();
    void params.refreshBrokerAndOAuth();
    void params.refreshCliSettings();
    void params.refreshRuntimeSettings();
    if (params.isOnline) void params.refreshDiscussionPersonas();
  }
  // The Scheduled view names organization teams and offers them as schedule targets.
  if ((params.view === 'organization' || params.view === 'scheduled') && params.isOnline) {
    void params.refreshNativeOrganizations();
  }
  if (CONSOLE_HUB_REFRESH_VIEWS.has(params.view)) {
    void params.refreshConsoleHub();
  }
  if (params.view === 'discussion' && params.isOnline) {
    void params.refreshDiscussionSessions();
    void params.refreshDiscussionPersonas();
    params.refreshQuotaUsage();
    if (params.cliSettingsIsNull) void params.refreshCliSettings();
  }
}

export function getReadyProjects(
  projectsState:
    | { readonly status: 'ready'; readonly projects: readonly ConsoleProjectItem[] }
    | { readonly status: string },
): readonly ConsoleProjectItem[] {
  if (projectsState.status !== 'ready' || !('projects' in projectsState)) return [];
  return projectsState.projects;
}
