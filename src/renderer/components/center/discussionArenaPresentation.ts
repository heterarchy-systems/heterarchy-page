import type { TFunction } from 'i18next';
import type {
  DiscussionAppliedPersonas,
  DiscussionAssistantReceipt,
  DiscussionEvidenceReceipt,
  DiscussionIssue,
  DiscussionMultipartySessionFields,
  DiscussionPhaseKind,
  DiscussionPhasePlan,
  DiscussionResolutionDraft,
  DiscussionSpec,
  DiscussionUnresolvedQuestion,
} from '../../api/types';
import {
  BENCHMARK_MODELS,
  findBenchmarkModelByIdOrName,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import type { DiscussionAssistantsMap, DiscussionDebaterRole } from './discussionAssistantConfig';
import {
  formatConsensusGradeLabel,
  formatIssueStatusLabel,
  formatQuestionStatusLabel,
  resolveTurnDebaterLabel,
  resolveTurnPersonaDisplayName,
} from './discussionMultipartyConfig';
import type {
  DiscussionActiveStep,
  DiscussionParticipantRole,
  DiscussionStepSpec,
  DiscussionTurn,
} from './runDiscussion';

export interface DiscussionPhaseStepperItem {
  readonly id: string;
  readonly label: string;
  readonly status: 'completed' | 'active' | 'upcoming';
}

export interface DiscussionParticipantCardItem {
  readonly id: string;
  readonly filterId: string;
  readonly legacyRole: DiscussionParticipantRole | null;
  readonly testId: string;
  readonly displayName: string;
  readonly monogram: string;
  readonly isModerator: boolean;
  readonly modelId: string;
  readonly modelDisplayName: string;
  readonly provider: ModelProviderFamilyTab;
  readonly effect: string;
  readonly isSpeaking: boolean;
  readonly statusText: string;
  readonly assistantCount: number;
  readonly assistantRunningCount: number;
  readonly assistantBadgeRole: DiscussionDebaterRole | null;
  readonly personaBadgeTestId: string | null;
  readonly personaBadgeLabel: string | null;
  readonly latestTurnSeq: number | null;
}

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

export interface DiscussionPendingQuestionCard {
  readonly id: string;
  readonly badgeLabel: string;
  readonly question: string;
  readonly askerLabel: string | null;
  readonly responderLabel: string;
  readonly reaskCount: number;
  readonly sourceTurnSeq: number | null;
  readonly statusLabel: string;
}

type TurnRoleTagId = 'opening' | 'issues' | 'cross' | 'revise' | 'synthesis' | 'intervention' | 'interim' | 'rebuttal';

const CANONICAL_PHASES: readonly TurnRoleTagId[] = ['opening', 'issues', 'cross', 'revise', 'synthesis'];
/** Display-name keys for legacy seat ids under `discussionArena.presentation.*`. */
const LEGACY_ROLE_NAME_KEYS = { moderator: 'moderator', a: 'participantA', b: 'participantB' } as const;

export { deriveConciseDiscussionTitle } from './discussionTitleHelpers';

const EXCERPT_CHAR_THRESHOLD = 400;
const EXCERPT_TARGET_CHARS = 360;
const DISCUSSION_JSON_FENCE_RE = /```heterarchy-discussion-json[\s\S]*?```/gi;
const CLI_DIRECTIVE_LINE_RE = /^::[a-z0-9_-]+\{[^\n]*\}\s*$/gim;
/** Engine control markers such as `[DEBATE_STATUS: CONCLUDED]` that are not prose for readers. */
const STATUS_MARKER_LINE_RE = /^[ \t]*\[[A-Z][A-Z_]*_STATUS\s*:\s*[A-Z_]+\][ \t]*$/gm;
const LEADING_BLOCK_MARKER_RE = /^(?:#{1,6}\s+|>\s*|[-*+]\s+)/;
const HORIZONTAL_RULE_LINE_RE = /^\s*(?:[-*_]\s*){3,}$/;
const LEADING_MARKDOWN_PREFIX_RE = /^(?:#{1,6}\s+|>\s+|[-*+]\s+|\d+\.\s+)+/;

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

export function resolveModelDisplayName(modelId: string): string {
  return BENCHMARK_MODELS.find((item) => item.id === modelId)?.displayName ?? modelId;
}

export function extractMonogram(name: string, t: TFunction): string {
  const cleaned = name.trim();
  const fallback = t('discussionArena.presentation.monogramFallback');
  if (cleaned.length === 0) {
    return fallback;
  }
  return Array.from(cleaned)[0] ?? fallback;
}

export function cleanTurnBodyText(rawText: string): string {
  return rawText
    .replace(DISCUSSION_JSON_FENCE_RE, '')
    .replace(CLI_DIRECTIVE_LINE_RE, '')
    .replace(STATUS_MARKER_LINE_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Removes inline Markdown markers while keeping identifiers like `SCHEMA_VERSION` intact. */
function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!?\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|~~)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])[*_](\S(?:.*?\S)?)[*_](?=[\s).,!?:;]|$)/g, '$1$2')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function stripMarkdownSyntaxForPlainLine(text: string): string {
  return stripInlineMarkdown(text.replace(LEADING_MARKDOWN_PREFIX_RE, '')).replace(/\s+/g, ' ');
}

