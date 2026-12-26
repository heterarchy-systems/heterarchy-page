import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import type { DagBlueprintDraftItem, DagRun, ScheduledJobItem } from '../../api/types';
import type { ContextSidebarMode } from '../../app/navigationLayout';
import type { OrganizationDagDirectory } from '../executions/dagRunFolderGrouping';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  SearchIcon,
} from '../icons/MonolineIcons';
import {
  NotificationMasterList,
  type NotificationMasterListProps,
} from '../notifications/NotificationMasterList';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import type { ProjectWorkspaceView, ThreadSummary } from '../types/uiModels';
import {
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_WIDTH_STORAGE_KEY,
  clampSidebarWidth,
  filterThreadsForSidebarMode,
  filterThreadsPreservingTree,
  groupThreadsIntoForkTree,
  persistSidebarWidth,
  readStoredSidebarWidth,
} from './projectSidebarTree';
import {
  OrganizationsSidebarPanel,
  type OrganizationSidebarPanelBindings,
} from './OrganizationsSidebarPanel';
import {
  ExecutionsSidebarList,
  SchedulesSidebarList,
} from './SidebarModeLists';
import { SidebarThreadsSection } from './SidebarThreadList';
import type { GroupedThreadRow } from './sidebarThreadModel';

export {
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_WIDTH_STORAGE_KEY,
};

export interface ProjectSidebarProps {
  readonly open: boolean;
  /** Contextual Master–Detail mode (`notifications` / `thread` / `discussion` / `executions` / `scheduled`). */
  readonly sidebarMode?: ContextSidebarMode | undefined;
  /** Compact workspace quick-switcher chip at the top of the panel. */
  readonly switcher: ReactNode;
  readonly projects: readonly ProjectWorkspaceView[];
  readonly activeThreadId: string | null;
  readonly recentThreads: readonly ThreadSummary[];
  readonly workspaceRuns?: readonly DagRun[] | undefined;
  readonly selectedRunId?: string | null | undefined;
  readonly dagDirectory?: OrganizationDagDirectory | undefined;
  readonly blueprintDrafts?: readonly DagBlueprintDraftItem[] | undefined;
  readonly selectedBlueprintId?: string | null | undefined;
  readonly workspaceSchedules?: readonly ScheduledJobItem[] | undefined;
  readonly selectedScheduleId?: string | null | undefined;
  readonly notificationsPanel?:
    | (NotificationMasterListProps & {
        readonly redisConnected: boolean;
        readonly onSearchQueryChange: (query: string) => void;
      })
    | undefined;
  readonly organizationPanel?: OrganizationSidebarPanelBindings | undefined;
  readonly onRunsDeleted?: ((dagRunIds: readonly string[]) => void) | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly gatewayUrl?: string | undefined;
  readonly canNavigateBack?: boolean | undefined;
  readonly canNavigateForward?: boolean | undefined;
  readonly onNavigateBack?: (() => void) | undefined;
  readonly onNavigateForward?: (() => void) | undefined;
  readonly onNewChat: () => void;
  readonly onNewDiscussion?: (() => void) | undefined;
  readonly onNewDagRun?: (() => void) | undefined;
  readonly onNewSchedule?: (() => void) | undefined;
  readonly onSelectThread: (thread: ThreadSummary) => void;
  readonly onSelectRun?: ((run: DagRun) => void) | undefined;
  readonly onSelectBlueprint?: ((draft: DagBlueprintDraftItem) => void) | undefined;
  readonly onSelectSchedule?: ((scheduleId: string) => void) | undefined;
  readonly onToggleFavoriteThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly onRenameThread?: ((thread: ThreadSummary, newTitle: string) => void) | undefined;
  readonly onDeleteThread?: ((thread: ThreadSummary) => void) | undefined;
}

type SidebarSearchTitleKey =
  | 'sidebar.modes.notificationsTitle'
  | 'sidebar.modes.discussionTitle'
  | 'sidebar.modes.executionsTitle'
  | 'sidebar.modes.organizationsTitle'
  | 'sidebar.modes.scheduledTitle'
  | 'sidebar.modes.chatTitle';

function formatGatewayHost(gatewayUrl: string): string {
  try {
    return new URL(gatewayUrl).host;
  } catch {
    return gatewayUrl;
  }
}

function daemonDotClass(tone: GatewayHealthTone): string {
  switch (tone) {
    case 'online':
      return 'bg-[var(--success)]';
    case 'checking':
      return 'bg-[var(--warning)] animate-pulse';
    case 'offline':
      return 'bg-[var(--error)]';
  }
}

