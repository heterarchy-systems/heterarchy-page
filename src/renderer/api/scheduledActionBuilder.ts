import { createRequestId } from '../../shared/ids';
import {
  getModelCatalogSnapshot,
  requireLoadedModelCatalog,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
} from '../config/modelCatalog';
import { i18n } from '../i18n';
import type {
  ComposerAgentSlotSpec,
  ComposerApprovalMode,
  ComposerDagAuthority,
} from './runComposerDag';
import {
  EVERY_N_HOURS_OPTIONS,
  isValidFiveFieldCronExpression,
  normalizeFiveFieldCronExpression,
  parseCronExpressionToFormState,
  parseEveryNHoursOption,
  type ParsedCronFormState,
  type ScheduledCadence,
  type ScheduledEveryNHours,
} from './scheduledCronHelpers';
import type {
  ConsoleChatApprovalMode,
  ConsoleChatRequest,
  CreateDiscussionSessionRequest,
  DagSettlementMode,
  ForgeWorkspaceScope,
  ScheduledAction,
  ScheduledComposerAgentSlotSpec,
  ScheduledExecutionKind,
} from './types';

export {
  EVERY_N_HOURS_OPTIONS,
  isValidFiveFieldCronExpression,
  normalizeFiveFieldCronExpression,
  parseCronExpressionToFormState,
  parseEveryNHoursOption,
  type ParsedCronFormState,
  type ScheduledCadence,
  type ScheduledEveryNHours,
};

export const SCHEDULE_DISCUSSION_MAX_ROUNDS = 3;

export function getScheduleDiscussionModelIds(
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): readonly [string, string, string] {
  const { a, moderator, b } = requireLoadedModelCatalog(catalog).discussionSeatDefaults;
  return [a.id, moderator.id, b.id];
}

export interface BuildScheduledCronOptions {
  readonly everyNHours?: number | undefined;
  readonly customCron?: string | undefined;
}

function parseScheduledLocalClock(localTime: string): { readonly hour: number; readonly minute: number } {
  const match = /^(\d{2}):(\d{2})$/.exec(localTime);
  if (match === null) throw new Error(i18n.t('admin.scheduleErrors.checkTime'));
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) throw new Error(i18n.t('admin.scheduleErrors.checkTime'));
  return { hour, minute };
}

function buildCustomOrIntervalCron(
  cadence: 'every_n_hours' | 'custom',
  options?: BuildScheduledCronOptions,
): string {
  if (cadence === 'every_n_hours') {
    const rawHours = options !== undefined && options.everyNHours !== undefined ? options.everyNHours : 0;
    const parsedN = parseEveryNHoursOption(rawHours);
    if (parsedN === null) throw new Error(i18n.t('admin.scheduleErrors.checkHourInterval'));
    return `0 */${String(parsedN)} * * *`;
  }
  const rawCustom = options !== undefined && options.customCron !== undefined ? options.customCron : '';
  const normalized = normalizeFiveFieldCronExpression(rawCustom);
  if (normalized === null) throw new Error(i18n.t('admin.scheduleErrors.invalidCron'));
  return normalized;
}

export function buildScheduledCronExpression(
  cadence: ScheduledCadence,
  localTime: string,
  weekday: number,
  options?: BuildScheduledCronOptions,
): string {
  if (cadence === 'every_30_minutes') return '*/30 * * * *';
  if (cadence === 'hourly') return '0 * * * *';
  if (cadence === 'every_n_hours' || cadence === 'custom') {
    return buildCustomOrIntervalCron(cadence, options);
  }
  const { hour, minute } = parseScheduledLocalClock(localTime);
  if (cadence === 'daily') return `${String(minute)} ${String(hour)} * * *`;
  if (cadence === 'weekdays') return `${String(minute)} ${String(hour)} * * 1-5`;
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    throw new Error(i18n.t('admin.scheduleErrors.checkWeekday'));
  }
  return `${String(minute)} ${String(hour)} * * ${String(weekday)}`;
}

