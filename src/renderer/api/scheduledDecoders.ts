import {
  WireDecodeError,
  decodeArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNullable,
  expectRecord,
  expectString,
  hasOwnField,
  requireField,
} from '../../shared/decode';
import {
  parseLocationId,
  parseLocationRevision,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../shared/ids';
import { decodeDagSettlementMode } from './dagRunEscalationDecoders';
import {
  decodeDiscussionRound1Mode,
  decodeOptionalExtraSeatFields,
} from './discussionCatalogDecoders';
import { normalizeFiveFieldCronExpression } from './scheduledCronHelpers';
import type {
  CreateDiscussionSessionRequest,
  ConsoleChatRequest,
  DiscussionModelsSpec,
  DiscussionScheduleHandoffResponse,
  DiscussionSeatSpec,
  ForgeWorkspaceScope,
  ScheduleApprovalState,
  ScheduleCreatorKind,
  ScheduleLivenessProjection,
  ScheduleOnParkedPolicy,
  ScheduledAction,
  ScheduledOccurrence,
  ScheduledOccurrenceStatus,
  ScheduledPendingRun,
  ScheduledPendingRunsResponse,
  ScheduledDagConfig,
  ScheduledTrigger,
  ScheduledJobItem,
  SchedulesResponse,
} from './types';

const TRIGGER_KINDS = ['once', 'cron'] as const;
const ACTION_KINDS = ['chat', 'discussion', 'dag'] as const;
const CREATOR_KINDS: readonly ScheduleCreatorKind[] = ['user', 'agent_mcp', 'discussion_handoff'];
const ON_PARKED_POLICIES: readonly ScheduleOnParkedPolicy[] = [
  'skip',
  'continue',
  'safe_mode_tick',
];
const APPROVAL_STATES: readonly ScheduleApprovalState[] = [
  'approved',
  'pending_ceo_approval',
  'rejected',
];
const OCCURRENCE_STATUSES: readonly ScheduledOccurrenceStatus[] = [
  'waiting_executor',
  'skipped',
  'blocked',
  'dispatching',
  'run_created',
  'running',
  'completed',
  'failed',
  'parked',
  'dispatch_unknown',
];
const CHAT_APPROVAL_MODES = ['read-only', 'workspace-write', 'full-access'] as const;
const DISCUSSION_PROVIDERS: readonly ('codex' | 'agy' | 'claude')[] = ['codex', 'agy', 'claude'];
const DAG_ROLES = [
  'COORDINATOR',
  'RESEARCHER',
  'WORKER',
  'REVIEWER',
  'VERIFIER',
  'SYNTHESIZER',
  'LEADER_CANDIDATE',
] as const;
const DAG_SELECTION_MODES = ['auto', 'manual'] as const;
const DAG_APPROVAL_MODES = ['ask_for_approval', 'approve_for_me', 'full_access'] as const;

function readAlias<T>(
  rec: Record<string, unknown>,
  snake: string,
  camel: string,
  path: string,
  decode: (value: unknown, fieldPath: string) => T,
): T {
  const key = Object.hasOwn(rec, snake) ? snake : camel;
  return decode(requireField(rec, key, path), `${path}.${key}`);
}

function readNullableAlias<T>(
  rec: Record<string, unknown>,
  snake: string,
  camel: string,
  path: string,
  decode: (value: unknown, fieldPath: string) => T,
): T | null {
  return readAlias(rec, snake, camel, path, (value, fieldPath) =>
    expectNullable(value, fieldPath, decode),
  );
}

function readOptionalAlias<T>(
  rec: Record<string, unknown>,
  snake: string,
  camel: string,
  path: string,
  fallback: T,
  decode: (value: unknown, fieldPath: string) => T,
): T {
  const key = hasOwnField(rec, snake) ? snake : hasOwnField(rec, camel) ? camel : null;
  if (key === null || rec[key] === undefined) {
    return fallback;
  }
  return decode(rec[key], `${path}.${key}`);
}

function readOptionalNullableAlias<T>(
  rec: Record<string, unknown>,
  snake: string,
  camel: string,
  path: string,
  decode: (value: unknown, fieldPath: string) => T,
): T | null {
  return readOptionalAlias(rec, snake, camel, path, null, (value, fieldPath) =>
    expectNullable(value, fieldPath, decode),
  );
}

function decodeTrigger(value: unknown, path: string): ScheduledTrigger {
  const rec = expectRecord(value, path);
  const kind = expectEnum(requireField(rec, 'kind', path), `${path}.kind`, TRIGGER_KINDS);
  const timezone = expectString(requireField(rec, 'timezone', path), `${path}.timezone`);
  if (kind === 'once') {
    return {
      kind,
      runAtMs: readAlias(rec, 'run_at_ms', 'runAtMs', path, expectInteger),
      timezone,
    };
  }
  return {
    kind,
    cronExpression: readAlias(rec, 'cron_expression', 'cronExpression', path, expectString),
    timezone,
  };
}

function decodeOccurrence(value: unknown, path: string): ScheduledOccurrence {
  const rec = expectRecord(value, path);
  return {
    occurrenceId: readAlias(rec, 'occurrence_id', 'occurrenceId', path, expectString),
    scheduleId: readAlias(rec, 'schedule_id', 'scheduleId', path, expectString),
    status: expectEnum(
      requireField(rec, 'status', path),
      `${path}.status`,
      OCCURRENCE_STATUSES,
    ),
    dueAtMs: readAlias(rec, 'due_at_ms', 'dueAtMs', path, expectInteger),
    updatedAtMs: readAlias(rec, 'updated_at_ms', 'updatedAtMs', path, expectInteger),
    executionKind: expectEnum(
      readAlias(rec, 'execution_kind', 'executionKind', path, expectString),
      `${path}.execution_kind`,
      ACTION_KINDS,
    ),
    executionId: readNullableAlias(rec, 'execution_id', 'executionId', path, expectString),
    error: readNullableAlias(rec, 'error', 'error', path, expectString),
    resultSummary: readOptionalNullableAlias(
      rec,
      'result_summary',
      'resultSummary',
      path,
      expectString,
    ),
  };
}

/** A native Organization target always names its team; `organization_id` alone is a malformed schedule. */
function decodeScheduleTeamTarget(
  rec: Record<string, unknown>,
  path: string,
): Pick<ScheduledJobItem, 'teamId' | 'teamName' | 'organizationId'> {
  const teamId = readOptionalNullableAlias(rec, 'team_id', 'teamId', path, expectString);
  const organizationId = readOptionalNullableAlias(
    rec,
    'organization_id',
    'organizationId',
    path,
    expectString,
  );
  if (organizationId !== null && teamId === null) {
    throw new WireDecodeError(`${path}.organization_id`, 'requires team_id');
  }
  return {
    teamId,
    teamName: readOptionalNullableAlias(rec, 'team_name', 'teamName', path, expectString),
    organizationId,
  };
}

function readPresentAlias<T>(
  rec: Record<string, unknown>,
  snake: string,
  camel: string,
  path: string,
  decode: (value: unknown, fieldPath: string) => T,
): T | undefined {
  const key = hasOwnField(rec, snake) ? snake : hasOwnField(rec, camel) ? camel : null;
  if (key === null || rec[key] === undefined) {
    return undefined;
  }
  return decode(rec[key], `${path}.${key}`);
}

function expectNonNegativeInt(value: unknown, path: string): number {
  return expectInteger(value, path, { min: 0 });
}

function decodeScheduleLiveness(value: unknown, path: string): ScheduleLivenessProjection {
  const rec = expectRecord(value, path);
  const forcedFullAuditEveryK = readPresentAlias(
    rec,
    'forced_full_audit_every_k',
    'forcedFullAuditEveryK',
    path,
    (inner, innerPath) => expectNullable(inner, innerPath, expectNonNegativeInt),
  );
  const tier0TickCount = readPresentAlias(
    rec,
    'tier0_tick_count',
    'tier0TickCount',
    path,
    expectNonNegativeInt,
  );
  const tier0ScoutMissCount = readPresentAlias(
    rec,
    'tier0_scout_miss_count',
    'tier0ScoutMissCount',
    path,
    expectNonNegativeInt,
  );
  return {
    consecutiveFailures: readAlias(
      rec,
      'consecutive_failures',
      'consecutiveFailures',
      path,
      expectNonNegativeInt,
    ),
    consecutiveDegradedCount: readAlias(
      rec,
      'consecutive_degraded_count',
      'consecutiveDegradedCount',
      path,
      expectNonNegativeInt,
    ),
    maxConsecutiveFailures: readAlias(
      rec,
      'max_consecutive_failures',
      'maxConsecutiveFailures',
      path,
      expectNonNegativeInt,
    ),
    circuitOpenAtMs: readNullableAlias(
      rec,
      'circuit_open_at_ms',
      'circuitOpenAtMs',
      path,
      expectNonNegativeInt,
    ),
    lastHealthyAtMs: readNullableAlias(
      rec,
      'last_healthy_at_ms',
      'lastHealthyAtMs',
      path,
      expectNonNegativeInt,
    ),
    deadmanAlertedAtMs: readNullableAlias(
      rec,
      'deadman_alerted_at_ms',
      'deadmanAlertedAtMs',
      path,
      expectNonNegativeInt,
    ),
    ...(forcedFullAuditEveryK !== undefined ? { forcedFullAuditEveryK } : {}),
    ...(tier0TickCount !== undefined ? { tier0TickCount } : {}),
    ...(tier0ScoutMissCount !== undefined ? { tier0ScoutMissCount } : {}),
  };
}

function decodeOptionalScheduleLivenessFields(
  rec: Record<string, unknown>,
  path: string,
): Partial<
  Pick<
    ScheduledJobItem,
    'onParked' | 'maxTickDurationSeconds' | 'maxConsecutiveFailures' | 'liveness'
  >
> {
  const onParked = readPresentAlias(rec, 'on_parked', 'onParked', path, (inner, innerPath) =>
    expectEnum(inner, innerPath, ON_PARKED_POLICIES),
  );
  const maxTickDurationSeconds = readPresentAlias(
    rec,
    'max_tick_duration_seconds',
    'maxTickDurationSeconds',
    path,
    (inner, innerPath) => expectNullable(inner, innerPath, expectNonNegativeInt),
  );
  const maxConsecutiveFailures = readPresentAlias(
    rec,
    'max_consecutive_failures',
    'maxConsecutiveFailures',
    path,
    (inner, innerPath) => expectNullable(inner, innerPath, expectNonNegativeInt),
  );
  const liveness = readPresentAlias(rec, 'liveness', 'liveness', path, (inner, innerPath) =>
    expectNullable(inner, innerPath, decodeScheduleLiveness),
  );
  return {
    ...(onParked !== undefined ? { onParked } : {}),
    ...(maxTickDurationSeconds !== undefined ? { maxTickDurationSeconds } : {}),
    ...(maxConsecutiveFailures !== undefined ? { maxConsecutiveFailures } : {}),
    ...(liveness !== undefined ? { liveness } : {}),
  };
}

function decodeScheduledJob(value: unknown, path: string): ScheduledJobItem {
  const rec = expectRecord(value, path);
  const trigger = readNullableAlias(rec, 'trigger', 'trigger', path, decodeTrigger);
  const action = readNullableAlias(rec, 'action', 'action', path, decodeAction);
  const createdAtMs = readAlias(rec, 'created_at_ms', 'createdAtMs', path, expectInteger);
  const lastOccurrence = readNullableAlias(
    rec,
    'last_occurrence',
    'lastOccurrence',
    path,
    decodeOccurrence,
  );
  const fallbackRecent = lastOccurrence !== null ? [lastOccurrence] : [];
  return {
    scheduleId: readAlias(rec, 'schedule_id', 'scheduleId', path, expectString),
    title: expectString(requireField(rec, 'title', path), `${path}.title`),
    workspaceId: readNullableAlias(rec, 'workspace_id', 'workspaceId', path, expectString),
    workspaceName: readAlias(rec, 'workspace_name', 'workspaceName', path, expectString),
    promptText: readAlias(rec, 'prompt_text', 'promptText', path, expectString),
    cronExpression: readAlias(rec, 'cron_expression', 'cronExpression', path, expectString),
    frequencyLabel: readAlias(rec, 'frequency_label', 'frequencyLabel', path, expectString),
    skillPackageId: readNullableAlias(
      rec,
      'skill_package_id',
      'skillPackageId',
      path,
      expectString,
    ),
    enabled: expectBoolean(requireField(rec, 'enabled', path), `${path}.enabled`),
    lastRunAtMs: readNullableAlias(rec, 'last_run_at_ms', 'lastRunAtMs', path, expectInteger),
    lastRunStatus: readNullableAlias(rec, 'last_run_status', 'lastRunStatus', path, expectString),
    createdAtMs,
    updatedAtMs: readOptionalAlias(
      rec,
      'updated_at_ms',
      'updatedAtMs',
      path,
      createdAtMs,
      expectInteger,
    ),
    ...decodeScheduleTeamTarget(rec, path),
    organizerProfileId: readOptionalNullableAlias(
      rec,
      'organizer_profile_id',
      'organizerProfileId',
      path,
      expectString,
    ),
    organizerName: readOptionalNullableAlias(
      rec,
      'organizer_name',
      'organizerName',
      path,
      expectString,
    ),
    organizerRole: readOptionalNullableAlias(
      rec,
      'organizer_role',
      'organizerRole',
      path,
      expectString,
    ),
    createdByKind: readOptionalAlias(
      rec,
      'created_by_kind',
      'createdByKind',
      path,
      'user',
      (inner, innerPath) => expectEnum(inner, innerPath, CREATOR_KINDS),
    ),
    sourceSessionId: readOptionalNullableAlias(
      rec,
      'source_session_id',
      'sourceSessionId',
      path,
      expectString,
    ),
    approvalState: readOptionalAlias(
      rec,
      'approval_state',
      'approvalState',
      path,
      'approved',
      (inner, innerPath) => expectEnum(inner, innerPath, APPROVAL_STATES),
    ),
    escalationReason: readOptionalNullableAlias(
      rec,
      'escalation_reason',
      'escalationReason',
      path,
      expectString,
    ),
    injectPriorSummary: readOptionalAlias(
      rec,
      'inject_prior_summary',
      'injectPriorSummary',
      path,
      true,
      expectBoolean,
    ),
    trigger,
    action,
    nextRunAtMs: readNullableAlias(rec, 'next_run_at_ms', 'nextRunAtMs', path, expectInteger),
    lastOccurrence,
    recentOccurrences: readOptionalAlias(
      rec,
      'recent_occurrences',
      'recentOccurrences',
      path,
      fallbackRecent,
      (inner, innerPath) => decodeArray(inner, innerPath, decodeOccurrence),
    ),
    ...decodeOptionalScheduleLivenessFields(rec, path),
  };
}

function decodeChatRequest(value: unknown, path: string): ConsoleChatRequest {
  const rec = expectRecord(value, path);
  const workspacePath = readNullableAlias(
    rec,
    'workspace_path',
    'workspacePath',
    path,
    expectString,
  );
  const enableWebSearch = readAlias(
    rec,
    'enable_web_search',
    'enableWebSearch',
    path,
    expectBoolean,
  );
  const approvalValue = Object.hasOwn(rec, 'approval_mode') ? rec.approval_mode : rec.approvalMode;
  const approval = expectEnum(approvalValue, `${path}.approval_mode`, CHAT_APPROVAL_MODES);
  return {
    threadId: readAlias(rec, 'thread_id', 'threadId', path, expectString),
    workspaceId: readNullableAlias(rec, 'workspace_id', 'workspaceId', path, expectString),
    workspaceName: readAlias(rec, 'workspace_name', 'workspaceName', path, expectString),
    ...(workspacePath !== null ? { workspacePath } : {}),
    message: expectString(requireField(rec, 'message', path), `${path}.message`),
    modelId: readAlias(rec, 'model_id', 'modelId', path, expectString),
    provider: expectString(requireField(rec, 'provider', path), `${path}.provider`),
    effect: expectString(requireField(rec, 'effect', path), `${path}.effect`),
    fastMode: readAlias(rec, 'fast_mode', 'fastMode', path, expectBoolean),
    enableWebSearch,
    attachedSkills: decodeArray(
      readAlias(rec, 'attached_skills', 'attachedSkills', path, (inner) => inner),
      `${path}.attachedSkills`,
      expectString,
    ),
    approval_mode: approval,
  };
}

function decodeDiscussionSeat(value: unknown, path: string): DiscussionSeatSpec {
  const rec = expectRecord(value, path);
  const assistantCountValue = rec.assistantCount ?? rec.assistant_count;
  const assistantValue = rec.assistant;
  const assistant = assistantValue === null || assistantValue === undefined
    ? assistantValue
    : (() => {
        const inner = expectRecord(assistantValue, `${path}.assistant`);
        return {
          id: expectString(requireField(inner, 'id', `${path}.assistant`), `${path}.assistant.id`),
          label: expectNullable(
            requireField(inner, 'label', `${path}.assistant`),
            `${path}.assistant.label`,
            expectString,
          ),
          provider: expectEnum(
            requireField(inner, 'provider', `${path}.assistant`),
            `${path}.assistant.provider`,
            DISCUSSION_PROVIDERS,
          ),
          modelId: readAlias(inner, 'model_id', 'modelId', `${path}.assistant`, expectString),
          effect: expectString(
            requireField(inner, 'effect', `${path}.assistant`),
            `${path}.assistant.effect`,
          ),
        };
      })();
  return {
    id: expectString(requireField(rec, 'id', path), `${path}.id`),
    label: expectNullable(requireField(rec, 'label', path), `${path}.label`, expectString),
    provider: expectEnum(requireField(rec, 'provider', path), `${path}.provider`, DISCUSSION_PROVIDERS),
    modelId: readAlias(rec, 'model_id', 'modelId', path, expectString),
    effect: expectString(requireField(rec, 'effect', path), `${path}.effect`),
    ...(assistantCountValue !== undefined
      ? { assistantCount: expectInteger(assistantCountValue, `${path}.assistantCount`, { min: 0, max: 3 }) }
      : {}),
    ...(assistant !== undefined ? { assistant } : {}),
  };
}

function decodeDiscussionModels(value: unknown, path: string): DiscussionModelsSpec {
  const rec = expectRecord(value, path);
  return {
    a: decodeDiscussionSeat(requireField(rec, 'a', path), `${path}.a`),
    moderator: decodeDiscussionSeat(requireField(rec, 'moderator', path), `${path}.moderator`),
    b: decodeDiscussionSeat(requireField(rec, 'b', path), `${path}.b`),
    ...decodeOptionalExtraSeatFields(rec, path, decodeDiscussionSeat, true),
  };
}

function decodeDiscussionRequest(value: unknown, path: string): CreateDiscussionSessionRequest {
  const rec = expectRecord(value, path);
  const round1Mode = readNullableAlias(rec, 'round1_mode', 'round1Mode', path, decodeDiscussionRound1Mode);
  return {
    requestId: readNullableAlias(rec, 'request_id', 'requestId', path, expectString),
    goal: expectString(requireField(rec, 'goal', path), `${path}.goal`),
    presetId: readNullableAlias(rec, 'preset_id', 'presetId', path, expectString),
    maxRounds: readNullableAlias(rec, 'max_rounds', 'maxRounds', path, expectInteger),
    models: decodeDiscussionModels(requireField(rec, 'models', path), `${path}.models`),
    ...(round1Mode !== null ? { round1Mode } : {}),
    enableWebSearch: readAlias(rec, 'enable_web_search', 'enableWebSearch', path, expectBoolean),
    attachedSkills: decodeArray(
      readAlias(rec, 'attached_skills', 'attachedSkills', path, (inner) => inner),
      `${path}.attachedSkills`,
      expectString,
    ),
    workspaceId: readNullableAlias(rec, 'workspace_id', 'workspaceId', path, expectString),
    workspaceName: readNullableAlias(rec, 'workspace_name', 'workspaceName', path, expectString),
    workspacePath: readNullableAlias(rec, 'workspace_path', 'workspacePath', path, expectString),
  };
}

function decodeForgeScope(value: unknown, path: string): ForgeWorkspaceScope {
  const rec = expectRecord(value, path);
  const locator = expectRecord(requireField(rec, 'locator', path), `${path}.locator`);
  return {
    workspace_id: parseWorkspaceId(
      readAlias(rec, 'workspace_id', 'workspaceId', path, expectString),
      `${path}.workspace_id`,
    ),
    workspace_revision: parseWorkspaceRevision(
      readAlias(rec, 'workspace_revision', 'workspaceRevision', path, expectInteger),
      `${path}.workspace_revision`,
    ),
    locator: {
      location_id: parseLocationId(
        readAlias(locator, 'location_id', 'locationId', `${path}.locator`, expectString),
        `${path}.locator.location_id`,
      ),
      expected_revision: parseLocationRevision(
        readAlias(locator, 'expected_revision', 'expectedRevision', `${path}.locator`, expectInteger),
        `${path}.locator.expected_revision`,
      ),
      relative_root: readAlias(locator, 'relative_root', 'relativeRoot', `${path}.locator`, expectString),
    },
  };
}

function decodeDagAuthority(
  value: unknown,
  path: string,
): NonNullable<ScheduledDagConfig['authority']> {
  const authority = expectRecord(value, path);
  return {
    writer_lease_id: readAlias(
      authority,
      'writer_lease_id',
      'writerLeaseId',
      path,
      expectString,
    ),
    expected_lease_revision: readAlias(
      authority,
      'expected_lease_revision',
      'expectedLeaseRevision',
      path,
      (inner, innerPath) => expectInteger(inner, innerPath, { min: 1 }),
    ),
    participant_id: readAlias(
      authority,
      'participant_id',
      'participantId',
      path,
      expectString,
    ),
  };
}

function decodeDagConfig(value: unknown, path: string): ScheduledDagConfig {
  const rec = expectRecord(value, path);
  const authorityRaw = Object.hasOwn(rec, 'authority') ? rec.authority : null;
  const authority =
    authorityRaw === null || authorityRaw === undefined
      ? null
      : decodeDagAuthority(authorityRaw, `${path}.authority`);
  const slotsRaw = readAlias(rec, 'agent_slots', 'agentSlots', path, (inner) => inner);
  return {
    scope: decodeForgeScope(requireField(rec, 'scope', path), `${path}.scope`),
    authority,
    count: expectInteger(requireField(rec, 'count', path), `${path}.count`, { min: 1, max: 12 }),
    provider: expectEnum(requireField(rec, 'provider', path), `${path}.provider`, DISCUSSION_PROVIDERS),
    model_id: readAlias(rec, 'model_id', 'modelId', path, expectString),
    effect: expectString(requireField(rec, 'effect', path), `${path}.effect`),
    prompt: expectString(requireField(rec, 'prompt', path), `${path}.prompt`),
    approval_mode: readNullableAlias(
      rec,
      'approval_mode',
      'approvalMode',
      path,
      (inner, innerPath) => expectEnum(inner, innerPath, DAG_APPROVAL_MODES),
    ),
    agent_slots: decodeArray(slotsRaw, `${path}.agent_slots`, (inner, innerPath) => {
      const slot = expectRecord(inner, innerPath);
      return {
        slotIndex: readAlias(slot, 'slot_index', 'slotIndex', innerPath, expectInteger),
        rosterName: readAlias(slot, 'roster_name', 'rosterName', innerPath, expectString),
        role: expectEnum(requireField(slot, 'role', innerPath), `${innerPath}.role`, DAG_ROLES),
        provider: expectEnum(
          requireField(slot, 'provider', innerPath),
          `${innerPath}.provider`,
          DISCUSSION_PROVIDERS,
        ),
        modelId: readAlias(slot, 'model_id', 'modelId', innerPath, expectString),
        effect: expectString(requireField(slot, 'effect', innerPath), `${innerPath}.effect`),
        selectionMode: readNullableAlias(
          slot,
          'selection_mode',
          'selectionMode',
          innerPath,
          (modeValue, modePath) => expectEnum(modeValue, modePath, DAG_SELECTION_MODES),
        ),
        selectionReason: readNullableAlias(
          slot,
          'selection_reason',
          'selectionReason',
          innerPath,
          expectString,
        ),
        writeFiles: readNullableAlias(
          slot,
          'write_files',
          'writeFiles',
          innerPath,
          (files, filesPath) => decodeArray(files, filesPath, expectString),
        ),
        objective: readNullableAlias(slot, 'objective', 'objective', innerPath, expectString),
        allowSubagents: readNullableAlias(
          slot,
          'allow_subagents',
          'allowSubagents',
          innerPath,
          expectBoolean,
        ),
      };
    }),
    excluded_model_ids: decodeArray(
      readAlias(rec, 'excluded_model_ids', 'excludedModelIds', path, (inner) => inner),
      `${path}.excluded_model_ids`,
      expectString,
    ),
    workspace_host_path: readNullableAlias(
      rec,
      'workspace_host_path',
      'workspaceHostPath',
      path,
      expectString,
    ),
    staged_dag_waves: readAlias(rec, 'staged_dag_waves', 'stagedDagWaves', path, expectBoolean),
    autonomous_coordinator: readAlias(
      rec,
      'autonomous_coordinator',
      'autonomousCoordinator',
      path,
      expectBoolean,
    ),
    ...decodeOptionalDagSettlementFields(rec, path),
  };
}

function decodeOptionalDagSettlementFields(
  rec: Record<string, unknown>,
  path: string,
): Partial<
  Pick<
    ScheduledDagConfig,
    'settlement_mode' | 'ceo_full_delegation' | 'allow_degraded_ceo_settlement'
  >
> {
  const settlementMode = readPresentAlias(
    rec,
    'settlement_mode',
    'settlementMode',
    path,
    (inner, innerPath) => expectNullable(inner, innerPath, decodeDagSettlementMode),
  );
  const ceoFullDelegation = readPresentAlias(
    rec,
    'ceo_full_delegation',
    'ceoFullDelegation',
    path,
    (inner, innerPath) => expectNullable(inner, innerPath, expectBoolean),
  );
  const allowDegradedCeoSettlement = readPresentAlias(
    rec,
    'allow_degraded_ceo_settlement',
    'allowDegradedCeoSettlement',
    path,
    (inner, innerPath) => expectNullable(inner, innerPath, expectBoolean),
  );
  return {
    ...(settlementMode !== undefined ? { settlement_mode: settlementMode } : {}),
    ...(ceoFullDelegation !== undefined ? { ceo_full_delegation: ceoFullDelegation } : {}),
    ...(allowDegradedCeoSettlement !== undefined
      ? { allow_degraded_ceo_settlement: allowDegradedCeoSettlement }
      : {}),
  };
}

function decodeAction(value: unknown, path: string): ScheduledAction {
  const rec = expectRecord(value, path);
  const kind = expectEnum(requireField(rec, 'kind', path), `${path}.kind`, ACTION_KINDS);
  const request = requireField(rec, 'request', path);
  if (kind === 'chat') {
    return { kind, request: decodeChatRequest(request, `${path}.request`) };
  }
  if (kind === 'discussion') {
    return { kind, request: decodeDiscussionRequest(request, `${path}.request`) };
  }
  return { kind, request: decodeDagConfig(request, `${path}.request`) };
}

function decodePendingRun(value: unknown, path: string): ScheduledPendingRun {
  const rec = expectRecord(value, path);
  return {
    occurrence: decodeOccurrence(requireField(rec, 'occurrence', path), `${path}.occurrence`),
    action: decodeAction(requireField(rec, 'action', path), `${path}.action`),
    workspaceId: readNullableAlias(rec, 'workspace_id', 'workspaceId', path, expectString),
    workspaceName: readAlias(rec, 'workspace_name', 'workspaceName', path, expectString),
    promptText: readAlias(rec, 'prompt_text', 'promptText', path, expectString),
    skillIds: decodeArray(
      readAlias(rec, 'skill_ids', 'skillIds', path, (inner) => inner),
      `${path}.skill_ids`,
      expectString,
    ),
  };
}

export function decodeSchedulesResponse(value: unknown): SchedulesResponse {
  const rec = expectRecord(value, 'console.schedules');
  return {
    schedules: decodeArray(
      requireField(rec, 'schedules', 'console.schedules'),
      'console.schedules.schedules',
      decodeScheduledJob,
    ),
  };
}

export function decodePendingScheduledRuns(value: unknown): ScheduledPendingRunsResponse {
  const rec = expectRecord(value, 'console.scheduleRuns.pending');
  return {
    runs: decodeArray(
      requireField(rec, 'runs', 'console.scheduleRuns.pending'),
      'console.scheduleRuns.pending.runs',
      decodePendingRun,
    ),
  };
}

function expectTrimmedBoundedString(
  value: unknown,
  path: string,
  maxChars: number,
): string {
  const trimmed = expectString(value, path).trim();
  if (trimmed.length === 0 || trimmed.length > maxChars) {
    throw new WireDecodeError(path, `expected non-empty string <= ${String(maxChars)} chars`);
  }
  return trimmed;
}

function decodeHandoffTriggerFields(
  rec: Record<string, unknown>,
  triggerKind: 'once' | 'cron',
  path: string,
): { readonly cronExpression: string | null; readonly offsetMinutes: number | null } {
  const rawCron = readNullableAlias(rec, 'cron_expression', 'cronExpression', path, expectString);
  const offsetMinutes = readNullableAlias(
    rec,
    'offset_minutes',
    'offsetMinutes',
    path,
    (inner, innerPath) => expectInteger(inner, innerPath, { min: 5, max: 43200 }),
  );
  if (triggerKind === 'cron') {
    const normalizedCron = rawCron !== null ? normalizeFiveFieldCronExpression(rawCron) : null;
    if (normalizedCron === null || offsetMinutes !== null) {
      throw new WireDecodeError(path, 'cron handoff requires valid 5-field cronExpression and null offsetMinutes');
    }
    return { cronExpression: normalizedCron, offsetMinutes: null };
  }
  if (offsetMinutes === null || rawCron !== null) {
    throw new WireDecodeError(path, 'once handoff requires offsetMinutes (5..43200) and null cronExpression');
  }
  return { cronExpression: null, offsetMinutes };
}

export function decodeDiscussionScheduleHandoffResponse(
  value: unknown,
): DiscussionScheduleHandoffResponse {
  const path = 'console.discussions.scheduleHandoff';
  const rec = expectRecord(value, path);
  const triggerKind = readAlias(rec, 'trigger_kind', 'triggerKind', path, (inner, innerPath) =>
    expectEnum(inner, innerPath, TRIGGER_KINDS),
  );
  const { cronExpression, offsetMinutes } = decodeHandoffTriggerFields(rec, triggerKind, path);
  const requiresCeoApproval = readAlias(
    rec,
    'requires_ceo_approval',
    'requiresCeoApproval',
    path,
    expectBoolean,
  );
  const rawEscalation = readNullableAlias(
    rec,
    'escalation_reason',
    'escalationReason',
    path,
    expectString,
  );
  const escalationReason = rawEscalation !== null ? rawEscalation.trim() || null : null;
  if (requiresCeoApproval && escalationReason === null) {
    throw new WireDecodeError(`${path}.escalationReason`, 'required when requiresCeoApproval is true');
  }
  return {
    sessionId: readAlias(rec, 'session_id', 'sessionId', path, expectString),
    moderatorModel: readAlias(rec, 'moderator_model', 'moderatorModel', path, expectString),
    scheduleTitle: readAlias(rec, 'schedule_title', 'scheduleTitle', path, (inner, innerPath) =>
      expectTrimmedBoundedString(inner, innerPath, 160),
    ),
    recommendedActionKind: readAlias(
      rec,
      'recommended_action_kind',
      'recommendedActionKind',
      path,
      (inner, innerPath) => expectEnum(inner, innerPath, ACTION_KINDS),
    ),
    triggerKind,
    cronExpression,
    offsetMinutes,
    agendaPrompt: readAlias(rec, 'agenda_prompt', 'agendaPrompt', path, (inner, innerPath) =>
      expectTrimmedBoundedString(inner, innerPath, 4000),
    ),
    discussionMaxRounds: readAlias(
      rec,
      'discussion_max_rounds',
      'discussionMaxRounds',
      path,
      (inner, innerPath) => expectInteger(inner, innerPath, { min: 2, max: 6 }),
    ),
    dagWriteAccess: readAlias(rec, 'dag_write_access', 'dagWriteAccess', path, expectBoolean),
    injectPriorSummary: readAlias(
      rec,
      'inject_prior_summary',
      'injectPriorSummary',
      path,
      expectBoolean,
    ),
    requiresCeoApproval,
    escalationReason,
    generatedAtMs: readAlias(rec, 'generated_at_ms', 'generatedAtMs', path, expectInteger),
  };
}
