import type { TFunction } from 'i18next';
import {
  FORBIDDEN_MCP_ENV_KEYS,
  MCP_ENV_KEY_RE,
  MCP_SERVER_ID_RE,
} from '../../api/wave2ConsoleDecoders';
import type {
  McpAccessClass,
  McpRegistryTransport,
  McpRoleScopeTarget,
  UpsertMcpRegistryServerRequest,
} from '../../api/types';

export interface McpCatalogFormState {
  readonly serverId: string;
  readonly displayName: string;
  readonly transport: McpRegistryTransport;
  readonly command: string;
  readonly argsText: string;
  readonly url: string;
  readonly envKeysText: string;
  readonly accessClass: McpAccessClass;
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
  enabled: true,
  description: '',
};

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
      enabled: form.enabled,
      description: form.description.trim(),
    },
  };
}
