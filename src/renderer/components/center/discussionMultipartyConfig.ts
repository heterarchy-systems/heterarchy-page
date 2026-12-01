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
  BENCHMARK_MODELS,
  DEFAULT_BENCHMARK_MODEL,
  canonicalizeBenchmarkModelId,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import { clampModelEffect } from './orchestrationPromptBuilders';
import {
  createDefaultDiscussionAssistants,
  toWireSeatAssistantFields,
  type DiscussionAssistantCount,
  type DiscussionSeatAssistantConfig,
} from './discussionAssistantConfig';

export const MIN_DEBATER_COUNT = 2;
export const RECOMMENDED_MAX_DEBATER_COUNT = 6;
export const MAX_DEBATER_COUNT = 8;
export const DEFAULT_DEBATER_COUNT = 3;
export const DEFAULT_MAX_CONCURRENCY = 2;

export interface DiscussionRosterDebaterDraft {
  readonly participantId: string;
  readonly displayName: string;
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
  readonly personaId: string | null;
  readonly attachedSkills: readonly string[];
  readonly assistantCount: DiscussionAssistantCount;
  readonly assistant: DiscussionSeatAssistantConfig;
}

export interface DiscussionBudgetPreview {
  readonly debaterCount: number;
  readonly recommendedTotal: number;
  readonly minSafeTotal: number;
  readonly effectiveTotal: number;
  readonly closingReserve: number;
  readonly draftReserve: number;
  readonly generalPool: number;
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

export function computeDiscussionBudgetPreview(
  debaterCount: number,
  requestedTotal?: number | null,
): DiscussionBudgetPreview {
  const n = Math.max(MIN_DEBATER_COUNT, Math.min(MAX_DEBATER_COUNT, Math.trunc(debaterCount)));
  const recommendedTotal = 3 * n + 6;
  const minSafeTotal = 2 * n + 3;
  const closingReserve = n + 1;
  const draftReserve = 1;
  const effectiveTotal =
    requestedTotal !== undefined && requestedTotal !== null && Number.isFinite(requestedTotal)
      ? Math.max(minSafeTotal, Math.min(256, Math.trunc(requestedTotal)))
      : recommendedTotal;
  const generalPool = Math.max(0, effectiveTotal - closingReserve - draftReserve);
  return {
    debaterCount: n,
    recommendedTotal,
    minSafeTotal,
    effectiveTotal,
    closingReserve,
    draftReserve,
    generalPool,
  };
}

export function createExtraDebaterSeat(index1Based: number): DiscussionRosterDebaterDraft {
  const fallbackPool = BENCHMARK_MODELS.length > 0 ? BENCHMARK_MODELS : [DEFAULT_BENCHMARK_MODEL];
  const model = fallbackPool[(index1Based - 1) % fallbackPool.length] ?? DEFAULT_BENCHMARK_MODEL;
  const defaultAssistant = createDefaultDiscussionAssistants().a;
  return {
    participantId: `seat-${String(index1Based)}`,
    displayName: `참가자 ${String(index1Based)}`,
    model,
    effect: model.defaultEffect,
    personaId: null,
    attachedSkills: [],
    assistantCount: 0,
    assistant: defaultAssistant,
  };
}

export function createDefaultExtraDebaters(): readonly DiscussionRosterDebaterDraft[] {
  return [createExtraDebaterSeat(3)];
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
  readonly seatAAssistant: DiscussionSeatAssistantConfig;
  readonly seatBModel: BenchmarkModelSpec;
  readonly seatBEffect: string;
  readonly seatBPersonaId: string | null;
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
    attachedSkills: [],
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
    attachedSkills: [],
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
      return '0단계 · 사양 동결';
    case 'phase_1_opening':
      return '1단계 · 독립 발제';
    case 'phase_2_issue_structuring':
      return '2단계 · 쟁점 정리';
    case 'phase_3_cross_review':
      return '3단계 · 교차 검토';
    case 'phase_3_5_resolution_draft':
      return '3.5단계 · 잠정 결론안';
    case 'phase_4_final_stance':
      return '4단계 · 최종 입장';
    case 'phase_5_synthesis':
      return '5단계 · 최종 종합';
    default:
      return '진행 대기';
  }
}

