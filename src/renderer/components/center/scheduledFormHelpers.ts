import type {
  ComposerAgentSlotSpec,
  ComposerApprovalMode,
} from '../../api/runComposerDag';
import {
  SCHEDULE_DISCUSSION_MAX_ROUNDS,
  buildScheduledAction,
  buildScheduledCronExpression,
  parseCronExpressionToFormState,
  type ScheduledCadence,
  type ScheduledEveryNHours,
  type ScheduledModelSelection,
} from '../../api/scheduledActionBuilder';
import type {
  ConsoleChatApprovalMode,
  CreateScheduleRequest,
  ForgeWorkspaceScope,
  ScheduledExecutionKind,
  ScheduledJobItem,
  ScheduledTrigger,
  UpdateScheduleRequest,
} from '../../api/types';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import { i18n } from '../../i18n';
import type { ApprovalMode } from '../types/uiModels';
import { isRetiredTeam, scheduledDiscussionDebaterCount } from './organizationLedgerUi';
import type { NativeOrganizationsController } from './useNativeOrganizations';

const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'] as const;

export function formatLocalDateTimeForInput(timestampMs: number): string {
  const local = new Date(timestampMs - new Date(timestampMs).getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function defaultLocalDateTime(): string {
  return formatLocalDateTimeForInput(Date.now() + 60_000);
}

export function localTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export function saveLabelKey(kind: ScheduledExecutionKind, isEditing: boolean) {
  if (isEditing) {
    if (kind === 'discussion') return 'admin.scheduledForm.updateDiscussion' as const;
    if (kind === 'dag') return 'admin.scheduledForm.updateDag' as const;
    return 'admin.scheduledForm.updateChat' as const;
  }
  if (kind === 'discussion') return 'admin.scheduledForm.saveDiscussion' as const;
  if (kind === 'dag') return 'admin.scheduledForm.saveDag' as const;
  return 'admin.scheduledForm.saveChat' as const;
}

export function readActionKind(value: string): ScheduledExecutionKind {
  if (value === 'discussion' || value === 'dag') return value;
  return 'chat';
}

export function resolveChatApproval(mode: ApprovalMode): ConsoleChatApprovalMode {
  if (mode === 'full_access') return 'full-access';
  if (mode === 'approve_for_me') return 'workspace-write';
  return 'read-only';
}

export function resolveDagApprovalMode(
  dagWriteAccess: boolean,
  defaultDagApprovalMode: ComposerApprovalMode,
): ComposerApprovalMode {
  if (!dagWriteAccess) return 'ask_for_approval';
  return defaultDagApprovalMode === 'full_access' ? 'full_access' : 'approve_for_me';
}

export function resolveProviderChoice(
  selection: ScheduledModelSelection,
): 'codex' | 'agy' | 'claude' {
  if (selection.provider === 'agy' || selection.provider === 'claude') {
    return selection.provider;
  }
  return 'codex';
}

export function buildScheduleFrequencyLabel(
  trigger: ScheduledTrigger,
  cadence: ScheduledCadence,
  localTime: string,
  weekday: number,
  everyNHours: ScheduledEveryNHours,
): string {
  if (trigger.kind === 'once') return `한 번 · ${new Date(trigger.runAtMs).toLocaleString()}`;
  if (cadence === 'daily') return `매일 ${localTime}`;
  if (cadence === 'weekdays') return `평일(월~금) ${localTime}`;
  if (cadence === 'weekly') return `매주 ${WEEKDAYS[weekday] ?? '요일'} ${localTime}`;
  if (cadence === 'every_30_minutes') return '매 30분마다';
  if (cadence === 'hourly') return '매시간 정각';
  if (cadence === 'every_n_hours') return `매 ${String(everyNHours)}시간마다`;
  return `Cron (${trigger.cronExpression})`;
}

export type SelectedTriggerResult =
  | { readonly ok: true; readonly trigger: ScheduledTrigger }
  | { readonly ok: false; readonly message: string };

export function buildSelectedScheduleTrigger(params: {
  readonly triggerKind: 'once' | 'cron';
  readonly runAtLocal: string;
  readonly cadence: ScheduledCadence;
  readonly cronTime: string;
  readonly weekday: number;
  readonly everyNHours: ScheduledEveryNHours;
  readonly customCron: string;
  readonly timezone: string;
}): SelectedTriggerResult {
  if (params.triggerKind === 'once') {
    const runAtMs = new Date(params.runAtLocal).getTime();
    if (!Number.isFinite(runAtMs) || runAtMs <= Date.now()) {
      return { ok: false, message: i18n.t('admin.scheduledForm.runAtInPast') };
    }
    return { ok: true, trigger: { kind: 'once', runAtMs, timezone: params.timezone } };
  }
  try {
    const cronExpression = buildScheduledCronExpression(
      params.cadence,
      params.cronTime,
      params.weekday,
      { everyNHours: params.everyNHours, customCron: params.customCron },
    );
    return { ok: true, trigger: { kind: 'cron', cronExpression, timezone: params.timezone } };
  } catch (error: unknown) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : i18n.t('admin.scheduleErrors.invalidCron'),
    };
  }
}