function resolveSidebarSearchTitleKey(mode: ContextSidebarMode): SidebarSearchTitleKey {
  switch (mode) {
    case 'notifications':
      return 'sidebar.modes.notificationsTitle';
    case 'discussion':
      return 'sidebar.modes.discussionTitle';
    case 'executions':
      return 'sidebar.modes.executionsTitle';
    case 'organization':
      return 'sidebar.modes.organizationsTitle';
    case 'scheduled':
      return 'sidebar.modes.scheduledTitle';
    case 'thread':
      return 'sidebar.modes.chatTitle';
  }
}

function resolveResizeKeyWidth(key: string, currentWidth: number, shiftKey: boolean): number | null {
  const step = shiftKey ? 32 : 16;
  switch (key) {
    case 'ArrowLeft':
      return currentWidth - step;
    case 'ArrowRight':
      return currentWidth + step;
    case 'Home':
      return SIDEBAR_MIN_WIDTH;
    case 'End':
      return SIDEBAR_MAX_WIDTH;
    default:
      return null;
  }
}

function useSidebarResize(): {
  readonly sidebarWidth: number;
  readonly isResizing: boolean;
  readonly updateSidebarWidth: (nextWidth: number) => void;
  readonly handleResizePointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  readonly handleResizeKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
} {
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => readStoredSidebarWidth());
  const [isResizing, setIsResizing] = useState(false);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => {
    resizeCleanupRef.current?.();
    resizeCleanupRef.current = null;
  }, []);

  const updateSidebarWidth = useCallback((nextWidth: number): void => {
    const clamped = clampSidebarWidth(nextWidth);
    setSidebarWidth(clamped);
    persistSidebarWidth(clamped);
  }, []);

  const handleResizePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      if (event.button !== 0 && event.pointerType === 'mouse') {
        return;
      }
      event.preventDefault();
      resizeCleanupRef.current?.();
      const startX = event.clientX;
      const startWidth = sidebarWidth;
      setIsResizing(true);

      const handlePointerMove = (moveEvent: globalThis.PointerEvent): void => {
        const nextWidth = clampSidebarWidth(startWidth + (moveEvent.clientX - startX));
        setSidebarWidth(nextWidth);
        persistSidebarWidth(nextWidth);
      };
      const finishResize = (): void => {
        setIsResizing(false);
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', finishResize);
        window.removeEventListener('pointercancel', finishResize);
        resizeCleanupRef.current = null;
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', finishResize);
      window.addEventListener('pointercancel', finishResize);
      resizeCleanupRef.current = finishResize;
    },
    [sidebarWidth],
  );

  const handleResizeKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>): void => {
      const nextWidth = resolveResizeKeyWidth(event.key, sidebarWidth, event.shiftKey);
      if (nextWidth !== null) {
        event.preventDefault();
        updateSidebarWidth(nextWidth);
      }
    },
    [sidebarWidth, updateSidebarWidth],
  );

  return { sidebarWidth, isResizing, updateSidebarWidth, handleResizePointerDown, handleResizeKeyDown };
}

function useSidebarThreadGroups(
  projects: readonly ProjectWorkspaceView[],
  recentThreads: readonly ThreadSummary[],
  sidebarMode: ContextSidebarMode | undefined,
  normalizedQuery: string,
): {
  readonly groupedThreads: readonly GroupedThreadRow[];
  readonly groupedRecents: readonly GroupedThreadRow[];
} {
  const rawWorkspaceThreads = useMemo(
    () => projects.flatMap((project) => project.threads),
    [projects],
  );
  const groupedThreads = useMemo(() => {
    const modeScoped = filterThreadsForSidebarMode(rawWorkspaceThreads, sidebarMode);
    return groupThreadsIntoForkTree(filterThreadsPreservingTree(modeScoped, normalizedQuery));
  }, [rawWorkspaceThreads, sidebarMode, normalizedQuery]);
  const projectThreadIds = useMemo(
    () => new Set(rawWorkspaceThreads.map((thread) => thread.id)),
    [rawWorkspaceThreads],
  );
  const groupedRecents = useMemo(() => {
    const nonProjectRecents = recentThreads.filter((thread) => !projectThreadIds.has(thread.id));
    const modeScoped = filterThreadsForSidebarMode(nonProjectRecents, sidebarMode);
    return groupThreadsIntoForkTree(filterThreadsPreservingTree(modeScoped, normalizedQuery));
  }, [recentThreads, projectThreadIds, sidebarMode, normalizedQuery]);

  return { groupedThreads, groupedRecents };
}

