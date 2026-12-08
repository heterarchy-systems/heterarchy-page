import { GatewayHttpError } from '../../api/gatewayErrors';
import type {
  ConsoleChatLiveEvent,
  DiscussionPlanHandoffLiveEvent,
  DiscussionPlanHandoffResponse,
  DiscussionPlanHandoffStartedEvent,
  DiscussionPlanHandoffStreamFrame,
  DiscussionPlanHistoryItem,
  PlanDiscussionHandoffRequest,
} from '../../api/types';
import { findBenchmarkModelByIdOrName } from '../../config/modelCatalog';
import type {
  DiscussionPlanningProgress,
  DiscussionPlanningTrace,
} from './DiscussionLivePlanningInspector';
import type { DiscussionRoomClient } from './runDiscussion';

export interface InFlightPlanHandoff {
  readonly sessionId: string;
  readonly runNonce: number;
  readonly controller: AbortController;
  readonly clientStartedAtMs: number;
  readonly latestProgress: DiscussionPlanningProgress;
}

export interface CompletedPlanHandoff {
  readonly draft: DiscussionPlanHandoffResponse;
  readonly resolvedPlanId: string;
  readonly trace: DiscussionPlanningTrace | null;
  readonly historyItem: DiscussionPlanHistoryItem;
}

export interface RestoredPlanHandoffViewState {
  readonly planHistory: readonly DiscussionPlanHistoryItem[] | undefined;
  readonly planDraft: DiscussionPlanHandoffResponse | null;
  readonly activePlanId: string | null;
  readonly planningTrace: DiscussionPlanningTrace | null;
  readonly planningBusy: boolean;
  readonly planningProgress: DiscussionPlanningProgress | null;
  readonly postConclusionMode: 'planning' | null;
  readonly handoffStage: 'planning_review';
  readonly handoffError: string | null;
}

export interface ResolvedSnapshotPlanDraft {
  readonly draft: DiscussionPlanHandoffResponse;
  readonly planId: string;
  readonly trace: DiscussionPlanningTrace | null;
}

export class DiscussionPlanHandoffRegistry {
  private nextRunNonce = 0;
  private readonly inFlight = new Map<string, InFlightPlanHandoff>();
  private readonly completed = new Map<string, CompletedPlanHandoff>();
  private readonly failed = new Map<string, string>();

  start(sessionId: string, initialProgress: DiscussionPlanningProgress): InFlightPlanHandoff {
    const prior = this.inFlight.get(sessionId);
    if (prior !== undefined) {
      this.inFlight.delete(sessionId);
      prior.controller.abort();
    }
    this.failed.delete(sessionId);
    const runNonce = ++this.nextRunNonce;
    const controller = new AbortController();
    const entry: InFlightPlanHandoff = {
      sessionId,
      runNonce,
      controller,
      clientStartedAtMs: initialProgress.clientStartedAtMs ?? initialProgress.startedAtMs,
      latestProgress: initialProgress,
    };
    this.inFlight.set(sessionId, entry);
    return entry;
  }

  isActiveRun(sessionId: string, runNonce: number): boolean {
    const entry = this.inFlight.get(sessionId);
    return entry !== undefined && entry.runNonce === runNonce && !entry.controller.signal.aborted;
  }

  updateProgress(
    sessionId: string,
    runNonce: number,
    updater: (current: DiscussionPlanningProgress) => DiscussionPlanningProgress,
  ): DiscussionPlanningProgress | null {
    const entry = this.inFlight.get(sessionId);
    if (entry === undefined || entry.runNonce !== runNonce || entry.controller.signal.aborted) {
      return null;
    }
    const nextProgress = updater(entry.latestProgress);
    this.inFlight.set(sessionId, {
      ...entry,
      latestProgress: nextProgress,
    });
    return nextProgress;
  }

  complete(sessionId: string, runNonce: number, result: CompletedPlanHandoff): boolean {
    const entry = this.inFlight.get(sessionId);
    if (entry === undefined || entry.runNonce !== runNonce || entry.controller.signal.aborted) {
      return false;
    }
    this.inFlight.delete(sessionId);
    this.failed.delete(sessionId);
    this.completed.set(sessionId, result);
    return true;
  }

  fail(sessionId: string, runNonce: number, message: string): boolean {
    const entry = this.inFlight.get(sessionId);
    if (entry === undefined || entry.runNonce !== runNonce || entry.controller.signal.aborted) {
      return false;
    }
    this.inFlight.delete(sessionId);
    this.failed.set(sessionId, message);
    return true;
  }

