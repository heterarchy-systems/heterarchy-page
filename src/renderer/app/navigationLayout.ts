import type { ConsoleProjectItem, DagRun } from '../api/types';
import type { ProjectListState } from './projectSelection';
import type { InboxBadgeState } from './ownerDecisionInboxState';
import type { RailDestination } from '../components/rail/LeftIconRail';
import type { ProjectWorkspaceView, ThreadSummary } from '../components/types/uiModels';

export type ContextSidebarMode =
  | 'notifications'
  | 'thread'
  | 'discussion'
  | 'executions'
  | 'organization'
  | 'scheduled';

const MASTER_DETAIL_VIEWS: ReadonlySet<RailDestination> = new Set<RailDestination>([
  'notifications',
  'thread',
  'empty',
  'discussion',
  'executions',
  'organization',
  'scheduled',
]);

/**
 * Returns `true` when `view` uses the 2nd-column Master–Detail contextual list panel
 * (`알림`, `대화`, `토론`, `DAG`, `조직`, `스케줄`), and `false` for Full-Width canvas views
 * (`홈`, `결정함`, `프로필`, `스킬`, `설정`, `시작 화면`).
 */
export function isMasterDetailView(view: RailDestination): boolean {
  return MASTER_DETAIL_VIEWS.has(view);
}

/** Maps an active `RailDestination` to its contextual 2nd-column list mode, or `null` when full-width. */
export function resolveContextSidebarMode(view: RailDestination): ContextSidebarMode | null {
  switch (view) {
    case 'notifications':
      return 'notifications';
    case 'thread':
    case 'empty':
      return 'thread';
    case 'discussion':
      return 'discussion';
    case 'executions':
      return 'executions';
    case 'organization':
      return 'organization';
    case 'scheduled':
      return 'scheduled';
    case 'workspaces':
    case 'home':
    case 'inbox':
    case 'profiles':
    case 'skills':
    case 'project_settings':
    case 'settings':
      return null;
  }
}

export interface SidebarChromeState {
  readonly sidebarOpen: boolean;
  readonly supportsSidebar: boolean;
  readonly sidebarMode: ContextSidebarMode | null;
  readonly effectiveSidebarMode: ContextSidebarMode;
  readonly hideExecutionRunList: boolean;
  readonly onToggleSidebar: (() => void) | undefined;
}

/** Resolves 2nd-column visibility and toggle availability for the active view. */
export function resolveSidebarChrome(
  view: RailDestination,
  userSidebarOpen: boolean,
  onToggleSidebar: () => void,
): SidebarChromeState {
  const sidebarMode = resolveContextSidebarMode(view);
  if (sidebarMode === null) {
    return {
      sidebarOpen: false,
      supportsSidebar: false,
      sidebarMode: null,
      effectiveSidebarMode: 'thread',
      hideExecutionRunList: false,
      onToggleSidebar: undefined,
    };
  }
  return {
    sidebarOpen: userSidebarOpen,
    supportsSidebar: true,
    sidebarMode,
    effectiveSidebarMode: sidebarMode,
    hideExecutionRunList: userSidebarOpen && sidebarMode === 'executions',
    onToggleSidebar,
  };
}

/** Extracts the pending decision count from the loaded inbox badge state (0 otherwise). */
export function resolveDecisionBadgeCount(badgeState: InboxBadgeState): number {
  return badgeState.kind === 'loaded' ? badgeState.totalCount : 0;
}

export interface ActiveProjectNavigationContext {
  readonly listedProjects: readonly ConsoleProjectItem[];
  readonly effectiveWorkspaceId: string | null;
  readonly activeProjectName: string | null;
  readonly activeThreads: readonly ThreadSummary[];
  readonly activeDiscussions: readonly ThreadSummary[];
  readonly activeRuns: readonly DagRun[];
}

export function deriveActiveProjectNavigationContext(params: {
  readonly projectsState: ProjectListState;
  readonly selectedProject: ConsoleProjectItem | null;
  readonly selectedProjectView: ProjectWorkspaceView | null;
  readonly activeWorkspaceId: string | null;
  readonly rawWorkspaceDagRuns: { readonly workspaceId: string | null; readonly runs: readonly DagRun[] };
}): ActiveProjectNavigationContext {
  const listedProjects =
    params.projectsState.status === 'ready' ? params.projectsState.projects : [];
  const effectiveWorkspaceId = params.selectedProject?.workspaceId ?? params.activeWorkspaceId;
  const activeProjectName = params.selectedProject?.displayName ?? null;
  const activeThreads = params.selectedProjectView?.threads ?? [];
  const activeDiscussions = activeThreads.filter((item) => item.kind === 'discussion');
  const activeRuns =
    params.selectedProject !== null &&
    params.rawWorkspaceDagRuns.workspaceId === params.selectedProject.workspaceId
      ? params.rawWorkspaceDagRuns.runs
      : [];
  return {
    listedProjects,
    effectiveWorkspaceId,
    activeProjectName,
    activeThreads,
    activeDiscussions,
    activeRuns,
  };
}
