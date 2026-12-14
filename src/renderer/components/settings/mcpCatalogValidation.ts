import type { TFunction } from 'i18next';
import {
  FORBIDDEN_MCP_ENV_KEYS,
  MCP_ENV_KEY_RE,
  MCP_SERVER_ID_RE,
} from '../../api/wave2ConsoleDecoders';
import { parseWorkspaceId } from '../../../shared/ids';
import type {
  ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  ConsoleProjectItem,
  DiscoveredMcpCandidateItem,
  McpAccessClass,
  McpRegistryTransport,
  McpRoleScopeTarget,
  McpScope,
  UpsertMcpRegistryServerRequest,
} from '../../api/types';
import type { GatewayClient } from '../../api/gatewayClient';

export type McpCatalogClient = Partial<
  Pick<
    GatewayClient,
    | 'listMcpRegistry'
    | 'discoverMcpCandidates'
    | 'upsertMcpRegistryServer'
    | 'deleteMcpRegistryServer'
    | 'resolveMcpRoleMount'
  >
>;

export type McpCatalogDefaultScopeFilter = 'all' | 'global' | 'active_workspace';
export type McpCatalogScopeFilter = McpCatalogDefaultScopeFilter | 'workspace_only';

export interface McpCatalogFormState {
  readonly serverId: string;
  readonly displayName: string;
  readonly transport: McpRegistryTransport;
  readonly command: string;
  readonly argsText: string;
  readonly url: string;
  readonly envKeysText: string;
  readonly accessClass: McpAccessClass;
  readonly scope: McpScope;
  readonly workspaceIds: readonly string[];
  readonly enabled: boolean;
  readonly description: string;
}

export const EMPTY_MCP_FORM: McpCatalogFormState = {
  serverId: '',
  displayName: '',
  transport: 'stdio',
  command: '',
  argsText: '',
  url: '',
  envKeysText: '',
  accessClass: 'read_only',
  scope: 'global',
  workspaceIds: [],
  enabled: true,
  description: '',
};

export function createEmptyMcpForm(
  scope: McpScope = 'global',
  workspaceIds: readonly string[] = [],
): McpCatalogFormState {
  return {
    ...EMPTY_MCP_FORM,
    scope,
    workspaceIds: scope === 'workspace' ? [...workspaceIds] : [],
  };
}

export function serverToMcpForm(server: ConsoleMcpServerItem): McpCatalogFormState {
  return {
    serverId: server.serverId,
    displayName: server.displayName,
    transport: server.transport,
    command: server.command ?? '',
    argsText: server.args.join(', '),
    url: server.url ?? '',
    envKeysText: server.envKeys.join(', '),
    accessClass: server.accessClass,
    scope: server.scope,
    workspaceIds: [...server.workspaceIds],
    enabled: server.enabled,
    description: server.description,
  };
}

export function candidateToMcpForm(candidate: DiscoveredMcpCandidateItem): McpCatalogFormState {
  return {
    serverId: candidate.serverId,
    displayName: candidate.displayName,
    transport: candidate.transport,
    command: candidate.command ?? '',
    argsText: candidate.args.join(', '),
    url: candidate.url ?? '',
    envKeysText: candidate.envKeys.join(', '),
    accessClass: candidate.suggestedAccessClass,
    scope: candidate.suggestedScope,
    workspaceIds: [...candidate.suggestedWorkspaceIds],
    enabled: true,
    description: candidate.description,
  };
}

export function buildCandidateImportRequest(
  candidate: DiscoveredMcpCandidateItem,
  accessClass: McpAccessClass,
  scope: McpScope,
  workspaceIds: readonly string[],
): UpsertMcpRegistryServerRequest {
  return {
    serverId: candidate.serverId,
    displayName: candidate.displayName,
    transport: candidate.transport,
    command: candidate.transport === 'stdio' ? candidate.command : null,
    args: candidate.transport === 'stdio' ? [...candidate.args] : [],
    url: candidate.transport === 'streamable_http' ? candidate.url : null,
    envKeys: [...candidate.envKeys],
    accessClass,
    scope,
    workspaceIds: scope === 'workspace' ? [...workspaceIds] : [],
    enabled: true,
    description: candidate.description,
  };
}

