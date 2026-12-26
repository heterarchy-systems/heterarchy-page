import {
  FORBIDDEN_MCP_ENV_KEYS,
  MCP_ENV_KEY_RE,
  MCP_SERVER_ID_RE,
} from '../../api/wave2ConsoleDecoders';
import type { McpRegistryTransport } from '../../api/types';

export interface ParsedQuickMcpDraft {
  readonly serverId: string;
  readonly displayName: string;
  readonly transport: McpRegistryTransport;
  readonly command: string | null;
  readonly args: readonly string[];
  readonly url: string | null;
  readonly envKeys: readonly string[];
  readonly description: string;
}

export type QuickMcpParseErrorKey =
  | 'mcpCatalog.quickPasteErrorEmpty'
  | 'mcpCatalog.quickPasteErrorInvalidJson'
  | 'mcpCatalog.quickPasteErrorNoServers'
  | 'mcpCatalog.quickPasteErrorUnsupportedFormat'
  | 'mcpCatalog.quickPasteErrorInvalidTarget'
  | 'mcpCatalog.quickPasteErrorInvalidUrl'
  | 'mcpCatalog.quickPasteErrorInvalidCommand';

export type QuickMcpParseResult =
  | { readonly ok: true; readonly drafts: readonly ParsedQuickMcpDraft[]; readonly redactedEnvNotice: boolean }
  | { readonly ok: false; readonly errorKey: QuickMcpParseErrorKey };

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', '[::1]', 'localhost']);
const KNOWN_STDIO_RUNNERS = new Set([
  'npx', 'uvx', 'uv', 'node', 'python', 'python3', 'bun', 'bunx',
  'deno', 'docker', 'pnpm', 'pnpx', 'yarn', 'cargo', 'go', 'java', 'ruby',
]);
const ENV_ASSIGNMENT_RE = /^([A-Z_][A-Z0-9_]{0,127})=(.*)$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAllowedEnvKey(key: string): boolean {
  return (
    MCP_ENV_KEY_RE.test(key) &&
    !FORBIDDEN_MCP_ENV_KEYS.includes(key) &&
    !key.startsWith('LD_') &&
    !key.startsWith('DYLD_')
  );
}

function isValidHttpUrl(rawUrl: string): boolean {
  const url = rawUrl.trim();
  if (!(url.startsWith('http://') || url.startsWith('https://'))) return false;
  if (/\s/.test(url) || url.includes('"') || url.includes("'")) return false;
  try {
    const parsed = new URL(url);
    if (!parsed.host || parsed.username || parsed.password || parsed.host.includes('@')) return false;
    return parsed.protocol === 'https:' || LOOPBACK_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

function normalizeSlug(raw: string, fallback = 'mcp-server'): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .replace(/[-_]+$/, '')
    .slice(0, 64);
  return MCP_SERVER_ID_RE.test(cleaned) ? cleaned : fallback;
}

function deriveSlugFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (LOOPBACK_HOSTS.has(host)) {
      const pathStem = parsed.pathname.split('/').find((seg) => seg.length > 0 && seg !== 'mcp');
      const portPart = parsed.port.length > 0 ? `-${parsed.port}` : '';
      return normalizeSlug(pathStem ? `${pathStem}${portPart}` : `local-mcp${portPart}`, 'local-mcp');
    }
    const primary = host.replace(/^(?:www\.|mcp\.)/, '').split('.')[0] ?? host;
    return normalizeSlug(primary, 'remote-mcp');
  } catch {
    return 'remote-mcp';
  }
}

function pickPackageToken(command: string, args: readonly string[]): string {
  for (const token of args) {
    if (token.startsWith('-')) continue;
    const withoutVersion = token.replace(/@[^@/]+$/, '');
    const segment = withoutVersion.split('/').pop() ?? withoutVersion;
    if (segment.length > 0) return segment;
  }
  return (command.split('/').pop() ?? command).replace(/\.(?:exe|sh|py|js|mjs|cjs)$/i, '');
}

function hasNonEmptyEnvValue(val: unknown): boolean {
  if (typeof val === 'string') return val.trim().length > 0;
  return typeof val === 'number' || typeof val === 'boolean';
}

