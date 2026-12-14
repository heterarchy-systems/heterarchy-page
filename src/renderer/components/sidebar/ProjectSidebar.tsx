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
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  CloseIcon,
  DiscussionIcon,
  EditPencilIcon,
  GitBranchForkIcon,
  GitBranchIcon,
  PlanCheckIcon,
  SearchIcon,
  StarIcon,
  TrashIcon,
} from '../icons/MonolineIcons';
import {
  NotificationMasterList,
  type NotificationMasterListProps,
} from '../notifications/NotificationMasterList';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import type { ProjectWorkspaceView, ThreadSummary } from '../types/uiModels';
import {
  ExecutionsSidebarList,
  SchedulesSidebarList,
  SidebarModeHeader,
} from './SidebarModeLists';
import { ThreadAgeLabel, ThreadExecutionStatusBadge } from './ThreadAgeLabel';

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

export const SIDEBAR_MIN_WIDTH = 200;
export const SIDEBAR_MAX_WIDTH = 520;
export const SIDEBAR_DEFAULT_WIDTH = 280;
export const SIDEBAR_WIDTH_STORAGE_KEY = 'heterarchy:sidebar-width';

function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return SIDEBAR_DEFAULT_WIDTH;
  }
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(width)));
}

function readStoredSidebarWidth(): number {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
    if (raw === null) {
      return SIDEBAR_DEFAULT_WIDTH;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampSidebarWidth(parsed) : SIDEBAR_DEFAULT_WIDTH;
  } catch {
    return SIDEBAR_DEFAULT_WIDTH;
  }
}

function persistSidebarWidth(width: number): void {
  try {
    window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(width));
  } catch {
    // Ignore storage quota or sandboxed localStorage errors.
  }
}

function sortThreadsByFavorite(threads: readonly ThreadSummary[]): readonly ThreadSummary[] {
  return [...threads].sort((a, b) => (a.favorite === true ? 0 : 1) - (b.favorite === true ? 0 : 1));
}

interface GroupedThreadRow {
  readonly thread: ThreadSummary;
  readonly isBranchChild: boolean;
  readonly depth: number;
  readonly isLastSibling: boolean;
}

function isExecutionThread(thread: ThreadSummary): boolean {
  return thread.kind === 'execution' || thread.executionMode !== undefined;
}

function groupThreadsIntoForkTree(threads: readonly ThreadSummary[]): readonly GroupedThreadRow[] {
  const sorted = sortThreadsByFavorite(threads);
  const threadIds = new Set(sorted.map((thread) => thread.id));
  const childrenByParent = new Map<string, ThreadSummary[]>();
  const roots: ThreadSummary[] = [];

  for (const thread of sorted) {
    const parentId = thread.parentThreadId;
    if (parentId !== undefined && parentId !== thread.id && threadIds.has(parentId)) {
      const existing = childrenByParent.get(parentId);
      if (existing !== undefined) {
        existing.push(thread);
      } else {
        childrenByParent.set(parentId, [thread]);
      }
    } else {
      roots.push(thread);
    }
  }

  const ordered: GroupedThreadRow[] = [];
  const visited = new Set<string>();

  const visit = (thread: ThreadSummary, depth: number, isLastSibling: boolean): void => {
    if (visited.has(thread.id)) {
      return;
    }
    visited.add(thread.id);
    ordered.push({
      thread,
      isBranchChild: depth > 0,
      depth,
      isLastSibling,
    });
    const children = childrenByParent.get(thread.id);
    if (children !== undefined) {
      const pendingChildren = children.filter((child) => !visited.has(child.id));
      for (let index = 0; index < pendingChildren.length; index += 1) {
        const child = pendingChildren[index];
        if (child !== undefined) {
          visit(child, depth + 1, index === pendingChildren.length - 1);
        }
      }
    }
  };

  for (let index = 0; index < roots.length; index += 1) {
    const root = roots[index];
    if (root !== undefined) {
      visit(root, 0, index === roots.length - 1);
    }
  }
  const leftover = sorted.filter((thread) => !visited.has(thread.id));
  for (let index = 0; index < leftover.length; index += 1) {
    const thread = leftover[index];
    if (thread !== undefined && !visited.has(thread.id)) {
      visit(thread, 0, index === leftover.length - 1);
    }
  }
  return ordered;
}