export interface ScheduledActionBuildInput {
  readonly kind: ScheduledExecutionKind;
  readonly prompt: string;
  readonly workspaceId: string | null;
  readonly workspaceName: string;
  readonly workspacePath: string | null;
  readonly workspaceScope: ForgeWorkspaceScope | null;
  readonly modelId: string;
  readonly provider: 'codex' | 'agy' | 'claude';
  readonly effect: string;
  readonly fastMode: boolean;
  readonly chatApprovalMode: ConsoleChatApprovalMode;
  readonly dagApprovalMode: ComposerApprovalMode;
  readonly dagCount: number;
  readonly dagSlots: readonly ComposerAgentSlotSpec[];
  readonly dagAuthority?: ComposerDagAuthority | null | undefined;
  readonly excludedModelIds: readonly string[];
  readonly stagedDagWaves?: boolean | undefined;
  readonly dagSettlementMode?: DagSettlementMode | null | undefined;
  readonly discussionMaxRounds?: number | undefined;
  readonly discussionEnableWebSearch?: boolean | undefined;
}

export interface ScheduledModelSelection {
  readonly modelId: string;
  readonly provider: string;
  readonly effect: string;
  readonly fastMode: boolean;
}

function normalizeScheduledWorkspaceName(workspaceName: string): string {
  const cleaned = workspaceName.trim();
  return cleaned.length > 0 ? cleaned : 'Personal';
}

function resolveDiscussionSeats(
  catalog: ModelCatalogSnapshot,
): { readonly a: BenchmarkModelSpec; readonly moderator: BenchmarkModelSpec; readonly b: BenchmarkModelSpec } {
  if (!catalog.loaded) {
    throw new Error(
      i18n.t('admin.scheduleErrors.discussionModelMissing', { modelId: catalog.defaultModelId }),
    );
  }
  return catalog.discussionSeatDefaults;
}

function buildDiscussionRequest(
  input: ScheduledActionBuildInput,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): CreateDiscussionSessionRequest {
  const models = resolveDiscussionSeats(catalog);
  const seat = (model: (typeof models)['a']) => ({
    id: model.id,
    label: model.displayName,
    provider: model.provider,
    modelId: model.id,
    effect: model.defaultEffect,
    assistantCount: 0,
    assistant: null,
  });
  const requestedRounds = input.discussionMaxRounds ?? SCHEDULE_DISCUSSION_MAX_ROUNDS;
  const maxRounds = Math.max(2, Math.min(6, Math.trunc(requestedRounds)));
  return {
    requestId: createRequestId(),
    goal: input.prompt,
    presetId: 'inquiry',
    maxRounds,
    models: {
      a: seat(models.a),
      moderator: seat(models.moderator),
      b: seat(models.b),
    },
    enableWebSearch: input.discussionEnableWebSearch === true,
    attachedSkills: [],
    workspaceId: input.workspaceId,
    workspaceName: normalizeScheduledWorkspaceName(input.workspaceName),
    workspacePath: input.workspacePath,
  };
}

function serializeSlot(slot: ComposerAgentSlotSpec): ScheduledComposerAgentSlotSpec {
  return {
    slotIndex: slot.slotIndex,
    rosterName: slot.rosterName,
    role: slot.role,
    provider: slot.provider,
    modelId: slot.modelId,
    effect: slot.effect,
    selectionMode: slot.selectionMode ?? null,
    selectionReason: slot.selectionReason ?? null,
    writeFiles: slot.writeFiles === undefined ? null : [...slot.writeFiles],
    objective: slot.objective ?? null,
    allowSubagents: slot.allowSubagents ?? null,
  };
}