function toPlainExcerptLine(line: string): string {
  const trimmed = line.trim();
  const bullet = /^[-*+]\s+/.test(trimmed) ? '• ' : '';
  return `${bullet}${stripInlineMarkdown(trimmed.replace(LEADING_BLOCK_MARKER_RE, ''))}`;
}

function extractHeadlineFromCleanText(cleanText: string, fallbackLabel: string): string {
  const lines = cleanText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  for (const line of lines) {
    const headingMatch = /^#{1,3}\s+(.+)$/.exec(line);
    if (headingMatch?.[1] !== undefined) {
      return stripMarkdownSyntaxForPlainLine(headingMatch[1]);
    }
  }
  const firstProse = lines.find((line) => !line.startsWith('|') && !line.startsWith('```')) ?? '';
  const plain = stripMarkdownSyntaxForPlainLine(firstProse);
  if (plain.length === 0) {
    return fallbackLabel;
  }
  const sentence = plain.split(/[.!?]\s+/)[0] ?? plain;
  return sentence.length > 56 ? `${sentence.slice(0, 56).trim()}…` : sentence;
}

function extractQuotedContextLine(cleanText: string): string | null {
  const quoteMatch = /^>\s*(.+)$/m.exec(cleanText);
  if (quoteMatch?.[1] !== undefined) {
    const cleaned = stripMarkdownSyntaxForPlainLine(quoteMatch[1]);
    return cleaned.length > 0 ? cleaned.slice(0, 110) : null;
  }
  return null;
}

function buildExcerptText(cleanText: string): {
  readonly excerpt: string;
  readonly isTruncated: boolean;
} {
  if (cleanText.length <= EXCERPT_CHAR_THRESHOLD) {
    return { excerpt: cleanText, isTruncated: false };
  }
  const paragraphs = cleanText
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(
      (block) =>
        block.length > 0 && !block.startsWith('#') && !block.startsWith('|') && !block.startsWith('```'),
    );
  const candidate = paragraphs.length > 0 ? paragraphs.join('\n') : cleanText;
  const plain = candidate
    .split('\n')
    .filter((line) => !HORIZONTAL_RULE_LINE_RE.test(line))
    .map(toPlainExcerptLine)
    .filter((line) => line.length > 0)
    .join('\n');
  if (plain.length <= EXCERPT_TARGET_CHARS) {
    return { excerpt: plain, isTruncated: true };
  }
  const sliced = plain.slice(0, EXCERPT_TARGET_CHARS);
  const lastSpace = Math.max(sliced.lastIndexOf(' '), sliced.lastIndexOf('\n'));
  const cutoff = lastSpace > EXCERPT_TARGET_CHARS * 0.65 ? sliced.slice(0, lastSpace) : sliced;
  return { excerpt: `${cutoff.trim()}…`, isTruncated: true };
}

function resolveCanonicalPhaseIndex(
  currentPhase: DiscussionPhaseKind | null | undefined,
  running: boolean,
  hasConclusion: boolean,
  steps: readonly DiscussionStepSpec[],
  activeStep: DiscussionActiveStep | null,
  turns: readonly DiscussionTurn[],
): number {
  if (hasConclusion && !running) {
    return 4;
  }
  switch (currentPhase) {
    case 'phase_0_setup':
    case 'phase_1_opening':
      return 0;
    case 'phase_2_issue_structuring':
      return 1;
    case 'phase_3_cross_review':
      return 2;
    case 'phase_3_5_resolution_draft':
    case 'phase_4_final_stance':
      return 3;
    case 'phase_5_synthesis':
      return 4;
    default:
      break;
  }
  if (activeStep !== null) {
    if (activeStep.round <= 1) {
      return activeStep.role === 'moderator' ? 1 : 0;
    }
    if (steps.length > 0 && activeStep.stepIndex >= steps.length - 1) {
      return 4;
    }
    return activeStep.role === 'moderator' ? 3 : 2;
  }
  if (turns.length === 0) {
    return 0;
  }
  const hasModeratorTurn = turns.some((turn) => turn.role === 'moderator');
  return hasModeratorTurn ? 2 : 0;
}

