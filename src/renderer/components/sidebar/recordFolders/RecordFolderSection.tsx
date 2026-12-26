import { useState, type DragEvent, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  EditPencilIcon,
  FolderClosedIcon,
  FolderOpenIcon,
  PlusIcon,
  TrashIcon,
} from '../../icons/MonolineIcons';
import { RecordConfirmDialog } from './RecordConfirmDialog';
import type { RecordFolder } from './recordFolderClient';
import { hasRecordDrag, readRecordDrag } from './recordFolderDnd';
import type { RecordFoldersController } from './useRecordFolders';

const ICON_BUTTON = `p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[var(--foreground)] shrink-0 transition-colors cursor-pointer ${TW_FOCUS_RING}`;
const NAME_INPUT =
  'flex-1 min-w-0 px-2 py-0.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] focus:outline-none';

function FolderNameInput(props: {
  readonly initial: string;
  readonly testId: string;
  readonly onCommit: (name: string) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(props.initial);
  const commit = (): void => {
    const trimmed = draft.trim();
    if (trimmed.length === 0) props.onCancel();
    else props.onCommit(trimmed);
  };
  return (
    <div className="flex items-center gap-1 px-2 py-1">
      <input
        autoFocus
        type="text"
        maxLength={80}
        data-testid={props.testId}
        aria-label={t('sidebar.records.folderName')}
        placeholder={t('sidebar.records.folderNamePlaceholder')}
        value={draft}
        onChange={(event) => { setDraft(event.target.value); }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
          else if (event.key === 'Escape') {
            event.preventDefault();
            props.onCancel();
          }
        }}
        className={NAME_INPUT}
      />
      <button type="button" aria-label={t('threads.renameSave')} onClick={commit} className={ICON_BUTTON}>
        <CheckIcon className="w-3.5 h-3.5 text-[var(--success)]" />
      </button>
      <button type="button" aria-label={t('threads.renameCancel')} onClick={props.onCancel} className={ICON_BUTTON}>
        <CloseIcon className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function useRecordDropTarget(
  controller: RecordFoldersController,
  folderId: string | null,
  accepts: (itemId: string) => boolean,
): {
  readonly active: boolean;
  readonly handlers: {
    readonly onDragOver: (event: DragEvent) => void;
    readonly onDragLeave: () => void;
    readonly onDrop: (event: DragEvent) => void;
  };
} {
  const [active, setActive] = useState(false);
  return {
    active,
    handlers: {
      onDragOver: (event) => {
        if (!hasRecordDrag(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setActive(true);
      },
      onDragLeave: () => { setActive(false); },
      onDrop: (event) => {
        setActive(false);
        const itemId = readRecordDrag(event, controller.kind);
        if (itemId === null || !accepts(itemId)) return;
        event.preventDefault();
        void controller.moveItems([itemId], folderId);
      },
    },
  };
}

function RecordFolderRow(props: {
  readonly folder: RecordFolder;
  readonly count: number;
  readonly controller: RecordFoldersController;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { folder, controller } = props;
  const [expanded, setExpanded] = useState(true);
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const drop = useRecordDropTarget(
    controller,
    folder.folderId,
    (itemId) => controller.snapshot.assignments.get(itemId) !== folder.folderId,
  );
  return (
    <div
      data-testid={`record-folder-${folder.folderId}`}
      {...drop.handlers}
      className={`space-y-1 rounded-xl transition-colors ${drop.active ? 'bg-[var(--link-soft)] ring-1 ring-inset ring-[var(--link)]' : ''}`}
    >
      {renaming ? (
        <FolderNameInput
          initial={folder.name}
          testId={`record-folder-rename-input-${folder.folderId}`}
          onCommit={(name) => {
            setRenaming(false);
            void controller.renameFolder(folder.folderId, name);
          }}
          onCancel={() => { setRenaming(false); }}
        />
      ) : (
        <div className="group flex items-center gap-0.5 rounded-xl pr-1 hover:bg-[var(--secondary)]/60">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => { setExpanded(!expanded); }}
            onDoubleClick={() => { setRenaming(true); }}
            className={`flex flex-1 min-w-0 items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-xs font-medium text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {expanded ? (
                <ChevronDownIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
              ) : (
                <ChevronRightIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
              )}
              {expanded ? (
                <FolderOpenIcon className="size-3.5 shrink-0 text-[var(--link)]" />
              ) : (
                <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
              )}
              <span className="truncate">{folder.name}</span>
            </span>
            <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">{props.count}</span>
          </button>
          <span className="flex items-center gap-0.5 w-0 overflow-hidden opacity-0 group-hover:w-auto group-hover:opacity-100 group-focus-within:w-auto group-focus-within:opacity-100 transition-opacity">
            <button
              type="button"
              data-testid={`record-folder-rename-${folder.folderId}`}
              aria-label={t('sidebar.records.renameFolder')}
              title={t('sidebar.records.renameFolder')}
              onClick={() => { setRenaming(true); }}
              className={ICON_BUTTON}
            >
              <EditPencilIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid={`record-folder-delete-${folder.folderId}`}
              aria-label={t('sidebar.records.deleteFolder')}
              title={t('sidebar.records.deleteFolder')}
              onClick={() => { setConfirming(true); }}
              className={`${ICON_BUTTON} hover:bg-[var(--error-soft)] hover:text-[var(--error)]`}
            >
              <TrashIcon className="w-3.5 h-3.5" />
            </button>
          </span>
        </div>
      )}
      {expanded ? (
        <div className="ml-3 space-y-0.5 border-l border-[var(--card-border)]/70 pl-2.5">
          {props.count === 0 ? (
            <p className="px-2 py-1.5 text-[11px] text-[var(--muted-foreground)]">{t('sidebar.records.folderEmpty')}</p>
          ) : (
            props.children
          )}
        </div>
      ) : null}
      {confirming ? (
        <RecordConfirmDialog
          title={t('sidebar.records.deleteFolderTitle', { name: folder.name })}
          description={t(
            controller.kind === 'organization'
              ? 'sidebar.records.deleteOrgFolderDescription'
              : 'sidebar.records.deleteFolderDescription',
            { count: props.count },
          )}
          cancelLabel={t('common.cancel')}
          onCancel={() => { setConfirming(false); }}
          actions={[
            {
              label: t('sidebar.records.deleteFolderKeepItems'),
              testId: `record-folder-delete-keep-${folder.folderId}`,
              tone: 'neutral',
              onSelect: () => {
                setConfirming(false);
                void controller.deleteFolder(folder.folderId, false);
              },
            },
            {
              label: t('sidebar.records.deleteFolderWithItems'),
              testId: `record-folder-delete-all-${folder.folderId}`,
              tone: 'danger',
              onSelect: () => {
                setConfirming(false);
                void controller.deleteFolder(folder.folderId, true);
              },
            },
          ]}
        />
      ) : null}
    </div>
  );
}

/** User folders of one record kind; records are dropped in by drag and drop. */
export function RecordFolderSection(props: {
  readonly controller: RecordFoldersController;
  /** Visible record IDs filed per folder (already filtered for search and deletion). */
  readonly visibleByFolder: ReadonlyMap<string, readonly string[]>;
  readonly renderItem: (itemId: string) => ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { controller } = props;
  const [creating, setCreating] = useState(false);
  return (
    <section data-testid={`record-folders-${controller.kind}`} className="space-y-1">
      <div className="flex items-center justify-between px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]">
        <span className="font-medium">{t('sidebar.records.myFolders')}</span>
        <button
          type="button"
          data-testid={`record-folder-create-${controller.kind}`}
          onClick={() => { setCreating(true); }}
          className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}
        >
          <PlusIcon className="size-3" />
          <span>{t('sidebar.records.newFolder')}</span>
        </button>
      </div>
      {creating ? (
        <FolderNameInput
          initial=""
          testId={`record-folder-create-input-${controller.kind}`}
          onCommit={(name) => {
            setCreating(false);
            void controller.createFolder(name);
          }}
          onCancel={() => { setCreating(false); }}
        />
      ) : null}
      {controller.snapshot.folders.length === 0 && !creating ? (
        <p className="px-2 py-1 text-[11px] text-[var(--muted-foreground)]">{t('sidebar.records.noFoldersHint')}</p>
      ) : null}
      {controller.snapshot.folders.map((folder) => {
        const ids = props.visibleByFolder.get(folder.folderId) ?? [];
        return (
          <RecordFolderRow key={folder.folderId} folder={folder} count={ids.length} controller={controller}>
            {ids.map((id) => props.renderItem(id))}
          </RecordFolderRow>
        );
      })}
      {controller.error !== null ? (
        <p role="alert" className="px-2 text-[11px] text-[var(--error)]">{controller.error}</p>
      ) : null}
    </section>
  );
}

/** Drop zone wrapping the default list: dropping a filed record here takes it out of its folder. */
export function RecordUnfileDropZone(props: {
  readonly controller: RecordFoldersController;
  readonly children: ReactNode;
  /** Keeps the same DOM wrapper when folders are unavailable so rows never remount on toggle. */
  readonly enabled?: boolean | undefined;
}): ReactElement {
  const drop = useRecordDropTarget(props.controller, null, (itemId) =>
    props.controller.snapshot.assignments.has(itemId),
  );
  const enabled = props.enabled ?? true;
  return (
    <div
      data-testid={enabled ? `record-unfile-zone-${props.controller.kind}` : undefined}
      {...(enabled ? drop.handlers : {})}
      className={`rounded-xl transition-colors ${enabled && drop.active ? 'bg-[var(--secondary)]/60 ring-1 ring-inset ring-[var(--border)]' : ''}`}
    >
      {props.children}
    </div>
  );
}