export function formatStanceLabel(stance: DiscussionStanceKind): string {
  switch (stance) {
    case 'support':
      return '지지';
    case 'conditional_support':
      return '조건부 지지';
    case 'oppose':
      return '반대';
    case 'abstain':
      return '판단 보류';
    case 'no_response':
      return '미응답';
  }
}

export function formatConsensusGradeLabel(grade: DiscussionIssueConsensusGrade): string {
  switch (grade) {
    case 'unanimous_consensus':
      return '전원 합의';
    case 'conditional_convergence':
      return '조건부 수렴';
    case 'remaining_disagreement':
      return '남은 이견';
    case 'moderator_synthesis':
      return '중재자 종합';
    case 'insufficient_evidence':
      return '근거 부족';
  }
}

export function formatEvidenceStatusLabel(status: DiscussionEvidenceStatus): string {
  switch (status) {
    case 'source_verified':
      return '출처 영수증 확인됨 (내용 진위는 별개)';
    case 'attachment_cited':
      return '첨부 자료 인용 (내용 진위는 별개)';
    case 'claim_compared':
      return '모델 주장 대조 (독립 출처 미검증)';
    case 'numeric_checked':
      return '계산·수치 검산 (출처 검증과 별개)';
    case 'unverified':
      return '미확인 출처 포함';
    case 'not_applicable_value':
      return '해당 없음(가치·창작)';
  }
}

export function formatMechanicalEvidenceStatusLabel(
  status: DiscussionMechanicalEvidenceStatus,
): string {
  switch (status) {
    case 'local_hash_verified':
      return '로컬 파일 해시 검증됨';
    case 'reference_valid':
      return '참조 형식 유효 (내용 미검증)';
    case 'unverified_claim':
      return '미검증 주장';
    case 'fetch_or_match_failed':
      return '출처 조회·일치 실패';
  }
}

export function formatEvidenceRelationLabel(relation: DiscussionEvidenceRelation | null): string {
  switch (relation) {
    case 'supports':
      return '지지 (모델 판단)';
    case 'contradicts':
      return '반박 (모델 판단)';
    case 'insufficient':
      return '근거 불충분 (모델 판단)';
    case null:
      return '미평가';
  }
}

export function formatQuestionStatusLabel(status: DiscussionQuestionStatus): string {
  switch (status) {
    case 'answered':
      return '응답 완료';
    case 'partial':
      return '부분 응답';
    case 'unanswered':
      return '미응답';
  }
}

export function formatAssistantRunStatusLabel(status: DiscussionAssistantRunStatus): string {
  switch (status) {
    case 'running':
      return '조사 중';
    case 'completed':
      return '조사 완료';
    case 'skipped':
      return '조사 생략';
    case 'failed':
      return '조사 실패';
    case 'cancelled':
      return '취소됨';
  }
}

const ASSISTANT_REASON_LABELS: Readonly<Record<string, string>> = {
  budget_protected: '예산 보호',
  budget_exhausted: '예산 보호',
  closing_reserve_protected: '예산 보호',
  insufficient_general_budget: '예산 보호',
  optional_budget_exhausted: '예산 보호',
  no_questions_assigned: '배정 질문 없음',
  moderator_forbidden: '중재자 단독 고정',
  moderator_solo_locked: '중재자 단독 고정',
  capability_denied: '권한 제한',
  unsupported_capability: '권한 제한',
  scope_denied: '참조 범위 제한',
  non_debater_owner: '중재자 제외',
  permission_denied: '권한 제한',
  read_only_unverified: '권한 제한',
  sandbox_unavailable: '권한 제한',
  workspace_scope_denied: '권한 제한',
  forbidden_locator: '권한 제한',
  agy_arbitrary_url_disabled: '권한 제한 (외부 URL 비활성)',
  timeout: '시간 초과',
  assistant_timeout: '시간 초과',
  deadline_exceeded: '시간 초과',
  cancelled: '사용자 중단',
  user_stopped: '사용자 중단',
  run_cancelled: '사용자 중단',
  aborted: '사용자 중단',
  backend_restarted: '백엔드 재시작',
  stale_fence: '실행 세대 만료',
  stale_fence_or_input_mismatch: '실행 세대 만료',
  empty_reply: '빈 응답',
  no_dispatch_observed: '실행 미확인',
  cli_failed: '실행 오류',
  cli_execution_failed: '실행 오류',
  quota_exhausted: '할당량 소진',
  provider_quota_exhausted: '할당량 소진',
};

