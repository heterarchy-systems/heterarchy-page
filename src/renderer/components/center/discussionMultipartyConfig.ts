import type {
  DiscussionAppliedPersonas,
  DiscussionAssistantReceipt,
  DiscussionAssistantRunStatus,
  DiscussionBudgetState,
  DiscussionEvidenceRelation,
  DiscussionEvidenceStatus,
  DiscussionFinalStance,
  DiscussionInputBaseline,
  DiscussionInterventionKind,
  DiscussionInterventionLifecycle,
  DiscussionInterventionReceipt,
  DiscussionIssue,
  DiscussionIssueCategory,
  DiscussionIssueConsensusGrade,
  DiscussionIssueStatus,
  DiscussionMechanicalEvidenceStatus,
  DiscussionMultipartySessionFields,
  DiscussionOutcomeAxes,
  DiscussionParticipantFailure,
  DiscussionParticipantSpec,
  DiscussionParticipantSpecInput,
  DiscussionPhaseKind,
  DiscussionPhasePlan,
  DiscussionQuestionStatus,
  DiscussionReferenceScopeInput,
  DiscussionResolutionDraft,
  DiscussionSessionResponse,
  DiscussionSpec,
  DiscussionStanceKind,
  ModeratorSystemPromptItem,
} from '../../api/types';
import {
  canonicalizeBenchmarkModelId,
  getModelCatalogSnapshot,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
} from '../../config/modelCatalog';
import { i18n } from '../../i18n';
import { clampModelEffect } from './orchestrationPromptBuilders';
import {
  createDefaultDiscussionAssistants,
  toWireSeatAssistantFields,
  type DiscussionAssistantCount,
  type DiscussionSeatAssistantConfig,
} from './discussionAssistantConfig';
import type { enDiscussionRoom } from '../../i18n/resources/en/discussionRoom';

export interface DiscussionRosterDebaterDraft {
  readonly participantId: string;
  readonly displayName: string;
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
  readonly profileId?: string | null | undefined;
  readonly personaId: string | null;
  readonly attachedSkills: readonly string[];
  readonly assistantCount: DiscussionAssistantCount;
  readonly assistant: DiscussionSeatAssistantConfig;
}

export const BUILTIN_MODERATOR_PROMPT_FALLBACKS: readonly ModeratorSystemPromptItem[] = [
  {
    promptId: 'inquiry',
    displayName: '탐구·설명 규약',
    description: '사실·가정·경쟁 인과 설명을 구분하고 반증 질문을 배정합니다.',
    protocolKind: 'inquiry',
    instructions: '사실과 가정을 분리하고 경쟁 인과 설명에 대해 반증 질문을 배정한다.',
    builtIn: true,
    sha256: 'builtin-inquiry',
    updatedAtMs: 0,
  },
  {
    promptId: 'comparison',
    displayName: '대안 비교 규약',
    description: '평가 기준을 정리하고 대안별 장단점·전환 조건을 교차 검증합니다.',
    protocolKind: 'comparison',
    instructions: '평가 기준을 명확히 하고 대안별 장단점과 전환 조건을 교차 검증한다.',
    builtIn: true,
    sha256: 'builtin-comparison',
    updatedAtMs: 0,
  },
  {
    promptId: 'ideation',
    displayName: '아이디어 발산·수렴 규약',
    description: '독립 아이디어를 폭넓게 수집한 뒤 기준별 평가·압축으로 유력 선택지를 추립니다.',
    protocolKind: 'ideation',
    instructions: '독립 아이디어를 수집한 뒤 명확한 기준으로 평가하고 유력 선택지를 수렴한다.',
    builtIn: true,
    sha256: 'builtin-ideation',
    updatedAtMs: 0,
  },
];

export function createExtraDebaterSeat(
  index1Based: number,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): DiscussionRosterDebaterDraft {
  const fallbackPool = catalog.models.length > 0 ? catalog.models : [catalog.defaultModel];
  const model = fallbackPool[(index1Based - 1) % fallbackPool.length] ?? catalog.defaultModel;
  const defaultAssistant = createDefaultDiscussionAssistants(undefined, catalog).a;
  return {
    participantId: `seat-${String(index1Based)}`,
    displayName: `참가자 ${String(index1Based)}`,
    model,
    effect: model.defaultEffect,
    profileId: null,
    personaId: null,
    attachedSkills: [],
    assistantCount: 0,
    assistant: defaultAssistant,
  };
}

