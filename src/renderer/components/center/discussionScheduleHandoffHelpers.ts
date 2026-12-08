import type { ComposerAgentSlotSpec } from '../../api/runComposerDag';
import {
  buildScheduledAction,
  normalizeFiveFieldCronExpression,
  parseCronExpressionToFormState,
  type ScheduledModelSelection,
} from '../../api/scheduledActionBuilder';
import type {
  CreateScheduleRequest,
  DiscussionScheduleHandoffResponse,
  ForgeWorkspaceScope,
  ScheduleApprovalState,
  ScheduledExecutionKind,
  ScheduledTrigger,
} from '../../api/types';
import { getModelCatalogSnapshot } from '../../config/modelCatalog';
import { i18n } from '../../i18n';
import type { ApprovalMode } from '../types/uiModels';
import type { OrganizationTeamOption } from './organizationTeamExecution';
import {
  buildScheduleFrequencyLabel,
  localTimezone,
  resolveChatApproval,
  resolveDagApprovalMode,
  resolveProviderChoice,
} from './scheduledFormHelpers';

export interface ScheduleHandoffReceipt {
  readonly scheduleId: string | null;
  readonly title: string;
  readonly approvalState: ScheduleApprovalState;
}

export const CRON_QUICK_PRESETS = [
  { cron: '0 9 * * 1-5', labelKey: 'discussionArena.scheduleHandoff.presetWeekdays9' },
  { cron: '0 9 * * 1', labelKey: 'discussionArena.scheduleHandoff.presetWeeklyMon9' },
  { cron: '0 9 * * *', labelKey: 'discussionArena.scheduleHandoff.presetDaily9' },
  { cron: '0 */6 * * *', labelKey: 'discussionArena.scheduleHandoff.presetEvery6h' },
] as const;

export interface HandoffScheduleFormValues {
  readonly title: string;
  readonly actionKind: ScheduledExecutionKind;
  readonly triggerKind: 'once' | 'cron';
  readonly cronExpression: string;
  readonly offsetMinutesText: string;
  readonly agendaPrompt: string;
  readonly discussionMaxRounds: number;
  readonly dagWriteAccess: boolean;
  readonly selectedTeamId: string;
  readonly injectPriorSummary: boolean;
  readonly requiresCeoApproval: boolean;
  readonly escalationReason: string;
}

export function deriveInitialHandoffFormValues(
  draft: DiscussionScheduleHandoffResponse,
  defaultTeamId: string | null,
): HandoffScheduleFormValues {
  return {
    title: draft.scheduleTitle,
    actionKind: draft.recommendedActionKind,
    triggerKind: draft.triggerKind,
    cronExpression: draft.cronExpression ?? '0 9 * * 1',
    offsetMinutesText: String(draft.offsetMinutes ?? 1440),
    agendaPrompt: draft.agendaPrompt,
    discussionMaxRounds: draft.discussionMaxRounds,
    dagWriteAccess: draft.dagWriteAccess,
    selectedTeamId: defaultTeamId ?? '',
    injectPriorSummary: draft.injectPriorSummary,
    requiresCeoApproval: draft.requiresCeoApproval,
    escalationReason: draft.escalationReason ?? '',
  };
}

export interface BuildHandoffScheduleParams {
  readonly sessionId: string;
  readonly values: HandoffScheduleFormValues;
  readonly activeWorkspaceId: string | null;
  readonly activeWorkspaceName: string | null;
  readonly activeWorkspacePath: string | null;
  readonly activeWorkspaceScope: ForgeWorkspaceScope | null;
  readonly organizationTeams: readonly OrganizationTeamOption[];
  readonly defaultTeamPreset: { readonly teamId: string; readonly teamName: string } | null;
  readonly defaultSelection: ScheduledModelSelection | undefined;
  readonly fallbackModel: {
    readonly modelId: string;
    readonly provider: 'codex' | 'agy' | 'claude';
    readonly effect: string;
  };
  readonly approvalMode: ApprovalMode;
  readonly dagAgentCount: number;
  readonly dagAgentSlots: readonly ComposerAgentSlotSpec[];
  readonly excludedModelIds: readonly string[];
}

export type BuildHandoffScheduleResult =
  | { readonly ok: true; readonly request: CreateScheduleRequest }
  | { readonly ok: false; readonly message: string };

function buildHandoffTrigger(
  values: HandoffScheduleFormValues,
  timezone: string,
):
  | {
      readonly ok: true;
      readonly trigger: ScheduledTrigger;
      readonly cronExpression: string;
      readonly frequencyLabel: string;
    }
  | { readonly ok: false; readonly message: string } {
  if (values.triggerKind === 'cron') {
    const normalized = normalizeFiveFieldCronExpression(values.cronExpression);
    if (normalized === null) {
      return { ok: false, message: i18n.t('admin.scheduleErrors.invalidCron') };
    }
    const parsed = parseCronExpressionToFormState(normalized);
    const trigger: ScheduledTrigger = { kind: 'cron', cronExpression: normalized, timezone };
    const frequencyLabel = buildScheduleFrequencyLabel(
      trigger,
      parsed.cadence,
      parsed.cronTime,
      parsed.weekday,
      parsed.everyNHours,
    );
    return { ok: true, trigger, cronExpression: normalized, frequencyLabel };
  }

  const trimmedOffset = values.offsetMinutesText.trim();
  const offsetNum = /^\d+$/.test(trimmedOffset) ? Number(trimmedOffset) : Number.NaN;
  if (!Number.isSafeInteger(offsetNum) || offsetNum < 5 || offsetNum > 43200) {
    return { ok: false, message: i18n.t('discussionArena.scheduleHandoff.offsetInvalid') };
  }
  const runAtMs = Date.now() + offsetNum * 60_000;
  return {
    ok: true,
    trigger: { kind: 'once', runAtMs, timezone },
    cronExpression: 'once',
    frequencyLabel: `한 번 · ${new Date(runAtMs).toLocaleString()}`,
  };
}