export function formatAssistantReasonCodeLabel(reasonCode: string | null | undefined): string | null {
  if (reasonCode === null || reasonCode === undefined) {
    return null;
  }
  const trimmed = reasonCode.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const direct = ASSISTANT_REASON_LABELS[trimmed];
  if (direct !== undefined) {
    return direct;
  }
  if (trimmed.startsWith('unknown_outcome_after_probe')) {
    return '결과 미확인';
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
    return `조사 완료 ${String(input.completed)} · 생략 ${String(input.skipped)}`;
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
      statusLabel: '조사 대기',
      badgeText: `조사 대기 (0/${String(assistantCount)})`,
      reasonLabel: null,
      tooltip: `탐색 조수 ${String(assistantCount)}명 설정됨 · 아직 실행된 조사 영수증이 없습니다.`,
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
    `조수 상태: ${statusLabel}`,
    ...(reasonLabel !== null ? [`사유: ${reasonLabel}`] : []),
    ...(modelId.length > 0 ? [`모델: ${modelId}`] : []),
    `영수증 ${String(seatReceipts.length)}건`,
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
      return '사실·자료 충돌';
    case 'causal_model_diff':
      return '인과·추론 차이';
    case 'assumption_scope_diff':
      return '가정·범위 차이';
    case 'value_criteria_diff':
      return '목표·가치 기준';
    case 'missing_evidence':
      return '자료·검토 부족';
  }
}

export function formatIssueStatusLabel(status: DiscussionIssueStatus): string {
  switch (status) {
    case 'active':
      return '활성 쟁점';
    case 'backlog':
      return '대기 목록';
    case 'resolved':
      return '해소됨';
    case 'deferred':
      return '보류됨';
    case 'unresolved':
      return '미해소';
  }
}

export function hasMultipartySessionData(meta: DiscussionMultipartySessionFields | undefined): boolean {
  if (meta === undefined) {
    return false;
  }
  return (
    meta.spec != null ||
    meta.budget != null ||
    meta.outcomeAxes != null ||
    (meta.issues !== undefined && meta.issues.length > 0) ||
    (meta.resolutionDrafts !== undefined && meta.resolutionDrafts.length > 0) ||
    (meta.participantFailures !== undefined && meta.participantFailures.length > 0)
  );
}

