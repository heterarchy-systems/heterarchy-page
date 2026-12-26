import type {
  DiscussionContextPreset,
  DiscussionHarnessContextBudgets,
  DiscussionMultipartySessionFields,
  ResumeDiscussionSessionRequest,
} from '../../api/types';
import type { ModelAvailability } from '../../config/modelAvailability';
import { isBackstageAssistantEventLabel } from './discussionAssistantConfig';
import type { DiscussionLiveSidebarTab } from './DiscussionArenaLiveSidebar';
import type {
  DiscussionPostConclusionMode,
  DiscussionStepLiveTrace,
} from './DiscussionArenaLiveTraceCard';
import type { DiscussionPlanningProgress } from './DiscussionLivePlanningInspector';
import type { DiscussionTurnEditorialMeta } from './discussionArenaPresentation';
import {
  getActiveParticipantRoles,
  resolveSeatModelFromMap,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
} from './discussionRoundtableSeats';
import type { DiscussionRightTabId } from './discussionSessionTypes';
import type {
  ConsoleChatLiveEvent,
  DiscussionActiveStep,
  DiscussionParticipantRole,
  DiscussionReasoningEntry,
  DiscussionResult,
  DiscussionStepSpec,
  DiscussionTurn,
} from './runDiscussion';

export interface ArenaLifecycleFlags {
  readonly isStoppedByUser: boolean;
  readonly showStoppedBanner: boolean;
  readonly isAwaitingBudgetDecision: boolean;
  readonly showErrorAlert: boolean;
  readonly isResumable: boolean;
  readonly needsModelSwap: boolean;
  readonly isManualRecoveryOpen: boolean;
}

export function deduplicateLiveActivities(
  events: readonly ConsoleChatLiveEvent[],
): readonly DiscussionReasoningEntry[] {
  const collected: DiscussionReasoningEntry[] = [];
  for (const event of events) {
    if (
      (event.actionKind === 'lifecycle' || event.actionKind === 'writing') &&
      !isBackstageAssistantEventLabel(event.actionLabel)
    ) {
      continue;
    }
    const detail = event.detail?.trim() ?? null;
    const existsAlready = collected.some(
      (item) =>
        item.actionKind === event.actionKind &&
        item.label === event.actionLabel &&
        item.detail === detail,
    );
    if (!existsAlready) {
      collected.push({ actionKind: event.actionKind, label: event.actionLabel, detail });
    }
  }
  return collected;
}

