import type { TFunction } from 'i18next';
import type {
  DiscussionAppliedPersonas,
  DiscussionAssistantReceipt,
  DiscussionEvidenceReceipt,
  DiscussionIssue,
  DiscussionMultipartySessionFields,
  DiscussionResolutionDraft,
  DiscussionSpec,
  DiscussionUnresolvedQuestion,
} from '../../api/types';
import {
  getModelCatalogSnapshot,
  type ModelCatalogSnapshot,
} from '../../config/modelCatalog';
import {
  extractUiMockupsFromMarkdown,
  stripMockupFencesForExcerpt,
  type ExtractedUiMockup,
} from '../common/uiMockupUtils';
import {
  extractMonogram,
  formatParticipantDisplayNameById,
  resolveTurnRoleTag,
} from './discussionArenaParticipantCards';
import type {
  DiscussionActiveStep,
  DiscussionStepSpec,
  DiscussionTurn,
} from './discussionClientContracts';
import {
  formatConsensusGradeLabel,
  formatIssueStatusLabel,
  resolveTurnDebaterLabel,
  resolveTurnPersonaDisplayName,
} from './discussionMultipartyConfig';
import {
  buildExcerptText,
  cleanTurnBodyText,
  extractHeadlineFromCleanText,
  extractQuotedContextLine,
} from './discussionTurnExcerpt';

export interface DiscussionTurnEditorialMeta {
  readonly turnSeq: number;
  readonly roundIndex: number;
  readonly speakerName: string;
  readonly monogram: string;
  readonly roleTag: string;
  readonly clockLabel: string;
  readonly cleanFullText: string;
  readonly headline: string;
  readonly excerptText: string;
  readonly isTruncated: boolean;
  readonly charCount: number;
  readonly summaryLine: string;
  readonly quotedContext: string | null;
  readonly linkedEvidence: readonly DiscussionEvidenceReceipt[];
  readonly linkedAssistants: readonly DiscussionAssistantReceipt[];
  readonly linkedQuestions: readonly DiscussionUnresolvedQuestion[];
  readonly mockups: readonly ExtractedUiMockup[];
}

export interface DiscussionRoundGroup {
  readonly roundIndex: number;
  readonly label: string;
  readonly turns: readonly {
    readonly turn: DiscussionTurn;
    readonly meta: DiscussionTurnEditorialMeta;
  }[];
  readonly isPriorCollapsible: boolean;
}

export interface DiscussionFocusedIssueBannerData {
  readonly indexLabel: string;
  readonly issue: DiscussionIssue;
}

