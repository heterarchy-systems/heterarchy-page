import {
  decodeArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNullable,
  expectRecord,
  expectString,
  requireField,
} from '../../shared/decode';
import {
  parseGoalId,
  parseDagRevision,
  parseLocationId,
  parseLocationRevision,
  parseNodeId,
  parseSha256Hex,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../shared/ids';
import {
  decodeDiscussionRound1Mode,
  decodeOptionalExtraSeatFields,
} from './discussionCatalogDecoders';
import type {
  CreateDiscussionSessionRequest,
  ConsoleChatRequest,
  DiscussionModelsSpec,
  DiscussionSeatSpec,
  ForgeWorkspaceScope,
  ScheduledAction,
  ScheduledClaimResponse,
  ScheduledOccurrence,
  ScheduledOccurrenceStatus,
  ScheduledPendingRun,
  ScheduledPendingRunsResponse,
  ScheduledSwarmConfig,
  ScheduledTrigger,
  ScheduledJobItem,
  SchedulesResponse,
} from './types';

const TRIGGER_KINDS = ['once', 'cron'] as const;
const ACTION_KINDS = ['chat', 'discussion', 'swarm'] as const;
const OCCURRENCE_STATUSES: readonly ScheduledOccurrenceStatus[] = [
  'queued',
  'waiting_executor',
  'skipped',
  'blocked',
  'dispatching',
  'run_created',
  'running',
  'completed',
  'failed',
  'dispatch_unknown',
];
const CHAT_APPROVAL_MODES = ['read-only', 'workspace-write', 'full-access'] as const;
const DISCUSSION_PROVIDERS: readonly ('codex' | 'agy' | 'claude')[] = ['codex', 'agy', 'claude'];
const SWARM_ROLES = ['COORDINATOR', 'WORKER', 'VERIFIER', 'LEADER_CANDIDATE'] as const;
const SWARM_SELECTION_MODES = ['auto', 'manual'] as const;
const SWARM_APPROVAL_MODES = ['ask_for_approval', 'approve_for_me', 'full_access'] as const;
const SWARM_MODE_KINDS = ['STANDALONE', 'DAG_NODE_HYBRID'] as const;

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
  };
}

function decodeScheduledJob(value: unknown, path: string): ScheduledJobItem {
  const rec = expectRecord(value, path);
  const trigger = readNullableAlias(rec, 'trigger', 'trigger', path, decodeTrigger);
  const action = readNullableAlias(rec, 'action', 'action', path, decodeAction);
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
    createdAtMs: readAlias(rec, 'created_at_ms', 'createdAtMs', path, expectInteger),
    trigger,
    action,
    nextRunAtMs: readNullableAlias(rec, 'next_run_at_ms', 'nextRunAtMs', path, expectInteger),
    lastOccurrence: readNullableAlias(
      rec,
      'last_occurrence',
      'lastOccurrence',
      path,
      decodeOccurrence,
    ),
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

function decodeSwarmAuthority(
  value: unknown,
  path: string,
): NonNullable<ScheduledSwarmConfig['authority']> {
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

function decodeSwarmConfig(value: unknown, path: string): ScheduledSwarmConfig {
  const rec = expectRecord(value, path);
  const authorityRaw = Object.hasOwn(rec, 'authority') ? rec.authority : null;
  const authority =
    authorityRaw === null || authorityRaw === undefined
      ? null
      : decodeSwarmAuthority(authorityRaw, `${path}.authority`);
  const mode = expectRecord(requireField(rec, 'mode', path), `${path}.mode`);
  const targetValue = Object.hasOwn(mode, 'hybridTarget') ? mode.hybridTarget : mode.hybrid_target;
  const hybridTarget = targetValue === null
    ? null
    : (() => {
        const target = expectRecord(targetValue, `${path}.mode.hybridTarget`);
        return {
          goalId: parseGoalId(readAlias(target, 'goal_id', 'goalId', `${path}.mode.hybridTarget`, expectString)),
          dagRevision: parseDagRevision(
            readAlias(target, 'dag_revision', 'dagRevision', `${path}.mode.hybridTarget`, expectInteger),
          ),
          nodeId: parseNodeId(readAlias(target, 'node_id', 'nodeId', `${path}.mode.hybridTarget`, expectString)),
          declaredWriteManifestBlake3Hex: parseSha256Hex(
            readAlias(
              target,
              'declared_write_manifest_blake3_hex',
              'declaredWriteManifestBlake3Hex',
              `${path}.mode.hybridTarget`,
              expectString,
            ),
          ),
        };
      })();
  const modeKind = expectEnum(
    requireField(mode, 'kind', `${path}.mode`),
    `${path}.mode.kind`,
    SWARM_MODE_KINDS,
  );
  const slotsRaw = readAlias(rec, 'agent_slots', 'agentSlots', path, (inner) => inner);
  return {
    scope: decodeForgeScope(requireField(rec, 'scope', path), `${path}.scope`),
    authority,
    mode: { kind: modeKind, hybridTarget },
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
      (inner, innerPath) => expectEnum(inner, innerPath, SWARM_APPROVAL_MODES),
    ),
    agent_slots: decodeArray(slotsRaw, `${path}.agent_slots`, (inner, innerPath) => {
      const slot = expectRecord(inner, innerPath);
      return {
        slotIndex: readAlias(slot, 'slot_index', 'slotIndex', innerPath, expectInteger),
        rosterName: readAlias(slot, 'roster_name', 'rosterName', innerPath, expectString),
        role: expectEnum(requireField(slot, 'role', innerPath), `${innerPath}.role`, SWARM_ROLES),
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
          (modeValue, modePath) => expectEnum(modeValue, modePath, SWARM_SELECTION_MODES),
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
  return { kind, request: decodeSwarmConfig(request, `${path}.request`) };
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

export function decodeScheduledClaim(value: unknown): ScheduledClaimResponse {
  const rec = expectRecord(value, 'console.scheduleRuns.claim');
  return {
    claimed: expectBoolean(requireField(rec, 'claimed', 'console.scheduleRuns.claim'), 'console.scheduleRuns.claim.claimed'),
    occurrence: readNullableAlias(
      rec,
      'occurrence',
      'occurrence',
      'console.scheduleRuns.claim',
      decodeOccurrence,
    ),
    claimToken: readNullableAlias(
      rec,
      'claim_token',
      'claimToken',
      'console.scheduleRuns.claim',
      expectString,
    ),
    action: readNullableAlias(
      rec,
      'action',
      'action',
      'console.scheduleRuns.claim',
      decodeAction,
    ),
  };
}

export function decodeScheduledOccurrence(value: unknown): ScheduledOccurrence {
  return decodeOccurrence(value, 'console.scheduleRuns.occurrence');
}
