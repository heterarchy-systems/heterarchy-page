import { useState, type ReactElement, type SubmitEvent } from 'react';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import { Trans, useTranslation } from 'react-i18next';
import { SkillDirectoryRow } from './SkillDirectoryRow';
import type {
  ClientSkillItem,
  ConsoleProjectItem,
  McpConnectionsResponse,
  SkillPackageItem,
  SkillPackagesResponse,
  UpsertMcpConnectionRequest,
  UpsertSkillPackageRequest,
} from '../../api/types';
import {
  McpCatalogSettingsCard,
  type McpCatalogClient,
} from '../settings/McpCatalogSettingsCard';
import {
  AlertIcon,
  AntigravityBadgeIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  CodexBadgeIcon,
  PackageBoxIcon,
  PlusIcon,
  SearchIcon,
} from '../icons/MonolineIcons';
import type { WorkspaceSkillView } from '../types/uiModels';

export interface SkillsDirectoryViewProps {
  readonly skills: readonly WorkspaceSkillView[];
  readonly equippedSkillIds: readonly string[];
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly skillPackagesMeta?: SkillPackagesResponse | null | undefined;
  readonly mcpConnections?: McpConnectionsResponse | null | undefined;
  readonly client?: McpCatalogClient | undefined;
  readonly projects?: readonly ConsoleProjectItem[] | undefined;
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly isLoading: boolean;
  readonly gatewayOnline: boolean;
  readonly gatewayUrl?: string | undefined;
  readonly truncated?: boolean | undefined;
  readonly errorMessage: string | null;
  readonly onToggleEquipSkill: (skillId: string) => void;
  readonly onApplySkillPackage?: ((pkg: SkillPackageItem) => void) | undefined;
  readonly onUpsertSkillPackage?: ((req: UpsertSkillPackageRequest) => Promise<void>) | undefined;
  readonly onDeleteSkillPackage?: ((packageId: string) => Promise<void>) | undefined;
  readonly onUpsertMcpConnection?: ((req: UpsertMcpConnectionRequest) => Promise<void>) | undefined;
  readonly onRefreshSkills: () => void;
}

type ScopeFilter = 'codex' | 'antigravity' | 'packages' | 'plugin' | 'workspace_mcp';

const CORE_SKILL_PACKAGE_NAME = '$code_core_skills';
const OAUTH_AUTHORIZATION_SERVER_PATH = '/.well-known/oauth-authorization-server';

const SCOPE_TABS = [
  { id: 'codex', labelKey: 'pages.skillsTabCodex' },
  { id: 'antigravity', labelKey: 'pages.skillsTabAntigravity' },
  { id: 'packages', labelKey: 'pages.skillsTabPackages' },
  { id: 'plugin', labelKey: 'pages.skillsTabPlugin' },
  { id: 'workspace_mcp', labelKey: 'pages.skillsTabWorkspaceMcp' },
] as const satisfies readonly { readonly id: ScopeFilter; readonly labelKey: string }[];

const AUTH_OPTIONS = [
  { value: 'OAuth', labelKey: 'admin.skills.authOAuth' },
  { value: 'Bearer', labelKey: 'admin.skills.authBearer' },
  { value: 'None', labelKey: 'admin.skills.authNone' },
] as const satisfies readonly { readonly value: 'OAuth' | 'Bearer' | 'None'; readonly labelKey: string }[];

const MCP_TARGETS = [
  { id: 'both', labelKey: 'admin.skills.targetBoth' },
  { id: 'codex', labelKey: 'admin.skills.targetCodex' },
  { id: 'antigravity', labelKey: 'admin.skills.targetAntigravity' },
] as const;