  cancel(sessionId: string): boolean {
    this.failed.delete(sessionId);
    const entry = this.inFlight.get(sessionId);
    if (entry === undefined) {
      return false;
    }
    this.inFlight.delete(sessionId);
    entry.controller.abort();
    return true;
  }

  cancelAll(): void {
    const entries = Array.from(this.inFlight.values());
    this.inFlight.clear();
    for (const entry of entries) {
      entry.controller.abort();
    }
  }

  getInFlight(sessionId: string): InFlightPlanHandoff | undefined {
    return this.inFlight.get(sessionId);
  }

  getCompleted(sessionId: string): CompletedPlanHandoff | undefined {
    return this.completed.get(sessionId);
  }

  takeFailed(sessionId: string): string | undefined {
    const message = this.failed.get(sessionId);
    if (message !== undefined) {
      this.failed.delete(sessionId);
    }
    return message;
  }

  clearCompleted(sessionId: string): void {
    this.completed.delete(sessionId);
  }
}

export function isHttpNotFoundError(error: unknown): boolean {
  if (error instanceof GatewayHttpError) {
    return error.status === 404;
  }
  return typeof error === 'object' && error !== null && 'status' in error && error.status === 404;
}

export function mergePlanningLiveEvent(
  events: readonly ConsoleChatLiveEvent[],
  incoming: ConsoleChatLiveEvent,
): readonly ConsoleChatLiveEvent[] {
  const existingIndex = events.findIndex(
    (ev) => ev.sequence === incoming.sequence && ev.eventType === incoming.eventType,
  );
  if (existingIndex !== -1) {
    const updated = [...events];
    updated[existingIndex] = incoming;
    return updated.slice(-40);
  }
  return [...events, incoming].slice(-40);
}

export function planHistoryItemToDraft(
  sessionId: string,
  item: DiscussionPlanHistoryItem,
): DiscussionPlanHandoffResponse {
  return {
    sessionId,
    planId: item.planId,
    moderatorModel: item.moderatorModel,
    planTitle: item.planTitle,
    planPrompt: item.planPrompt,
    recommendedMode: item.recommendedMode,
    citedPaths: item.citedPaths,
    generatedAtMs: item.generatedAtMs,
  };
}

export function selectNewestPlanHistoryItem(
  history: readonly DiscussionPlanHistoryItem[] | undefined,
): DiscussionPlanHistoryItem | null {
  if (history === undefined || history.length === 0) {
    return null;
  }
  let newest: DiscussionPlanHistoryItem | null = null;
  for (const entry of history) {
    if (newest === null || entry.generatedAtMs >= newest.generatedAtMs) {
      newest = entry;
    }
  }
  return newest;
}

export function mergePlanHistoryItem(
  existing: readonly DiscussionPlanHistoryItem[] | undefined,
  item: DiscussionPlanHistoryItem,
): readonly DiscussionPlanHistoryItem[] {
  const list = existing ?? [];
  if (list.some((entry) => entry.planId === item.planId)) {
    return list;
  }
  return [item, ...list];
}

export function mergeCompletedPlanHistory(
  existing: readonly DiscussionPlanHistoryItem[] | undefined,
  completed: CompletedPlanHandoff | undefined,
): readonly DiscussionPlanHistoryItem[] | undefined {
  if (completed === undefined) {
    return existing;
  }
  return mergePlanHistoryItem(existing, completed.historyItem);
}

export function applyRestoredPlanHistoryToMeta<
  TMeta extends { readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined },
>(meta: TMeta, planHistory: readonly DiscussionPlanHistoryItem[] | undefined): TMeta {
  if (planHistory === undefined || planHistory === meta.planHistory) {
    return meta;
  }
  return {
    ...meta,
    planHistory,
  };
}

export function applyCompletedPlanToMeta<
  TMeta extends { readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined },
>(meta: TMeta, completed: CompletedPlanHandoff | undefined): TMeta {
  return applyRestoredPlanHistoryToMeta(
    meta,
    mergeCompletedPlanHistory(meta.planHistory, completed),
  );
}

