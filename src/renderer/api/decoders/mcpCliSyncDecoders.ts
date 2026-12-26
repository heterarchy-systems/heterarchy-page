import {
  decodeStringList,
  enumOf,
  expectBoolean,
  expectNonEmptyString,
  expectOptionalField,
  expectRecord,
  expectString,
  field,
  listOf,
  nonNegativeInt,
  nullableField,
  optionalNullableField,
} from '../../../shared/decode';
import type {
  McpCliConfigPaths,
  McpCliSyncOverviewResponse,
  McpPreflightRunnerSyncStatus,
  McpRegistryPreflightResponse,
  McpServerCliSyncStatusItem,
  McpServerPreflightItem,
} from '../types/mcpCliSync';
import type { ConsoleMcpRegistryProbeStatus } from '../wave2ConsoleTypes';

const PREFLIGHT_RUNNER_SYNC_STATUSES: readonly McpPreflightRunnerSyncStatus[] = [
  'not_checked',
  'applied',
  'pending',
];

const PREFLIGHT_PROBE_STATUSES: readonly ConsoleMcpRegistryProbeStatus[] = [
  'ready',
  'auth_pending',
  'unverified',
  'unavailable',
  'not_synced',
  'disabled',
];

function decodeMcpCliConfigPaths(value: unknown, path: string): McpCliConfigPaths {
  const rec = expectRecord(value, path);
  return {
    codex: field(rec, 'codex', path, expectString),
    claude: field(rec, 'claude', path, expectString),
    gemini: field(rec, 'gemini', path, expectString),
  };
}

function decodeMcpServerCliSyncStatusItem(
  value: unknown,
  path: string,
): McpServerCliSyncStatusItem {
  const rec = expectRecord(value, path);
  return {
    serverId: field(rec, 'serverId', path, expectNonEmptyString),
    codex: field(rec, 'codex', path, expectBoolean),
    claude: field(rec, 'claude', path, expectBoolean),
    gemini: field(rec, 'gemini', path, expectBoolean),
  };
}

export function decodeMcpCliSyncOverviewResponse(value: unknown): McpCliSyncOverviewResponse {
  const path = 'diagnostics.mcpCliStatus';
  const rec = expectRecord(value, path);
  return {
    cliConfigPaths: field(rec, 'cliConfigPaths', path, decodeMcpCliConfigPaths),
    servers: field(rec, 'servers', path, listOf(decodeMcpServerCliSyncStatusItem)),
  };
}

function decodeMcpServerPreflightItem(
  value: unknown,
  path: string,
): McpServerPreflightItem {
  const rec = expectRecord(value, path);
  const toolsCount = nullableField(rec, 'toolsCount', path, nonNegativeInt);
  const toolNames = expectOptionalField(rec, 'toolNames', path, decodeStringList) ?? [];
  const detail = optionalNullableField(rec, 'detail', path, expectString);

  return {
    serverId: field(rec, 'serverId', path, expectNonEmptyString),
    status: field(rec, 'status', path, enumOf(PREFLIGHT_PROBE_STATUSES)),
    toolsCount,
    toolNames,
    detail,
  };
}

export function decodeMcpRegistryPreflightResponse(value: unknown): McpRegistryPreflightResponse {
  const path = 'diagnostics.mcpPreflight';
  const rec = expectRecord(value, path);
  return {
    runnerSyncStatus: field(rec, 'runnerSyncStatus', path, enumOf(PREFLIGHT_RUNNER_SYNC_STATUSES)),
    items: field(rec, 'items', path, listOf(decodeMcpServerPreflightItem)),
  };
}