export function buildDiscussionPhaseStepper(input: {
  readonly currentPhase?: DiscussionPhaseKind | null | undefined;
  readonly running: boolean;
  readonly hasConclusion: boolean;
  readonly steps: readonly DiscussionStepSpec[];
  readonly activeStep: DiscussionActiveStep | null;
  readonly turns: readonly DiscussionTurn[];
  readonly t: TFunction;
}): readonly DiscussionPhaseStepperItem[] {
  const activeIdx = resolveCanonicalPhaseIndex(
    input.currentPhase,
    input.running,
    input.hasConclusion,
    input.steps,
    input.activeStep,
    input.turns,
  );
  const allComplete = input.hasConclusion && !input.running;
  return CANONICAL_PHASES.map((phase, idx) => ({
    id: phase,
    label: input.t(`discussionArena.presentation.tag.${phase}`),
    status: allComplete || idx < activeIdx ? 'completed' : idx === activeIdx ? 'active' : 'upcoming',
  }));
}

function resolveTurnRoleTagId(turn: DiscussionTurn): TurnRoleTagId {
  if (turn.role === 'human') {
    return 'intervention';
  }
  const phaseId = (turn.phaseId ?? '').toLowerCase();
  const title = (turn.phaseTitle ?? '').trim();
  if (phaseId.includes('opening') || title.includes('초안') || title.includes('발제')) {
    return 'opening';
  }
  if (phaseId.includes('issue') || title.includes('쟁점')) {
    return 'issues';
  }
  if (phaseId.includes('cross') || title.includes('질문')) {
    return 'cross';
  }
  if (phaseId.includes('draft') || phaseId.includes('stance') || title.includes('수정')) {
    return 'revise';
  }
  if (phaseId.includes('synthesis') || title.includes('결론') || title.includes('종합')) {
    return 'synthesis';
  }
  if (turn.role === 'moderator') {
    return 'interim';
  }
  if (title.includes('반론')) {
    return 'rebuttal';
  }
  return turn.role === 'b' ? 'rebuttal' : 'opening';
}