export function buildUnifiedParticipantsInput(input: {
  readonly moderatorModel: BenchmarkModelSpec;
  readonly moderatorEffect: string;
  readonly moderatorPersonaId: string | null;
  readonly moderatorSystemPromptId: string | null;
  readonly moderatorSkills: readonly string[];
  readonly seatAModel: BenchmarkModelSpec;
  readonly seatAEffect: string;
  readonly seatAPersonaId: string | null;
  readonly seatASkills?: readonly string[] | undefined;
  readonly seatAAssistant: DiscussionSeatAssistantConfig;
  readonly seatBModel: BenchmarkModelSpec;
  readonly seatBEffect: string;
  readonly seatBPersonaId: string | null;
  readonly seatBSkills?: readonly string[] | undefined;
  readonly seatBAssistant: DiscussionSeatAssistantConfig;
  readonly extraDebaters: readonly DiscussionRosterDebaterDraft[];
  readonly roomReferenceScope?: DiscussionReferenceScopeInput | null | undefined;
}): readonly DiscussionParticipantSpecInput[] {
  const seatAAssistantWire = toWireSeatAssistantFields('a', input.seatAAssistant);
  const seatBAssistantWire = toWireSeatAssistantFields('b', input.seatBAssistant);
  const debaterA: DiscussionParticipantSpecInput = {
    participantId: 'seat-1',
    displayName: '참가자 1 (A)',
    role: 'debater',
    provider: input.seatAModel.provider,
    modelId: canonicalizeBenchmarkModelId(input.seatAModel.id),
    effect: clampModelEffect(input.seatAModel, input.seatAEffect),
    personaId: input.seatAPersonaId,
    moderatorSystemPromptId: null,
    attachedSkills: input.seatASkills ?? [],
    assistantCount: seatAAssistantWire.assistantCount,
    assistant: seatAAssistantWire.assistant,
  };
  const debaterB: DiscussionParticipantSpecInput = {
    participantId: 'seat-2',
    displayName: '참가자 2 (B)',
    role: 'debater',
    provider: input.seatBModel.provider,
    modelId: canonicalizeBenchmarkModelId(input.seatBModel.id),
    effect: clampModelEffect(input.seatBModel, input.seatBEffect),
    personaId: input.seatBPersonaId,
    moderatorSystemPromptId: null,
    attachedSkills: input.seatBSkills ?? [],
    assistantCount: seatBAssistantWire.assistantCount,
    assistant: seatBAssistantWire.assistant,
  };
  const extras: DiscussionParticipantSpecInput[] = input.extraDebaters.map((seat) => {
    const wireAsst = toWireSeatAssistantFields('a', {
      ...seat.assistant,
      count: seat.assistantCount,
    });
    return {
      participantId: seat.participantId,
      displayName: seat.displayName.trim().length > 0 ? seat.displayName.trim() : seat.participantId,
      role: 'debater',
      provider: seat.model.provider,
      modelId: canonicalizeBenchmarkModelId(seat.model.id),
      effect: clampModelEffect(seat.model, seat.effect),
      personaId: seat.personaId,
      moderatorSystemPromptId: null,
      attachedSkills: seat.attachedSkills,
      assistantCount: wireAsst.assistantCount,
      assistant: wireAsst.assistant,
    };
  });
  const moderator: DiscussionParticipantSpecInput = {
    participantId: 'moderator',
    displayName: '중재자',
    role: 'moderator',
    provider: input.moderatorModel.provider,
    modelId: canonicalizeBenchmarkModelId(input.moderatorModel.id),
    effect: clampModelEffect(input.moderatorModel, input.moderatorEffect),
    personaId: input.moderatorPersonaId,
    moderatorSystemPromptId: input.moderatorSystemPromptId,
    attachedSkills: input.moderatorSkills,
    referenceScope: input.roomReferenceScope ?? null,
    assistantCount: 0,
    assistant: null,
  };
  return [debaterA, debaterB, ...extras, moderator];
}

export function extractDiscussionMultipartyFields(
  source: DiscussionMultipartySessionFields,
): DiscussionMultipartySessionFields {
  return {
    ...(source.round1Mode !== undefined ? { round1Mode: source.round1Mode } : {}),
    ...(source.specRevision !== undefined ? { specRevision: source.specRevision } : {}),
    ...(source.spec !== undefined ? { spec: source.spec } : {}),
    ...(source.currentPhase !== undefined ? { currentPhase: source.currentPhase } : {}),
    ...(source.currentBaseline !== undefined ? { currentBaseline: source.currentBaseline } : {}),
    ...(source.budget !== undefined ? { budget: source.budget } : {}),
    ...(source.issues !== undefined ? { issues: source.issues } : {}),
    ...(source.phasePlans !== undefined ? { phasePlans: source.phasePlans } : {}),
    ...(source.resolutionDrafts !== undefined ? { resolutionDrafts: source.resolutionDrafts } : {}),
    ...(source.finalStances !== undefined ? { finalStances: source.finalStances } : {}),
    ...(source.outcomeAxes !== undefined ? { outcomeAxes: source.outcomeAxes } : {}),
    ...(source.pauseReason !== undefined ? { pauseReason: source.pauseReason } : {}),
    ...(source.participantFailures !== undefined
      ? { participantFailures: source.participantFailures }
      : {}),
    ...(source.assistantReceipts !== undefined
      ? { assistantReceipts: source.assistantReceipts }
      : {}),
    ...(source.turnAttributions !== undefined ? { turnAttributions: source.turnAttributions } : {}),
    ...(source.stepAttributions !== undefined ? { stepAttributions: source.stepAttributions } : {}),
    ...(source.epochArchives !== undefined ? { epochArchives: source.epochArchives } : {}),
  };
}

