import { decodeStringList, enumOf, expectBoolean, expectEnum, expectInteger, expectNullable, expectNumber, expectOptionalField, expectRecord, expectString, field, listOf, nullableField, nullableOf, requireField, WireDecodeError } from '../../../shared/decode';
import type { AntigravityQuotaWindow, AntigravityQuotas, BrokerMode, BrokerNodeStatus, BrokerSettingsResponse, ClaudeQuotaBucket, ClaudeQuotaWindow, ClaudeQuotas, CliErrorCode, CliLoginState, CliPathSource, CliQuotaIssue, CliQuotasResponse, CliRateLimitDetail, CliSettingsResponse, CliToolKey, CliToolStatus, CodexQuotaWindow, OAuthMcpStatusResponse, TurnLimitsResponse } from '../types';

const WIRE_BROKER_MODES = ['single', 'single_node', 'cluster'] as const;

function decodeBrokerMode(value: unknown, path: string): BrokerMode {
  const raw = expectEnum(value, path, WIRE_BROKER_MODES);
  return raw === 'cluster' ? 'cluster' : 'single';
}

function decodeBrokerNodeId(value: unknown, path: string): string {
  if (typeof value === 'number') {
    const num = expectNumber(value, path);
    return `node-${String(num)}`;
  }
  return expectString(value, path);
}

function decodeBrokerNodeStatus(value: unknown, path: string): BrokerNodeStatus {
  const rec = expectRecord(value, path);
  return {
    nodeId: field(rec, 'node_id', path, decodeBrokerNodeId),
    brokerAddress: field(rec, 'broker_address', path, expectString),
    operationsAddress: field(rec, 'operations_address', path, expectString),
    brokerReachable: field(rec, 'broker_reachable', path, expectBoolean),
    operationsReachable: field(rec, 'operations_reachable', path, expectBoolean),
    healthOk: field(rec, 'health_ok', path, expectBoolean),
  };
}

export function decodeBrokerSettingsResponse(value: unknown): BrokerSettingsResponse {
  const path = 'diagnostics.broker';
  const rec = expectRecord(value, path);
  return {
    mode: field(rec, 'mode', path, decodeBrokerMode),
    brokerAddress: field(rec, 'broker_address', path, expectString),
    operationsAddress: field(rec, 'operations_address', path, expectString),
    tlsEnabled: field(rec, 'tls_enabled', path, expectBoolean),
    quorumSize: field(rec, 'quorum_size', path, expectNumber),
    fencingEpoch: field(rec, 'fencing_epoch', path, expectNumber),
    healthy: field(rec, 'healthy', path, expectBoolean),
    probedAtMs: field(rec, 'probed_at_ms', path, expectNumber),
    nodes: field(rec, 'nodes', path, listOf(decodeBrokerNodeStatus)),
    updatedAtMs: field(rec, 'updated_at_ms', path, expectNumber),
    lastProbeDetail: expectOptionalField(rec, 'last_probe_detail', path, nullableOf(expectString)) ?? '',
  };
}

const WIRE_CLI_TOOLS: readonly CliToolKey[] = ['codex', 'agy', 'claude'];

const WIRE_CLI_SOURCES = [
  'configured',
  'path',
  'login_shell',
  'known_dir',
  'configured_invalid',
  'not_found',
] as const;

const WIRE_CLI_LOGIN_STATES = ['logged_in', 'logged_out', 'unknown'] as const;

function decodeCliToolStatus(value: unknown, path: string): CliToolStatus {
  const rec = expectRecord(value, path);
  const tool: CliToolKey = field(rec, 'tool', path, enumOf(WIRE_CLI_TOOLS));
  const source: CliPathSource = field(rec, 'source', path, enumOf(WIRE_CLI_SOURCES));
  const loginState: CliLoginState = field(rec, 'login_state', path, enumOf(WIRE_CLI_LOGIN_STATES));
  return {
    tool,
    displayName: field(rec, 'display_name', path, expectString),
    enabled: field(rec, 'enabled', path, expectBoolean),
    configuredPath: nullableField(rec, 'configured_path', path, expectString),
    effectivePath: nullableField(rec, 'effective_path', path, expectString),
    source,
    detectedCandidates: field(rec, 'detected_candidates', path, decodeStringList),
    executableValid: field(rec, 'executable_valid', path, expectBoolean),
    version: nullableField(rec, 'version', path, expectString),
    loginState,
    loginDetail: field(rec, 'login_detail', path, expectString),
    jsonStreamMode: field(rec, 'json_stream_mode', path, expectString),
    notes: field(rec, 'notes', path, decodeStringList),
  };
}

