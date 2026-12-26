import type { TFunction } from 'i18next';
import { triggerDesktopNotification } from '../../api/desktopNotifications';
import type {
  DiscussionCompactionItem,
  DiscussionContextPreset,
  DiscussionRound1Mode,
  DiscussionSessionResponse,
} from '../../api/types';
import { requireLoadedModelCatalog, type ModelCatalogSnapshot } from '../../config/modelCatalog';
import { i18n } from '../../i18n';
import type { DiscussionStepLiveTrace } from './DiscussionArenaView';
import { deriveConciseDiscussionTitle } from './discussionArenaPresentation';
import {
  spreadOptionalAssistants,
  type DiscussionAssistantsMap,
  type DiscussionDebaterRole,
} from './discussionAssistantConfig';
import { notifyCompletedDiscussion } from './discussionCompletionNotifications';
import {
  buildCreateTriadRequestFields,
  mergeV2MetaForSnapshot,
  resolveDiscussionContextPreset,
  resolveSnapshotBooleanOptionFields,
  type ActiveSessionMeta,
  type DiscussionSessionV2Meta,
} from './discussionRoomMultipartyHelpers';
import type {
  DiscussionRoomProps,
  DiscussionState,
  SkillTriggerMatch,
} from './discussionRoomTypes';
import {
  buildActiveSeatSkillsMap,
  buildRequestedPersonasForActiveSeats,
  getActiveExtraDebaterRoles,
  normalizeActiveEffects,
  resolveSeatEffectFromMap,
  resolveSeatModelFromMap,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
} from './discussionRoundtableSeats';
import type {
  DiscussionCitationPreviewParams,
  DiscussionSessionSnapshot,
} from './discussionSessionTypes';
import { resolveEffectiveDiscussionStartedAtMs } from './discussionStopHelpers';
import { clampModelEffect } from './orchestrationPromptBuilders';
import {
  collectLiveActivities,
  harnessStepsToStepSpecs,
  type ConsoleChatLiveEvent,
  type DiscussionActiveStep,
  type DiscussionHarnessTemplate,
  type DiscussionParticipantRole,
  type DiscussionReasoningEntry,
  type DiscussionRequest,
  type DiscussionResult,
  type DiscussionRoomClient,
  type DiscussionStepSpec,
  type DiscussionTurn,
} from './runDiscussion';

export function buildDefaultDiscussionEffects(catalog: ModelCatalogSnapshot): DiscussionEffectsMap {
  const seatDefaults = requireLoadedModelCatalog(catalog).discussionSeatDefaults;
  return {
    a: seatDefaults.a.defaultEffect,
    moderator: seatDefaults.moderator.defaultEffect,
    b: seatDefaults.b.defaultEffect,
  };
}

export function optionalImagePathsField(
  paths: readonly string[],
): { readonly imagePaths?: readonly string[] | undefined } {
  return paths.length > 0 ? { imagePaths: paths } : {};
}

export function detectSkillTrigger(text: string): SkillTriggerMatch | null {
  const match = /(?:^|\s)([$])([^\s]*)$|(?:^|\s)(\/)([^\s]*)$/.exec(text);
  if (match === null) return null;
  const full = match[0];
  const offset = full.startsWith(' ') || full.startsWith('\n') || full.startsWith('\t') ? 1 : 0;
  const startIndex = match.index + offset;
  if (match[1] === '$') return { prefix: '$', query: match[2] ?? '', startIndex };
  if (match[3] === '/') return { prefix: '/', query: match[4] ?? '', startIndex };
  return null;
}

