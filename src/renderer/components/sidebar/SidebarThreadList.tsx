import { memo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { formatDiscussionOpener } from '../center/discussionOpener';
import { StarIcon } from '../icons/MonolineIcons';
import type { ThreadSummary } from '../types/uiModels';
import { RecordFolderSection, RecordUnfileDropZone } from './recordFolders/RecordFolderSection';
import { writeRecordDrag } from './recordFolders/recordFolderDnd';
import { partitionRecordsByFolder } from './recordFolders/recordFolderPartition';
import { useRecordFolders, type RecordFoldersController } from './recordFolders/useRecordFolders';
import { SidebarModeHeader } from './SidebarModeLists';
import { ThreadLeadingMarks, ThreadRenameEditor, ThreadRowActionButtons } from './SidebarThreadRowParts';
import { isExecutionThread, type GroupedThreadRow } from './sidebarThreadModel';
import { ThreadAgeLabel, ThreadExecutionStatusBadge } from './ThreadAgeLabel';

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

function resolveThreadButtonTitle(
  t: TFunction,
  thread: ThreadSummary,
  displayTitle: string,
  isBranchChild: boolean,
  executionBadge: string | null,
): string {
  if (isBranchChild && isExecutionThread(thread) && executionBadge !== null) {
    return t('threads.executionRoomTitle', { title: displayTitle, mode: executionBadge });
  }
  if (isBranchChild && thread.forkedFromTurnSeq !== undefined) {
    return t('threads.forkedTitle', { title: displayTitle, turn: thread.forkedFromTurnSeq });
  }
  return displayTitle;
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
  onStopThread,
  draggableRecord = false,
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
  readonly onStopThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly draggableRecord?: boolean | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = useState(false);
  const isExecution = isExecutionThread(thread);
  const displayTitle = formatThreadDisplayTitle(thread, isBranchChild);
  const executionBadge = thread.executionMode === 'dag' ? 'DAG' : null;
  const showPulseDot = thread.status === 'running' || (isBranchChild && thread.unread);
  const originLine =
    thread.origin === undefined
      ? null
      : `${formatDiscussionOpener(t, thread.origin.openedBy)} · ${thread.origin.purpose}`;
  const titleText = <span className="truncate">{displayTitle}</span>;
  const layout = resolveSidebarThreadLayout(section, isBranchChild, depth, isSelected);
  const hasActions =
    onToggleFavoriteThread !== undefined || onRenameThread !== undefined || onDeleteThread !== undefined;
  const startRename = onRenameThread === undefined ? undefined : () => { setIsEditing(true); };

  return (
    <div
      draggable={draggableRecord && !isEditing}
      onDragStart={(event) => { writeRecordDrag(event, 'discussion', thread.id); }}
      data-testid={`sidebar-${section}-thread-${thread.id}`}
      data-thread-branch={isBranchChild ? 'true' : 'false'}
      data-parent-thread-id={thread.parentThreadId}
      className={`group flex items-center gap-0.5 rounded-xl pr-1 ${ROW_SELECT_FOCUS_RING} transition-colors duration-150 ${isSelected ? 'bg-[var(--secondary)]' : 'hover:bg-[var(--secondary)]'}`}
    >
      {isEditing ? (
        <ThreadRenameEditor
          thread={thread}
          section={section}
          editPadClass={layout.editPad}
          onRenameThread={onRenameThread}
          onClose={() => { setIsEditing(false); }}
        />
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              onSelectThread(thread);
            }}
            title={resolveThreadButtonTitle(t, thread, displayTitle, isBranchChild, executionBadge)}
            className={`sidebar-row-select flex-1 min-w-0 text-left ${layout.rowIndent} rounded-xl flex items-center justify-between gap-1.5 text-xs ${layout.textTone} transition-colors duration-150`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <ThreadLeadingMarks
                thread={thread}
                section={section}
                isBranchChild={isBranchChild}
                isLastSibling={isLastSibling}
                isExecution={isExecution}
                showPulseDot={showPulseDot}
              />
              {thread.favorite === true ? (
                <StarIcon className="w-3 h-3 text-[var(--warning)] shrink-0" filled={true} />
              ) : null}
              {originLine === null ? (
                titleText
              ) : (
                <span className="flex min-w-0 flex-col">
                  {titleText}
                  <span
                    data-testid={`thread-origin-${thread.id}`}
                    title={originLine}
                    className="truncate text-[11px] font-normal text-[var(--muted-foreground)]"
                  >
                    {originLine}
                  </span>
                </span>
              )}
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
          {hasActions ? (
            <ThreadRowActionButtons
              thread={thread}
              section={section}
              onToggleFavoriteThread={onToggleFavoriteThread}
              onStartRename={startRename}
              onDeleteThread={onDeleteThread}
              onStopThread={onStopThread}
            />
          ) : null}
        </>
      )}
    </div>
  );
});