export interface InitialScheduleFormState {
  readonly title: string;
  readonly prompt: string;
  readonly kind: ScheduledExecutionKind;
  readonly triggerKind: 'once' | 'cron';
  readonly cadence: ScheduledCadence;
  readonly cronTime: string;
  readonly weekday: number;
  readonly everyNHours: ScheduledEveryNHours;
  readonly customCron: string;
  readonly runAtLocal: string;
  readonly skillPackageId: string;
  readonly dagWriteAccess: boolean;
  readonly discussionMaxRounds: number;
  readonly discussionEnableWebSearch: boolean;
  readonly selectedOrganizationId: string;
  readonly selectedTeamId: string;
  readonly injectPriorSummary: boolean;
}

/** A native Organization team a schedule can target. */
export interface ScheduleTeamTarget {
  readonly organizationId: string;
  readonly teamId: string;
}

/** The Organization screen's data owner, read by the schedule form to offer organization teams. */
export type ScheduleOrganizationSource = Pick<
  NativeOrganizationsController,
  'organizations' | 'ledger' | 'selectedOrganizationId' | 'selectOrganization'
>;

function readInitialActionFlags(job: ScheduledJobItem | null | undefined): {
  readonly kind: ScheduledExecutionKind | null;
  readonly dagWriteAccess: boolean;
  readonly discussionMaxRounds: number;
  readonly discussionEnableWebSearch: boolean;
} {
  const action = job?.action ?? null;
  if (action === null) {
    return {
      kind: null,
      dagWriteAccess: false,
      discussionMaxRounds: SCHEDULE_DISCUSSION_MAX_ROUNDS,
      discussionEnableWebSearch: false,
    };
  }
  if (action.kind === 'dag') {
    const mode = action.request.approval_mode;
    return {
      kind: 'dag',
      dagWriteAccess: mode === 'approve_for_me' || mode === 'full_access',
      discussionMaxRounds: SCHEDULE_DISCUSSION_MAX_ROUNDS,
      discussionEnableWebSearch: false,
    };
  }
  if (action.kind === 'discussion') {
    return {
      kind: 'discussion',
      dagWriteAccess: false,
      discussionMaxRounds: action.request.maxRounds ?? SCHEDULE_DISCUSSION_MAX_ROUNDS,
      discussionEnableWebSearch: action.request.enableWebSearch,
    };
  }
  return {
    kind: 'chat',
    dagWriteAccess: false,
    discussionMaxRounds: SCHEDULE_DISCUSSION_MAX_ROUNDS,
    discussionEnableWebSearch: false,
  };
}

const DEFAULT_PARSED_CRON = {
  cadence: 'daily' as const,
  cronTime: '09:00',
  weekday: 1,
  everyNHours: 2 as const,
  customCron: '0 9 * * 1-5',
};

function readInitialTriggerFields(trigger: ScheduledTrigger | null): {
  readonly triggerKind: 'once' | 'cron';
  readonly parsedCron: ReturnType<typeof parseCronExpressionToFormState>;
  readonly runAtLocal: string;
} {
  if (trigger === null) {
    return {
      triggerKind: 'cron',
      parsedCron: DEFAULT_PARSED_CRON,
      runAtLocal: defaultLocalDateTime(),
    };
  }
  if (trigger.kind === 'cron') {
    return {
      triggerKind: 'cron',
      parsedCron: parseCronExpressionToFormState(trigger.cronExpression),
      runAtLocal: defaultLocalDateTime(),
    };
  }
  return {
    triggerKind: 'once',
    parsedCron: DEFAULT_PARSED_CRON,
    runAtLocal:
      trigger.runAtMs > Date.now()
        ? formatLocalDateTimeForInput(trigger.runAtMs)
        : defaultLocalDateTime(),
  };
}

interface InitialJobMeta {
  readonly title: string;
  readonly prompt: string;
  readonly kind: ScheduledExecutionKind;
  readonly skillPackageId: string;
  readonly selectedOrganizationId: string;
  readonly selectedTeamId: string;
  readonly injectPriorSummary: boolean;
}

/** A new schedule opened for a team (e.g. from a team card) starts as a team discussion. */
function readNewJobMeta(
  initialTarget: ScheduleTeamTarget | null,
  fallbackKind: ScheduledExecutionKind | null,
): InitialJobMeta {
  return {
    title: '',
    prompt: '',
    kind: fallbackKind ?? (initialTarget !== null ? 'discussion' : 'chat'),
    skillPackageId: '',
    selectedOrganizationId: initialTarget?.organizationId ?? '',
    selectedTeamId: initialTarget?.teamId ?? '',
    injectPriorSummary: true,
  };
}

