import {
  WireDecodeError,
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
} from '../../shared/decode';
import { parseDagRunId, parseWorkspaceId } from '../../shared/ids';
import { TASK_LANES } from './dagConvergenceDecoders';
import type { DagRunAcceptanceCriterionInput, DiscussionAdrReceipt } from './types';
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
  DagMemoryAdmissionReceipt,
  DeferredMemoryDecisionItem,
  DiscoveredMcpCandidateItem,
  DiscoveredMcpCandidatesResponse,
  DoctorActionKind,
  DoctorReceiptStatus,
  McpPinnedTool,
  McpAccessClass,
  McpDiscoverySource,
  McpRegistryTransport,
  McpRoleScopeTarget,
  McpScope,
  MemoryAdmissionDisposition,
  MemoryDeferredResolutionStatus,
  MemoryProvenance,
  PendingMemoryAdmissionsResponse,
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

const MEMORY_DISPOSITIONS: readonly MemoryAdmissionDisposition[] = [
  'ADMITTED_AUTO',
  'DEFERRED_TO_DECISION_INBOX',
  'REJECTED_EPHEMERAL',
];

const MEMORY_STATUSES: readonly MemoryDeferredResolutionStatus[] = [
  'PENDING',
  'PROMOTED',
  'DEFERRED_HOLD',
  'DISCARDED',
];