export function formatDurationClock(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function buildFallbackActiveStep(
  steps: readonly DiscussionStepSpec[],
  models: DiscussionModelsMap,
  effects: DiscussionEffectsMap,
): DiscussionActiveStep {
  const spec = steps[0];
  const role: DiscussionParticipantRole = spec?.role ?? 'moderator';
  const model = resolveSeatModelFromMap(models, role);
  return {
    stepIndex: spec?.stepIndex ?? 0,
    totalSteps: Math.max(steps.length, 1),
    round: spec?.round ?? 1,
    role,
    shortLabel: spec?.shortLabel ?? i18n.t('discussionRoom.room.fallbackStepShort'),
    title: spec?.title ?? i18n.t('discussionRoom.room.fallbackStepTitle'),
    modelId: model.id,
    modelDisplayName: model.displayName,
    effect: clampModelEffect(model, resolveSeatEffectFromMap(models, effects, role)),
  };
}

export function mergeStepActivities(
  existing: readonly DiscussionReasoningEntry[],
  incoming: readonly DiscussionReasoningEntry[],
): readonly DiscussionReasoningEntry[] {
  if (incoming.length === 0) return existing;
  const merged = [...existing];
  for (const item of incoming) {
    const exists = merged.some(
      (prev) =>
        prev.actionKind === item.actionKind &&
        prev.label === item.label &&
        prev.detail === item.detail,
    );
    if (!exists) merged.push(item);
  }
  return merged;
}

export function deriveDiscussionTitle(goalText: string): string {
  return deriveConciseDiscussionTitle(undefined, goalText).title;
}

export function resolveStateStoppedByUser(state: DiscussionState): boolean | undefined {
  if (state.kind === 'unavailable') return state.stoppedByUser;
  if (state.kind === 'result') return state.result.stoppedByUser;
  return undefined;
}

export function deriveDiscussionSnapshotStatus(
  stateKind: DiscussionState['kind'],
  resultStatus: DiscussionResult['status'] | undefined,
): DiscussionSessionSnapshot['status'] {
  if (stateKind === 'running') return 'running';
  if (stateKind === 'unavailable') return 'unavailable';
  return resultStatus === 'completed' ? 'completed' : 'partial';
}

export function buildArenaIntegratedPanelProps(input: {
  readonly requestMaxRounds: number | undefined;
  readonly effectiveMaxRounds: number;
  readonly trimmedWorkspacePath: string;
  readonly contextPreset: DiscussionContextPreset;
  readonly contextBudgets: DiscussionHarnessTemplate['contextBudgets'];
  readonly stateV2: DiscussionSessionV2Meta | undefined;
  readonly discussionClient: DiscussionRoomClient | undefined;
  readonly onCreateCompaction: ((sessionId: string, focusNote?: string | null) => Promise<void>) | undefined;
  readonly onVerifyCitations: DiscussionRoomProps['onVerifyCitations'];
  readonly onOpenCitationPreview: DiscussionRoomProps['onOpenCitationPreview'];
  readonly fallbackOpenPreview: (params: DiscussionCitationPreviewParams) => void;
}): {
  readonly maxRounds: number;
  readonly activeWorkspacePath: string | null;
  readonly parentSessionId: string | null;
  readonly contextPreset: DiscussionContextPreset;
  readonly contextBudgets: DiscussionHarnessTemplate['contextBudgets'];
  readonly compactions: readonly DiscussionCompactionItem[] | undefined;
  readonly onCreateCompaction: ((sessionId: string, focusNote?: string | null) => Promise<void>) | undefined;
  readonly onVerifyCitations: DiscussionRoomProps['onVerifyCitations'];
  readonly onOpenCitationPreview: DiscussionRoomProps['onOpenCitationPreview'];
} {
  return {
    maxRounds: input.requestMaxRounds ?? input.effectiveMaxRounds,
    activeWorkspacePath: input.trimmedWorkspacePath.length > 0 ? input.trimmedWorkspacePath : null,
    parentSessionId: input.stateV2?.parentSessionId ?? null,
    contextPreset: input.contextPreset,
    contextBudgets: input.contextBudgets,
    compactions: input.stateV2?.compactions,
    onCreateCompaction:
      input.discussionClient?.createCompaction !== undefined ? input.onCreateCompaction : undefined,
    onVerifyCitations: input.onVerifyCitations ?? input.discussionClient?.verifyCitations,
    onOpenCitationPreview:
      input.discussionClient?.readSourceSnippet !== undefined
        ? (input.onOpenCitationPreview ?? input.fallbackOpenPreview)
        : undefined,
  };
}

export function buildStepActivitiesMap(
  session: DiscussionSessionResponse,
  stepActivities: ReadonlyMap<number, readonly DiscussionReasoningEntry[]>,
): ReadonlyMap<string, readonly DiscussionReasoningEntry[]> {
  const byJobId = new Map<string, readonly DiscussionReasoningEntry[]>();
  const matchedStepIndices = new Set<number>();
  let modelTurnIdx = 0;
  for (const turn of session.turns) {
    if (turn.role === 'human') continue;
    const matchedStep =
      session.steps.find(
        (step) =>
          !matchedStepIndices.has(step.stepIndex) &&
          step.role === turn.role &&
          step.round === turn.roundIndex &&
          (turn.stepLabel === null || step.shortLabel === turn.stepLabel),
      ) ?? session.steps[modelTurnIdx];
    if (matchedStep !== undefined) matchedStepIndices.add(matchedStep.stepIndex);
    const entries = stepActivities.get(matchedStep?.stepIndex ?? modelTurnIdx);
    if (entries !== undefined && entries.length > 0) byJobId.set(turn.jobId, entries);
    modelTurnIdx += 1;
  }
  return byJobId;
}

export function emitSessionTransitionNotification(
  prevStatus: { readonly sessionId: string; readonly status: DiscussionSessionResponse['status'] } | null,
  session: DiscussionSessionResponse,
  t: TFunction,
): void {
  if (
    prevStatus === null ||
    prevStatus.sessionId !== session.sessionId ||
    prevStatus.status !== 'running' ||
    session.status === 'running'
  ) {
    return;
  }
  if (session.status === 'completed') {
    notifyCompletedDiscussion({ session, t });
    return;
  }
  if (session.pendingExtension != null) {
    const ext = session.pendingExtension;
    const trimmedReason = ext.reason.trim();
    void triggerDesktopNotification(
      t('discussionRoom.room.notifyExtensionTitle'),
      trimmedReason.length > 0
        ? trimmedReason
        : t('discussionRoom.room.notifyExtensionBody', { title: session.title, rounds: String(ext.suggestedExtraRounds) }),
      { category: 'discussion', tone: 'info', targetSessionId: session.sessionId, epochNumber: ext.epochNumber, dedupeKey: `disc-ext:${session.sessionId}:${String(ext.epochNumber)}` },
    );
    return;
  }
  if (session.quotaExhaustedRole != null) {
    void triggerDesktopNotification(t('discussionRoom.room.notifyPausedTitle'), t('discussionRoom.room.notifyPausedBody'), { category: 'discussion', tone: 'warning', targetSessionId: session.sessionId });
    return;
  }
  if (!session.stoppedByUser) {
    const body = session.unavailableMessage !== null && session.unavailableMessage.trim().length > 0
      ? session.unavailableMessage
      : t('discussionRoom.room.notifyPausedBody');
    void triggerDesktopNotification(t('discussionRoom.room.notifyPausedTitle'), body, { category: 'discussion', tone: 'warning', targetSessionId: session.sessionId });
  }
}

export function appendLiveEventToRunningState(
  previous: DiscussionState,
  sessionId: string,
  stepIndex: number,
  event: ConsoleChatLiveEvent,
): DiscussionState {
  if (previous.kind !== 'running' || previous.sessionId !== sessionId) return previous;
  const alreadyInGlobal = previous.liveEvents.some(
    (ev) => ev.sequence === event.sequence && ev.eventType === event.eventType,
  );
  const existingStepEvents = previous.liveEventsByStep[stepIndex] ?? [];
  const alreadyInStep = existingStepEvents.some(
    (ev) => ev.sequence === event.sequence && ev.eventType === event.eventType,
  );
  if (alreadyInGlobal && alreadyInStep) return previous;
  return {
    ...previous,
    liveEvents: alreadyInGlobal ? previous.liveEvents : [...previous.liveEvents.slice(-119), event],
    liveEventsByStep: alreadyInStep
      ? previous.liveEventsByStep
      : { ...previous.liveEventsByStep, [stepIndex]: [...existingStepEvents.slice(-119), event] },
  };
}

export function resolveLiveTracesByStep(state: DiscussionState): ReadonlyMap<number, DiscussionStepLiveTrace> {
  const map = new Map<number, DiscussionStepLiveTrace>();
  if (state.kind !== 'running') return map;
  for (const [key, stepEvents] of Object.entries(state.liveEventsByStep)) {
    const stepIndex = Number(key);
    if (!Number.isFinite(stepIndex)) continue;
    const reversed = [...stepEvents].reverse();
    map.set(stepIndex, {
      activities: collectLiveActivities(stepEvents),
      reasoningSummary: reversed.find((ev) => ev.reasoningSummary !== null && ev.reasoningSummary.trim().length > 0)?.reasoningSummary ?? null,
      textPreview: reversed.find((ev) => ev.textPreview !== null && ev.textPreview.trim().length > 0)?.textPreview ?? null,
      latestActionLabel: stepEvents.at(-1)?.actionLabel ?? null,
    });
  }
  return map;
}

function pickOptional<K extends keyof DiscussionSessionSnapshot>(
  key: K,
  value: DiscussionSessionSnapshot[K] | undefined,
): Partial<DiscussionSessionSnapshot> {
  return value === undefined ? {} : { [key]: value };
}

function resolveV2Value<T>(primary: T | undefined, fallback: T | undefined): T | undefined {
  return primary !== undefined ? primary : fallback;
}

function buildSnapshotIdentityV2(
  stateV2: DiscussionSessionV2Meta | undefined,
  meta: ActiveSessionMeta,
  stateResult: DiscussionResult | null,
): Partial<DiscussionSessionSnapshot> {
  return {
    ...pickOptional('personas', resolveV2Value(stateV2?.appliedPersonas, meta.personas)),
    ...pickOptional('parentSessionId', resolveV2Value(stateV2?.parentSessionId, meta.parentSessionId)),
    ...pickOptional('forkedFromTurnSeq', resolveV2Value(stateV2?.forkedFromTurnSeq, meta.forkedFromTurnSeq)),
    ...pickOptional('branchLabel', resolveV2Value(stateV2?.branchLabel, meta.branchLabel)),
    ...pickOptional(
      'quotaExhaustedRole',
      resolveV2Value(resolveV2Value(stateV2?.quotaExhaustedRole, meta.quotaExhaustedRole), stateResult?.quotaExhaustedRole),
    ),
    ...pickOptional('adrReceipt', resolveV2Value(stateV2?.adrReceipt, meta.adrReceipt)),
  };
}

function buildSnapshotProgressV2(
  stateV2: DiscussionSessionV2Meta | undefined,
  meta: ActiveSessionMeta,
): Partial<DiscussionSessionSnapshot> {
  return {
    ...pickOptional('compactions', resolveV2Value(stateV2?.compactions, meta.compactions)),
    ...pickOptional('epochCompletions', resolveV2Value(stateV2?.epochCompletions, meta.epochCompletions)),
    ...pickOptional('latestCompletion', resolveV2Value(stateV2?.latestCompletion, meta.latestCompletion)),
    ...pickOptional('pendingExtension', resolveV2Value(stateV2?.pendingExtension, meta.pendingExtension)),
    ...pickOptional('lastInterventionReceipt', resolveV2Value(stateV2?.lastInterventionReceipt, meta.lastInterventionReceipt)),
    ...pickOptional('planHistory', resolveV2Value(stateV2?.planHistory, meta.planHistory)),
  };
}

function resolveSnapshotStoppedByUser(
  stateKind: Exclude<DiscussionState['kind'], 'idle'>,
  unavailableStoppedByUser: boolean | undefined,
  result: DiscussionResult | null,
): boolean | undefined {
  if (stateKind === 'unavailable') return unavailableStoppedByUser;
  if (stateKind === 'result') return result?.stoppedByUser;
  return undefined;
}

function buildSnapshotPresetFields(
  request: DiscussionRequest,
  meta: ActiveSessionMeta,
): Partial<DiscussionSessionSnapshot> {
  const presetId = resolveV2Value(meta.presetId, request.presetId) ?? undefined;
  const maxRounds = resolveV2Value(meta.maxRounds, request.maxRounds);
  return {
    ...pickOptional('presetId', presetId),
    ...pickOptional('maxRounds', maxRounds),
    ...resolveSnapshotBooleanOptionFields(meta, request),
  };
}

export function buildSessionSnapshotFromState(params: {
  readonly stateKind: Exclude<DiscussionState['kind'], 'idle'>;
  readonly sessionId: string;
  readonly request: DiscussionRequest;
  readonly steps: readonly DiscussionStepSpec[];
  readonly turns: readonly DiscussionTurn[] | null;
  readonly result: DiscussionResult | null;
  readonly activeStep: DiscussionActiveStep | null;
  readonly activeSteps: readonly DiscussionActiveStep[] | undefined;
  readonly stateV2: DiscussionSessionV2Meta | undefined;
  readonly unavailableMessage: string | null;
  readonly unavailableStoppedByUser: boolean | undefined;
  readonly roundCounter: number;
  readonly meta: ActiveSessionMeta;
}): DiscussionSessionSnapshot {
  const { stateKind, sessionId, request, steps, turns, result, activeStep, activeSteps, stateV2, unavailableMessage, unavailableStoppedByUser, roundCounter, meta } = params;
  const stopped = resolveSnapshotStoppedByUser(stateKind, unavailableStoppedByUser, result);
  return {
    sessionId,
    requestId: request.requestId,
    workspaceId: request.workspaceId ?? null,
    workspaceName: request.workspaceName ?? null,
    workspacePath: request.workspacePath ?? null,
    title: deriveDiscussionTitle(request.goal),
    goal: request.goal,
    ...buildSnapshotPresetFields(request, meta),
    models: request.models,
    effects: normalizeActiveEffects(request.models, request.effects),
    ...spreadOptionalAssistants(request.assistants),
    attachedSkillIds: request.attachedSkills ?? [],
    steps,
    turns: turns ?? [],
    activeStep,
    ...pickOptional('activeSteps', activeSteps),
    status: deriveDiscussionSnapshotStatus(stateKind, result?.status),
    result,
    unavailableMessage,
    ...(stopped === true ? { stoppedByUser: true } : {}),
    roundCounter,
    ...buildSnapshotIdentityV2(stateV2, meta, result),
    ...buildSnapshotProgressV2(stateV2, meta),
    ...mergeV2MetaForSnapshot(stateV2, meta),
    ...pickOptional('favorite', meta.favorite),
    ...pickOptional('startedAtMs', meta.startedAtMs),
    ...pickOptional('stepStartedAtMs', meta.stepStartedAtMs),
    updatedAtMs: Date.now(),
  };
}

function sameNullable<T>(left: T | null | undefined, right: T | null | undefined): boolean {
  return (left ?? null) === (right ?? null);
}

function hasSameV4RestoreMeta(
  stateV2: DiscussionSessionV2Meta | undefined,
  incoming: DiscussionSessionSnapshot,
): boolean {
  return (
    sameNullable(stateV2?.quotaExhaustedRole, incoming.quotaExhaustedRole) &&
    sameNullable(stateV2?.pendingExtension?.epochNumber, incoming.pendingExtension?.epochNumber) &&
    sameNullable(stateV2?.latestCompletion?.conclusionTurnSeq, incoming.latestCompletion?.conclusionTurnSeq) &&
    sameNullable(stateV2?.lastInterventionReceipt?.requestId, incoming.lastInterventionReceipt?.requestId) &&
    (incoming.planHistory?.length ?? 0) <= (stateV2?.planHistory?.length ?? 0)
  );
}

function hasSameRestoreProgress(params: {
  readonly incoming: DiscussionSessionSnapshot;
  readonly activeStreamSessionId: string | null;
  readonly stateTurns: readonly DiscussionTurn[] | null;
  readonly stateSteps: readonly DiscussionStepSpec[] | null;
  readonly compactionsCount: number;
}): boolean {
  const { incoming, activeStreamSessionId, stateTurns, stateSteps, compactionsCount } = params;
  const incomingHasStatuses = incoming.steps.some((step) => step.status !== undefined);
  const currentHasStatuses = (stateSteps ?? []).some((step) => step.status !== undefined);
  const streamMatches = incoming.status !== 'running' || activeStreamSessionId === incoming.sessionId;
  return (
    streamMatches &&
    incoming.turns.length <= (stateTurns?.length ?? 0) &&
    incoming.steps.length <= (stateSteps?.length ?? 0) &&
    (!incomingHasStatuses || currentHasStatuses) &&
    (incoming.compactions?.length ?? 0) <= compactionsCount
  );
}

export function shouldSkipRestoreSession(params: {
  readonly incoming: DiscussionSessionSnapshot;
  readonly activeSessionId: string | null;
  readonly activeStreamSessionId: string | null;
  readonly stateKind: DiscussionState['kind'];
  readonly stateTurns: readonly DiscussionTurn[] | null;
  readonly stateSteps: readonly DiscussionStepSpec[] | null;
  readonly stateResult: DiscussionResult | null;
  readonly stateV2: DiscussionSessionV2Meta | undefined;
  readonly stateUnavailableMessage: string | null;
  readonly stateUnavailableStoppedByUser: boolean | undefined;
}): boolean {
  const { incoming, activeSessionId, activeStreamSessionId, stateKind, stateTurns, stateSteps, stateResult, stateV2, stateUnavailableMessage, stateUnavailableStoppedByUser } = params;
  if (activeSessionId !== incoming.sessionId) return false;
  const currentStatus = stateKind === 'idle' ? null : deriveDiscussionSnapshotStatus(stateKind, stateResult?.status);
  const currentStopped =
    stateKind === 'idle'
      ? false
      : resolveSnapshotStoppedByUser(stateKind, stateUnavailableStoppedByUser, stateResult) === true;
  const currentMsg = stateKind === 'unavailable' ? stateUnavailableMessage : (stateResult?.error ?? null);
  return (
    currentStatus === incoming.status &&
    currentStopped === (incoming.stoppedByUser === true) &&
    currentMsg === incoming.unavailableMessage &&
    hasSameV4RestoreMeta(stateV2, incoming) &&
    hasSameRestoreProgress({
      incoming,
      activeStreamSessionId,
      stateTurns,
      stateSteps,
      compactionsCount: stateV2?.compactions?.length ?? 0,
    })
  );
}

function buildRestoredRequest(session: DiscussionSessionSnapshot): DiscussionRequest {
  const trimmedName = session.workspaceName?.trim() ?? '';
  const trimmedPath = session.workspacePath?.trim() ?? '';
  return {
    requestId: session.result?.requestId ?? session.sessionId,
    goal: session.goal,
    models: session.models,
    effects: session.effects,
    ...spreadOptionalAssistants(session.assistants),
    enableWebSearch: session.enableWebSearch ?? true,
    enableUiMockups: session.enableUiMockups ?? false,
    contextPreset: resolveDiscussionContextPreset(session.contextPreset),
    ...(session.maxRounds !== undefined ? { maxRounds: session.maxRounds } : {}),
    ...(session.presetId !== undefined ? { presetId: session.presetId } : {}),
    ...(session.attachedSkillIds.length > 0 ? { attachedSkills: session.attachedSkillIds } : {}),
    ...(session.workspaceId !== null ? { workspaceId: session.workspaceId } : {}),
    ...(trimmedName.length > 0 ? { workspaceName: session.workspaceName ?? trimmedName } : {}),
    ...(trimmedPath.length > 0 ? { workspacePath: session.workspacePath ?? trimmedPath } : {}),
  };
}

function buildRestoredResult(session: DiscussionSessionSnapshot, requestId: string): DiscussionResult {
  if (session.result !== null) {
    return session.stoppedByUser === true && session.result.stoppedByUser !== true
      ? { ...session.result, stoppedByUser: true }
      : session.result;
  }
  return {
    requestId,
    status: session.status === 'completed' ? 'completed' : 'partial',
    turns: session.turns,
    ...(session.stoppedByUser ? { stoppedByUser: true } : {}),
    ...(session.unavailableMessage !== null ? { error: session.unavailableMessage } : {}),
    ...(session.quotaExhaustedRole != null ? { quotaExhaustedRole: session.quotaExhaustedRole } : {}),
  };
}

export function buildRestoredDiscussionState(params: {
  readonly session: DiscussionSessionSnapshot;
  readonly harness: DiscussionHarnessTemplate | null;
  readonly v2Meta: DiscussionSessionV2Meta;
  readonly fallbackError: string;
}): DiscussionState {
  const { session, harness, v2Meta, fallbackError } = params;
  const fallbackSteps = harness !== null ? harnessStepsToStepSpecs(harness) : [];
  const steps = session.steps.length > 0 ? session.steps : fallbackSteps;
  const request = buildRestoredRequest(session);
  if (session.status === 'running') {
    const startedAtMs = resolveEffectiveDiscussionStartedAtMs(session.startedAtMs, session.stepStartedAtMs, session.updatedAtMs);
    const activeStep = session.activeStep ?? buildFallbackActiveStep(steps, session.models, session.effects);
    const activeSteps = session.activeSteps !== undefined && session.activeSteps.length > 0 ? session.activeSteps : [activeStep];
    return { kind: 'running', sessionId: session.sessionId, request, steps, turns: session.turns, liveEvents: [], liveEventsByStep: {}, startedAtMs, stepStartedAtMs: session.stepStartedAtMs ?? startedAtMs, activeStep, activeSteps, roundCounter: session.roundCounter, v2: v2Meta };
  }
  if (session.status === 'unavailable') {
    return { kind: 'unavailable', sessionId: session.sessionId, request, steps, message: session.unavailableMessage ?? fallbackError, ...(session.stoppedByUser ? { stoppedByUser: true } : {}), roundCounter: session.roundCounter, v2: v2Meta };
  }
  return { kind: 'result', sessionId: session.sessionId, request, steps, result: buildRestoredResult(session, request.requestId), roundCounter: session.roundCounter, v2: v2Meta };
}

export function buildCreateDiscussionRequest(params: {
  readonly goalText: string;
  readonly imagePaths: readonly string[];
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly assistants: DiscussionAssistantsMap;
  readonly moderatorSkillIds: readonly string[];
  readonly debaterSkills: Readonly<Record<DiscussionDebaterRole, readonly string[]>>;
  readonly round1Mode: DiscussionRound1Mode;
  readonly selectedModeratorPromptId: string;
  readonly selectedPersonaIds: {
    readonly a: string | null;
    readonly moderator: string | null;
    readonly b: string | null;
    readonly c?: string | null | undefined;
    readonly d?: string | null | undefined;
    readonly e?: string | null | undefined;
  };
  readonly selectedTriadPersonaId: string | null;
  readonly enableWebSearch: boolean;
  readonly enableUiMockups: boolean;
  readonly contextPreset: DiscussionContextPreset;
  readonly activePreset: string | null;
  readonly effectiveMaxRounds: number;
  readonly attachedSkillIds: readonly string[];
  readonly activeWorkspaceId: string | null;
  readonly activeWorkspaceName: string | null;
  readonly activeWorkspacePath: string | null;
}): DiscussionRequest {
  const activeExtras = getActiveExtraDebaterRoles(params.models);
  const normalizedEffects = normalizeActiveEffects(params.models, params.effects);
  const requestedPersonas = buildRequestedPersonasForActiveSeats(params.selectedPersonaIds, params.selectedTriadPersonaId, activeExtras);
  const triadFields = buildCreateTriadRequestFields({
    moderatorSystemPromptId: params.selectedModeratorPromptId,
    workspaceId: params.activeWorkspaceId,
    workspaceName: params.activeWorkspaceName,
    workspacePath: params.activeWorkspacePath,
  });
  return {
    requestId: crypto.randomUUID(),
    goal: params.goalText,
    models: params.models,
    effects: normalizedEffects,
    assistants: params.assistants,
    seatSkills: buildActiveSeatSkillsMap(params.moderatorSkillIds, params.debaterSkills, activeExtras),
    ...(activeExtras.length > 0 ? { round1Mode: params.round1Mode } : {}),
    ...triadFields,
    ...(requestedPersonas !== undefined ? { personas: requestedPersonas } : {}),
    enableWebSearch: params.enableWebSearch,
    enableUiMockups: params.enableUiMockups,
    contextPreset: params.contextPreset,
    ...(params.activePreset !== null ? { presetId: params.activePreset } : {}),
    maxRounds: params.effectiveMaxRounds,
    ...(params.attachedSkillIds.length > 0 ? { attachedSkills: params.attachedSkillIds } : {}),
    ...optionalImagePathsField(params.imagePaths),
    ...(params.activeWorkspaceId !== null ? { workspaceId: params.activeWorkspaceId } : {}),
    ...(params.activeWorkspaceName !== null && params.activeWorkspaceName.trim().length > 0 ? { workspaceName: params.activeWorkspaceName } : {}),
    ...(params.activeWorkspacePath !== null && params.activeWorkspacePath.trim().length > 0 ? { workspacePath: params.activeWorkspacePath } : {}),
  };
}