export function decodeCliSettingsResponse(value: unknown): CliSettingsResponse {
  const path = 'diagnostics.cli';
  const rec = expectRecord(value, path);
  return {
    tools: field(rec, 'tools', path, listOf(decodeCliToolStatus)),
    detectedAtMs: field(rec, 'detected_at_ms', path, expectNumber),
  };
}

function decodeCodexQuotaWindow(value: unknown, path: string): CodexQuotaWindow {
  const rec = expectRecord(value, path);
  return {
    usedPercent: expectInteger(requireField(rec, 'used_percent', path), `${path}.used_percent`, { min: 0, max: 100 }),
    durationMinutes: nullableField(rec, 'duration_minutes', path, (inner, innerPath) => expectInteger(inner, innerPath, { min: 1, max: 525_600 })),
    resetsAtSec: nullableField(rec, 'resets_at_sec', path, (inner, innerPath) => expectInteger(inner, innerPath, { min: 0, max: 253_402_300_799 })),
  };
}

const CLI_QUOTA_STATES = ['available', 'unavailable', 'not_configured'] as const;

const CLI_QUOTA_ISSUES = ['unreported', 'limited', 'error', 'invalid'] as const;

const CLI_ERROR_CODES = [
  'CLI_BUSY',
  'CLI_NOT_FOUND',
  'CLI_AUTH_REQUIRED',
  'CLI_ROUTE_UNAVAILABLE',
  'CLI_RATE_LIMITED',
  'CLI_QUOTA_EXHAUSTED',
  'CLI_TIMEOUT',
  'CLI_OUTPUT_LIMIT',
  'CLI_OUTPUT_MISSING',
  'CLI_CANCELLED',
  'CLI_INVALID_WORKSPACE',
  'CLI_FAILED',
] as const satisfies readonly CliErrorCode[];

function decodeOptionalQuotaTimestamp(rec: Record<string, unknown>, key: string, path: string): number | null {
  const value = rec[key];
  if (value === undefined || value === null) return null;
  return expectInteger(value, path + '.' + key, { min: 0, max: 253_402_300_799_000 });
}

function decodeOptionalQuotaIssue(rec: Record<string, unknown>, key: string, path: string): CliQuotaIssue | null {
  const value = rec[key];
  if (value === undefined || value === null) return null;
  return expectEnum(value, path + '.' + key, CLI_QUOTA_ISSUES);
}

function decodeOptionalCliErrorCode(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): CliErrorCode | null {
  const value = rec[key];
  if (value === undefined || value === null) return null;
  return expectEnum(value, path + '.' + key, CLI_ERROR_CODES);
}

function decodeOptionalRateLimitDetail(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): CliRateLimitDetail | null {
  const value = rec[key];
  if (value === undefined || value === null) return null;
  const detail = expectRecord(value, path + '.' + key);
  const retryAfterSec = detail.retry_after_sec;
  const resetsAtSec = detail.resets_at_sec;
  const windowKind = detail.window_kind;
  const decodedWindowKind = windowKind === undefined || windowKind === null
    ? null
    : expectString(windowKind, path + '.' + key + '.window_kind');
  if (decodedWindowKind !== null && decodedWindowKind.length > 128) {
    throw new WireDecodeError(path + '.' + key + '.window_kind', 'expected at most 128 characters');
  }
  return {
    retryAfterSec: retryAfterSec === undefined || retryAfterSec === null
      ? null
      : expectInteger(retryAfterSec, path + '.' + key + '.retry_after_sec', {
          min: 0,
          max: Number.MAX_SAFE_INTEGER,
        }),
    resetsAtSec: resetsAtSec === undefined || resetsAtSec === null
      ? null
      : expectInteger(resetsAtSec, path + '.' + key + '.resets_at_sec', { min: 0, max: 253_402_300_799 }),
    windowKind: decodedWindowKind,
  };
}