function formatThreadDisplayTitle(thread: ThreadSummary, isBranchChild: boolean): string {
  if (!isBranchChild) {
    return thread.title;
  }
  if (isExecutionThread(thread) || thread.kind !== 'discussion') {
    return thread.title;
  }
  const trimmedTitle = thread.title.trim();
  if (trimmedTitle.startsWith('Branch ')) {
    return trimmedTitle;
  }
  const branchLabel = thread.branchLabel?.trim() ?? '';
  if (branchLabel.length > 0) {
    return `Branch ${branchLabel}`;
  }
  return thread.title;
}

function threadMatchesQuery(thread: ThreadSummary, normalizedQuery: string): boolean {
  if (normalizedQuery.length === 0) {
    return true;
  }
  if (thread.title.toLowerCase().includes(normalizedQuery)) {
    return true;
  }
  if (thread.branchLabel?.toLowerCase().includes(normalizedQuery) === true) {
    return true;
  }
  return thread.executionMode?.toLowerCase().includes(normalizedQuery) === true;
}

function collectCycleThreadIds(threads: readonly ThreadSummary[]): ReadonlySet<string> {
  const byId = new Map<string, ThreadSummary>();
  for (const thread of threads) {
    byId.set(thread.id, thread);
  }
  const cycleIds = new Set<string>();
  const state = new Map<string, 'visiting' | 'done'>();

  for (const thread of threads) {
    if (state.has(thread.id)) {
      continue;
    }
    const chain: string[] = [];
    let currentId: string | undefined = thread.id;
    while (currentId !== undefined) {
      const currentState = state.get(currentId);
      if (currentState === 'done') {
        break;
      }
      if (currentState === 'visiting') {
        const cycleStart = chain.indexOf(currentId);
        if (cycleStart >= 0) {
          for (let index = cycleStart; index < chain.length; index += 1) {
            const id = chain[index];
            if (id !== undefined) {
              cycleIds.add(id);
            }
          }
        }
        break;
      }
      state.set(currentId, 'visiting');
      chain.push(currentId);
      const node = byId.get(currentId);
      const parentId = node?.parentThreadId;
      currentId =
        parentId !== undefined && parentId !== currentId && byId.has(parentId)
          ? parentId
          : undefined;
    }
    for (const id of chain) {
      state.set(id, 'done');
    }
  }
  return cycleIds;
}

function filterThreadsPreservingTree(
  threads: readonly ThreadSummary[],
  normalizedQuery: string,
): readonly ThreadSummary[] {
  if (normalizedQuery.length === 0) {
    return threads;
  }
  const byId = new Map<string, ThreadSummary>();
  const childrenByParent = new Map<string, ThreadSummary[]>();
  for (const thread of threads) {
    byId.set(thread.id, thread);
    const parentId = thread.parentThreadId;
    if (parentId !== undefined && parentId !== thread.id) {
      const existing = childrenByParent.get(parentId);
      if (existing !== undefined) {
        existing.push(thread);
      } else {
        childrenByParent.set(parentId, [thread]);
      }
    }
  }

  const cycleIds = collectCycleThreadIds(threads);
  const directMatchIds = new Set<string>();
  for (const thread of threads) {
    if (threadMatchesQuery(thread, normalizedQuery)) {
      directMatchIds.add(thread.id);
    }
  }
  if (directMatchIds.size === 0) {
    return [];
  }

  const includedIds = new Set<string>(directMatchIds);

  // Include ancestor parents so matching child execution/branch rooms stay nested under parent A.
  for (const matchId of directMatchIds) {
    if (cycleIds.has(matchId)) {
      continue;
    }
    let currentId = matchId;
    const seen = new Set<string>([matchId]);
    for (;;) {
      const currentNode = byId.get(currentId);
      const parentId = currentNode?.parentThreadId;
      if (
        parentId === undefined ||
        seen.has(parentId) ||
        cycleIds.has(parentId) ||
        !byId.has(parentId)
      ) {
        break;
      }
      seen.add(parentId);
      includedIds.add(parentId);
      currentId = parentId;
    }
  }

  // Include descendant children when parent Discussion A directly matches the query.
  const stack = Array.from(directMatchIds).filter((id) => !cycleIds.has(id));
  const visitedDescendants = new Set<string>(stack);
  while (stack.length > 0) {
    const currentId = stack.pop();
    if (currentId === undefined) {
      continue;
    }
    const children = childrenByParent.get(currentId);
    if (children === undefined) {
      continue;
    }
    for (const child of children) {
      if (cycleIds.has(child.id) || visitedDescendants.has(child.id)) {
        continue;
      }
      visitedDescendants.add(child.id);
      includedIds.add(child.id);
      stack.push(child.id);
    }
  }

  return threads.filter((thread) => includedIds.has(thread.id));
}