export function createInitialPlanningProgress(input: {
  readonly startedAtMs: number;
  readonly moderatorModelId: string;
  readonly moderatorModelName: string;
  readonly effect: string;
  readonly turnCount: number;
  readonly connectingLabel: string;
}): DiscussionPlanningProgress {
  return {
    startedAtMs: input.startedAtMs,
    clientStartedAtMs: input.startedAtMs,
    elapsedMs: 0,
    moderatorModelId: input.moderatorModelId,
    moderatorModelName: input.moderatorModelName,
    effect: input.effect,
    turnCount: input.turnCount,
    citedPaths: [],
    promptChars: 0,
    liveEvents: [],
    latestActionKind: 'lifecycle',
    latestActionLabel: input.connectingLabel,
    latestDetail: null,
    latestReasoning: null,
    latestDraftPreview: null,
  };
}

function applyStartedFrame(
  current: DiscussionPlanningProgress,
  data: DiscussionPlanHandoffStartedEvent,
): DiscussionPlanningProgress {
  const matchedModel = findBenchmarkModelByIdOrName(data.moderatorModel);
  return {
    ...current,
    startedAtMs: data.startedAtMs > 0 ? data.startedAtMs : current.startedAtMs,
    moderatorModelId: data.moderatorModel,
    moderatorModelName: matchedModel?.displayName ?? data.moderatorModel,
    effect: data.effect.trim().length > 0 ? data.effect : current.effect,
    turnCount: data.turnCount,
    citedPaths: data.citedPaths,
    promptChars: data.promptChars,
  };
}

function applyLiveEventFrame(
  current: DiscussionPlanningProgress,
  data: DiscussionPlanHandoffLiveEvent,
): DiscussionPlanningProgress {
  const ev = data.event;
  const nextReasoning =
    ev.reasoningSummary !== null && ev.reasoningSummary.trim().length > 0
      ? ev.reasoningSummary
      : current.latestReasoning;
  const nextDraftPreview =
    ev.textPreview !== null && ev.textPreview.trim().length > 0
      ? ev.textPreview
      : current.latestDraftPreview;
  return {
    ...current,
    elapsedMs: Math.max(current.elapsedMs, data.elapsedMs),
    liveEvents: mergePlanningLiveEvent(current.liveEvents, ev),
    latestActionKind: ev.actionKind,
    latestActionLabel: ev.actionLabel,
    latestDetail: ev.detail,
    latestReasoning: nextReasoning,
    latestDraftPreview: nextDraftPreview,
  };
}

export function applyPlanHandoffStreamFrame(
  current: DiscussionPlanningProgress,
  frame: DiscussionPlanHandoffStreamFrame,
): DiscussionPlanningProgress {
  if (frame.kind === 'started') {
    return applyStartedFrame(current, frame.data);
  }
  if (frame.kind === 'live_event') {
    return applyLiveEventFrame(current, frame.data);
  }
  return current;
}

export function buildCompletedPlanHandoff(input: {
  readonly sessionId: string;
  readonly generated: DiscussionPlanHandoffResponse;
  readonly usedStream: boolean;
  readonly clientStartedAtMs: number;
  readonly latestProgress: DiscussionPlanningProgress;
}): CompletedPlanHandoff {
  const { sessionId, generated, usedStream, clientStartedAtMs, latestProgress } = input;
  const resolvedModelLabel =
    findBenchmarkModelByIdOrName(generated.moderatorModel)?.displayName ??
    (latestProgress.moderatorModelName.trim().length > 0
      ? latestProgress.moderatorModelName
      : generated.moderatorModel);
  const resolvedCitedPaths =
    latestProgress.citedPaths.length > 0 ? latestProgress.citedPaths : generated.citedPaths;
  const trace: DiscussionPlanningTrace | null = usedStream
    ? {
        durationMs: Math.max(Date.now() - clientStartedAtMs, latestProgress.elapsedMs),
        moderatorModel: resolvedModelLabel,
        effect: latestProgress.effect,
        reasoningSummary: latestProgress.latestReasoning,
        liveEvents: latestProgress.liveEvents,
        citedPathsCount: resolvedCitedPaths.length,
        citedPaths: resolvedCitedPaths,
        promptChars: latestProgress.promptChars,
      }
    : null;
  const resolvedPlanId =
    generated.planId ?? `plan-${String(generated.generatedAtMs)}-${sessionId.slice(0, 8)}`;
  const historyItem: DiscussionPlanHistoryItem = {
    planId: resolvedPlanId,
    planTitle: generated.planTitle,
    planPrompt: generated.planPrompt,
    recommendedMode: generated.recommendedMode,
    moderatorModel: generated.moderatorModel,
    citedPaths: generated.citedPaths,
    generatedAtMs: generated.generatedAtMs,
    launches: [],
  };
  return {
    draft: generated,
    resolvedPlanId,
    trace,
    historyItem,
  };
}