function decodeAntigravityQuotaWindow(value: unknown, path: string): AntigravityQuotaWindow {
  const rec = expectRecord(value, path);
  return {
    group: field(rec, 'group', path, enumOf(['gemini', 'claude_gpt_oss'] as const)),
    durationMinutes: expectInteger(requireField(rec, 'duration_minutes', path), `${path}.duration_minutes`, { min: 1, max: 525_600 }),
    remainingFraction: nullableField(rec, 'remaining_fraction', path, (inner, innerPath) => {
      const fraction = expectNumber(inner, innerPath);
      if (fraction < 0 || fraction > 1) throw new WireDecodeError(innerPath, 'expected a quota fraction between 0 and 1');
      return fraction;
    }),
    resetsAtSec: nullableField(rec, 'resets_at_sec', path, (inner, innerPath) => expectInteger(inner, innerPath, { min: 0, max: 253_402_300_799 })),
  };
}

function decodeAntigravityQuotas(value: unknown, path: string): AntigravityQuotas {
  const rec = expectRecord(value, path);
  const state = field(rec, 'state', path, enumOf(CLI_QUOTA_STATES));
  const windows = field(rec, 'windows', path, listOf(decodeAntigravityQuotaWindow));
  const keys = new Set(windows.map(({ group, durationMinutes }) => group + ':' + String(durationMinutes)));
  let issue = decodeOptionalQuotaIssue(rec, 'issue', path);
  if (windows.length > 4 || keys.size !== windows.length ||
      (state === 'available' && windows.length === 0 && issue === null) ||
      (state !== 'available' && windows.length > 0 && issue === null)) {
    throw new WireDecodeError(path, 'invalid Antigravity quota windows');
  }
  if (state === 'available' && windows.length === 0) issue = 'unreported';
  return {
    state,
    windows,
    observedAtMs: decodeOptionalQuotaTimestamp(rec, 'observed_at_ms', path),
    rateLimit: decodeOptionalRateLimitDetail(rec, 'rate_limit', path),
    errorCode: decodeOptionalCliErrorCode(rec, 'error_code', path),
    issue,
  };
}

const CLAUDE_QUOTA_BUCKETS: readonly ClaudeQuotaBucket[] = ['all_models', 'fable', 'sonnet', 'opus'];

function decodeClaudeQuotaWindow(value: unknown, path: string): ClaudeQuotaWindow {
  const rec = expectRecord(value, path);
  return {
    bucket: field(rec, 'bucket', path, enumOf(CLAUDE_QUOTA_BUCKETS)),
    durationMinutes: expectInteger(
      requireField(rec, 'duration_minutes', path),
      `${path}.duration_minutes`,
      { min: 1, max: 525_600 },
    ),
    usedPercent: expectInteger(
      requireField(rec, 'used_percent', path),
      `${path}.used_percent`,
      { min: 0, max: 100 },
    ),
    resetsAtSec: nullableField(rec, 'resets_at_sec', path, (inner, innerPath) => expectInteger(inner, innerPath, { min: 0, max: 253_402_300_799 })),
  };
}

function decodeClaudeQuotas(value: unknown, path: string): ClaudeQuotas {
  const rec = expectRecord(value, path);
  const state = field(rec, 'state', path, enumOf(CLI_QUOTA_STATES));
  const windows = field(rec, 'windows', path, listOf(decodeClaudeQuotaWindow));
  const keys = new Set(windows.map(({ bucket, durationMinutes }) => bucket + ':' + String(durationMinutes)));
  let issue = decodeOptionalQuotaIssue(rec, 'issue', path);
  if (windows.length > 8 || keys.size !== windows.length ||
      (state === 'available' && windows.length === 0 && issue === null) ||
      (state !== 'available' && windows.length > 0 && issue === null)) {
    throw new WireDecodeError(path, 'invalid Claude quota windows');
  }
  if (state === 'available' && windows.length === 0) issue = 'unreported';
  return {
    state,
    windows,
    observedAtMs: decodeOptionalQuotaTimestamp(rec, 'observed_at_ms', path),
    rateLimit: decodeOptionalRateLimitDetail(rec, 'rate_limit', path),
    errorCode: decodeOptionalCliErrorCode(rec, 'error_code', path),
    issue,
  };
}

function decodeProvider<T>(
  value: unknown,
  path: string,
  decode: (value: unknown, path: string) => T,
  invalid: T,
): T | null {
  if (value === undefined || value === null) return null;
  try {
    return decode(value, path);
  } catch (error: unknown) {
    if (!(error instanceof WireDecodeError)) throw error;
    return invalid;
  }
}