function defaultCoordinatorSlot(input: ScheduledActionBuildInput): ScheduledComposerAgentSlotSpec {
  return {
    slotIndex: 0,
    rosterName: 'coordinator',
    role: 'COORDINATOR',
    provider: input.provider,
    modelId: input.modelId,
    effect: input.effect,
    selectionMode: 'manual',
    selectionReason: 'Scheduled execution uses the saved model selection.',
    writeFiles: null,
    objective: input.prompt,
    allowSubagents: true,
  };
}

function buildChatRequest(input: ScheduledActionBuildInput): ConsoleChatRequest {
  return {
    threadId: `thread-${createRequestId()}`,
    workspaceId: input.workspaceId,
    workspaceName: normalizeScheduledWorkspaceName(input.workspaceName),
    workspacePath: input.workspacePath,
    message: input.prompt,
    modelId: input.modelId,
    provider: input.provider,
    effect: input.effect,
    fastMode: input.fastMode,
    enableWebSearch: false,
    attachedSkills: [],
    approvalMode: input.chatApprovalMode,
  };
}

const CANONICAL_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

export function isNonNilScheduledUuid(value: string): boolean {
  const cleaned = value.trim().toLowerCase();
  return CANONICAL_UUID_PATTERN.test(cleaned) && cleaned !== NIL_UUID;
}

function resolveOptionalDagAuthority(
  authority: ComposerDagAuthority | null | undefined,
): {
  readonly writer_lease_id: string;
  readonly expected_lease_revision: number;
  readonly participant_id: string;
} | null {
  if (authority === null || authority === undefined) {
    return null;
  }
  const writerLeaseId = authority.writerLeaseId.trim().toLowerCase();
  const revisionRaw = authority.expectedLeaseRevision.trim();
  const participantId = authority.participantId.trim().toLowerCase();
  if (writerLeaseId.length === 0 && revisionRaw.length === 0 && participantId.length === 0) {
    return null;
  }
  if (
    !isNonNilScheduledUuid(writerLeaseId) ||
    revisionRaw.length === 0 ||
    !isNonNilScheduledUuid(participantId)
  ) {
    throw new Error(i18n.t('admin.scheduleErrors.leaseIncomplete'));
  }
  const expectedLeaseRevision = Number(revisionRaw);
  if (!Number.isSafeInteger(expectedLeaseRevision) || expectedLeaseRevision < 1) {
    throw new Error(i18n.t('admin.scheduleErrors.leaseRevision'));
  }
  return {
    writer_lease_id: writerLeaseId,
    expected_lease_revision: expectedLeaseRevision,
    participant_id: participantId,
  };
}

export function buildScheduledAction(input: ScheduledActionBuildInput): ScheduledAction {
  if (input.kind === 'chat') {
    return { kind: input.kind, request: buildChatRequest(input) };
  }
  if (input.kind === 'discussion') {
    return { kind: input.kind, request: buildDiscussionRequest(input) };
  }
  if (input.workspaceScope === null) {
    throw new Error(i18n.t('admin.scheduleErrors.workspaceRequired'));
  }
  const authority = resolveOptionalDagAuthority(input.dagAuthority);
  const agentSlots = input.dagSlots.length > 0
    ? input.dagSlots.map(serializeSlot)
    : [defaultCoordinatorSlot(input)];
  return {
    kind: input.kind,
    request: {
      scope: input.workspaceScope,
      authority,
      count: input.dagCount,
      provider: input.provider,
      model_id: input.modelId,
      effect: input.effect,
      prompt: input.prompt,
      approval_mode: input.dagApprovalMode,
      agent_slots: agentSlots,
      excluded_model_ids: [...input.excludedModelIds],
      workspace_host_path: input.workspacePath,
      staged_dag_waves: input.stagedDagWaves ?? true,
      autonomous_coordinator: input.dagSlots.length === 0,
      ...(input.dagSettlementMode !== undefined && input.dagSettlementMode !== null
        ? { settlement_mode: input.dagSettlementMode }
        : {}),
    },
  };
}
