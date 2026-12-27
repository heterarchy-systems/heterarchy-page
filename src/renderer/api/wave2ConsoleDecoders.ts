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
  WireDecodeError,
} from '../../shared/decode';
import { TASK_LANES } from './dagConvergenceDecoders';
import type { DagRunAcceptanceCriterionInput } from './types';
import type {
  AutopilotCoverageAxis,
  AutopilotCoverageQuestion,
  AutopilotCoverageStatus,
  AutopilotPreflightCoverageResponse,
  ConsoleDoctorReceiptResponse,
  ConsoleDoctorStepResult,
  ConsoleMcpRegistryProbeResponse,
  ConsoleMcpRegistryProbeStatus,
ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  ConsoleSystemHealthResponse,
  DiscoveredMcpCandidateItem,
  DoctorActionKind,
  DoctorReceiptStatus,
  McpPinnedTool,
  McpAccessClass,
  McpDiscoverySource,
  McpRegistryTransport,
  McpRoleScopeTarget,
  McpScope,
  ResolveMcpRoleMountResponse,
  SubsystemHealthEntry,
  SubsystemHealthState,
  SubsystemId,
  SubsystemTier,
} from './wave2ConsoleTypes';

const SUBSYSTEM_IDS: readonly SubsystemId[] = [
  'core_forge',
  'core_orchestration',
  'aux_notifications',
  'aux_alexandria',
  'aux_codegraph',
  'aux_runner',
];

const SUBSYSTEM_TIERS: readonly SubsystemTier[] = ['CORE', 'AUXILIARY'];

const SUBSYSTEM_HEALTH_STATES: readonly SubsystemHealthState[] = ['HEALTHY', 'DEGRADED', 'OFFLINE'];

export const CANONICAL_DOCTOR_ACTIONS: readonly DoctorActionKind[] = [
  'verify_workspace_scope',
  'reconcile_notifications',
  'probe_alexandria_readiness',
  'probe_codegraph_readiness',
];

const DOCTOR_RECEIPT_STATUSES: readonly DoctorReceiptStatus[] = [
  'SUCCEEDED',
  'DEGRADED',
  'FAILED',
  'SKIPPED',
];

const AUTOPILOT_COVERAGE_AXES: readonly AutopilotCoverageAxis[] = [
  'modification_scope',
  'preservation_invariants',
  'acceptance_criteria',
];

const AUTOPILOT_COVERAGE_STATUSES: readonly AutopilotCoverageStatus[] = [
  'complete',
  'needs_interview',
  'skipped_by_expert',
];

const MCP_TRANSPORTS: readonly McpRegistryTransport[] = ['stdio', 'streamable_http'];
const MCP_ACCESS_CLASSES: readonly McpAccessClass[] = ['read_only', 'write_capable'];
const MCP_SCOPES: readonly McpScope[] = ['global', 'workspace'];
const MCP_DISCOVERY_SOURCES: readonly McpDiscoverySource[] = [
  'heterarchy_builtin',
  'codex_global',
  'claude_global',
  'antigravity_global',
  'workspace_config',
];
const MCP_ROLE_TARGETS: readonly McpRoleScopeTarget[] = [
  'chat',
  'COORDINATOR',
  'RESEARCHER',
  'WORKER',
  'HELPER',
  'REVIEWER',
  'VERIFIER',
  'SYNTHESIZER',
];
const MCP_REGISTRY_PROBE_STATUSES: readonly ConsoleMcpRegistryProbeStatus[] = [
  'ready',
  'auth_pending',
  'unverified',
  'unavailable',
  'not_synced',
  'disabled',
];

export const FORBIDDEN_MCP_ENV_KEYS: readonly string[] = [
  'DYLD_FORCE_FLAT_NAMESPACE',
  'DYLD_FRAMEWORK_PATH',
  'DYLD_INSERT_LIBRARIES',
  'DYLD_LIBRARY_PATH',
  'HETERARCHY_MCP_BRIDGE_TOKEN',
  'HOME',
  'LD_AUDIT',
  'LD_LIBRARY_PATH',
  'LD_PRELOAD',
  'PATH',
  'TMPDIR',
];

export const MCP_SERVER_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const MCP_ENV_KEY_RE = /^[A-Z_][A-Z0-9_]{0,127}$/;