function appendOutcomeReceiptsExportLines(
  lines: string[],
  outcomeAxes: DiscussionOutcomeAxes,
): void {
  const receipts = outcomeAxes.evidenceReceipts ?? [];
  if (receipts.length > 0) {
    lines.push('');
    lines.push('### 출처 검증 영수증 (기계적 확인 vs 모델 의미 판단)');
    for (const receipt of receipts) {
      const mechanical = formatMechanicalEvidenceStatusLabel(receipt.mechanicalStatus);
      const relation = formatEvidenceRelationLabel(receipt.modelRelation);
      const reasonPart = receipt.reasonCode !== null ? ` · 사유: ${receipt.reasonCode}` : '';
      lines.push(
        `- \`${receipt.sourceId}\` (\`${receipt.locator}\`): 기계적 확인=${mechanical} · 모델 판단=${relation}${reasonPart}`,
      );
    }
  }
  const questions = outcomeAxes.unresolvedQuestions ?? [];
  if (questions.length > 0) {
    lines.push('');
    lines.push('### 미해결 · 재질문 질문 기록');
    for (const item of questions) {
      const reasonPart = item.reasonCode !== null ? ` · 사유: ${item.reasonCode}` : '';
      lines.push(
        `- \`${item.issueId}\` · \`${item.participantId}\` [${formatQuestionStatusLabel(item.status)}, 재질문 ${String(item.reaskCount)}회${reasonPart}]: ${item.question}`,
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
  lines.push('### 탐색 조수 실행 영수증 (공개 상태 요약)');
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
      `- **DiscussionSpec**: rev ${String(input.spec.specRevision)} · sha256 \`${input.spec.specSha256.slice(0, 12)}\` · 규약 \`${input.spec.protocolId}\``,
    );
    if (input.spec.moderatorSystemPrompt !== null) {
      lines.push(
        `- **중재자 시스템 프롬프트**: ${input.spec.moderatorSystemPrompt.displayName} (\`${input.spec.moderatorSystemPrompt.sha256.slice(0, 12)}\`)`,
      );
    }
    for (const seat of input.spec.participants) {
      const personaPart =
        seat.personaSnapshot !== null
          ? ` · 페르소나 ${seat.personaSnapshot.displayName} (\`${seat.personaSnapshot.sha256.slice(0, 12)}\`)`
          : '';
      const historyPart =
        seat.modelHistory.length > 1
          ? ` · 교체 이력 ${String(seat.modelHistory.length)}회`
          : '';
      lines.push(
        `- **${seat.displayName} (\`${seat.participantId}\`)**: ${seat.modelId} (${seat.effect})${personaPart}${historyPart}`,
      );
    }
  }
  if (input.currentBaseline != null) {
    lines.push(
      `- **입력 기준점 (InputBaseline)**: \`${input.currentBaseline.baselineId}\` · ${
        input.currentBaseline.isolatedCwd ? '격리 빈 작업 디렉터리 (isolated cwd)' : '연결 프로젝트 읽기 전용'
      }`,
    );
  }
  if (input.outcomeAxes != null) {
    lines.push('');
    lines.push('## 4축 결과 상태');
    lines.push('');
    lines.push(`- **종료 사유**: ${input.outcomeAxes.terminationAxis}`);
    lines.push(
      `- **참여 완전성**: ${
        input.outcomeAxes.participationCompleteness.complete ? '필수 응답 완료' : '일부 누락'
      } (${String(input.outcomeAxes.participationCompleteness.requiredCompleted)}/${String(input.outcomeAxes.participationCompleteness.requiredTotal)})`,
    );
    lines.push(`- **근거 상태**: ${formatEvidenceStatusLabel(input.outcomeAxes.evidenceStatus)}`);
    for (const miss of input.outcomeAxes.participationCompleteness.missing) {
      lines.push(`  - 누락: \`${miss.participantId}\` (${miss.phaseId}) — ${miss.reason}`);
    }
    for (const issue of input.outcomeAxes.issueOutcomes) {
      const modifiedBadge = issue.modifiedFromDraft ? ' [5단계 문안 변경]' : '';
      lines.push(
        `- **쟁점 \`${issue.issueId}\` (rev ${String(issue.draftRevision)})**: ${formatConsensusGradeLabel(issue.grade)}${modifiedBadge} — ${issue.summary}`,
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
    lines.push('### 실행 실패·미응답 좌석 기록');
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
    const seat = findParticipantInSpec(spec, pid);
    return seat?.personaSnapshot?.displayName ?? null;
  }
  if (turn.role === 'a') {
    return appliedPersonas?.a?.displayName ?? null;
  }
  if (turn.role === 'b') {
    return appliedPersonas?.b?.displayName ?? null;
  }
  if (turn.role === 'moderator') {
    return appliedPersonas?.moderator?.displayName ?? null;
  }
  return null;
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

export function formatInterventionKindLabel(
  kind: DiscussionInterventionKind | null | undefined,
): string | null {
  switch (kind) {
    case 'premise_override':
      return '핵심 전제 변경';
    case 'general':
      return '일반 개입';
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
      return '다음 단계 경계 적용';
    case 'restart_phase_immediately':
      return '즉시 단계 재시작';
    case 'next_epoch':
      return '다음 에포크 적용';
    default:
      return trimmed;
  }
}

export function formatInterventionReceiptStatusLine(
  receipt: DiscussionInterventionReceipt,
): string {
  const parts: string[] = [`Epoch #${String(receipt.assignedEpoch)}`];
  const kindLabel = formatInterventionKindLabel(receipt.kind);
  if (kindLabel !== null) {
    parts.push(kindLabel);
  }
  const lifecycleLabel = formatInterventionLifecycleLabel(receipt.lifecycle);
  parts.push(
    lifecycleLabel ??
      (receipt.disposition === 'current_epoch' ? '현재 에포크 반영' : '다음 에포크 시작'),
  );
  const boundaryLabel = formatInterventionBoundaryLabel(receipt.expectedBoundary);
  if (boundaryLabel !== null) {
    parts.push(`경계: ${boundaryLabel}`);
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
  return turn.role === 'a' ? '참가자 A' : '참가자 B';
}

export function formatInterventionLifecycleLabel(
  lifecycle: DiscussionInterventionLifecycle | null | undefined,
): string | null {
  switch (lifecycle) {
    case 'accepted':
      return '접수됨';
    case 'applied':
      return '적용됨';
    case 'reviewed':
      return '검토 완료';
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