export function findParticipantInSpec(
  spec: DiscussionSpec | null | undefined,
  participantId: string | null | undefined,
): DiscussionParticipantSpec | null {
  if (spec === null || spec === undefined || participantId === null || participantId === undefined) {
    return null;
  }
  return spec.participants.find((seat) => seat.participantId === participantId) ?? null;
}

export function formatPhaseKindLabel(phase: DiscussionPhaseKind | null | undefined): string {
  switch (phase) {
    case 'phase_0_setup':
      return i18n.t('discussionRoom.phase.setup');
    case 'phase_1_opening':
      return i18n.t('discussionRoom.phase.opening');
    case 'phase_2_issue_structuring':
      return i18n.t('discussionRoom.phase.issueStructuring');
    case 'phase_3_cross_review':
      return i18n.t('discussionRoom.phase.crossReview');
    case 'phase_3_5_resolution_draft':
      return i18n.t('discussionRoom.phase.resolutionDraft');
    case 'phase_4_final_stance':
      return i18n.t('discussionRoom.phase.finalStance');
    case 'phase_5_synthesis':
      return i18n.t('discussionRoom.phase.synthesis');
    default:
      return i18n.t('discussionRoom.phase.waiting');
  }
}

export function formatStanceLabel(stance: DiscussionStanceKind): string {
  switch (stance) {
    case 'support':
      return i18n.t('discussionRoom.stance.support');
    case 'conditional_support':
      return i18n.t('discussionRoom.stance.conditionalSupport');
    case 'oppose':
      return i18n.t('discussionRoom.stance.oppose');
    case 'abstain':
      return i18n.t('discussionRoom.stance.abstain');
    case 'no_response':
      return i18n.t('discussionRoom.stance.noResponse');
  }
}

export function formatConsensusGradeLabel(grade: DiscussionIssueConsensusGrade): string {
  switch (grade) {
    case 'unanimous_consensus':
      return i18n.t('discussionRoom.consensus.unanimous');
    case 'conditional_convergence':
      return i18n.t('discussionRoom.consensus.conditional');
    case 'remaining_disagreement':
      return i18n.t('discussionRoom.consensus.remaining');
    case 'moderator_synthesis':
      return i18n.t('discussionRoom.consensus.moderatorSynthesis');
    case 'insufficient_evidence':
      return i18n.t('discussionRoom.consensus.insufficientEvidence');
  }
}

export function formatEvidenceStatusLabel(status: DiscussionEvidenceStatus): string {
  switch (status) {
    case 'source_verified':
      return i18n.t('discussionRoom.evidence.sourceVerified');
    case 'attachment_cited':
      return i18n.t('discussionRoom.evidence.attachmentCited');
    case 'claim_compared':
      return i18n.t('discussionRoom.evidence.claimCompared');
    case 'numeric_checked':
      return i18n.t('discussionRoom.evidence.numericChecked');
    case 'unverified':
      return i18n.t('discussionRoom.evidence.unverified');
    case 'not_applicable_value':
      return i18n.t('discussionRoom.evidence.notApplicable');
  }
}

export function formatMechanicalEvidenceStatusLabel(
  status: DiscussionMechanicalEvidenceStatus,
): string {
  switch (status) {
    case 'local_hash_verified':
      return i18n.t('discussionRoom.mechanical.localHashVerified');
    case 'reference_valid':
      return i18n.t('discussionRoom.mechanical.referenceValid');
    case 'unverified_claim':
      return i18n.t('discussionRoom.mechanical.unverifiedClaim');
    case 'fetch_or_match_failed':
      return i18n.t('discussionRoom.mechanical.fetchFailed');
  }
}

export function formatEvidenceRelationLabel(relation: DiscussionEvidenceRelation | null): string {
  switch (relation) {
    case 'supports':
      return i18n.t('discussionRoom.relation.supports');
    case 'contradicts':
      return i18n.t('discussionRoom.relation.contradicts');
    case 'insufficient':
      return i18n.t('discussionRoom.relation.insufficient');
    case null:
      return i18n.t('discussionRoom.relation.unrated');
  }
}

export function formatQuestionStatusLabel(status: DiscussionQuestionStatus): string {
  switch (status) {
    case 'answered':
      return i18n.t('discussionRoom.question.answered');
    case 'partial':
      return i18n.t('discussionRoom.question.partial');
    case 'unanswered':
      return i18n.t('discussionRoom.question.unanswered');
  }
}

export function formatAssistantRunStatusLabel(status: DiscussionAssistantRunStatus): string {
  switch (status) {
    case 'running':
      return i18n.t('discussionRoom.assistantStatus.running');
    case 'completed':
      return i18n.t('discussionRoom.assistantStatus.completed');
    case 'skipped':
      return i18n.t('discussionRoom.assistantStatus.skipped');
    case 'failed':
      return i18n.t('discussionRoom.assistantStatus.failed');
    case 'cancelled':
      return i18n.t('discussionRoom.assistantStatus.cancelled');
  }
}

type AssistantReasonKey = keyof typeof enDiscussionRoom.assistantReason;