function readInitialJobMeta(
  editingJob: ScheduledJobItem | null | undefined,
  initialTarget: ScheduleTeamTarget | null | undefined,
  fallbackKind: ScheduledExecutionKind | null,
): InitialJobMeta {
  if (editingJob === null || editingJob === undefined) {
    return readNewJobMeta(initialTarget ?? null, fallbackKind);
  }
  return {
    title: editingJob.title,
    prompt: editingJob.promptText,
    kind: fallbackKind ?? 'chat',
    skillPackageId: editingJob.skillPackageId ?? '',
    selectedOrganizationId: editingJob.organizationId ?? '',
    selectedTeamId: editingJob.teamId ?? '',
    injectPriorSummary: editingJob.injectPriorSummary,
  };
}

export function deriveInitialScheduleFormState(
  editingJob: ScheduledJobItem | null | undefined,
  initialTarget: ScheduleTeamTarget | null | undefined,
): InitialScheduleFormState {
  const actionFlags = readInitialActionFlags(editingJob);
  const triggerFields = readInitialTriggerFields(editingJob?.trigger ?? null);
  const meta = readInitialJobMeta(editingJob, initialTarget, actionFlags.kind);
  return {
    ...meta,
    triggerKind: triggerFields.triggerKind,
    cadence: triggerFields.parsedCron.cadence,
    cronTime: triggerFields.parsedCron.cronTime,
    weekday: triggerFields.parsedCron.weekday,
    everyNHours: triggerFields.parsedCron.everyNHours,
    customCron: triggerFields.parsedCron.customCron,
    runAtLocal: triggerFields.runAtLocal,
    dagWriteAccess: actionFlags.dagWriteAccess,
    discussionMaxRounds: actionFlags.discussionMaxRounds,
    discussionEnableWebSearch: actionFlags.discussionEnableWebSearch,
  };
}

export interface ScheduleFormTeamChoice {
  /** Null only for a legacy workspace team kept from the schedule being edited. */
  readonly organizationId: string | null;
  readonly teamId: string;
  readonly name: string;
  /** Debaters a scheduled discussion would seat, or null when the team is not in the loaded ledger. */
  readonly discussionDebaters: number | null;
}

/**
 * Teams the form offers: the active teams of `organizationId` from its loaded ledger (retired teams are
 * not offered), plus the team of the schedule being edited so saving never drops its current target.
 */
export function resolveFormTeamChoices(
  ledger: NativeOrganizationLedger | null,
  organizationId: string,
  editingJob: ScheduledJobItem | null | undefined,
): readonly ScheduleFormTeamChoice[] {
  const choices = ledgerTeamChoices(ledger, organizationId);
  const existing = existingJobTeamChoice(editingJob, organizationId);
  if (existing !== null && !choices.some((item) => item.teamId === existing.teamId)) {
    return [...choices, existing];
  }
  return choices;
}

function ledgerTeamChoices(
  ledger: NativeOrganizationLedger | null,
  organizationId: string,
): readonly ScheduleFormTeamChoice[] {
  if (
    ledger === null ||
    ledger.organization.organizationId !== organizationId ||
    ledger.organization.state !== 'ACTIVE'
  ) {
    return [];
  }
  return ledger.teams
    .filter((entry) => !isRetiredTeam(entry))
    .map((entry) => ({
      organizationId,
      teamId: entry.team.teamId,
      name: entry.team.name,
      discussionDebaters: scheduledDiscussionDebaterCount(entry),
    }));
}

/** The edited schedule's own team, listed while its organization (or no organization, if legacy) is shown. */
function existingJobTeamChoice(
  editingJob: ScheduledJobItem | null | undefined,
  organizationId: string,
): ScheduleFormTeamChoice | null {
  if (editingJob === null || editingJob === undefined || editingJob.teamId === null) return null;
  const jobOrganizationId = editingJob.organizationId;
  if (jobOrganizationId !== null && jobOrganizationId !== organizationId) return null;
  return {
    organizationId: jobOrganizationId,
    teamId: editingJob.teamId,
    name: editingJob.teamName ?? editingJob.teamId,
    discussionDebaters: null,
  };
}

/** Team target fields for a request: all null when no offered team is selected. */
function selectedTeamTarget(
  choices: readonly ScheduleFormTeamChoice[],
  selectedTeamId: string,
): Pick<CreateScheduleRequest, 'teamId' | 'teamName' | 'organizationId'> {
  const matched = choices.find((item) => item.teamId === selectedTeamId.trim());
  if (matched === undefined) return { teamId: null, teamName: null, organizationId: null };
  return { teamId: matched.teamId, teamName: matched.name, organizationId: matched.organizationId };
}