function decodeSubsystemHealthEntry(value: unknown, path: string): SubsystemHealthEntry {
  const rec = expectRecord(value, path);
  return {
    subsystem: field(rec, 'subsystem', path, enumOf(SUBSYSTEM_IDS)),
    tier: field(rec, 'tier', path, enumOf(SUBSYSTEM_TIERS)),
    status: field(rec, 'status', path, enumOf(SUBSYSTEM_HEALTH_STATES)),
    reasonCode: field(rec, 'reasonCode', path, expectNonEmptyString),
    summary: field(rec, 'summary', path, expectNonEmptyString),
    impact: optionalNullableField(rec, 'impact', path, expectString),
    latencyMs: optionalNullableField(rec, 'latencyMs', path, nonNegativeInt),
    recommendedAction: optionalNullableField(rec, 'recommendedAction', path, enumOf(CANONICAL_DOCTOR_ACTIONS)),
  };
}

export function decodeConsoleSystemHealthResponse(value: unknown): ConsoleSystemHealthResponse {
  const path = 'diagnostics.systemHealth';
  const rec = expectRecord(value, path);
  return {
    overallStatus: field(rec, 'overallStatus', path, enumOf(SUBSYSTEM_HEALTH_STATES)),
    coreOperational: field(rec, 'coreOperational', path, expectBoolean),
    degradedAuxiliaryCount: field(rec, 'degradedAuxiliaryCount', path, nonNegativeInt),
    checkedAtMs: field(rec, 'checkedAtMs', path, nonNegativeInt),
    core: field(rec, 'core', path, listOf(decodeSubsystemHealthEntry)),
    auxiliary: field(rec, 'auxiliary', path, listOf(decodeSubsystemHealthEntry)),
    availableDoctorActions: field(rec, 'availableDoctorActions', path, listOf(enumOf(CANONICAL_DOCTOR_ACTIONS))),
  };
}

function decodeDoctorStepResult(value: unknown, path: string): ConsoleDoctorStepResult {
  const rec = expectRecord(value, path);
  return {
    name: field(rec, 'name', path, expectNonEmptyString),
    status: field(rec, 'status', path, enumOf(DOCTOR_RECEIPT_STATUSES)),
    reasonCode: field(rec, 'reasonCode', path, expectNonEmptyString),
    detail: field(rec, 'detail', path, expectNonEmptyString),
  };
}

export function decodeConsoleDoctorReceiptResponse(value: unknown): ConsoleDoctorReceiptResponse {
  const path = 'diagnostics.doctorReceipt';
  const rec = expectRecord(value, path);
  return {
    receiptId: field(rec, 'receiptId', path, expectNonEmptyString),
    action: field(rec, 'action', path, enumOf(CANONICAL_DOCTOR_ACTIONS)),
    idempotent: field(rec, 'idempotent', path, expectBoolean),
    status: field(rec, 'status', path, enumOf(DOCTOR_RECEIPT_STATUSES)),
    subsystem: optionalNullableField(rec, 'subsystem', path, enumOf(SUBSYSTEM_IDS)),
    beforeStatus: optionalNullableField(rec, 'beforeStatus', path, enumOf(SUBSYSTEM_HEALTH_STATES)),
    afterStatus: optionalNullableField(rec, 'afterStatus', path, enumOf(SUBSYSTEM_HEALTH_STATES)),
    summary: field(rec, 'summary', path, expectNonEmptyString),
    executedAtMs: field(rec, 'executedAtMs', path, nonNegativeInt),
    steps: field(rec, 'steps', path, listOf(decodeDoctorStepResult)),
    recommendedCommands: field(rec, 'recommendedCommands', path, decodeStringList),
  };
}

function decodeAutopilotQuestion(value: unknown, path: string): AutopilotCoverageQuestion {
  const rec = expectRecord(value, path);
  return {
    axis: field(rec, 'axis', path, enumOf(AUTOPILOT_COVERAGE_AXES)),
    prompt: field(rec, 'prompt', path, expectNonEmptyString),
    suggestedOptions: field(rec, 'suggestedOptions', path, listOf(expectNonEmptyString)),
  };
}

function decodeCompiledCriterion(value: unknown, path: string): DagRunAcceptanceCriterionInput {
  const rec = expectRecord(value, path);
  return {
    id: field(rec, 'id', path, expectNonEmptyString),
    text: field(rec, 'text', path, expectNonEmptyString),
  };
}

