import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  BENCHMARK_MODELS,
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import type {
  DiscussionMultipartySessionFields,
  ResumeDiscussionSessionRequest,
  SubmitDiscussionInterventionOptions,
} from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import { MarkdownContent } from '../common/MarkdownContent';
import { summarizeMarkdownPreview } from '../common/markdownParser';
import {
  AlertIcon,
  ArchiveBookIcon,
  ArrowLeftIcon,
  AutoSparkIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
  DiscussionIcon,
  DownloadFileIcon,
  EditPencilIcon,
  FolderClosedIcon,
  GitBranchForkIcon,
  HorizontalExpandIcon,
  HorizontalShrinkIcon,
  PlanCheckIcon,
  PlayIcon,
  ProfilesIcon,
  RefreshIcon,
  SearchIcon,
  SkillsLayersIcon,
  StopSquareIcon,
  TerminalIcon,
  WorkspaceToggleIcon,
} from '../icons/MonolineIcons';
import { DiscussionStopControls, DiscussionStopErrorBanner } from './DiscussionStopControls';
import { DiscussionActivityTraceItem, DiscussionArenaAssistantBadge } from './DiscussionSeatAssistantControl';
import { isBackstageAssistantEventLabel, type DiscussionAssistantsMap } from './discussionAssistantConfig';
import {
  DiscussionLivePlanningInspector,
  type DiscussionPlanningProgress,
} from './DiscussionLivePlanningInspector';
import { DiscussionInterventionFloatingComposer } from './DiscussionInterventionModeControl';
import type { ConsoleMediaUploader } from '../common/imageAttachments';
import { DiscussionMultipartyHeaderStrip } from './DiscussionMultipartyHeaderStrip';
import {
  DiscussionMultipartyPauseBanner,
  DiscussionResumeRecoveryBar,
} from './DiscussionMultipartyPauseBanner';
import { DiscussionOutcomePanel } from './DiscussionOutcomePanel';
import type { IncompatibleResumeErrorInfo } from './discussionRoomMultipartyHelpers';
import {
  collectAvailablePhaseIds,
  filterArenaTurnsBySelection,
  formatInterventionReceiptStatusLine,
  resolveLegacyRecoveryResumeHandler,
  resolveTurnDebaterLabel,
  resolveTurnPersonaDisplayName,
} from './discussionMultipartyConfig';
import {
  buildDiscussionMarkdownExport,
  extractDiscussionSourcesByParticipant,
  sanitizeDiscussionExportFilename,
} from './discussionSources';
import { ExtraQuantumResonanceIcon, UltraHyperReasoningIcon } from './ModelEffectPicker';
import type {
  ConsoleChatLiveEvent,
  DiscussionActiveStep,
  DiscussionAdrReceipt,
  DiscussionAppliedPersonas,
  DiscussionEpochCompletion,
  DiscussionInterventionReceipt,
  DiscussionParticipantRole,
  DiscussionPendingExtension,
  DiscussionReasoningEntry,
  DiscussionResult,
  DiscussionStepSpec,
  DiscussionTurn,
} from './runDiscussion';

export type DiscussionPostConclusionMode = 'planning' | 'memory';

export interface DiscussionStepLiveTrace {
  readonly activities: readonly DiscussionReasoningEntry[];
  readonly reasoningSummary: string | null;
  readonly textPreview: string | null;
  readonly latestActionLabel: string | null;
}

export interface DiscussionArenaViewProps {
  readonly sessionId?: string | null | undefined;
  readonly sessionTitle?: string | undefined;
  readonly sessionStatus?: 'running' | 'completed' | 'partial' | 'unavailable' | undefined;
  readonly goal: string;
  readonly activeWorkspaceName: string | null;
  readonly attachedSkillIds: readonly string[];
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly quotaExhaustedRole?: DiscussionParticipantRole | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly running: boolean;
  readonly steps: readonly DiscussionStepSpec[];
  readonly activeStep: DiscussionActiveStep | null;
  readonly activeSteps?: readonly DiscussionActiveStep[] | undefined;
  readonly liveEvents: readonly ConsoleChatLiveEvent[];
  readonly liveTracesByStep?: ReadonlyMap<number, DiscussionStepLiveTrace> | undefined;
  readonly turns: readonly DiscussionTurn[];
  readonly conclusion: DiscussionTurn | undefined;
  readonly result: DiscussionResult | null;
  readonly unavailableMessage: string | null;
  readonly stoppedByUser?: boolean | undefined;
  readonly requestId: string;
  readonly totalElapsedLabel: string;
  readonly activeStepElapsedLabel: string;
  readonly queuedInterventionCount: number;
  readonly copyMessage: string;
  readonly canRun: boolean;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly resumeBusy?: boolean | undefined;
  readonly stopBusy?: boolean | undefined;
  readonly stopError?: string | null | undefined;
  readonly planningBusy?: boolean | undefined;
  readonly planningProgress?: DiscussionPlanningProgress | null | undefined;
  readonly adrDraftBusy?: boolean | undefined;
  readonly adrCommitBusy?: boolean | undefined;
  readonly hasPlanDraft?: boolean | undefined;
  readonly hasAdrDraft?: boolean | undefined;
  readonly handoffError?: string | null | undefined;
  readonly postConclusionMode?: DiscussionPostConclusionMode | null | undefined;
  readonly onSelectPostConclusionMode?:
    | ((mode: DiscussionPostConclusionMode) => void)
    | undefined;
  readonly scrollTargetRequest?: { readonly turnSeq: number; readonly nonce: number } | null | undefined;
  readonly latestCompletion?: DiscussionEpochCompletion | null | undefined;
  readonly pendingExtension?: DiscussionPendingExtension | null | undefined;
  readonly extensionDecisionBusy?: boolean | undefined;
  readonly onSubmitExtensionDecision?:
    | ((approve: boolean, extraRounds?: number) => Promise<void> | void)
    | undefined;
  readonly lastInterventionReceipt?: DiscussionInterventionReceipt | null | undefined;
  readonly handoffSection?: ReactNode;
  readonly memorySection?: ReactNode;
  readonly onBackToSetup: () => void;
  readonly onStopDiscussion: () => void;
  readonly onRestartDiscussion: () => void;
  readonly onUploadMedia?: ConsoleMediaUploader | undefined;
  readonly onSubmitIntervention: (
    message: string,
    options?: SubmitDiscussionInterventionOptions,
  ) => void;
  readonly onResumeDiscussion?:
    | ((
        models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>,
        effects: Readonly<Record<DiscussionParticipantRole, string>>,
      ) => Promise<void>)
    | undefined;
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly onResumeMultiparty?:
    | ((request: ResumeDiscussionSessionRequest) => Promise<void>)
    | undefined;
  readonly incompatibleResumeError?: IncompatibleResumeErrorInfo | null | undefined;
  readonly forkBusy?: boolean | undefined;
  readonly onForkWithCurrentPromptBundle?: (() => Promise<void>) | undefined;
  readonly onOpenForkModal?: ((upToTurnSeq: number) => void) | undefined;
  readonly onRequestPlanHandoff?: (() => void) | undefined;
  readonly onCancelPlanHandoff?: (() => void) | undefined;
  readonly onRequestAdrDraft?: (() => void) | undefined;
  readonly onOpenSourcesSidebar?: (() => void) | undefined;
}

type ScrollFadeMode = 'none' | 'top' | 'bottom' | 'both';
export type ArenaWidthMode = 'standard' | 'full';

export const ARENA_MIN_WIDTH = 520;
export const ARENA_MAX_WIDTH = 2400;
export const ARENA_DEFAULT_WIDTH = 960;
export const ARENA_WIDTH_STORAGE_KEY = 'heterarchy:arena-width-px';
export const ARENA_WIDTH_MODE_STORAGE_KEY = 'heterarchy:arena-width-mode';

function clampArenaWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return ARENA_DEFAULT_WIDTH;
  }
  return Math.min(ARENA_MAX_WIDTH, Math.max(ARENA_MIN_WIDTH, Math.round(width)));
}

function readStoredArenaWidth(): number {
  try {
    const raw = window.localStorage.getItem(ARENA_WIDTH_STORAGE_KEY);
    if (raw === null) {
      return ARENA_DEFAULT_WIDTH;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampArenaWidth(parsed) : ARENA_DEFAULT_WIDTH;
  } catch {
    return ARENA_DEFAULT_WIDTH;
  }
}

function readStoredArenaWidthMode(): ArenaWidthMode {
  try {
    return window.localStorage.getItem(ARENA_WIDTH_MODE_STORAGE_KEY) === 'full'
      ? 'full'
      : 'standard';
  } catch {
    return 'standard';
  }
}

function persistArenaWidth(width: number, mode: ArenaWidthMode): void {
  try {
    window.localStorage.setItem(ARENA_WIDTH_STORAGE_KEY, String(width));
    window.localStorage.setItem(ARENA_WIDTH_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota or sandboxed localStorage errors.
  }
}

const ORBITAL_VIEWBOX_SIZE = 96;
const ORBITAL_CENTER = ORBITAL_VIEWBOX_SIZE / 2;
const ORBITAL_RADIUS = 42;
const ORBITAL_CIRCUMFERENCE = 2 * Math.PI * ORBITAL_RADIUS;

function modelDisplayLabel(modelId: string): string {
  return BENCHMARK_MODELS.find((item) => item.id === modelId)?.displayName ?? modelId;
}

function formatLatencyLabel(latencyMs: number | undefined): string | null {
  if (latencyMs === undefined || !Number.isFinite(latencyMs) || latencyMs <= 0) {
    return null;
  }
  if (latencyMs < 1000) {
    return `${String(Math.round(latencyMs))}ms`;
  }
  return `${(latencyMs / 1000).toFixed(1)}s`;
}

function roleDotColorClass(role: DiscussionParticipantRole): string {
  switch (role) {
    case 'a':
      return 'bg-[var(--warning)]';
    case 'b':
      return 'bg-[var(--success)]';
    case 'moderator':
      return 'bg-[var(--link)]';
  }
}

function fadeMaskClass(mode: ScrollFadeMode): string {
  switch (mode) {
    case 'top':
      return 'debate-reasoning-fade-top';
    case 'bottom':
      return 'debate-reasoning-fade-bottom';
    case 'both':
      return 'debate-reasoning-fade-both';
    case 'none':
      return '';
  }
}

function computeScrollFadeMode(el: HTMLElement): ScrollFadeMode {
  const maxScroll = el.scrollHeight - el.clientHeight;
  if (maxScroll <= 4) {
    return 'none';
  }
  const canScrollUp = el.scrollTop > 4;
  const canScrollDown = el.scrollTop < maxScroll - 4;
  if (canScrollUp && canScrollDown) {
    return 'both';
  }
  if (canScrollUp) {
    return 'top';
  }
  if (canScrollDown) {
    return 'bottom';
  }
  return 'none';
}

function deduplicateLiveActivities(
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
      collected.push({
        actionKind: event.actionKind,
        label: event.actionLabel,
        detail,
      });
    }
  }
  return collected;
}

function SeatEffectEmblem({ effect }: { readonly effect: string }): ReactElement | null {
  if (effect === 'ultra') {
    return <UltraHyperReasoningIcon className="size-3.5 shrink-0 text-[var(--full-access-purple)]" />;
  }
  if (effect === 'extra') {
    return <ExtraQuantumResonanceIcon className="size-3.5 shrink-0 text-[var(--link)]" />;
  }
  return null;
}

function LiveActionIcon({
  actionKind,
}: {
  readonly actionKind: ConsoleChatLiveEvent['actionKind'];
}): ReactElement {
  switch (actionKind) {
    case 'search':
      return <SearchIcon className="size-3.5 shrink-0 text-[var(--debate-butter-accent)]" />;
    case 'files':
      return <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />;
    case 'thinking':
      return <AutoSparkIcon className="size-3.5 shrink-0 text-[var(--debate-lavender-accent)]" />;
    case 'writing':
      return <EditPencilIcon className="size-3.5 shrink-0 text-[var(--debate-ink)]" />;
    case 'tool':
      return <SkillsLayersIcon className="size-3.5 shrink-0 text-[var(--debate-muted)]" />;
    case 'lifecycle':
      return <TerminalIcon className="size-3.5 shrink-0 text-[var(--debate-muted)]" />;
  }
}

