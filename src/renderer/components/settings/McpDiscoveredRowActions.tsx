import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ConsoleMcpServerItem,
  ConsoleProjectItem,
  DiscoveredMcpCandidateItem,
  McpAccessClass,
  UpsertMcpRegistryServerRequest,
} from '../../api/types';
import {
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_FOCUS_RING,
  TW_INPUT,
} from '../../styles/twTokens';
import { CheckIcon, EditPencilIcon, FolderClosedIcon, PlusIcon } from '../icons/MonolineIcons';
import {
  buildCandidateImportRequest,
  buildProjectImportWorkspaceIds,
  isCandidateRecommendedForWorkspace,
  resolveWorkspaceNames,
  serverMatchesWorkspace,
  type McpCatalogScopeMode,
} from './mcpCatalogDataOps';

function AccessSelectControl({
  serverId,
  value,
  disabled,
  onChange,
}: {
  readonly serverId: string;
  readonly value: McpAccessClass;
  readonly disabled: boolean;
  readonly onChange: (next: McpAccessClass) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <select
      aria-label={t('mcpCatalog.accessClassSelectAria', { id: serverId })}
      data-testid={`mcp-discovered-access-${serverId}`}
      disabled={disabled}
      value={value}
      onChange={(e) => {
        onChange(e.target.value === 'write_capable' ? 'write_capable' : 'read_only');
      }}
      className={`${TW_INPUT} w-auto`}
    >
      <option value="read_only">read_only</option>
      <option value="write_capable">write_capable</option>
    </select>
  );
}

function RegisteredWithLoadActions({
  serverId,
  badgeLabel,
  busy,
  onLoadIntoEditor,
}: {
  readonly serverId: string;
  readonly badgeLabel: string;
  readonly busy: boolean;
  readonly onLoadIntoEditor: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <span
        data-testid={`mcp-discovered-registered-${serverId}`}
        className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--success)]"
      >
        <CheckIcon className="size-3 shrink-0" />
        <span>{badgeLabel}</span>
      </span>
      <button
        type="button"
        data-testid={`mcp-discovered-load-${serverId}`}
        disabled={busy}
        onClick={onLoadIntoEditor}
        className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
      >
        <EditPencilIcon className="size-3 shrink-0" />
        <span>{t('mcpCatalog.loadConfig')}</span>
      </button>
    </div>
  );
}

