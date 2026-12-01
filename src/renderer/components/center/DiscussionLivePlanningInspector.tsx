import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { ConsoleChatActionKind, ConsoleChatLiveEvent } from '../../api/types';
import { findBenchmarkModelByIdOrName, formatNativeEffectTitle } from '../../config/modelCatalog';
import {
  AutoSparkIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  DiscussionIcon,
  EditPencilIcon,
  FolderClosedIcon,
  PlanCheckIcon,
  ScheduledIcon,
  SearchIcon,
  SkillsLayersIcon,
  TerminalIcon,
} from '../icons/MonolineIcons';
import { MarkdownContent } from '../common/MarkdownContent';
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

export interface DiscussionLivePlanningInspectorProps {
  readonly progress: DiscussionPlanningProgress;
  readonly onCancel: () => void;
  readonly embedded?: boolean | undefined;
}

type PipelineStageState = 'done' | 'active' | 'pending';

interface PipelineStageSpec {
  readonly id: number;
  readonly label: string;
  readonly state: PipelineStageState;
}

function formatClockMmSs(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function resolveModelLabel(modelId: string, modelName: string): string {
  if (modelName.trim().length > 0 && modelName !== modelId) {
    return modelName;
  }
  return findBenchmarkModelByIdOrName(modelId)?.displayName ?? modelId;
}

function resolveActiveActionPillLabel(progress: DiscussionPlanningProgress): string {
  if (
    progress.latestActionKind === 'files' ||
    progress.latestActionKind === 'search' ||
    progress.latestActionKind === 'tool'
  ) {
    return '파일 탐색 중';
  }
  if (
    progress.latestActionKind === 'writing' ||
    (progress.latestDraftPreview !== null &&
      progress.latestDraftPreview.trim().length > 0 &&
      progress.latestActionKind !== 'thinking')
  ) {
    return '초안 구조화 중';
  }
  return '추론 중';
}

function isVerificationEvent(event: ConsoleChatLiveEvent): boolean {
  if (
    event.actionKind === 'files' ||
    event.actionKind === 'search' ||
    event.actionKind === 'tool'
  ) {
    return true;
  }
  return /read|search|command/i.test(`${event.eventType} ${event.itemType ?? ''}`);
}

function formatEventStatusLabel(status: string | null): string | null {
  if (status === null || status.trim().length === 0) {
    return null;
  }
  const normalized = status.trim().toLowerCase();
  if (normalized === 'completed' || normalized === 'done' || normalized === 'succeeded') {
    return '완료';
  }
  if (normalized === 'in_progress' || normalized === 'running' || normalized === 'started') {
    return '진행 중';
  }
  if (normalized === 'failed' || normalized === 'error') {
    return '오류';
  }
  return status;
}

export function PlanningActionKindIcon({
  actionKind,
}: {
  readonly actionKind: ConsoleChatActionKind;
}): ReactElement {
  switch (actionKind) {
    case 'search':
      return <SearchIcon className="size-3.5 shrink-0 text-[var(--debate-butter-accent)]" />;
    case 'files':
      return <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />;
    case 'thinking':
      return <AutoSparkIcon className="size-3.5 shrink-0 text-[var(--debate-lavender-accent)]" />;
    case 'writing':
      return <EditPencilIcon className="size-3.5 shrink-0 text-[var(--link)]" />;
    case 'tool':
      return <SkillsLayersIcon className="size-3.5 shrink-0 text-[var(--debate-muted)]" />;
    case 'lifecycle':
      return <TerminalIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />;
  }
}

function StageBadgeIcon({
  stageId,
  state,
}: {
  readonly stageId: number;
  readonly state: PipelineStageState;
}): ReactElement {
  if (state === 'done') {
    return <CheckIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />;
  }
  const iconClass =
    state === 'active'
      ? 'size-3.5 shrink-0 text-[var(--debate-butter-accent)]'
      : 'size-3.5 shrink-0 text-[var(--muted-foreground)]';
  switch (stageId) {
    case 1:
      return <DiscussionIcon className={iconClass} />;
    case 2:
      return <SearchIcon className={iconClass} />;
    case 3:
      return <AutoSparkIcon className={iconClass} />;
    default:
      return <EditPencilIcon className={iconClass} />;
  }
}

function buildPipelineStages(progress: DiscussionPlanningProgress): readonly PipelineStageSpec[] {
  const hasVerification =
    progress.citedPaths.length > 0 || progress.liveEvents.some(isVerificationEvent);
  const hasReasoning =
    (progress.latestReasoning !== null && progress.latestReasoning.trim().length > 0) ||
    progress.liveEvents.some(
      (ev) =>
        ev.actionKind === 'thinking' ||
        (ev.reasoningSummary !== null && ev.reasoningSummary.trim().length > 0),
    );
  const hasDraft =
    (progress.latestDraftPreview !== null && progress.latestDraftPreview.trim().length > 0) ||
    progress.liveEvents.some(
      (ev) =>
        ev.actionKind === 'writing' ||
        (ev.textPreview !== null && ev.textPreview.trim().length > 0),
    );

  let activeIndex = 0;
  if (
    progress.latestActionKind === 'writing' ||
    (hasDraft &&
      progress.latestActionKind !== 'thinking' &&
      progress.latestActionKind !== 'files' &&
      progress.latestActionKind !== 'search')
  ) {
    activeIndex = 3;
  } else if (
    progress.latestActionKind === 'thinking' ||
    (hasReasoning &&
      progress.latestActionKind !== 'files' &&
      progress.latestActionKind !== 'search')
  ) {
    activeIndex = 2;
  } else if (
    progress.latestActionKind === 'files' ||
    progress.latestActionKind === 'search' ||
    progress.latestActionKind === 'tool' ||
    hasVerification
  ) {
    activeIndex = 1;
  }

  const litFlags: readonly boolean[] = [true, hasVerification, hasReasoning, hasDraft];
  const labels: readonly string[] = [
    '합의·제약 수합',
    '코드·출처 검증',
    '단계별 구조 추론',
    '실행 프롬프트 작성',
  ];

  return labels.map((label, idx) => {
    const state: PipelineStageState =
      idx === activeIndex ? 'active' : litFlags[idx] === true ? 'done' : 'pending';
    return {
      id: idx + 1,
      label,
      state,
    };
  });
}

export function DiscussionLivePlanningInspector({
  progress,
  onCancel,
  embedded = false,
}: DiscussionLivePlanningInspectorProps): ReactElement {
  const reduceMotion = useReducedMotion() === true;
  const [mountNowMs] = useState<number>(() => Date.now());
  const [tickNowMs, setTickNowMs] = useState<number>(() => Date.now());
  const [citedPathsOpen, setCitedPathsOpen] = useState<boolean>(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTickNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const originMs =
    progress.clientStartedAtMs ??
    (Math.abs(mountNowMs - progress.startedAtMs) < 3_600_000 ? progress.startedAtMs : mountNowMs);
  const elapsedMs = Math.max(0, progress.elapsedMs, tickNowMs - originMs);
  const elapsedClockLabel = formatClockMmSs(elapsedMs);
  const modelLabel = resolveModelLabel(progress.moderatorModelId, progress.moderatorModelName);
  const effectLabel = formatNativeEffectTitle(progress.effect);
  const activeActionPillLabel = resolveActiveActionPillLabel(progress);
  const stages = useMemo(() => buildPipelineStages(progress), [progress]);

  const trimmedReasoning =
    progress.latestReasoning !== null && progress.latestReasoning.trim().length > 0
      ? progress.latestReasoning.trim()
      : null;
  const trimmedDraftPreview =
    progress.latestDraftPreview !== null && progress.latestDraftPreview.trim().length > 0
      ? progress.latestDraftPreview.trim()
      : null;
  const unwrappedDraftPreview = useMemo(() => {
    if (trimmedDraftPreview === null) {
      return null;
    }
    const unwrapped = unwrapPlanPromptText(trimmedDraftPreview).planPrompt.trim();
    return unwrapped.length > 0 ? unwrapped : trimmedDraftPreview;
  }, [trimmedDraftPreview]);

  const workbenchContent = (
    <div className="space-y-4 bg-transparent">
      {/* Slim Frameless Inline Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className="relative inline-flex size-2.5 shrink-0 items-center justify-center">
            {!reduceMotion ? (
              <motion.span
                aria-hidden="true"
                animate={{ scale: [1, 1.85, 1], opacity: [0.55, 0, 0.55] }}
                transition={{ duration: 1.8, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
                className="absolute inset-0 rounded-full bg-[var(--debate-butter-accent)]"
              />
            ) : null}
            <span className="relative size-2 rounded-full bg-[var(--debate-butter-accent)]" />
          </span>

          <span className="inline-flex items-center gap-1.5 text-sm font-semibold tracking-tight text-[var(--foreground)]">
            <PlanCheckIcon className="size-4 shrink-0 text-[var(--foreground)]" />
            <span>중재자 실시간 계획 수립</span>
          </span>

          <span className="font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
            {modelLabel} · {effectLabel}
          </span>

          <span
            data-testid="planning-active-action-pill"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--link)]"
          >
            <AutoSparkIcon className="size-3 shrink-0" />
            <span>{activeActionPillLabel}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
            토론 턴 {String(progress.turnCount)}개 · 인용 경로{' '}
            {String(progress.citedPaths.length)}건
            {progress.promptChars > 0 ? ` · ${progress.promptChars.toLocaleString()}자` : ''}
          </span>

          <span
            data-testid="planning-elapsed-timer"
            className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--foreground)] tabular-nums"
          >
            <ScheduledIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
            <span>{elapsedClockLabel}</span>
          </span>

          <button
            type="button"
            data-testid="discussion-cancel-planning-btn"
            aria-label="계획 수립 취소"
            onClick={onCancel}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <CloseIcon className="size-3.5 shrink-0" />
            <span>취소</span>
          </button>
        </div>
      </div>

      {/* Minimal Borderless Horizontal Step Line */}
      <div
        role="list"
        aria-label="중재자 계획 수립 단계"
        className="flex flex-wrap items-center gap-y-2 border-y border-[var(--border)]/60 py-2.5"
      >
        {stages.map((stage, idx) => {
          const textClass =
            stage.state === 'active'
              ? 'font-semibold text-[var(--foreground)]'
              : stage.state === 'done'
                ? 'font-medium text-[var(--debate-sage-accent)]'
                : 'font-normal text-[var(--muted-foreground)]';

          return (
            <div
              key={stage.id}
              className={`flex min-w-0 items-center ${idx < stages.length - 1 ? 'flex-1' : ''}`}
            >
              <div
                role="listitem"
                data-testid={`planning-stage-${String(stage.id)}`}
                data-state={stage.state}
                className={`flex shrink-0 items-center gap-1.5 text-xs transition-colors duration-200 ${textClass}`}
              >
                <StageBadgeIcon stageId={stage.id} state={stage.state} />
                <span className="font-mono text-[11px] tabular-nums">{String(stage.id)}</span>
                <span>{stage.label}</span>
              </div>
              {idx < stages.length - 1 ? (
                <span
                  aria-hidden="true"
                  className={`mx-2.5 hidden h-px min-w-3 flex-1 @lg:block ${
                    stage.state === 'done'
                      ? 'bg-[var(--debate-sage-accent)]/45'
                      : 'bg-[var(--border)]/60'
                  }`}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Open Frameless 2-Column Layout */}
      <div className="grid grid-cols-1 gap-6 @2xl:grid-cols-12 @2xl:divide-x @2xl:divide-[var(--border)]/50">
        {/* Left Column: Live Reasoning + Draft Preview */}
        <div className="flex min-w-0 flex-col gap-5 @2xl:col-span-7 @2xl:pr-2">
          <div data-testid="planning-live-reasoning" className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <AutoSparkIcon className="size-3.5 shrink-0 text-[var(--debate-lavender-accent)]" />
                <h4 className="text-xs font-semibold text-[var(--foreground)]">
                  실시간 계획 추론 과정
                </h4>
              </div>
              {progress.latestActionLabel !== null ? (
                <span className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
                  {progress.latestActionLabel}
                  {progress.latestDetail !== null ? ` · ${progress.latestDetail}` : ''}
                </span>
              ) : null}
            </div>

            {trimmedReasoning !== null ? (
              <div className="codex-scroll max-h-56 overflow-y-auto pr-1">
                <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--foreground)]">
                  {trimmedReasoning}
                </p>
              </div>
            ) : (
              <div className="flex items-start gap-2 py-1 text-xs text-[var(--muted-foreground)]">
                <motion.span
                  aria-hidden="true"
                  animate={reduceMotion ? { opacity: 1 } : { opacity: [0.45, 1, 0.45] }}
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { duration: 1.8, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }
                  }
                  className="mt-0.5 shrink-0 text-[var(--debate-lavender-accent)]"
                >
                  <AutoSparkIcon className="size-3.5" />
                </motion.span>
                <p className="leading-relaxed">
                  중재자가 토론의 핵심 합의와 제약 조건을 구조화하며 구현 계획을 추론하고 있습니다.
                </p>
              </div>
            )}
          </div>

          {unwrappedDraftPreview !== null ? (
            <div
              data-testid="planning-live-draft-preview"
              className="space-y-2 border-t border-[var(--border)]/50 pt-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <EditPencilIcon className="size-3.5 shrink-0 text-[var(--link)]" />
                  <h4 className="text-xs font-semibold text-[var(--foreground)]">
                    생성 중인 계획 초안 프리뷰
                  </h4>
                </div>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  {String(unwrappedDraftPreview.length)}자
                </span>
              </div>

              <div className="codex-scroll max-h-56 overflow-y-auto pr-1">
                <MarkdownContent text={unwrappedDraftPreview} className="text-xs" />
              </div>
            </div>
          ) : null}
        </div>

        {/* Right Column: Borderless Chronological Tool / File Exploration Log & Cited Paths */}
        <div
          data-testid="planning-live-event-log"
          className="flex min-w-0 flex-col gap-3.5 @2xl:col-span-5 @2xl:pl-6"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <TerminalIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
              <h4 className="text-xs font-semibold text-[var(--foreground)]">
                중재자 탐색 · 작업 로그
              </h4>
            </div>
            <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {String(progress.liveEvents.length)}건
            </span>
          </div>

          {progress.liveEvents.length > 0 ? (
            <ul
              aria-label="중재자 실시간 작업 기록"
              className="codex-scroll max-h-64 space-y-2.5 overflow-y-auto pr-1"
            >
              {progress.liveEvents.map((ev, idx) => {
                const statusLabel = formatEventStatusLabel(ev.status);
                return (
                  <li
                    key={`${String(ev.sequence)}-${ev.eventType}-${String(idx)}`}
                    className="flex items-start gap-2 border-b border-[var(--border)]/40 pb-2 text-xs last:border-b-0 last:pb-0"
                  >
                    <span className="mt-0.5 shrink-0">
                      <PlanningActionKindIcon actionKind={ev.actionKind} />
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-medium text-[var(--foreground)]">
                          {ev.actionLabel}
                        </span>
                        {statusLabel !== null ? (
                          <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                            {statusLabel}
                          </span>
                        ) : null}
                      </div>
                      {ev.detail !== null && ev.detail.trim().length > 0 ? (
                        <p className="break-all font-mono text-[11px] text-[var(--muted-foreground)]">
                          {ev.detail}
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
              중재자의 파일 탐색 및 추론 이벤트를 수신하면 실시간으로 기록됩니다.
            </p>
          )}

          {progress.citedPaths.length > 0 ? (
            <div className="space-y-2 border-t border-[var(--border)]/50 pt-3">
              <button
                type="button"
                data-testid="planning-cited-paths-toggle"
                aria-expanded={citedPathsOpen}
                onClick={() => {
                  setCitedPathsOpen((prev) => !prev);
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg py-0.5 text-left text-[11px] font-semibold text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />
                  <span>참조 인용 경로</span>
                  <span className="rounded-full bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--foreground)] tabular-nums">
                    {String(progress.citedPaths.length)}건
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                  <span>{citedPathsOpen ? '접기' : '펼치기'}</span>
                  <ChevronDownIcon
                    className={`size-3 shrink-0 transition-transform duration-150 ${
                      citedPathsOpen ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </button>

              {citedPathsOpen ? (
                <div
                  data-testid="planning-cited-paths-list"
                  className="codex-scroll flex max-h-44 flex-wrap items-center gap-1.5 overflow-y-auto pr-1"
                >
                  {progress.citedPaths.map((citedPath) => (
                    <span
                      key={citedPath}
                      className="inline-flex max-w-full items-center gap-1 rounded-lg bg-[var(--secondary)]/70 px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
                    >
                      <FolderClosedIcon className="size-3 shrink-0 text-[var(--debate-sage-accent)]" />
                      <span className="truncate">{citedPath}</span>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  if (embedded) {
    return (
      <div
        data-testid="discussion-live-planning-inspector"
        className="w-full border-t border-[var(--border)]/60 pt-4"
      >
        {workbenchContent}
      </div>
    );
  }

  return (
    <section
      aria-label="중재자 실시간 계획 수립"
      data-testid="discussion-live-planning-inspector"
      className="w-full border-t border-[var(--border)]/60 pt-5"
    >
      <div className="mx-auto w-full px-1 @xl:w-[92%]">{workbenchContent}</div>
    </section>
  );
}