function TurnCopyButton({
  text,
  idleLabel = '복사',
  testId = 'discussion-turn-copy-button',
}: {
  readonly text: string;
  readonly idleLabel?: string | undefined;
  readonly testId?: string | undefined;
}): ReactElement {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    },
    [],
  );

  const handleCopy = (): void => {
    try {
      void navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopied(true);
          if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
          }
          timerRef.current = window.setTimeout(() => {
            setCopied(false);
            timerRef.current = null;
          }, 1800);
        })
        .catch(() => {
          // Ignore clipboard denial in restricted environments.
        });
    } catch {
      // Ignore missing clipboard API in restricted test runtimes.
    }
  };

  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={copied ? '복사됨' : `${idleLabel} 실행`}
      onClick={handleCopy}
      className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
        copied
          ? 'bg-[var(--success-soft)] text-[var(--success)]'
          : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
      }`}
    >
      {copied ? (
        <CheckIcon className="size-3 shrink-0 text-[var(--success)]" />
      ) : (
        <CopyIcon className="size-3 shrink-0" />
      )}
      <span>{copied ? '복사됨' : idleLabel}</span>
    </button>
  );
}

function TurnForkButton({
  upToTurnSeq,
  onFork,
}: {
  readonly upToTurnSeq: number;
  readonly onFork: (turnSeq: number) => void;
}): ReactElement {
  return (
    <button
      type="button"
      data-testid="discussion-turn-fork-button"
      aria-label={`턴 #${String(upToTurnSeq)}에서 분기`}
      onClick={() => {
        onFork(upToTurnSeq);
      }}
      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
    >
      <GitBranchForkIcon className="size-3 shrink-0" />
      <span>분기</span>
    </button>
  );
}

function downloadDiscussionMarkdown(filename: string, content: string): void {
  if (typeof URL.createObjectURL !== 'function') {
    return;
  }
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1000);
}

function TurnContentToggleButton({
  collapsed,
  onToggle,
}: {
  readonly collapsed: boolean;
  readonly onToggle: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      data-testid="discussion-turn-content-toggle"
      aria-expanded={!collapsed}
      onClick={onToggle}
      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
    >
      <ChevronDownIcon
        className={`size-3 shrink-0 transition-transform duration-150 ${
          collapsed ? '-rotate-90' : ''
        }`}
      />
      <span>{collapsed ? '내용 펼치기' : '내용 접기'}</span>
    </button>
  );
}

function ScrollableReasoningTrace({
  reasoningText,
  activities,
  autoFollow,
  testId,
  activityFeedTestId,
}: {
  readonly reasoningText: string | null;
  readonly activities: readonly DiscussionReasoningEntry[];
  readonly autoFollow: boolean;
  readonly testId: string;
  readonly activityFeedTestId?: string | undefined;
}): ReactElement | null {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const autoFollowRef = useRef(autoFollow);
  const [fadeMode, setFadeMode] = useState<ScrollFadeMode>('none');

  const trimmedReasoning =
    reasoningText !== null && reasoningText.trim().length > 0 ? reasoningText.trim() : null;
  const hasContent = trimmedReasoning !== null || activities.length > 0;
  const contentVersion = `${String(trimmedReasoning?.length ?? 0)}:${String(activities.length)}`;

  useEffect(() => {
    const el = scrollRef.current;
    if (el === null) {
      return undefined;
    }
    const syncFade = (): void => {
      const nextMode = computeScrollFadeMode(el);
      setFadeMode((prev) => (prev === nextMode ? prev : nextMode));
    };
    const rafId = window.requestAnimationFrame(() => {
      if (autoFollow && autoFollowRef.current) {
        el.scrollTop = el.scrollHeight;
      }
      syncFade();
    });
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            syncFade();
          })
        : null;
    observer?.observe(el);
  return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [autoFollow, contentVersion]);

  if (!hasContent) {
    return null;
  }

  return (
    <div
      ref={scrollRef}
      data-testid={testId}
      data-fade={fadeMode}
      onScroll={(event) => {
        const el = event.currentTarget;
        const distanceFromBottom = el.scrollHeight - el.clientHeight - el.scrollTop;
        autoFollowRef.current = distanceFromBottom <= 20;
        const nextMode = computeScrollFadeMode(el);
        setFadeMode((prev) => (prev === nextMode ? prev : nextMode));
      }}
      className={`codex-scroll max-h-40 space-y-2 overflow-y-auto py-1 pr-1.5 ${fadeMaskClass(fadeMode)}`}
    >
      {activities.length > 0 ? (
        <ul
          data-testid={activityFeedTestId}
          aria-label="실시간 CLI 진행 활동"
          className="space-y-1"
        >
          {activities.map((activity, idx) => (
            <DiscussionActivityTraceItem
              key={`${activity.actionKind}-${activity.label}-${activity.detail ?? ''}-${String(idx)}`}
              activity={activity}
              icon={<LiveActionIcon actionKind={activity.actionKind} />}
            />
          ))}
        </ul>
      ) : null}

      {trimmedReasoning !== null ? (
        <p
          data-testid="discussion-live-reasoning-summary"
          className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--muted-foreground)]"
        >
          {trimmedReasoning}
        </p>
      ) : null}
    </div>
  );
}

function TurnReasoningDisclosure({
  turn,
  align = 'start',
}: {
  readonly turn: DiscussionTurn;
  readonly align?: 'start' | 'center' | 'end' | undefined;
}): ReactElement | null {
  const [expanded, setExpanded] = useState(false);
  const reasoning =
    turn.reasoningSummary !== undefined && turn.reasoningSummary.trim().length > 0
      ? turn.reasoningSummary.trim()
      : null;
  const activities = turn.activityLog ?? [];
  if (reasoning === null && activities.length === 0) {
    return null;
  }

  const firstPreviewLine =
    reasoning?.split(/\r?\n/).find((line) => line.trim().length > 0)?.trim() ??
    (activities[0] !== undefined
      ? `${activities[0].label}${activities[0].detail !== null ? ` · ${activities[0].detail}` : ''}`
      : '');
  const latencyText = formatLatencyLabel(turn.latencyMs);
  const buttonAlignClass =
    align === 'end'
      ? 'justify-end text-right'
      : align === 'center'
        ? 'justify-center text-center'
        : 'justify-start text-left';

  return (
    <div className="w-full space-y-1.5">
      <button
        type="button"
        data-testid="discussion-turn-reasoning-toggle"
        aria-expanded={expanded}
        onClick={() => {
          setExpanded((prev) => !prev);
        }}
        className={`group flex w-full cursor-pointer items-center gap-1.5 text-xs text-[var(--debate-muted)] transition-colors duration-150 hover:text-[var(--foreground)] ${buttonAlignClass}`}
      >
        <ChevronRightIcon
          className={`size-3.5 shrink-0 transition-transform duration-200 ${
            expanded ? 'rotate-90 text-[var(--foreground)]' : ''
          }`}
        />
        <AutoSparkIcon className="size-3.5 shrink-0 text-[var(--debate-lavender-accent)]" />
        <span className="shrink-0 font-medium">
          추론 과정{activities.length > 0 ? ` (${String(activities.length)}단계)` : ''}
          {latencyText !== null ? ` · ${latencyText}` : ''}
        </span>
        {!expanded && firstPreviewLine.length > 0 ? (
          <span className="min-w-0 truncate text-[11px] text-[var(--muted-foreground)]">
            — {firstPreviewLine}
          </span>
        ) : null}
        <span className="shrink-0 text-[11px] font-medium text-[var(--link)] opacity-80 group-hover:opacity-100">
          {expanded ? '접기' : '펼치기'}
        </span>
      </button>

      {expanded ? (
        <div className={`w-full text-left ${align === 'start' ? 'pl-5' : ''}`}>
          <ScrollableReasoningTrace
            reasoningText={reasoning}
            activities={activities}
            autoFollow={false}
            testId="discussion-turn-reasoning-panel"
          />
        </div>
      ) : null}
    </div>
  );
}