function SidebarTopBar({
  canNavigateBack,
  canNavigateForward,
  searchOpen,
  onNavigateBack,
  onNavigateForward,
  onToggleSearch,
}: {
  readonly canNavigateBack: boolean;
  readonly canNavigateForward: boolean;
  readonly searchOpen: boolean;
  readonly onNavigateBack?: (() => void) | undefined;
  readonly onNavigateForward?: (() => void) | undefined;
  readonly onToggleSearch: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="h-11 px-3 flex items-center justify-end gap-1 app-drag-region shrink-0">
      <div className="flex items-center gap-1 app-no-drag">
        <button
          type="button"
          onClick={onNavigateBack}
          disabled={!canNavigateBack}
          aria-label={t('sidebar.back')}
          title={t('sidebar.back')}
          className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35 transition-colors duration-150 cursor-pointer"
        >
          <ArrowLeftIcon className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onNavigateForward}
          disabled={!canNavigateForward}
          aria-label={t('sidebar.forward')}
          title={t('sidebar.forward')}
          className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35 transition-colors duration-150 cursor-pointer"
        >
          <ArrowRightIcon className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleSearch}
          aria-label={t('sidebar.filterToggle')}
          aria-expanded={searchOpen}
          className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors duration-150 cursor-pointer"
        >
          <SearchIcon className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

function SidebarContextHeader({
  effectiveMode,
  redisConnected,
  switcher,
}: {
  readonly effectiveMode: ContextSidebarMode;
  readonly redisConnected: boolean;
  readonly switcher: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="px-3 pb-2.5 border-b border-[var(--card-border)] shrink-0">
      {effectiveMode === 'notifications' ? (
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="truncate text-xs font-semibold text-[var(--foreground)]">
            {t('sidebar.modes.notificationsTitle')}
          </span>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              redisConnected
                ? 'bg-[var(--success-soft)] text-[var(--success)]'
                : 'bg-[var(--secondary)] text-[var(--muted-foreground)]'
            }`}
          >
            {t(
              redisConnected
                ? 'sidebar.modes.notificationsLive'
                : 'sidebar.modes.notificationsLocal',
            )}
          </span>
        </div>
      ) : (
        switcher
      )}
    </div>
  );
}

function SidebarGatewayFooter({
  gatewayHealth,
  gatewayUrl,
}: {
  readonly gatewayHealth: GatewayHealthTone;
  readonly gatewayUrl: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="px-4 py-2.5 border-t border-[var(--card-border)] flex items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)] shrink-0">
      <span className="shrink-0">{t('sidebar.gateway')}</span>
      <span className="inline-flex items-center gap-1.5 min-w-0 text-[var(--foreground)]">
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${daemonDotClass(gatewayHealth)}`}
          aria-hidden="true"
        />
        {gatewayHealth === 'offline' ? (
          <span className="truncate">{t('sidebar.offline')}</span>
        ) : (
          <span className="truncate font-mono">{formatGatewayHost(gatewayUrl)}</span>
        )}
      </span>
    </div>
  );
}

function SidebarResizeHandle({
  sidebarWidth,
  isResizing,
  onPointerDown,
  onResetWidth,
  onKeyDown,
}: {
  readonly sidebarWidth: number;
  readonly isResizing: boolean;
  readonly onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  readonly onResetWidth: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('sidebar.resize')}
      aria-valuemin={SIDEBAR_MIN_WIDTH}
      aria-valuemax={SIDEBAR_MAX_WIDTH}
      aria-valuenow={sidebarWidth}
      tabIndex={0}
      data-testid="sidebar-resize-handle"
      title={t('sidebar.resizeHint')}
      onPointerDown={onPointerDown}
      onDoubleClick={onResetWidth}
      onKeyDown={onKeyDown}
      className="group/resize absolute top-0 right-0 bottom-0 z-20 w-2 -mr-1 cursor-col-resize touch-none flex items-center justify-center focus:outline-none"
    >
      <span
        aria-hidden="true"
        className={
          isResizing
            ? 'h-full w-0.5 bg-[var(--link)] transition-colors duration-150'
            : 'h-full w-0.5 bg-transparent group-hover/resize:bg-[var(--border)] group-focus-visible/resize:bg-[var(--link)] transition-colors duration-150'
        }
      />
    </div>
  );
}