export function resolveTurnRoleTag(turn: DiscussionTurn, t: TFunction): string {
  return t(`discussionArena.presentation.tag.${resolveTurnRoleTagId(turn)}`);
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

function buildParticipantStatusText(input: {
  readonly isSpeaking: boolean;
  readonly runningScouts: number;
  readonly lastTurn: DiscussionTurn | undefined;
  readonly isModerator: boolean;
  readonly hasConclusion: boolean;
  readonly running: boolean;
  readonly t: TFunction;
}): string {
  if (input.isSpeaking) {
    return input.t('discussionArena.presentation.statusWriting');
  }
  if (input.runningScouts > 0) {
    const scoutKey = input.lastTurn !== undefined ? 'statusQuestionScouting' : 'statusScouting';
    return input.t(`discussionArena.presentation.${scoutKey}`, { count: input.runningScouts });
  }
  if (input.isModerator && input.hasConclusion && !input.running) {
    return input.t('discussionArena.presentation.statusSynthesisDone');
  }
  if (input.lastTurn !== undefined) {
    const tagId = resolveTurnRoleTagId(input.lastTurn);
    if (tagId === 'interim' || tagId === 'issues') {
      return input.t('discussionArena.presentation.statusInterim');
    }
    if (tagId === 'rebuttal') {
      return input.t('discussionArena.presentation.statusRebuttalSent');
    }
    if (tagId === 'cross') {
      return input.t('discussionArena.presentation.statusQuestionSent');
    }
    return input.t('discussionArena.presentation.statusTagDone', { tag: input.t(`discussionArena.presentation.tag.${tagId}`) });
  }
  return input.t('discussionArena.presentation.statusWaiting');
}

function resolveSpecCardTestId(
  isModerator: boolean,
  legacyRole: DiscussionParticipantRole | null,
  participantId: string,
): string {
  if (isModerator) {
    return 'discussion-arena-moderator-rostrum';
  }
  if (legacyRole === 'a' || legacyRole === 'b') {
    return `discussion-wing-${legacyRole}`;
  }
  return `discussion-participant-card-${participantId}`;
}

function resolveAppliedPersonaName(
  role: DiscussionParticipantRole | null,
  appliedPersonas?: DiscussionAppliedPersonas,
): string | null {
  if (role === 'moderator') {
    return appliedPersonas?.moderator?.displayName ?? null;
  }
  if (role === 'a') {
    return appliedPersonas?.a?.displayName ?? null;
  }
  if (role === 'b') {
    return appliedPersonas?.b?.displayName ?? null;
  }
  return null;
}

function resolvePersonaBadgeFields(
  personaLabel: string | null,
  legacyRole: DiscussionParticipantRole | null,
): {
  readonly personaBadgeTestId: string | null;
  readonly personaBadgeLabel: string | null;
} {
  return {
    personaBadgeTestId:
      personaLabel !== null && legacyRole !== null
        ? `discussion-seat-persona-badge-${legacyRole}`
        : null,
    personaBadgeLabel: personaLabel,
  };
}

function resolveAssistantBadgeRole(
  legacyRole: DiscussionParticipantRole | null,
): DiscussionDebaterRole | null {
  return legacyRole === 'a' || legacyRole === 'b' ? legacyRole : null;
}

function countRunningScoutsForSeat(
  receipts: readonly DiscussionAssistantReceipt[],
  participantId: string,
): number {
  let count = 0;
  for (const receipt of receipts) {
    if (receipt.participantId === participantId && receipt.status === 'running') {
      count += 1;
    }
  }
  return count;
}

function findLastTurnForSeat(
  turns: readonly DiscussionTurn[],
  participantId: string,
  legacyRole: DiscussionParticipantRole | null,
): DiscussionTurn | undefined {
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i];
    if (turn === undefined) {
      continue;
    }
    if (turn.participantId === participantId) {
      return turn;
    }
    if (turn.participantId === undefined && legacyRole !== null && turn.role === legacyRole) {
      return turn;
    }
  }
  return undefined;
}

function buildSpecParticipantCard(input: {
  readonly seat: DiscussionSpec['participants'][number];
  readonly legacyRole: DiscussionParticipantRole | null;
  readonly appliedPersonas?: DiscussionAppliedPersonas;
  readonly receipts: readonly DiscussionAssistantReceipt[];
  readonly activeIds: ReadonlySet<string>;
  readonly turns: readonly DiscussionTurn[];
  readonly running: boolean;
  readonly hasConclusion: boolean;
  readonly t: TFunction;
}): DiscussionParticipantCardItem {
  const { seat, legacyRole, t } = input;
  const isModerator = seat.role === 'moderator';
  const personaLabel =
    seat.personaSnapshot?.displayName ?? resolveAppliedPersonaName(legacyRole, input.appliedPersonas);
  const displayName = personaLabel ?? (isModerator ? t('discussionArena.presentation.moderator') : seat.displayName);
  const isSpeaking =
    input.running &&
    (input.activeIds.has(seat.participantId) ||
      (legacyRole !== null && input.activeIds.has(legacyRole)));
  const lastTurn = findLastTurnForSeat(input.turns, seat.participantId, legacyRole);
  const runningScouts = countRunningScoutsForSeat(input.receipts, seat.participantId);
  const catalogModel = findBenchmarkModelByIdOrName(seat.modelId);
  return {
    id: seat.participantId,
    filterId: seat.participantId,
    legacyRole,
    testId: resolveSpecCardTestId(isModerator, legacyRole, seat.participantId),
    displayName,
    monogram: extractMonogram(displayName, t),
    isModerator,
    modelId: seat.modelId,
    modelDisplayName: catalogModel?.displayName ?? seat.modelId,
    provider: catalogModel?.provider ?? seat.provider,
    effect: seat.effect,
    isSpeaking,
    statusText: buildParticipantStatusText({
      isSpeaking,
      runningScouts,
      lastTurn,
      isModerator,
      hasConclusion: input.hasConclusion,
      running: input.running,
      t,
    }),
    assistantCount: seat.assistantCount,
    assistantRunningCount: runningScouts,
    assistantBadgeRole: resolveAssistantBadgeRole(legacyRole),
    ...resolvePersonaBadgeFields(personaLabel, legacyRole),
    latestTurnSeq: lastTurn?.turnSeq ?? null,
  };
}