function extractEnvFromRecord(rec: Record<string, unknown>): {
  readonly envKeys: readonly string[];
  readonly redacted: boolean;
} {
  const keys = new Set<string>();
  let redacted = false;
  if (isPlainRecord(rec['env'])) {
    for (const [key, val] of Object.entries(rec['env'])) {
      if (hasNonEmptyEnvValue(val)) redacted = true;
      if (isAllowedEnvKey(key)) keys.add(key);
    }
  }
  if (Array.isArray(rec['envKeys'])) {
    for (const item of rec['envKeys']) {
      if (typeof item === 'string' && isAllowedEnvKey(item.trim())) keys.add(item.trim());
    }
  }
  return { envKeys: [...keys], redacted };
}

function readOptionalUrl(rec: Record<string, unknown>): string | null {
  for (const field of ['url', 'serverUrl', 'httpUrl']) {
    const candidate = rec[field];
    if (typeof candidate === 'string' && candidate.trim().length > 0) return candidate.trim();
  }
  return null;
}

function readStringArgs(rec: Record<string, unknown>): readonly string[] {
  if (!Array.isArray(rec['args'])) return [];
  return rec['args']
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function parseJsonServerEntry(
  rawKey: string | null,
  entry: unknown,
):
  | { readonly ok: true; readonly draft: ParsedQuickMcpDraft; readonly redacted: boolean }
  | { readonly ok: false; readonly errorKey: QuickMcpParseErrorKey } {
  if (!isPlainRecord(entry)) return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorInvalidTarget' };
  const { envKeys, redacted } = extractEnvFromRecord(entry);
  const description = typeof entry['description'] === 'string' ? entry['description'].trim() : '';
  const rawName = typeof entry['displayName'] === 'string' ? entry['displayName'].trim() : '';
  const rawCommand = typeof entry['command'] === 'string' ? entry['command'].trim() : '';
  const rawUrl = readOptionalUrl(entry);

  if (rawCommand.length > 0) {
    const args = readStringArgs(entry);
    const serverId = normalizeSlug(rawKey ?? pickPackageToken(rawCommand, args));
    return {
      ok: true,
      redacted,
      draft: {
        serverId,
        displayName: rawName || rawKey?.trim() || serverId,
        transport: 'stdio',
        command: rawCommand,
        args,
        url: null,
        envKeys,
        description,
      },
    };
  }
  if (rawUrl !== null) {
    if (!isValidHttpUrl(rawUrl)) return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorInvalidUrl' };
    const serverId = normalizeSlug(rawKey ?? deriveSlugFromUrl(rawUrl));
    return {
      ok: true,
      redacted,
      draft: {
        serverId,
        displayName: rawName || rawKey?.trim() || serverId,
        transport: 'streamable_http',
        command: null,
        args: [],
        url: rawUrl,
        envKeys,
        description,
      },
    };
  }
  return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorInvalidTarget' };
}

function deduplicateDraftIds(drafts: readonly ParsedQuickMcpDraft[]): readonly ParsedQuickMcpDraft[] {
  const used = new Set<string>();
  return drafts.map((draft) => {
    let candidate = draft.serverId;
    let suffix = 2;
    while (used.has(candidate)) {
      candidate = `${draft.serverId.slice(0, 60)}-${String(suffix)}`;
      suffix += 1;
    }
    used.add(candidate);
    return candidate === draft.serverId ? draft : { ...draft, serverId: candidate };
  });
}

function isServerEntryShape(value: unknown): boolean {
  return isPlainRecord(value) && (typeof value['command'] === 'string' || readOptionalUrl(value) !== null);
}

function parseServerMapObject(mapObj: Record<string, unknown>): QuickMcpParseResult {
  const entries = Object.entries(mapObj);
  if (entries.length === 0) return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorNoServers' };
  const drafts: ParsedQuickMcpDraft[] = [];
  let redactedEnvNotice = false;
  for (const [key, value] of entries) {
    const parsed = parseJsonServerEntry(key, value);
    if (!parsed.ok) return parsed;
    drafts.push(parsed.draft);
    if (parsed.redacted) redactedEnvNotice = true;
  }
  return { ok: true, drafts: deduplicateDraftIds(drafts), redactedEnvNotice };
}

function parseJsonInput(trimmed: string): QuickMcpParseResult {
  let decoded: unknown;
  try {
    decoded = JSON.parse(trimmed) as unknown;
  } catch {
    return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorInvalidJson' };
  }
  if (!isPlainRecord(decoded)) return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorUnsupportedFormat' };
  if (isPlainRecord(decoded['mcpServers'])) return parseServerMapObject(decoded['mcpServers']);
  if (isServerEntryShape(decoded)) {
    const single = parseJsonServerEntry(null, decoded);
    return single.ok ? { ok: true, drafts: [single.draft], redactedEnvNotice: single.redacted } : single;
  }
  const values = Object.values(decoded);
  if (values.length > 0 && values.every((item) => isServerEntryShape(item))) {
    return parseServerMapObject(decoded);
  }
  return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorUnsupportedFormat' };
}

function tokenizeShellLine(line: string): readonly string[] | null {
  const tokens: string[] = [];
  let current = '';
  let quote: "'" | '"' | null = null;
  let escaping = false;

  for (const ch of line) {
    if (escaping) {
      current += ch;
      escaping = false;
    } else if (ch === '\\' && quote !== "'") {
      escaping = true;
    } else if (quote !== null) {
      if (ch === quote) quote = null;
      else current += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (quote !== null) return null;
  if (current.length > 0) tokens.push(current);
  return tokens;
}

function consumeEnvSpec(spec: string, envKeys: Set<string>): boolean {
  const eqIndex = spec.indexOf('=');
  if (eqIndex < 0) {
    if (isAllowedEnvKey(spec.trim())) envKeys.add(spec.trim());
    return false;
  }
  const key = spec.slice(0, eqIndex).trim();
  const val = spec.slice(eqIndex + 1).trim();
  if (isAllowedEnvKey(key)) envKeys.add(key);
  return val.length > 0;
}

interface ParsedClaudeFlags {
  readonly transportHint: string | null;
  readonly envKeys: readonly string[];
  readonly redactedEnvNotice: boolean;
  readonly positional: readonly string[];
  readonly afterDoubleDash: readonly string[];
}

function consumeClaudeFlagPair(
  flag: string,
  value: string,
  envKeys: Set<string>,
): { readonly transport?: string; readonly redacted?: boolean; readonly consumed: boolean } {
  if (flag === '-t' || flag === '--transport') return { transport: value.toLowerCase(), consumed: true };
  if (flag === '-s' || flag === '--scope') return { consumed: true };
  if (flag === '-e' || flag === '--env') return { redacted: consumeEnvSpec(value, envKeys), consumed: true };
  if (flag === '-H' || flag === '--header') {
    return { redacted: /(?:authorization|bearer|token|api[-_]?key)/i.test(value), consumed: true };
  }
  return { consumed: false };
}

function parseClaudeAddFlags(tokens: readonly string[]): ParsedClaudeFlags {
  let transportHint: string | null = null;
  const envKeys = new Set<string>();
  let redactedEnvNotice = false;
  const positional: string[] = [];
  let afterDoubleDash: readonly string[] = [];

  for (let i = 3; i < tokens.length; i += 1) {
    const tok = tokens[i] ?? '';
    if (tok === '--') {
      afterDoubleDash = tokens.slice(i + 1);
      break;
    }
    const nextTok = tokens[i + 1];
    if (nextTok !== undefined) {
      const flagRes = consumeClaudeFlagPair(tok, nextTok, envKeys);
      if (flagRes.consumed) {
        if (flagRes.transport !== undefined) transportHint = flagRes.transport;
        if (flagRes.redacted === true) redactedEnvNotice = true;
        i += 1;
        continue;
      }
    }
    if (!tok.startsWith('-')) positional.push(tok);
  }
  return { transportHint, envKeys: [...envKeys], redactedEnvNotice, positional, afterDoubleDash };
}

function parseClaudeMcpAdd(tokens: readonly string[]): QuickMcpParseResult {
  const parsed = parseClaudeAddFlags(tokens);
  const rawId = parsed.positional[0];
  const restTokens = parsed.afterDoubleDash.length > 0 ? parsed.afterDoubleDash : parsed.positional.slice(1);
  const firstTarget = restTokens[0];
  if (!rawId || !firstTarget) return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorInvalidCommand' };

  const serverId = normalizeSlug(rawId);
  const wantsHttp =
    parsed.transportHint === 'http' ||
    parsed.transportHint === 'sse' ||
    parsed.transportHint === 'streamable_http' ||
    /^https?:\/\//i.test(firstTarget);
  if (wantsHttp) {
    if (!isValidHttpUrl(firstTarget)) return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorInvalidUrl' };
    return {
      ok: true,
      redactedEnvNotice: parsed.redactedEnvNotice,
      drafts: [{
        serverId, displayName: rawId, transport: 'streamable_http',
        command: null, args: [], url: firstTarget, envKeys: parsed.envKeys, description: '',
      }],
    };
  }
  return {
    ok: true,
    redactedEnvNotice: parsed.redactedEnvNotice,
    drafts: [{
      serverId, displayName: rawId, transport: 'stdio',
      command: firstTarget, args: restTokens.slice(1), url: null, envKeys: parsed.envKeys, description: '',
    }],
  };
}

function looksLikeExecutableCommand(command: string, args: readonly string[]): boolean {
  if (/^(?:\/|\.\.?\/|~\/)[\w./@-]+$/.test(command)) return true;
  if (KNOWN_STDIO_RUNNERS.has(command.toLowerCase())) return true;
  if (!/^[a-zA-Z0-9._-]+$/.test(command)) return false;
  return /(?:mcp|server|heterarchy)/i.test(command) || args.some((arg) => arg.startsWith('-') || arg.startsWith('@'));
}

function parseBareUrl(url: string): QuickMcpParseResult {
  if (!isValidHttpUrl(url)) return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorInvalidUrl' };
  const serverId = deriveSlugFromUrl(url);
  return {
    ok: true,
    redactedEnvNotice: false,
    drafts: [{
      serverId, displayName: serverId, transport: 'streamable_http',
      command: null, args: [], url, envKeys: [], description: '',
    }],
  };
}

function parseBareLineInput(trimmed: string): QuickMcpParseResult {
  const collapsed = trimmed.replace(/\\\r?\n\s*/g, ' ').trim();
  if (collapsed.includes('\n')) return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorUnsupportedFormat' };
  if (/^https?:\/\//i.test(collapsed)) return parseBareUrl(collapsed);

  const tokens = tokenizeShellLine(collapsed);
  if (tokens === null || tokens.length === 0) return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorInvalidCommand' };
  if (tokens.length >= 3 && tokens[0]?.toLowerCase() === 'claude' && tokens[1] === 'mcp' && tokens[2] === 'add') {
    return parseClaudeMcpAdd(tokens);
  }

  const envKeys = new Set<string>();
  let redactedEnvNotice = false;
  let cmdIndex = 0;
  while (cmdIndex < tokens.length && ENV_ASSIGNMENT_RE.test(tokens[cmdIndex] ?? '')) {
    if (consumeEnvSpec(tokens[cmdIndex] ?? '', envKeys)) redactedEnvNotice = true;
    cmdIndex += 1;
  }
  const command = tokens[cmdIndex];
  const args = tokens.slice(cmdIndex + 1);
  if (command === undefined || !looksLikeExecutableCommand(command, args)) {
    return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorUnsupportedFormat' };
  }
  const serverId = normalizeSlug(pickPackageToken(command, args));
  return {
    ok: true,
    redactedEnvNotice,
    drafts: [{
      serverId, displayName: serverId, transport: 'stdio',
      command, args, url: null, envKeys: [...envKeys], description: '',
    }],
  };
}

export function parseQuickMcpInput(rawInput: string): QuickMcpParseResult {
  const trimmed = rawInput.trim();
  const fenceMatch = /^```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)\r?\n```$/.exec(trimmed);
  const cleaned = fenceMatch?.[1]?.trim() ?? trimmed;
  if (cleaned.length === 0) return { ok: false, errorKey: 'mcpCatalog.quickPasteErrorEmpty' };
  return cleaned.startsWith('{') || cleaned.startsWith('[')
    ? parseJsonInput(cleaned)
    : parseBareLineInput(cleaned);
}
