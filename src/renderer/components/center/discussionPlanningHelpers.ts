import type { TFunction } from 'i18next';
import type { ConsoleChatActionKind, ConsoleChatLiveEvent } from '../../api/types';
import { findBenchmarkModelByIdOrName } from '../../config/modelCatalog';
import { unwrapPlanPromptText } from './synthesisMarkdownUtils';

export interface DiscussionPlanningProgress {
  readonly startedAtMs: number;
  readonly clientStartedAtMs?: number | undefined;
  readonly elapsedMs: number;
  readonly moderatorModelId: string;
  readonly moderatorModelName: string;
  readonly effect: string;
  readonly turnCount: number;
  readonly citedPaths: readonly string[];
  readonly promptChars: number;
  readonly liveEvents: readonly ConsoleChatLiveEvent[];
  readonly latestActionKind: ConsoleChatActionKind | null;
  readonly latestActionLabel: string | null;
  readonly latestDetail: string | null;
  readonly latestReasoning: string | null;
  readonly latestDraftPreview: string | null;
}

export interface DiscussionPlanningTrace {
  readonly durationMs: number;
  readonly moderatorModel: string;
  readonly effect: string;
  readonly reasoningSummary: string | null;
  readonly liveEvents: readonly ConsoleChatLiveEvent[];
  readonly citedPathsCount: number;
  readonly citedPaths?: readonly string[] | undefined;
  readonly promptChars: number;
}

export type PipelineStageState = 'done' | 'active' | 'pending';

export type PlanningKey<K extends string> = `discussionArena.planning.${K}`;

export interface PipelineStageSpec {
  readonly id: number;
  readonly labelKey: PlanningKey<'stageCollect' | 'stageVerify' | 'stageReason' | 'stageWrite'>;
  readonly state: PipelineStageState;
}

const STAGE_LABEL_KEYS: readonly PipelineStageSpec['labelKey'][] = [
  'discussionArena.planning.stageCollect',
  'discussionArena.planning.stageVerify',
  'discussionArena.planning.stageReason',
  'discussionArena.planning.stageWrite',
];

const EXPLORATION_KINDS: ReadonlySet<ConsoleChatActionKind> = new Set(['files', 'search', 'tool']);

export function formatClockMmSs(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function resolveModelLabel(modelId: string, modelName: string): string {
  if (modelName.trim().length > 0 && modelName !== modelId) {
    return modelName;
  }
  return findBenchmarkModelByIdOrName(modelId)?.displayName ?? modelId;
}

export function hasNonEmptyText(value: string | null | undefined): boolean {
  return value !== null && value !== undefined && value.trim().length > 0;
}

function isExplorationKind(kind: ConsoleChatActionKind | null): boolean {
  return kind !== null && EXPLORATION_KINDS.has(kind);
}

export function resolveActiveActionPillKey(
  progress: DiscussionPlanningProgress,
): PlanningKey<'actionExploringFiles' | 'actionStructuringDraft' | 'actionReasoning'> {
  if (isExplorationKind(progress.latestActionKind)) {
    return 'discussionArena.planning.actionExploringFiles';
  }
  if (
    progress.latestActionKind === 'writing' ||
    (hasNonEmptyText(progress.latestDraftPreview) && progress.latestActionKind !== 'thinking')
  ) {
    return 'discussionArena.planning.actionStructuringDraft';
  }
  return 'discussionArena.planning.actionReasoning';
}

export function isVerificationEvent(event: ConsoleChatLiveEvent): boolean {
  if (EXPLORATION_KINDS.has(event.actionKind)) {
    return true;
  }
  return /read|search|command/i.test(`${event.eventType} ${event.itemType ?? ''}`);
}

export function formatEventStatusLabel(status: string | null, t: TFunction): string | null {
  if (!hasNonEmptyText(status) || status === null) {
    return null;
  }
  const normalized = status.trim().toLowerCase();
  if (normalized === 'completed' || normalized === 'done' || normalized === 'succeeded') {
    return t('discussionArena.planning.eventCompleted');
  }
  if (normalized === 'in_progress' || normalized === 'running' || normalized === 'started') {
    return t('discussionArena.planning.eventRunning');
  }
  if (normalized === 'failed' || normalized === 'error') {
    return t('discussionArena.planning.eventFailed');
  }
  return status;
}

function hasReasoningActivity(progress: DiscussionPlanningProgress): boolean {
  if (hasNonEmptyText(progress.latestReasoning)) {
    return true;
  }
  return progress.liveEvents.some(
    (ev) => ev.actionKind === 'thinking' || hasNonEmptyText(ev.reasoningSummary),
  );
}

function hasDraftActivity(progress: DiscussionPlanningProgress): boolean {
  if (hasNonEmptyText(progress.latestDraftPreview)) {
    return true;
  }
  return progress.liveEvents.some(
    (ev) => ev.actionKind === 'writing' || hasNonEmptyText(ev.textPreview),
  );
}

function resolveActiveStageIndex(
  latestKind: ConsoleChatActionKind | null,
  hasVerification: boolean,
  hasReasoning: boolean,
  hasDraft: boolean,
): number {
  const isFileOrSearch = latestKind === 'files' || latestKind === 'search';
  if (latestKind === 'writing' || (hasDraft && latestKind !== 'thinking' && !isFileOrSearch)) {
    return 3;
  }
  if (latestKind === 'thinking' || (hasReasoning && !isFileOrSearch)) {
    return 2;
  }
  if (isExplorationKind(latestKind) || hasVerification) {
    return 1;
  }
  return 0;
}

export function buildPipelineStages(
  progress: DiscussionPlanningProgress,
): readonly PipelineStageSpec[] {
  const hasVerification =
    progress.citedPaths.length > 0 || progress.liveEvents.some(isVerificationEvent);
  const hasReasoning = hasReasoningActivity(progress);
  const hasDraft = hasDraftActivity(progress);
  const activeIndex = resolveActiveStageIndex(
    progress.latestActionKind,
    hasVerification,
    hasReasoning,
    hasDraft,
  );
  const litFlags: readonly boolean[] = [true, hasVerification, hasReasoning, hasDraft];

  return STAGE_LABEL_KEYS.map((labelKey, idx) => {
    const state: PipelineStageState =
      idx === activeIndex ? 'active' : litFlags[idx] === true ? 'done' : 'pending';
    return { id: idx + 1, labelKey, state };
  });
}

export function resolveUnwrappedDraftPreview(rawPreview: string | null): string | null {
  if (!hasNonEmptyText(rawPreview) || rawPreview === null) {
    return null;
  }
  const trimmed = rawPreview.trim();
  const unwrapped = unwrapPlanPromptText(trimmed).planPrompt.trim();
  return unwrapped.length > 0 ? unwrapped : trimmed;
}