export function McpDiscoveredGlobalActions({
  candidate,
  registered,
  projects,
  activeWorkspaceId,
  activeProjectName,
  selectedAccess,
  busy,
  online,
  canImport,
  onChangeAccess,
  onImport,
  onLoadIntoEditor,
}: {
  readonly candidate: DiscoveredMcpCandidateItem;
  readonly registered: ConsoleMcpServerItem | undefined;
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly selectedAccess: McpAccessClass;
  readonly busy: boolean;
  readonly online: boolean;
  readonly canImport: boolean;
  readonly onChangeAccess: (next: McpAccessClass) => void;
  readonly onImport: (request: UpsertMcpRegistryServerRequest) => void;
  readonly onLoadIntoEditor: () => void;
}): ReactElement {
  const { t } = useTranslation();
  if (registered?.scope === 'global') {
    return (
      <RegisteredWithLoadActions
        serverId={candidate.serverId}
        badgeLabel={t('mcpCatalog.registeredGlobalBadge')}
        busy={busy}
        onLoadIntoEditor={onLoadIntoEditor}
      />
    );
  }
  if (registered?.scope === 'workspace') {
    const names = resolveWorkspaceNames(
      registered.workspaceIds,
      projects,
      activeWorkspaceId,
      activeProjectName,
    );
    return (
      <span
        data-testid={`mcp-discovered-folder-only-registered-${candidate.serverId}`}
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--link-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--link)]"
      >
        <FolderClosedIcon className="size-3 shrink-0" />
        <span>{t('mcpCatalog.registeredFolderOnlyBadge', { names })}</span>
      </span>
    );
  }
  if (!candidate.importable) {
    return (
      <span
        data-testid={`mcp-discovered-unimportable-${candidate.serverId}`}
        className="shrink-0 rounded-full bg-[var(--secondary)] px-2.5 py-1 text-[11px] text-[var(--muted-foreground)]"
      >
        {candidate.unimportableReason ?? t('mcpCatalog.unimportableFallback')}
      </span>
    );
  }
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <AccessSelectControl
        serverId={candidate.serverId}
        value={selectedAccess}
        disabled={busy || !online}
        onChange={onChangeAccess}
      />
      <button
        type="button"
        data-testid={`mcp-import-global-${candidate.serverId}`}
        disabled={busy || !online || !canImport}
        onClick={() => {
          onImport(buildCandidateImportRequest(candidate, selectedAccess, 'global', []));
        }}
        className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING} cursor-pointer`}
      >
        <PlusIcon className="size-3 shrink-0" />
        <span>{t('mcpCatalog.importGlobal')}</span>
      </button>
    </div>
  );
}

export function McpDiscoveredProjectActions({
  candidate,
  registered,
  activeWorkspaceId,
  activeName,
  selectedAccess,
  busy,
  online,
  canImport,
  onChangeAccess,
  onImport,
  onLoadIntoEditor,
}: {
  readonly candidate: DiscoveredMcpCandidateItem;
  readonly registered: ConsoleMcpServerItem | undefined;
  readonly activeWorkspaceId: string;
  readonly activeName: string;
  readonly selectedAccess: McpAccessClass;
  readonly busy: boolean;
  readonly online: boolean;
  readonly canImport: boolean;
  readonly onChangeAccess: (next: McpAccessClass) => void;
  readonly onImport: (request: UpsertMcpRegistryServerRequest) => void;
  readonly onLoadIntoEditor: () => void;
}): ReactElement {
  const { t } = useTranslation();
  if (registered?.scope === 'global') {
    return (
      <span
        data-testid={`mcp-discovered-global-active-${candidate.serverId}`}
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--secondary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--foreground)]"
      >
        <CheckIcon className="size-3 shrink-0" />
        <span>{t('mcpCatalog.projectGlobalActiveBadge')}</span>
      </span>
    );
  }
  if (registered !== undefined && serverMatchesWorkspace(registered, activeWorkspaceId)) {
    return (
      <RegisteredWithLoadActions
        serverId={candidate.serverId}
        badgeLabel={t('mcpCatalog.registeredProjectBadge')}
        busy={busy}
        onLoadIntoEditor={onLoadIntoEditor}
      />
    );
  }
  if (!candidate.importable) {
    return (
      <span
        data-testid={`mcp-discovered-unimportable-${candidate.serverId}`}
        className="shrink-0 rounded-full bg-[var(--secondary)] px-2.5 py-1 text-[11px] text-[var(--muted-foreground)]"
      >
        {candidate.unimportableReason ?? t('mcpCatalog.unimportableFallback')}
      </span>
    );
  }
  const targetWorkspaceIds = buildProjectImportWorkspaceIds(registered, activeWorkspaceId);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <AccessSelectControl
        serverId={candidate.serverId}
        value={selectedAccess}
        disabled={busy || !online}
        onChange={onChangeAccess}
      />
      <button
        type="button"
        data-testid={`mcp-import-project-${candidate.serverId}`}
        disabled={busy || !online || !canImport || activeWorkspaceId.length === 0}
        onClick={() => {
          onImport(
            buildCandidateImportRequest(candidate, selectedAccess, 'workspace', targetWorkspaceIds),
          );
        }}
        className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING} cursor-pointer`}
      >
        <FolderClosedIcon className="size-3 shrink-0" />
        <span>{t('mcpCatalog.importProject', { name: activeName })}</span>
      </button>
    </div>
  );
}

export function CandidateScopeHintBadge({
  scopeMode,
  candidate,
  projects,
  activeWorkspaceId,
  activeProjectName,
}: {
  readonly scopeMode: McpCatalogScopeMode;
  readonly candidate: DiscoveredMcpCandidateItem;
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (scopeMode === 'global') {
    if (candidate.suggestedScope !== 'workspace') return null;
    const names =
      candidate.suggestedWorkspaceIds.length > 0
        ? resolveWorkspaceNames(
            candidate.suggestedWorkspaceIds,
            projects,
            activeWorkspaceId,
            activeProjectName,
          )
        : candidate.displayName;
    return (
      <span
        data-testid={`mcp-discovered-folder-warning-${candidate.serverId}`}
        className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--warning)]"
      >
        <FolderClosedIcon className="size-3 shrink-0" />
        <span>{t('mcpCatalog.globalSuggestedFolderWarning', { names })}</span>
      </span>
    );
  }
  if (!isCandidateRecommendedForWorkspace(candidate, activeWorkspaceId)) return null;
  return (
    <span
      data-testid={`mcp-discovered-recommended-${candidate.serverId}`}
      className="inline-flex items-center gap-1 rounded-full bg-[var(--link-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--link)]"
    >
      <FolderClosedIcon className="size-3 shrink-0" />
      <span>{t('mcpCatalog.projectRecommendedBadge')}</span>
    </span>
  );
}