export function downloadDiscussionMarkdown(filename: string, markdown: string): void {
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

export function mapExternalRightTab(tab: DiscussionRightTabId): DiscussionLiveSidebarTab {
  if (tab === 'compaction') {
    return 'compaction';
  }
  if (tab === 'artifacts') {
    return 'sources';
  }
  return 'summary';
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function resolveArenaPostConclusionMode(params: {
  readonly controlledMode: DiscussionPostConclusionMode | null | undefined;
  readonly internalMode: DiscussionPostConclusionMode | null;
  readonly planningBusy: boolean;
  readonly hasHandoffSection: boolean;
  readonly adrBusy: boolean;
}): DiscussionPostConclusionMode | null {
  if (params.controlledMode !== undefined) return params.controlledMode;
  if (params.internalMode !== null) return params.internalMode;
  if (params.planningBusy || params.hasHandoffSection) return 'planning';
  if (params.adrBusy) return 'memory';
  return null;
}

export function findLatestLiveEventText(
  liveEvents: readonly ConsoleChatLiveEvent[],
  pick: (event: ConsoleChatLiveEvent) => string | null,
): string | null {
  for (let idx = liveEvents.length - 1; idx >= 0; idx -= 1) {
    const ev = liveEvents[idx];
    if (ev === undefined) continue;
    const candidate = pick(ev);
    if (candidate !== null && candidate.trim().length > 0) {
      return candidate;
    }
  }
  return null;
}

export function resolveEffectiveActiveSteps(
  activeSteps: readonly DiscussionActiveStep[] | undefined,
  activeStep: DiscussionActiveStep | null,
): readonly DiscussionActiveStep[] {
  if (activeSteps !== undefined && activeSteps.length > 0) {
    return activeSteps;
  }
  return activeStep !== null ? [activeStep] : [];
}

export function resolveRawVisibleTurns(
  turns: readonly DiscussionTurn[],
  conclusion: DiscussionTurn | undefined,
): readonly DiscussionTurn[] {
  if (conclusion === undefined) {
    return turns;
  }
  return turns.filter((turn, idx) => {
    if (conclusion.turnSeq !== undefined && turn.turnSeq !== undefined) {
      return turn.turnSeq !== conclusion.turnSeq;
    }
    return turn.jobId !== conclusion.jobId || idx !== turns.lastIndexOf(conclusion);
  });
}

export function resolveCurrentRoundNumber(
  allTurnMetas: readonly { readonly meta: DiscussionTurnEditorialMeta }[],
  running: boolean,
  primaryActiveStep: DiscussionActiveStep | null,
): number {
  const highestTurnRound = allTurnMetas.reduce(
    (acc, entry) => Math.max(acc, entry.meta.roundIndex),
    1,
  );
  if (running && primaryActiveStep !== null) {
    return Math.max(highestTurnRound, primaryActiveStep.round);
  }
  return highestTurnRound;
}

export function resolveEffectiveMaxRounds(
  maxRounds: number | undefined,
  steps: readonly DiscussionStepSpec[],
  currentRoundNumber: number,
): number {
  const stepMax = steps.reduce((acc, item) => Math.max(acc, item.round), 1);
  return Math.max(maxRounds ?? 0, stepMax, currentRoundNumber, 1);
}

export function resolveArenaFallbackTrace(
  liveEvents: readonly ConsoleChatLiveEvent[],
  activities: readonly DiscussionReasoningEntry[],
  reasoningSummary: string | null,
  textPreview: string | null,
): DiscussionStepLiveTrace {
  return {
    activities,
    reasoningSummary,
    textPreview,
    latestActionLabel: liveEvents.at(-1)?.actionLabel ?? null,
  };
}

function isIncompleteSessionStatus(
  sessionStatus: 'running' | 'completed' | 'partial' | 'unavailable' | undefined,
  result: DiscussionResult | null,
): boolean {
  return (
    sessionStatus === 'partial' ||
    sessionStatus === 'unavailable' ||
    result?.status === 'partial'
  );
}

function resolveStopAndErrorFlags(params: {
  readonly running: boolean;
  readonly sessionStatus: 'running' | 'completed' | 'partial' | 'unavailable' | undefined;
  readonly result: DiscussionResult | null;
  readonly unavailableMessage: string | null;
  readonly stoppedByUser: boolean;
  readonly pendingExtensionPresent: boolean;
  readonly onResumeMultiparty:
    | ((request: ResumeDiscussionSessionRequest) => Promise<void>)
    | undefined;
  readonly multiparty: DiscussionMultipartySessionFields | undefined;
}): Pick<
  ArenaLifecycleFlags,
  'isStoppedByUser' | 'showStoppedBanner' | 'isAwaitingBudgetDecision' | 'showErrorAlert'
> & { readonly isIncomplete: boolean } {
  const isStoppedByUser = params.stoppedByUser || params.result?.stoppedByUser === true;
  const isIncomplete = isIncompleteSessionStatus(params.sessionStatus, params.result);
  const showStoppedBanner =
    !params.running && !params.pendingExtensionPresent && isIncomplete && isStoppedByUser;
  const isAwaitingBudgetDecision =
    !params.running &&
    params.onResumeMultiparty !== undefined &&
    params.multiparty?.budget?.budgetExhaustedWaiting === true;
  const hasErrorOutcome =
    params.unavailableMessage !== null || params.result?.status === 'partial';
  const showErrorAlert =
    !isStoppedByUser &&
    !isAwaitingBudgetDecision &&
    !params.pendingExtensionPresent &&
    hasErrorOutcome;
  return { isStoppedByUser, isIncomplete, showStoppedBanner, isAwaitingBudgetDecision, showErrorAlert };
}

function resolveHasBlockedCurrentSeat(
  models: DiscussionModelsMap,
  availabilityMap: ReadonlyMap<string, ModelAvailability> | undefined,
): boolean {
  if (availabilityMap === undefined) {
    return false;
  }
  return getActiveParticipantRoles(models).some(
    (role) => availabilityMap.get(resolveSeatModelFromMap(models, role).id)?.usable === false,
  );
}

export function resolveArenaLifecycleFlags(params: {
  readonly running: boolean;
  readonly sessionId: string | null;
  readonly sessionStatus: 'running' | 'completed' | 'partial' | 'unavailable' | undefined;
  readonly result: DiscussionResult | null;
  readonly conclusion: DiscussionTurn | undefined;
  readonly steps: readonly DiscussionStepSpec[];
  readonly unavailableMessage: string | null;
  readonly stoppedByUser: boolean;
  readonly pendingExtensionPresent: boolean;
  readonly onResumeMultiparty:
    | ((request: ResumeDiscussionSessionRequest) => Promise<void>)
    | undefined;
  readonly multiparty: DiscussionMultipartySessionFields | undefined;
  readonly models: DiscussionModelsMap;
  readonly quotaExhaustedRole: DiscussionParticipantRole | null;
  readonly availabilityMap: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly manualRecoverySessionId: string | null;
}): ArenaLifecycleFlags {
  const stopAndError = resolveStopAndErrorFlags(params);
  const hasUnfinishedStep =
    params.steps.length === 0 || params.steps.some((step) => step.status !== 'completed');
  const canContinue = params.quotaExhaustedRole !== null || hasUnfinishedStep;
  const isResumable =
    !params.running &&
    params.sessionId !== null &&
    params.conclusion === undefined &&
    stopAndError.isIncomplete &&
    canContinue;
  const needsModelSwap =
    params.quotaExhaustedRole !== null ||
    resolveHasBlockedCurrentSeat(params.models, params.availabilityMap);
  const isManualRecoveryOpen =
    params.sessionId !== null && params.manualRecoverySessionId === params.sessionId;

  return {
    isStoppedByUser: stopAndError.isStoppedByUser,
    showStoppedBanner: stopAndError.showStoppedBanner,
    isAwaitingBudgetDecision: stopAndError.isAwaitingBudgetDecision,
    showErrorAlert: stopAndError.showErrorAlert,
    isResumable,
    needsModelSwap,
    isManualRecoveryOpen,
  };
}

export function buildDefaultPlanningProgress(params: {
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly turnCount: number;
  readonly preparingLabel: string;
}): DiscussionPlanningProgress {
  return {
    startedAtMs: 0,
    elapsedMs: 0,
    moderatorModelId: params.models.moderator.id,
    moderatorModelName: params.models.moderator.displayName,
    effect: params.effects.moderator,
    turnCount: params.turnCount,
    citedPaths: [],
    promptChars: 0,
    liveEvents: [],
    latestActionKind: 'thinking',
    latestActionLabel: params.preparingLabel,
    latestDetail: null,
    latestReasoning: null,
    latestDraftPreview: null,
  };
}

export interface ArenaSidebarContextProps {
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly contextBudgets?: DiscussionHarnessContextBudgets | null | undefined;
}