/** Codex-style Skills (Codex & Antigravity accordions), SQLite-persisted Skill Packages, and MCP lists. */
export function SkillsDirectoryView({
  skills,
  equippedSkillIds,
  skillPackages,
  skillPackagesMeta,
  mcpConnections,
  client,
  projects,
  activeWorkspaceId,
  activeProjectName,
  isLoading,
  gatewayOnline,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  truncated = false,
  errorMessage,
  onToggleEquipSkill,
  onApplySkillPackage,
  onUpsertSkillPackage,
  onDeleteSkillPackage,
  onUpsertMcpConnection,
  onRefreshSkills,
}: SkillsDirectoryViewProps): ReactElement {
  const { t } = useTranslation();
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('codex');
  const [searchQuery, setSearchQuery] = useState('');

  // Collapsible accordion states for Skills (Codex & Antigravity)
  const [codexSkillsOpen, setCodexSkillsOpen] = useState(true);
  const [antigravitySkillsOpen, setAntigravitySkillsOpen] = useState(true);

  // Collapsible accordion states for MCP Connection Lists (Codex & Antigravity)
  const [codexAccordionOpen, setCodexAccordionOpen] = useState(true);
  const [antigravityAccordionOpen, setAntigravityAccordionOpen] = useState(true);

  // Skill Package creation / editing modal state
  const [createPackageOpen, setCreatePackageOpen] = useState(false);
  const [editingPackageMode, setEditingPackageMode] = useState(false);
  const [pkgIdInput, setPkgIdInput] = useState('');
  const [pkgNameInput, setPkgNameInput] = useState('');
  const [pkgDescInput, setPkgDescInput] = useState('');
  const [pkgSelectedSkills, setPkgSelectedSkills] = useState<readonly string[]>([]);
  const [isSavingPackage, setIsSavingPackage] = useState(false);

  // Add Custom MCP Server modal state
  const [customMcpModalOpen, setCustomMcpModalOpen] = useState(false);
  const [mcpName, setMcpName] = useState('');
  const [mcpDescription, setMcpDescription] = useState('');
  const [mcpTransport, setMcpTransport] = useState<'url' | 'stdio'>('url');
  const [mcpEndpoint, setMcpEndpoint] = useState('');
  const [mcpAuthKind, setMcpAuthKind] = useState<'OAuth' | 'Bearer' | 'None'>('OAuth');
  const [mcpAuthMenuOpen, setMcpAuthMenuOpen] = useState(false);
  const [mcpTarget, setMcpTarget] = useState<'both' | 'codex' | 'antigravity'>('both');
  const [mcpOauthAdvancedOpen, setMcpOauthAdvancedOpen] = useState(false);
  const [mcpRiskAccepted, setMcpRiskAccepted] = useState(false);
  const [isSavingMcp, setIsSavingMcp] = useState(false);

  const effectivePackages =
    skillPackages !== undefined
      ? skillPackages
      : (skillPackagesMeta?.packages ?? []);
  const rawCodexSkills: readonly ClientSkillItem[] =
    skillPackagesMeta?.codexSkills ??
    skills
      .filter((s) => s.scope === 'workspace')
      .map((s) => ({
        id: s.id,
        name: s.name,
        client: 'codex' as const,
        description: s.description,
        sourcePath: s.relativePath,
      }));

  const rawAntigravitySkills: readonly ClientSkillItem[] =
    skillPackagesMeta?.antigravitySkills ??
    skills.map((s) => ({
      id: s.id,
      name: s.name,
      client: 'antigravity' as const,
      description: s.description,
      sourcePath: s.relativePath,
    }));

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredCodexSkills = rawCodexSkills.filter((skill) => {
    if (normalizedQuery.length === 0) {
      return true;
    }
    return (
      skill.id.toLowerCase().includes(normalizedQuery) ||
      skill.name.toLowerCase().includes(normalizedQuery) ||
      skill.description.toLowerCase().includes(normalizedQuery)
    );
  });

  const filteredAntigravitySkills = rawAntigravitySkills.filter((skill) => {
    if (normalizedQuery.length === 0) {
      return true;
    }
    return (
      skill.id.toLowerCase().includes(normalizedQuery) ||
      skill.name.toLowerCase().includes(normalizedQuery) ||
      skill.description.toLowerCase().includes(normalizedQuery)
    );
  });

  // Deduplicated selectable skill IDs across both Codex & Antigravity for the Package Modal
  const allSelectableSkills: readonly {
    readonly id: string;
    readonly clientBadge: string;
  }[] = (() => {
    const map = new Map<string, { hasCodex: boolean; hasAgy: boolean }>();
    for (const sk of rawCodexSkills) {
      const prev = map.get(sk.id);
      map.set(sk.id, { hasCodex: true, hasAgy: prev?.hasAgy ?? false });
    }
    for (const sk of rawAntigravitySkills) {
      const prev = map.get(sk.id);
      map.set(sk.id, { hasCodex: prev?.hasCodex ?? false, hasAgy: true });
    }
    for (const sk of skills) {
      if (!map.has(sk.id)) {
        map.set(sk.id, { hasCodex: false, hasAgy: true });
      }
    }
    return Array.from(map.entries()).map(([id, flags]) => ({
      id,
      clientBadge:
        flags.hasCodex && flags.hasAgy ? 'Codex+AGY' : flags.hasCodex ? 'Codex' : 'AGY',
    }));
  })();

  const handleApplyPackage = (pkg: SkillPackageItem): void => {
    if (onApplySkillPackage !== undefined) {
      onApplySkillPackage(pkg);
      return;
    }
    for (const sid of pkg.skillIds) {
      if (!equippedSkillIds.includes(sid)) {
        onToggleEquipSkill(sid);
      }
    }
  };

  const handleOpenNewPackageModal = (): void => {
    setEditingPackageMode(false);
    setPkgIdInput('');
    setPkgNameInput('');
    setPkgDescInput('');
    setPkgSelectedSkills([]);
    setCreatePackageOpen(true);
  };

  const handleOpenEditPackageModal = (pkg: SkillPackageItem): void => {
    setEditingPackageMode(true);
    setPkgIdInput(pkg.packageId);
    setPkgNameInput(pkg.displayName);
    setPkgDescInput(pkg.description);
    setPkgSelectedSkills([...pkg.skillIds]);
    setCreatePackageOpen(true);
  };

  const handleRemoveSkillFromPackage = async (
    pkg: SkillPackageItem,
    skillIdToRemove: string,
  ): Promise<void> => {
    const remaining = pkg.skillIds.filter((s) => s !== skillIdToRemove);
    if (remaining.length === 0) {
      if (onDeleteSkillPackage !== undefined) {
        await onDeleteSkillPackage(pkg.packageId);
      }
      return;
    }
    if (onUpsertSkillPackage !== undefined) {
      await onUpsertSkillPackage({
        packageId: pkg.packageId,
        displayName: pkg.displayName,
        description: pkg.description,
        skillIds: remaining,
      });
    }
  };

  const handleCreatePackageSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const cleanedSlug = pkgIdInput.trim().replace(/^\$+/, '').replace(/\s+/g, '_').toLowerCase();
    if (cleanedSlug.length === 0 || pkgSelectedSkills.length === 0) {
      return;
    }
    setIsSavingPackage(true);
    try {
      if (onUpsertSkillPackage !== undefined) {
        await onUpsertSkillPackage({
          packageId: cleanedSlug,
          displayName: pkgNameInput.trim().length > 0 ? pkgNameInput.trim() : cleanedSlug,
          description:
            pkgDescInput.trim().length > 0
              ? pkgDescInput.trim()
              : `$${cleanedSlug} 묶음 스킬 패키지`,
          skillIds: pkgSelectedSkills,
        });
      }
      setCreatePackageOpen(false);
      setEditingPackageMode(false);
      setPkgIdInput('');
      setPkgNameInput('');
      setPkgDescInput('');
    } finally {
      setIsSavingPackage(false);
    }
  };

  const handleCustomMcpSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const trimmedName = mcpName.trim();
    const trimmedEndpoint = mcpEndpoint.trim();
    if (!mcpRiskAccepted || trimmedName.length === 0 || trimmedEndpoint.length === 0) {
      return;
    }
    const slug = trimmedName
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    setIsSavingMcp(true);
    try {
      if (onUpsertMcpConnection !== undefined) {
        await onUpsertMcpConnection({
          id: slug.length > 0 ? slug : 'custom-mcp',
          name: trimmedName,
          description: mcpDescription.trim(),
          transport: mcpTransport,
          endpoint: trimmedEndpoint,
          authKind: mcpAuthKind,
          target: mcpTarget,
        });
      }
      setCustomMcpModalOpen(false);
      setMcpName('');
      setMcpDescription('');
      setMcpEndpoint('');
      setMcpRiskAccepted(false);
      setMcpAuthMenuOpen(false);
    } finally {
      setIsSavingMcp(false);
    }
  };

  const codexServers = mcpConnections?.codexServers ?? [];
  const antigravityServers = mcpConnections?.antigravityServers ?? [];
  const selectedAuthOption =
    AUTH_OPTIONS.find((opt) => opt.value === mcpAuthKind) ?? AUTH_OPTIONS[0];

  return (
    <section
      aria-label={t('pages.skillsAria')}
      className="flex-1 overflow-y-auto codex-scroll px-8 py-6"
    >
      <div className="w-full space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-[var(--card-border)]">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--foreground)]">{t('pages.skillsTitle')}</h2>
            <p className="text-xs text-[var(--muted-foreground)]">
              <Trans
                i18nKey="admin.skills.pageDescription"
                values={{ name: CORE_SKILL_PACKAGE_NAME }}
                components={{ code: <code className="font-mono text-[var(--foreground)]" /> }}
              />
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenNewPackageModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors duration-150"
            >
              <PackageBoxIcon className="w-3.5 h-3.5" />
              <span>{t('admin.skills.createPackage')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomMcpModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 transition-opacity duration-150"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              <span>{t('admin.skills.addCustomMcp')}</span>
            </button>
            <button
              type="button"
              onClick={onRefreshSkills}
              disabled={isLoading || !gatewayOnline}
              className="px-3 py-1.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-45 transition-colors duration-150"
            >
              {isLoading ? t('common.syncing') : t('common.refresh')}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-[var(--sidebar)] border border-[var(--card-border)]">
            {SCOPE_TABS.map((tab) => {
              const active = scopeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`skills-tab-${tab.id}`}
                  onClick={() => {
                    setScopeFilter(tab.id);
                  }}
                  className={
                    active
                      ? 'px-3 py-1 rounded-xl bg-[var(--card)] text-[var(--foreground)] text-xs font-medium shadow-xs transition-colors duration-150'
                      : 'px-3 py-1 rounded-xl text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-xs font-medium transition-colors duration-150'
                  }
                >
                  {t(tab.labelKey)}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] min-w-[220px]">
            <SearchIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
              }}
              placeholder={t('pages.skillsSearch')}
              aria-label={t('pages.skillsSearchAria')}
              className="w-full bg-transparent text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
            />
          </div>
        </div>

        {scopeFilter === 'workspace_mcp' ? (
          <div data-testid="workspace-mcp-tab-panel">
            <McpCatalogSettingsCard
              active
              client={client}
              gatewayHealth={gatewayOnline ? 'online' : 'offline'}
              projects={projects}
              activeWorkspaceId={activeWorkspaceId}
              activeProjectName={activeProjectName}
              defaultScopeFilter="active_workspace"
            />
          </div>
        ) : null}

        {/* --- 1. PLUGIN TAB: Collapsible Codex & Antigravity MCP Connection Lists --- */}
        {scopeFilter === 'plugin' ? (
          <div className="space-y-3.5" data-testid="plugin-mcp-connection-hub">
            {/* Collapsible Accordion 1: Codex MCP Connection List */}
            <div
              data-testid="codex-mcp-connection-list"
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={codexAccordionOpen}
                onClick={() => {
                  setCodexAccordionOpen((prev) => !prev);
                }}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--sidebar)] transition-colors duration-150 text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--foreground)] shrink-0">
                    <CodexBadgeIcon className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-semibold text-[var(--foreground)]">{t('admin.skills.codexMcpList')}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-xs text-[var(--muted-foreground)]">
                    {codexServers.length}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[var(--muted-foreground)] shrink-0">
                  <ChevronDownIcon
                    className={
                      codexAccordionOpen
                        ? 'w-4 h-4 transition-transform duration-150'
                        : 'w-4 h-4 -rotate-90 transition-transform duration-150'
                    }
                  />
                </div>
              </button>

              {codexAccordionOpen ? (
                <div className="border-t border-[var(--card-border)] bg-[var(--background)]">
                  <div className="px-4 py-2 bg-[var(--sidebar)] border-b border-[var(--card-border)] flex items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
                    <span>{t('admin.skills.sourcePath')}</span>
                    <span className="font-mono text-[var(--foreground)] break-all">
                      {mcpConnections?.codexConfigPath ?? '~/.codex/config.toml'}
                    </span>
                  </div>

                  {codexServers.length === 0 ? (
                    <div className="p-5 text-center text-xs text-[var(--muted-foreground)]">{t('admin.skills.noCodexServers')}</div>
                  ) : (
                    <div className="divide-y divide-[var(--card-border)]">
                      {codexServers.map((srv) => (
                        <div
                          key={`codex-${srv.id}`}
                          className="px-4 py-3 flex flex-col gap-1 hover:bg-[var(--sidebar)]/50 transition-colors duration-150"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={
                                  srv.enabled
                                    ? 'w-2 h-2 rounded-full bg-[var(--success)] shrink-0'
                                    : 'w-2 h-2 rounded-full bg-[var(--border)] shrink-0'
                                }
                                aria-hidden="true"
                              />
                              <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
                                {srv.name}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[var(--secondary)] font-mono text-[10px] uppercase text-[var(--muted-foreground)]">
                                {srv.transport}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-[var(--muted-foreground)] break-all">
                              {srv.sourcePath}
                            </span>
                          </div>
                          <div className="text-xs text-[var(--muted-foreground)]">
                            {srv.description}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--placeholder)] break-all">
                            {srv.endpoint}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {/* Collapsible Accordion 2: Antigravity MCP Connection List */}
            <div
              data-testid="antigravity-mcp-connection-list"
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={antigravityAccordionOpen}
                onClick={() => {
                  setAntigravityAccordionOpen((prev) => !prev);
                }}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--sidebar)] transition-colors duration-150 text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--foreground)] shrink-0">
                    <AntigravityBadgeIcon className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-semibold text-[var(--foreground)]">{t('admin.skills.antigravityMcpList')}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-xs text-[var(--muted-foreground)]">
                    {antigravityServers.length}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[var(--muted-foreground)] shrink-0">
                  <ChevronDownIcon
                    className={
                      antigravityAccordionOpen
                        ? 'w-4 h-4 transition-transform duration-150'
                        : 'w-4 h-4 -rotate-90 transition-transform duration-150'
                    }
                  />
                </div>
              </button>

              {antigravityAccordionOpen ? (
                <div className="border-t border-[var(--card-border)] bg-[var(--background)]">
                  <div className="px-4 py-2 bg-[var(--sidebar)] border-b border-[var(--card-border)] flex items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
                    <span>{t('admin.skills.sourcePath')}</span>
                    <span className="font-mono text-[var(--foreground)] break-all">
                      {mcpConnections?.antigravityConfigPath ??
                        '~/.gemini/antigravity/mcp_config.json'}
                    </span>
                  </div>

                  {antigravityServers.length === 0 ? (
                    <div className="p-5 text-center text-xs text-[var(--muted-foreground)]">{t('admin.skills.noAntigravityServers')}</div>
                  ) : (
                    <div className="divide-y divide-[var(--card-border)]">
                      {antigravityServers.map((srv) => (
                        <div
                          key={`agy-${srv.id}`}
                          className="px-4 py-3 flex flex-col gap-1 hover:bg-[var(--sidebar)]/50 transition-colors duration-150"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={
                                  srv.enabled
                                    ? 'w-2 h-2 rounded-full bg-[var(--success)] shrink-0'
                                    : 'w-2 h-2 rounded-full bg-[var(--border)] shrink-0'
                                }
                                aria-hidden="true"
                              />
                              <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
                                {srv.name}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[var(--secondary)] font-mono text-[10px] uppercase text-[var(--muted-foreground)]">
                                {srv.transport}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-[var(--muted-foreground)] break-all">
                              {srv.sourcePath}
                            </span>
                          </div>
                          <div className="text-xs text-[var(--muted-foreground)]">
                            {srv.description}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--placeholder)] break-all">
                            {srv.endpoint}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Skill packages */}
        {scopeFilter === 'packages' ? (
          <div className="space-y-3" data-testid="skill-packages-section">
            <div className="flex items-center gap-2">
              <PackageBoxIcon className="w-4 h-4 text-[var(--foreground)]" />
              <h3 className="text-xs font-semibold text-[var(--foreground)]">
                <Trans
                  i18nKey="admin.skills.packagesHeading"
                  values={{ name: CORE_SKILL_PACKAGE_NAME }}
                  components={{ code: <code className="font-mono" /> }}
                />
              </h3>
            </div>

            {effectivePackages.length === 0 ? (
              <div className="p-5 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] text-center space-y-2">
                <p className="text-xs text-[var(--muted-foreground)]">{t('admin.skills.noPackages')}</p>
                <button
                  type="button"
                  onClick={handleOpenNewPackageModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium"
                >
                  <PlusIcon className="w-3.5 h-3.5" />
                  <span>{t('admin.skills.createPackage')}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {effectivePackages.map((pkg) => {
                  const allActive =
                    pkg.skillIds.length > 0 &&
                    pkg.skillIds.every((sid) => equippedSkillIds.includes(sid));
                  return (
                    <div
                      key={pkg.packageId}
                      data-testid={`skill-package-${pkg.packageId}`}
                      className="p-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-mono text-xs font-semibold text-[var(--foreground)] px-2 py-0.5 rounded-lg bg-[var(--secondary)]">
                            ${pkg.packageId}
                          </span>
                          <span className="text-xs font-medium text-[var(--muted-foreground)]">{t('admin.skills.bundledCount', { n: pkg.skillIds.length })}</span>
                        </div>
                        <div className="text-xs font-semibold text-[var(--foreground)]">
                          {pkg.displayName}
                        </div>
                        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                          {pkg.description}
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {pkg.skillIds.map((sid) => (
                            <span
                              key={sid}
                              className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-[var(--sidebar)] border border-[var(--card-border)] font-mono text-[11px] text-[var(--foreground)]"
                            >
                              <span>${sid}</span>
                              {onUpsertSkillPackage !== undefined ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void handleRemoveSkillFromPackage(pkg, sid);
                                  }}
                                  title={t('admin.skills.removeSkillTitle', { pkg: pkg.packageId, skill: sid })}
                                  aria-label={t('admin.skills.removeSkillAria', { pkg: pkg.packageId, skill: sid })}
                                  className="p-0.5 rounded hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--error)] transition-colors duration-150"
                                >
                                  <CloseIcon className="w-2.5 h-2.5" />
                                </button>
                              ) : null}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            handleApplyPackage(pkg);
                          }}
                          className={
                            allActive
                              ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--success)] text-white text-xs font-medium transition-opacity duration-150'
                              : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 transition-opacity duration-150'
                          }
                        >
                          {allActive ? (
                            <>
                              <CheckIcon className="w-3.5 h-3.5" />
                              <span>{t('admin.skills.packageApplied', { pkg: pkg.packageId })}</span>
                            </>
                          ) : (
                            <>
                              <PlusIcon className="w-3.5 h-3.5" />
                              <span>{t('admin.skills.usePackage', { pkg: pkg.packageId })}</span>
                            </>
                          )}
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              handleOpenEditPackageModal(pkg);
                            }}
                            aria-label={t('admin.skills.editAria', { pkg: pkg.packageId })}
                            className="px-2.5 py-1 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] hover:bg-[var(--secondary)] text-xs text-[var(--foreground)] transition-colors duration-150"
                          >
                            {t('admin.skills.edit')}
                          </button>
                          {onDeleteSkillPackage !== undefined ? (
                            <button
                              type="button"
                              onClick={() => {
                                void onDeleteSkillPackage(pkg.packageId);
                              }}
                              aria-label={t('admin.skills.deleteAria', { pkg: pkg.packageId })}
                              className="px-2.5 py-1 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] hover:bg-[var(--error-soft)] text-xs text-[var(--muted-foreground)] hover:text-[var(--error)] transition-colors duration-150"
                            >
                              {t('admin.skills.delete')}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {truncated ? (
          <div className="px-3.5 py-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] text-xs text-[var(--muted-foreground)]">
            {t('admin.skills.truncated')}
          </div>
        ) : null}

        {errorMessage !== null ? (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            {errorMessage}
          </div>
        ) : null}

        {/* --- 3. CODEX SKILLS LIST & ANTIGRAVITY SKILLS LIST (Collapsible, Clean, No Red-Boxed Buttons) --- */}
        {scopeFilter === 'codex' || scopeFilter === 'antigravity' ? (
          <div className="space-y-3.5" data-testid="client-skills-accordions">
            {scopeFilter === 'codex' ? (
              <div
                data-testid="codex-skills-list"
                className="rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={codexSkillsOpen}
                  onClick={() => {
                    setCodexSkillsOpen((prev) => !prev);
                  }}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--sidebar)] transition-colors duration-150 text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--foreground)] shrink-0">
                      <CodexBadgeIcon className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-semibold text-[var(--foreground)]">{t('admin.skills.codexSkillsList')}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-xs text-[var(--muted-foreground)]">
                      {filteredCodexSkills.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[var(--muted-foreground)] shrink-0">
                    <ChevronDownIcon
                      className={
                        codexSkillsOpen
                          ? 'w-4 h-4 transition-transform duration-150'
                          : 'w-4 h-4 -rotate-90 transition-transform duration-150'
                      }
                    />
                  </div>
                </button>

                {codexSkillsOpen ? (
                  <div className="border-t border-[var(--card-border)] bg-[var(--background)]">

                    {filteredCodexSkills.length === 0 ? (
                      <div className="p-5 text-center text-xs text-[var(--muted-foreground)]">
                        {gatewayOnline ? t('admin.skills.noCodexMatches') : t('admin.skills.gatewayOffline', { url: gatewayUrl })}
                      </div>
                    ) : (
                      <div className="divide-y divide-[var(--card-border)]">
                        {filteredCodexSkills.map((skill) => (
                          <SkillDirectoryRow key={`codex-skill-${skill.id}`} id={skill.id} name={skill.name} description={skill.description} sourcePath={skill.sourcePath} />
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}

            {scopeFilter === 'antigravity' ? (
              <div
                data-testid="antigravity-skills-list"
                className="rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={antigravitySkillsOpen}
                  onClick={() => {
                    setAntigravitySkillsOpen((prev) => !prev);
                  }}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--sidebar)] transition-colors duration-150 text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--foreground)] shrink-0">
                      <AntigravityBadgeIcon className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-semibold text-[var(--foreground)]">{t('admin.skills.antigravitySkillsList')}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-xs text-[var(--muted-foreground)]">
                      {filteredAntigravitySkills.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[var(--muted-foreground)] shrink-0">
                    <ChevronDownIcon
                      className={
                        antigravitySkillsOpen
                          ? 'w-4 h-4 transition-transform duration-150'
                          : 'w-4 h-4 -rotate-90 transition-transform duration-150'
                      }
                    />
                  </div>
                </button>

                {antigravitySkillsOpen ? (
                  <div className="border-t border-[var(--card-border)] bg-[var(--background)]">

                    {filteredAntigravitySkills.length === 0 ? (
                      <div className="p-5 text-center text-xs text-[var(--muted-foreground)]">
                        {gatewayOnline ? t('admin.skills.noAntigravityMatches') : t('admin.skills.gatewayOffline', { url: gatewayUrl })}
                      </div>
                    ) : (
                      <div className="divide-y divide-[var(--card-border)]">
                        {filteredAntigravitySkills.map((skill) => (
                          <SkillDirectoryRow key={`agy-skill-${skill.id}`} id={skill.id} name={skill.name} description={skill.description} sourcePath={skill.sourcePath} />
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Create or edit a skill package */}
      {createPackageOpen ? (
        <div
          className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && !isSavingPackage) {
              setCreatePackageOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-skill-package-title"
            className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3
                id="create-skill-package-title"
                className="text-sm font-semibold text-[var(--foreground)]"
              >
                {editingPackageMode
                  ? t('admin.skills.editPackageTitle', { pkg: pkgIdInput })
                  : t('admin.skills.createPackageTitle')}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setCreatePackageOpen(false);
                }}
                aria-label={t('admin.skills.closePackageModal')}
                className="p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)]"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(event) => void handleCreatePackageSubmit(event)} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--foreground)]">{t('admin.skills.commandLabel')}</label>
                <input
                  type="text"
                  value={pkgIdInput}
                  onChange={(event) => {
                    setPkgIdInput(event.target.value);
                  }}
                  placeholder="code_core_skills"
                  aria-label={t('admin.skills.commandAria')}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono text-xs text-[var(--foreground)]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--foreground)]">{t('admin.skills.packageTitle')}</label>
                <input
                  type="text"
                  value={pkgNameInput}
                  onChange={(event) => {
                    setPkgNameInput(event.target.value);
                  }}
                  placeholder="Core Code & Architecture Pack"
                  aria-label={t('admin.skills.packageTitle')}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--foreground)]">{t('admin.skills.description')}</label>
                <input
                  type="text"
                  value={pkgDescInput}
                  onChange={(event) => {
                    setPkgDescInput(event.target.value);
                  }}
                  placeholder={t('admin.skills.descriptionPlaceholder')}
                  aria-label={t('admin.skills.descriptionAria')}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[var(--foreground)]">{t('admin.skills.chooseSkills', { n: pkgSelectedSkills.length })}</div>
                <div className="max-h-44 overflow-y-auto codex-scroll p-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] flex flex-wrap gap-1.5">
                  {allSelectableSkills.map((sk) => {
                    const selected = pkgSelectedSkills.includes(sk.id);
                    return (
                      <button
                        key={sk.id}
                        type="button"
                        onClick={() => {
                          setPkgSelectedSkills((prev) =>
                            prev.includes(sk.id)
                              ? prev.filter((id) => id !== sk.id)
                              : [...prev, sk.id],
                          );
                        }}
                        className={
                          selected
                            ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--foreground)] text-[var(--background)] font-mono text-xs'
                            : 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--card-border)] font-mono text-xs text-[var(--foreground)]'
                        }
                      >
                        <span>${sk.id}</span>
                        <span className="text-[10px] opacity-75">[{sk.clientBadge}]</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreatePackageOpen(false);
                  }}
                  className="px-3.5 py-1.5 rounded-full text-xs text-[var(--muted-foreground)] hover:bg-[var(--secondary)]"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={
                    isSavingPackage ||
                    pkgIdInput.trim().length === 0 ||
                    pkgSelectedSkills.length === 0
                  }
                  className="px-4 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-45"
                >
                  {isSavingPackage ? t('admin.skills.saving') : t('admin.skills.savePackage')}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* --- ADD CUSTOM MCP SERVER MODAL (Refined per User Feedback) --- */}
      {customMcpModalOpen ? (
        <div
          className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && !isSavingMcp) {
              setCustomMcpModalOpen(false);
              setMcpAuthMenuOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="custom-mcp-modal-title"
            className="w-full max-w-lg rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto codex-scroll"
          >
            <div className="flex items-center justify-between">
              <h3 id="custom-mcp-modal-title" className="text-base font-semibold text-[var(--foreground)]">
                {t('admin.skills.addMcpTitle')}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setCustomMcpModalOpen(false);
                  setMcpAuthMenuOpen(false);
                }}
                aria-label={t('admin.skills.closeMcpModal')}
                className="p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)]"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span className="px-3 py-1 rounded-full bg-[var(--secondary)] font-medium text-[var(--foreground)]">{t('admin.skills.chooseIcon')}</span>
              <span className="text-[var(--muted-foreground)]">{t('admin.skills.iconHint')}</span>
            </div>

            <form onSubmit={(event) => void handleCustomMcpSubmit(event)} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--foreground)]">{t('admin.skills.name')}</label>
                <input
                  type="text"
                  value={mcpName}
                  onChange={(event) => {
                    setMcpName(event.target.value);
                  }}
                  placeholder={t('admin.skills.namePlaceholder')}
                  aria-label={t('admin.skills.nameAria')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none focus:border-[var(--foreground)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--foreground)]">{t('admin.skills.descriptionOptional')}</label>
                <input
                  type="text"
                  value={mcpDescription}
                  onChange={(event) => {
                    setMcpDescription(event.target.value);
                  }}
                  placeholder={t('admin.skills.mcpDescriptionPlaceholder')}
                  aria-label={t('admin.skills.mcpDescriptionAria')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none focus:border-[var(--foreground)]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[var(--foreground)]">{t('admin.skills.connection')}</div>
                <div className="flex items-center gap-4 text-xs pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMcpTransport('url');
                    }}
                    className={
                      mcpTransport === 'url'
                        ? 'font-semibold text-[var(--foreground)] border-b-2 border-[var(--foreground)] pb-0.5'
                        : 'text-[var(--muted-foreground)] pb-0.5'
                    }
                  >
                    {t('admin.skills.serverUrl')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMcpTransport('stdio');
                    }}
                    className={
                      mcpTransport === 'stdio'
                        ? 'font-semibold text-[var(--foreground)] border-b-2 border-[var(--foreground)] pb-0.5'
                        : 'text-[var(--muted-foreground)] pb-0.5'
                    }
                  >
                    {t('admin.skills.stdioCommand')}
                  </button>
                </div>
                <input
                  type="text"
                  value={mcpEndpoint}
                  onChange={(event) => {
                    setMcpEndpoint(event.target.value);
                  }}
                  placeholder={
                    mcpTransport === 'stdio'
                      ? 'npx -y @modelcontextprotocol/server'
                      : 'https://example.com/mcp'
                  }
                  aria-label={t('admin.skills.endpointAria')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none focus:border-[var(--foreground)]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[var(--foreground)]">{t('admin.skills.target')}</div>
                <div className="grid grid-cols-3 gap-2">
                  {MCP_TARGETS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setMcpTarget(opt.id);
                      }}
                      className={
                        mcpTarget === opt.id
                          ? 'px-2.5 py-2 rounded-xl border-2 border-[var(--foreground)] bg-[var(--secondary)] text-xs font-semibold text-[var(--foreground)]'
                          : 'px-2.5 py-2 rounded-xl border border-[var(--card-border)] bg-[var(--background)] text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                      }
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 relative">
                <div className="text-xs font-semibold text-[var(--foreground)]">{t('admin.skills.auth')}</div>
                <button
                  type="button"
                  aria-label={t('admin.skills.authAria')}
                  aria-expanded={mcpAuthMenuOpen}
                  onClick={() => {
                    setMcpAuthMenuOpen((prev) => !prev);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:border-[var(--foreground)] flex items-center justify-between text-xs text-[var(--foreground)] transition-colors duration-150"
                >
                  <span>{t(selectedAuthOption.labelKey)}</span>
                  <ChevronDownIcon
                    className={
                      mcpAuthMenuOpen
                        ? 'w-3.5 h-3.5 text-[var(--muted-foreground)] rotate-180 transition-transform duration-150'
                        : 'w-3.5 h-3.5 text-[var(--muted-foreground)] transition-transform duration-150'
                    }
                  />
                </button>

                {mcpAuthMenuOpen ? (
                  <div
                    role="listbox"
                    aria-label={t('admin.skills.authListAria')}
                    className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-[var(--shadow-floating)] space-y-0.5"
                  >
                    {AUTH_OPTIONS.map((opt) => {
                      const active = mcpAuthKind === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setMcpAuthKind(opt.value);
                            setMcpAuthMenuOpen(false);
                          }}
                          className={
                            active
                              ? 'w-full px-3 py-2 rounded-xl bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] flex items-center justify-between'
                              : 'w-full px-3 py-2 rounded-xl hover:bg-[var(--secondary)] text-xs text-[var(--foreground)] flex items-center justify-between'
                          }
                        >
                          <span>{t(opt.labelKey)}</span>
                          {active ? <CheckIcon className="w-3.5 h-3.5 text-[var(--foreground)]" /> : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => {
                  setMcpOauthAdvancedOpen((prev) => !prev);
                }}
                className="w-full text-left p-3.5 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] flex items-center justify-between gap-3"
              >
                <div className="space-y-0.5 text-xs">
                  <div className="font-medium text-[var(--muted-foreground)]">{t('admin.skills.oauthAdvanced')}</div>
                  <div className="text-[11px] text-[var(--placeholder)] leading-relaxed">{t('admin.skills.oauthAdvancedHint')}</div>
                </div>
                <ChevronRightIcon className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" />
              </button>

              {mcpOauthAdvancedOpen ? (
                <div className="p-3 rounded-xl border border-[var(--card-border)] bg-[var(--background)] text-xs text-[var(--muted-foreground)]">
                  <Trans
                    i18nKey="admin.skills.oauthDiscovery"
                    values={{ path: OAUTH_AUTHORIZATION_SERVER_PATH }}
                    components={{ code: <code className="font-mono" /> }}
                  />
                </div>
              ) : null}

              <div className="px-3.5 py-2.5 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning-soft)] flex items-center gap-2 text-xs text-[var(--warning)]">
                <AlertIcon className="w-4 h-4 shrink-0" />
                <span>{t('admin.skills.riskWarning')}</span>
              </div>

              <label className="p-3.5 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mcpRiskAccepted}
                  onChange={(event) => {
                    setMcpRiskAccepted(event.target.checked);
                  }}
                  className="mt-1 accent-[var(--foreground)]"
                />
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-[var(--foreground)]">{t('admin.skills.riskAccept')}</div>
                  <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t('admin.skills.riskHint')}</p>
                </div>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCustomMcpModalOpen(false);
                    setMcpAuthMenuOpen(false);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-[var(--muted-foreground)] hover:bg-[var(--secondary)]"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={
                    isSavingMcp ||
                    !mcpRiskAccepted ||
                    mcpName.trim().length === 0 ||
                    mcpEndpoint.trim().length === 0
                  }
                  className="px-4 py-2 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-semibold disabled:opacity-40"
                >
                  {isSavingMcp ? t('admin.skills.creating') : t('admin.skills.createPlugin')}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
