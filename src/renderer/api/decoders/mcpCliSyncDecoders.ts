import {
  decodeArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectNullable,
  expectOptionalField,
  expectRecord,
  expectString,
  requireField,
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
    codex: expectString(requireField(rec, 'codex', path), `${path}.codex`),
    claude: expectString(requireField(rec, 'claude', path), `${path}.claude`),
    gemini: expectString(requireField(rec, 'gemini', path), `${path}.gemini`),
  };
}

function decodeMcpServerCliSyncStatusItem(
  value: unknown,
  path: string,
): McpServerCliSyncStatusItem {
  const rec = expectRecord(value, path);
  return {
    serverId: expectNonEmptyString(requireField(rec, 'serverId', path), `${path}.serverId`),
    codex: expectBoolean(requireField(rec, 'codex', path), `${path}.codex`),
    claude: expectBoolean(requireField(rec, 'claude', path), `${path}.claude`),
    gemini: expectBoolean(requireField(rec, 'gemini', path), `${path}.gemini`),
  };
}

export function decodeMcpCliSyncOverviewResponse(
  value: unknown,
  path = 'diagnostics.mcpCliStatus',
): McpCliSyncOverviewResponse {
  const rec = expectRecord(value, path);
  return {
    cliConfigPaths: decodeMcpCliConfigPaths(
      requireField(rec, 'cliConfigPaths', path),
      `${path}.cliConfigPaths`,
    ),
    servers: decodeArray(
      requireField(rec, 'servers', path),
      `${path}.servers`,
      decodeMcpServerCliSyncStatusItem,
    ),
  };
}

function decodeMcpServerPreflightItem(
  value: unknown,
  path: string,
): McpServerPreflightItem {
  const rec = expectRecord(value, path);
  const toolsCount = expectNullable(
    requireField(rec, 'toolsCount', path),
    `${path}.toolsCount`,
    (inner, innerPath) => expectInteger(inner, innerPath, { min: 0 }),
  );
  const toolNames =
    expectOptionalField(rec, 'toolNames', path, (inner, innerPath) =>
      decodeArray(inner, innerPath, expectString),
    ) ?? [];
  const detail =
    expectOptionalField(rec, 'detail', path, (inner, innerPath) =>
      expectNullable(inner, innerPath, expectString),
    ) ?? null;

  return {
    serverId: expectNonEmptyString(requireField(rec, 'serverId', path), `${path}.serverId`),
    status: expectEnum(
      requireField(rec, 'status', path),
      `${path}.status`,
      PREFLIGHT_PROBE_STATUSES,
    ),
    toolsCount,
    toolNames,
    detail,
  };
}

export function decodeMcpRegistryPreflightResponse(
  value: unknown,
  path = 'diagnostics.mcpPreflight',
): McpRegistryPreflightResponse {
  const rec = expectRecord(value, path);
  return {
    runnerSyncStatus: expectEnum(
      requireField(rec, 'runnerSyncStatus', path),
      `${path}.runnerSyncStatus`,
      PREFLIGHT_RUNNER_SYNC_STATUSES,
    ),
    items: decodeArray(
      requireField(rec, 'items', path),
      `${path}.items`,
      decodeMcpServerPreflightItem,
    ),
  };
}