export function decodeAutopilotPreflightCoverageResponse(value: unknown): AutopilotPreflightCoverageResponse {
  const path = 'diagnostics.autopilotPreflight';
  const rec = expectRecord(value, path);
  const status = field(rec, 'status', path, enumOf(AUTOPILOT_COVERAGE_STATUSES));
  const readyToLaunch = field(rec, 'readyToLaunch', path, expectBoolean);
  const interviewQuestions = field(rec, 'interviewQuestions', path, listOf(decodeAutopilotQuestion));
  if (status === 'needs_interview' && (readyToLaunch || interviewQuestions.length === 0)) {
    throw new WireDecodeError(
      path,
      'needs_interview status requires readyToLaunch=false and >=1 interviewQuestions',
    );
  }
  return {
    status,
    readyToLaunch,
    coveredAxes: field(rec, 'coveredAxes', path, listOf(enumOf(AUTOPILOT_COVERAGE_AXES))),
    missingAxes: field(rec, 'missingAxes', path, listOf(enumOf(AUTOPILOT_COVERAGE_AXES))),
    interviewQuestions,
    compiledAcceptanceCriteria: field(rec, 'compiledAcceptanceCriteria', path, listOf(decodeCompiledCriterion)),
    taskLane: optionalNullableField(rec, 'taskLane', path, enumOf(TASK_LANES)),
  };
}

function assertCleanEnvKeyName(raw: unknown, path: string): string {
  const key = expectNonEmptyString(raw, path);
  if (key.includes('=')) {
    throw new WireDecodeError(path, 'envKeys must never contain = or secret values');
  }
  return key;
}

function decodeMcpServerItem(value: unknown, path: string): ConsoleMcpServerItem {
  const rec = expectRecord(value, path);
  const transport = field(rec, 'transport', path, enumOf(MCP_TRANSPORTS));
  const command = optionalNullableField(rec, 'command', path, expectString);
  const url = optionalNullableField(rec, 'url', path, expectString);
  if (transport === 'stdio' && (command === null || command.trim().length === 0)) {
    throw new WireDecodeError(`${path}.command`, 'stdio MCP server requires command');
  }
  if (transport === 'streamable_http' && (url === null || url.trim().length === 0)) {
    throw new WireDecodeError(`${path}.url`, 'streamable_http MCP server requires url');
  }
  return {
    serverId: field(rec, 'serverId', path, expectNonEmptyString),
    displayName: field(rec, 'displayName', path, expectNonEmptyString),
    transport,
    command,
    args: field(rec, 'args', path, decodeStringList),
    url,
    envKeys: field(rec, 'envKeys', path, listOf(assertCleanEnvKeyName)),
    accessClass: field(rec, 'accessClass', path, enumOf(MCP_ACCESS_CLASSES)),
    scope: field(rec, 'scope', path, enumOf(MCP_SCOPES)),
    workspaceIds: field(rec, 'workspaceIds', path, listOf(expectNonEmptyString)),
    enabled: field(rec, 'enabled', path, expectBoolean),
    pinnedTools: field(rec, 'pinnedTools', path, listOf(decodeMcpPinnedTool)),
    description: field(rec, 'description', path, expectString),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
  };
}

function decodeMcpPinnedTool(value: unknown, path: string): McpPinnedTool {
  const rec = expectRecord(value, path);
  const toolName = field(rec, 'toolName', path, expectNonEmptyString).trim();
  if (toolName.length === 0) {
    throw new WireDecodeError(`${path}.toolName`, 'expected non-empty tool name');
  }
  const inputSchemaHash = field(rec, 'inputSchemaHash', path, expectString);
  if (!/^[0-9a-f]{64}$/.test(inputSchemaHash)) {
    throw new WireDecodeError(`${path}.inputSchemaHash`, 'expected lowercase SHA-256');
  }
  return {
    toolName,
    inputSchemaHash,
    access: field(rec, 'access', path, enumOf(['READ', 'WRITE'] as const)),
  };
}