function resolveHandoffSelection(
  defaultSelection: ScheduledModelSelection | undefined,
  fallbackModel: BuildHandoffScheduleParams['fallbackModel'],
): ScheduledModelSelection {
  if (defaultSelection !== undefined) return defaultSelection;
  if (fallbackModel.modelId.trim().length > 0) {
    return {
      modelId: fallbackModel.modelId,
      provider: fallbackModel.provider,
      effect: fallbackModel.effect,
      fastMode: false,
    };
  }
  const catalogDefault = getModelCatalogSnapshot().defaultModel;
  return {
    modelId: catalogDefault.id,
    provider: catalogDefault.provider,
    effect: catalogDefault.defaultEffect,
    fastMode: false,
  };
}

function resolveSelectedTeamBinding(
  selectedTeamId: string,
  organizationTeams: readonly OrganizationTeamOption[],
  defaultTeamPreset: { readonly teamId: string; readonly teamName: string } | null,
): Pick<CreateScheduleRequest, 'teamId' | 'teamName' | 'organizationId'> {
  const cleaned = selectedTeamId.trim();
  if (cleaned.length === 0) return { teamId: null, teamName: null, organizationId: null };
  const matched = organizationTeams.find((team) => team.teamId === cleaned);
  if (matched !== undefined) {
    return { teamId: matched.teamId, teamName: matched.name, organizationId: matched.organizationId };
  }
  if (defaultTeamPreset !== null && defaultTeamPreset.teamId === cleaned) {
    return { teamId: defaultTeamPreset.teamId, teamName: defaultTeamPreset.teamName, organizationId: null };
  }
  return { teamId: cleaned, teamName: null, organizationId: null };
}

export function buildHandoffCreateScheduleRequest(
  params: BuildHandoffScheduleParams,
): BuildHandoffScheduleResult {
  const { values } = params;
  const cleanedTitle = values.title.trim();
  const cleanedAgenda = values.agendaPrompt.trim();
  if (cleanedTitle.length === 0 || cleanedAgenda.length === 0) {
    return { ok: false, message: i18n.t('discussionArena.scheduleHandoff.registerFailed') };
  }
  if (values.actionKind === 'dag' && params.activeWorkspaceScope === null) {
    return {
      ok: false,
      message: i18n.t('discussionArena.scheduleHandoff.workspaceRequiredForDag'),
    };
  }
  const cleanedEscalation = values.escalationReason.trim();
  if (values.requiresCeoApproval && cleanedEscalation.length === 0) {
    return {
      ok: false,
      message: i18n.t('discussionArena.scheduleHandoff.escalationReasonRequired'),
    };
  }

  const triggerBuilt = buildHandoffTrigger(values, localTimezone());
  if (!triggerBuilt.ok) return triggerBuilt;

  const rawWsName = params.activeWorkspaceName?.trim() ?? '';
  const workspaceName = rawWsName.length > 0 ? rawWsName : 'Personal';
  const rawWsPath = params.activeWorkspacePath?.trim() ?? '';
  const workspacePath = rawWsPath.length > 0 ? rawWsPath : null;
  const selection = resolveHandoffSelection(params.defaultSelection, params.fallbackModel);
  const teamBinding = resolveSelectedTeamBinding(
    values.selectedTeamId,
    params.organizationTeams,
    params.defaultTeamPreset,
  );

  try {
    const action = buildScheduledAction({
      kind: values.actionKind,
      prompt: cleanedAgenda,
      workspaceId: params.activeWorkspaceId,
      workspaceName,
      workspacePath,
      workspaceScope: params.activeWorkspaceScope,
      modelId: selection.modelId,
      provider: resolveProviderChoice(selection),
      effect: selection.effect,
      fastMode: selection.fastMode,
      chatApprovalMode: resolveChatApproval(params.approvalMode),
      dagApprovalMode: resolveDagApprovalMode(values.dagWriteAccess, params.approvalMode),
      dagCount: Math.max(1, Math.min(12, Math.trunc(params.dagAgentCount))),
      dagSlots: params.dagAgentSlots,
      dagAuthority: null,
      excludedModelIds: params.excludedModelIds,
      stagedDagWaves: true,
      discussionMaxRounds: values.discussionMaxRounds,
      discussionEnableWebSearch: false,
    });

    return {
      ok: true,
      request: {
        title: cleanedTitle,
        workspaceId: params.activeWorkspaceId,
        workspaceName,
        promptText: cleanedAgenda,
        cronExpression: triggerBuilt.cronExpression,
        frequencyLabel: triggerBuilt.frequencyLabel,
        skillPackageId: null,
        trigger: triggerBuilt.trigger,
        action,
        ...teamBinding,
        createdByKind: 'discussion_handoff',
        sourceSessionId: params.sessionId,
        injectPriorSummary: values.injectPriorSummary,
        requiresCeoApproval: values.requiresCeoApproval,
        escalationReason: values.requiresCeoApproval ? cleanedEscalation : null,
      },
    };
  } catch (error: unknown) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : i18n.t('discussionArena.scheduleHandoff.registerFailed'),
    };
  }
}