/** Gateway reason codes mapped to `discussionRoom.assistantReason.*` keys. */
const ASSISTANT_REASON_KEYS: Readonly<Record<string, AssistantReasonKey>> = {
  budget_protected: 'budgetProtected',
  budget_exhausted: 'budgetProtected',
  closing_reserve_protected: 'budgetProtected',
  insufficient_general_budget: 'budgetProtected',
  optional_budget_exhausted: 'budgetProtected',
  no_questions_assigned: 'noQuestions',
  moderator_forbidden: 'moderatorSolo',
  moderator_solo_locked: 'moderatorSolo',
  capability_denied: 'permissionLimited',
  unsupported_capability: 'permissionLimited',
  scope_denied: 'scopeLimited',
  non_debater_owner: 'moderatorExcluded',
  permission_denied: 'permissionLimited',
  read_only_unverified: 'permissionLimited',
  sandbox_unavailable: 'permissionLimited',
  workspace_scope_denied: 'permissionLimited',
  forbidden_locator: 'permissionLimited',
  agy_arbitrary_url_disabled: 'externalUrlDisabled',
  timeout: 'timeout',
  assistant_timeout: 'timeout',
  deadline_exceeded: 'timeout',
  cancelled: 'userStopped',
  user_stopped: 'userStopped',
  run_cancelled: 'userStopped',
  aborted: 'userStopped',
  backend_restarted: 'backendRestarted',
  stale_fence: 'staleFence',
  stale_fence_or_input_mismatch: 'staleFence',
  empty_reply: 'emptyReply',
  no_dispatch_observed: 'noDispatch',
  cli_failed: 'executionError',
  cli_execution_failed: 'executionError',
  quota_exhausted: 'quotaExhausted',
  provider_quota_exhausted: 'quotaExhausted',
};

export function formatAssistantReasonCodeLabel(reasonCode: string | null | undefined): string | null {
  if (reasonCode === null || reasonCode === undefined) {
    return null;
  }
  const trimmed = reasonCode.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const direct = ASSISTANT_REASON_KEYS[trimmed];
  if (direct !== undefined) {
    return i18n.t(`discussionRoom.assistantReason.${direct}`);
  }
  if (trimmed.startsWith('unknown_outcome_after_probe')) {
    return i18n.t('discussionRoom.assistantReason.unknownOutcome');
  }
  return trimmed;
}

export type SeatAssistantDisplayKind = DiscussionAssistantRunStatus | 'waiting';

export interface SeatAssistantStatusSummary {
  readonly kind: SeatAssistantDisplayKind;
  readonly statusLabel: string;
  readonly badgeText: string;
  readonly reasonLabel: string | null;
  readonly tooltip: string;
  readonly receiptCount: number;
}

function pickLatestStepReceipts(
  receipts: readonly DiscussionAssistantReceipt[],
): readonly DiscussionAssistantReceipt[] {
  let latest = receipts[0];
  for (const item of receipts) {
    if (latest === undefined || item.updatedAtMs >= latest.updatedAtMs) {
      latest = item;
    }
  }
  if (latest === undefined) {
    return [];
  }
  return receipts.filter((item) => item.stepId === latest.stepId);
}

function findPrimaryReasonLabel(
  receipts: readonly DiscussionAssistantReceipt[],
  preferredStatus: DiscussionAssistantRunStatus,
): string | null {
  for (const item of receipts) {
    if (item.status === preferredStatus && item.reasonCode !== null) {
      return formatAssistantReasonCodeLabel(item.reasonCode);
    }
  }
  for (const item of receipts) {
    if (item.reasonCode !== null) {
      return formatAssistantReasonCodeLabel(item.reasonCode);
    }
  }
  return null;
}

function resolveSeatAssistantKind(counts: {
  readonly running: number;
  readonly failed: number;
  readonly cancelled: number;
  readonly completed: number;
}): DiscussionAssistantRunStatus {
  if (counts.running > 0) return 'running';
  if (counts.failed > 0) return 'failed';
  if (counts.cancelled > 0) return 'cancelled';
  if (counts.completed > 0) return 'completed';
  return 'skipped';
}

function formatSeatAssistantBadgeText(input: {
  readonly kind: DiscussionAssistantRunStatus;
  readonly statusLabel: string;
  readonly reasonLabel: string | null;
  readonly completed: number;
  readonly skipped: number;
  readonly scopeLength: number;
  readonly total: number;
}): string {
  if (input.kind === 'completed' && input.skipped > 0) {
    return i18n.t('discussionRoom.seatAssistant.completedSkipped', {
      completed: String(input.completed),
      skipped: String(input.skipped),
    });
  }
  if (input.reasonLabel !== null && input.kind !== 'completed') {
    return `${input.statusLabel} · ${input.reasonLabel}`;
  }
  if (input.total > 1) {
    const shown = input.completed > 0 ? input.completed : input.scopeLength;
    return `${input.statusLabel} ${String(shown)}/${String(input.total)}`;
  }
  return input.statusLabel;
}