export function decodeConsoleMcpRegistryResponse(value: unknown): ConsoleMcpRegistryResponse {
  const path = 'diagnostics.mcpRegistry';
  const rec = expectRecord(value, path);
  const hasRunnerSyncStatus = Object.hasOwn(rec, 'runnerSyncStatus');
  const hasRunnerSyncSnapshotHash = Object.hasOwn(rec, 'runnerSyncSnapshotHash');
  if (hasRunnerSyncStatus !== hasRunnerSyncSnapshotHash) {
    throw new WireDecodeError(path, 'Runner sync fields must be present together');
  }
  const runnerSyncStatus = hasRunnerSyncStatus
    ? field(rec, 'runnerSyncStatus', path, enumOf(['not_checked', 'applied', 'pending'] as const))
    : 'not_checked';
  const runnerSyncSnapshotHash = hasRunnerSyncSnapshotHash
    ? nullableField(rec, 'runnerSyncSnapshotHash', path, expectNonEmptyString)
    : null;
  if (
    (runnerSyncStatus === 'not_checked' && runnerSyncSnapshotHash !== null) ||
    (runnerSyncStatus === 'applied' && runnerSyncSnapshotHash === null)
  ) {
    throw new WireDecodeError(path, 'Runner sync status and snapshot hash disagree');
  }
  return {
    servers: field(rec, 'servers', path, listOf(decodeMcpServerItem)),
    catalogProfileHash: field(rec, 'catalogProfileHash', path, expectNonEmptyString),
    runnerSyncStatus,
    runnerSyncSnapshotHash,
    discoveredCandidates: expectOptionalField(rec, 'discoveredCandidates', path, listOf(decodeDiscoveredMcpCandidateItem)) ?? [],
  };
}

export function decodeConsoleMcpRegistryProbeResponse(value: unknown): ConsoleMcpRegistryProbeResponse {
  const path = 'diagnostics.mcpRegistryProbe';
  const rec = expectRecord(value, path);
  const status = field(rec, 'status', path, enumOf(MCP_REGISTRY_PROBE_STATUSES));
  const toolsCount = nullableField(rec, 'toolsCount', path, nonNegativeInt);
  if ((status === 'ready') !== (toolsCount !== null)) {
    throw new WireDecodeError(path, 'tool count does not match initialization status');
  }
  return {
    serverId: field(rec, 'serverId', path, expectNonEmptyString),
    status,
    toolsCount,
  };
}

export function decodeResolveMcpRoleMountResponse(value: unknown): ResolveMcpRoleMountResponse {
  const path = 'diagnostics.mcpRoleMount';
  const rec = expectRecord(value, path);
  return {
    role: field(rec, 'role', path, enumOf(MCP_ROLE_TARGETS)),
    workspaceId: optionalNullableField(rec, 'workspaceId', path, expectNonEmptyString),
    readOnlyEnforced: field(rec, 'readOnlyEnforced', path, expectBoolean),
    mountedServers: field(rec, 'mountedServers', path, listOf(decodeMcpServerItem)),
    outOfScopeServerIds: field(rec, 'outOfScopeServerIds', path, decodeStringList),
    excludedServerIds: field(rec, 'excludedServerIds', path, decodeStringList),
    mcpProfileHash: field(rec, 'mcpProfileHash', path, expectNonEmptyString),
  };
}

function decodeDiscoveredMcpCandidateItem(value: unknown, path: string): DiscoveredMcpCandidateItem {
  const rec = expectRecord(value, path);
  return {
    serverId: field(rec, 'serverId', path, expectNonEmptyString),
    displayName: field(rec, 'displayName', path, expectNonEmptyString),
    source: field(rec, 'source', path, enumOf(MCP_DISCOVERY_SOURCES)),
    sourcePath: field(rec, 'sourcePath', path, expectString),
    transport: field(rec, 'transport', path, enumOf(MCP_TRANSPORTS)),
    command: optionalNullableField(rec, 'command', path, expectString),
    args: field(rec, 'args', path, decodeStringList),
    url: optionalNullableField(rec, 'url', path, expectString),
    envKeys: field(rec, 'envKeys', path, listOf(assertCleanEnvKeyName)),
    suggestedAccessClass: field(rec, 'suggestedAccessClass', path, enumOf(MCP_ACCESS_CLASSES)),
    suggestedScope: field(rec, 'suggestedScope', path, enumOf(MCP_SCOPES)),
    suggestedWorkspaceIds: field(rec, 'suggestedWorkspaceIds', path, listOf(expectNonEmptyString)),
    description: field(rec, 'description', path, expectString),
    alreadyRegistered: field(rec, 'alreadyRegistered', path, expectBoolean),
    importable: field(rec, 'importable', path, expectBoolean),
    unimportableReason: optionalNullableField(rec, 'unimportableReason', path, expectString),
  };
}