const MCP_TRANSPORTS: readonly McpRegistryTransport[] = ['stdio', 'streamable_http'];
const MCP_ACCESS_CLASSES: readonly McpAccessClass[] = ['read_only', 'write_capable'];
const MCP_SCOPES: readonly McpScope[] = ['global', 'workspace'];
const MCP_DISCOVERY_SOURCES: readonly McpDiscoverySource[] = [
  'heterarchy_builtin',
  'codex_global',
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

export const READ_ONLY_MCP_ROLE_TARGETS: readonly McpRoleScopeTarget[] = [
  'COORDINATOR',
  'RESEARCHER',
  'REVIEWER',
  'VERIFIER',
  'SYNTHESIZER',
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

function parseIdWithError<T>(parser: (raw: string) => T, raw: string, path: string): T {
  try {
    return parser(raw);
  } catch (error: unknown) {
    throw new WireDecodeError(
      path,
      error instanceof Error ? error.message : 'invalid identifier',
    );
  }
}

function decodeSubsystemHealthEntry(value: unknown, path: string): SubsystemHealthEntry {
  const rec = expectRecord(value, path);
  return {
    subsystem: expectEnum(requireField(rec, 'subsystem', path), `${path}.subsystem`, SUBSYSTEM_IDS),
    tier: expectEnum(requireField(rec, 'tier', path), `${path}.tier`, SUBSYSTEM_TIERS),
    status: expectEnum(requireField(rec, 'status', path), `${path}.status`, SUBSYSTEM_HEALTH_STATES),
    reasonCode: expectNonEmptyString(requireField(rec, 'reasonCode', path), `${path}.reasonCode`),
    summary: expectNonEmptyString(requireField(rec, 'summary', path), `${path}.summary`),
    impact:
      expectOptionalField(rec, 'impact', path, (v, p) => expectNullable(v, p, expectString)) ??
      null,
    latencyMs:
      expectOptionalField(rec, 'latencyMs', path, (v, p) =>
        expectNullable(v, p, (lv, lp) => expectInteger(lv, lp, { min: 0 })),
      ) ?? null,
    recommendedAction:
      expectOptionalField(rec, 'recommendedAction', path, (v, p) =>
        expectNullable(v, p, (av, ap) => expectEnum(av, ap, CANONICAL_DOCTOR_ACTIONS)),
      ) ?? null,
  };
}

export function decodeConsoleSystemHealthResponse(
  value: unknown,
  path = 'diagnostics.systemHealth',
): ConsoleSystemHealthResponse {
  const rec = expectRecord(value, path);
  return {
    overallStatus: expectEnum(
      requireField(rec, 'overallStatus', path),
      `${path}.overallStatus`,
      SUBSYSTEM_HEALTH_STATES,
    ),
    coreOperational: expectBoolean(
      requireField(rec, 'coreOperational', path),
      `${path}.coreOperational`,
    ),
    degradedAuxiliaryCount: expectInteger(requireField(rec, 'degradedAuxiliaryCount', path), `${path}.degradedAuxiliaryCount`, { min: 0 }),
    checkedAtMs: expectInteger(requireField(rec, 'checkedAtMs', path), `${path}.checkedAtMs`, { min: 0 }),
    core: decodeArray(requireField(rec, 'core', path), `${path}.core`, decodeSubsystemHealthEntry),
    auxiliary: decodeArray(
      requireField(rec, 'auxiliary', path),
      `${path}.auxiliary`,
      decodeSubsystemHealthEntry,
    ),
    availableDoctorActions: decodeArray(
      requireField(rec, 'availableDoctorActions', path),
      `${path}.availableDoctorActions`,
      (v, p) => expectEnum(v, p, CANONICAL_DOCTOR_ACTIONS),
    ),
  };
}

function decodeDoctorStepResult(value: unknown, path: string): ConsoleDoctorStepResult {
  const rec = expectRecord(value, path);
  return {
    name: expectNonEmptyString(requireField(rec, 'name', path), `${path}.name`),
    status: expectEnum(requireField(rec, 'status', path), `${path}.status`, DOCTOR_RECEIPT_STATUSES),
    reasonCode: expectNonEmptyString(requireField(rec, 'reasonCode', path), `${path}.reasonCode`),
    detail: expectNonEmptyString(requireField(rec, 'detail', path), `${path}.detail`),
  };
}

export function decodeConsoleDoctorReceiptResponse(
  value: unknown,
  path = 'diagnostics.doctorReceipt',
): ConsoleDoctorReceiptResponse {
  const rec = expectRecord(value, path);
  return {
    receiptId: expectNonEmptyString(requireField(rec, 'receiptId', path), `${path}.receiptId`),
    action: expectEnum(
      requireField(rec, 'action', path),
      `${path}.action`,
      CANONICAL_DOCTOR_ACTIONS,
    ),
    idempotent: expectBoolean(requireField(rec, 'idempotent', path), `${path}.idempotent`),
    status: expectEnum(requireField(rec, 'status', path), `${path}.status`, DOCTOR_RECEIPT_STATUSES),
    subsystem:
      expectOptionalField(rec, 'subsystem', path, (v, p) =>
        expectNullable(v, p, (sv, sp) => expectEnum(sv, sp, SUBSYSTEM_IDS)),
      ) ?? null,
    beforeStatus:
      expectOptionalField(rec, 'beforeStatus', path, (v, p) =>
        expectNullable(v, p, (hv, hp) => expectEnum(hv, hp, SUBSYSTEM_HEALTH_STATES)),
      ) ?? null,
    afterStatus:
      expectOptionalField(rec, 'afterStatus', path, (v, p) =>
        expectNullable(v, p, (hv, hp) => expectEnum(hv, hp, SUBSYSTEM_HEALTH_STATES)),
      ) ?? null,
    summary: expectNonEmptyString(requireField(rec, 'summary', path), `${path}.summary`),
    executedAtMs: expectInteger(requireField(rec, 'executedAtMs', path), `${path}.executedAtMs`, {
      min: 0,
    }),
    steps: decodeArray(requireField(rec, 'steps', path), `${path}.steps`, decodeDoctorStepResult),
    recommendedCommands: decodeArray(
      requireField(rec, 'recommendedCommands', path),
      `${path}.recommendedCommands`,
      expectString,
    ),
  };
}

function decodeAutopilotQuestion(value: unknown, path: string): AutopilotCoverageQuestion {
  const rec = expectRecord(value, path);
  return {
    axis: expectEnum(requireField(rec, 'axis', path), `${path}.axis`, AUTOPILOT_COVERAGE_AXES),
    prompt: expectNonEmptyString(requireField(rec, 'prompt', path), `${path}.prompt`),
    suggestedOptions: decodeArray(
      requireField(rec, 'suggestedOptions', path),
      `${path}.suggestedOptions`,
      expectNonEmptyString,
    ),
  };
}

function decodeCompiledCriterion(value: unknown, path: string): DagRunAcceptanceCriterionInput {
  const rec = expectRecord(value, path);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    text: expectNonEmptyString(requireField(rec, 'text', path), `${path}.text`),
  };
}

export function decodeAutopilotPreflightCoverageResponse(
  value: unknown,
  path = 'diagnostics.autopilotPreflight',
): AutopilotPreflightCoverageResponse {
  const rec = expectRecord(value, path);
  const status = expectEnum(
    requireField(rec, 'status', path),
    `${path}.status`,
    AUTOPILOT_COVERAGE_STATUSES,
  );
  const readyToLaunch = expectBoolean(
    requireField(rec, 'readyToLaunch', path),
    `${path}.readyToLaunch`,
  );
  const interviewQuestions = decodeArray(
    requireField(rec, 'interviewQuestions', path),
    `${path}.interviewQuestions`,
    decodeAutopilotQuestion,
  );
  if (status === 'needs_interview' && (readyToLaunch || interviewQuestions.length === 0)) {
    throw new WireDecodeError(
      path,
      'needs_interview status requires readyToLaunch=false and >=1 interviewQuestions',
    );
  }
  return {
    status,
    readyToLaunch,
    coveredAxes: decodeArray(requireField(rec, 'coveredAxes', path), `${path}.coveredAxes`, (v, p) =>
      expectEnum(v, p, AUTOPILOT_COVERAGE_AXES),
    ),
    missingAxes: decodeArray(requireField(rec, 'missingAxes', path), `${path}.missingAxes`, (v, p) =>
      expectEnum(v, p, AUTOPILOT_COVERAGE_AXES),
    ),
    interviewQuestions,
    compiledAcceptanceCriteria: decodeArray(
      requireField(rec, 'compiledAcceptanceCriteria', path),
      `${path}.compiledAcceptanceCriteria`,
      decodeCompiledCriterion,
    ),
    taskLane:
      expectOptionalField(rec, 'taskLane', path, (v, p) =>
        expectNullable(v, p, (lv, lp) => expectEnum(lv, lp, TASK_LANES)),
      ) ?? null,
  };
}

function decodeMemoryProvenance(value: unknown, path: string): MemoryProvenance {
  const rec = expectRecord(value, path);
  const eventSeqStart = expectInteger(
    requireField(rec, 'eventSeqStart', path),
    `${path}.eventSeqStart`,
    { min: 1 },
  );
  const eventSeqEnd = expectInteger(requireField(rec, 'eventSeqEnd', path), `${path}.eventSeqEnd`, {
    min: 1,
  });
  if (eventSeqEnd < eventSeqStart) {
    throw new WireDecodeError(`${path}.eventSeqEnd`, 'eventSeqEnd must be >= eventSeqStart');
  }
  return {
    dagRunId: parseIdWithError(
      parseDagRunId,
      expectNonEmptyString(requireField(rec, 'dagRunId', path), `${path}.dagRunId`),
      `${path}.dagRunId`,
    ),
    workspaceId: parseIdWithError(
      parseWorkspaceId,
      expectNonEmptyString(requireField(rec, 'workspaceId', path), `${path}.workspaceId`),
      `${path}.workspaceId`,
    ),
    convergedCommitOid: expectNonEmptyString(
      requireField(rec, 'convergedCommitOid', path),
      `${path}.convergedCommitOid`,
    ),
    eventSeqStart,
    eventSeqEnd,
    verificationReceiptSha256: expectNonEmptyString(
      requireField(rec, 'verificationReceiptSha256', path),
      `${path}.verificationReceiptSha256`,
    ),
  };
}

function decodeDeferredMemoryDecisionItem(
  value: unknown,
  path: string,
): DeferredMemoryDecisionItem {
  const rec = expectRecord(value, path);
  return {
    decisionId: expectNonEmptyString(requireField(rec, 'decisionId', path), `${path}.decisionId`),
    dagRunId: parseIdWithError(
      parseDagRunId,
      expectNonEmptyString(requireField(rec, 'dagRunId', path), `${path}.dagRunId`),
      `${path}.dagRunId`,
    ),
    workspaceId: parseIdWithError(
      parseWorkspaceId,
      expectNonEmptyString(requireField(rec, 'workspaceId', path), `${path}.workspaceId`),
      `${path}.workspaceId`,
    ),
    candidateSlug: expectNonEmptyString(
      requireField(rec, 'candidateSlug', path),
      `${path}.candidateSlug`,
    ),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    targetPath: expectNonEmptyString(requireField(rec, 'targetPath', path), `${path}.targetPath`),
    tags: decodeArray(requireField(rec, 'tags', path), `${path}.tags`, expectString),
    markdownBody: expectNonEmptyString(
      requireField(rec, 'markdownBody', path),
      `${path}.markdownBody`,
    ),
    rationale: expectNonEmptyString(requireField(rec, 'rationale', path), `${path}.rationale`),
    idempotencyKey: expectNonEmptyString(
      requireField(rec, 'idempotencyKey', path),
      `${path}.idempotencyKey`,
    ),
    provenance: decodeMemoryProvenance(
      requireField(rec, 'provenance', path),
      `${path}.provenance`,
    ),
    eventSeqRange: expectNonEmptyString(
      requireField(rec, 'eventSeqRange', path),
      `${path}.eventSeqRange`,
    ),
    status: expectEnum(requireField(rec, 'status', path), `${path}.status`, MEMORY_STATUSES),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
  };
}

export function decodePendingMemoryAdmissionsResponse(
  value: unknown,
  path = 'diagnostics.pendingMemoryAdmissions',
): PendingMemoryAdmissionsResponse {
  const rec = expectRecord(value, path);
  return {
    items: decodeArray(
      requireField(rec, 'items', path),
      `${path}.items`,
      decodeDeferredMemoryDecisionItem,
    ),
  };
}

function decodeAlexandriaAdrReceipt(value: unknown, path: string): DiscussionAdrReceipt {
  const rec = expectRecord(value, path);
  return {
    noteId: expectNonEmptyString(requireField(rec, 'noteId', path), `${path}.noteId`),
    path: expectNonEmptyString(requireField(rec, 'path', path), `${path}.path`),
    contentHash: expectNonEmptyString(
      requireField(rec, 'contentHash', path),
      `${path}.contentHash`,
    ),
    wikilink: expectString(requireField(rec, 'wikilink', path), `${path}.wikilink`),
    savedAtMs: expectInteger(requireField(rec, 'savedAtMs', path), `${path}.savedAtMs`, { min: 0 }),
  };
}

export function decodeDagMemoryAdmissionReceipt(
  value: unknown,
  path = 'diagnostics.memoryAdmissionReceipt',
): DagMemoryAdmissionReceipt {
  const rec = expectRecord(value, path);
  return {
    candidateSlug: expectNonEmptyString(
      requireField(rec, 'candidateSlug', path),
      `${path}.candidateSlug`,
    ),
    disposition: expectEnum(
      requireField(rec, 'disposition', path),
      `${path}.disposition`,
      MEMORY_DISPOSITIONS,
    ),
    idempotencyKey: expectNonEmptyString(
      requireField(rec, 'idempotencyKey', path),
      `${path}.idempotencyKey`,
    ),
    rationale: expectNonEmptyString(requireField(rec, 'rationale', path), `${path}.rationale`),
    provenance: decodeMemoryProvenance(
      requireField(rec, 'provenance', path),
      `${path}.provenance`,
    ),
    eventSeqRange: expectNonEmptyString(
      requireField(rec, 'eventSeqRange', path),
      `${path}.eventSeqRange`,
    ),
    alexandriaReceipt:
      expectOptionalField(rec, 'alexandriaReceipt', path, (v, p) =>
        expectNullable(v, p, decodeAlexandriaAdrReceipt),
      ) ?? null,
    deferredDecisionId:
      expectOptionalField(rec, 'deferredDecisionId', path, (v, p) =>
        expectNullable(v, p, expectNonEmptyString),
      ) ?? null,
    deferredStatus:
      expectOptionalField(rec, 'deferredStatus', path, (v, p) =>
        expectNullable(v, p, (sv, sp) => expectEnum(sv, sp, MEMORY_STATUSES)),
      ) ?? null,
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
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
  const transport = expectEnum(
    requireField(rec, 'transport', path),
    `${path}.transport`,
    MCP_TRANSPORTS,
  );
  const command =
    expectOptionalField(rec, 'command', path, (v, p) => expectNullable(v, p, expectString)) ?? null;
  const url =
    expectOptionalField(rec, 'url', path, (v, p) => expectNullable(v, p, expectString)) ?? null;
  if (transport === 'stdio' && (command === null || command.trim().length === 0)) {
    throw new WireDecodeError(`${path}.command`, 'stdio MCP server requires command');
  }
  if (transport === 'streamable_http' && (url === null || url.trim().length === 0)) {
    throw new WireDecodeError(`${path}.url`, 'streamable_http MCP server requires url');
  }
  return {
    serverId: expectNonEmptyString(requireField(rec, 'serverId', path), `${path}.serverId`),
    displayName: expectNonEmptyString(
      requireField(rec, 'displayName', path),
      `${path}.displayName`,
    ),
    transport,
    command,
    args: decodeArray(requireField(rec, 'args', path), `${path}.args`, expectString),
    url,
    envKeys: decodeArray(requireField(rec, 'envKeys', path), `${path}.envKeys`, assertCleanEnvKeyName),
    accessClass: expectEnum(
      requireField(rec, 'accessClass', path),
      `${path}.accessClass`,
      MCP_ACCESS_CLASSES,
    ),
    scope:
      expectOptionalField(rec, 'scope', path, (v, p) => expectEnum(v, p, MCP_SCOPES)) ?? 'global',
    workspaceIds:
      expectOptionalField(rec, 'workspaceIds', path, (v, p) =>
        decodeArray(v, p, expectNonEmptyString),
      ) ?? [],
    enabled: expectBoolean(requireField(rec, 'enabled', path), `${path}.enabled`),
    pinnedTools:
      expectOptionalField(rec, 'pinnedTools', path, (v, p) =>
        decodeArray(v, p, decodeMcpPinnedTool),
      ) ?? [],
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
  };
}

function decodeMcpPinnedTool(value: unknown, path: string): McpPinnedTool {
  const rec = expectRecord(value, path);
  const toolName = expectNonEmptyString(requireField(rec, 'toolName', path), `${path}.toolName`).trim();
  if (toolName.length === 0) {
    throw new WireDecodeError(`${path}.toolName`, 'expected non-empty tool name');
  }
  const inputSchemaHash = expectString(
    requireField(rec, 'inputSchemaHash', path),
    `${path}.inputSchemaHash`,
  );
  if (!/^[0-9a-f]{64}$/.test(inputSchemaHash)) {
    throw new WireDecodeError(`${path}.inputSchemaHash`, 'expected lowercase SHA-256');
  }
  return {
    toolName,
    inputSchemaHash,
    access: expectEnum(requireField(rec, 'access', path), `${path}.access`, ['READ', 'WRITE'] as const),
  };
}

export function decodeConsoleMcpRegistryResponse(
  value: unknown,
  path = 'diagnostics.mcpRegistry',
): ConsoleMcpRegistryResponse {
  const rec = expectRecord(value, path);
  const hasRunnerSyncStatus = Object.hasOwn(rec, 'runnerSyncStatus');
  const hasRunnerSyncSnapshotHash = Object.hasOwn(rec, 'runnerSyncSnapshotHash');
  if (hasRunnerSyncStatus !== hasRunnerSyncSnapshotHash) {
    throw new WireDecodeError(path, 'Runner sync fields must be present together');
  }
  const runnerSyncStatus = hasRunnerSyncStatus
    ? expectEnum(
        requireField(rec, 'runnerSyncStatus', path),
        `${path}.runnerSyncStatus`,
        ['not_checked', 'applied', 'pending'] as const,
      )
    : 'not_checked';
  const runnerSyncSnapshotHash = hasRunnerSyncSnapshotHash
    ? expectNullable(
        requireField(rec, 'runnerSyncSnapshotHash', path),
        `${path}.runnerSyncSnapshotHash`,
        expectNonEmptyString,
      )
    : null;
  if (
    (runnerSyncStatus === 'not_checked' && runnerSyncSnapshotHash !== null) ||
    (runnerSyncStatus === 'applied' && runnerSyncSnapshotHash === null)
  ) {
    throw new WireDecodeError(path, 'Runner sync status and snapshot hash disagree');
  }
  return {
    servers: decodeArray(requireField(rec, 'servers', path), `${path}.servers`, decodeMcpServerItem),
    catalogProfileHash: expectNonEmptyString(
      requireField(rec, 'catalogProfileHash', path),
      `${path}.catalogProfileHash`,
    ),
    runnerSyncStatus,
    runnerSyncSnapshotHash,
    discoveredCandidates:
      expectOptionalField(rec, 'discoveredCandidates', path, (v, p) =>
        decodeArray(v, p, decodeDiscoveredMcpCandidateItem),
      ) ?? [],
  };
}

export function decodeConsoleMcpRegistryProbeResponse(
  value: unknown,
  path = 'diagnostics.mcpRegistryProbe',
): ConsoleMcpRegistryProbeResponse {
  const rec = expectRecord(value, path);
  const status = expectEnum(
    requireField(rec, 'status', path),
    `${path}.status`,
    MCP_REGISTRY_PROBE_STATUSES,
  );
  const toolsCount = expectNullable(
    requireField(rec, 'toolsCount', path),
    `${path}.toolsCount`,
    (inner, innerPath) => expectInteger(inner, innerPath, { min: 0 }),
  );
  if ((status === 'ready') !== (toolsCount !== null)) {
    throw new WireDecodeError(path, 'tool count does not match initialization status');
  }
  return {
    serverId: expectNonEmptyString(requireField(rec, 'serverId', path), `${path}.serverId`),
    status,
    toolsCount,
  };
}

export function decodeResolveMcpRoleMountResponse(
  value: unknown,
  path = 'diagnostics.mcpRoleMount',
): ResolveMcpRoleMountResponse {
  const rec = expectRecord(value, path);
  return {
    role: expectEnum(requireField(rec, 'role', path), `${path}.role`, MCP_ROLE_TARGETS),
    workspaceId:
      expectOptionalField(rec, 'workspaceId', path, (v, p) =>
        expectNullable(v, p, expectNonEmptyString),
      ) ?? null,
    readOnlyEnforced: expectBoolean(
      requireField(rec, 'readOnlyEnforced', path),
      `${path}.readOnlyEnforced`,
    ),
    mountedServers: decodeArray(
      requireField(rec, 'mountedServers', path),
      `${path}.mountedServers`,
      decodeMcpServerItem,
    ),
    outOfScopeServerIds:
      expectOptionalField(rec, 'outOfScopeServerIds', path, (v, p) =>
        decodeArray(v, p, expectString),
      ) ?? [],
    excludedServerIds: decodeArray(
      requireField(rec, 'excludedServerIds', path),
      `${path}.excludedServerIds`,
      expectString,
    ),
    mcpProfileHash: expectNonEmptyString(
      requireField(rec, 'mcpProfileHash', path),
      `${path}.mcpProfileHash`,
    ),
  };
}

function decodeDiscoveredMcpCandidateItem(value: unknown, path: string): DiscoveredMcpCandidateItem {
  const rec = expectRecord(value, path);
  return {
    serverId: expectNonEmptyString(requireField(rec, 'serverId', path), `${path}.serverId`),
    displayName: expectNonEmptyString(
      requireField(rec, 'displayName', path),
      `${path}.displayName`,
    ),
    source: expectEnum(requireField(rec, 'source', path), `${path}.source`, MCP_DISCOVERY_SOURCES),
    sourcePath: expectString(requireField(rec, 'sourcePath', path), `${path}.sourcePath`),
    transport: expectEnum(
      requireField(rec, 'transport', path),
      `${path}.transport`,
      MCP_TRANSPORTS,
    ),
    command:
      expectOptionalField(rec, 'command', path, (v, p) => expectNullable(v, p, expectString)) ??
      null,
    args: decodeArray(requireField(rec, 'args', path), `${path}.args`, expectString),
    url: expectOptionalField(rec, 'url', path, (v, p) => expectNullable(v, p, expectString)) ?? null,
    envKeys: decodeArray(requireField(rec, 'envKeys', path), `${path}.envKeys`, assertCleanEnvKeyName),
    suggestedAccessClass: expectEnum(
      requireField(rec, 'suggestedAccessClass', path),
      `${path}.suggestedAccessClass`,
      MCP_ACCESS_CLASSES,
    ),
    suggestedScope: expectEnum(
      requireField(rec, 'suggestedScope', path),
      `${path}.suggestedScope`,
      MCP_SCOPES,
    ),
    suggestedWorkspaceIds: decodeArray(
      requireField(rec, 'suggestedWorkspaceIds', path),
      `${path}.suggestedWorkspaceIds`,
      expectNonEmptyString,
    ),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    alreadyRegistered: expectBoolean(
      requireField(rec, 'alreadyRegistered', path),
      `${path}.alreadyRegistered`,
    ),
    importable: expectBoolean(requireField(rec, 'importable', path), `${path}.importable`),
    unimportableReason:
      expectOptionalField(rec, 'unimportableReason', path, (v, p) =>
        expectNullable(v, p, expectString),
      ) ?? null,
  };
}

export function decodeDiscoveredMcpCandidatesResponse(
  value: unknown,
  path = 'diagnostics.mcpDiscovery',
): DiscoveredMcpCandidatesResponse {
  const rec = expectRecord(value, path);
  return {
    candidates: decodeArray(
      requireField(rec, 'candidates', path),
      `${path}.candidates`,
      decodeDiscoveredMcpCandidateItem,
    ),
  };
}