type CodexQuotaReading = Pick<
  CliQuotasResponse,
  | 'codexState'
  | 'primary'
  | 'secondary'
  | 'codexObservedAtMs'
  | 'codexAccountObservedAtMs'
  | 'codexRateLimit'
  | 'codexErrorCode'
  | 'codexIssue'
>;

function decodeCodexQuotaReading(
  rec: Record<string, unknown>,
  path: string,
): CodexQuotaReading {
  try {
    const codexState = field(rec, 'codex_state', path, enumOf(CLI_QUOTA_STATES));
    const primary = rec.primary === undefined
      ? null
      : expectNullable(rec.primary, `${path}.primary`, decodeCodexQuotaWindow);
    const secondary = rec.secondary === undefined
      ? null
      : expectNullable(rec.secondary, `${path}.secondary`, decodeCodexQuotaWindow);
    const issue = decodeOptionalQuotaIssue(rec, 'codex_issue', path);
    const hasWindows = primary !== null || secondary !== null;
    if (codexState !== 'available' && hasWindows && issue === null) {
      throw new WireDecodeError(path, 'Codex state conflicts with the reported limit windows');
    }
    return {
      codexState,
      primary,
      secondary,
      codexObservedAtMs: decodeOptionalQuotaTimestamp(rec, 'codex_observed_at_ms', path),
      codexAccountObservedAtMs: decodeOptionalQuotaTimestamp(
        rec,
        'codex_account_observed_at_ms',
        path,
      ),
      codexRateLimit: decodeOptionalRateLimitDetail(rec, 'codex_rate_limit', path),
      codexErrorCode: decodeOptionalCliErrorCode(rec, 'codex_error_code', path),
      codexIssue: codexState === 'available' && !hasWindows && issue === null
        ? 'unreported'
        : issue,
    };
  } catch (error: unknown) {
    if (!(error instanceof WireDecodeError)) throw error;
    return {
      codexState: 'unavailable',
      primary: null,
      secondary: null,
      codexObservedAtMs: null,
      codexAccountObservedAtMs: null,
      codexRateLimit: null,
      codexErrorCode: null,
      codexIssue: 'invalid',
    };
  }
}

export function decodeCliQuotasResponse(value: unknown): CliQuotasResponse {
  const path = 'diagnostics.cli.quotas';
  const rec = expectRecord(value, path);
  const codex = decodeCodexQuotaReading(rec, path);
  const antigravity = decodeProvider(
    rec.antigravity,
    `${path}.antigravity`,
    decodeAntigravityQuotas,
    { state: 'unavailable', windows: [], issue: 'invalid' },
  );
  const claude = decodeProvider(
    rec.claude,
    `${path}.claude`,
    decodeClaudeQuotas,
    { state: 'unavailable', windows: [], issue: 'invalid' },
  );
  return {
    ...codex,
    antigravity,
    claude,
    observedAtMs: rec.observed_at_ms === undefined || rec.observed_at_ms === null
      ? null
      : expectInteger(rec.observed_at_ms, `${path}.observed_at_ms`, { min: 0, max: 253_402_300_799_000 }),
  };
}

export function decodeTurnLimitsResponse(value: unknown): TurnLimitsResponse {
  const path = 'diagnostics.turnLimits';
  const rec = expectRecord(value, path);
  return {
    verdictTurnMinutes: field(rec, 'verdictTurnMinutes', path, expectInteger),
    defaultVerdictTurnMinutes: field(rec, 'defaultVerdictTurnMinutes', path, expectInteger),
    minMinutes: field(rec, 'minMinutes', path, expectInteger),
    maxMinutes: field(rec, 'maxMinutes', path, expectInteger),
  };
}

export function decodeOAuthMcpStatusResponse(value: unknown): OAuthMcpStatusResponse {
  const path = 'diagnostics.oauthMcpStatus';
  const rec = expectRecord(value, path);
  return {
    protectedResourceUrl: field(rec, 'protected_resource_url', path, expectString),
    authorizationServerUrl: field(rec, 'authorization_server_url', path, expectString),
    mcpEndpointUrl: field(rec, 'mcp_endpoint_url', path, expectString),
    oauthEnabled: field(rec, 'oauth_enabled', path, expectBoolean),
    registeredClientsCount: field(rec, 'registered_clients_count', path, expectNumber),
    activeTokensCount: field(rec, 'active_tokens_count', path, expectNumber),
    supportedScopes: field(rec, 'supported_scopes', path, decodeStringList),
    mcpTools: field(rec, 'mcp_tools', path, decodeStringList),
  };
}
