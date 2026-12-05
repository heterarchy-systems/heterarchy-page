import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import { SidebarNotificationBell } from '../common/NotificationCenterUi';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  CloseIcon,
  DiscussionIcon,
  EditPencilIcon,
  FolderClosedIcon,
  GitBranchForkIcon,
  GitBranchIcon,
  NewChatPencilIcon,
  PlanCheckIcon,
  PlusIcon,
  SearchIcon,
  StarIcon,
  SwarmNodesIcon,
  TrashIcon,
} from '../icons/MonolineIcons';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import type { ProjectWorkspaceView, ThreadSummary } from '../types/uiModels';
import { ThreadAgeLabel, ThreadExecutionStatusBadge } from './ThreadAgeLabel';

export interface ProjectSidebarProps {
  readonly open: boolean;
  readonly discussionMode?: boolean | undefined;
  readonly projects: readonly ProjectWorkspaceView[];
  readonly expandedWorkspaceIds: readonly string[];
  readonly activeWorkspaceId: string | null;
  readonly activeThreadId: string | null;
  readonly recentThreads: readonly ThreadSummary[];
  readonly gatewayHealth: GatewayHealthTone;
  readonly gatewayUrl?: string | undefined;
  readonly canNavigateBack?: boolean | undefined;
  readonly canNavigateForward?: boolean | undefined;
  readonly onNavigateBack?: (() => void) | undefined;
  readonly onNavigateForward?: (() => void) | undefined;
  readonly onNewChat: () => void;
  readonly onStartWorkspaceChat?: ((workspaceId: string) => void) | undefined;
  readonly onOpenCreateProject: () => void;
  readonly onToggleWorkspaceExpand: (workspaceId: string) => void;
  readonly onSelectWorkspace: (workspaceId: string) => void;
  readonly onSelectThread: (thread: ThreadSummary) => void;
  readonly onToggleFavoriteThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly onRenameThread?: ((thread: ThreadSummary, newTitle: string) => void) | undefined;
  readonly onDeleteThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly onDeleteProjects?:
    | ((workspaceIds: readonly string[]) => Promise<void> | void)
    | undefined;
  readonly onSelectNotificationSession?:
    | ((sessionId: string, targetTurnSeq?: number) => void)
    | undefined;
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
  if (thread.executionMode === 'swarm') {
    return (
      <SwarmNodesIcon
        className="w-3.5 h-3.5 text-[var(--debate-lavender-accent)] shrink-0"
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
  const executionBadge =
    thread.executionMode === 'dag' ? 'DAG' : thread.executionMode === 'swarm' ? 'Swarm' : null;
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
                  className={
                    thread.executionMode === 'dag'
                      ? 'rounded-full border border-[var(--debate-sage-border)] bg-[var(--debate-sage-bg)] px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium text-[var(--debate-sage-ink)]'
                      : 'rounded-full border border-[var(--debate-lavender-border)] bg-[var(--debate-lavender-bg)] px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium text-[var(--debate-lavender-ink)]'
                  }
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

interface SidebarProjectRowProps {
  readonly project: ProjectWorkspaceView;
  readonly index: number;
  readonly discussionMode: boolean;
  readonly isExpanded: boolean;
  readonly isSelectedWorkspace: boolean;
  readonly activeThreadId: string | null;
  readonly selectMode: boolean;
  readonly isChecked: boolean;
  readonly canDelete: boolean;
  readonly isDeleting: boolean;
  readonly onToggleSelect: (workspaceId: string, index: number, shiftKey: boolean) => void;
  readonly onToggleExpand: (workspaceId: string) => void;
  readonly onSelectWorkspace: (workspaceId: string) => void;
  readonly onNewChat: () => void;
  readonly onStartWorkspaceChat?: ((workspaceId: string) => void) | undefined;
  readonly onDeleteSingleProject: (workspaceId: string) => void;
  readonly onSelectThread: (thread: ThreadSummary) => void;
  readonly onToggleFavoriteThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly onRenameThread?: ((thread: ThreadSummary, newTitle: string) => void) | undefined;
  readonly onDeleteThread?: ((thread: ThreadSummary) => void) | undefined;
}

const SidebarProjectRow = memo(function SidebarProjectRow({
  project,
  index,
  discussionMode,
  isExpanded,
  isSelectedWorkspace,
  activeThreadId,
  selectMode,
  isChecked,
  canDelete,
  isDeleting,
  onToggleSelect,
  onToggleExpand,
  onSelectWorkspace,
  onNewChat,
  onStartWorkspaceChat,
  onDeleteSingleProject,
  onSelectThread,
  onToggleFavoriteThread,
  onRenameThread,
  onDeleteThread,
}: SidebarProjectRowProps): ReactElement {
  const { t } = useTranslation();
  const groupedThreads = useMemo(
    () => groupThreadsIntoForkTree(project.threads),
    [project.threads],
  );

  if (selectMode) {
    return (
      <div className="sidebar-project-row space-y-0.5">
        <button
          type="button"
          role="checkbox"
          aria-checked={isChecked}
          data-testid={`select-project-${project.workspaceId}`}
          disabled={isDeleting}
          onClick={(event: MouseEvent<HTMLButtonElement>) => {
            onToggleSelect(project.workspaceId, index, event.shiftKey);
          }}
          className={
            isChecked
              ? 'w-full text-left px-2 py-1.5 rounded-xl bg-[var(--secondary)] flex items-center gap-2 text-xs text-[var(--foreground)] transition-colors duration-150 disabled:opacity-50'
              : 'w-full text-left px-2 py-1.5 rounded-xl hover:bg-[var(--secondary)] flex items-center gap-2 text-xs text-[var(--foreground)] transition-colors duration-150 disabled:opacity-50'
          }
        >
          <span
            aria-hidden="true"
            className={
              isChecked
                ? 'w-3.5 h-3.5 rounded-[4px] border border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-center shrink-0'
                : 'w-3.5 h-3.5 rounded-[4px] border border-[var(--border)] bg-[var(--card)] flex items-center justify-center shrink-0'
            }
          >
            {isChecked ? <CheckIcon className="w-2.5 h-2.5" /> : null}
          </span>
          <FolderClosedIcon className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" />
          <span className="truncate font-medium">{project.displayName}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="sidebar-project-row space-y-0.5">
      <div
        className={
          isSelectedWorkspace && activeThreadId === null
            ? `group flex items-center justify-between gap-0.5 rounded-xl bg-[var(--secondary)] pr-1 ${ROW_SELECT_FOCUS_RING} transition-colors duration-150`
            : `group flex items-center justify-between gap-0.5 rounded-xl hover:bg-[var(--secondary)] pr-1 ${ROW_SELECT_FOCUS_RING} transition-colors duration-150`
        }
      >
        <button
          type="button"
          onClick={() => {
            onToggleExpand(project.workspaceId);
            onSelectWorkspace(project.workspaceId);
          }}
          aria-expanded={isExpanded}
          className="sidebar-row-select flex-1 min-w-0 text-left px-2 py-1.5 flex items-center gap-2 text-xs text-[var(--foreground)]"
        >
          <FolderClosedIcon
            className={
              isSelectedWorkspace || isExpanded
                ? 'w-4 h-4 text-[var(--foreground)] shrink-0 transition-colors duration-150'
                : 'w-4 h-4 text-[var(--muted-foreground)] shrink-0 transition-colors duration-150'
            }
          />
          <span className="truncate font-medium">{project.displayName}</span>
        </button>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (onStartWorkspaceChat !== undefined) {
                onStartWorkspaceChat(project.workspaceId);
              } else {
                if (!isExpanded) {
                  onToggleExpand(project.workspaceId);
                }
                onSelectWorkspace(project.workspaceId);
                onNewChat();
              }
            }}
            title={t(discussionMode ? 'projects.startDiscussionTitle' : 'projects.startChatTitle', { name: project.displayName })}
            aria-label={t(discussionMode ? 'projects.startDiscussion' : 'projects.startChat', { name: project.displayName })}
            className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[var(--foreground)] transition-colors duration-150 shrink-0"
          >
            <PlusIcon className="w-3.5 h-3.5" />
          </button>
          {canDelete ? (
            <button
              type="button"
              data-testid={`delete-project-${project.workspaceId}`}
              disabled={isDeleting}
              onClick={() => {
                onDeleteSingleProject(project.workspaceId);
              }}
              title={t('projects.deleteNamed', { name: project.displayName })}
              aria-label={t('projects.deleteNamed', { name: project.displayName })}
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--error)] disabled:opacity-35 transition-opacity duration-150"
            >
              <TrashIcon className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {isExpanded ? (
        <div className="space-y-0.5">
          {groupedThreads.map(({ thread, isBranchChild, depth, isLastSibling }) => (
            <SidebarThreadRow
              key={thread.id}
              thread={thread}
              section="project"
              isSelected={activeThreadId === thread.id}
              isBranchChild={isBranchChild}
              depth={depth}
              isLastSibling={isLastSibling}
              onSelectThread={onSelectThread}
              onToggleFavoriteThread={onToggleFavoriteThread}
              onRenameThread={onRenameThread}
              onDeleteThread={onDeleteThread}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
});

/** Borderless 240px Codex project sidebar with folder tree, batch cleanup, search filter, and recents. */
function ProjectSidebarImpl({
  open,
  discussionMode = false,
  projects,
  expandedWorkspaceIds,
  activeWorkspaceId,
  activeThreadId,
  recentThreads,
  gatewayHealth,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  canNavigateBack = false,
  canNavigateForward = false,
  onNavigateBack,
  onNavigateForward,
  onNewChat,
  onStartWorkspaceChat,
  onOpenCreateProject,
  onToggleWorkspaceExpand,
  onSelectWorkspace,
  onSelectThread,
  onToggleFavoriteThread,
  onRenameThread,
  onDeleteThread,
  onDeleteProjects,
  onSelectNotificationSession,
}: ProjectSidebarProps): ReactElement | null {
  const { t } = useTranslation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedProjectIds, setSelectedProjectIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [isDeletingProjects, setIsDeletingProjects] = useState(false);
  const [projectDeleteError, setProjectDeleteError] = useState<string | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => readStoredSidebarWidth());
  const [isResizing, setIsResizing] = useState(false);
  const lastSelectedIndexRef = useRef<number | null>(null);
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

  const normalizedQuery = useMemo(() => searchQuery.trim().toLowerCase(), [searchQuery]);

  const expandedWorkspaceSet = useMemo(
    () => new Set(expandedWorkspaceIds),
    [expandedWorkspaceIds],
  );

  const projectThreadIds = useMemo(() => {
    const ids = new Set<string>();
    for (const project of projects) {
      for (const thread of project.threads) {
        ids.add(thread.id);
      }
    }
    return ids;
  }, [projects]);

  const filteredProjects = useMemo(() => {
    if (normalizedQuery.length === 0) {
      return projects.map((project) => ({
        project,
        matchedByThreadOnly: false,
      }));
    }
    const result: Array<{
      readonly project: ProjectWorkspaceView;
      readonly matchedByThreadOnly: boolean;
    }> = [];
    for (const project of projects) {
      if (project.displayName.toLowerCase().includes(normalizedQuery)) {
        result.push({ project, matchedByThreadOnly: false });
        continue;
      }
      const matchingThreads = filterThreadsPreservingTree(project.threads, normalizedQuery);
      if (matchingThreads.length > 0) {
        result.push({
          project: {
            ...project,
            threads: matchingThreads,
          },
          matchedByThreadOnly: true,
        });
      }
    }
    return result;
  }, [projects, normalizedQuery]);

  const filteredRecents = useMemo(() => {
    const nonProjectRecents = recentThreads.filter((thread) => !projectThreadIds.has(thread.id));
    return filterThreadsPreservingTree(nonProjectRecents, normalizedQuery);
  }, [recentThreads, projectThreadIds, normalizedQuery]);

  const groupedRecents = useMemo(
    () => groupThreadsIntoForkTree(filteredRecents),
    [filteredRecents],
  );

  const visibleProjectIds = useMemo(
    () => filteredProjects.map((entry) => entry.project.workspaceId),
    [filteredProjects],
  );

  const effectiveSelectedIds = useMemo(
    () => visibleProjectIds.filter((id) => selectedProjectIds.has(id)),
    [visibleProjectIds, selectedProjectIds],
  );

  const allVisibleSelected =
    visibleProjectIds.length > 0 && effectiveSelectedIds.length === visibleProjectIds.length;

  const exitSelectMode = useCallback((): void => {
    setSelectMode(false);
    setSelectedProjectIds(new Set());
    setProjectDeleteError(null);
    lastSelectedIndexRef.current = null;
  }, []);

  const handleToggleSelectMode = useCallback((): void => {
    if (selectMode) {
      exitSelectMode();
      return;
    }
    setSelectedProjectIds(new Set());
    setProjectDeleteError(null);
    lastSelectedIndexRef.current = null;
    setSelectMode(true);
  }, [selectMode, exitSelectMode]);

  const handleToggleProjectSelect = useCallback(
    (workspaceId: string, index: number, shiftKey: boolean): void => {
      const previousAnchor = lastSelectedIndexRef.current;
      lastSelectedIndexRef.current = index;
      setProjectDeleteError(null);
      setSelectedProjectIds((prev) => {
        const next = new Set(prev);
        if (
          shiftKey &&
          previousAnchor !== null &&
          previousAnchor >= 0 &&
          previousAnchor < visibleProjectIds.length
        ) {
          const start = Math.min(previousAnchor, index);
          const end = Math.max(previousAnchor, index);
          const targetSelected = !prev.has(workspaceId);
          for (let cursor = start; cursor <= end; cursor += 1) {
            const candidateId = visibleProjectIds[cursor];
            if (candidateId === undefined) {
              continue;
            }
            if (targetSelected) {
              next.add(candidateId);
            } else {
              next.delete(candidateId);
            }
          }
        } else if (next.has(workspaceId)) {
          next.delete(workspaceId);
        } else {
          next.add(workspaceId);
        }
        return next;
      });
    },
    [visibleProjectIds],
  );

  const handleToggleSelectAllVisible = useCallback((): void => {
    setProjectDeleteError(null);
    setSelectedProjectIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of visibleProjectIds) {
          next.delete(id);
        }
      } else {
        for (const id of visibleProjectIds) {
          next.add(id);
        }
      }
      return next;
    });
  }, [allVisibleSelected, visibleProjectIds]);

  const runDeleteProjects = useCallback(
    async (ids: readonly string[], exitAfter: boolean): Promise<void> => {
      if (onDeleteProjects === undefined || ids.length === 0 || isDeletingProjects) {
        return;
      }
      setIsDeletingProjects(true);
      setProjectDeleteError(null);
      try {
        await onDeleteProjects(ids);
        setSelectedProjectIds((prev) => {
          const next = new Set(prev);
          for (const id of ids) {
            next.delete(id);
          }
          return next;
        });
        if (exitAfter) {
          setSelectMode(false);
          lastSelectedIndexRef.current = null;
        }
      } catch (error: unknown) {
        setProjectDeleteError(error instanceof Error ? error.message : t('projects.deleteFailed'));
      } finally {
        setIsDeletingProjects(false);
      }
    },
    [onDeleteProjects, isDeletingProjects, t],
  );

  const handleDeleteSingleProject = useCallback(
    (workspaceId: string): void => {
      void runDeleteProjects([workspaceId], false);
    },
    [runDeleteProjects],
  );

  const handleSidebarKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>): void => {
      if (event.key === 'Escape' && selectMode && !isDeletingProjects) {
        event.preventDefault();
        exitSelectMode();
      }
    },
    [selectMode, isDeletingProjects, exitSelectMode],
  );

  if (!open) {
    return null;
  }

  return (
    <aside
      aria-label={t('sidebar.aria')}
      onKeyDown={handleSidebarKeyDown}
      style={{ width: `${String(sidebarWidth)}px` }}
      className="relative shrink-0 bg-[var(--sidebar)] border-r border-[var(--card-border)] flex flex-col justify-between select-none"
    >
      {/* Unified Codex top-left macOS header strip (traffic light safe zone + Back/Forward history controls) */}
      <div className="h-11 px-3 flex items-center justify-end gap-1 app-drag-region shrink-0">
        <div className="flex items-center gap-1 app-no-drag">
          <button
            type="button"
            onClick={onNavigateBack}
            disabled={!canNavigateBack}
            aria-label={t('sidebar.back')}
            title={t('sidebar.back')}
            className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35 transition-colors duration-150"
          >
            <ArrowLeftIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onNavigateForward}
            disabled={!canNavigateForward}
            aria-label={t('sidebar.forward')}
            title={t('sidebar.forward')}
            className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35 transition-colors duration-150"
          >
            <ArrowRightIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => !prev);
              if (searchOpen) {
                setSearchQuery('');
              }
            }}
            aria-label={t('sidebar.filterToggle')}
            aria-expanded={searchOpen}
            className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors duration-150"
          >
            <SearchIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto codex-scroll px-3.5 pb-3.5 pt-1.5 space-y-4">
        <div className="flex items-center justify-between px-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
              Heterarchy
            </span>
            <SidebarNotificationBell onSelectSession={onSelectNotificationSession} />
          </div>
        </div>

        {searchOpen ? (
          <div className="px-1">
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
              }}
              placeholder={t('sidebar.filterPlaceholder')}
              aria-label={t('sidebar.filterAria')}
              className="w-full px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
            />
          </div>
        ) : null}

        <button
          type="button"
          onClick={onNewChat}
          className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[var(--secondary)] flex items-center gap-2 text-xs font-medium text-[var(--foreground)] transition-colors duration-150"
        >
          <NewChatPencilIcon className="w-4 h-4 text-[var(--muted-foreground)]" />
          <span>{t('sidebar.newChat')}</span>
        </button>

        <div className="space-y-1">
          <div className="flex items-center justify-between px-2 py-0.5 text-xs text-[var(--muted-foreground)]">
            <div className="flex items-center gap-1.5 min-w-0">
              <span>{t('sidebar.projects')}</span>
              {projects.length > 1 ? (
                <span className="text-[10px] font-mono text-[var(--muted-foreground)]/80 tabular-nums">
                  {String(projects.length)}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {onDeleteProjects !== undefined && projects.length > 0 ? (
                <button
                  type="button"
                  data-testid="toggle-project-select-mode"
                  aria-pressed={selectMode}
                  aria-label={selectMode ? t('sidebar.selectModeOff') : t('sidebar.selectModeOn')}
                  title={selectMode ? t('sidebar.selectModeOff') : t('sidebar.selectModeOn')}
                  onClick={handleToggleSelectMode}
                  className={
                    selectMode
                      ? 'px-1.5 py-0.5 rounded-md bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150'
                      : 'px-1.5 py-0.5 rounded-md text-[11px] font-medium text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors duration-150'
                  }
                >
                  {selectMode ? t('common.done') : t('common.select')}
                </button>
              ) : null}
              <button
                type="button"
                onClick={onOpenCreateProject}
                title={t('sidebar.createProject')}
                aria-label={t('sidebar.createProject')}
                className="p-1 rounded-lg hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors duration-150"
              >
                <PlusIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {selectMode ? (
            <div
              data-testid="project-bulk-toolbar"
              className="mx-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={allVisibleSelected}
                  aria-label={t('sidebar.selectAllVisible')}
                  data-testid="select-all-projects-checkbox"
                  onClick={handleToggleSelectAllVisible}
                  className="inline-flex items-center gap-1.5 text-[var(--foreground)] font-medium hover:opacity-80"
                >
                  <span
                    aria-hidden="true"
                    className={
                      allVisibleSelected
                        ? 'w-3.5 h-3.5 rounded-[4px] border border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-center shrink-0'
                        : 'w-3.5 h-3.5 rounded-[4px] border border-[var(--border)] bg-[var(--card)] flex items-center justify-center shrink-0'
                    }
                  >
                    {allVisibleSelected ? <CheckIcon className="w-2.5 h-2.5" /> : null}
                  </span>
                  <span>{t('common.selectAll')}</span>
                </button>
                <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  {t('sidebar.selectedCount', { count: effectiveSelectedIds.length })}
                </span>
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  data-testid="cancel-project-select-mode"
                  onClick={exitSelectMode}
                  disabled={isDeletingProjects}
                  className="px-2 py-1 rounded-lg text-[11px] font-medium text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-40 transition-colors duration-150"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  data-testid="bulk-delete-projects-btn"
                  onClick={() => {
                    void runDeleteProjects(effectiveSelectedIds, true);
                  }}
                  disabled={effectiveSelectedIds.length === 0 || isDeletingProjects}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--danger-pill-bg)] text-[var(--danger-pill-fg)] hover:bg-[var(--danger-pill-bg-hover)] disabled:opacity-40 transition-colors duration-150"
                >
                  {isDeletingProjects
                    ? t('sidebar.deleting')
                    : t('sidebar.deleteCount', { count: effectiveSelectedIds.length })}
                </button>
              </div>
              {projectDeleteError !== null ? (
                <div className="text-[11px] text-[var(--error)] break-words" role="alert">
                  {projectDeleteError}
                </div>
              ) : null}
            </div>
          ) : null}

          {filteredProjects.length === 0 ? (
            <div className="px-2 py-2 text-xs text-[var(--muted-foreground)] space-y-1.5">
              <div>
                {normalizedQuery.length > 0 ? t('sidebar.noMatches') : t('sidebar.noWorkspaces')}
              </div>
              {normalizedQuery.length === 0 ? (
                <button
                  type="button"
                  onClick={onOpenCreateProject}
                  className="text-[var(--link)] hover:underline font-medium"
                >
                  + {t('sidebar.createProject')}
                </button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-0.5">
              {filteredProjects.map(({ project, matchedByThreadOnly }, index) => {
                const isExpanded =
                  expandedWorkspaceSet.has(project.workspaceId) || matchedByThreadOnly;
                const isSelectedWorkspace = activeWorkspaceId === project.workspaceId;
                const projectActiveThreadId =
                  activeThreadId !== null &&
                  project.threads.some((t) => t.id === activeThreadId)
                    ? activeThreadId
                    : null;
                return (
                  <SidebarProjectRow
                    key={project.workspaceId}
                    project={project}
                    index={index}
                    discussionMode={discussionMode}
                    isExpanded={isExpanded}
                    isSelectedWorkspace={isSelectedWorkspace}
                    activeThreadId={projectActiveThreadId}
                    selectMode={selectMode}
                    isChecked={selectedProjectIds.has(project.workspaceId)}
                    canDelete={onDeleteProjects !== undefined}
                    isDeleting={isDeletingProjects}
                    onToggleSelect={handleToggleProjectSelect}
                    onToggleExpand={onToggleWorkspaceExpand}
                    onSelectWorkspace={onSelectWorkspace}
                    onNewChat={onNewChat}
                    onStartWorkspaceChat={onStartWorkspaceChat}
                    onDeleteSingleProject={handleDeleteSingleProject}
                    onSelectThread={onSelectThread}
                    onToggleFavoriteThread={onToggleFavoriteThread}
                    onRenameThread={onRenameThread}
                    onDeleteThread={onDeleteThread}
                  />
                );
              })}
            </div>
          )}
        </div>

        {groupedRecents.length > 0 ? (
          <div data-testid="sidebar-other-threads" className="space-y-1">
            <div className="px-2 text-xs text-[var(--muted-foreground)]">{t('sidebar.recents')}</div>
            <div className="space-y-0.5">
              {groupedRecents.map(({ thread, isBranchChild, depth, isLastSibling }) => (
                <SidebarThreadRow
                  key={thread.id}
                  thread={thread}
                  section="recent"
                  isSelected={activeThreadId === thread.id}
                  isBranchChild={isBranchChild}
                  depth={depth}
                  isLastSibling={isLastSibling}
                  onSelectThread={onSelectThread}
                  onToggleFavoriteThread={onToggleFavoriteThread}
                  onRenameThread={onRenameThread}
                  onDeleteThread={onDeleteThread}
                />
              ))}
            </div>
          </div>
        ) : null}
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
