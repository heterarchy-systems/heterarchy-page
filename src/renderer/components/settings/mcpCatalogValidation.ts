import type { TFunction } from 'i18next';
import {
  FORBIDDEN_MCP_ENV_KEYS,
  MCP_ENV_KEY_RE,
  MCP_SERVER_ID_RE,
} from '../../api/wave2ConsoleDecoders';
import { parseWorkspaceId } from '../../../shared/ids';
import type {
  ConsoleMcpServerItem,
  DiscoveredMcpCandidateItem,
  McpAccessClass,
  McpPinnedTool,
  McpRegistryTransport,
  McpRoleScopeTarget,
  McpScope,
  UpsertMcpRegistryServerRequest,
} from '../../api/types';
import {
  mergeUniqueWorkspaceIds,
  type McpCatalogScopeMode,
} from './mcpCatalogDataOps';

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
  readonly pinnedTools: readonly McpPinnedTool[];
  readonly pinnedToolsTouched: boolean;
  readonly reviewedPinsForTarget: boolean;
  readonly pendingUnbind: boolean;
}

const EMPTY_MCP_FORM: McpCatalogFormState = {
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
  pinnedTools: [],
  pinnedToolsTouched: false,
  reviewedPinsForTarget: false,
  pendingUnbind: false,
};

function createEmptyMcpForm(
  scope: McpScope = 'global',
  workspaceIds: readonly string[] = [],
): McpCatalogFormState {
  return {
    ...EMPTY_MCP_FORM,
    scope,
    workspaceIds: scope === 'workspace' ? [...workspaceIds] : [],
  };
}

export function buildModeDefaultMcpForm(
  scopeMode: McpCatalogScopeMode,
  activeWorkspaceId: string | null | undefined,
): McpCatalogFormState {
  if (scopeMode === 'project') {
    const trimmed = activeWorkspaceId?.trim() ?? '';
    return createEmptyMcpForm('workspace', trimmed.length > 0 ? [trimmed] : []);
  }
  return createEmptyMcpForm('global', []);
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
    pinnedTools: server.pinnedTools.map((pin) => ({ ...pin })),
    pinnedToolsTouched: false,
    reviewedPinsForTarget: false,
    pendingUnbind: false,
  };
}

export function enforceModeOnFormDraft(
  form: McpCatalogFormState,
  scopeMode: McpCatalogScopeMode,
  activeWorkspaceId: string | null | undefined,
): McpCatalogFormState {
  if (scopeMode === 'global') {
    return { ...form, scope: 'global', workspaceIds: [] };
  }
  return {
    ...form,
    scope: 'workspace',
    workspaceIds: mergeUniqueWorkspaceIds(form.workspaceIds, activeWorkspaceId),
  };
}

export function resolveCandidateFormTarget(
  candidate: DiscoveredMcpCandidateItem,
  registered: ConsoleMcpServerItem | undefined,
  scopeMode: McpCatalogScopeMode,
  activeWorkspaceId: string | null | undefined,
): { readonly editingId: string | null; readonly form: McpCatalogFormState } {
  const baseForm: McpCatalogFormState =
    registered !== undefined
      ? serverToMcpForm(registered)
      : {
          serverId: candidate.serverId,
          displayName: candidate.displayName,
          transport: candidate.transport,
          command: candidate.command ?? '',
          argsText: candidate.args.join(', '),
          url: candidate.url ?? '',
          envKeysText: candidate.envKeys.join(', '),
          accessClass: candidate.suggestedAccessClass,
          scope: scopeMode === 'global' ? 'global' : 'workspace',
          workspaceIds: [],
          enabled: true,
          description: candidate.description,
          pinnedTools: [],
          pinnedToolsTouched: false,
          reviewedPinsForTarget: false,
          pendingUnbind: false,
        };
  return {
    editingId: registered !== undefined ? registered.serverId : null,
    form: enforceModeOnFormDraft(baseForm, scopeMode, activeWorkspaceId),
  };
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
const MAX_WORKSPACE_IDS = 32;

function isValidMcpHttpUrl(rawUrl: string): boolean {
  const url = rawUrl.trim();
  if (!(url.startsWith('http://') || url.startsWith('https://'))) return false;
  if (/\s/.test(url) || url.includes('"') || url.includes("'")) return false;
  try {
    const parsed = new URL(url);
    if (!parsed.host || parsed.username || parsed.password || parsed.host.includes('@')) return false;
    if (parsed.protocol === 'http:' && !LOOPBACK_HOSTS.has(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

function splitDelimitedArgs(rawText: string): readonly string[] {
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

function parseEnvKeysList(rawText: string): readonly string[] {
  return rawText
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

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

function validateMcpPinnedTools(
  form: McpCatalogFormState,
  url: string,
  t: TFunction,
):
  | { readonly ok: true; readonly pinnedTools: readonly McpPinnedTool[] }
  | { readonly ok: false; readonly error: string } {
  const pinnedTools: McpPinnedTool[] = [];
  for (const pin of form.pinnedTools) {
    const toolName = pin.toolName.trim();
    if (toolName.length === 0) return { ok: false, error: t('mcpCatalog.validationPinnedToolName') };
    if (!/^[0-9a-f]{64}$/.test(pin.inputSchemaHash)) {
      return { ok: false, error: t('mcpCatalog.validationPinnedToolHash', { name: toolName }) };
    }
    if (pin.access === 'WRITE' && form.accessClass === 'read_only') {
      return {
        ok: false,
        error: t('mcpCatalog.validationPinnedToolWriteReadOnly', { name: toolName }),
      };
    }
    pinnedTools.push({ toolName, inputSchemaHash: pin.inputSchemaHash, access: pin.access });
  }
  if (
    pinnedTools.length > 0 &&
    form.transport === 'streamable_http' &&
    url.toLowerCase().startsWith('https://')
  ) {
    return { ok: false, error: t('mcpCatalog.validationPinnedToolsHttps') };
  }
  return { ok: true, pinnedTools };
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
    if (key.includes('=')) return { ok: false, error: t('mcpCatalog.validationEnvEquals') };
    if (!MCP_ENV_KEY_RE.test(key)) return { ok: false, error: t('mcpCatalog.validationEnvKey') };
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
  if (!scopeCheck.ok) return scopeCheck;

  const pinCheck = validateMcpPinnedTools(form, url, t);
  if (!pinCheck.ok) return pinCheck;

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
      ...(form.pinnedToolsTouched || form.reviewedPinsForTarget
        ? { pinnedTools: pinCheck.pinnedTools }
        : {}),
      description: form.description.trim(),
    },
  };
  }