interface SidebarMasterBodyProps {
  readonly effectiveMode: ContextSidebarMode;
  readonly notificationsPanel: ProjectSidebarProps['notificationsPanel'];
  readonly organizationPanel: ProjectSidebarProps['organizationPanel'];
  readonly onRunsDeleted?: ((dagRunIds: readonly string[]) => void) | undefined;
  readonly workspaceRuns: readonly DagRun[];
  readonly selectedRunId: string | null;
  readonly dagDirectory?: OrganizationDagDirectory | undefined;
  readonly blueprintDrafts: readonly DagBlueprintDraftItem[];
  readonly selectedBlueprintId: string | null;
  readonly workspaceSchedules: readonly ScheduledJobItem[];
  readonly selectedScheduleId: string | null;
  readonly groupedThreads: readonly GroupedThreadRow[];
  readonly groupedRecents: readonly GroupedThreadRow[];
  readonly normalizedQuery: string;
  readonly activeThreadId: string | null;
  readonly workspaceId: string | null;
  readonly gatewayUrl: string;
  readonly onNewChat: () => void;
  readonly onNewDiscussion?: (() => void) | undefined;
  readonly onNewDagRun?: (() => void) | undefined;
  readonly onNewSchedule?: (() => void) | undefined;
  readonly onSelectThread: (thread: ThreadSummary) => void;
  readonly onSelectRun?: ((run: DagRun) => void) | undefined;
  readonly onSelectBlueprint?: ((draft: DagBlueprintDraftItem) => void) | undefined;
  readonly onSelectSchedule?: ((scheduleId: string) => void) | undefined;
  readonly onToggleFavoriteThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly onRenameThread?: ((thread: ThreadSummary, newTitle: string) => void) | undefined;
  readonly onDeleteThread?: ((thread: ThreadSummary) => void) | undefined;
}

function SidebarMasterBody(props: SidebarMasterBodyProps): ReactElement {
  if (props.effectiveMode === 'notifications' && props.notificationsPanel !== undefined) {
    return <NotificationMasterList {...props.notificationsPanel} />;
  }
  if (props.effectiveMode === 'executions') {
    return (
      <ExecutionsSidebarList
        runs={props.workspaceRuns}
        selectedRunId={props.selectedRunId}
        dagDirectory={props.dagDirectory}
        blueprintDrafts={props.blueprintDrafts}
        selectedBlueprintId={props.selectedBlueprintId}
        normalizedQuery={props.normalizedQuery}
        workspaceId={props.workspaceId}
        gatewayUrl={props.gatewayUrl}
        onSelectRun={(run) => {
          props.onSelectRun?.(run);
        }}
        onRunsDeleted={props.onRunsDeleted}
        onSelectBlueprint={props.onSelectBlueprint}
        onNewDagRun={() => {
          (props.onNewDagRun ?? props.onNewChat)();
        }}
      />
    );
  }
  if (props.effectiveMode === 'organization' && props.organizationPanel !== undefined) {
    return (
      <OrganizationsSidebarPanel
        {...props.organizationPanel}
        workspaceId={props.workspaceId}
        gatewayUrl={props.gatewayUrl}
        normalizedQuery={props.normalizedQuery}
      />
    );
  }
  if (props.effectiveMode === 'scheduled') {
    return (
      <SchedulesSidebarList
        schedules={props.workspaceSchedules}
        selectedScheduleId={props.selectedScheduleId}
        normalizedQuery={props.normalizedQuery}
        onSelectSchedule={(scheduleId) => {
          props.onSelectSchedule?.(scheduleId);
        }}
        onNewSchedule={() => {
          props.onNewSchedule?.();
        }}
      />
    );
  }
  return (
    <SidebarThreadsSection
      isDiscussion={props.effectiveMode === 'discussion'}
      groupedThreads={props.groupedThreads}
      groupedRecents={props.groupedRecents}
      normalizedQuery={props.normalizedQuery}
      activeThreadId={props.activeThreadId}
      workspaceId={props.workspaceId}
      gatewayUrl={props.gatewayUrl}
      onNewChat={props.onNewChat}
      onNewDiscussion={props.onNewDiscussion}
      onSelectThread={props.onSelectThread}
      onToggleFavoriteThread={props.onToggleFavoriteThread}
      onRenameThread={props.onRenameThread}
      onDeleteThread={props.onDeleteThread}
    />
  );
}