function resolveLegacyRoleDisplayName(
  role: DiscussionParticipantRole,
  t: TFunction,
  appliedPersonas?: DiscussionAppliedPersonas,
): string {
  const persona = resolveAppliedPersonaName(role, appliedPersonas);
  if (persona !== null) {
    return persona;
  }
  return t(`discussionArena.presentation.${LEGACY_ROLE_NAME_KEYS[role]}`);
}

function resolveLegacyAssistantCount(
  role: DiscussionParticipantRole,
  assistants?: DiscussionAssistantsMap,
): number {
  if (role === 'a') {
    return assistants?.a.count ?? 0;
  }
  if (role === 'b') {
    return assistants?.b.count ?? 0;
  }
  return 0;
}

function buildLegacyParticipantCard(input: {
  readonly role: DiscussionParticipantRole;
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
  readonly appliedPersonas?: DiscussionAppliedPersonas;
  readonly assistants?: DiscussionAssistantsMap;
  readonly activeIds: ReadonlySet<string>;
  readonly turns: readonly DiscussionTurn[];
  readonly running: boolean;
  readonly hasConclusion: boolean;
  readonly t: TFunction;
}): DiscussionParticipantCardItem {
  const { role, model, t } = input;
  const isModerator = role === 'moderator';
  const displayName = resolveLegacyRoleDisplayName(role, t, input.appliedPersonas);
  const isSpeaking = input.running && input.activeIds.has(role);
  const lastTurn = input.turns.filter((turn) => turn.role === role).at(-1);
  const appliedPersonaLabel = resolveAppliedPersonaName(role, input.appliedPersonas);
  return {
    id: role,
    filterId: role,
    legacyRole: role,
    testId: isModerator ? 'discussion-arena-moderator-rostrum' : `discussion-wing-${role}`,
    displayName,
    monogram: extractMonogram(displayName, t),
    isModerator,
    modelId: model.id,
    modelDisplayName: model.displayName,
    provider: model.provider,
    effect: input.effect,
    isSpeaking,
    statusText: buildParticipantStatusText({
      isSpeaking,
      runningScouts: 0,
      lastTurn,
      isModerator,
      hasConclusion: input.hasConclusion,
      running: input.running,
      t,
    }),
    assistantCount: resolveLegacyAssistantCount(role, input.assistants),
    assistantRunningCount: 0,
    assistantBadgeRole: resolveAssistantBadgeRole(role),
    ...resolvePersonaBadgeFields(appliedPersonaLabel, role),
    latestTurnSeq: lastTurn?.turnSeq ?? null,
  };
}