export async function executePlanHandoffRequest(input: {
  readonly client: DiscussionRoomClient;
  readonly sessionId: string;
  readonly requestPayload: PlanDiscussionHandoffRequest | undefined;
  readonly onFrame: (frame: DiscussionPlanHandoffStreamFrame) => void;
  readonly signal: AbortSignal;
  readonly isStillActiveRun: () => boolean;
}): Promise<{
  readonly response: DiscussionPlanHandoffResponse;
  readonly usedStream: boolean;
} | null> {
  const { client, sessionId, requestPayload, onFrame, signal, isStillActiveRun } = input;
  if (client.streamPlanHandoff !== undefined) {
    try {
      const response = await client.streamPlanHandoff(sessionId, requestPayload, onFrame, signal);
      return { response, usedStream: true };
    } catch (streamError: unknown) {
      if (!isStillActiveRun()) {
        return null;
      }
      if (isHttpNotFoundError(streamError) && client.planHandoff !== undefined) {
        const response = await client.planHandoff(sessionId, requestPayload, signal);
        return { response, usedStream: false };
      }
      throw streamError;
    }
  }
  if (client.planHandoff !== undefined) {
    const response = await client.planHandoff(sessionId, requestPayload, signal);
    return { response, usedStream: false };
  }
  return null;
}

export function resolveSnapshotPlanDraft(
  sessionId: string,
  sessionPlanHistory: readonly DiscussionPlanHistoryItem[] | undefined,
  completed: CompletedPlanHandoff | undefined,
): ResolvedSnapshotPlanDraft | null {
  const newestServerPlan = selectNewestPlanHistoryItem(sessionPlanHistory);
  const useCompleted =
    completed !== undefined &&
    (newestServerPlan === null ||
      completed.resolvedPlanId === newestServerPlan.planId ||
      completed.historyItem.generatedAtMs >= newestServerPlan.generatedAtMs);
  if (useCompleted) {
    return {
      draft: completed.draft,
      planId: completed.resolvedPlanId,
      trace: completed.trace,
    };
  }
  if (newestServerPlan !== null) {
    return {
      draft: planHistoryItemToDraft(sessionId, newestServerPlan),
      planId: newestServerPlan.planId,
      trace: null,
    };
  }
  return null;
}

export function resolveRestoredPlanHandoffState(
  registry: DiscussionPlanHandoffRegistry,
  sessionId: string,
  sessionPlanHistory: readonly DiscussionPlanHistoryItem[] | undefined,
  sameSessionPriorError: string | null = null,
): RestoredPlanHandoffViewState {
  const inFlight = registry.getInFlight(sessionId);
  const completed = registry.getCompleted(sessionId);
  const mergedPlanHistory = mergeCompletedPlanHistory(sessionPlanHistory, completed);
  const basePlan = resolveSnapshotPlanDraft(sessionId, sessionPlanHistory, completed);

  if (inFlight !== undefined) {
    return {
      planHistory: mergedPlanHistory,
      planDraft: basePlan?.draft ?? null,
      activePlanId: basePlan?.planId ?? null,
      planningTrace: basePlan?.trace ?? null,
      planningBusy: true,
      planningProgress: inFlight.latestProgress,
      postConclusionMode: 'planning',
      handoffStage: 'planning_review',
      handoffError: null,
    };
  }

  const failedMessage = registry.takeFailed(sessionId) ?? sameSessionPriorError;
  if (basePlan !== null || failedMessage !== null) {
    return {
      planHistory: mergedPlanHistory,
      planDraft: basePlan?.draft ?? null,
      activePlanId: basePlan?.planId ?? null,
      planningTrace: basePlan?.trace ?? null,
      planningBusy: false,
      planningProgress: null,
      postConclusionMode: 'planning',
      handoffStage: 'planning_review',
      handoffError: failedMessage,
    };
  }

  return {
    planHistory: mergedPlanHistory,
    planDraft: null,
    activePlanId: null,
    planningTrace: null,
    planningBusy: false,
    planningProgress: null,
    postConclusionMode: null,
    handoffStage: 'planning_review',
    handoffError: null,
  };
}
