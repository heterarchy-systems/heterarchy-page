import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionCompactionItem,
  DiscussionContextPreset,
  DiscussionHarnessContextBudgets,
  DiscussionMultipartySessionFields,
  ResumeDiscussionSessionRequest,
  SubmitDiscussionInterventionOptions,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
} from '../../api/types';
import type { ModelAvailability } from '../../config/modelAvailability';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import type { ConsoleMediaUploader } from '../common/imageAttachments';
import {
  AlertIcon,
  CheckIcon,
  ChevronRightIcon,
  DiscussionIcon,
  FolderClosedIcon,
  PlayIcon,
  RefreshIcon,
  ShieldIcon,
  StopSquareIcon,
  WorkspaceToggleIcon,
} from '../icons/MonolineIcons';
import type { DiscussionRightTabId } from '../workspace/discussionPaneHelpers';
import type { DiscussionCitationPreviewParams } from '../workspace/DiscussionSourcesAndRecordsTabContent';
import { resolveDiscussionCompactionState } from '../workspace/discussionPaneHelpers';
import { DiscussionArenaFullTurnReader } from './DiscussionArenaFullTurnReader';
import { DiscussionArenaHeader } from './DiscussionArenaHeader';
import { DiscussionArenaInterventionBox } from './DiscussionArenaInterventionBox';
import {
  DiscussionArenaLiveSidebar,
  type DiscussionLiveSidebarTab,
} from './DiscussionArenaLiveSidebar';
import {
  DiscussionConclusionSection,
  DiscussionLiveSpeakerCard,
  type DiscussionPostConclusionMode,
  type DiscussionStepLiveTrace,
} from './DiscussionArenaLiveTraceCard';
import { DiscussionArenaTurnCard } from './DiscussionArenaTurnCard';
import { DiscussionMockupCompareModal } from './DiscussionMockupCompareModal';
import { collectDiscussionArenaMockups } from './discussionArenaMockups';
import {
  DiscussionLivePlanningInspector,
  type DiscussionPlanningProgress,
} from './DiscussionLivePlanningInspector';
import {
  DiscussionMultipartyPauseBanner,
  DiscussionResumeRecoveryBar,
} from './DiscussionMultipartyPauseBanner';
import { DiscussionOutcomePanel } from './DiscussionOutcomePanel';
import type { DiscussionSessionSnapshot } from './DiscussionRoom';
import {
  buildDiscussionParticipantCards,
  buildDiscussionPhaseStepper,
  buildTurnEditorialMeta,
  groupTurnsByRound,
  resolveFocusedIssueBanner,
} from './discussionArenaPresentation';
import { collectPendingQuestionCards } from './discussionPendingQuestions';
import {
  isBackstageAssistantEventLabel,
  type DiscussionAssistantsMap,
} from './discussionAssistantConfig';
import {
  filterArenaTurnsBySelection,
  formatInterventionReceiptStatusLine,
  resolveLegacyRecoveryResumeHandler,
} from './discussionMultipartyConfig';
import type { IncompatibleResumeErrorInfo } from './discussionRoomMultipartyHelpers';
import {
  buildDiscussionMarkdownExport,
  extractDiscussionSourcesByParticipant,
  sanitizeDiscussionExportFilename,
} from './discussionSources';
import {
  formatActiveModelsKey,
  getActiveParticipantRoles,
  resolveSeatModelFromMap,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
} from './discussionRoundtableSeats';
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

export type { DiscussionPostConclusionMode, DiscussionStepLiveTrace };

export interface DiscussionArenaViewProps {
  readonly sessionId?: string | null | undefined;
  readonly sessionTitle?: string | undefined;
  readonly sessionStatus?: 'running' | 'completed' | 'partial' | 'unavailable' | undefined;
  readonly goal: string;
  readonly maxRounds?: number | undefined;
  readonly activeWorkspaceName: string | null;
  readonly activeWorkspacePath?: string | null | undefined;
  readonly attachedSkillIds: readonly string[];
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly parentSessionId?: string | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly quotaExhaustedRole?: DiscussionParticipantRole | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly compactions?: readonly DiscussionCompactionItem[] | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly contextBudgets?: DiscussionHarnessContextBudgets | null | undefined;
  readonly allSessions?: readonly DiscussionSessionSnapshot[] | undefined;
  readonly compactionBusy?: boolean | undefined;
  readonly externalRightTabRequest?:
    | { readonly tab: DiscussionRightTabId; readonly nonce: number }
    | null
    | undefined;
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
  readonly hasScheduleContent?: boolean | undefined;
  readonly scheduleSaved?: boolean | undefined;
  readonly handoffError?: string | null | undefined;
  readonly postConclusionMode?: DiscussionPostConclusionMode | null | undefined;
  readonly onSelectPostConclusionMode?: ((mode: DiscussionPostConclusionMode) => void) | undefined;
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
  readonly scheduleSection?: ReactNode;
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
        models: DiscussionModelsMap,
        effects: DiscussionEffectsMap,
      ) => Promise<void>)
    | undefined;
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly onResumeMultiparty?: ((request: ResumeDiscussionSessionRequest) => Promise<void>) | undefined;
  readonly incompatibleResumeError?: IncompatibleResumeErrorInfo | null | undefined;
  readonly forkBusy?: boolean | undefined;
  readonly onForkWithCurrentPromptBundle?: (() => Promise<void>) | undefined;
  readonly onOpenForkModal?: ((upToTurnSeq: number) => void) | undefined;
  readonly onRequestPlanHandoff?: (() => void) | undefined;
  readonly onCancelPlanHandoff?: (() => void) | undefined;
  readonly onRequestAdrDraft?: (() => void) | undefined;
  readonly onRequestScheduleHandoff?: (() => void) | undefined;
  readonly onOpenSourcesSidebar?: (() => void) | undefined;
  readonly onSelectSession?: ((sessionId: string) => void) | undefined;
  readonly onCreateCompaction?:
    | ((sessionId: string, focusNote?: string | null) => Promise<void>)
    | undefined;
  readonly onVerifyCitations?:
    | ((
        request: VerifyDiscussionCitationsRequest,
        signal?: AbortSignal,
      ) => Promise<VerifyDiscussionCitationsResponse>)
    | undefined;
  readonly onOpenCitationPreview?: ((params: DiscussionCitationPreviewParams) => void) | undefined;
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
      collected.push({ actionKind: event.actionKind, label: event.actionLabel, detail });
    }
  }
  return collected;
}

