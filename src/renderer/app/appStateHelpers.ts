import type { SetStateAction } from 'react';
import type { ConsoleProjectItem, DagRun } from '../api/types';
import type { RailDestination } from '../components/rail/LeftIconRail';
import type { DagRunView } from '../components/types/uiModels';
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
}

export function resolveDagStudioGoalTarget(params: {
  readonly targetGoalOrRunId: string | undefined;
  readonly activeWorkspaceId: string | null;
  readonly dagRunHistory: readonly DagRunView[];
  readonly rawWorkspaceDagRuns: RawWorkspaceDagRunsState;
}): DagStudioGoalTargetResolution {
  const target = params.targetGoalOrRunId;
  if (target === undefined) {
    return { matchedDagRun: null, activeDagRunId: null, uninspectedRawRun: null };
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
    };
  }
  return { matchedDagRun: null, activeDagRunId: null, uninspectedRawRun: null };
}

export function triggerRailViewRefreshes(params: {
  readonly view: RailDestination;
  readonly skipInitialFetch: boolean | undefined;
  readonly isOnline: boolean;
  readonly cliSettingsIsNull: boolean;
  readonly refreshDaemonLogs: () => Promise<void> | void;
  readonly refreshOAuthMcpStatus: () => Promise<void> | void;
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
    void params.refreshOAuthMcpStatus();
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