/** Mode-responsive 2nd-column contextual Master panel (Notifications / Chat / Discussion / DAG / Schedules). */
function ProjectSidebarImpl(props: ProjectSidebarProps): ReactElement | null {
  const { t } = useTranslation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const {
    sidebarWidth,
    isResizing,
    updateSidebarWidth,
    handleResizePointerDown,
    handleResizeKeyDown,
  } = useSidebarResize();

  const effectiveMode: ContextSidebarMode = props.sidebarMode ?? 'thread';
  const normalizedQuery = useMemo(() => searchQuery.trim().toLowerCase(), [searchQuery]);
  const { groupedThreads, groupedRecents } = useSidebarThreadGroups(
    props.projects,
    props.recentThreads,
    props.sidebarMode,
    normalizedQuery,
  );

  if (!props.open) {
    return null;
  }

  const gatewayUrl = props.gatewayUrl ?? DEFAULT_GATEWAY_URL;
  const updateQuery = (next: string): void => {
    setSearchQuery(next);
    if (effectiveMode === 'notifications') {
      props.notificationsPanel?.onSearchQueryChange(next);
    }
  };
  const searchTitle = t(resolveSidebarSearchTitleKey(effectiveMode));

  return (
    <aside
      aria-label={t('sidebar.aria')}
      data-sidebar-mode={effectiveMode}
      style={{ width: `${String(sidebarWidth)}px` }}
      className="relative shrink-0 bg-[var(--sidebar)] border-r border-[var(--card-border)] flex flex-col justify-between select-none"
    >
      <SidebarTopBar
        canNavigateBack={props.canNavigateBack ?? false}
        canNavigateForward={props.canNavigateForward ?? false}
        searchOpen={searchOpen}
        onNavigateBack={props.onNavigateBack}
        onNavigateForward={props.onNavigateForward}
        onToggleSearch={() => {
          const nextOpen = !searchOpen;
          setSearchOpen(nextOpen);
          if (!nextOpen) {
            updateQuery('');
          }
        }}
      />
      <SidebarContextHeader
        effectiveMode={effectiveMode}
        redisConnected={props.notificationsPanel?.redisConnected === true}
        switcher={props.switcher}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto codex-scroll px-3 py-3">
        {searchOpen ? (
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => {
              updateQuery(event.target.value);
            }}
            placeholder={t('sidebar.modes.searchPlaceholder', { title: searchTitle })}
            aria-label={t('sidebar.filterAria')}
            className="w-full px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none shrink-0"
          />
        ) : null}

        <SidebarMasterBody
          effectiveMode={effectiveMode}
          notificationsPanel={props.notificationsPanel}
          organizationPanel={props.organizationPanel}
          onRunsDeleted={props.onRunsDeleted}
          workspaceRuns={props.workspaceRuns ?? []}
          selectedRunId={props.selectedRunId ?? null}
          dagDirectory={props.dagDirectory}
          blueprintDrafts={props.blueprintDrafts ?? []}
          selectedBlueprintId={props.selectedBlueprintId ?? null}
          workspaceSchedules={props.workspaceSchedules ?? []}
          selectedScheduleId={props.selectedScheduleId ?? null}
          groupedThreads={groupedThreads}
          groupedRecents={groupedRecents}
          normalizedQuery={normalizedQuery}
          activeThreadId={props.activeThreadId}
          workspaceId={props.projects[0]?.workspaceId ?? null}
          gatewayUrl={gatewayUrl}
          onNewChat={props.onNewChat}
          onNewDiscussion={props.onNewDiscussion}
          onNewDagRun={props.onNewDagRun}
          onNewSchedule={props.onNewSchedule}
          onSelectThread={props.onSelectThread}
          onSelectRun={props.onSelectRun}
          onSelectBlueprint={props.onSelectBlueprint}
          onSelectSchedule={props.onSelectSchedule}
          onToggleFavoriteThread={props.onToggleFavoriteThread}
          onRenameThread={props.onRenameThread}
          onDeleteThread={props.onDeleteThread}
        />
      </div>

      <SidebarGatewayFooter gatewayHealth={props.gatewayHealth} gatewayUrl={gatewayUrl} />
      <SidebarResizeHandle
        sidebarWidth={sidebarWidth}
        isResizing={isResizing}
        onPointerDown={handleResizePointerDown}
        onResetWidth={() => {
          updateSidebarWidth(SIDEBAR_DEFAULT_WIDTH);
        }}
        onKeyDown={handleResizeKeyDown}
      />
    </aside>
  );
}

export const ProjectSidebar = memo(ProjectSidebarImpl);