function downloadDiscussionMarkdown(filename: string, markdown: string): void {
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

function mapExternalRightTab(tab: DiscussionRightTabId): DiscussionLiveSidebarTab {
  if (tab === 'compaction') {
    return 'compaction';
  }
  if (tab === 'artifacts') {
    return 'sources';
  }
  return 'summary';
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function resolveArenaPostConclusionMode(params: {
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

function ArenaErrorAlertCard(props: {
  readonly unavailableMessage: string | null;
  readonly resultError: string | undefined;
  readonly requestId: string;
  readonly running: boolean;
  readonly canRun: boolean;
  readonly resumeBusy: boolean;
  readonly onRestartDiscussion: () => void;
  readonly onBackToSetup: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const diagnosticText = props.unavailableMessage ?? props.resultError ?? null;
  const heading = t(
    props.unavailableMessage !== null ? 'discussionArena.view.errorUnavailable' : 'discussionArena.view.errorStopped',
  );

  return (
    <div
      role="alert"
      data-testid="discussion-unavailable-error-card"
      className="w-full max-w-2xl space-y-3 rounded-2xl border border-[var(--error)]/35 bg-[var(--error-soft)] px-5 py-4 text-sm text-[var(--foreground)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-[var(--error)]">
          <AlertIcon className="size-4 shrink-0" />
          <span>{heading}</span>
        </div>
        <code className="shrink-0 rounded-md border border-[var(--error)]/25 bg-[var(--background)]/75 px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
          {props.requestId}
        </code>
      </div>

      {diagnosticText !== null && diagnosticText.trim().length > 0 ? (
        <p className="rounded-xl border border-[var(--error)]/20 bg-[var(--background)]/80 px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words text-[var(--foreground)]">
          {diagnosticText}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          data-testid="discussion-error-restart-button"
          disabled={props.running || !props.canRun || props.resumeBusy}
          onClick={props.onRestartDiscussion}
          className={`${TW_BTN_PRIMARY} cursor-pointer px-3.5 py-1.5`}
        >
          <RefreshIcon className="size-3.5" />
          <span>{t('discussionArena.view.restartDiscussion')}</span>
        </button>
        <button
          type="button"
          data-testid="discussion-error-back-to-setup-button"
          disabled={props.running}
          onClick={props.onBackToSetup}
          className={`${TW_BTN_SECONDARY} cursor-pointer px-3.5 py-1.5`}
        >
          <span>{t('discussionArena.view.backToSetup')}</span>
        </button>
      </div>
    </div>
  );
}

function ArenaLifecycleBanners(props: {
  readonly lastInterventionReceipt: DiscussionInterventionReceipt | null;
  readonly pendingExtension: DiscussionPendingExtension | null;
  readonly extensionDecisionBusy: boolean;
  readonly onSubmitExtensionDecision?:
    | ((approve: boolean, extraRounds?: number) => Promise<void> | void)
    | undefined;
  readonly showErrorAlert: boolean;
  readonly unavailableMessage: string | null;
  readonly resultError: string | undefined;
  readonly requestId: string;
  readonly showStoppedBanner: boolean;
  readonly turnCount: number;
  readonly needsModelSwap: boolean;
  readonly isResumable: boolean;
  readonly running: boolean;
  readonly resumeBusy: boolean;
  readonly canRun: boolean;
  readonly isRecoveryBarExpanded: boolean;
  readonly hasResumeHandler: boolean;
  readonly onQuickResume: () => void;
  readonly onToggleModelSwap: () => void;
  readonly onSteerStopped: () => void;
  readonly onRestartDiscussion: () => void;
  readonly onBackToSetup: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      {props.lastInterventionReceipt !== null ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="discussion-intervention-receipt-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] border-l-2 border-l-[var(--link)] bg-[var(--sidebar)]/60 px-3.5 py-2 text-xs text-[var(--foreground)]"
        >
          <div className="flex min-w-0 items-center gap-2">
            <CheckIcon className="size-3.5 shrink-0 text-[var(--link)]" />
            <span className="font-medium">{props.lastInterventionReceipt.summaryHeadline}</span>
          </div>
          <span
            data-testid="discussion-intervention-receipt-meta"
            className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)]"
          >
            {formatInterventionReceiptStatusLine(props.lastInterventionReceipt)}
          </span>
        </div>
      ) : null}

      {props.pendingExtension !== null ? (
        <div
          role="region"
          aria-label={t('discussionArena.view.extensionAria')}
          data-testid="discussion-extension-decision-banner"
          className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--sidebar)]/65 px-5 py-4 text-xs text-[var(--foreground)]"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
              <DiscussionIcon className="size-4 shrink-0 text-[var(--link)]" />
              <span>{t('discussionArena.view.extensionHeading')}</span>
              <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
                {t('discussionArena.view.epochBadge', { epoch: props.pendingExtension.epochNumber })}
              </span>
            </div>
            <p className="leading-relaxed text-[var(--muted-foreground)]">
              {props.pendingExtension.reason}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="discussion-extension-approve-btn"
              disabled={props.extensionDecisionBusy || props.onSubmitExtensionDecision === undefined}
              onClick={() => {
                void props.onSubmitExtensionDecision?.(
                  true,
                  props.pendingExtension?.suggestedExtraRounds,
                );
              }}
              className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-1.5`}
            >
              <PlayIcon className="size-3.5" />
              <span>
                {props.extensionDecisionBusy
                  ? t('discussionArena.view.applying')
                  : t('discussionArena.view.extendRounds', { rounds: props.pendingExtension.suggestedExtraRounds })}
              </span>
            </button>
            <button
              type="button"
              data-testid="discussion-extension-decline-btn"
              disabled={props.extensionDecisionBusy || props.onSubmitExtensionDecision === undefined}
              onClick={() => {
                void props.onSubmitExtensionDecision?.(false);
              }}
              className={`${TW_BTN_SECONDARY} cursor-pointer px-3.5 py-1.5`}
            >
              <CheckIcon className="size-3.5" />
              <span>{t('discussionArena.view.endAndFinalize')}</span>
            </button>
          </div>
        </div>
      ) : null}

      {props.showErrorAlert ? (
        <ArenaErrorAlertCard
          unavailableMessage={props.unavailableMessage}
          resultError={props.resultError}
          requestId={props.requestId}
          running={props.running}
          canRun={props.canRun}
          resumeBusy={props.resumeBusy}
          onRestartDiscussion={props.onRestartDiscussion}
          onBackToSetup={props.onBackToSetup}
        />
      ) : null}

      {props.showStoppedBanner ? (
        <div
          role="status"
          data-testid="discussion-stopped-banner"
          className="space-y-3 rounded-2xl border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] px-4 py-3.5 text-xs text-[var(--debate-butter-ink)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <StopSquareIcon className="size-4 shrink-0 text-[var(--debate-butter-accent)]" />
                <span>{t('discussionArena.view.stoppedHeading', { count: props.turnCount })}</span>
              </div>
              <p className="text-xs text-[var(--debate-butter-muted)]">
                {t(
                  props.needsModelSwap
                    ? 'discussionArena.view.stoppedNeedsModelSwap'
                    : 'discussionArena.view.stoppedResumeHint',
                )}
              </p>
            </div>
            <code className="shrink-0 font-mono text-[11px] text-[var(--debate-butter-muted)]">
              {props.requestId}
            </code>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {props.isResumable && props.hasResumeHandler ? (
              <>
                <button
                  type="button"
                  data-testid="discussion-quick-resume-button"
                  disabled={props.resumeBusy || props.needsModelSwap || !props.canRun}
                  onClick={props.onQuickResume}
                  className={`${TW_BTN_PRIMARY} cursor-pointer px-3.5 py-1.5`}
                >
                  <PlayIcon className="size-3.5" />
                  <span>
                    {t(props.resumeBusy ? 'discussionArena.view.resuming' : 'discussionArena.view.resumeFromStop')}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="discussion-toggle-model-swap-button"
                  aria-expanded={props.isRecoveryBarExpanded}
                  disabled={props.resumeBusy}
                  onClick={props.onToggleModelSwap}
                  className={`${TW_BTN_SECONDARY} cursor-pointer px-3 py-1.5`}
                >
                  <RefreshIcon className="size-3.5" />
                  <span>{t('discussionArena.view.resumeWithModelSwap')}</span>
                </button>
              </>
            ) : null}
            <button
              type="button"
              data-testid="discussion-stopped-steer-button"
              disabled={props.resumeBusy}
              onClick={props.onSteerStopped}
              className={`${TW_BTN_SECONDARY} cursor-pointer px-3 py-1.5`}
            >
              <DiscussionIcon className="size-3.5" />
              <span>{t('discussionArena.view.resumeWithSteer')}</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Neutral editorial 2-column live deliberation workbench with inline Full-Turn Reader and integrated right panel. */
export function DiscussionArenaView({
  sessionId = null,
  sessionTitle,
  sessionStatus,
  goal,
  maxRounds,
  activeWorkspaceName,
  activeWorkspacePath = null,
  attachedSkillIds,
  models,
  effects,
  assistants,
  appliedPersonas,
  parentSessionId = null,
  branchLabel = null,
  forkedFromTurnSeq = null,
  quotaExhaustedRole = null,
  adrReceipt = null,
  compactions,
  contextPreset,
  contextBudgets,
  allSessions = [],
  compactionBusy = false,
  externalRightTabRequest = null,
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
  scheduleSection,
  hasScheduleContent = false,
  scheduleSaved = false,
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
  onRequestScheduleHandoff,
  onOpenSourcesSidebar,
  onSelectSession,
  onCreateCompaction,
  onVerifyCitations,
  onOpenCitationPreview,
}: DiscussionArenaViewProps): ReactElement {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() === true;
  const [participantFilter, setParticipantFilter] = useState<string>('all');
  const [readingTurnSeq, setReadingTurnSeq] = useState<number | null>(null);
  const [expandedPriorRounds, setExpandedPriorRounds] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [rightTab, setRightTab] = useState<DiscussionLiveSidebarTab>('summary');
  const [handledRightTabNonce, setHandledRightTabNonce] = useState<number | null>(null);
  const [sidebarOpenOnNarrow, setSidebarOpenOnNarrow] = useState(false);
  const [manualRecoverySessionId, setManualRecoverySessionId] = useState<string | null>(null);
  const [mockupCompareOpen, setMockupCompareOpen] = useState(false);
  const [internalPostMode, setInternalPostMode] = useState<DiscussionPostConclusionMode | null>(
    null,
  );
  const [lastSessionId, setLastSessionId] = useState<string | null>(sessionId);

  const feedScrollRef = useRef<HTMLDivElement | null>(null);
  const endOfFeedRef = useRef<HTMLDivElement | null>(null);
  const recoverySectionRef = useRef<HTMLElement | null>(null);
  const interventionTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  if (sessionId !== lastSessionId) {
    setLastSessionId(sessionId);
    setReadingTurnSeq(null);
    setParticipantFilter('all');
    setExpandedPriorRounds(new Set());
    setMockupCompareOpen(false);
  }

  if (externalRightTabRequest !== null && externalRightTabRequest.nonce !== handledRightTabNonce) {
    setHandledRightTabNonce(externalRightTabRequest.nonce);
    const mapped = mapExternalRightTab(externalRightTabRequest.tab);
    if (rightTab !== mapped) {
      setRightTab(mapped);
    }
  }

  useEffect(() => {
    if (readingTurnSeq === null) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !isEditableEventTarget(event.target)) {
        event.preventDefault();
        setReadingTurnSeq(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [readingTurnSeq]);

  const effectiveActiveSteps: readonly DiscussionActiveStep[] = useMemo(() => {
    if (activeSteps !== undefined && activeSteps.length > 0) {
      return activeSteps;
    }
    return activeStep !== null ? [activeStep] : [];
  }, [activeSteps, activeStep]);
  const primaryActiveStep = effectiveActiveSteps[0] ?? activeStep;

  const allTurnMetas = useMemo(
    () =>
      turns.map((turn, idx) => ({
        turn,
        meta: buildTurnEditorialMeta({
          turn,
          fallbackTurnSeq: idx + 1,
          steps,
          multiparty,
          appliedPersonas,
          t,
        }),
      })),
    [turns, steps, multiparty, appliedPersonas, t],
  );

  const arenaMockups = useMemo(
    () =>
      collectDiscussionArenaMockups({
        allTurnMetas,
        conclusion,
        steps,
        multiparty,
        appliedPersonas,
        t,
      }),
    [allTurnMetas, conclusion, steps, multiparty, appliedPersonas, t],
  );

  const rawVisibleTurns = useMemo(
    () =>
      conclusion !== undefined
        ? turns.filter((turn, idx) => {
            if (conclusion.turnSeq !== undefined && turn.turnSeq !== undefined) {
              return turn.turnSeq !== conclusion.turnSeq;
            }
            return turn.jobId !== conclusion.jobId || idx !== turns.lastIndexOf(conclusion);
          })
        : turns,
    [turns, conclusion],
  );

  const visibleTurns = useMemo(
    () => filterArenaTurnsBySelection(rawVisibleTurns, participantFilter, 'all'),
    [rawVisibleTurns, participantFilter],
  );

  const roundGroups = useMemo(
    () =>
      groupTurnsByRound({
        turns: visibleTurns,
        steps,
        activeStep: primaryActiveStep,
        running,
        multiparty,
        appliedPersonas,
        t,
      }),
    [visibleTurns, steps, primaryActiveStep, running, multiparty, appliedPersonas, t],
  );

  const currentRoundNumber = useMemo(() => {
    const highestTurnRound = allTurnMetas.reduce(
      (acc, entry) => Math.max(acc, entry.meta.roundIndex),
      1,
    );
    return running && primaryActiveStep !== null
      ? Math.max(highestTurnRound, primaryActiveStep.round)
      : highestTurnRound;
  }, [allTurnMetas, running, primaryActiveStep]);

  const effectiveMaxRounds = useMemo(() => {
    const stepMax = steps.reduce((acc, item) => Math.max(acc, item.round), 1);
    return Math.max(maxRounds ?? 0, stepMax, currentRoundNumber, 1);
  }, [maxRounds, steps, currentRoundNumber]);

  const currentRoundSidebarTurns = useMemo(() => {
    const matching = allTurnMetas
      .filter((entry) => entry.meta.roundIndex === currentRoundNumber)
      .map((entry) => entry.meta);
    return matching.length > 0 ? matching : allTurnMetas.map((entry) => entry.meta);
  }, [allTurnMetas, currentRoundNumber]);

  const phaseStepper = useMemo(
    () =>
      buildDiscussionPhaseStepper({
        currentPhase: multiparty?.currentPhase,
        running,
        hasConclusion: conclusion !== undefined,
        steps,
        activeStep: primaryActiveStep,
        turns,
        t,
      }),
    [multiparty?.currentPhase, running, conclusion, steps, primaryActiveStep, turns, t],
  );

  const participantCards = useMemo(
    () =>
      buildDiscussionParticipantCards({
        models,
        effects,
        appliedPersonas,
        assistants,
        multiparty,
        activeSteps: effectiveActiveSteps,
        turns,
        running,
        hasConclusion: conclusion !== undefined,
        t,
      }),
    [
      models,
      effects,
      appliedPersonas,
      assistants,
      multiparty,
      effectiveActiveSteps,
      turns,
      running,
      conclusion,
      t,
    ],
  );

  const focusedIssueBanner = useMemo(
    () => resolveFocusedIssueBanner({ multiparty, activeStep: primaryActiveStep }),
    [multiparty, primaryActiveStep],
  );

  const pendingQuestions = useMemo(
    () => collectPendingQuestionCards({ multiparty, turns, steps, running, appliedPersonas, t }),
    [multiparty, turns, steps, running, appliedPersonas, t],
  );

  const resolvedCompactions = useMemo(
    () => resolveDiscussionCompactionState(compactions),
    [compactions],
  );

  const citationSummary = useMemo(
    () => extractDiscussionSourcesByParticipant(turns, models),
    [turns, models],
  );

  const deduplicatedActivities = useMemo(
    () => deduplicateLiveActivities(liveEvents),
    [liveEvents],
  );
  const liveReasoningSummary = useMemo(
    () =>
      [...liveEvents]
        .reverse()
        .find((ev) => ev.reasoningSummary !== null && ev.reasoningSummary.trim().length > 0)
        ?.reasoningSummary ?? null,
    [liveEvents],
  );
  const liveTextPreview = useMemo(
    () =>
      [...liveEvents]
        .reverse()
        .find((ev) => ev.textPreview !== null && ev.textPreview.trim().length > 0)
        ?.textPreview ?? null,
    [liveEvents],
  );
  const latestLiveEvent = liveEvents.at(-1) ?? null;

  const resolveStepTrace = (stepIndex: number): DiscussionStepLiveTrace =>
    liveTracesByStep?.get(stepIndex) ?? {
      activities: deduplicatedActivities,
      reasoningSummary: liveReasoningSummary,
      textPreview: liveTextPreview,
      latestActionLabel: latestLiveEvent?.actionLabel ?? null,
    };

  const readingEntryIndex =
    readingTurnSeq !== null
      ? allTurnMetas.findIndex((entry) => entry.meta.turnSeq === readingTurnSeq)
      : -1;
  const readingEntry = readingEntryIndex >= 0 ? (allTurnMetas[readingEntryIndex] ?? null) : null;

  const focusedTurnSeq = scrollTargetRequest?.turnSeq ?? null;
  const isStoppedByUser = stoppedByUser || result?.stoppedByUser === true;
  const showStoppedBanner =
    !running &&
    pendingExtension === null &&
    (result?.status === 'partial' ||
      sessionStatus === 'partial' ||
      sessionStatus === 'unavailable') &&
    isStoppedByUser;
  // A budget-wait pause is a question for the user (shown by the pause banner), not a failure.
  const isAwaitingBudgetDecision =
    !running && onResumeMultiparty !== undefined && multiparty?.budget?.budgetExhaustedWaiting === true;
  const showErrorAlert =
    !isStoppedByUser &&
    !isAwaitingBudgetDecision &&
    pendingExtension === null &&
    (unavailableMessage !== null || result?.status === 'partial');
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
  const activeSeatRoles = getActiveParticipantRoles(models);
  const hasBlockedCurrentSeat = activeSeatRoles.some(
    (role) => availabilityMap?.get(resolveSeatModelFromMap(models, role).id)?.usable === false,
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

  useEffect(() => {
    if (scrollTargetRequest === null) {
      return;
    }
    const container = feedScrollRef.current;
    if (container === null) {
      return;
    }
    const target = container.querySelector(
      `[data-turn-seq="${String(scrollTargetRequest.turnSeq)}"]`,
    );
    if (target !== null && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    }
  }, [scrollTargetRequest, turns.length, reduceMotion]);

  const handleOpenFullTurn = (turnSeq: number): void => {
    setReadingTurnSeq(turnSeq);
    if (feedScrollRef.current !== null) {
      feedScrollRef.current.scrollTop = 0;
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

  const hasPlanContent = hasPlanDraft || handoffSection !== undefined || planningBusy;
  const hasMemoryContent =
    hasAdrDraft || adrDraftBusy || adrCommitBusy || adrReceipt !== null;
  const canShowPlanningSegment = onRequestPlanHandoff !== undefined || hasPlanContent;
  const canShowMemorySegment = onRequestAdrDraft !== undefined || hasMemoryContent;
  const canShowScheduleSegment = onRequestScheduleHandoff !== undefined || hasScheduleContent;
  const effectivePostMode = resolveArenaPostConclusionMode({
    controlledMode: postConclusionMode,
    internalMode: internalPostMode,
    planningBusy,
    hasHandoffSection: handoffSection !== undefined,
    adrBusy: adrDraftBusy || adrCommitBusy,
  });

  const selectPostMode = (mode: DiscussionPostConclusionMode): void => {
    if (onSelectPostConclusionMode !== undefined) {
      onSelectPostConclusionMode(mode);
    } else {
      setInternalPostMode(mode);
    }
  };

  const handleSelectPlanningSegment = (): void => {
    selectPostMode('planning');
    if (!hasPlanContent) {
      onRequestPlanHandoff?.();
    }
  };

  const handleSelectMemorySegment = (): void => {
    selectPostMode('memory');
    if (!hasAdrDraft && !adrDraftBusy && adrReceipt === null) {
      onRequestAdrDraft?.();
    }
  };

  const handleSelectScheduleSegment = (): void => {
    selectPostMode('schedule');
    if (!hasScheduleContent) {
      onRequestScheduleHandoff?.();
    }
  };

  const handleOpenSourcesTab = (): void => {
    setRightTab('sources');
    setSidebarOpenOnNarrow(true);
    onOpenSourcesSidebar?.();
  };

  const activeSpeakerName =
    running && primaryActiveStep !== null
      ? (participantCards.find((card) => card.isSpeaking)?.displayName ??
        primaryActiveStep.participantDisplayName ??
        primaryActiveStep.modelDisplayName)
      : null;

  const latestTurnSeq = allTurnMetas.at(-1)?.meta.turnSeq ?? null;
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
            latestActionLabel: t('discussionArena.view.planningPreparing'),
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

  const togglePriorRound = (roundIndex: number): void => {
    setExpandedPriorRounds((prev) => {
      const next = new Set(prev);
      if (next.has(roundIndex)) {
        next.delete(roundIndex);
      } else {
        next.add(roundIndex);
      }
      return next;
    });
  };

  return (
    <div
      data-testid="discussion-arena-view"
      className="relative flex min-h-0 flex-1 flex-col overflow-clip bg-[var(--background)]"
    >
      <DiscussionArenaHeader
        sessionTitle={sessionTitle}
        goal={goal}
        activeWorkspaceName={activeWorkspaceName}
        attachedSkillIds={attachedSkillIds}
        branchLabel={branchLabel}
        forkedFromTurnSeq={forkedFromTurnSeq}
        running={running}
        hasConclusion={conclusion !== undefined}
        isStoppedByUser={isStoppedByUser}
        isPaused={sessionStatus === 'partial' || multiparty?.pauseReason != null}
        currentRound={currentRoundNumber}
        maxRounds={effectiveMaxRounds}
        totalElapsedLabel={totalElapsedLabel}
        copyMessage={copyMessage}
        stopBusy={stopBusy}
        stopError={stopError}
        isResumable={isResumable && onResumeDiscussion !== undefined}
        resumeBusy={resumeBusy}
        needsModelSwap={needsModelSwap}
        canRun={canRun}
        multiparty={multiparty}
        assistants={assistants}
        phaseStepper={phaseStepper}
        participantCards={participantCards}
        selectedParticipantFilter={participantFilter}
        sidebarOpenOnNarrow={sidebarOpenOnNarrow}
        canForkLatest={!running && onOpenForkModal !== undefined && latestTurnSeq !== null}
        mockupCount={arenaMockups.length}
        onOpenMockupCompare={() => {
          setMockupCompareOpen(true);
        }}
        onChangeParticipantFilter={setParticipantFilter}
        onToggleNarrowSidebar={() => {
          setSidebarOpenOnNarrow((prev) => !prev);
        }}
        onBackToSetup={onBackToSetup}
        onStopDiscussion={onStopDiscussion}
        onResumeDiscussion={() => {
          if (needsModelSwap && sessionId !== null) {
            setManualRecoverySessionId(sessionId);
            const scrollBehavior = reduceMotion ? 'auto' : 'smooth';
            if (recoverySectionRef.current !== null) {
              recoverySectionRef.current.scrollIntoView({ behavior: scrollBehavior, block: 'center' });
            } else {
              window.requestAnimationFrame(() => {
                recoverySectionRef.current?.scrollIntoView({ behavior: scrollBehavior, block: 'center' });
              });
            }
            return;
          }
          void onResumeDiscussion?.(models, effects);
        }}
        onRestartDiscussion={onRestartDiscussion}
        onExportMarkdown={handleExportMarkdown}
        onForkLatest={
          latestTurnSeq !== null && onOpenForkModal !== undefined
            ? () => {
                onOpenForkModal(latestTurnSeq);
              }
            : undefined
        }
      />

      <div className="flex min-h-0 flex-1 overflow-clip">
        {/* Left Column: Feed View OR Inline Full-Turn Reader (intervention box docks full-width below) */}
        <div
          data-testid="discussion-arena-content"
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--background)]"
        >
          <div ref={feedScrollRef} className="codex-scroll flex-1 overflow-y-auto px-8 py-6">
            {readingEntry !== null ? (
              <DiscussionArenaFullTurnReader
                turn={readingEntry.turn}
                meta={readingEntry.meta}
                prevTurnSeq={
                  readingEntryIndex > 0
                    ? (allTurnMetas[readingEntryIndex - 1]?.meta.turnSeq ?? null)
                    : null
                }
                nextTurnSeq={
                  readingEntryIndex >= 0 && readingEntryIndex + 1 < allTurnMetas.length
                    ? (allTurnMetas[readingEntryIndex + 1]?.meta.turnSeq ?? null)
                    : null
                }
                running={running}
                onBackToFeed={() => {
                  setReadingTurnSeq(null);
                }}
                onNavigateTurn={handleOpenFullTurn}
                onOpenForkModal={onOpenForkModal}
              />
            ) : (
              <div className="w-full space-y-5">
                {focusedIssueBanner !== null ? (
                  <div
                    data-testid="discussion-focused-issue-banner"
                    className="space-y-1.5 rounded-2xl bg-[var(--sidebar)] px-5 py-4"
                  >
                    <div className="inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                      <ShieldIcon className="size-3.5 shrink-0" />
                      <span>{t('discussionArena.view.focusedIssue', { index: focusedIssueBanner.indexLabel })}</span>
                    </div>
                    <p className="text-base font-semibold text-[var(--foreground)]">
                      {focusedIssueBanner.issue.title}
                    </p>
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  {roundGroups.map((group) => {
                    const isExpanded = !group.isPriorCollapsible || expandedPriorRounds.has(group.roundIndex);
                    return (
                      <section key={group.roundIndex} className="space-y-1">
                        {group.isPriorCollapsible ? (
                          <button
                            type="button"
                            data-testid={`discussion-prior-round-toggle-${String(group.roundIndex)}`}
                            aria-expanded={isExpanded}
                            onClick={() => {
                              togglePriorRound(group.roundIndex);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-1 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                          >
                            <ChevronRightIcon
                              className={`size-3.5 shrink-0 transition-transform ${
                                isExpanded ? 'rotate-90' : ''
                              }`}
                            />
                            <span>{group.label}</span>
                          </button>
                        ) : null}

                        {isExpanded ? (
                          <ol
                            aria-label={
                              group.isPriorCollapsible
                                ? t('discussionArena.view.roundTurnLog', { round: group.roundIndex })
                                : t('discussionArena.view.turnLog')
                            }
                            className="divide-y divide-[var(--card-border)]"
                          >
                            {group.turns.map(({ turn, meta }) => (
                              <DiscussionArenaTurnCard
                                key={`${turn.jobId}-${String(meta.turnSeq)}`}
                                turn={turn}
                                meta={meta}
                                isFocused={focusedTurnSeq === meta.turnSeq}
                                running={running}
                                onOpenFullTurn={handleOpenFullTurn}
                                onOpenForkModal={onOpenForkModal}
                              />
                            ))}
                          </ol>
                        ) : null}
                      </section>
                    );
                  })}
                </div>

                {running && effectiveActiveSteps.length > 0 ? (
                  <ol
                    aria-label={t(roundGroups.length === 0 ? 'discussionArena.view.turnLog' : 'discussionArena.view.liveTurns')}
                    data-testid={
                      effectiveActiveSteps.length > 1
                        ? 'discussion-blind-parallel-active-row'
                        : undefined
                    }
                    className="divide-y divide-[var(--card-border)] border-t border-[var(--card-border)]"
                  >
                    {effectiveActiveSteps.map((step) => (
                      <DiscussionLiveSpeakerCard
                        key={`active-${String(step.round)}-${String(step.stepIndex)}-${step.role}`}
                        step={step}
                        trace={resolveStepTrace(step.stepIndex)}
                        activeStepElapsedLabel={activeStepElapsedLabel}
                        spec={multiparty?.spec}
                        appliedPersonas={appliedPersonas}
                        isParallel={effectiveActiveSteps.length > 1}
                      />
                    ))}
                  </ol>
                ) : null}

                <ArenaLifecycleBanners
                  lastInterventionReceipt={lastInterventionReceipt}
                  pendingExtension={pendingExtension}
                  extensionDecisionBusy={extensionDecisionBusy}
                  onSubmitExtensionDecision={onSubmitExtensionDecision}
                  showErrorAlert={showErrorAlert}
                  unavailableMessage={unavailableMessage}
                  resultError={result?.error}
                  requestId={requestId}
                  showStoppedBanner={showStoppedBanner}
                  turnCount={turns.length}
                  needsModelSwap={needsModelSwap}
                  isResumable={isResumable}
                  running={running}
                  resumeBusy={resumeBusy}
                  canRun={canRun}
                  isRecoveryBarExpanded={recoveryResumeHandler !== null}
                  hasResumeHandler={onResumeDiscussion !== undefined}
                  onQuickResume={() => {
                    void onResumeDiscussion?.(models, effects);
                  }}
                  onToggleModelSwap={() => {
                    setManualRecoverySessionId((prev) => (prev === sessionId ? null : sessionId));
                  }}
                  onSteerStopped={() => {
                    interventionTextareaRef.current?.focus();
                  }}
                  onRestartDiscussion={onRestartDiscussion}
                  onBackToSetup={onBackToSetup}
                />

                {(onResumeMultiparty !== undefined || incompatibleResumeError !== null) && !running ? (
                  <DiscussionMultipartyPauseBanner
                    pauseReason={multiparty?.pauseReason}
                    pauseMessage={unavailableMessage}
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
                    key={`${String(sessionId)}:${formatActiveModelsKey(models)}:${String(quotaExhaustedRole)}`}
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

                {conclusion !== undefined ? (
                  <DiscussionConclusionSection
                    conclusion={conclusion}
                    conclusionTurnSeq={conclusion.turnSeq ?? turns.length}
                    isFocused={focusedTurnSeq === (conclusion.turnSeq ?? turns.length)}
                    latestCompletion={latestCompletion}
                    appliedPersonas={appliedPersonas}
                    adrReceipt={adrReceipt}
                    running={running}
                    canRun={canRun}
                    reduceMotion={reduceMotion}
                    canShowPlanningSegment={canShowPlanningSegment}
                    canShowMemorySegment={canShowMemorySegment}
                    canShowScheduleSegment={canShowScheduleSegment}
                    hasPlanContent={hasPlanContent}
                    hasMemoryContent={hasMemoryContent}
                    hasScheduleContent={hasScheduleContent}
                    scheduleSaved={scheduleSaved}
                    effectivePostMode={effectivePostMode}
                    onSelectPlanning={handleSelectPlanningSegment}
                    onSelectMemory={handleSelectMemorySegment}
                    onSelectSchedule={handleSelectScheduleSegment}
                    onExportMarkdown={handleExportMarkdown}
                    onOpenFullTurn={handleOpenFullTurn}
                    onOpenForkModal={onOpenForkModal}
                  />
                ) : null}

                {effectivePostMode === 'planning' &&
                (planningPanelContent !== null || handoffError !== null) ? (
                  <div data-testid="discussion-post-conclusion-planning-pane">
                    {planningPanelContent ?? (
                      <div
                        role="alert"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-3.5 py-2.5 text-xs text-[var(--error)]"
                      >
                        <span>{handoffError}</span>
                        {onRequestPlanHandoff !== undefined ? (
                          <button
                            type="button"
                            onClick={onRequestPlanHandoff}
                            className={TW_BTN_SECONDARY}
                          >
                            <RefreshIcon className="size-3.5" />
                            <span>{t('discussionArena.view.retry')}</span>
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>
                ) : effectivePostMode === 'memory' && memorySection !== undefined ? (
                  <div data-testid="discussion-post-conclusion-memory-pane">{memorySection}</div>
                ) : effectivePostMode === 'schedule' && scheduleSection !== undefined ? (
                  <div data-testid="discussion-post-conclusion-schedule-pane">{scheduleSection}</div>
                ) : null}

                {!running && turns.length > 0 && citationSummary.totalSourceCount > 0 ? (
                  <div
                    data-testid="discussion-sources-sidebar-hint"
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--card-border)] pt-3 text-xs text-[var(--muted-foreground)]"
                  >
                    <div className="flex items-center gap-2">
                      <FolderClosedIcon className="size-3.5 shrink-0" />
                      <span>
                        {t('discussionArena.view.sourcesHintBefore')}{' '}
                        <strong className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                          {String(citationSummary.totalSourceCount)}
                        </strong>
                        {t('discussionArena.view.sourcesHintAfter')}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="discussion-open-sources-sidebar-button"
                      onClick={handleOpenSourcesTab}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-1 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]"
                    >
                      <WorkspaceToggleIcon className="size-3 shrink-0 text-[var(--muted-foreground)]" />
                      <span>{t('discussionArena.view.openSources')}</span>
                    </button>
                  </div>
                ) : null}

                <div ref={endOfFeedRef} className="h-4" />
              </div>
            )}
          </div>

        </div>

        {/* Right Column: Integrated Live Panel (`진행 요약` / `Compaction` / `출처·기록`) */}
        <div
          className={`${
            sidebarOpenOnNarrow ? 'flex' : 'hidden lg:flex'
          } min-h-0 shrink-0 flex-col`}
        >
          <DiscussionArenaLiveSidebar
            activeTab={rightTab}
            onSelectTab={setRightTab}
            sessionId={sessionId}
            isRunning={running}
            parentSessionId={parentSessionId}
            forkedFromTurnSeq={forkedFromTurnSeq}
            adrReceipt={adrReceipt}
            steps={steps}
            activeStep={primaryActiveStep}
            turns={turns}
            currentRoundTurns={currentRoundSidebarTurns}
            activeSpeakerName={activeSpeakerName}
            readingTurnSeq={readingTurnSeq}
            multiparty={multiparty}
            pendingQuestions={pendingQuestions}
            models={models}
            allSessions={allSessions}
            activeWorkspacePath={activeWorkspacePath}
            resolvedCompactions={resolvedCompactions}
            contextPreset={contextPreset}
            contextBudgets={contextBudgets}
            compactionBusy={compactionBusy}
            onOpenFullTurn={handleOpenFullTurn}
            onSelectSession={onSelectSession}
            onCreateCompaction={onCreateCompaction}
            onRequestAdrDraft={onRequestAdrDraft}
            onVerifyCitations={onVerifyCitations}
            onOpenCitationPreview={onOpenCitationPreview}
          />
        </div>
      </div>

      {readingEntry === null ? (
        <DiscussionArenaInterventionBox
          running={running}
          canRun={canRun}
          queuedInterventionCount={queuedInterventionCount}
          textareaRef={interventionTextareaRef}
          onUploadMedia={onUploadMedia}
          onSubmitIntervention={onSubmitIntervention}
        />
      ) : null}

      {mockupCompareOpen && arenaMockups.length > 0 ? (
        <DiscussionMockupCompareModal
          entries={arenaMockups}
          onClose={() => {
            setMockupCompareOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