export interface WorkspaceOptionItem {
  readonly workspaceId: string;
  readonly displayName: string;
  readonly hostPath: string;
}

export function buildWorkspaceOptions(
  projects: readonly ConsoleProjectItem[],
  activeWorkspaceId?: string | null,
  activeProjectName?: string | null,
): readonly WorkspaceOptionItem[] {
  const seen = new Set<string>();
  const options: WorkspaceOptionItem[] = [];
  for (const project of projects) {
    const key = project.workspaceId.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      options.push({
        workspaceId: project.workspaceId,
        displayName: project.displayName,
        hostPath: project.hostPath,
      });
    }
  }
  const activeTrimmed = activeWorkspaceId?.trim();
  if (
    activeTrimmed !== undefined &&
    activeTrimmed.length > 0 &&
    !seen.has(activeTrimmed.toLowerCase())
  ) {
    options.push({
      workspaceId: activeTrimmed,
      displayName: activeProjectName?.trim() || activeTrimmed.slice(0, 8),
      hostPath: '',
    });
  }
  return options;
}

export function resolveWorkspaceNames(
  workspaceIds: readonly string[],
  projects: readonly ConsoleProjectItem[],
  activeWorkspaceId?: string | null,
  activeProjectName?: string | null,
): string {
  const byId = new Map<string, string>();
  for (const project of projects) {
    byId.set(project.workspaceId.toLowerCase(), project.displayName);
  }
  const activeTrimmed = activeWorkspaceId?.trim();
  if (activeTrimmed !== undefined && activeTrimmed.length > 0 && activeProjectName) {
    const key = activeTrimmed.toLowerCase();
    if (!byId.has(key)) {
      byId.set(key, activeProjectName);
    }
  }
  return workspaceIds
    .map((id) => byId.get(id.toLowerCase()) ?? id.slice(0, 8))
    .join(', ');
}

export function buildDefaultMcpForm(
  defaultScopeFilter: McpCatalogDefaultScopeFilter | undefined,
  activeWorkspaceId: string | null | undefined,
): McpCatalogFormState {
  const trimmed = activeWorkspaceId?.trim();
  if (defaultScopeFilter === 'active_workspace' && trimmed !== undefined && trimmed.length > 0) {
    return createEmptyMcpForm('workspace', [trimmed]);
  }
  return createEmptyMcpForm('global', []);
}

export function resolveInitialMcpFilter(
  defaultScopeFilter: McpCatalogDefaultScopeFilter | undefined,
  activeWorkspaceId: string | null | undefined,
): McpCatalogScopeFilter {
  if (defaultScopeFilter === 'active_workspace' && (activeWorkspaceId?.trim().length ?? 0) > 0) {
    return 'active_workspace';
  }
  return defaultScopeFilter ?? 'all';
}

export function filterMcpServersByScope(
  servers: readonly ConsoleMcpServerItem[],
  filter: McpCatalogScopeFilter,
  activeWorkspaceId: string | null | undefined,
): readonly ConsoleMcpServerItem[] {
  if (filter === 'all') return servers;
  return servers.filter((server) =>
    mcpFilterMatchesServer(filter, server.scope, server.workspaceIds, activeWorkspaceId),
  );
}

export function mcpFilterMatchesServer(
  filter: McpCatalogScopeFilter,
  scope: McpScope,
  workspaceIds: readonly string[],
  activeWorkspaceId: string | null | undefined,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'global') return scope === 'global';
  if (filter === 'workspace_only') return scope === 'workspace';
  const activeKey = activeWorkspaceId?.trim().toLowerCase() ?? '';
  return (
    scope === 'workspace' &&
    activeKey.length > 0 &&
    workspaceIds.some((id) => id.toLowerCase() === activeKey)
  );
}

export function resolveActiveScopeLabel(
  projects: readonly ConsoleProjectItem[],
  activeWorkspaceId: string | null | undefined,
  activeProjectName: string | null | undefined,
  fallbackLabel: string,
): string {
  const trimmedName = activeProjectName?.trim();
  if (trimmedName !== undefined && trimmedName.length > 0) {
    return trimmedName;
  }
  const trimmedId = activeWorkspaceId?.trim();
  if (trimmedId !== undefined && trimmedId.length > 0) {
    const matched = projects.find(
      (project) => project.workspaceId.toLowerCase() === trimmedId.toLowerCase(),
    );
    return matched?.displayName ?? trimmedId.slice(0, 8);
  }
  return fallbackLabel;
}