interface ThreadBlock {
  readonly rootId: string;
  readonly rows: readonly GroupedThreadRow[];
}

/** Group a flattened fork tree into root blocks so a filed discussion keeps its branch rooms. */
function toThreadBlocks(rows: readonly GroupedThreadRow[]): readonly ThreadBlock[] {
  const blocks: { rootId: string; rows: GroupedThreadRow[] }[] = [];
  for (const row of rows) {
    const current = blocks.at(-1);
    if (row.depth === 0 || current === undefined) blocks.push({ rootId: row.thread.id, rows: [row] });
    else current.rows.push(row);
  }
  return blocks;
}

function ProjectThreadRows(props: {
  readonly rows: readonly GroupedThreadRow[];
  readonly activeThreadId: string | null;
  readonly folders: RecordFoldersController | null;
  readonly onSelectThread: (thread: ThreadSummary) => void;
  readonly onToggleFavoriteThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly onRenameThread?: ((thread: ThreadSummary, newTitle: string) => void) | undefined;
  readonly onDeleteThread?: ((thread: ThreadSummary) => void) | undefined;
}): ReactElement {
  return (
    <>
      {props.rows.map(({ thread, isBranchChild, depth, isLastSibling }) => (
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
          onStopThread={
            props.folders !== null
              ? (target) => { void props.folders?.stopItem(target.id); }
              : undefined
          }
          draggableRecord={props.folders !== null && depth === 0 && thread.kind === 'discussion'}
        />
      ))}
    </>
  );
}

export function SidebarThreadsSection(props: {
  readonly isDiscussion: boolean;
  readonly groupedThreads: readonly GroupedThreadRow[];
  readonly groupedRecents: readonly GroupedThreadRow[];
  readonly normalizedQuery: string;
  readonly activeThreadId: string | null;
  readonly workspaceId?: string | null | undefined;
  readonly gatewayUrl?: string | undefined;
  readonly onNewChat: () => void;
  readonly onNewDiscussion?: (() => void) | undefined;
  readonly onSelectThread: (thread: ThreadSummary) => void;
  readonly onToggleFavoriteThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly onRenameThread?: ((thread: ThreadSummary, newTitle: string) => void) | undefined;
  readonly onDeleteThread?: ((thread: ThreadSummary) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { isDiscussion, groupedThreads, groupedRecents, normalizedQuery } = props;
  const workspaceId = props.workspaceId ?? null;
  const controller = useRecordFolders({
    kind: 'discussion',
    workspaceId,
    gatewayUrl: props.gatewayUrl,
    enabled: isDiscussion && workspaceId !== null,
  });
  const folders = isDiscussion && workspaceId !== null ? controller : null;
  const blocks = toThreadBlocks(groupedThreads);
  const blockById = new Map(blocks.map((block) => [block.rootId, block]));
  const { byFolder, unfiled } =
    folders !== null
      ? partitionRecordsByFolder(blocks, (block) => block.rootId, folders)
      : { byFolder: new Map<string, readonly string[]>(), unfiled: blocks };
  const rowProps = {
    activeThreadId: props.activeThreadId,
    folders,
    onSelectThread: props.onSelectThread,
    onToggleFavoriteThread: props.onToggleFavoriteThread,
    onRenameThread: props.onRenameThread,
    onDeleteThread: props.onDeleteThread,
  };
  const unfiledRows = unfiled.flatMap((block) => block.rows);
  return (
    <div className="space-y-3">
      <SidebarModeHeader
        title={t(isDiscussion ? 'sidebar.modes.discussionTitle' : 'sidebar.modes.chatTitle')}
        count={groupedThreads.length}
        actionLabel={t(isDiscussion ? 'sidebar.modes.discussionAction' : 'sidebar.modes.chatAction')}
        actionTestId={isDiscussion ? 'sidebar-new-discussion-btn' : 'sidebar-new-chat-btn'}
        onAction={isDiscussion ? (props.onNewDiscussion ?? props.onNewChat) : props.onNewChat}
      />

      {folders !== null ? (
        <RecordFolderSection
          controller={folders}
          visibleByFolder={byFolder}
          renderItem={(rootId) => (
            <ProjectThreadRows key={rootId} rows={blockById.get(rootId)?.rows ?? []} {...rowProps} />
          )}
        />
      ) : null}

      {groupedThreads.length === 0 ? (
        <p className="px-2 py-4 text-center text-xs text-[var(--muted-foreground)]">
          {normalizedQuery.length > 0
            ? t('sidebar.noMatches')
            : t(isDiscussion ? 'sidebar.modes.discussionEmpty' : 'sidebar.modes.chatEmpty')}
        </p>
      ) : (
        <RecordUnfileDropZone controller={controller} enabled={folders !== null}>
          <div className="space-y-0.5">
            <ProjectThreadRows rows={unfiledRows} {...rowProps} />
          </div>
        </RecordUnfileDropZone>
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

