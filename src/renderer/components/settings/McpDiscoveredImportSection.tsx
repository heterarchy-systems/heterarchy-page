import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ConsoleMcpServerItem,
  ConsoleProjectItem,
  DiscoveredMcpCandidateItem,
  McpAccessClass,
  McpDiscoverySource,
  UpsertMcpRegistryServerRequest,
} from '../../api/types';
import {
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_CARD,
  TW_FOCUS_RING,
  TW_INPUT,
} from '../../styles/twTokens';
import { CheckIcon, EditPencilIcon, FolderClosedIcon, PlusIcon } from '../icons/MonolineIcons';
import {
  buildCandidateImportRequest,
  buildWorkspaceOptions,
  resolveWorkspaceNames,
  type WorkspaceOptionItem,
} from './mcpCatalogValidation';

export interface McpDiscoveredImportSectionProps {
  readonly candidates: readonly DiscoveredMcpCandidateItem[];
  readonly registeredServers: readonly ConsoleMcpServerItem[];
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly loading: boolean;
  readonly errorText: string | null;
  readonly busy: boolean;
  readonly online: boolean;
  readonly canImport: boolean;
  readonly onImport: (request: UpsertMcpRegistryServerRequest) => void;
  readonly onLoadIntoEditor: (
    candidate: DiscoveredMcpCandidateItem,
    registered: ConsoleMcpServerItem | undefined,
  ) => void;
}

const SOURCE_LABEL_KEYS = {
  heterarchy_builtin: 'mcpCatalog.sourceBuiltin',
  codex_global: 'mcpCatalog.sourceCodex',
  antigravity_global: 'mcpCatalog.sourceAntigravity',
  workspace_config: 'mcpCatalog.sourceWorkspace',
} as const satisfies Record<McpDiscoverySource, string>;

function resolveSelectedWorkspaceId(
  explicitId: string | undefined,
  candidate: DiscoveredMcpCandidateItem,
  workspaceOptions: readonly WorkspaceOptionItem[],
  activeWorkspaceId?: string | null,
): string {
  const byKey = new Map(
    workspaceOptions.map((opt) => [opt.workspaceId.toLowerCase(), opt.workspaceId]),
  );
  const lookup = (raw: string | null | undefined): string | undefined => {
    const key = raw?.trim().toLowerCase();
    return key ? byKey.get(key) : undefined;
  };
  return (
    lookup(explicitId) ??
    lookup(candidate.suggestedWorkspaceIds[0]) ??
    lookup(activeWorkspaceId) ??
    workspaceOptions[0]?.workspaceId ??
    ''
  );
}