export function summarizeSeatAssistantStatus(
  assistantCount: number,
  seatReceipts: readonly DiscussionAssistantReceipt[],
): SeatAssistantStatusSummary | null {
  if (assistantCount <= 0 && seatReceipts.length === 0) {
    return null;
  }
  if (seatReceipts.length === 0) {
    return {
      kind: 'waiting',
      statusLabel: i18n.t('discussionRoom.assistantStatus.waiting'),
      badgeText: i18n.t('discussionRoom.seatAssistant.waitingBadge', { total: String(assistantCount) }),
      reasonLabel: null,
      tooltip: i18n.t('discussionRoom.seatAssistant.waitingTooltip', { count: assistantCount }),
      receiptCount: 0,
    };
  }
  const runningReceipts = seatReceipts.filter((item) => item.status === 'running');
  const scope = runningReceipts.length > 0 ? runningReceipts : pickLatestStepReceipts(seatReceipts);
  const completed = scope.filter((item) => item.status === 'completed').length;
  const skipped = scope.filter((item) => item.status === 'skipped').length;
  const failed = scope.filter((item) => item.status === 'failed').length;
  const cancelled = scope.filter((item) => item.status === 'cancelled').length;
  const total = Math.max(scope.length, scope[0]?.assistantTotal ?? scope.length);
  const kind = resolveSeatAssistantKind({
    running: runningReceipts.length,
    failed,
    cancelled,
    completed,
  });
  const statusLabel = formatAssistantRunStatusLabel(kind);
  const reasonLabel = findPrimaryReasonLabel(scope, kind);
  const badgeText = formatSeatAssistantBadgeText({
    kind,
    statusLabel,
    reasonLabel,
    completed,
    skipped,
    scopeLength: scope.length,
    total,
  });
  const modelId = scope[0]?.modelId ?? '';
  const tooltipParts = [
    i18n.t('discussionRoom.seatAssistant.tooltipStatus', { status: statusLabel }),
    ...(reasonLabel !== null ? [i18n.t('discussionRoom.reasonLine', { reason: reasonLabel })] : []),
    ...(modelId.length > 0 ? [i18n.t('discussionRoom.seatAssistant.tooltipModel', { model: modelId })] : []),
    i18n.t('discussionRoom.seatAssistant.tooltipReceipts', { count: seatReceipts.length }),
  ];
  return {
    kind,
    statusLabel,
    badgeText,
    reasonLabel,
    tooltip: tooltipParts.join(' · '),
    receiptCount: seatReceipts.length,
  };
}

export function formatIssueCategoryLabel(category: DiscussionIssueCategory): string {
  switch (category) {
    case 'fact_conflict':
      return i18n.t('discussionRoom.issueCategory.factConflict');
    case 'causal_model_diff':
      return i18n.t('discussionRoom.issueCategory.causalModelDiff');
    case 'assumption_scope_diff':
      return i18n.t('discussionRoom.issueCategory.assumptionScopeDiff');
    case 'value_criteria_diff':
      return i18n.t('discussionRoom.issueCategory.valueCriteriaDiff');
    case 'missing_evidence':
      return i18n.t('discussionRoom.issueCategory.missingEvidence');
  }
}

export function formatIssueStatusLabel(status: DiscussionIssueStatus): string {
  switch (status) {
    case 'active':
      return i18n.t('discussionRoom.issueStatus.active');
    case 'backlog':
      return i18n.t('discussionRoom.issueStatus.backlog');
    case 'resolved':
      return i18n.t('discussionRoom.issueStatus.resolved');
    case 'deferred':
      return i18n.t('discussionRoom.issueStatus.deferred');
    case 'unresolved':
      return i18n.t('discussionRoom.issueStatus.unresolved');
  }
}

function appendOutcomeReceiptsExportLines(
  lines: string[],
  outcomeAxes: DiscussionOutcomeAxes,
): void {
  const receipts = outcomeAxes.evidenceReceipts ?? [];
  if (receipts.length > 0) {
    lines.push('');
    lines.push(`### ${i18n.t('discussionRoom.export.evidenceReceiptsHeading')}`);
    for (const receipt of receipts) {
      const mechanical = formatMechanicalEvidenceStatusLabel(receipt.mechanicalStatus);
      const relation = formatEvidenceRelationLabel(receipt.modelRelation);
      const reasonPart =
        receipt.reasonCode !== null ? ` · ${i18n.t('discussionRoom.reasonLine', { reason: receipt.reasonCode })}` : '';
      const checkPart = i18n.t('discussionRoom.export.receiptLine', { mechanical, relation });
      lines.push(`- \`${receipt.sourceId}\` (\`${receipt.locator}\`): ${checkPart}${reasonPart}`);
    }
  }
  const questions = outcomeAxes.unresolvedQuestions ?? [];
  if (questions.length > 0) {
    lines.push('');
    lines.push(`### ${i18n.t('discussionRoom.export.unresolvedQuestionsHeading')}`);
    for (const item of questions) {
      const reasonPart =
        item.reasonCode !== null ? ` · ${i18n.t('discussionRoom.reasonLine', { reason: item.reasonCode })}` : '';
      const reask = i18n.t('discussionRoom.export.reaskCount', { count: item.reaskCount });
      lines.push(
        `- \`${item.issueId}\` · \`${item.participantId}\` [${formatQuestionStatusLabel(item.status)}, ${reask}${reasonPart}]: ${item.question}`,
      );
    }
  }
}