function renderExecutionThreadIcon(thread: ThreadSummary): ReactElement {
  if (thread.executionMode === 'dag') {
    return (
      <GitBranchIcon
        className="w-3.5 h-3.5 text-[var(--debate-sage-accent)] shrink-0"
        active={thread.status === 'running'}
      />
    );
  }
  return <PlanCheckIcon className="w-3.5 h-3.5 text-[var(--debate-butter-accent)] shrink-0" />;
}

/**
 * Keyboard focus on a row's `.sidebar-row-select` button rings the whole row inside its bounds:
 * `.sidebar-project-row` uses `content-visibility`, which would clip an outer outline.
 */
const ROW_SELECT_FOCUS_RING =
  'has-[.sidebar-row-select:focus-visible]:ring-2 has-[.sidebar-row-select:focus-visible]:ring-inset has-[.sidebar-row-select:focus-visible]:ring-[var(--link)]';

function resolveSidebarThreadLayout(
  section: 'project' | 'recent',
  isBranchChild: boolean,
  depth: number,
  isSelected: boolean,
): { readonly rowIndent: string; readonly editPad: string; readonly textTone: string } {
  const rowIndent =
    section === 'project'
      ? depth > 1 ? 'pl-10 pr-1.5 py-1' : 'pl-6 pr-1.5 py-1'
      : isBranchChild ? (depth > 1 ? 'pl-6 pr-2.5 py-1.5' : 'pl-3 pr-2.5 py-1.5') : 'px-2.5 py-1.5';
  const editPad =
    section === 'project'
      ? isBranchChild ? 'pl-9 pr-1 py-1' : 'pl-7 pr-1 py-1'
      : isBranchChild ? 'pl-5 pr-1 py-1' : 'px-2 py-1';
  const textTone =
    section === 'project' && !isSelected
      ? 'text-[var(--muted-foreground)] group-hover:text-[var(--foreground)]'
      : 'font-medium text-[var(--foreground)]';
  return { rowIndent, editPad, textTone };
}

