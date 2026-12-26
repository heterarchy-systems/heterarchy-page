import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { WorkspaceOrganizationEntry } from '../../api/nativeOrganizationTypes';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { StopSquareIcon, TrashIcon } from '../icons/MonolineIcons';
import type { AgentProfileView } from '../types/uiModels';
import { formatOrganizationSidebarLabel } from './organizationSidebarLabel';
import { RecordConfirmDialog } from './recordFolders/RecordConfirmDialog';
import { writeRecordDrag } from './recordFolders/recordFolderDnd';
import { partitionRecordsByFolder } from './recordFolders/recordFolderPartition';
import { RecordFolderSection, RecordUnfileDropZone } from './recordFolders/RecordFolderSection';
import { useRecordFolders } from './recordFolders/useRecordFolders';
import { SidebarModeHeader } from './SidebarModeLists';

export interface OrganizationSidebarPanelBindings {
  readonly organizations: readonly WorkspaceOrganizationEntry[];
  readonly profiles: readonly AgentProfileView[];
  readonly selectedOrganizationId: string | null;
  readonly onSelectOrganization: (organizationId: string) => void;
  readonly onNewOrganization: () => void;
  readonly onDeleteOrganization: (organizationId: string) => Promise<void>;
  readonly onOrganizationsRemoved?: ((organizationIds: readonly string[]) => void) | undefined;
  readonly onOrganizationStopped?: (() => void) | undefined;
}

export interface OrganizationsSidebarPanelProps extends OrganizationSidebarPanelBindings {
  readonly workspaceId: string | null;
  readonly gatewayUrl?: string | undefined;
  readonly normalizedQuery: string;
}