function appendRedactedAssistantReceiptExportLines(
  lines: string[],
  assistantReceipts: readonly DiscussionAssistantReceipt[] | undefined,
): void {
  if (assistantReceipts === undefined || assistantReceipts.length === 0) {
    return;
  }
  lines.push('');
  lines.push(`### ${i18n.t('discussionRoom.export.assistantReceiptsHeading')}`);
  for (const receipt of assistantReceipts) {
    const statusLabel = formatAssistantRunStatusLabel(receipt.status);
    const reasonLabel = formatAssistantReasonCodeLabel(receipt.reasonCode);
    const reasonPart = reasonLabel !== null ? ` · ${reasonLabel}` : '';
    const latencyPart =
      receipt.latencyMs !== null ? ` · ${String(receipt.latencyMs)}ms` : '';
    lines.push(
      `- \`${receipt.participantId}\` (${receipt.phaseId}, #${String(receipt.assistantIndex)}/${String(receipt.assistantTotal)}): ${statusLabel}${reasonPart} · ${receipt.modelId}${latencyPart}`,
    );
  }
}

export function formatMultipartyExportMetadataLines(input: {
  readonly spec?: DiscussionSpec | null | undefined;
  readonly currentBaseline?: DiscussionInputBaseline | null | undefined;
  readonly outcomeAxes?: DiscussionOutcomeAxes | null | undefined;
  readonly resolutionDrafts?: readonly DiscussionResolutionDraft[] | undefined;
  readonly participantFailures?: readonly DiscussionParticipantFailure[] | undefined;
  readonly assistantReceipts?: readonly DiscussionAssistantReceipt[] | undefined;
}): readonly string[] {
  const lines: string[] = [];
  if (input.spec != null) {
    lines.push(
      `- **DiscussionSpec**: rev ${String(input.spec.specRevision)} · sha256 \`${input.spec.specSha256.slice(0, 12)}\` · ${i18n.t('discussionRoom.header.protocol')} \`${input.spec.protocolId}\``,
    );
    if (input.spec.moderatorSystemPrompt !== null) {
      lines.push(
        `- **${i18n.t('discussionRoom.export.moderatorPrompt')}**: ${input.spec.moderatorSystemPrompt.displayName} (\`${input.spec.moderatorSystemPrompt.sha256.slice(0, 12)}\`)`,
      );
    }
    for (const seat of input.spec.participants) {
      const personaPart =
        seat.personaSnapshot !== null
          ? ` · ${i18n.t('discussionRoom.export.persona')} ${seat.personaSnapshot.displayName} (\`${seat.personaSnapshot.sha256.slice(0, 12)}\`)`
          : '';
      const historyPart =
        seat.modelHistory.length > 1
          ? ` · ${i18n.t('discussionRoom.export.modelHistory', { count: seat.modelHistory.length })}`
          : '';
      lines.push(
        `- **${seat.displayName} (\`${seat.participantId}\`)**: ${seat.modelId} (${seat.effect})${personaPart}${historyPart}`,
      );
    }
  }
  if (input.currentBaseline != null) {
    lines.push(
      `- **${i18n.t('discussionRoom.export.inputBaseline')}**: \`${input.currentBaseline.baselineId}\` · ${i18n.t(
        input.currentBaseline.isolatedCwd
          ? 'discussionRoom.export.isolatedCwd'
          : 'discussionRoom.export.readOnlyProject',
      )}`,
    );
  }
  if (input.outcomeAxes != null) {
    lines.push('');
    lines.push(`## ${i18n.t('discussionRoom.export.outcomeHeading')}`);
    lines.push('');
    lines.push(`- **${i18n.t('discussionRoom.export.terminationReason')}**: ${input.outcomeAxes.terminationAxis}`);
    lines.push(
      `- **${i18n.t('discussionRoom.export.participation')}**: ${i18n.t(
        input.outcomeAxes.participationCompleteness.complete
          ? 'discussionRoom.export.participationComplete'
          : 'discussionRoom.export.participationPartial',
      )} (${String(input.outcomeAxes.participationCompleteness.requiredCompleted)}/${String(input.outcomeAxes.participationCompleteness.requiredTotal)})`,
    );
    lines.push(`- **${i18n.t('discussionRoom.export.evidenceStatus')}**: ${formatEvidenceStatusLabel(input.outcomeAxes.evidenceStatus)}`);
    for (const miss of input.outcomeAxes.participationCompleteness.missing) {
      lines.push(`  - ${i18n.t('discussionRoom.export.missing')}: \`${miss.participantId}\` (${miss.phaseId}) — ${miss.reason}`);
    }
    for (const issue of input.outcomeAxes.issueOutcomes) {
      const modifiedBadge = issue.modifiedFromDraft
        ? ` [${i18n.t('discussionRoom.export.modifiedFromDraft')}]`
        : '';
      lines.push(
        `- **${i18n.t('discussionRoom.export.issue')} \`${issue.issueId}\` (rev ${String(issue.draftRevision)})**: ${formatConsensusGradeLabel(issue.grade)}${modifiedBadge} — ${issue.summary}`,
      );
      for (const stance of issue.stances) {
        const note = stance.conditionOrReason !== null ? ` (${stance.conditionOrReason})` : '';
        lines.push(`  - \`${stance.participantId}\`: ${formatStanceLabel(stance.stance)}${note}`);
      }
    }
    appendOutcomeReceiptsExportLines(lines, input.outcomeAxes);
  }
  appendRedactedAssistantReceiptExportLines(lines, input.assistantReceipts);
  if (input.participantFailures !== undefined && input.participantFailures.length > 0) {
    lines.push('');
    lines.push(`### ${i18n.t('discussionRoom.export.failuresHeading')}`);
    for (const failure of input.participantFailures) {
      lines.push(`- \`${failure.participantId}\` (${failure.reasonCode}): ${failure.message}`);
    }
  }
  return lines;
}

