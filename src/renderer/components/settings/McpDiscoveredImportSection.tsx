import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ALL_MCP_CLI_TARGETS,
  type ConsoleMcpServerItem,
  type ConsoleProjectItem,
  type DiscoveredMcpCandidateItem,
  type McpAccessClass,
  type McpCliEngineTarget,
  type McpDiscoverySource,
  type UpsertMcpRegistryServerRequest,
} from '../../api/types';
import { TW_BTN_PRIMARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import { PlusIcon } from '../icons/MonolineIcons';
import { McpCliTargetSelector } from './McpCliSyncPills';
import { isCandidateUnregisteredForScope } from './mcpCatalogBatchActions';
import {
  resolveActiveScopeLabel,
  sortCandidatesForMode,
  type McpCatalogScopeMode,
} from './mcpCatalogDataOps';
import {
  CandidateScopeHintBadge,
  McpDiscoveredGlobalActions,
  McpDiscoveredProjectActions,
} from './McpDiscoveredRowActions';

export interface McpDiscoveredImportSectionProps {
  readonly scopeMode: McpCatalogScopeMode;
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
  readonly cliSyncAvailable?: boolean | undefined;
  readonly onImport: (
    request: UpsertMcpRegistryServerRequest,
    targetClis?: readonly McpCliEngineTarget[],
  ) => void;
  readonly onBulkImport?:
    | ((
        candidates: readonly DiscoveredMcpCandidateItem[],
        accessByKey: Readonly<Record<string, McpAccessClass>>,
        targetClis: readonly McpCliEngineTarget[],
      ) => void)
    | undefined;
  readonly onLoadIntoEditor: (
    candidate: DiscoveredMcpCandidateItem,
    registered: ConsoleMcpServerItem | undefined,
  ) => void;
}

const SOURCE_LABEL_KEYS = {
  heterarchy_builtin: 'mcpCatalog.sourceBuiltin',
  codex_global: 'mcpCatalog.sourceCodex',
  claude_global: 'mcpCatalog.sourceClaude',
  antigravity_global: 'mcpCatalog.sourceAntigravity',
  workspace_config: 'mcpCatalog.sourceWorkspace',
} as const satisfies Record<McpDiscoverySource, string>;

type SourceFilterId =
  | 'all'
  | 'claude_global'
  | 'codex_global'
  | 'antigravity_global'
  | 'workspace_config';

const SOURCE_FILTER_PILLS = [
  { id: 'all', labelKey: 'mcpCatalog.sourceFilterAll' },
  { id: 'claude_global', labelKey: 'mcpCatalog.sourceFilterClaude' },
  { id: 'codex_global', labelKey: 'mcpCatalog.sourceFilterCodex' },
  { id: 'antigravity_global', labelKey: 'mcpCatalog.sourceFilterGemini' },
  { id: 'workspace_config', labelKey: 'mcpCatalog.sourceFilterWorkspace' },
] as const satisfies readonly { readonly id: SourceFilterId; readonly labelKey: string }[];

function McpDiscoveredCandidateRow({
  scopeMode,
  candidate,
  registered,
  projects,
  activeWorkspaceId,
  activeProjectName,
  activeName,
  selectedAccess,
  busy,
  online,
  canImport,
  onChangeAccess,
  onImport,
  onLoadIntoEditor,
}: {
  readonly scopeMode: McpCatalogScopeMode;
  readonly candidate: DiscoveredMcpCandidateItem;
  readonly registered: ConsoleMcpServerItem | undefined;
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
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
  const endpointPreview =
    candidate.transport === 'stdio'
      ? `${candidate.command ?? ''} ${candidate.args.join(' ')}`.trim()
      : (candidate.url ?? '');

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
          <CandidateScopeHintBadge
            scopeMode={scopeMode}
            candidate={candidate}
            projects={projects}
            activeWorkspaceId={activeWorkspaceId}
            activeProjectName={activeProjectName}
          />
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

      {scopeMode === 'global' ? (
        <McpDiscoveredGlobalActions
          candidate={candidate}
          registered={registered}
          projects={projects}
          activeWorkspaceId={activeWorkspaceId}
          activeProjectName={activeProjectName}
          selectedAccess={selectedAccess}
          busy={busy}
          online={online}
          canImport={canImport}
          onChangeAccess={onChangeAccess}
          onImport={onImport}
          onLoadIntoEditor={onLoadIntoEditor}
        />
      ) : (
        <McpDiscoveredProjectActions
          candidate={candidate}
          registered={registered}
          activeWorkspaceId={activeWorkspaceId?.trim() ?? ''}
          activeName={activeName}
          selectedAccess={selectedAccess}
          busy={busy}
          online={online}
          canImport={canImport}
          onChangeAccess={onChangeAccess}
          onImport={onImport}
          onLoadIntoEditor={onLoadIntoEditor}
        />
      )}
    </div>
  );
}

export function McpDiscoveredImportSection({
  scopeMode,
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
  cliSyncAvailable = false,
  onImport,
  onBulkImport,
  onLoadIntoEditor,
}: McpDiscoveredImportSectionProps): ReactElement {
  const { t } = useTranslation();
  const [accessByKey, setAccessByKey] = useState<Readonly<Record<string, McpAccessClass>>>({});
  const [sourceFilter, setSourceFilter] = useState<SourceFilterId>('all');
  const [importTargetClis, setImportTargetClis] = useState<readonly McpCliEngineTarget[]>(
    ALL_MCP_CLI_TARGETS,
  );
  const registeredById = new Map(registeredServers.map((server) => [server.serverId, server]));
  const orderedCandidates = sortCandidatesForMode(candidates, scopeMode, activeWorkspaceId);
  const filteredCandidates =
    sourceFilter === 'all'
      ? orderedCandidates
      : orderedCandidates.filter((candidate) => candidate.source === sourceFilter);
  const unregisteredImportable = filteredCandidates.filter((candidate) =>
    isCandidateUnregisteredForScope(
      candidate,
      registeredById.get(candidate.serverId),
      scopeMode,
      activeWorkspaceId,
    ),
  );
  const activeName = resolveActiveScopeLabel(
    projects,
    activeWorkspaceId,
    activeProjectName,
    t('mcpCatalog.currentFolderFallback'),
  );

  return (
    <section data-testid="mcp-discovered-section" className={`${TW_CARD} space-y-3 p-5`}>
      <header className="space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-semibold text-[var(--foreground)]">
                {t('mcpCatalog.discoveredTitle')}
              </h4>
              <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                {filteredCandidates.length}
              </span>
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              {scopeMode === 'global'
                ? t('mcpCatalog.discoveredGlobalSubtitle')
                : t('mcpCatalog.discoveredProjectSubtitle', { name: activeName })}
            </p>
          </div>

          {onBulkImport !== undefined && unregisteredImportable.length > 0 ? (
            <button
              type="button"
              data-testid="mcp-discovered-bulk-import-btn"
              disabled={busy || !online || !canImport}
              onClick={() => {
                onBulkImport(
                  unregisteredImportable,
                  accessByKey,
                  cliSyncAvailable ? importTargetClis : [],
                );
              }}
              className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING} shrink-0 cursor-pointer`}
            >
              <PlusIcon className="size-3 shrink-0" />
              <span>
                {t('mcpCatalog.bulkImportUnregistered', { count: unregisteredImportable.length })}
              </span>
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap items-center gap-1" role="group" aria-label={t('mcpCatalog.discoveredTitle')}>
            {SOURCE_FILTER_PILLS.map((pill) => {
              const active = sourceFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={active}
                  data-testid={`mcp-discovered-filter-${pill.id}`}
                  onClick={() => {
                    setSourceFilter(pill.id);
                  }}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING} ${
                    active
                      ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
                      : 'border-[var(--card-border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {t(pill.labelKey)}
                </button>
              );
            })}
          </div>
          {cliSyncAvailable ? (
            <McpCliTargetSelector
              selectedClis={importTargetClis}
              onChange={setImportTargetClis}
              label={t('mcpCatalog.discoveredConnectClisLabel')}
              disabled={busy || !online}
              compact
              testIdPrefix="mcp-discovered-cli-target"
            />
          ) : null}
        </div>
      </header>

      {errorText !== null ? (
        <p data-testid="mcp-discovered-error" role="alert" className="text-xs text-[var(--error)]">
          {errorText}
        </p>
      ) : null}

      {loading && filteredCandidates.length === 0 ? (
        <p className="py-2 text-xs text-[var(--muted-foreground)]">
          {t('mcpCatalog.loadingCatalog')}
        </p>
      ) : filteredCandidates.length === 0 ? (
        <p data-testid="mcp-discovered-empty" className="py-2 text-xs text-[var(--muted-foreground)]">
          {t('mcpCatalog.discoveredEmpty')}
        </p>
      ) : (
        <div className="space-y-2">
          {filteredCandidates.map((candidate) => {
            const key = `${candidate.source}:${candidate.serverId}`;
            const registered = registeredById.get(candidate.serverId);
            return (
              <McpDiscoveredCandidateRow
                key={key}
                scopeMode={scopeMode}
                candidate={candidate}
                registered={registered}
                projects={projects}
                activeWorkspaceId={activeWorkspaceId}
                activeProjectName={activeProjectName}
                activeName={activeName}
                selectedAccess={accessByKey[key] ?? candidate.suggestedAccessClass}
                busy={busy}
                online={online}
                canImport={canImport}
                onChangeAccess={(next) => {
                  setAccessByKey((prev) => ({ ...prev, [key]: next }));
                }}
                onImport={(req) => {
                  onImport(req, cliSyncAvailable ? importTargetClis : undefined);
                }}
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