function trimNonEmpty(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function OrganizationSidebarRow(props: {
  readonly entry: WorkspaceOrganizationEntry;
  readonly profiles: readonly AgentProfileView[];
  readonly selected: boolean;
  readonly draggable: boolean;
  readonly onSelect: () => void;
  readonly onStop?: (() => void) | undefined;
  readonly onRequestDelete: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { entry, profiles, selected, draggable } = props;
  const orgId = entry.organization.organizationId;
  const headline = formatOrganizationSidebarLabel(entry, profiles);
  const workTitle = trimNonEmpty(entry.latestWorkTitle);
  const showOrgNameSubtitle = workTitle !== null && workTitle !== entry.organization.displayName;
  const teamMeta = t('sidebar.modes.organizationsTeamMeta', {
    teams: entry.activeTeamCount,
    members: entry.totalMemberCount,
  });

  return (
    <div
      draggable={draggable}
      onDragStart={(event) => {
        writeRecordDrag(event, 'organization', orgId);
      }}
      data-testid={`sidebar-org-row-${orgId}`}
      className="group flex items-start gap-0.5 rounded-xl pr-1"
    >
      <button
        type="button"
        data-testid={`sidebar-org-select-${orgId}`}
        aria-current={selected ? 'true' : undefined}
        onClick={props.onSelect}
        className={`w-full space-y-1 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${TW_FOCUS_RING} ${
          selected ? 'bg-[var(--secondary)]' : 'hover:bg-[var(--secondary)]/70'
        }`}
      >
        <div className="flex min-w-0 items-start gap-2">
          <span
            aria-hidden="true"
            className={`mt-1.5 size-2 shrink-0 rounded-full ${
              entry.hasActiveWork ? 'bg-[var(--success)]' : 'bg-[var(--muted-foreground)]/40'
            }`}
          />
          <span className="min-w-0 flex-1 line-clamp-2 text-xs font-medium leading-snug text-[var(--foreground)]">
            {headline}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1.5 pl-4 text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {showOrgNameSubtitle ? (
            <span className="min-w-0 truncate">{entry.organization.displayName}</span>
          ) : null}
          <span className="shrink-0 font-mono">{teamMeta}</span>
        </div>
      </button>

      <span className="flex items-center gap-0.5 pt-1.5 shrink-0 w-0 overflow-hidden opacity-0 group-hover:w-auto group-hover:overflow-visible group-hover:opacity-100 group-focus-within:w-auto group-focus-within:overflow-visible group-focus-within:opacity-100 transition-opacity duration-150">
        {entry.hasActiveWork && props.onStop !== undefined ? (
          <button
            type="button"
            data-testid={`org-sidebar-stop-${orgId}`}
            aria-label={t('sidebar.records.stopOrgAria', { name: entry.organization.displayName })}
            title={t('sidebar.records.stop')}
            onClick={(event) => {
              event.stopPropagation();
              props.onStop?.();
            }}
            className={`p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--warning-soft)] hover:text-[var(--warning)] shrink-0 transition-colors cursor-pointer ${TW_FOCUS_RING}`}
          >
            <StopSquareIcon className="w-3.5 h-3.5" />
          </button>
        ) : null}
        <button
          type="button"
          data-testid={`org-sidebar-delete-${orgId}`}
          aria-label={t('sidebar.records.deleteOrgAria', { name: entry.organization.displayName })}
          title={t('sidebar.records.delete')}
          onClick={(event) => {
            event.stopPropagation();
            props.onRequestDelete();
          }}
          className={`p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--error-soft)] hover:text-[var(--error)] shrink-0 transition-colors cursor-pointer ${TW_FOCUS_RING}`}
        >
          <TrashIcon className="w-3.5 h-3.5" />
        </button>
      </span>
    </div>
  );
}

/**
 * Multi-organization sidebar mirroring `DAG 실행`: user folders (`item_kind="organization"`),
 * HTML5 drag-and-drop filing/unfiling, `Model(Effect) - 작업 이름` rows, and profile-preserving hard-delete.
 */
export function OrganizationsSidebarPanel(props: OrganizationsSidebarPanelProps): ReactElement {
  const { t } = useTranslation();
  const [pendingDelete, setPendingDelete] = useState<WorkspaceOrganizationEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const controller = useRecordFolders({
    kind: 'organization',
    workspaceId: props.workspaceId,
    gatewayUrl: props.gatewayUrl,
    enabled: props.workspaceId !== null,
    onItemsRemoved: props.onOrganizationsRemoved,
  });

  const filtered = useMemo(() => {
    if (props.normalizedQuery.length === 0) return props.organizations;
    return props.organizations.filter((entry) => {
      const headline = formatOrganizationSidebarLabel(entry, props.profiles);
      const searchable = `${headline} ${entry.organization.displayName} ${entry.latestWorkTitle} ${entry.organization.organizationId}`;
      return searchable.toLowerCase().includes(props.normalizedQuery);
    });
  }, [props.organizations, props.profiles, props.normalizedQuery]);

  const orgsById = useMemo(
    () => new Map(filtered.map((entry) => [entry.organization.organizationId, entry])),
    [filtered],
  );
  const { byFolder, unfiled } = partitionRecordsByFolder(
    filtered,
    (entry) => entry.organization.organizationId,
    controller,
  );
  const foldersEnabled = props.workspaceId !== null;

  const renderRow = (entry: WorkspaceOrganizationEntry): ReactElement => {
    const orgId = entry.organization.organizationId;
    return (
      <OrganizationSidebarRow
        key={orgId}
        entry={entry}
        profiles={props.profiles}
        selected={props.selectedOrganizationId === orgId}
        draggable={foldersEnabled}
        onSelect={() => {
          props.onSelectOrganization(orgId);
        }}
        onStop={
          foldersEnabled
            ? () => {
                void controller.stopItem(orgId).finally(() => {
                  props.onOrganizationStopped?.();
                });
              }
            : undefined
        }
        onRequestDelete={() => {
          setDeleteError(null);
          setPendingDelete(entry);
        }}
      />
    );
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (pendingDelete === null || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    const targetId = pendingDelete.organization.organizationId;
    try {
      await props.onDeleteOrganization(targetId);
      setPendingDelete(null);
      await controller.refresh();
    } catch (error: unknown) {
      setDeleteError(error instanceof Error ? error.message : String(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div data-testid="sidebar-organizations-list" className="space-y-3">
      <SidebarModeHeader
        title={t('sidebar.modes.organizationsTitle')}
        count={filtered.length}
        actionLabel={t('sidebar.modes.organizationsAction')}
        actionTestId="sidebar-new-org-btn"
        onAction={props.onNewOrganization}
      />

      {foldersEnabled ? (
        <RecordFolderSection
          controller={controller}
          visibleByFolder={byFolder}
          renderItem={(orgId) => {
            const entry = orgsById.get(orgId);
            return entry === undefined ? null : renderRow(entry);
          }}
        />
      ) : null}

      {deleteError !== null ? (
        <p role="alert" data-testid="org-sidebar-delete-error" className="px-2 text-[11px] text-[var(--error)]">
          {deleteError}
        </p>
      ) : null}

      {filtered.length === 0 ? (
        <p className="px-2 py-6 text-center text-xs text-[var(--muted-foreground)]">
          {props.normalizedQuery.length > 0
            ? t('sidebar.noMatches')
            : t('sidebar.modes.organizationsEmpty')}
        </p>
      ) : (
        <RecordUnfileDropZone controller={controller} enabled={foldersEnabled}>
          <div className="space-y-0.5">{unfiled.map(renderRow)}</div>
        </RecordUnfileDropZone>
      )}

      {pendingDelete !== null ? (
        <RecordConfirmDialog
          title={t('sidebar.records.deleteOrgTitle', {
            name: pendingDelete.organization.displayName,
          })}
          description={t('sidebar.records.deleteOrgDescription', {
            name: pendingDelete.organization.displayName,
          })}
          cancelLabel={t('common.cancel')}
          onCancel={() => {
            if (!deleting) setPendingDelete(null);
          }}
          actions={[
            {
              label: deleting ? t('sidebar.deleting') : t('sidebar.records.delete'),
              testId: 'org-sidebar-confirm-delete',
              tone: 'danger',
              onSelect: () => {
                void handleConfirmDelete();
              },
            },
          ]}
        />
      ) : null}
    </div>
  );
}