export function buildDiscussionParticipantCards(input: {
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly activeSteps: readonly DiscussionActiveStep[];
  readonly turns: readonly DiscussionTurn[];
  readonly running: boolean;
  readonly hasConclusion: boolean;
  readonly t: TFunction;
}): readonly DiscussionParticipantCardItem[] {
  const spec = input.multiparty?.spec ?? null;
  const receipts = input.multiparty?.assistantReceipts ?? [];
  const activeIds = new Set(input.activeSteps.map((step) => step.participantId ?? step.role));

  if (spec !== null && spec.participants.length > 0) {
    const ordered = [
      ...spec.participants.filter((seat) => seat.role === 'moderator'),
      ...spec.participants.filter((seat) => seat.role !== 'moderator'),
    ];
    let debaterIdx = 0;
    return ordered.map((seat) => {
      const legacyRole: DiscussionParticipantRole | null =
        seat.role === 'moderator' ? 'moderator' : debaterIdx === 0 ? 'a' : debaterIdx === 1 ? 'b' : null;
      if (seat.role !== 'moderator') {
        debaterIdx += 1;
      }
      return buildSpecParticipantCard({
        seat,
        legacyRole,
        ...(input.appliedPersonas !== undefined ? { appliedPersonas: input.appliedPersonas } : {}),
        receipts,
        activeIds,
        turns: input.turns,
        running: input.running,
        hasConclusion: input.hasConclusion,
        t: input.t,
      });
    });
  }

  const legacyRoles: readonly DiscussionParticipantRole[] = ['moderator', 'a', 'b'];
  return legacyRoles.map((role) =>
    buildLegacyParticipantCard({
      role,
      model: input.models[role],
      effect: input.effects[role],
      ...(input.appliedPersonas !== undefined ? { appliedPersonas: input.appliedPersonas } : {}),
      ...(input.assistants !== undefined ? { assistants: input.assistants } : {}),
      activeIds,
      turns: input.turns,
      running: input.running,
      hasConclusion: input.hasConclusion,
      t: input.t,
    }),
  );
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
  const rawBody =
    turn.proseText !== undefined && turn.proseText !== null && turn.proseText.trim().length > 0
      ? turn.proseText
      : turn.text;
  const cleanFullText = cleanTurnBodyText(rawBody);
  const headline = extractHeadlineFromCleanText(cleanFullText, `${speakerName} · ${roleTag}`);
  const { excerpt, isTruncated } = buildExcerptText(cleanFullText);
  const summaryLine = headline.length > 36 ? `${headline.slice(0, 36).trim()}…` : headline;
  const quotedContext = extractQuotedContextLine(cleanFullText);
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

export function formatParticipantDisplayNameById(
  participantId: string,
  spec: DiscussionSpec | null | undefined,
  t: TFunction,
): string {
  const seat = spec?.participants.find((item) => item.participantId === participantId);
  if (seat !== undefined) {
    return seat.personaSnapshot?.displayName ?? seat.displayName;
  }
  if (participantId === 'moderator' || participantId === 'a' || participantId === 'b') {
    return t(`discussionArena.presentation.${LEGACY_ROLE_NAME_KEYS[participantId]}`);
  }
  return participantId;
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

export function collectPendingQuestionCards(input: {
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly turns: readonly DiscussionTurn[];
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly t: TFunction;
}): readonly DiscussionPendingQuestionCard[] {
  const spec = input.multiparty?.spec;
  const awaitingLabel = input.t('discussionArena.presentation.questionAwaiting');
  const unresolved = (input.multiparty?.outcomeAxes?.unresolvedQuestions ?? []).filter(
    (item) => item.status !== 'answered',
  );
  if (unresolved.length > 0) {
    return unresolved.map((item, idx) => {
      const linkedIssue = input.multiparty?.issues?.find((iss) => iss.issueId === item.issueId);
      const sourceTurnSeq = linkedIssue?.sourceTurnSeqs.at(-1) ?? null;
      const sourceTurn =
        sourceTurnSeq !== null
          ? input.turns.find((turn) => turn.turnSeq === sourceTurnSeq)
          : undefined;
      const status = item.status === 'unanswered' ? awaitingLabel : formatQuestionStatusLabel(item.status);
      return {
        id: item.questionId,
        badgeLabel: input.t('discussionArena.presentation.questionBadge', { index: idx + 1, status }),
        question: item.question,
        askerLabel:
          sourceTurn !== undefined
            ? resolveTurnSpeakerName(sourceTurn, spec, input.appliedPersonas, input.t)
            : null,
        responderLabel: formatParticipantDisplayNameById(item.participantId, spec, input.t),
        reaskCount: item.reaskCount,
        sourceTurnSeq,
        statusLabel: formatQuestionStatusLabel(item.status),
      };
    });
  }

  const latestPlan: DiscussionPhasePlan | undefined = input.multiparty?.phasePlans?.at(-1);
  if (latestPlan === undefined) {
    return [];
  }
  return latestPlan.assignments
    .filter((assignment) => assignment.question.trim().length > 0)
    .map((assignment, idx) => {
      const sourceTurn =
        assignment.sourceTurnSeq !== null
          ? input.turns.find((turn) => turn.turnSeq === assignment.sourceTurnSeq)
          : undefined;
      return {
        id: `${latestPlan.planId}-${assignment.participantId}-${String(idx)}`,
        badgeLabel: input.t('discussionArena.presentation.questionBadge', { index: idx + 1, status: awaitingLabel }),
        question: assignment.question,
        askerLabel:
          sourceTurn !== undefined
            ? resolveTurnSpeakerName(sourceTurn, spec, input.appliedPersonas, input.t)
            : input.t('discussionArena.presentation.moderator'),
        responderLabel: formatParticipantDisplayNameById(assignment.participantId, spec, input.t),
        reaskCount: 0,
        sourceTurnSeq: assignment.sourceTurnSeq,
        statusLabel: awaitingLabel,
      };
    });
}