export function DiscussionArenaView({
  sessionId = null,
  sessionTitle,
  sessionStatus,
  goal,
  activeWorkspaceName,
  attachedSkillIds,
  models,
  effects,
  assistants,
  appliedPersonas,
  branchLabel = null,
  forkedFromTurnSeq = null,
  quotaExhaustedRole = null,
  adrReceipt = null,
  running,
  steps,
  activeStep,
  activeSteps,
  liveEvents,
  liveTracesByStep,
  turns,
  conclusion,
  result,
  unavailableMessage,
  stoppedByUser = false,
  requestId,
  totalElapsedLabel,
  activeStepElapsedLabel,
  queuedInterventionCount,
  copyMessage,
  canRun,
  availabilityMap,
  resumeBusy = false,
  stopBusy,
  stopError,
  planningBusy = false,
  planningProgress = null,
  adrDraftBusy = false,
  adrCommitBusy = false,
  hasPlanDraft = false,
  hasAdrDraft = false,
  handoffError = null,
  postConclusionMode,
  onSelectPostConclusionMode,
  scrollTargetRequest = null,
  latestCompletion = null,
  pendingExtension = null,
  extensionDecisionBusy = false,
  onSubmitExtensionDecision,
  lastInterventionReceipt = null,
  handoffSection,
  memorySection,
  onBackToSetup,
  onStopDiscussion,
  onRestartDiscussion,
  onUploadMedia,
  onSubmitIntervention,
  onResumeDiscussion,
  multiparty,
  onResumeMultiparty,
  incompatibleResumeError = null,
  forkBusy = false,
  onForkWithCurrentPromptBundle,
  onOpenForkModal,
  onRequestPlanHandoff,
  onCancelPlanHandoff,
  onRequestAdrDraft,
  onOpenSourcesSidebar,
}: DiscussionArenaViewProps): ReactElement {
  const reduceMotion = useReducedMotion() === true;
  const [interventionOpen, setInterventionOpen] = useState(false);
  const [participantFilter, setParticipantFilter] = useState<string>('all');
  const [phaseFilter, setPhaseFilter] = useState<string>('all');
  const [topicCollapsed, setTopicCollapsed] = useState(false);
  const [collapsedTurnIds, setCollapsedTurnIds] = useState<ReadonlySet<string>>(() => new Set());
  const [arenaWidthPx, setArenaWidthPx] = useState<number>(() => readStoredArenaWidth());
  const [arenaWidthMode, setArenaWidthMode] = useState<ArenaWidthMode>(() =>
    readStoredArenaWidthMode(),
  );
  const [resizingEdge, setResizingEdge] = useState<'left' | 'right' | null>(null);
  const [manualRecoverySessionId, setManualRecoverySessionId] = useState<string | null>(null);
  const [internalPostMode, setInternalPostMode] = useState<DiscussionPostConclusionMode | null>(
    null,
  );
  const endOfFeedRef = useRef<HTMLDivElement | null>(null);
  const recoverySectionRef = useRef<HTMLElement | null>(null);
  const arenaContentRef = useRef<HTMLDivElement | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);
  const widthAnimationRef = useRef<Animation | null>(null);
  const pendingWidthTransitionRef = useRef<{
    readonly fromPx: number;
    readonly durationMs: number;
  } | null>(null);

  const cancelWidthAnimation = useCallback((): void => {
    const active = widthAnimationRef.current;
    if (active !== null) {
      widthAnimationRef.current = null;
      active.cancel();
    }
    if (arenaContentRef.current !== null) {
      arenaContentRef.current.style.willChange = '';
    }
  }, []);

  useEffect(
    () => () => {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
      cancelWidthAnimation();
    },
    [cancelWidthAnimation],
  );

  const queueSmoothWidthTransition = useCallback(
    (durationMs: number): void => {
      if (reduceMotion) {
        pendingWidthTransitionRef.current = null;
        return;
      }
      const currentWidth = arenaContentRef.current?.getBoundingClientRect().width ?? 0;
      pendingWidthTransitionRef.current =
        currentWidth > 0 ? { fromPx: currentWidth, durationMs } : null;
    },
    [reduceMotion],
  );

  useLayoutEffect(() => {
    const pending = pendingWidthTransitionRef.current;
    pendingWidthTransitionRef.current = null;
    const el = arenaContentRef.current;
    if (pending === null || reduceMotion || el === null) {
      return;
    }

    // Cancel any running WAAPI width animation first so layout reflects the committed target style.
    cancelWidthAnimation();

    const targetWidth = el.getBoundingClientRect().width;
    if (
      targetWidth <= 0 ||
      Math.abs(targetWidth - pending.fromPx) <= 1 ||
      typeof el.animate !== 'function'
    ) {
      return;
    }

    el.style.willChange = 'max-width';
    const animation = el.animate(
      [
        { maxWidth: `${pending.fromPx.toFixed(1)}px` },
        { maxWidth: `${targetWidth.toFixed(1)}px` },
      ],
      {
        duration: pending.durationMs,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
    );
    widthAnimationRef.current = animation;

    const clearIfCurrent = (): void => {
      if (widthAnimationRef.current === animation) {
        widthAnimationRef.current = null;
        if (arenaContentRef.current !== null) {
          arenaContentRef.current.style.willChange = '';
        }
      }
    };
    animation.onfinish = clearIfCurrent;
    animation.oncancel = clearIfCurrent;
  }, [arenaWidthMode, arenaWidthPx, cancelWidthAnimation, reduceMotion]);

  const updateArenaWidth = useCallback(
    (nextWidth: number, nextMode: ArenaWidthMode, durationMs = 280): void => {
      const clamped = clampArenaWidth(nextWidth);
      queueSmoothWidthTransition(durationMs);
      setArenaWidthPx(clamped);
      setArenaWidthMode(nextMode);
      persistArenaWidth(clamped, nextMode);
    },
    [queueSmoothWidthTransition],
  );

  const handleToggleWidthMode = useCallback((): void => {
    const nextMode: ArenaWidthMode = arenaWidthMode === 'full' ? 'standard' : 'full';
    queueSmoothWidthTransition(nextMode === 'full' ? 340 : 280);
    setArenaWidthMode(nextMode);
    persistArenaWidth(arenaWidthPx, nextMode);
  }, [arenaWidthMode, arenaWidthPx, queueSmoothWidthTransition]);

  const handleArenaResizePointerDown = useCallback(
    (edge: 'left' | 'right', event: ReactPointerEvent<HTMLDivElement>): void => {
      if (event.button !== 0 && event.pointerType === 'mouse') {
        return;
      }
      event.preventDefault();
      resizeCleanupRef.current?.();
      const startX = event.clientX;
      const measuredWidth = arenaContentRef.current?.getBoundingClientRect().width ?? 0;
      pendingWidthTransitionRef.current = null;
      cancelWidthAnimation();
      const startWidth =
        measuredWidth > 0
          ? clampArenaWidth(measuredWidth)
          : arenaWidthMode === 'full'
            ? ARENA_MAX_WIDTH
            : arenaWidthPx;
      setResizingEdge(edge);

      const handlePointerMove = (moveEvent: globalThis.PointerEvent): void => {
        const rawDelta =
          edge === 'right' ? moveEvent.clientX - startX : startX - moveEvent.clientX;
        const nextWidth = clampArenaWidth(startWidth + rawDelta * 2);
        setArenaWidthMode('standard');
        setArenaWidthPx(nextWidth);
        persistArenaWidth(nextWidth, 'standard');
      };

      const finishResize = (): void => {
        setResizingEdge(null);
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', finishResize);
        window.removeEventListener('pointercancel', finishResize);
        resizeCleanupRef.current = null;
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', finishResize);
      window.addEventListener('pointercancel', finishResize);
      resizeCleanupRef.current = finishResize;
    },
    [arenaWidthMode, arenaWidthPx, cancelWidthAnimation],
  );

  const handleArenaResizeKeyDown = useCallback(
    (edge: 'left' | 'right', event: KeyboardEvent<HTMLDivElement>): void => {
      const step = event.shiftKey ? 48 : 24;
      const baseWidth = arenaWidthMode === 'full' ? ARENA_MAX_WIDTH : arenaWidthPx;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        updateArenaWidth(edge === 'right' ? baseWidth - step : baseWidth + step, 'standard', 160);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        updateArenaWidth(edge === 'right' ? baseWidth + step : baseWidth - step, 'standard', 160);
      } else if (event.key === 'Home') {
        event.preventDefault();
        updateArenaWidth(ARENA_MIN_WIDTH, 'standard', 260);
      } else if (event.key === 'End') {
        event.preventDefault();
        updateArenaWidth(ARENA_MAX_WIDTH, 'standard', 260);
      }
    },
    [arenaWidthMode, arenaWidthPx, updateArenaWidth],
  );

  const rawVisibleTurns =
    conclusion !== undefined
      ? turns.filter((turn, idx) => {
          if (conclusion.turnSeq !== undefined && turn.turnSeq !== undefined) {
            return turn.turnSeq !== conclusion.turnSeq;
          }
          return turn.jobId !== conclusion.jobId || idx !== turns.lastIndexOf(conclusion);
        })
      : turns;
  const visibleTurns = filterArenaTurnsBySelection(rawVisibleTurns, participantFilter, phaseFilter);
  const availablePhases = collectAvailablePhaseIds(turns, multiparty?.stepAttributions);
  const focusedTurnSeq = scrollTargetRequest?.turnSeq ?? null;
  const isStoppedByUser = stoppedByUser || result?.stoppedByUser === true;
  const showStoppedBanner =
    !running &&
    pendingExtension === null &&
    (result?.status === 'partial' ||
      sessionStatus === 'partial' ||
      sessionStatus === 'unavailable') &&
    isStoppedByUser;
  const showErrorAlert =
    !isStoppedByUser &&
    pendingExtension === null &&
    (unavailableMessage !== null || result?.status === 'partial');
  const completedModelTurnsCount = turns.filter((turn) => turn.role !== 'human').length;
  const isLongTopic = goal.length > 140 || goal.includes('\n');

  const toggleTurnCollapsed = (turnId: string): void => {
    setCollapsedTurnIds((prev) => {
      const next = new Set(prev);
      if (next.has(turnId)) {
        next.delete(turnId);
      } else {
        next.add(turnId);
      }
      return next;
    });
  };

  useEffect(() => {
    if (scrollTargetRequest === null) {
      return;
    }
    const container = arenaContentRef.current;
    if (container === null) {
      return;
    }
    const target = container.querySelector(
      `[data-turn-seq="${String(scrollTargetRequest.turnSeq)}"]`,
    );
    if (target !== null && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [scrollTargetRequest, turns.length, reduceMotion]);

  useEffect(() => {
    const el = endOfFeedRef.current;
    if (el !== null && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'end' });
    }
  }, [turns.length, activeStep?.stepIndex, showStoppedBanner, reduceMotion]);

  const effectiveActiveSteps: readonly DiscussionActiveStep[] = useMemo(() => {
    if (activeSteps !== undefined && activeSteps.length > 0) {
      return activeSteps;
    }
    return activeStep !== null ? [activeStep] : [];
  }, [activeSteps, activeStep]);
  const primaryActiveStep = effectiveActiveSteps[0] ?? activeStep;

  const isModeratorSpeaking = running && effectiveActiveSteps.some((s) => s.role === 'moderator');
  const isParticipantASpeaking = running && effectiveActiveSteps.some((s) => s.role === 'a');
  const isParticipantBSpeaking = running && effectiveActiveSteps.some((s) => s.role === 'b');
  const isBlindParallelActive =
    running && isParticipantASpeaking && isParticipantBSpeaking;
  const latestLiveEvent = liveEvents.at(-1) ?? null;

  const totalStepsCount = Math.max(1, steps.length);
  const highestRoundCount = useMemo(
    () => steps.reduce((acc, item) => Math.max(acc, item.round), 1),
    [steps],
  );
  const currentStepNumber =
    running && primaryActiveStep !== null
      ? Math.min(totalStepsCount, primaryActiveStep.stepIndex + 1)
      : Math.min(totalStepsCount, completedModelTurnsCount);
  const pointerAngle = isBlindParallelActive
    ? 0
    : isParticipantASpeaking
      ? -90
      : isParticipantBSpeaking
        ? 90
        : 180;
  const pointerColor = isModeratorSpeaking
    ? 'var(--link)'
    : isBlindParallelActive
      ? 'var(--debate-butter-accent)'
      : isParticipantASpeaking
        ? 'var(--warning)'
        : isParticipantBSpeaking
          ? 'var(--success)'
          : conclusion !== undefined
            ? 'var(--foreground)'
            : 'var(--muted-foreground)';
  const orbitalSegmentGap = totalStepsCount > 1 ? 6.5 : 0;
  const orbitalSegmentLength = Math.max(
    8,
    ORBITAL_CIRCUMFERENCE / totalStepsCount - orbitalSegmentGap,
  );
  const orbitalStepDegrees = 360 / totalStepsCount;

  const deduplicatedActivities = useMemo(
    () => deduplicateLiveActivities(liveEvents),
    [liveEvents],
  );
  const liveReasoningSummary = useMemo(
    () =>
      [...liveEvents]
        .reverse()
        .find(
          (event) => event.reasoningSummary !== null && event.reasoningSummary.trim().length > 0,
        )?.reasoningSummary ?? null,
    [liveEvents],
  );
  const liveTextPreview = useMemo(
    () =>
      [...liveEvents]
        .reverse()
        .find((event) => event.textPreview !== null && event.textPreview.trim().length > 0)
        ?.textPreview ?? null,
    [liveEvents],
  );
  const citationSummary = useMemo(
    () => extractDiscussionSourcesByParticipant(turns, models),
    [turns, models],
  );
  const resolveStepTrace = (stepIndex: number): DiscussionStepLiveTrace => {
    const perStep = liveTracesByStep?.get(stepIndex);
    if (perStep !== undefined) {
      return perStep;
    }
    return {
      activities: deduplicatedActivities,
      reasoningSummary: liveReasoningSummary,
      textPreview: liveTextPreview,
      latestActionLabel: latestLiveEvent?.actionLabel ?? null,
    };
  };
  const isResumable =
    !running &&
    sessionId !== null &&
    conclusion === undefined &&
    (sessionStatus === 'partial' ||
      sessionStatus === 'unavailable' ||
      result?.status === 'partial') &&
    (quotaExhaustedRole !== null ||
      steps.length === 0 ||
      steps.some((step) => step.status !== 'completed'));
  const hasBlockedCurrentSeat = (['a', 'moderator', 'b'] as const).some(
    (role) => availabilityMap?.get(models[role].id)?.usable === false,
  );
  const needsModelSwap = quotaExhaustedRole !== null || hasBlockedCurrentSeat;
  const isManualRecoveryOpen = sessionId !== null && manualRecoverySessionId === sessionId;
  const recoveryResumeHandler = resolveLegacyRecoveryResumeHandler({
    isResumable,
    legacyResumeHandler: onResumeDiscussion,
    hasMultipartyResumeHandler: onResumeMultiparty !== undefined,
    multiparty,
    isStoppedByUser,
    needsModelSwap,
    isManualRecoveryOpen,
  });
  const isRecoveryBarExpanded = recoveryResumeHandler !== null;

  const handleOpenModelSwapRecovery = (): void => {
    if (sessionId !== null) {
      setManualRecoverySessionId(sessionId);
    }
    if (recoverySectionRef.current !== null) {
      recoverySectionRef.current.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    } else {
      window.requestAnimationFrame(() => {
        recoverySectionRef.current?.scrollIntoView({
          behavior: reduceMotion ? 'auto' : 'smooth',
          block: 'center',
        });
      });
    }
  };

  const hasPlanContent = hasPlanDraft || handoffSection !== undefined || planningBusy;
  const hasMemoryContent =
    hasAdrDraft || adrDraftBusy || adrCommitBusy || adrReceipt !== null;
  const canShowPlanningSegment = onRequestPlanHandoff !== undefined || hasPlanContent;
  const canShowMemorySegment =
    onRequestAdrDraft !== undefined || hasMemoryContent;
  const effectivePostMode: DiscussionPostConclusionMode | null =
    postConclusionMode !== undefined
      ? postConclusionMode
      : (internalPostMode ??
        (planningBusy || handoffSection !== undefined
          ? 'planning'
          : adrDraftBusy || adrCommitBusy
            ? 'memory'
            : null));

  const handleSelectPlanningSegment = (): void => {
    if (onSelectPostConclusionMode !== undefined) {
      onSelectPostConclusionMode('planning');
    } else {
      setInternalPostMode('planning');
    }
    if (!hasPlanContent) {
      onRequestPlanHandoff?.();
    }
  };

  const handleExportMarkdown = (): void => {
    const markdown = buildDiscussionMarkdownExport({
      title: sessionTitle ?? goal,
      goal,
      workspaceName: activeWorkspaceName,
      models,
      turns,
      conclusion,
      spec: multiparty?.spec,
      currentBaseline: multiparty?.currentBaseline,
      outcomeAxes: multiparty?.outcomeAxes,
      resolutionDrafts: multiparty?.resolutionDrafts,
      participantFailures: multiparty?.participantFailures,
      assistantReceipts: multiparty?.assistantReceipts,
    });
    downloadDiscussionMarkdown(sanitizeDiscussionExportFilename(sessionTitle ?? goal), markdown);
  };

  const handleSelectMemorySegment = (): void => {
    if (onSelectPostConclusionMode !== undefined) {
      onSelectPostConclusionMode('memory');
    } else {
      setInternalPostMode('memory');
    }
    if (!hasAdrDraft && !adrDraftBusy && adrReceipt === null) {
      onRequestAdrDraft?.();
    }
  };

  const planningPanelContent =
    handoffSection !== undefined ? (
      handoffSection
    ) : planningBusy ? (
      <DiscussionLivePlanningInspector
        progress={
          planningProgress ?? {
            startedAtMs: 0,
            elapsedMs: 0,
            moderatorModelId: models.moderator.id,
            moderatorModelName: models.moderator.displayName,
            effect: effects.moderator,
            turnCount: turns.length,
            citedPaths: [],
            promptChars: 0,
            liveEvents: [],
            latestActionKind: 'thinking',
            latestActionLabel: '중재자 계획 준비 중',
            latestDetail: null,
            latestReasoning: null,
            latestDraftPreview: null,
          }
        }
        onCancel={() => {
          onCancelPlanHandoff?.();
        }}
      />
    ) : null;

  return (
    <div
      data-testid="discussion-arena-view"
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--background)]"
    >
      <div
        ref={arenaContentRef}
        data-testid="discussion-arena-content"
        data-width-mode={arenaWidthMode}
        style={{
          maxWidth: arenaWidthMode === 'full' ? '100%' : `${String(arenaWidthPx)}px`,
        }}
        className="@container relative mx-auto flex min-h-0 w-full flex-1 flex-col overflow-visible bg-[var(--background)]"
      >
        {/* Left & Right Horizontal Resize Handles */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="토론 영역 왼쪽 너비 조절"
          aria-valuemin={ARENA_MIN_WIDTH}
          aria-valuemax={ARENA_MAX_WIDTH}
          aria-valuenow={arenaWidthMode === 'full' ? ARENA_MAX_WIDTH : arenaWidthPx}
          tabIndex={0}
          data-testid="discussion-arena-resize-left"
          title="드래그하여 좌우 너비 조절 · 더블클릭으로 기본 너비 복원"
          onPointerDown={(event) => {
            handleArenaResizePointerDown('left', event);
          }}
          onDoubleClick={() => {
            updateArenaWidth(ARENA_DEFAULT_WIDTH, 'standard');
          }}
          onKeyDown={(event) => {
            handleArenaResizeKeyDown('left', event);
          }}
          className="group/arena-left absolute top-0 bottom-0 -left-1 z-20 hidden w-2.5 cursor-ew-resize touch-none items-center justify-center focus:outline-none sm:flex"
        >
          <span
            aria-hidden="true"
            className={
              resizingEdge === 'left'
                ? 'h-full w-0.5 bg-[var(--link)] transition-colors duration-150'
                : 'h-full w-0.5 bg-transparent group-hover/arena-left:bg-[var(--border)] group-focus-visible/arena-left:bg-[var(--link)] transition-colors duration-150'
            }
          />
        </div>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="토론 영역 오른쪽 너비 조절"
          aria-valuemin={ARENA_MIN_WIDTH}
          aria-valuemax={ARENA_MAX_WIDTH}
          aria-valuenow={arenaWidthMode === 'full' ? ARENA_MAX_WIDTH : arenaWidthPx}
          tabIndex={0}
          data-testid="discussion-arena-resize-right"
          title="드래그하여 좌우 너비 조절 · 더블클릭으로 기본 너비 복원"
          onPointerDown={(event) => {
            handleArenaResizePointerDown('right', event);
          }}
          onDoubleClick={() => {
            updateArenaWidth(ARENA_DEFAULT_WIDTH, 'standard');
          }}
          onKeyDown={(event) => {
            handleArenaResizeKeyDown('right', event);
          }}
          className="group/arena-right absolute top-0 -right-1 bottom-0 z-20 hidden w-2.5 cursor-ew-resize touch-none items-center justify-center focus:outline-none sm:flex"
        >
          <span
            aria-hidden="true"
            className={
              resizingEdge === 'right'
                ? 'h-full w-0.5 bg-[var(--link)] transition-colors duration-150'
                : 'h-full w-0.5 bg-transparent group-hover/arena-right:bg-[var(--border)] group-focus-visible/arena-right:bg-[var(--link)] transition-colors duration-150'
            }
          />
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Top Arena Header: Utility Strip + Topic Row + A+B Hybrid Variant 1 Orbital Moderator Dial */}
          <div className="shrink-0 border-b border-[var(--card-border)] bg-[var(--background)]">
            {/* Row 1: Slim Top Action Utility Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)]/75 px-3 py-2 sm:px-5">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={running}
                  onClick={onBackToSetup}
                  className={`${TW_BTN_SECONDARY} shrink-0 px-2.5 py-0.5`}
                >
                  <ArrowLeftIcon className="size-3.5" />
                  <span>토론 설정</span>
                </button>

                {activeWorkspaceName !== null && activeWorkspaceName.trim().length > 0 ? (
                  <span
                    data-testid="discussion-workspace-chip"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]"
                  >
                    <FolderClosedIcon className="size-3 shrink-0" />
                    <span>{activeWorkspaceName}</span>
                  </span>
                ) : null}

                {branchLabel !== null && branchLabel.trim().length > 0 ? (
                  <span
                    data-testid="discussion-branch-badge"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--foreground)]"
                  >
                    <GitBranchForkIcon className="size-3 shrink-0 text-[var(--link)]" />
                    <span>Branch {branchLabel}</span>
                    {forkedFromTurnSeq !== null ? (
                      <span className="text-[var(--muted-foreground)] tabular-nums">
                        (#{String(forkedFromTurnSeq)})
                      </span>
                    ) : null}
                  </span>
                ) : null}

                <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  {running && primaryActiveStep !== null
                    ? `${String(primaryActiveStep.round)}라운드 진행 중`
                    : `총 ${String(highestRoundCount)}라운드`}
                </span>

                {attachedSkillIds.length > 0 ? (
                  <div className="hidden items-center gap-1 sm:flex">
                    {attachedSkillIds.map((skillId) => (
                      <span
                        key={skillId}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
                      >
                        <SkillsLayersIcon className="size-3 shrink-0 text-[var(--muted-foreground)]" />
                        <span>${skillId}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {copyMessage.length > 0 ? (
                  <span role="status" aria-live="polite" className="text-xs text-[var(--muted-foreground)]">
                    {copyMessage}
                  </span>
                ) : null}

                <button
                  type="button"
                  data-testid="discussion-arena-width-toggle"
                  aria-pressed={arenaWidthMode === 'full'}
                  title={
                    arenaWidthMode === 'full' ? '표준 너비로 축소' : '전체 너비로 확장'
                  }
                  onClick={handleToggleWidthMode}
                  className={`${TW_BTN_SECONDARY} shrink-0 cursor-pointer px-2.5 py-0.5 transition-[background-color,border-color,transform] duration-150 active:scale-[0.97]`}
                >
                  <motion.span
                    key={arenaWidthMode}
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.88 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="inline-flex items-center gap-1.5"
                  >
                    {arenaWidthMode === 'full' ? (
                      <HorizontalShrinkIcon className="size-3.5" />
                    ) : (
                      <HorizontalExpandIcon className="size-3.5" />
                    )}
                    <span>{arenaWidthMode === 'full' ? '표준 너비' : '전체 너비'}</span>
                  </motion.span>
                </button>

                {running ? (
                  <DiscussionStopControls
                    totalElapsedLabel={totalElapsedLabel}
                    stopBusy={stopBusy}
                    onStopDiscussion={onStopDiscussion}
                  />
                ) : (
                  <>
                    {conclusion !== undefined ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)] px-2.5 py-0.5 text-xs font-medium text-[var(--foreground)]">
                        <CheckIcon className="size-3.5 text-[var(--success)]" />
                        <span>결론 완료</span>
                      </span>
                    ) : null}

                    {isResumable && onResumeDiscussion !== undefined ? (
                      <button
                        type="button"
                        data-testid="discussion-header-resume-button"
                        disabled={resumeBusy || (!needsModelSwap && !canRun)}
                        title={
                          needsModelSwap
                            ? '좌석 모델 교체 후 이어가기 영역으로 이동'
                            : '중단된 지점부터 바로 이어가기'
                        }
                        onClick={() => {
                          if (needsModelSwap) {
                            handleOpenModelSwapRecovery();
                            return;
                          }
                          void onResumeDiscussion(models, effects);
                        }}
                        className={`${TW_BTN_PRIMARY} cursor-pointer px-3 py-1`}
                      >
                        <PlayIcon className="size-3.5" />
                        <span>{resumeBusy ? '이어가는 중...' : '다시 이어가기'}</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      className={`${TW_BTN_SECONDARY} cursor-pointer px-2.5 py-0.5`}
                      disabled={!canRun || resumeBusy}
                      onClick={onRestartDiscussion}
                    >
                      <RefreshIcon className="size-3.5" />
                      <span>
                        {isResumable && onResumeDiscussion !== undefined
                          ? '처음부터 다시 시작'
                          : '토론 다시 시작'}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <DiscussionStopErrorBanner message={stopError} />

            {/* Row 2: Dedicated Frameless Discussion Topic Bar */}
            <div
              data-testid="discussion-topic-header"
              className="flex items-start justify-between gap-2.5 border-b border-[var(--card-border)]/75 px-3 py-2 sm:px-5"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <span className="mt-0.5 shrink-0 rounded-lg bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-semibold text-[var(--muted-foreground)]">
                  토론 주제
                </span>
                <h1
                  className={
                    topicCollapsed
                      ? 'min-w-0 flex-1 truncate text-xs font-medium text-[var(--foreground)] sm:text-sm'
                      : 'codex-scroll max-h-24 min-w-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words text-xs font-medium leading-relaxed text-[var(--foreground)] sm:text-sm'
                  }
                >
                  {goal}
                </h1>
              </div>

              {isLongTopic ? (
                <button
                  type="button"
                  data-testid="discussion-topic-toggle"
                  aria-expanded={!topicCollapsed}
                  onClick={() => {
                    setTopicCollapsed((prev) => !prev);
                  }}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                >
                  <ChevronDownIcon
                    className={`size-3 shrink-0 transition-transform duration-150 ${
                      topicCollapsed ? '-rotate-90' : ''
                    }`}
                  />
                  <span>{topicCollapsed ? '주제 펼치기' : '주제 접기'}</span>
                </button>
              ) : null}
            </div>

            {/* Row 3: Hybrid Variant 1 Stage — Frameless Participant Wings + Taut Beams + Center Orbital Moderator Dial */}
            <div className="px-3 py-3.5 sm:px-5">
              <div className="grid grid-cols-2 items-center gap-x-3 gap-y-2 @md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                {/* Left Frameless Wing (Participant A) + Taut Horizon Beam */}
                <div className="order-2 flex min-w-0 items-center gap-2.5 @md:order-1">
                  <div
                    data-testid="discussion-wing-a"
                    data-speaking={isParticipantASpeaking ? 'true' : 'false'}
                    className={`min-w-0 max-w-56 transition-opacity duration-200 ${
                      isParticipantASpeaking
                        ? 'opacity-100'
                        : running
                          ? 'opacity-50'
                          : 'opacity-80'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-1.5 text-xs">
                      <span
                        className={`size-2 shrink-0 rounded-full ${
                          isParticipantASpeaking
                            ? 'debate-spark-dot bg-[var(--warning)]'
                            : 'bg-[var(--muted-foreground)]/40'
                        }`}
                      />
                      <span className="shrink-0 font-semibold text-[var(--muted-foreground)]">
                        참가자 A
                      </span>
                      <SeatEffectEmblem effect={effects.a} />
                      <span className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
                        · {formatNativeEffectTitle(effects.a)}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-sm font-bold tracking-tight text-[var(--foreground)]">
                      {models.a.displayName}
                    </div>
                    {appliedPersonas?.a !== null && appliedPersonas?.a !== undefined ? (
                      <div
                        data-testid="discussion-seat-persona-badge-a"
                        className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]"
                      >
                        <ProfilesIcon className="size-3 shrink-0" />
                        <span className="truncate">{appliedPersonas.a.displayName}</span>
                      </div>
                    ) : null}
                    <DiscussionArenaAssistantBadge role="a" assistants={assistants} />
                  </div>

                  <svg
                    viewBox="0 0 160 16"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="hidden h-4 min-w-4 flex-1 overflow-visible @xl:block"
                  >
                <line
                  x1="0"
                  y1="8"
                  x2="160"
                  y2="8"
                  stroke="var(--card-border)"
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                />
                {isParticipantASpeaking ? (
                  <line
                    x1="0"
                    y1="8"
                    x2="160"
                    y2="8"
                    pathLength={1}
                    stroke="var(--warning)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className="debate-beam-l2c"
                  />
                ) : null}
                {isModeratorSpeaking ? (
                  <line
                    x1="0"
                    y1="8"
                    x2="160"
                    y2="8"
                    pathLength={1}
                    stroke="var(--link)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className="debate-beam-out-left"
                  />
                ) : null}
              </svg>
            </div>

            {/* Center Orbital Moderator Dial: Segmented Progress Ring + Rotating Pointer Circle */}
            <div className="order-1 col-span-2 flex min-w-0 flex-col items-center px-1 @md:order-2 @md:col-span-1">
              <div
                data-testid="discussion-arena-moderator-rostrum"
                data-speaking={isModeratorSpeaking ? 'true' : 'false'}
                className="relative flex size-24 items-center justify-center"
              >
                {isModeratorSpeaking ? (
                  <span
                    aria-hidden="true"
                    className="debate-orbital-halo pointer-events-none absolute inset-1.5 rounded-full border border-[var(--link)]/45"
                  />
                ) : null}

                {/* Dynamic N-Segment Circular Progress Ring */}
                <svg
                  viewBox={`0 0 ${String(ORBITAL_VIEWBOX_SIZE)} ${String(ORBITAL_VIEWBOX_SIZE)}`}
                  role="group"
                  aria-label="토론 진행 단계"
                  data-testid="discussion-live-pipeline"
                  className="absolute inset-0 size-full"
                >
                  {steps.map((step, i) => {
                    const isCurrent =
                      running &&
                      effectiveActiveSteps.some((active) => active.stepIndex === step.stepIndex);
                    const minActiveIndex =
                      effectiveActiveSteps.length > 0
                        ? Math.min(...effectiveActiveSteps.map((active) => active.stepIndex))
                        : completedModelTurnsCount;
                    const isDone =
                      !isCurrent &&
                      (step.status === 'completed' ||
                        (running && effectiveActiveSteps.length > 0
                          ? step.stepIndex < minActiveIndex
                          : step.stepIndex < completedModelTurnsCount));
                    const segColor = isCurrent
                      ? 'var(--warning)'
                      : isDone
                        ? 'var(--foreground)'
                        : 'var(--border)';
                    const segStrokeWidth = isCurrent ? 3.2 : 2;
                    const rotationDeg =
                      -90 + i * orbitalStepDegrees + (totalStepsCount > 1 ? 4 : 0);

  return (
                      <circle
                        key={`${String(step.round)}-${String(step.stepIndex)}-${step.shortLabel}`}
                        data-testid={`discussion-step-segment-${String(step.stepIndex + 1)}`}
                        data-state={isCurrent ? 'active' : isDone ? 'done' : 'pending'}
                        cx={ORBITAL_CENTER}
                        cy={ORBITAL_CENTER}
                        r={ORBITAL_RADIUS}
                        fill="none"
                        stroke={segColor}
                        strokeWidth={segStrokeWidth}
                        strokeDasharray={`${orbitalSegmentLength.toFixed(1)} ${ORBITAL_CIRCUMFERENCE.toFixed(1)}`}
                        strokeLinecap="round"
                        transform={`rotate(${rotationDeg.toFixed(1)} ${String(ORBITAL_CENTER)} ${String(ORBITAL_CENTER)})`}
                      >
                        <title>{`${String(step.stepIndex + 1)}. ${step.shortLabel}`}</title>
                      </circle>
                    );
                  })}
                </svg>

                {/* Inner Circular Moderator Dial + Rotating Directional Pointer */}
                <div
                  className={`debate-orbital-inner relative flex flex-col items-center justify-center rounded-full border transition-colors duration-200 ${
                    isModeratorSpeaking
                      ? 'border-[var(--link)] bg-[var(--secondary)]'
                      : 'border-[var(--border)] bg-[var(--background)]'
                  }`}
                >
                  <svg
                    viewBox="0 0 70 70"
                    aria-hidden="true"
                    style={{ transform: `rotate(${String(pointerAngle)}deg)` }}
                    className="pointer-events-none absolute inset-0 size-full transition-transform duration-500 ease-out"
                  >
                    <circle cx="35" cy="6.5" r="3" fill={pointerColor} />
                  </svg>
                  <span className="text-xs font-bold tracking-tight text-[var(--foreground)]">
                    중재자
                  </span>
                  <span className="font-mono text-xs text-[var(--muted-foreground)] tabular-nums">
                    {`${String(currentStepNumber)}/${String(totalStepsCount)}`}
                  </span>
                </div>
              </div>

              {/* Compact Single Metadata Caption Below Orbital Dial */}
              <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-xs">
                <span className="font-semibold text-[var(--foreground)]">
                  {models.moderator.displayName}
                </span>
                {appliedPersonas?.moderator !== null && appliedPersonas?.moderator !== undefined ? (
                  <span
                    data-testid="discussion-seat-persona-badge-moderator"
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]"
                  >
                    {appliedPersonas.moderator.displayName}
                  </span>
                ) : null}
                <SeatEffectEmblem effect={effects.moderator} />
                <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                  {formatNativeEffectTitle(effects.moderator)}
                </span>
                <span className="text-[var(--muted-foreground)]">·</span>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  {isBlindParallelActive
                    ? `1R 블라인드 병렬 진행 중 · ${activeStepElapsedLabel}`
                    : running && primaryActiveStep !== null
                      ? `${primaryActiveStep.shortLabel} · ${activeStepElapsedLabel}`
                      : conclusion !== undefined
                        ? '최종 결론 완료'
                        : `발언 ${String(turns.length)}건`}
                </span>
              </div>
            </div>

            {/* Right Taut Horizon Beam + Frameless Wing (Participant B) */}
            <div className="order-3 flex min-w-0 items-center justify-end gap-2.5 @md:order-3">
              <svg
                viewBox="0 0 160 16"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="hidden h-4 min-w-4 flex-1 overflow-visible @xl:block"
              >
                <line
                  x1="0"
                  y1="8"
                  x2="160"
                  y2="8"
                  stroke="var(--card-border)"
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                />
                {isParticipantBSpeaking ? (
                  <line
                    x1="0"
                    y1="8"
                    x2="160"
                    y2="8"
                    pathLength={1}
                    stroke="var(--success)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className="debate-beam-r2c"
                  />
                ) : null}
                {isModeratorSpeaking ? (
                  <line
                    x1="0"
                    y1="8"
                    x2="160"
                    y2="8"
                    pathLength={1}
                    stroke="var(--link)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className="debate-beam-out-right"
                  />
                ) : null}
              </svg>

              <div
                data-testid="discussion-wing-b"
                data-speaking={isParticipantBSpeaking ? 'true' : 'false'}
                className={`min-w-0 max-w-56 text-right transition-opacity duration-200 ${
                  isParticipantBSpeaking
                    ? 'opacity-100'
                    : running
                      ? 'opacity-50'
                      : 'opacity-80'
                }`}
              >
                <div className="flex min-w-0 items-center justify-end gap-1.5 text-xs">
                  <span className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
                    {formatNativeEffectTitle(effects.b)} ·
                  </span>
                  <SeatEffectEmblem effect={effects.b} />
                  <span className="shrink-0 font-semibold text-[var(--muted-foreground)]">
                    참가자 B
                  </span>
                  <span
                    className={`size-2 shrink-0 rounded-full ${
                      isParticipantBSpeaking
                        ? 'debate-spark-dot bg-[var(--success)]'
                        : 'bg-[var(--muted-foreground)]/40'
                    }`}
                  />
                </div>
                <div className="mt-0.5 truncate text-sm font-bold tracking-tight text-[var(--foreground)]">
                  {models.b.displayName}
                </div>
                {appliedPersonas?.b !== null && appliedPersonas?.b !== undefined ? (
                  <div
                    data-testid="discussion-seat-persona-badge-b"
                    className="mt-0.5 ml-auto inline-flex max-w-full items-center gap-1 truncate rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]"
                  >
                    <ProfilesIcon className="size-3 shrink-0" />
                    <span className="truncate">{appliedPersonas.b.displayName}</span>
                  </div>
                ) : null}
                <DiscussionArenaAssistantBadge role="b" assistants={assistants} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Frameless Spacious Debate Stream */}
      <div className="codex-scroll min-h-0 flex-1 overflow-y-auto px-3 py-5 sm:px-5">
        <div className="flex min-h-full w-full flex-col gap-5">
          <DiscussionMultipartyHeaderStrip
            spec={multiparty?.spec}
            currentPhase={multiparty?.currentPhase}
            currentBaseline={multiparty?.currentBaseline}
            budget={multiparty?.budget}
            assistantReceipts={multiparty?.assistantReceipts}
            activeSteps={effectiveActiveSteps}
            running={running}
            selectedParticipantFilter={participantFilter}
            onChangeParticipantFilter={setParticipantFilter}
            availablePhases={availablePhases}
            selectedPhaseFilter={phaseFilter}
            onChangePhaseFilter={setPhaseFilter}
          />
          <ol
            aria-label="발언 기록"
            className={visibleTurns.length > 0 || running ? 'space-y-6' : 'hidden'}
          >
            {visibleTurns.map((turn, idx) => {
              const latencyText = formatLatencyLabel(turn.latencyMs);
              const isCollapsed = collapsedTurnIds.has(turn.jobId);
              const turnNumberLabel = `#${String((turn.stepIndex ?? idx) + 1)}${
                latencyText !== null ? ` · ${latencyText}` : ''
              }`;
              const forkTurnSeq = turn.turnSeq ?? idx + 1;
              const isFocusedTurn = focusedTurnSeq !== null && focusedTurnSeq === forkTurnSeq;

              if (turn.role === 'human') {
  return (
                  <motion.li
                    key={turn.jobId}
                    data-testid="discussion-human-turn"
                    data-turn-seq={String(forkTurnSeq)}
                    data-focused={isFocusedTurn ? 'true' : 'false'}
                    initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className={`w-full border-y border-[var(--card-border)]/75 py-3.5 transition-colors duration-150 ${
                      isFocusedTurn ? 'rounded-2xl bg-[var(--link-soft)]/35 px-3 ring-1 ring-[var(--link)]/50' : ''
                    }`}
                  >
                    <div className="mx-auto w-full space-y-2 px-1 @xl:w-[92%]">
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        <ProfilesIcon className="size-3.5 shrink-0 text-[var(--warning)]" />
                        <span className="text-xs font-semibold text-[var(--foreground)]">
                          나 → 중재자에게 개입
                        </span>
                        <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                          #{String(idx + 1)}
                        </span>
                        <TurnContentToggleButton
                          collapsed={isCollapsed}
                          onToggle={() => {
                            toggleTurnCollapsed(turn.jobId);
                          }}
                        />
                        <TurnCopyButton text={turn.text} />
                      </div>

                      {isCollapsed ? (
                        <button
                          type="button"
                          data-testid="discussion-turn-collapsed-preview"
                          onClick={() => {
                            toggleTurnCollapsed(turn.jobId);
                          }}
                          className="mx-auto block w-full cursor-pointer truncate text-center text-xs text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)]"
                        >
                          {summarizeMarkdownPreview(turn.text)}
                        </button>
                      ) : (
                        <div className="text-left">
                          <MarkdownContent text={turn.text} />
                        </div>
                      )}
                    </div>
                  </motion.li>
                );
              }

              if (turn.role === 'moderator') {
                const modPersona = appliedPersonas?.moderator;
  return (
                  <motion.li
                    key={turn.jobId}
                    data-testid="discussion-moderator-drop-card"
                    data-lane="center"
                    data-turn-seq={String(forkTurnSeq)}
                    data-focused={isFocusedTurn ? 'true' : 'false'}
                    initial={reduceMotion ? false : { opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                    className={`w-full border-y border-[var(--border)] py-4 transition-colors duration-150 ${
                      isFocusedTurn ? 'rounded-2xl bg-[var(--link-soft)]/35 px-3 ring-1 ring-[var(--link)]/50' : ''
                    }`}
                  >
                    <div className="mx-auto w-full space-y-2.5 px-1 @xl:w-[92%]">
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <span className="size-2 shrink-0 rounded-full bg-[var(--link)]" />
                        <span className="text-xs font-semibold text-[var(--link)]">
                          {turn.isModeratorSteering === true ? '중재자 스티어링' : '중재자 개입'}
                        </span>
                        <span className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                          {modelDisplayLabel(turn.model)}
                        </span>
                        {modPersona !== null && modPersona !== undefined ? (
                          <span className="rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
                            {modPersona.displayName}
                          </span>
                        ) : null}
                        {turn.effect !== undefined ? (
                          <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                            {formatNativeEffectTitle(turn.effect)}
                          </span>
                        ) : null}
                        <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                          {turnNumberLabel}
                        </span>
                        <TurnContentToggleButton
                          collapsed={isCollapsed}
                          onToggle={() => {
                            toggleTurnCollapsed(turn.jobId);
                          }}
                        />
                        <TurnCopyButton text={turn.text} />
                        {!running && onOpenForkModal !== undefined ? (
                          <TurnForkButton
                            upToTurnSeq={forkTurnSeq}
                            onFork={onOpenForkModal}
                          />
                        ) : null}
                      </div>

                      <TurnReasoningDisclosure turn={turn} align="center" />

                      {isCollapsed ? (
                        <button
                          type="button"
                          data-testid="discussion-turn-collapsed-preview"
                          onClick={() => {
                            toggleTurnCollapsed(turn.jobId);
                          }}
                          className="mx-auto block w-full cursor-pointer truncate text-center text-xs text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)]"
                        >
                          {summarizeMarkdownPreview(turn.text)}
                        </button>
                      ) : (
                        <div className="text-left">
                          <MarkdownContent text={turn.text} />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-center gap-4 pt-0.5 text-[11px] text-[var(--muted-foreground)]">
                        <details className="text-center">
                          <summary className="cursor-pointer hover:text-[var(--foreground)]">
                            기록 ID
                          </summary>
                          <code className="mt-1 block break-all font-mono">{turn.jobId}</code>
                        </details>
                      </div>
                    </div>
                  </motion.li>
                );
              }

              const isLeft = turn.role === 'a';
              const seatPersonaName = resolveTurnPersonaDisplayName(turn, multiparty?.spec, appliedPersonas);

  return (
                <motion.li
                  key={turn.jobId}
                  data-testid={`discussion-turn-${turn.role}`}
                  data-lane={isLeft ? 'left' : 'right'}
                  data-turn-seq={String(forkTurnSeq)}
                  data-focused={isFocusedTurn ? 'true' : 'false'}
                  initial={reduceMotion ? false : { opacity: 0, x: isLeft ? -10 : 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  className={`flex w-full transition-colors duration-150 ${
                    isLeft ? 'justify-start' : 'justify-end'
                  } ${
                    isFocusedTurn ? 'rounded-2xl bg-[var(--link-soft)]/30 p-2 ring-1 ring-[var(--link)]/45' : ''
                  }`}
                >
                  <div
                    className={`flex w-full flex-col space-y-2 px-1 py-1 @lg:w-[92%] @3xl:w-[88%] ${
                      isLeft ? 'mr-auto items-start' : 'ml-auto items-end'
                    }`}
                  >
                    {isLeft ? (
                      <div className="flex w-full flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="size-2 shrink-0 rounded-full bg-[var(--warning)]" />
                          <span className="text-xs font-semibold text-[var(--muted-foreground)]">
                            {resolveTurnDebaterLabel(turn)}
                          </span>
                          <span className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                            {modelDisplayLabel(turn.model)}
                          </span>
                          {seatPersonaName !== null ? (
                            <span className="rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
                              {seatPersonaName}
                            </span>
                          ) : null}
                          {turn.effect !== undefined ? (
                            <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                              {formatNativeEffectTitle(turn.effect)}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                            {turnNumberLabel}
                          </span>
                          <TurnContentToggleButton
                            collapsed={isCollapsed}
                            onToggle={() => {
                              toggleTurnCollapsed(turn.jobId);
                            }}
                          />
                          <TurnCopyButton text={turn.text} />
                          {!running && onOpenForkModal !== undefined ? (
                            <TurnForkButton
                              upToTurnSeq={forkTurnSeq}
                              onFork={onOpenForkModal}
                            />
                          ) : null}
                        </div>
                      </div>
                    ) : (
                      <div className="flex w-full flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!running && onOpenForkModal !== undefined ? (
                            <TurnForkButton
                              upToTurnSeq={forkTurnSeq}
                              onFork={onOpenForkModal}
                            />
                          ) : null}
                          <TurnCopyButton text={turn.text} />
                          <TurnContentToggleButton
                            collapsed={isCollapsed}
                            onToggle={() => {
                              toggleTurnCollapsed(turn.jobId);
                            }}
                          />
                          <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                            {turnNumberLabel}
                          </span>
                        </div>

                        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                          {turn.effect !== undefined ? (
                            <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                              {formatNativeEffectTitle(turn.effect)}
                            </span>
                          ) : null}
                          {seatPersonaName !== null ? (
                            <span className="rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
                              {seatPersonaName}
                            </span>
                          ) : null}
                          <span className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                            {modelDisplayLabel(turn.model)}
                          </span>
                          <span className="text-xs font-semibold text-[var(--muted-foreground)]">
                            {resolveTurnDebaterLabel(turn)}
                          </span>
                          <span className="size-2 shrink-0 rounded-full bg-[var(--success)]" />
                        </div>
                      </div>
                    )}

                    <TurnReasoningDisclosure turn={turn} align={isLeft ? 'start' : 'end'} />

                    {isCollapsed ? (
                      <button
                        type="button"
                        data-testid="discussion-turn-collapsed-preview"
                        onClick={() => {
                          toggleTurnCollapsed(turn.jobId);
                        }}
                        className={`block w-full cursor-pointer truncate text-xs text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)] ${
                          isLeft ? 'text-left' : 'text-right'
                        }`}
                      >
                        {summarizeMarkdownPreview(turn.text)}
                      </button>
                    ) : (
                      <div className="w-full text-left">
                        <MarkdownContent text={turn.text} />
                      </div>
                    )}

                    <div
                      className={`flex w-full flex-wrap items-center gap-4 pt-0.5 text-[11px] text-[var(--muted-foreground)] ${
                        isLeft ? 'justify-start' : 'justify-end'
                      }`}
                    >
                      <details className={isLeft ? 'text-left' : 'text-right'}>
                        <summary className="cursor-pointer hover:text-[var(--foreground)]">
                          기록 ID
                        </summary>
                        <code className="mt-1 block break-all font-mono">{turn.jobId}</code>
                      </details>
                    </div>
                  </div>
                </motion.li>
              );
            })}

            {/* Frameless 3-Lane Active Turn Stream: Single or Simultaneous Blind Parallel Round 1 */}
            {running && effectiveActiveSteps.length >= 2 ? (
              <motion.li
                key={`active-parallel-${effectiveActiveSteps.map((s) => `${s.role}-${String(s.stepIndex)}`).join(':')}`}
                data-testid="discussion-blind-parallel-active-row"
                aria-live="polite"
                initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                className="w-full space-y-3"
              >
                <div className="flex items-center justify-center gap-2">
                  <span className="h-px flex-1 bg-[var(--card-border)]" />
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] px-3 py-0.5 text-[11px] font-semibold text-[var(--debate-butter-ink)]">
                    <span className="debate-spark-dot size-1.5 rounded-full bg-[var(--debate-butter-accent)]" />
                    <span>1R 독립 블라인드 동시 작성 중</span>
                  </span>
                  <span className="h-px flex-1 bg-[var(--card-border)]" />
                </div>

                <div className="grid grid-cols-1 gap-6 @xl:grid-cols-2">
                  {effectiveActiveSteps.map((step) => {
                    const trace = resolveStepTrace(step.stepIndex);
                    const isLeftLane = step.role === 'a';
  return (
                      <div
                        key={`parallel-step-${step.role}-${String(step.stepIndex)}`}
                        data-testid={`discussion-active-turn-card-${step.role}`}
                        data-speaker={step.role}
                        data-lane={isLeftLane ? 'left' : step.role === 'b' ? 'right' : 'center'}
                        className={`w-full space-y-2 px-1 py-1 ${
                          isLeftLane ? 'text-left' : 'text-right'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {isLeftLane ? (
                            <>
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`debate-spark-dot size-2 shrink-0 rounded-full ${roleDotColorClass(step.role)}`}
                                />
                                <span className="text-xs font-semibold text-[var(--muted-foreground)]">
                                  참가자 A
                                </span>
                                <span className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                                  {step.modelDisplayName}
                                </span>
                                <SeatEffectEmblem effect={step.effect} />
                                <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
                                  {formatNativeEffectTitle(step.effect)}
                                </span>
                              </div>
                              <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                                {trace.latestActionLabel ?? '독립 작성 중'} · {activeStepElapsedLabel}
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                                {trace.latestActionLabel ?? '독립 작성 중'} · {activeStepElapsedLabel}
                              </span>
                              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                                <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
                                  {formatNativeEffectTitle(step.effect)}
                                </span>
                                <SeatEffectEmblem effect={step.effect} />
                                <span className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                                  {step.modelDisplayName}
                                </span>
                                <span className="text-xs font-semibold text-[var(--muted-foreground)]">
                                  참가자 B
                                </span>
                                <span
                                  className={`debate-spark-dot size-2 shrink-0 rounded-full ${roleDotColorClass(step.role)}`}
                                />
                              </div>
                            </>
                          )}
                        </div>

                        <ScrollableReasoningTrace
                          reasoningText={trace.reasoningSummary}
                          activities={trace.activities}
                          autoFollow={true}
                          testId={`discussion-live-reasoning-scroll-${step.role}`}
                          activityFeedTestId={`discussion-live-activity-feed-${step.role}`}
                        />

                        {trace.reasoningSummary === null &&
                        trace.activities.length === 0 &&
                        trace.textPreview === null ? (
                          <p
                            className={`text-xs leading-relaxed text-[var(--muted-foreground)] ${
                              isLeftLane ? 'text-left' : 'text-right'
                            }`}
                          >
                            {step.title} — 상대방 발언을 보지 않고 독립적으로 초안을 작성하고 있습니다.
                          </p>
                        ) : null}

                        {trace.textPreview !== null ? (
                          <div
                            data-testid={`discussion-live-text-preview-${step.role}`}
                            className="pt-1 text-left"
                          >
                            <MarkdownContent text={trace.textPreview} showTailCaret={true} />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </motion.li>
            ) : running && primaryActiveStep !== null ? (
              (() => {
                const trace = resolveStepTrace(primaryActiveStep.stepIndex);
  return (
                  <motion.li
                    key={`active-step-${String(primaryActiveStep.round)}-${String(primaryActiveStep.stepIndex)}`}
                    data-testid="discussion-active-turn-card"
                    data-speaker={primaryActiveStep.role}
                    data-lane={
                      primaryActiveStep.role === 'moderator'
                        ? 'center'
                        : primaryActiveStep.role === 'a'
                          ? 'left'
                          : 'right'
                    }
                    aria-live="polite"
                    initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                    className={
                      primaryActiveStep.role === 'moderator'
                        ? 'w-full border-y border-[var(--border)] py-4'
                        : `flex w-full ${primaryActiveStep.role === 'a' ? 'justify-start' : 'justify-end'}`
                    }
                  >
                    {primaryActiveStep.role === 'moderator' ? (
                      <div className="mx-auto w-full space-y-2.5 px-1 @xl:w-[92%]">
                        <div className="flex flex-wrap items-center justify-center gap-2.5">
                          <span
                            className={`debate-spark-dot size-2 shrink-0 rounded-full ${roleDotColorClass(primaryActiveStep.role)}`}
                          />
                          <span className="text-xs font-semibold text-[var(--link)]">중재자</span>
                          <span className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                            {primaryActiveStep.modelDisplayName}
                          </span>
                          <SeatEffectEmblem effect={primaryActiveStep.effect} />
                          <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
                            {formatNativeEffectTitle(primaryActiveStep.effect)}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                            {trace.latestActionLabel ?? '추론 준비 중'} ·{' '}
                            {activeStepElapsedLabel}
                          </span>
                        </div>

                        <div className="text-left">
                          <ScrollableReasoningTrace
                            reasoningText={trace.reasoningSummary}
                            activities={trace.activities}
                            autoFollow={true}
                            testId="discussion-live-reasoning-scroll"
                            activityFeedTestId="discussion-live-activity-feed"
                          />
                        </div>

                        {trace.reasoningSummary === null &&
                        trace.activities.length === 0 &&
                        trace.textPreview === null ? (
                          <p className="text-center text-xs leading-relaxed text-[var(--muted-foreground)]">
                            {primaryActiveStep.title} — 제시된 주제와 앞선 의견을 바탕으로 추론을 시작하고 있습니다.
                          </p>
                        ) : null}

                        {trace.textPreview !== null ? (
                          <div data-testid="discussion-live-text-preview" className="pt-1 text-left">
                            <MarkdownContent text={trace.textPreview} showTailCaret={true} />
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <div
                        className={`w-full space-y-2 px-1 py-1 @lg:w-[92%] @3xl:w-[88%] ${
                          primaryActiveStep.role === 'a' ? 'mr-auto' : 'ml-auto'
                        }`}
                      >
                        {primaryActiveStep.role === 'a' ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`debate-spark-dot size-2 shrink-0 rounded-full ${roleDotColorClass(primaryActiveStep.role)}`}
                              />
                              <span className="text-xs font-semibold text-[var(--muted-foreground)]">
                                참가자 A
                              </span>
                              <span className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                                {primaryActiveStep.modelDisplayName}
                              </span>
                              <SeatEffectEmblem effect={primaryActiveStep.effect} />
                              <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
                                {formatNativeEffectTitle(primaryActiveStep.effect)}
                              </span>
                            </div>

                            <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                              {trace.latestActionLabel ?? '추론 준비 중'} ·{' '}
                              {activeStepElapsedLabel}
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                              {trace.latestActionLabel ?? '추론 준비 중'} ·{' '}
                              {activeStepElapsedLabel}
                            </span>

                            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                              <span className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
                                {formatNativeEffectTitle(primaryActiveStep.effect)}
                              </span>
                              <SeatEffectEmblem effect={primaryActiveStep.effect} />
                              <span className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
                                {primaryActiveStep.modelDisplayName}
                              </span>
                              <span className="text-xs font-semibold text-[var(--muted-foreground)]">
                                참가자 B
                              </span>
                              <span
                                className={`debate-spark-dot size-2 shrink-0 rounded-full ${roleDotColorClass(primaryActiveStep.role)}`}
                              />
                            </div>
                          </div>
                        )}

                        <ScrollableReasoningTrace
                          reasoningText={trace.reasoningSummary}
                          activities={trace.activities}
                          autoFollow={true}
                          testId="discussion-live-reasoning-scroll"
                          activityFeedTestId="discussion-live-activity-feed"
                        />

                        {trace.reasoningSummary === null &&
                        trace.activities.length === 0 &&
                        trace.textPreview === null ? (
                          <p
                            className={`text-xs leading-relaxed text-[var(--muted-foreground)] ${
                              primaryActiveStep.role === 'a' ? 'text-left' : 'text-right'
                            }`}
                          >
                            {primaryActiveStep.title} — 제시된 주제와 앞선 의견을 바탕으로 추론을 시작하고 있습니다.
                          </p>
                        ) : null}

                        {trace.textPreview !== null ? (
                          <div data-testid="discussion-live-text-preview" className="pt-1 text-left">
                            <MarkdownContent text={trace.textPreview} showTailCaret={true} />
                          </div>
                        ) : null}
                      </div>
                    )}
                  </motion.li>
                );
              })()
            ) : null}
          </ol>

          {lastInterventionReceipt !== null ? (
            <div
              role="status"
              aria-live="polite"
              data-testid="discussion-intervention-receipt-banner"
              className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-[var(--link)] bg-[var(--sidebar)]/50 px-3.5 py-2 text-xs text-[var(--foreground)]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <CheckIcon className="size-3.5 shrink-0 text-[var(--link)]" />
                <span className="font-medium">{lastInterventionReceipt.summaryHeadline}</span>
              </div>
              <span
                data-testid="discussion-intervention-receipt-meta"
                className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)]"
              >
                {formatInterventionReceiptStatusLine(lastInterventionReceipt)}
              </span>
            </div>
          ) : null}

          {pendingExtension !== null ? (
            <div
              role="region"
              aria-label="추가 토론 진행 여부 확인"
              data-testid="discussion-extension-decision-banner"
              className="w-full space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--sidebar)]/65 px-5 py-4 text-xs text-[var(--foreground)]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                    <DiscussionIcon className="size-4 shrink-0 text-[var(--link)]" />
                    <span>추가 토론 진행 여부를 선택해 주세요</span>
                    <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
                      Epoch #{String(pendingExtension.epochNumber)}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                    {pendingExtension.reason}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="discussion-extension-approve-btn"
                  disabled={extensionDecisionBusy || onSubmitExtensionDecision === undefined}
                  onClick={() => {
                    void onSubmitExtensionDecision?.(true, pendingExtension.suggestedExtraRounds);
                  }}
                  className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-1.5`}
                >
                  <PlayIcon className="size-3.5" />
                  <span>
                    {extensionDecisionBusy
                      ? '반영 중...'
                      : `+${String(pendingExtension.suggestedExtraRounds)} 라운드 더 진행하기`}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="discussion-extension-decline-btn"
                  disabled={extensionDecisionBusy || onSubmitExtensionDecision === undefined}
                  onClick={() => {
                    void onSubmitExtensionDecision?.(false);
                  }}
                  className={`${TW_BTN_SECONDARY} cursor-pointer px-3.5 py-1.5`}
                >
                  <CheckIcon className="size-3.5" />
                  <span>여기서 종료하고 최종 정리 확정</span>
                </button>
              </div>
            </div>
          ) : null}

          {showErrorAlert ? (
            <div
              role="alert"
              className="w-full space-y-1 rounded-2xl border border-[var(--error)]/35 bg-[var(--error-soft)] p-4 text-sm text-[var(--foreground)]"
            >
              <div className="flex items-center gap-2 font-semibold text-[var(--error)]">
                <AlertIcon className="size-4 shrink-0" />
                <span>
                  {unavailableMessage !== null
                    ? '토론 결과를 확인할 수 없어요.'
                    : '토론이 중간에 멈췄어요.'}
                </span>
              </div>
              {unavailableMessage !== null || result?.error !== undefined ? (
                <p className="text-xs text-[var(--muted-foreground)]">
                  {unavailableMessage ?? result?.error}
                </p>
              ) : null}
              <code className="block break-all font-mono text-[11px] text-[var(--muted-foreground)]">
                {requestId}
              </code>
            </div>
          ) : null}

          {showStoppedBanner ? (
            <div
              role="status"
              data-testid="discussion-stopped-banner"
              className="w-full space-y-3 rounded-2xl border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] px-4 py-3.5 text-xs text-[var(--debate-butter-ink)]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    <StopSquareIcon className="size-4 shrink-0 text-[var(--debate-butter-accent)]" />
                    <span>
                      토론이 중지되었습니다 · 완료된 발언 {String(turns.length)}개가 보존되었습니다.
                    </span>
                  </div>
                  <p className="text-xs text-[var(--debate-butter-muted)]">
                    {needsModelSwap
                      ? '현재 좌석 모델 교체가 필요합니다. 아래에서 모델을 변경한 뒤 이어가 주세요.'
                      : '중단된 지점부터 바로 이어가거나, 좌석 모델·방향을 조정해 이어갈 수 있습니다.'}
                  </p>
                </div>
                <code className="shrink-0 font-mono text-[11px] text-[var(--debate-butter-muted)]">
                  {requestId}
                </code>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isResumable && onResumeDiscussion !== undefined ? (
                  <>
                    <button
                      type="button"
                      data-testid="discussion-quick-resume-button"
                      disabled={resumeBusy || needsModelSwap || !canRun}
                      onClick={() => {
                        void onResumeDiscussion(models, effects);
                      }}
                      className={`${TW_BTN_PRIMARY} cursor-pointer px-3.5 py-1.5`}
                    >
                      <PlayIcon className="size-3.5" />
                      <span>
                        {resumeBusy ? '이어가는 중...' : '중단 지점부터 다시 이어가기'}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="discussion-toggle-model-swap-button"
                      aria-expanded={isRecoveryBarExpanded}
                      disabled={resumeBusy}
                      onClick={() => {
                        if (needsModelSwap) {
                          handleOpenModelSwapRecovery();
                          return;
                        }
                        setManualRecoverySessionId((prev) =>
                          prev === sessionId ? null : sessionId,
                        );
                      }}
                      className={`${TW_BTN_SECONDARY} cursor-pointer px-3 py-1.5`}
                    >
                      <RefreshIcon className="size-3.5" />
                      <span>모델 변경 후 이어가기</span>
                    </button>
                  </>
                ) : null}

                <button
                  type="button"
                  data-testid="discussion-stopped-steer-button"
                  disabled={resumeBusy}
                  onClick={() => {
                    setInterventionOpen(true);
                  }}
                  className={`${TW_BTN_SECONDARY} cursor-pointer px-3 py-1.5`}
                >
                  <DiscussionIcon className="size-3.5" />
                  <span>방향 지시 후 이어가기</span>
                </button>
              </div>
            </div>
          ) : null}

          {(onResumeMultiparty !== undefined || incompatibleResumeError !== null) && !running ? (
            <DiscussionMultipartyPauseBanner
              pauseReason={multiparty?.pauseReason}
              participantFailures={multiparty?.participantFailures ?? []}
              budget={multiparty?.budget}
              spec={multiparty?.spec}
              busy={resumeBusy}
              onResumeMultiparty={onResumeMultiparty}
              incompatibleResumeError={incompatibleResumeError}
              forkBusy={forkBusy}
              onForkWithCurrentPromptBundle={onForkWithCurrentPromptBundle}
            />
          ) : null}

          {recoveryResumeHandler !== null ? (
            <DiscussionResumeRecoveryBar
              key={`${String(sessionId)}:${models.a.id}:${models.moderator.id}:${models.b.id}:${String(quotaExhaustedRole)}`}
              sectionRef={recoverySectionRef}
              initialModels={models}
              initialEffects={effects}
              quotaExhaustedRole={quotaExhaustedRole}
              availabilityMap={availabilityMap}
              busy={resumeBusy}
              onResume={recoveryResumeHandler}
            />
          ) : null}

          <DiscussionOutcomePanel
            outcomeAxes={multiparty?.outcomeAxes}
            spec={multiparty?.spec}
            hasWorkspace={activeWorkspaceName !== null && activeWorkspaceName.trim().length > 0}
            onExportMarkdown={handleExportMarkdown}
            onOpenLongTermMemory={canShowMemorySegment ? handleSelectMemorySegment : undefined}
          />

          {/* Frameless Centered Final Moderator Synthesis Conclusion Section */}
          {conclusion !== undefined ? (
            <motion.section
              aria-label="토론 결론"
              data-turn-seq={String(conclusion.turnSeq ?? turns.length)}
              data-focused={
                focusedTurnSeq !== null &&
                focusedTurnSeq === (conclusion.turnSeq ?? turns.length)
                  ? 'true'
                  : 'false'
              }
              initial={reduceMotion ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className={`w-full border-t border-[var(--border)] pt-5 pb-2 transition-colors duration-150 ${
                focusedTurnSeq !== null &&
                focusedTurnSeq === (conclusion.turnSeq ?? turns.length)
                  ? 'rounded-2xl bg-[var(--link-soft)]/25 px-3 ring-1 ring-[var(--link)]/45'
                  : ''
              }`}
            >
              <div className="mx-auto w-full space-y-3 px-1 @xl:w-[92%]">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-[var(--foreground)]">
                    <DiscussionIcon className="size-4 text-[var(--foreground)]" />
                    <span>토론 결론</span>
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--foreground)]">
                    <AutoSparkIcon className="size-3 text-[var(--link)]" />
                    <span>
                      {latestCompletion !== null
                        ? `Epoch #${String(latestCompletion.epochNumber)} 중재 종합 결론`
                        : '중재 종합 결론'}
                    </span>
                  </span>
                  {appliedPersonas?.moderator !== null &&
                  appliedPersonas?.moderator !== undefined ? (
                    <span className="rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
                      {appliedPersonas.moderator.displayName}
                    </span>
                  ) : null}
                  <TurnContentToggleButton
                    collapsed={collapsedTurnIds.has(conclusion.jobId)}
                    onToggle={() => {
                      toggleTurnCollapsed(conclusion.jobId);
                    }}
                  />
                  <TurnCopyButton
                    text={conclusion.text}
                    idleLabel="결론 복사"
                    testId="discussion-conclusion-copy-button"
                  />
                  <button
                    type="button"
                    data-testid="discussion-export-md-button"
                    onClick={handleExportMarkdown}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                  >
                    <DownloadFileIcon className="size-3 shrink-0" />
                    <span>.md 내보내기</span>
                  </button>
                  {!running && onOpenForkModal !== undefined ? (
                    <TurnForkButton
                      upToTurnSeq={conclusion.turnSeq ?? turns.length}
                      onFork={onOpenForkModal}
                    />
                  ) : null}
                </div>

                <TurnReasoningDisclosure turn={conclusion} align="center" />

                {collapsedTurnIds.has(conclusion.jobId) ? (
                  <button
                    type="button"
                    data-testid="discussion-turn-collapsed-preview"
                    onClick={() => {
                      toggleTurnCollapsed(conclusion.jobId);
                    }}
                    className="mx-auto block w-full cursor-pointer truncate text-center text-xs text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)]"
                  >
                    {summarizeMarkdownPreview(conclusion.text)}
                  </button>
                ) : (
                  <div className="text-left">
                    <MarkdownContent text={conclusion.text} />
                  </div>
                )}

                <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 break-all pt-1 text-[11px] text-[var(--muted-foreground)]">
                  <span className="font-medium text-[var(--foreground)]">
                    {modelDisplayLabel(conclusion.model)}
                  </span>
                  {conclusion.effect !== undefined ? (
                    <span className="font-mono">
                      · {formatNativeEffectTitle(conclusion.effect)}
                    </span>
                  ) : null}
                  {formatLatencyLabel(conclusion.latencyMs) !== null ? (
                    <span className="font-mono tabular-nums">
                      · {formatLatencyLabel(conclusion.latencyMs)}
                    </span>
                  ) : null}
                  <span>·</span>
                  <code className="font-mono">{conclusion.jobId}</code>
                </p>

                {canShowPlanningSegment || canShowMemorySegment ? (
                  <div
                    data-testid="discussion-conclusion-actions"
                    className="flex flex-col items-center gap-2 pt-3"
                  >
                    <div
                      role="group"
                      aria-label="결론 후속 작업 전환"
                      data-testid="discussion-post-conclusion-toggle"
                      className="inline-flex flex-wrap items-center justify-center gap-1 rounded-full border border-[var(--border)]/70 bg-[var(--sidebar)]/70 p-1"
                    >
                      {canShowPlanningSegment ? (
                        <button
                          type="button"
                          data-testid="discussion-start-planning-button"
                          aria-pressed={effectivePostMode === 'planning'}
                          disabled={running || (!canRun && !hasPlanContent)}
                          onClick={handleSelectPlanningSegment}
                          className={`relative isolate inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
                            effectivePostMode === 'planning'
                              ? 'text-[var(--primary-foreground)]'
                              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          {effectivePostMode === 'planning' ? (
                            <motion.span
                              {...(reduceMotion
                                ? {}
                                : { layoutId: 'discussion-conclusion-mode-pill' })}
                              initial={false}
                              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                              aria-hidden="true"
                              className="absolute inset-0 rounded-full bg-[var(--foreground)]"
                            />
                          ) : null}
                          <PlanCheckIcon className="relative z-10 size-3.5 shrink-0" />
                          <span className="relative z-10">구현 계획 · 개발 전환 (Planning)</span>
                        </button>
                      ) : null}

                      {canShowMemorySegment ? (
                        <button
                          type="button"
                          data-testid="discussion-adr-draft-button"
                          aria-pressed={effectivePostMode === 'memory'}
                          disabled={running || (!canRun && !hasMemoryContent)}
                          onClick={handleSelectMemorySegment}
                          className={`relative isolate inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
                            effectivePostMode === 'memory'
                              ? 'text-[var(--primary-foreground)]'
                              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          {effectivePostMode === 'memory' ? (
                            <motion.span
                              {...(reduceMotion
                                ? {}
                                : { layoutId: 'discussion-conclusion-mode-pill' })}
                              initial={false}
                              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                              aria-hidden="true"
                              className="absolute inset-0 rounded-full bg-[var(--foreground)]"
                            />
                          ) : null}
                          <ArchiveBookIcon className="relative z-10 size-3.5 shrink-0" />
                          <span className="relative z-10">Alexandria 장기기억 박제</span>
                          {adrReceipt !== null ? (
                            <span
                              data-testid="discussion-adr-saved-badge"
                              title={adrReceipt.wikilink}
                              className={`relative z-10 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                effectivePostMode === 'memory'
                                  ? 'bg-[var(--background)]/15 text-[var(--primary-foreground)]'
                                  : 'bg-[var(--success-soft)] text-[var(--success)]'
                              }`}
                            >
                              <CheckIcon className="size-3 shrink-0" />
                              <span>
                                <span className="sr-only">Alexandria </span>보관됨
                              </span>
                            </span>
                          ) : null}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            </motion.section>
          ) : null}

          <AnimatePresence mode="wait" initial={false}>
            {effectivePostMode === 'planning' &&
            (planningPanelContent !== null || handoffError !== null) ? (
              <motion.div
                key="post-conclusion-planning-pane"
                data-testid="discussion-post-conclusion-planning-pane"
                initial={reduceMotion ? false : { opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -16 }}
                transition={{ duration: reduceMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                {planningPanelContent ?? (
                  <div className="w-full border-t border-[var(--border)]/60 pt-4">
                    <div
                      role="alert"
                      className="mx-auto flex w-full flex-wrap items-center justify-between gap-2 border-l border-[var(--error)] pl-3 text-xs text-[var(--error)] @xl:w-[92%]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <AlertIcon className="size-4 shrink-0" />
                        <span>{handoffError}</span>
                      </span>
                      {onRequestPlanHandoff !== undefined ? (
                        <button
                          type="button"
                          onClick={onRequestPlanHandoff}
                          className={TW_BTN_SECONDARY}
                        >
                          <RefreshIcon className="size-3.5" />
                          <span>다시 시도</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}
              </motion.div>
            ) : effectivePostMode === 'memory' && memorySection !== undefined ? (
              <motion.div
                key="post-conclusion-memory-pane"
                data-testid="discussion-post-conclusion-memory-pane"
                initial={reduceMotion ? false : { opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 16 }}
                transition={{ duration: reduceMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                {memorySection}
              </motion.div>
            ) : null}
          </AnimatePresence>

          {/* Compact Pointer Directing Cited Sources Inspection to Right Sidebar */}
          {!running && turns.length > 0 && citationSummary.totalSourceCount > 0 ? (
            <div
              data-testid="discussion-sources-sidebar-hint"
              className="mt-auto mr-auto flex w-full flex-wrap items-center justify-between gap-2 border-t border-[var(--card-border)] px-1 pt-3 pb-1 text-xs text-[var(--muted-foreground)]"
            >
              <div className="flex flex-wrap items-center gap-2">
                <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
                <span>
                  참가자별 인용 출처 총{' '}
                  <strong className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                    {String(citationSummary.totalSourceCount)}
                  </strong>
                  건은 우측 사이드바(산출물 · 출처)에서 열람할 수 있어요.
                </span>
              </div>
              {onOpenSourcesSidebar !== undefined ? (
                <button
                  type="button"
                  data-testid="discussion-open-sources-sidebar-button"
                  onClick={onOpenSourcesSidebar}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-1 text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
                >
                  <WorkspaceToggleIcon className="size-3 shrink-0 text-[var(--muted-foreground)]" />
                  <span>사이드바에서 출처 보기</span>
                </button>
              ) : null}
            </div>
          ) : null}

          <div aria-hidden="true" className="h-16 shrink-0" />
          <div ref={endOfFeedRef} />
        </div>
      </div>
        </div>
      </div>

      <DiscussionInterventionFloatingComposer
        open={interventionOpen}
        onChangeOpen={setInterventionOpen}
        running={running}
        canRun={canRun}
        reduceMotion={reduceMotion}
        moderatorDisplayName={models.moderator.displayName}
        queuedInterventionCount={queuedInterventionCount}
        onUploadMedia={onUploadMedia}
        onSubmitIntervention={onSubmitIntervention}
      />
    </div>
  );
}