export function filterArenaTurnsBySelection<
  T extends {
    readonly role: string;
    readonly participantId?: string | undefined;
    readonly phaseId?: string | null | undefined;
  },
>(
  turns: readonly T[],
  participantFilter: string,
  phaseFilter: string,
): readonly T[] {
  return turns.filter((turn) => {
    const hasParticipantId =
      turn.participantId !== undefined && turn.participantId.trim().length > 0;
    const participantOk =
      participantFilter === 'all' ||
      (hasParticipantId
        ? turn.participantId === participantFilter
        : turn.role === participantFilter);
    const phaseOk = phaseFilter === 'all' || turn.phaseId === phaseFilter;
    return participantOk && phaseOk;
  });
}

function readAppliedPersonaDisplayNameByRole(
  role: string,
  appliedPersonas: DiscussionAppliedPersonas | null | undefined,
): string | null {
  if (appliedPersonas == null) {
    return null;
  }
  switch (role) {
    case 'a':
      return appliedPersonas.a?.displayName ?? null;
    case 'b':
      return appliedPersonas.b?.displayName ?? null;
    case 'c':
      return appliedPersonas.c?.displayName ?? null;
    case 'd':
      return appliedPersonas.d?.displayName ?? null;
    case 'e':
      return appliedPersonas.e?.displayName ?? null;
    case 'moderator':
      return appliedPersonas.moderator?.displayName ?? null;
    default:
      return null;
  }
}

export function resolveTurnPersonaDisplayName(
  turn: {
    readonly role: string;
    readonly participantId?: string | undefined;
  },
  spec: DiscussionSpec | null | undefined,
  appliedPersonas: DiscussionAppliedPersonas | null | undefined,
): string | null {
  const pid = turn.participantId?.trim() ?? '';
  if (pid.length > 0 && spec != null) {
    return findParticipantInSpec(spec, pid)?.personaSnapshot?.displayName ?? null;
  }
  return readAppliedPersonaDisplayNameByRole(turn.role, appliedPersonas);
}

export function resolveLegacyRecoveryResumeHandler<T>(input: {
  readonly isResumable: boolean;
  readonly legacyResumeHandler: T | undefined;
  readonly hasMultipartyResumeHandler: boolean;
  readonly multiparty: DiscussionMultipartySessionFields | null | undefined;
  readonly isStoppedByUser: boolean;
  readonly needsModelSwap: boolean;
  readonly isManualRecoveryOpen: boolean;
}): T | null {
  if (!input.isResumable || input.legacyResumeHandler === undefined) {
    return null;
  }
  if (input.hasMultipartyResumeHandler && hasActiveMultipartyPause(input.multiparty)) {
    return null;
  }
  return !input.isStoppedByUser || input.needsModelSwap || input.isManualRecoveryOpen
    ? input.legacyResumeHandler
    : null;
}

export function hasActiveMultipartyPause(
  multiparty: DiscussionMultipartySessionFields | null | undefined,
): boolean {
  if (multiparty == null) {
    return false;
  }
  return (
    (multiparty.participantFailures !== undefined && multiparty.participantFailures.length > 0) ||
    multiparty.budget?.budgetExhaustedWaiting === true ||
    (multiparty.pauseReason !== undefined &&
      multiparty.pauseReason !== null &&
      multiparty.pauseReason.trim().length > 0)
  );
}

/** Localized explanation for a backend `pauseReason` code; raw codes are never shown to users. */
export function formatPauseReasonLabel(reason: string): string {
  switch (reason.trim()) {
    case 'budget_waiting':
      return i18n.t('discussionRoom.pause.reason.budgetWaiting');
    case 'review_required':
      return i18n.t('discussionRoom.pause.reason.reviewRequired');
    case 'needs_response':
      return i18n.t('discussionRoom.pause.reason.needsResponse');
    default:
      return i18n.t('discussionRoom.pause.reason.unknown');
  }
}

export type BudgetWaitingRound = 'rebuttal' | 'extraCrossReview' | 'followUp';