function McpDiscoveredRowActions({
  candidate,
  registered,
  selectedAccess,
  selectedWorkspaceId,
  workspaceOptions,
  busy,
  online,
  canImport,
  onChangeAccess,
  onChangeWorkspace,
  onImport,
  onLoadIntoEditor,
}: {
  readonly candidate: DiscoveredMcpCandidateItem;
  readonly registered: ConsoleMcpServerItem | undefined;
  readonly selectedAccess: McpAccessClass;
  readonly selectedWorkspaceId: string;
  readonly workspaceOptions: readonly WorkspaceOptionItem[];
  readonly busy: boolean;
  readonly online: boolean;
  readonly canImport: boolean;
  readonly onChangeAccess: (next: McpAccessClass) => void;
  readonly onChangeWorkspace: (workspaceId: string) => void;
  readonly onImport: (request: UpsertMcpRegistryServerRequest) => void;
  readonly onLoadIntoEditor: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const isRegistered = candidate.alreadyRegistered || registered !== undefined;

  if (isRegistered) {
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span
          data-testid={`mcp-discovered-registered-${candidate.serverId}`}
          className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--success)]"
        >
          <CheckIcon className="size-3 shrink-0" />
          <span>{t('mcpCatalog.registeredBadge')}</span>
        </span>
        <button
          type="button"
          data-testid={`mcp-discovered-load-${candidate.serverId}`}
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

  if (!candidate.importable) {
    return (
      <span
        data-testid={`mcp-discovered-unimportable-${candidate.serverId}`}
        className="rounded-full bg-[var(--secondary)] px-2.5 py-1 text-[11px] text-[var(--muted-foreground)]"
      >
        {candidate.unimportableReason ?? t('mcpCatalog.unimportableFallback')}
      </span>
    );
  }

  const selectedWorkspaceName =
    workspaceOptions.find((w) => w.workspaceId === selectedWorkspaceId)?.displayName ??
    selectedWorkspaceId.slice(0, 8);

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <select
        aria-label={t('mcpCatalog.accessClassSelectAria', { id: candidate.serverId })}
        data-testid={`mcp-discovered-access-${candidate.serverId}`}
        disabled={busy || !online}
        value={selectedAccess}
        onChange={(e) => {
          onChangeAccess(e.target.value === 'write_capable' ? 'write_capable' : 'read_only');
        }}
        className={`${TW_INPUT} w-auto`}
      >
        <option value="read_only">read_only</option>
        <option value="write_capable">write_capable</option>
      </select>

      <button
        type="button"
        data-testid={`mcp-import-global-${candidate.serverId}`}
        disabled={busy || !online || !canImport}
        onClick={() => {
          onImport(buildCandidateImportRequest(candidate, selectedAccess, 'global', []));
        }}
        className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
      >
        <PlusIcon className="size-3 shrink-0" />
        <span>{t('mcpCatalog.importGlobal')}</span>
      </button>

      {workspaceOptions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label={t('mcpCatalog.importWorkspaceLabel', { id: candidate.serverId })}
            data-testid={`mcp-import-workspace-select-${candidate.serverId}`}
            disabled={busy || !online}
            value={selectedWorkspaceId}
            onChange={(e) => {
              onChangeWorkspace(e.target.value);
            }}
            className={`${TW_INPUT} w-auto`}
          >
            {workspaceOptions.map((ws) => (
              <option key={ws.workspaceId} value={ws.workspaceId}>
                {ws.displayName}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid={`mcp-import-workspace-${candidate.serverId}`}
            disabled={busy || !online || !canImport || selectedWorkspaceId.length === 0}
            onClick={() => {
              onImport(
                buildCandidateImportRequest(candidate, selectedAccess, 'workspace', [
                  selectedWorkspaceId,
                ]),
              );
            }}
            className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING} cursor-pointer`}
          >
            <FolderClosedIcon className="size-3 shrink-0" />
            <span>{t('mcpCatalog.importWorkspace', { name: selectedWorkspaceName })}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

function McpDiscoveredCandidateRow({
  candidate,
  registered,
  projects,
  workspaceOptions,
  activeWorkspaceId,
  activeProjectName,
  selectedAccess,
  selectedWorkspaceId,
  busy,
  online,
  canImport,
  onChangeAccess,
  onChangeWorkspace,
  onImport,
  onLoadIntoEditor,
}: {
  readonly candidate: DiscoveredMcpCandidateItem;
  readonly registered: ConsoleMcpServerItem | undefined;
  readonly projects: readonly ConsoleProjectItem[];
  readonly workspaceOptions: readonly WorkspaceOptionItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly selectedAccess: McpAccessClass;
  readonly selectedWorkspaceId: string;
  readonly busy: boolean;
  readonly online: boolean;
  readonly canImport: boolean;
  readonly onChangeAccess: (next: McpAccessClass) => void;
  readonly onChangeWorkspace: (workspaceId: string) => void;
  readonly onImport: (request: UpsertMcpRegistryServerRequest) => void;
  readonly onLoadIntoEditor: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const endpointPreview =
    candidate.transport === 'stdio'
      ? `${candidate.command ?? ''} ${candidate.args.join(' ')}`.trim()
      : (candidate.url ?? '');
  const showSuggestedWorkspace =
    candidate.suggestedScope === 'workspace' && candidate.suggestedWorkspaceIds.length > 0;

  return (
    <div
      data-testid={`mcp-discovered-row-${candidate.serverId}`}
      className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3 text-xs"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-semibold text-[var(--foreground)]">
            {candidate.displayName}
          </span>
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
            {candidate.serverId}
          </span>
          <span className="rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--foreground)]">
            {t(SOURCE_LABEL_KEYS[candidate.source])}
          </span>
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
            {candidate.transport}
          </span>
          {showSuggestedWorkspace ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--link-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--link)]">
              <FolderClosedIcon className="size-3 shrink-0" />
              <span>
                {t('mcpCatalog.suggestedWorkspaceHint', {
                  names: resolveWorkspaceNames(
                    candidate.suggestedWorkspaceIds,
                    projects,
                    activeWorkspaceId,
                    activeProjectName,
                  ),
                })}
              </span>
            </span>
          ) : null}
        </div>
        {endpointPreview.length > 0 ? (
          <p className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
            {endpointPreview}
          </p>
        ) : null}
        {candidate.sourcePath.length > 0 ? (
          <p className="truncate font-mono text-[11px] text-[var(--placeholder)]">
            {candidate.sourcePath}
          </p>
        ) : null}
        {candidate.envKeys.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            {candidate.envKeys.map((envKey) => (
              <span
                key={envKey}
                className="rounded-lg border border-[var(--card-border)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]"
              >
                {envKey}
              </span>
            ))}
          </div>
        ) : null}
        {candidate.description.length > 0 ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">{candidate.description}</p>
        ) : null}
      </div>

      <McpDiscoveredRowActions
        candidate={candidate}
        registered={registered}
        selectedAccess={selectedAccess}
        selectedWorkspaceId={selectedWorkspaceId}
        workspaceOptions={workspaceOptions}
        busy={busy}
        online={online}
        canImport={canImport}
        onChangeAccess={onChangeAccess}
        onChangeWorkspace={onChangeWorkspace}
        onImport={onImport}
        onLoadIntoEditor={onLoadIntoEditor}
      />
    </div>
  );
}

export function McpDiscoveredImportSection({
  candidates,
  registeredServers,
  projects,
  activeWorkspaceId,
  activeProjectName,
  loading,
  errorText,
  busy,
  online,
  canImport,
  onImport,
  onLoadIntoEditor,
}: McpDiscoveredImportSectionProps): ReactElement {
  const { t } = useTranslation();
  const [accessByKey, setAccessByKey] = useState<Readonly<Record<string, McpAccessClass>>>({});
  const [workspaceByKey, setWorkspaceByKey] = useState<Readonly<Record<string, string>>>({});

  const registeredById = new Map(registeredServers.map((server) => [server.serverId, server]));
  const workspaceOptions = buildWorkspaceOptions(projects, activeWorkspaceId, activeProjectName);

  return (
    <section data-testid="mcp-discovered-section" className={`${TW_CARD} space-y-3 p-5`}>
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-sm font-semibold text-[var(--foreground)]">
            {t('mcpCatalog.discoveredTitle')}
          </h4>
          <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
            {candidates.length}
          </span>
        </div>
        <p className="text-[11px] text-[var(--muted-foreground)]">
          {t('mcpCatalog.discoveredSubtitle')}
        </p>
      </header>

      {errorText !== null ? (
        <p data-testid="mcp-discovered-error" role="alert" className="text-xs text-[var(--error)]">
          {errorText}
        </p>
      ) : null}

      {loading && candidates.length === 0 ? (
        <p className="py-2 text-xs text-[var(--muted-foreground)]">
          {t('mcpCatalog.loadingCatalog')}
        </p>
      ) : candidates.length === 0 ? (
        <p data-testid="mcp-discovered-empty" className="py-2 text-xs text-[var(--muted-foreground)]">
          {t('mcpCatalog.discoveredEmpty')}
        </p>
      ) : (
        <div className="space-y-2">
          {candidates.map((candidate) => {
            const key = `${candidate.source}:${candidate.serverId}`;
            const registered = registeredById.get(candidate.serverId);
            return (
              <McpDiscoveredCandidateRow
                key={key}
                candidate={candidate}
                registered={registered}
                projects={projects}
                workspaceOptions={workspaceOptions}
                activeWorkspaceId={activeWorkspaceId}
                activeProjectName={activeProjectName}
                selectedAccess={accessByKey[key] ?? candidate.suggestedAccessClass}
                selectedWorkspaceId={resolveSelectedWorkspaceId(
                  workspaceByKey[key],
                  candidate,
                  workspaceOptions,
                  activeWorkspaceId,
                )}
                busy={busy}
                online={online}
                canImport={canImport}
                onChangeAccess={(next) => {
                  setAccessByKey((prev) => ({ ...prev, [key]: next }));
                }}
                onChangeWorkspace={(nextWs) => {
                  setWorkspaceByKey((prev) => ({ ...prev, [key]: nextWs }));
                }}
                onImport={onImport}
                onLoadIntoEditor={() => {
                  onLoadIntoEditor(candidate, registered);
                }}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