export function formatClockHHMM(timestampMs: number | undefined | null): string {
  if (timestampMs === undefined || timestampMs === null || !Number.isFinite(timestampMs) || timestampMs <= 0) {
    return '';
  }
  const date = new Date(timestampMs);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatTurnLatencyLabel(latencyMs: number | undefined): string | null {
  if (latencyMs === undefined || !Number.isFinite(latencyMs) || latencyMs <= 0) {
    return null;
  }
  if (latencyMs < 1000) {
    return `${String(Math.round(latencyMs))}ms`;
  }
  return `${(latencyMs / 1000).toFixed(1)}s`;
}

export function resolveModelDisplayName(
  modelId: string,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): string {
  return catalog.modelsById.get(modelId)?.displayName ?? modelId;
}

function resolveRoundFromPhaseId(phaseId: string): number | null {
  const lower = phaseId.toLowerCase();
  if (lower.includes('opening') || lower.includes('phase-1')) {
    return 1;
  }
  if (
    lower.includes('issue') ||
    lower.includes('phase-2') ||
    lower.includes('cross') ||
    lower.includes('rebuttal') ||
    lower.includes('phase-3')
  ) {
    return 2;
  }
  if (lower.includes('stance') || lower.includes('phase-4')) {
    return 3;
  }
  if (lower.includes('synthesis') || lower.includes('phase-5')) {
    return 4;
  }
  return null;
}

export function resolveTurnRoundIndex(
  turn: DiscussionTurn,
  steps: readonly DiscussionStepSpec[],
): number {
  if (turn.roundIndex !== undefined && Number.isFinite(turn.roundIndex) && turn.roundIndex >= 1) {
    return turn.roundIndex;
  }
  if (turn.stepIndex !== undefined) {
    const matched = steps.find((step) => step.stepIndex === turn.stepIndex);
    if (matched !== undefined && matched.round >= 1) {
      return matched.round;
    }
  }
  const fromPhase = turn.phaseId != null ? resolveRoundFromPhaseId(turn.phaseId) : null;
  if (fromPhase !== null) {
    return fromPhase;
  }
  const labelMatch = /(\d+)\s*(?:R|라운드)/i.exec(turn.phaseTitle ?? '');
  if (labelMatch?.[1] !== undefined) {
    const parsed = Number(labelMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 1) {
      return parsed;
    }
  }
  return 1;
}

export function resolveTurnSpeakerName(
  turn: DiscussionTurn,
  spec: DiscussionSpec | null | undefined,
  appliedPersonas: DiscussionAppliedPersonas | null | undefined,
  t: TFunction,
): string {
  if (turn.role === 'human') {
    return t('discussionArena.presentation.humanSpeaker');
  }
  const persona = resolveTurnPersonaDisplayName(turn, spec, appliedPersonas);
  if (persona !== null && persona.trim().length > 0) {
    return persona.trim();
  }
  if (turn.participantId !== undefined && turn.participantId.trim().length > 0 && spec != null) {
    const seat = spec.participants.find((item) => item.participantId === turn.participantId);
    if (seat !== undefined && seat.displayName.trim().length > 0) {
      return seat.displayName.trim();
    }
  }
  if (turn.role === 'moderator') {
    return t('discussionArena.presentation.moderator');
  }
  return resolveTurnDebaterLabel(turn);
}

function selectTurnRawBody(turn: DiscussionTurn): string {
  const prose = turn.proseText;
  return prose !== undefined && prose !== null && prose.trim().length > 0 ? prose : turn.text;
}

function resolveTurnLinkedArtifacts(
  turn: DiscussionTurn,
  turnSeq: number,
  multiparty: DiscussionMultipartySessionFields | undefined,
): {
  readonly linkedEvidence: readonly DiscussionEvidenceReceipt[];
  readonly linkedAssistants: readonly DiscussionAssistantReceipt[];
  readonly linkedQuestions: readonly DiscussionUnresolvedQuestion[];
} {
  const issues = multiparty?.issues ?? [];
  const linkedIssueIds = new Set(
    issues.filter((issue) => issue.sourceTurnSeqs.includes(turnSeq)).map((issue) => issue.issueId),
  );
  const evidenceReceipts = multiparty?.outcomeAxes?.evidenceReceipts ?? [];
  const linkedEvidence = evidenceReceipts.filter(
    (receipt) => receipt.issueId !== null && linkedIssueIds.has(receipt.issueId),
  );
  const participantKey = turn.participantId ?? turn.role;
  const linkedAssistants = (multiparty?.assistantReceipts ?? []).filter(
    (receipt) =>
      receipt.participantId === participantKey &&
      (turn.phaseId === undefined || turn.phaseId === null || receipt.phaseId === turn.phaseId),
  );
  const linkedQuestions = (multiparty?.outcomeAxes?.unresolvedQuestions ?? []).filter(
    (question) => linkedIssueIds.has(question.issueId) || question.participantId === participantKey,
  );
  return { linkedEvidence, linkedAssistants, linkedQuestions };
}

export function buildTurnEditorialMeta(input: {
  readonly turn: DiscussionTurn;
  readonly fallbackTurnSeq: number;
  readonly steps: readonly DiscussionStepSpec[];
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly t: TFunction;
}): DiscussionTurnEditorialMeta {
  const { turn, fallbackTurnSeq, steps, multiparty, appliedPersonas, t } = input;
  const turnSeq = turn.turnSeq ?? fallbackTurnSeq;
  const roundIndex = resolveTurnRoundIndex(turn, steps);
  const speakerName = resolveTurnSpeakerName(turn, multiparty?.spec, appliedPersonas, t);
  const roleTag = resolveTurnRoleTag(turn, t);
  const cleanFullText = cleanTurnBodyText(selectTurnRawBody(turn));
  const mockups = extractUiMockupsFromMarkdown(cleanFullText, `turn-${String(turnSeq)}`);
  const proseForSummary =
    mockups.length > 0 ? stripMockupFencesForExcerpt(cleanFullText) : cleanFullText;
  const fallbackHeadline =
    mockups.length > 0
      ? t('discussionArena.mockup.summaryFallback', { count: mockups.length })
      : `${speakerName} · ${roleTag}`;
  const headline = extractHeadlineFromCleanText(proseForSummary, fallbackHeadline);
  const { excerpt, isTruncated } = buildExcerptText(proseForSummary);
  const summaryLine = headline.length > 36 ? `${headline.slice(0, 36).trim()}…` : headline;
  const quotedContext = extractQuotedContextLine(proseForSummary);
  const { linkedEvidence, linkedAssistants, linkedQuestions } = resolveTurnLinkedArtifacts(
    turn,
    turnSeq,
    multiparty,
  );

  return {
    turnSeq,
    roundIndex,
    speakerName,
    monogram: extractMonogram(speakerName, t),
    roleTag,
    clockLabel: formatClockHHMM(turn.createdAtMs),
    cleanFullText,
    headline,
    excerptText: excerpt,
    isTruncated,
    charCount: cleanFullText.length,
    summaryLine,
    quotedContext,
    linkedEvidence,
    linkedAssistants,
    linkedQuestions,
    mockups,
  };
}

export function groupTurnsByRound(input: {
  readonly turns: readonly DiscussionTurn[];
  readonly steps: readonly DiscussionStepSpec[];
  readonly activeStep: DiscussionActiveStep | null;
  readonly running: boolean;
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly t: TFunction;
}): readonly DiscussionRoundGroup[] {
  const byRound = new Map<
    number,
    { readonly turn: DiscussionTurn; readonly meta: DiscussionTurnEditorialMeta }[]
  >();
  let lastRoundCursor = 1;
  const activeRunningRound =
    input.running && input.activeStep !== null ? input.activeStep.round : null;

  input.turns.forEach((turn, idx) => {
    const rawMeta = buildTurnEditorialMeta({
      turn,
      fallbackTurnSeq: idx + 1,
      steps: input.steps,
      multiparty: input.multiparty,
      appliedPersonas: input.appliedPersonas,
      t: input.t,
    });
    const isTrailingHuman = turn.role === 'human' && idx === input.turns.length - 1;
    const effectiveRound =
      isTrailingHuman && activeRunningRound !== null
        ? Math.max(rawMeta.roundIndex, lastRoundCursor, activeRunningRound)
        : turn.role === 'human'
          ? Math.max(rawMeta.roundIndex, lastRoundCursor)
          : rawMeta.roundIndex;
    lastRoundCursor = Math.max(lastRoundCursor, effectiveRound);
    const meta: DiscussionTurnEditorialMeta =
      effectiveRound !== rawMeta.roundIndex ? { ...rawMeta, roundIndex: effectiveRound } : rawMeta;
    const list = byRound.get(meta.roundIndex);
    if (list !== undefined) {
      list.push({ turn, meta });
    } else {
      byRound.set(meta.roundIndex, [{ turn, meta }]);
    }
  });
  const sortedRounds = Array.from(byRound.keys()).sort((a, b) => a - b);
  const latestTurnRound = sortedRounds.at(-1) ?? 1;
  const latestActiveRound =
    input.running && input.activeStep !== null
      ? Math.max(latestTurnRound, input.activeStep.round)
      : latestTurnRound;

  return sortedRounds.map((roundIndex) => ({
    roundIndex,
    label: input.t('discussionArena.presentation.roundGroupLabel', { round: roundIndex }),
    turns: byRound.get(roundIndex) ?? [],
    isPriorCollapsible: roundIndex < latestActiveRound,
  }));
}

export function resolveFocusedIssueBanner(input: {
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly activeStep: DiscussionActiveStep | null;
}): DiscussionFocusedIssueBannerData | null {
  const issues = input.multiparty?.issues ?? [];
  if (issues.length === 0) {
    return null;
  }
  const sorted = [...issues].sort((a, b) => a.priority - b.priority);
  const activeStepAttr =
    input.activeStep !== null
      ? input.multiparty?.stepAttributions?.find(
          (item) => item.stepIndex === input.activeStep?.stepIndex,
        )
      : undefined;
  const assignedId = activeStepAttr?.assignedIssueIds[0];
  let matchedIdx = assignedId !== undefined ? sorted.findIndex((item) => item.issueId === assignedId) : -1;
  if (matchedIdx < 0) {
    matchedIdx = sorted.findIndex((item) => item.status === 'active');
  }
  if (matchedIdx < 0) {
    matchedIdx = 0;
  }
  const issue = sorted[matchedIdx];
  if (issue === undefined) {
    return null;
  }
  return {
    indexLabel: String(matchedIdx + 1).padStart(2, '0'),
    issue,
  };
}

export function formatIssueSubtitle(
  issue: DiscussionIssue,
  t: TFunction,
  multiparty?: DiscussionMultipartySessionFields,
): string {
  const outcome = multiparty?.outcomeAxes?.issueOutcomes.find(
    (item) => item.issueId === issue.issueId,
  );
  if (outcome !== undefined) {
    return formatConsensusGradeLabel(outcome.grade);
  }
  const latestPlan = multiparty?.phasePlans?.at(-1);
  const waitingResponders = (latestPlan?.assignments ?? [])
    .filter((assignment) => assignment.issueId === issue.issueId)
    .map((assignment) =>
      formatParticipantDisplayNameById(assignment.participantId, multiparty?.spec, t),
    );
  if (waitingResponders.length > 0 && issue.status === 'active') {
    return t('discussionArena.presentation.issueDiscussing', { names: waitingResponders.join(', ') });
  }
  if (issue.status === 'backlog') {
    return t('discussionArena.presentation.issueBacklog');
  }
  if (issue.deferredReason !== null && issue.deferredReason.trim().length > 0) {
    return issue.deferredReason;
  }
  return formatIssueStatusLabel(issue.status);
}

export function findLatestResolutionDraft(
  drafts: readonly DiscussionResolutionDraft[] | undefined,
  issueId: string,
): DiscussionResolutionDraft | null {
  let latest: DiscussionResolutionDraft | null = null;
  for (const draft of drafts ?? []) {
    if (draft.issueId === issueId && (latest === null || draft.revision > latest.revision)) {
      latest = draft;
    }
  }
  return latest;
}