export interface SubmitScheduleFormContext {
  readonly editingJob: ScheduledJobItem | null | undefined;
  readonly activeWorkspaceId: string | null;
  readonly activeWorkspaceName: string;
  readonly activeWorkspacePath: string | null;
  readonly effectiveDagScope: ForgeWorkspaceScope | null;
  readonly defaultSelection: ScheduledModelSelection;
  readonly defaultChatApprovalMode: ApprovalMode;
  readonly defaultDagApprovalMode: ComposerApprovalMode;
  readonly defaultDagCount: number;
  readonly defaultDagSlots: readonly ComposerAgentSlotSpec[];
  readonly excludedModelIds: readonly string[];
  readonly teamChoices: readonly ScheduleFormTeamChoice[];
  readonly title: string;
  readonly prompt: string;
  readonly kind: ScheduledExecutionKind;
  readonly trigger: ScheduledTrigger;
  readonly frequencyLabel: string;
  readonly skillPackageId: string;
  readonly dagWriteAccess: boolean;
  readonly discussionMaxRounds: number;
  readonly discussionEnableWebSearch: boolean;
  readonly selectedTeamId: string;
  readonly injectPriorSummary: boolean;
  readonly onCreateSchedule: (request: CreateScheduleRequest) => Promise<void>;
  readonly onUpdateSchedule?:
    | ((scheduleId: string, request: UpdateScheduleRequest) => Promise<void>)
    | undefined;
}

function resolveWorkspaceTarget(ctx: SubmitScheduleFormContext): {
  readonly workspaceId: string | null;
  readonly workspaceName: string;
} {
  const rawName = ctx.editingJob?.workspaceName ?? ctx.activeWorkspaceName;
  const workspaceName = rawName.trim().length > 0 ? rawName.trim() : 'Personal';
  const workspaceId =
    ctx.editingJob !== null && ctx.editingJob !== undefined
      ? ctx.editingJob.workspaceId
      : ctx.activeWorkspaceId;
  return { workspaceId, workspaceName };
}

export async function submitScheduleFormPayload(ctx: SubmitScheduleFormContext): Promise<void> {
  const { workspaceId, workspaceName } = resolveWorkspaceTarget(ctx);
  const teamTarget = selectedTeamTarget(ctx.teamChoices, ctx.selectedTeamId);
  const selectedPackage = ctx.skillPackageId.trim().length > 0 ? ctx.skillPackageId : null;
  const action = buildScheduledAction({
    kind: ctx.kind,
    prompt: ctx.prompt,
    workspaceId,
    workspaceName,
    workspacePath: ctx.activeWorkspacePath,
    workspaceScope: ctx.effectiveDagScope,
    modelId: ctx.defaultSelection.modelId,
    provider: resolveProviderChoice(ctx.defaultSelection),
    effect: ctx.defaultSelection.effect,
    fastMode: ctx.defaultSelection.fastMode,
    chatApprovalMode: resolveChatApproval(ctx.defaultChatApprovalMode),
    dagApprovalMode: resolveDagApprovalMode(ctx.dagWriteAccess, ctx.defaultDagApprovalMode),
    dagCount: Math.max(1, Math.min(12, Math.trunc(ctx.defaultDagCount))),
    dagSlots: ctx.defaultDagSlots,
    dagAuthority: null,
    excludedModelIds: ctx.excludedModelIds,
    stagedDagWaves: true,
    discussionMaxRounds: ctx.discussionMaxRounds,
    discussionEnableWebSearch: ctx.discussionEnableWebSearch,
  });

  if (ctx.editingJob !== null && ctx.editingJob !== undefined && ctx.onUpdateSchedule !== undefined) {
    await ctx.onUpdateSchedule(ctx.editingJob.scheduleId, {
      title: ctx.title,
      workspaceId,
      workspaceName,
      frequencyLabel: ctx.frequencyLabel,
      skillPackageId: selectedPackage,
      trigger: ctx.trigger,
      action,
      ...teamTarget,
      injectPriorSummary: ctx.injectPriorSummary,
      enabled: true,
    });
    return;
  }

  await ctx.onCreateSchedule({
    title: ctx.title,
    workspaceId,
    workspaceName,
    promptText: ctx.prompt,
    cronExpression: ctx.trigger.kind === 'cron' ? ctx.trigger.cronExpression : 'once',
    frequencyLabel: ctx.frequencyLabel,
    skillPackageId: selectedPackage,
    trigger: ctx.trigger,
    action,
    ...teamTarget,
    createdByKind: 'user',
    injectPriorSummary: ctx.injectPriorSummary,
  });
}