export interface McpCatalogLoadBundle {
  readonly registry: ConsoleMcpRegistryResponse | null;
  readonly registryError: string | null;
  readonly candidates: readonly DiscoveredMcpCandidateItem[] | null;
  readonly discoveryError: string | null;
}

function formatCatalogLoadError(reason: unknown, fallbackMessage: string): string {
  return reason instanceof Error ? reason.message : fallbackMessage;
}

export async function fetchMcpCatalogBundle(params: {
  readonly client: McpCatalogClient | undefined;
  readonly activeWorkspaceId: string | null | undefined;
  readonly fallbackError: string;
  readonly signal?: AbortSignal | undefined;
}): Promise<McpCatalogLoadBundle> {
  const fetchList = params.client?.listMcpRegistry;
  const fetchDiscover = params.client?.discoverMcpCandidates;
  const listPromise =
    fetchList !== undefined ? fetchList.call(params.client, params.signal) : null;
  const discoverPromise =
    fetchDiscover !== undefined
      ? fetchDiscover.call(params.client, params.activeWorkspaceId, params.signal)
      : null;
  const [listOutcome, discoverOutcome] = await Promise.allSettled([listPromise, discoverPromise]);

  const registry =
    listOutcome.status === 'fulfilled' ? listOutcome.value : null;
  const registryError =
    listOutcome.status === 'rejected'
      ? formatCatalogLoadError(listOutcome.reason, params.fallbackError)
      : null;

  let candidates: readonly DiscoveredMcpCandidateItem[] | null = null;
  let discoveryError: string | null = null;
  if (discoverPromise !== null) {
    if (discoverOutcome.status === 'fulfilled' && discoverOutcome.value !== null) {
      candidates = discoverOutcome.value.candidates;
    } else if (discoverOutcome.status === 'rejected') {
      discoveryError = formatCatalogLoadError(discoverOutcome.reason, params.fallbackError);
    }
  } else if (registry?.discoveredCandidates !== undefined) {
    candidates = registry.discoveredCandidates;
  }

  return { registry, registryError, candidates, discoveryError };
}

export function resolveCandidateFormTarget(
  candidate: DiscoveredMcpCandidateItem,
  registered: ConsoleMcpServerItem | undefined,
): { readonly editingId: string; readonly form: McpCatalogFormState } {
  if (registered !== undefined) {
    return { editingId: registered.serverId, form: serverToMcpForm(registered) };
  }
  return { editingId: candidate.serverId, form: candidateToMcpForm(candidate) };
}

export function buildToggleEnabledRequest(
  server: ConsoleMcpServerItem,
): UpsertMcpRegistryServerRequest {
  return {
    serverId: server.serverId,
    displayName: server.displayName,
    transport: server.transport,
    command: server.command,
    args: server.args,
    url: server.url,
    envKeys: server.envKeys,
    accessClass: server.accessClass,
    scope: server.scope,
    workspaceIds: server.workspaceIds,
    enabled: !server.enabled,
    description: server.description,
  };
}

export async function fetchDiscoveryCandidatesSafely(
  client: McpCatalogClient | undefined,
  activeWorkspaceId: string | null | undefined,
): Promise<readonly DiscoveredMcpCandidateItem[] | null> {
  const fetchDiscover = client?.discoverMcpCandidates;
  if (fetchDiscover === undefined) return null;
  try {
    return (await fetchDiscover.call(client, activeWorkspaceId)).candidates;
  } catch {
    return null;
  }
}

export const MCP_ROLE_SCOPE_OPTIONS: readonly McpRoleScopeTarget[] = [
  'RESEARCHER',
  'REVIEWER',
  'VERIFIER',
  'COORDINATOR',
  'SYNTHESIZER',
  'WORKER',
  'HELPER',
  'chat',
];

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', '[::1]', 'localhost']);