/** Optional round a budget top-up wait is for; matched by phase suffix so the epoch prefix may change. */
export function resolveBudgetWaitingRound(
  waitingPhaseId: string | null | undefined,
): BudgetWaitingRound | null {
  if (waitingPhaseId == null) {
    return null;
  }
  if (waitingPhaseId.endsWith('phase_3_rebuttal')) {
    return 'rebuttal';
  }
  if (waitingPhaseId.endsWith('phase_3_extra_cross_review')) {
    return 'extraCrossReview';
  }
  // Epoch 1's Phase 2 is the mandatory first pass; only a later epoch's Phase 2 is an optional follow-up.
  const followUpEpoch = /^epoch-(\d+):phase_2_issue_structuring$/.exec(waitingPhaseId)?.[1];
  if (followUpEpoch !== undefined && Number(followUpEpoch) >= 2) {
    return 'followUp';
  }
  return null;
}

export function formatInterventionKindLabel(
  kind: DiscussionInterventionKind | null | undefined,
): string | null {
  switch (kind) {
    case 'premise_override':
      return i18n.t('discussionRoom.intervention.kindPremise');
    case 'general':
      return i18n.t('discussionRoom.interventionReceipt.general');
    default:
      return null;
  }
}

export function formatInterventionBoundaryLabel(
  expectedBoundary: string | null | undefined,
): string | null {
  if (expectedBoundary === undefined || expectedBoundary === null) {
    return null;
  }
  const trimmed = expectedBoundary.trim();
  if (trimmed.length === 0) {
    return null;
  }
  switch (trimmed) {
    case 'after_current_phase':
    case 'next_phase_boundary':
      return i18n.t('discussionRoom.interventionReceipt.nextPhaseBoundary');
    case 'restart_phase_immediately':
      return i18n.t('discussionRoom.interventionReceipt.restartPhase');
    case 'next_epoch':
      return i18n.t('discussionRoom.interventionReceipt.nextEpoch');
    default:
      return trimmed;
  }
}

export function formatInterventionReceiptStatusLine(
  receipt: DiscussionInterventionReceipt,
): string {
  const parts: string[] = [
    i18n.t('discussionRoom.interventionReceipt.epoch', { epoch: String(receipt.assignedEpoch) }),
  ];
  const kindLabel = formatInterventionKindLabel(receipt.kind);
  if (kindLabel !== null) {
    parts.push(kindLabel);
  }
  const lifecycleLabel = formatInterventionLifecycleLabel(receipt.lifecycle);
  parts.push(
    lifecycleLabel ??
      i18n.t(
        receipt.disposition === 'current_epoch'
          ? 'discussionRoom.interventionReceipt.currentEpoch'
          : 'discussionRoom.interventionReceipt.nextEpochStart',
      ),
  );
  const boundaryLabel = formatInterventionBoundaryLabel(receipt.expectedBoundary);
  if (boundaryLabel !== null) {
    parts.push(i18n.t('discussionRoom.interventionReceipt.boundary', { label: boundaryLabel }));
  }
  return parts.join(' · ');
}

export function collectAvailablePhaseIds(
  turns: readonly { readonly phaseId?: string | null | undefined }[],
  stepAttributions?: readonly { readonly phaseId: string }[],
): readonly string[] {
  const seen = new Set<string>();
  for (const step of stepAttributions ?? []) {
    if (step.phaseId.trim().length > 0) {
      seen.add(step.phaseId);
    }
  }
  for (const turn of turns) {
    if (turn.phaseId !== undefined && turn.phaseId !== null && turn.phaseId.trim().length > 0) {
      seen.add(turn.phaseId);
    }
  }
  return Array.from(seen);
}

export function resolveTurnDebaterLabel(turn: {
  readonly role: string;
  readonly participantId?: string | undefined;
  readonly participantDisplayName?: string | undefined;
}): string {
  if (turn.participantDisplayName !== undefined && turn.participantDisplayName.trim().length > 0) {
    return turn.participantId !== undefined
      ? `${turn.participantDisplayName} (${turn.participantId})`
      : turn.participantDisplayName;
  }
  if (turn.participantId !== undefined && turn.participantId.trim().length > 0) {
    return turn.participantId;
  }
  if (turn.role === 'a' || turn.role === 'b' || turn.role === 'c' || turn.role === 'd' || turn.role === 'e') {
    return i18n.t(`discussionRoom.role.${turn.role}`);
  }
  return i18n.t('discussionRoom.role.b');
}

export function formatInterventionLifecycleLabel(
  lifecycle: DiscussionInterventionLifecycle | null | undefined,
): string | null {
  switch (lifecycle) {
    case 'accepted':
      return i18n.t('discussionRoom.interventionReceipt.accepted');
    case 'applied':
      return i18n.t('discussionRoom.interventionReceipt.applied');
    case 'reviewed':
      return i18n.t('discussionRoom.interventionReceipt.reviewed');
    default:
      return null;
  }
}

export type {
  DiscussionBudgetState,
  DiscussionFinalStance,
  DiscussionIssue,
  DiscussionPhasePlan,
  DiscussionSessionResponse,
};