const SidebarThreadRow = memo(function SidebarThreadRow({
  thread,
  section,
  isSelected,
  isBranchChild = false,
  depth = 0,
  isLastSibling = true,
  onSelectThread,
  onToggleFavoriteThread,
  onRenameThread,
  onDeleteThread,
}: {
  readonly thread: ThreadSummary;
  readonly section: 'project' | 'recent';
  readonly isSelected: boolean;
  readonly isBranchChild?: boolean | undefined;
  readonly depth?: number | undefined;
  readonly isLastSibling?: boolean | undefined;
  readonly onSelectThread: (thread: ThreadSummary) => void;
  readonly onToggleFavoriteThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly onRenameThread?: ((thread: ThreadSummary, newTitle: string) => void) | undefined;
  readonly onDeleteThread?: ((thread: ThreadSummary) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(thread.title);
  const isFavorite = thread.favorite === true;
  const isExecution = isExecutionThread(thread);
  const displayTitle = formatThreadDisplayTitle(thread, isBranchChild);
  const executionBadge = thread.executionMode === 'dag' ? 'DAG' : null;
  const showPulseDot = thread.status === 'running' || (isBranchChild && thread.unread);
  const { rowIndent: rowIndentClass, editPad: editRowPadClass, textTone: rowTextToneClass } =
    resolveSidebarThreadLayout(section, isBranchChild, depth, isSelected);
  const connectorStemLeftClass = section === 'project' ? 'left-1.5' : 'left-1';

  const commitRename = (): void => {
    const trimmed = draftTitle.trim();
    setIsEditing(false);
    if (trimmed.length > 0 && trimmed !== thread.title) {
      onRenameThread?.(thread, trimmed);
    } else {
      setDraftTitle(thread.title);
    }
  };

  return (
    <div
      data-testid={`sidebar-${section}-thread-${thread.id}`}
      data-thread-branch={isBranchChild ? 'true' : 'false'}
      data-parent-thread-id={thread.parentThreadId}
      className={`group flex items-center gap-0.5 rounded-xl pr-1 ${ROW_SELECT_FOCUS_RING} transition-colors duration-150 ${isSelected ? 'bg-[var(--secondary)]' : 'hover:bg-[var(--secondary)]'}`}
    >
      {isEditing ? (
        <div className={`flex-1 min-w-0 flex items-center gap-1 ${editRowPadClass}`}>
          <input
            type="text"
            data-testid={`rename-${section}-thread-input-${thread.id}`}
            aria-label={t('threads.renameInput')}
            value={draftTitle}
            onChange={(event) => {
              setDraftTitle(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitRename();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setDraftTitle(thread.title);
                setIsEditing(false);
              }
            }}
            className="flex-1 min-w-0 px-2 py-0.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] focus:outline-none"
          />
          <button
            type="button"
            data-testid={`save-rename-${section}-thread-${thread.id}`}
            aria-label={t('threads.renameSave')}
            title={t('threads.renameSave')}
            onClick={commitRename}
            className="p-1 rounded-lg text-[var(--success)] hover:bg-[var(--card)] shrink-0"
          >
            <CheckIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid={`cancel-rename-${section}-thread-${thread.id}`}
            aria-label={t('threads.renameCancel')}
            title={t('threads.renameCancel')}
            onClick={() => {
              setDraftTitle(thread.title);
              setIsEditing(false);
            }}
            className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--card)] shrink-0"
          >
            <CloseIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              onSelectThread(thread);
            }}
            title={
              isBranchChild && isExecution && executionBadge !== null
                ? t('threads.executionRoomTitle', { title: displayTitle, mode: executionBadge })
                : isBranchChild && thread.forkedFromTurnSeq !== undefined
                  ? t('threads.forkedTitle', { title: displayTitle, turn: thread.forkedFromTurnSeq })
                  : displayTitle
            }
            className={`sidebar-row-select flex-1 min-w-0 text-left ${rowIndentClass} rounded-xl flex items-center justify-between gap-1.5 text-xs ${rowTextToneClass} transition-colors duration-150`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              {isBranchChild ? (
                <>
                  <span
                    data-tree-connector={isLastSibling ? 'elbow' : 'tee'}
                    aria-hidden="true"
                    className="relative inline-flex w-4 h-5 shrink-0 items-center"
                  >
                    {isLastSibling ? (
                      <span
                        className={`absolute ${connectorStemLeftClass} -top-1.5 bottom-1/2 w-2.5 border-l border-b border-[var(--border)] rounded-bl-lg`}
                      />
                    ) : (
                      <>
                        <span
                          className={`absolute ${connectorStemLeftClass} -top-1.5 -bottom-1.5 w-px bg-[var(--border)]`}
                        />
                        <span
                          className={`absolute ${connectorStemLeftClass} top-1/2 w-2.5 h-px bg-[var(--border)]`}
                        />
                      </>
                    )}
                  </span>
                  {showPulseDot ? (
                    <span
                      data-testid={`thread-pulse-dot-${thread.id}`}
                      aria-hidden="true"
                      className={
                        thread.status === 'running'
                          ? 'debate-spark-dot w-1.5 h-1.5 rounded-full bg-[var(--debate-butter-accent)] shrink-0'
                          : 'debate-spark-dot w-1.5 h-1.5 rounded-full bg-[var(--link)] shrink-0'
                      }
                    />
                  ) : null}
                  {isExecution ? (
                    renderExecutionThreadIcon(thread)
                  ) : (
                    <GitBranchForkIcon className="w-3 h-3 text-[var(--debate-muted)] shrink-0" />
                  )}
                </>
              ) : thread.kind === 'discussion' ? (
                <>
                  {thread.status === 'running' ? (
                    <span
                      className="debate-spark-dot w-1.5 h-1.5 rounded-full bg-[var(--debate-butter-accent)] shrink-0"
                      aria-hidden="true"
                    />
                  ) : null}
                  <DiscussionIcon className="w-3.5 h-3.5 text-[var(--debate-muted)] shrink-0" />
                </>
              ) : isExecution ? (
                <>
                  {showPulseDot ? (
                    <span
                      data-testid={`thread-pulse-dot-${thread.id}`}
                      aria-hidden="true"
                      className="debate-spark-dot w-1.5 h-1.5 rounded-full bg-[var(--debate-butter-accent)] shrink-0"
                    />
                  ) : null}
                  {renderExecutionThreadIcon(thread)}
                </>
              ) : section === 'recent' && thread.unread ? (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[var(--link)] shrink-0"
                  aria-hidden="true"
                />
              ) : null}
              {isFavorite ? (
                <StarIcon className="w-3 h-3 text-[var(--warning)] shrink-0" filled={true} />
              ) : null}
              <span className="truncate">{displayTitle}</span>
            </span>
            <span className="inline-flex items-center gap-1 shrink-0">
              <ThreadExecutionStatusBadge thread={thread} isExecution={isExecution} />
              {executionBadge !== null ? (
                <span
                  data-testid={`thread-execution-badge-${thread.id}`}
                  className="rounded-full border border-[var(--debate-sage-border)] bg-[var(--debate-sage-bg)] px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium text-[var(--debate-sage-ink)]"
                >
                  {executionBadge}
                </span>
              ) : null}
              <ThreadAgeLabel thread={thread} />
            </span>
          </button>

          {onToggleFavoriteThread !== undefined ||
          onRenameThread !== undefined ||
          onDeleteThread !== undefined ? (
            <div className="flex items-center gap-0.5 shrink-0 w-0 overflow-hidden opacity-0 group-hover:w-auto group-hover:overflow-visible group-hover:opacity-100 group-focus-within:w-auto group-focus-within:overflow-visible group-focus-within:opacity-100 transition-opacity duration-150">
              {onToggleFavoriteThread !== undefined ? (
                <button
                  type="button"
                  data-testid={`favorite-${section}-thread-${thread.id}`}
                  aria-label={t('threads.favorite')}
                  aria-pressed={isFavorite}
                  title={t('threads.favorite')}
                  onClick={() => {
                    onToggleFavoriteThread(thread);
                  }}
                  className={
                    isFavorite
                      ? 'p-1 rounded-lg text-[var(--warning)] hover:bg-[var(--card)] shrink-0 transition-colors duration-150'
                      : 'p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[var(--warning)] shrink-0 transition-colors duration-150'
                  }
                >
                  <StarIcon className="w-3.5 h-3.5" filled={isFavorite} />
                </button>
              ) : null}

              {onRenameThread !== undefined ? (
                <button
                  type="button"
                  data-testid={`rename-${section}-thread-${thread.id}`}
                  aria-label={t('threads.rename')}
                  title={t('threads.rename')}
                  onClick={() => {
                    setDraftTitle(thread.title);
                    setIsEditing(true);
                  }}
                  className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[var(--foreground)] shrink-0 transition-colors duration-150"
                >
                  <EditPencilIcon className="w-3.5 h-3.5" />
                </button>
              ) : null}

              {onDeleteThread !== undefined ? (
                <button
                  type="button"
                  data-testid={`delete-${section}-thread-${thread.id}`}
                  aria-label={t('threads.delete')}
                  title={t('threads.delete')}
                  onClick={() => {
                    onDeleteThread(thread);
                  }}
                  className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--error-soft)] hover:text-[var(--error)] shrink-0 transition-colors duration-150"
                >
                  <TrashIcon className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
});

function filterThreadsForSidebarMode(
  threads: readonly ThreadSummary[],
  mode: ContextSidebarMode | undefined,
): readonly ThreadSummary[] {
  if (mode === undefined) {
    return threads;
  }
  if (mode === 'discussion') {
    const discussionIds = new Set(
      threads.filter((thread) => thread.kind === 'discussion').map((thread) => thread.id),
    );
    return threads.filter(
      (thread) =>
        thread.kind === 'discussion' ||
        (thread.parentThreadId !== undefined && discussionIds.has(thread.parentThreadId)),
    );
  }
  if (mode === 'thread') {
    const nonDiscussions = threads.filter((thread) => thread.kind !== 'discussion');
    const referencedParentIds = new Set(
      nonDiscussions
        .map((thread) => thread.parentThreadId)
        .filter((id): id is string => id !== undefined && id.length > 0),
    );
    return threads.filter(
      (thread) => thread.kind !== 'discussion' || referencedParentIds.has(thread.id),
    );
  }
  return threads;
}

type SidebarSearchTitleKey =
  | 'sidebar.modes.notificationsTitle'
  | 'sidebar.modes.discussionTitle'
  | 'sidebar.modes.executionsTitle'
  | 'sidebar.modes.scheduledTitle'
  | 'sidebar.modes.chatTitle';

function resolveSidebarSearchTitleKey(mode: ContextSidebarMode): SidebarSearchTitleKey {
  switch (mode) {
    case 'notifications':
      return 'sidebar.modes.notificationsTitle';
    case 'discussion':
      return 'sidebar.modes.discussionTitle';
    case 'executions':
      return 'sidebar.modes.executionsTitle';
    case 'scheduled':
      return 'sidebar.modes.scheduledTitle';
    case 'thread':
      return 'sidebar.modes.chatTitle';
  }
}

function SidebarThreadsSection(props: {
  readonly isDiscussion: boolean;
  readonly groupedThreads: readonly GroupedThreadRow[];
  readonly groupedRecents: readonly GroupedThreadRow[];
  readonly normalizedQuery: string;
  readonly activeThreadId: string | null;
  readonly onNewChat: () => void;
  readonly onNewDiscussion?: (() => void) | undefined;
  readonly onSelectThread: (thread: ThreadSummary) => void;
  readonly onToggleFavoriteThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly onRenameThread?: ((thread: ThreadSummary, newTitle: string) => void) | undefined;
  readonly onDeleteThread?: ((thread: ThreadSummary) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { isDiscussion, groupedThreads, groupedRecents, normalizedQuery } = props;
  return (
    <div className="space-y-3">
      <SidebarModeHeader
        title={t(isDiscussion ? 'sidebar.modes.discussionTitle' : 'sidebar.modes.chatTitle')}
        count={groupedThreads.length}
        actionLabel={t(isDiscussion ? 'sidebar.modes.discussionAction' : 'sidebar.modes.chatAction')}
        actionTestId={isDiscussion ? 'sidebar-new-discussion-btn' : 'sidebar-new-chat-btn'}
        onAction={isDiscussion ? (props.onNewDiscussion ?? props.onNewChat) : props.onNewChat}
      />

      {groupedThreads.length === 0 ? (
        <p className="px-2 py-4 text-center text-xs text-[var(--muted-foreground)]">
          {normalizedQuery.length > 0
            ? t('sidebar.noMatches')
            : t(isDiscussion ? 'sidebar.modes.discussionEmpty' : 'sidebar.modes.chatEmpty')}
        </p>
      ) : (
        <div className="space-y-0.5">
          {groupedThreads.map(({ thread, isBranchChild, depth, isLastSibling }) => (
            <SidebarThreadRow
              key={thread.id}
              thread={thread}
              section="project"
              isSelected={props.activeThreadId === thread.id}
              isBranchChild={isBranchChild}
              depth={depth}
              isLastSibling={isLastSibling}
              onSelectThread={props.onSelectThread}
              onToggleFavoriteThread={props.onToggleFavoriteThread}
              onRenameThread={props.onRenameThread}
              onDeleteThread={props.onDeleteThread}
            />
          ))}
        </div>
      )}

      {groupedRecents.length > 0 ? (
        <div data-testid="sidebar-other-threads" className="space-y-1 pt-2 border-t border-[var(--card-border)]">
          <div className="px-2 text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('sidebar.recents')}
          </div>
          <div className="space-y-0.5">
            {groupedRecents.map(({ thread, isBranchChild, depth, isLastSibling }) => (
              <SidebarThreadRow
                key={thread.id}
                thread={thread}
                section="recent"
                isSelected={props.activeThreadId === thread.id}
                isBranchChild={isBranchChild}
                depth={depth}
                isLastSibling={isLastSibling}
                onSelectThread={props.onSelectThread}
                onToggleFavoriteThread={props.onToggleFavoriteThread}
                onRenameThread={props.onRenameThread}
                onDeleteThread={props.onDeleteThread}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SidebarMasterBody(props: {
  readonly effectiveMode: ContextSidebarMode;
  readonly notificationsPanel: ProjectSidebarProps['notificationsPanel'];
  readonly workspaceRuns: readonly DagRun[];
  readonly selectedRunId: string | null;
  readonly blueprintDrafts: readonly DagBlueprintDraftItem[];
  readonly selectedBlueprintId: string | null;
  readonly workspaceSchedules: readonly ScheduledJobItem[];
  readonly selectedScheduleId: string | null;
  readonly groupedThreads: readonly GroupedThreadRow[];
  readonly groupedRecents: readonly GroupedThreadRow[];
  readonly normalizedQuery: string;
  readonly activeThreadId: string | null;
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
}): ReactElement {
  if (props.effectiveMode === 'notifications' && props.notificationsPanel !== undefined) {
    return <NotificationMasterList {...props.notificationsPanel} />;
  }
  if (props.effectiveMode === 'executions') {
    return (
      <ExecutionsSidebarList
        runs={props.workspaceRuns}
        selectedRunId={props.selectedRunId}
        blueprintDrafts={props.blueprintDrafts}
        selectedBlueprintId={props.selectedBlueprintId}
        normalizedQuery={props.normalizedQuery}
        onSelectRun={(run) => {
          props.onSelectRun?.(run);
        }}
        onSelectBlueprint={props.onSelectBlueprint}
        onNewDagRun={() => {
          (props.onNewDagRun ?? props.onNewChat)();
        }}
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
function ProjectSidebarImpl({
  open,
  sidebarMode,
  switcher,
  projects,
  activeThreadId,
  recentThreads,
  workspaceRuns = [],
  selectedRunId = null,
  blueprintDrafts = [],
  selectedBlueprintId = null,
  workspaceSchedules = [],
  selectedScheduleId = null,
  notificationsPanel,
  gatewayHealth,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  canNavigateBack = false,
  canNavigateForward = false,
  onNavigateBack,
  onNavigateForward,
  onNewChat,
  onNewDiscussion,
  onNewDagRun,
  onNewSchedule,
  onSelectThread,
  onSelectRun,
  onSelectBlueprint,
  onSelectSchedule,
  onToggleFavoriteThread,
  onRenameThread,
  onDeleteThread,
}: ProjectSidebarProps): ReactElement | null {
  const { t } = useTranslation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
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
        const delta = moveEvent.clientX - startX;
        const nextWidth = clampSidebarWidth(startWidth + delta);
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
      const step = event.shiftKey ? 32 : 16;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        updateSidebarWidth(sidebarWidth - step);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        updateSidebarWidth(sidebarWidth + step);
      } else if (event.key === 'Home') {
        event.preventDefault();
        updateSidebarWidth(SIDEBAR_MIN_WIDTH);
      } else if (event.key === 'End') {
        event.preventDefault();
        updateSidebarWidth(SIDEBAR_MAX_WIDTH);
      }
    },
    [sidebarWidth, updateSidebarWidth],
  );

  const effectiveMode: ContextSidebarMode = sidebarMode ?? 'thread';
  const normalizedQuery = useMemo(() => searchQuery.trim().toLowerCase(), [searchQuery]);

  const rawWorkspaceThreads = useMemo(
    () => projects.flatMap((project) => project.threads),
    [projects],
  );
  const modeScopedThreads = useMemo(
    () => filterThreadsForSidebarMode(rawWorkspaceThreads, sidebarMode),
    [rawWorkspaceThreads, sidebarMode],
  );
  const filteredThreads = useMemo(
    () => filterThreadsPreservingTree(modeScopedThreads, normalizedQuery),
    [modeScopedThreads, normalizedQuery],
  );
  const groupedThreads = useMemo(
    () => groupThreadsIntoForkTree(filteredThreads),
    [filteredThreads],
  );

  const projectThreadIds = useMemo(
    () => new Set(rawWorkspaceThreads.map((thread) => thread.id)),
    [rawWorkspaceThreads],
  );
  const filteredRecents = useMemo(() => {
    const nonProjectRecents = recentThreads.filter((thread) => !projectThreadIds.has(thread.id));
    const modeFiltered = filterThreadsForSidebarMode(nonProjectRecents, sidebarMode);
    return filterThreadsPreservingTree(modeFiltered, normalizedQuery);
  }, [recentThreads, projectThreadIds, sidebarMode, normalizedQuery]);
  const groupedRecents = useMemo(
    () => groupThreadsIntoForkTree(filteredRecents),
    [filteredRecents],
  );

  if (!open) {
    return null;
  }

  const updateQuery = (next: string): void => {
    setSearchQuery(next);
    if (effectiveMode === 'notifications') {
      notificationsPanel?.onSearchQueryChange(next);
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
      {/* Compact top bar: macOS drag safe strip + history & search controls */}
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
            onClick={() => {
              const nextOpen = !searchOpen;
              setSearchOpen(nextOpen);
              if (!nextOpen) {
                updateQuery('');
              }
            }}
            aria-label={t('sidebar.filterToggle')}
            aria-expanded={searchOpen}
            className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors duration-150 cursor-pointer"
          >
            <SearchIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Compact context bar: Workspace quick-switcher chip (or Global Notifications badge) */}
      <div className="px-3 pb-2.5 border-b border-[var(--card-border)] shrink-0">
        {effectiveMode === 'notifications' ? (
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="truncate text-xs font-semibold text-[var(--foreground)]">
              {t('sidebar.modes.notificationsTitle')}
            </span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                notificationsPanel?.redisConnected === true
                  ? 'bg-[var(--success-soft)] text-[var(--success)]'
                  : 'bg-[var(--secondary)] text-[var(--muted-foreground)]'
              }`}
            >
              {t(
                notificationsPanel?.redisConnected === true
                  ? 'sidebar.modes.notificationsLive'
                  : 'sidebar.modes.notificationsLocal',
              )}
            </span>
          </div>
        ) : (
          switcher
        )}
      </div>

      {/* Mode-responsive Master body */}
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
          notificationsPanel={notificationsPanel}
          workspaceRuns={workspaceRuns}
          selectedRunId={selectedRunId}
          blueprintDrafts={blueprintDrafts}
          selectedBlueprintId={selectedBlueprintId}
          workspaceSchedules={workspaceSchedules}
          selectedScheduleId={selectedScheduleId}
          groupedThreads={groupedThreads}
          groupedRecents={groupedRecents}
          normalizedQuery={normalizedQuery}
          activeThreadId={activeThreadId}
          onNewChat={onNewChat}
          onNewDiscussion={onNewDiscussion}
          onNewDagRun={onNewDagRun}
          onNewSchedule={onNewSchedule}
          onSelectThread={onSelectThread}
          onSelectRun={onSelectRun}
          onSelectBlueprint={onSelectBlueprint}
          onSelectSchedule={onSelectSchedule}
          onToggleFavoriteThread={onToggleFavoriteThread}
          onRenameThread={onRenameThread}
          onDeleteThread={onDeleteThread}
        />
      </div>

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
        onPointerDown={handleResizePointerDown}
        onDoubleClick={() => {
          updateSidebarWidth(SIDEBAR_DEFAULT_WIDTH);
        }}
        onKeyDown={handleResizeKeyDown}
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
    </aside>
  );
}

export const ProjectSidebar = memo(ProjectSidebarImpl);