function isValidMcpHttpUrl(rawUrl: string): boolean {
  const url = rawUrl.trim();
  if (!(url.startsWith('http://') || url.startsWith('https://'))) {
    return false;
  }
  if (/\s/.test(url) || url.includes('"') || url.includes("'")) {
    return false;
  }
  try {
    const parsed = new URL(url);
    if (!parsed.host || parsed.username || parsed.password || parsed.host.includes('@')) {
      return false;
    }
    if (parsed.protocol === 'http:' && !LOOPBACK_HOSTS.has(parsed.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function splitDelimitedArgs(rawText: string): readonly string[] {
  const trimmed = rawText.trim();
  if (trimmed.length === 0) return [];
  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return trimmed.split(/\s+/).filter((item) => item.length > 0);
}

export function parseEnvKeysList(rawText: string): readonly string[] {
  return rawText
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

const MAX_WORKSPACE_IDS = 32;

function validateScopedWorkspaces(
  form: McpCatalogFormState,
  t: TFunction,
):
  | { readonly ok: true; readonly scope: McpScope; readonly workspaceIds: readonly string[] }
  | { readonly ok: false; readonly error: string } {
  if (form.scope === 'global') {
    return { ok: true, scope: 'global', workspaceIds: [] };
  }
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const rawId of form.workspaceIds) {
    const trimmed = rawId.trim();
    if (trimmed.length === 0) continue;
    try {
      const canonical = parseWorkspaceId(trimmed, 'workspaceId');
      if (!seen.has(canonical)) {
        seen.add(canonical);
        normalized.push(canonical);
      }
    } catch {
      return { ok: false, error: t('mcpCatalog.validationWorkspaceUuid', { id: trimmed }) };
    }
  }
  if (normalized.length === 0) {
    return { ok: false, error: t('mcpCatalog.validationWorkspaceRequired') };
  }
  if (normalized.length > MAX_WORKSPACE_IDS) {
    return { ok: false, error: t('mcpCatalog.validationWorkspaceMax', { max: MAX_WORKSPACE_IDS }) };
  }
  return { ok: true, scope: 'workspace', workspaceIds: normalized };
}

export function validateMcpFormDraft(
  form: McpCatalogFormState,
  t: TFunction,
):
  | { readonly ok: true; readonly request: UpsertMcpRegistryServerRequest }
  | { readonly ok: false; readonly error: string } {
  const serverId = form.serverId.trim();
  if (!MCP_SERVER_ID_RE.test(serverId)) {
    return { ok: false, error: t('mcpCatalog.validationServerId') };
  }

  const envKeys = parseEnvKeysList(form.envKeysText);
  for (const key of envKeys) {
    if (key.includes('=')) {
      return { ok: false, error: t('mcpCatalog.validationEnvEquals') };
    }
    if (!MCP_ENV_KEY_RE.test(key)) {
      return { ok: false, error: t('mcpCatalog.validationEnvKey') };
    }
    if (FORBIDDEN_MCP_ENV_KEYS.includes(key)) {
      return { ok: false, error: t('mcpCatalog.validationEnvForbidden', { key }) };
    }
  }

  const command = form.command.trim();
  const url = form.url.trim();
  if (form.transport === 'stdio' && command.length === 0) {
    return { ok: false, error: t('mcpCatalog.validationCommand') };
  }
  if (form.transport === 'streamable_http' && !isValidMcpHttpUrl(url)) {
    return { ok: false, error: t('mcpCatalog.validationUrl') };
  }

  const scopeCheck = validateScopedWorkspaces(form, t);
  if (!scopeCheck.ok) {
    return scopeCheck;
  }

  return {
    ok: true,
    request: {
      serverId,
      displayName: form.displayName.trim() || null,
      transport: form.transport,
      command: form.transport === 'stdio' ? command : null,
      args: form.transport === 'stdio' ? splitDelimitedArgs(form.argsText) : [],
      url: form.transport === 'streamable_http' ? url : null,
      envKeys,
      accessClass: form.accessClass,
      scope: scopeCheck.scope,
      workspaceIds: scopeCheck.workspaceIds,
      enabled: form.enabled,
      description: form.description.trim(),
    },
  };
}
