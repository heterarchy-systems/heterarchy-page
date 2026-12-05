import { describe, expect, it } from 'vitest';
import {
  decodeDiscussionPersonaItem,
  decodeDiscussionSessionResponse,
  decodeModeratorSystemPromptDeleteResponse,
  decodeModeratorSystemPromptItem,
  decodeModeratorSystemPromptListResponse,
} from '../../src/renderer/api/decoders';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { WireDecodeError } from '../../src/shared/decode';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';
import {
  buildUnifiedParticipantsInput,
  createExtraDebaterSeat,
  filterArenaTurnsBySelection,
  formatInterventionReceiptStatusLine,
  resolveTurnPersonaDisplayName,
} from '../../src/renderer/components/center/discussionMultipartyConfig';
import { createDefaultDiscussionAssistants } from '../../src/renderer/components/center/discussionAssistantConfig';
import {
  sessionToActiveSteps,
  sessionToResult,
  sessionToTurns,
  toCreateDiscussionSessionRequest,
} from '../../src/renderer/components/center/runDiscussion';
import { buildDiscussionMarkdownExport } from '../../src/renderer/components/center/discussionSources';

function makeRawV02SessionPayload(): Record<string, unknown> {
  return {
    sessionId: 'disc-v02-001',
    requestId: 'req-v02-001',
    title: '금리 인하 사이클 거시경제 토론',
    goal: '연준 금리 인하 시 자산 배분 전략을 다각도로 분석하라',
    presetId: 'inquiry',
    harnessVersion: '2.0',
    status: 'completed',
    workspaceId: null,
    workspaceName: null,
    workspacePath: null,
    models: {
      a: { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', provider: 'codex', modelId: 'gpt-6.2-sol', effect: 'high', assistantCount: 0, assistant: null },
      moderator: { id: 'gpt-6.2-astra', label: 'GPT-6.2 Astra', provider: 'codex', modelId: 'gpt-6.2-astra', effect: 'high', assistantCount: 0, assistant: null },
      b: { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', provider: 'codex', modelId: 'gpt-6.2-sol', effect: 'high', assistantCount: 0, assistant: null },
    },
    personas: { a: null, moderator: null, b: null },
    attachedSkills: [],
    enableWebSearch: true,
    roundCounter: 2,
    maxRounds: 4,
    steps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        blindParallel: true,
        convergenceGate: false,
        isSteering: false,
        shortLabel: 'P1',
        title: '1단계 독립 발제',
        instruction: '독립 발제를 작성하라',
        status: 'completed',
      },
    ],
    activeStep: {
      stepIndex: 0,
      role: 'a',
      model: 'gpt-6.2-sol',
      label: 'P1',
      title: '1단계 독립 발제',
      round: 1,
      participantId: 'seat-3',
      phaseId: 'phase-1-opening',
    },
    activeSteps: [
      {
        stepIndex: 0,
        role: 'a',
        model: 'gpt-6.2-sol',
        label: 'P1',
        title: '1단계 독립 발제',
        round: 1,
        participantId: 'seat-3',
        phaseId: 'phase-1-opening',
      },
    ],
    turns: [
      {
        turnSeq: 1,
        role: 'a',
        model: 'gpt-6.2-sol',
        text: '실질금리 하락 구간에서는 듀레이션 확대가 유리합니다.\n```heterarchy-discussion-json\n{"claims":[]}\n```',
        reasoningSummary: null,
        jobId: 'job-1',
        roundIndex: 1,
        stepLabel: 'P1',
        isSteering: false,
        events: [],
        latencyMs: 1200,
        createdAtMs: 1_700_000_001,
      },
      {
        turnSeq: 2,
        role: 'moderator',
        model: 'gpt-6.2-astra',
        text: '최종 종합 결론 본문입니다.',
        reasoningSummary: null,
        jobId: 'job-2',
        roundIndex: 2,
        stepLabel: 'P5',
        isSteering: false,
        events: [],
        latencyMs: 900,
        createdAtMs: 1_700_000_002,
      },
    ],
    compactions: [],
    liveEvents: [],
    unavailableMessage: null,
    quotaExhaustedRole: null,
    participantFailures: [
      {
        participantId: 'seat-2',
        stepId: 'step-p4-seat-2',
        phaseId: 'phase-4-final',
        required: true,
        reasonCode: 'provider_quota_exhausted',
        message: '좌석 2 할당량 소진',
        retryable: false,
        quotaExhausted: true,
        failedAtMs: 1_700_000_010,
      },
    ],
    specRevision: 2,
    spec: {
      specRevision: 2,
      legacyTriadUpgraded: false,
      protocolId: 'inquiry',
      moderatorSystemPrompt: {
        id: 'inquiry',
        displayName: '탐구·설명 규약',
        content: '사실과 가정을 구분하라',
        sha256: 'abcdef1234567890',
      },
      participants: [
        {
          participantId: 'seat-1',
          displayName: '거시 전략가',
          role: 'debater',
          provider: 'codex',
          modelId: 'gpt-6.2-sol',
          effect: 'high',
          modelHistory: [
            { provider: 'codex', modelId: 'gpt-6.2-sol', effect: 'high', changedAtMs: 1_700_000_000, reason: null },
          ],
          personaId: 'macro-strategist',
          personaSnapshot: {
            id: 'macro-strategist',
            displayName: '거시 전략가',
            content: '거시 지표 중심',
            sha256: '1111222233334444',
          },
          moderatorSystemPromptId: null,
          moderatorSystemPromptSnapshot: null,
          attachedSkills: [],
          referenceScope: null,
          assistantCount: 0,
          assistant: null,
        },
        {
          participantId: 'seat-2',
          displayName: '채권 분석가',
          role: 'debater',
          provider: 'codex',
          modelId: 'gpt-6.2-sol',
          effect: 'high',
          modelHistory: [],
          personaId: null,
          personaSnapshot: null,
          moderatorSystemPromptId: null,
          moderatorSystemPromptSnapshot: null,
          attachedSkills: [],
          referenceScope: null,
          assistantCount: 0,
          assistant: null,
        },
        {
          participantId: 'seat-3',
          displayName: '리스크 감사관',
          role: 'debater',
          provider: 'agy',
          modelId: 'gemini-4-neon',
          effect: 'high',
          modelHistory: [],
          personaId: null,
          personaSnapshot: null,
          moderatorSystemPromptId: null,
          moderatorSystemPromptSnapshot: null,
          attachedSkills: [],
          referenceScope: null,
          assistantCount: 0,
          assistant: null,
        },
        {
          participantId: 'moderator',
          displayName: '중재자',
          role: 'moderator',
          provider: 'codex',
          modelId: 'gpt-6.2-astra',
          effect: 'high',
          modelHistory: [],
          personaId: null,
          personaSnapshot: null,
          moderatorSystemPromptId: 'inquiry',
          moderatorSystemPromptSnapshot: {
            id: 'inquiry',
            displayName: '탐구·설명 규약',
            content: '사실과 가정을 구분하라',
            sha256: 'abcdef1234567890',
          },
          attachedSkills: [],
          referenceScope: null,
          assistantCount: 0,
          assistant: null,
        },
      ],
      referenceScope: null,
      maxConcurrency: 2,
      frozenAtMs: 1_700_000_000,
      specSha256: 'feedface12345678',
    },
    currentPhase: 'phase_3_5_resolution_draft',
    currentBaseline: {
      baselineId: 'base-1',
      epochNumber: 1,
      phaseId: 'phase-1-opening',
      goalSha256: 'deadbeef',
      appliedInterventionSeqs: [1],
      isolatedCwd: true,
      workspacePath: null,
      workspaceHeadDigest: null,
      autoInstructionHashes: [],
      capturedAtMs: 1_700_000_000,
    },
    budget: {
      debaterCount: 3,
      totalCallLimit: 15,
      closingReserveCalls: 4,
      draftReserveCalls: 1,
      generalPoolLimit: 10,
      generalCallsUsed: 6,
      closingCallsUsed: 0,
      assistantCallsUsed: 0,
      retryCallsUsed: 1,
      formatRepairCallsUsed: 0,
      extraReviewCyclesUsed: 0,
      maxExtraReviewCycles: 1,
      draftPublished: true,
      budgetExhaustedWaiting: false,
      requiredExtraCallsMin: null,
      requiredExtraCallsMax: null,
    },
    issues: [
      {
        issueId: 'iss-1',
        title: '인플레이션 재점화 리스크',
        category: 'causal_model_diff',
        description: '근원 CPI 점착성 여부',
        status: 'active',
        priority: 1,
        sourceTurnSeqs: [1],
        deferredReason: null,
        currentDraftRevision: 2,
      },
    ],
    phasePlans: [
      {
        planId: 'plan-1',
        phaseId: 'phase-3-cross-review',
        cycleIndex: 0,
        baselineId: 'base-1',
        issues: [],
        assignments: [
          {
            issueId: 'iss-1',
            sourceClaimId: 'c-1',
            sourceTurnSeq: 1,
            participantId: 'seat-3',
            required: true,
            question: '재점화 시나리오 근거를 제시하라',
            parallelizable: true,
            maxResponseChars: 1200,
          },
        ],
        deferredIssues: [],
      },
    ],
    resolutionDrafts: [
      {
        issueId: 'iss-1',
        revision: 2,
        statement: '분할 듀레이션 확대 + 인플레 헤지 병행',
        conditions: ['근원 CPI 3% 미만 유지'],
        citedTurns: [1],
        unresolvedPoints: ['임금 상승률 추이'],
        publishedTurnSeq: 2,
        publishedAtMs: 1_700_000_005,
      },
    ],
    finalStances: [
      {
        participantId: 'seat-1',
        issueId: 'iss-1',
        draftRevision: 2,
        stance: 'support',
        conditionOrReason: '금리 경로 일치',
        changedFromOpening: '헤지 조건 수용',
        turnSeq: 1,
      },
      {
        participantId: 'seat-2',
        issueId: 'iss-1',
        draftRevision: 2,
        stance: 'no_response',
        conditionOrReason: null,
        changedFromOpening: null,
        turnSeq: null,
      },
    ],
    outcomeAxes: {
      terminationAxis: '검토 목표 충족',
      issueOutcomes: [
        {
          issueId: 'iss-1',
          draftRevision: 2,
          grade: 'moderator_synthesis',
          modifiedFromDraft: true,
          summary: '분할 진입 및 3% 상한 조건 추가',
          stances: [
            {
              participantId: 'seat-1',
              issueId: 'iss-1',
              draftRevision: 2,
              stance: 'support',
              conditionOrReason: '금리 경로 일치',
              changedFromOpening: null,
              turnSeq: 1,
            },
            {
              participantId: 'seat-2',
              issueId: 'iss-1',
              draftRevision: 2,
              stance: 'no_response',
              conditionOrReason: null,
              changedFromOpening: null,
              turnSeq: null,
            },
          ],
          evidenceStatus: 'claim_compared',
        },
      ],
      participationCompleteness: {
        complete: false,
        requiredTotal: 3,
        requiredCompleted: 2,
        missing: [{ participantId: 'seat-2', phaseId: 'phase-4-final', reason: 'quota_exhausted' }],
      },
      evidenceStatus: 'claim_compared',
      unreviewedIssueIds: ['iss-backlog-1'],
    },
    pauseReason: null,
    turnAttributions: [
      {
        turnSeq: 1,
        participantId: 'seat-1',
        stepId: 'step-0',
        phaseId: 'phase-1-opening',
        baselineId: 'base-1',
        legacyTriad: false,
        envelopeValid: true,
        proseText: '실질금리 하락 구간에서는 듀레이션 확대가 유리합니다.',
        formatRepaired: false,
      },
    ],
    stepAttributions: [
      {
        stepIndex: 0,
        stepId: 'step-0',
        participantId: 'seat-1',
        phaseId: 'phase-1-opening',
        phaseKind: 'phase_1_opening',
        required: true,
        parallelGroup: 'p1',
        baselineId: 'base-1',
        assignedIssueIds: ['iss-1'],
      },
    ],
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    parentSessionId: null,
    forkedFromTurnSeq: null,
    branchLabel: null,
    adrReceipt: null,
    epochCompletions: [],
    latestCompletion: null,
    pendingExtension: null,
    lastInterventionReceipt: {
      requestId: 'intv-1',
      assignedEpoch: 1,
      disposition: 'current_epoch',
      committedAtMs: 1_700_000_003,
      summaryHeadline: '전제 변경 접수',
      kind: 'premise_override',
      lifecycle: 'accepted',
      expectedBoundary: 'restart_phase_immediately',
    },
    planHistory: [],
    revision: 3,
    startedAtMs: 1_700_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_700_000_000,
    updatedAtMs: 1_700_000_010,
  };
}

describe('Discussion v0.2 multi-party decoders and adapters', () => {
  it('decodes full v0.2 session payload, strips trailer proseText in turns, and preserves multi-party export metadata', () => {
    const decoded = decodeDiscussionSessionResponse(makeRawV02SessionPayload());

    expect(decoded.specRevision).toBe(2);
    expect(decoded.spec?.participants).toHaveLength(4);
    expect(decoded.currentPhase).toBe('phase_3_5_resolution_draft');
    expect(decoded.currentBaseline?.isolatedCwd).toBe(true);
    expect(decoded.budget?.closingReserveCalls).toBe(4);
    expect(decoded.resolutionDrafts?.[0]?.revision).toBe(2);
    expect(decoded.finalStances?.[1]?.draftRevision).toBe(2);
    expect(decoded.outcomeAxes?.issueOutcomes[0]?.modifiedFromDraft).toBe(true);
    const receipt = decoded.lastInterventionReceipt;
    expect(receipt?.kind).toBe('premise_override');
    expect(receipt?.lifecycle).toBe('accepted');
    expect(receipt?.expectedBoundary).toBe('restart_phase_immediately');
    expect(receipt !== null && receipt !== undefined ? formatInterventionReceiptStatusLine(receipt) : '').toContain(
      '핵심 전제 변경',
    );

    const turns = sessionToTurns(decoded);
    expect(turns[0]?.participantId).toBe('seat-1');
    expect(turns[0]?.participantDisplayName).toBe('거시 전략가');
    expect(turns[0]?.text).toBe('실질금리 하락 구간에서는 듀레이션 확대가 유리합니다.');
    expect(turns[0]?.text).not.toContain('heterarchy-discussion-json');

    const activeSteps = sessionToActiveSteps(decoded);
    expect(activeSteps[0]?.participantId).toBe('seat-3');
    expect(activeSteps[0]?.participantDisplayName).toBe('리스크 감사관');
    expect(activeSteps[0]?.phaseId).toBe('phase-1-opening');

    const result = sessionToResult(decoded, turns);
    expect(result?.participantFailures).toHaveLength(1);
    expect(result?.outcomeAxes?.participationCompleteness.complete).toBe(false);

    const defaultModel = getModelCatalogSnapshot().defaultModel;
    const exported = buildDiscussionMarkdownExport({
      title: decoded.title,
      goal: decoded.goal,
      workspaceName: null,
      models: {
        a: defaultModel,
        moderator: defaultModel,
        b: defaultModel,
      },
      turns,
      conclusion: turns[1],
      spec: decoded.spec,
      currentBaseline: decoded.currentBaseline,
      outcomeAxes: decoded.outcomeAxes,
      resolutionDrafts: decoded.resolutionDrafts,
      participantFailures: decoded.participantFailures,
    });
    expect(exported).toContain('DiscussionSpec');
    expect(exported).toContain('feedface1234');
    expect(exported).toContain('격리 빈 작업 디렉터리');
    expect(exported).toContain('5단계 문안 변경');
    expect(exported).toContain('seat-2');
  });

  it('rejects malformed v0.2 revisions < 1 (draft, finalStance, issueOutcome, issue) and invalid stance kind', () => {
    const badDraft = makeRawV02SessionPayload();
    badDraft.resolutionDrafts = [
      {
        issueId: 'iss-1',
        revision: 0,
        statement: 'invalid',
        conditions: [],
        citedTurns: [],
        unresolvedPoints: [],
        publishedTurnSeq: 1,
        publishedAtMs: 0,
      },
    ];
    expect(() => decodeDiscussionSessionResponse(badDraft)).toThrow(WireDecodeError);

    const badFinalStanceRev = makeRawV02SessionPayload();
    badFinalStanceRev.finalStances = [
      {
        participantId: 'seat-2',
        issueId: 'iss-1',
        draftRevision: 0,
        stance: 'no_response',
        conditionOrReason: null,
        changedFromOpening: null,
        turnSeq: null,
      },
    ];
    expect(() => decodeDiscussionSessionResponse(badFinalStanceRev)).toThrow(WireDecodeError);

    const badIssueOutcomeRev = makeRawV02SessionPayload();
    badIssueOutcomeRev.outcomeAxes = {
      terminationAxis: '완료',
      issueOutcomes: [
        {
          issueId: 'iss-1',
          draftRevision: 0,
          grade: 'moderator_synthesis',
          modifiedFromDraft: false,
          summary: 'invalid',
          stances: [],
          evidenceStatus: 'unverified',
        },
      ],
      participationCompleteness: { complete: true, requiredTotal: 2, requiredCompleted: 2, missing: [] },
      evidenceStatus: 'unverified',
      unreviewedIssueIds: [],
    };
    expect(() => decodeDiscussionSessionResponse(badIssueOutcomeRev)).toThrow(WireDecodeError);

    const badCurrentDraftRev = makeRawV02SessionPayload();
    badCurrentDraftRev.issues = [
      {
        issueId: 'iss-1',
        title: '잘못된 draft rev',
        category: 'fact_conflict',
        description: 'desc',
        status: 'active',
        priority: 1,
        sourceTurnSeqs: [],
        deferredReason: null,
        currentDraftRevision: 0,
      },
    ];
    expect(() => decodeDiscussionSessionResponse(badCurrentDraftRev)).toThrow(WireDecodeError);

    const badStance = makeRawV02SessionPayload();
    badStance.finalStances = [
      {
        participantId: 'seat-1',
        issueId: 'iss-1',
        draftRevision: 1,
        stance: 'unknown_stance',
        conditionOrReason: null,
        changedFromOpening: null,
        turnSeq: 1,
      },
    ];
    expect(() => decodeDiscussionSessionResponse(badStance)).toThrow(WireDecodeError);
  });

  it('normalizes omitted legacy intervention receipt fields to explicit null and rejects invalid new values', () => {
    const legacyReceiptPayload = makeRawV02SessionPayload();
    legacyReceiptPayload.lastInterventionReceipt = {
      requestId: 'intv-legacy',
      assignedEpoch: 1,
      disposition: 'current_epoch',
      committedAtMs: 1_700_000_003,
      summaryHeadline: '레거시 개입 영수증',
    };
    const decodedLegacy = decodeDiscussionSessionResponse(legacyReceiptPayload);
    expect(decodedLegacy.lastInterventionReceipt).toEqual({
      requestId: 'intv-legacy',
      assignedEpoch: 1,
      disposition: 'current_epoch',
      committedAtMs: 1_700_000_003,
      summaryHeadline: '레거시 개입 영수증',
      kind: null,
      lifecycle: null,
      expectedBoundary: null,
    });

    const badKind = makeRawV02SessionPayload();
    badKind.lastInterventionReceipt = {
      requestId: 'intv-bad',
      assignedEpoch: 1,
      disposition: 'current_epoch',
      committedAtMs: 1_700_000_003,
      summaryHeadline: '잘못된 kind',
      kind: 'unknown_kind',
      lifecycle: 'accepted',
      expectedBoundary: 'next_phase_boundary',
    };
    expect(() => decodeDiscussionSessionResponse(badKind)).toThrow(WireDecodeError);

    const badLifecycle = makeRawV02SessionPayload();
    badLifecycle.lastInterventionReceipt = {
      requestId: 'intv-bad-2',
      assignedEpoch: 1,
      disposition: 'current_epoch',
      committedAtMs: 1_700_000_003,
      summaryHeadline: '잘못된 lifecycle',
      kind: 'general',
      lifecycle: 'completed',
      expectedBoundary: 'next_phase_boundary',
    };
    expect(() => decodeDiscussionSessionResponse(badLifecycle)).toThrow(WireDecodeError);

    const badBoundary = makeRawV02SessionPayload();
    badBoundary.lastInterventionReceipt = {
      requestId: 'intv-bad-3',
      assignedEpoch: 1,
      disposition: 'current_epoch',
      committedAtMs: 1_700_000_003,
      summaryHeadline: '빈 경계',
      kind: 'general',
      lifecycle: 'accepted',
      expectedBoundary: '   ',
    };
    expect(() => decodeDiscussionSessionResponse(badBoundary)).toThrow(WireDecodeError);
  });

  it('preserves legacy 3-seat turns without forging participantId and isolates multiparty seat persona lookup', () => {
    const legacyPayload = makeRawV02SessionPayload();
    legacyPayload.spec = null;
    legacyPayload.specRevision = 0;
    legacyPayload.turnAttributions = [];
    legacyPayload.stepAttributions = [];
    legacyPayload.outcomeAxes = null;
    legacyPayload.issues = [];
    legacyPayload.resolutionDrafts = [];
    legacyPayload.finalStances = [];
    const legacySession = decodeDiscussionSessionResponse(legacyPayload);
    const legacyTurns = sessionToTurns(legacySession);

    expect(legacyTurns[0]?.participantId).toBeUndefined();
    expect(filterArenaTurnsBySelection(legacyTurns, 'seat-1', 'all')).toHaveLength(0);
    expect(filterArenaTurnsBySelection(legacyTurns, 'a', 'all')).toHaveLength(1);

    const defaultModel = getModelCatalogSnapshot().defaultModel;
    const legacyExport = buildDiscussionMarkdownExport({
      title: legacySession.title,
      goal: legacySession.goal,
      workspaceName: null,
      models: {
        a: defaultModel,
        moderator: defaultModel,
        b: defaultModel,
      },
      turns: legacyTurns,
      conclusion: legacyTurns[1],
    });
    expect(legacyExport).toContain('참가자 A');
    expect(legacyExport).not.toContain('seat-1');

    // Multiparty seat-3 with legacy role 'a' must NOT inherit appliedPersonas.a
    const multipartySession = decodeDiscussionSessionResponse(makeRawV02SessionPayload());
    const seat3Persona = resolveTurnPersonaDisplayName(
      { role: 'a', participantId: 'seat-3' },
      multipartySession.spec,
      {
        a: { personaId: 'p-a', displayName: '레거시 A 페르소나', instructions: 'x' },
        moderator: null,
        b: null,
      },
    );
    expect(seat3Persona).toBeNull();
    const seat1Persona = resolveTurnPersonaDisplayName(
      { role: 'a', participantId: 'seat-1' },
      multipartySession.spec,
      null,
    );
    expect(seat1Persona).toBe('거시 전략가');
  });

  it('decodes persona categories with legacy fallback and moderator system prompt catalog contracts', () => {
    const legacyPersona = decodeDiscussionPersonaItem({
      personaId: 'legacy-1',
      displayName: '레거시 페르소나',
      description: '카테고리 없는 구형 TOML',
      roleScope: 'debater',
      instructions: '검토하라',
      seats: null,
      builtIn: false,
      updatedAtMs: 10,
    });
    expect(legacyPersona.categories).toEqual(['미분류']);
    expect(legacyPersona.roleScope).toBe('debater');

    const promptList = decodeModeratorSystemPromptListResponse({
      prompts: [
        {
          promptId: 'comparison',
          displayName: '대안 비교 규약',
          description: '대안별 장단점 비교',
          protocolKind: 'comparison',
          instructions: '비교 기준으로 평가한다.',
          builtIn: true,
          sha256: '1234abcd',
          updatedAtMs: 100,
        },
      ],
    });
    expect(promptList.prompts[0]?.promptId).toBe('comparison');
    expect(
      decodeModeratorSystemPromptItem(promptList.prompts[0]).sha256,
    ).toBe('1234abcd');
    expect(
      decodeModeratorSystemPromptDeleteResponse({ promptId: 'custom-1', deleted: true }).deleted,
    ).toBe(true);
  });

  it('decodes rebuttal asker and budget-wait round fields and defaults them on old payloads', () => {
    const old = decodeDiscussionSessionResponse(makeRawV02SessionPayload());
    expect(old.phasePlans?.[0]?.assignments[0]?.askedByParticipantId).toBeNull();
    expect(old.budget?.waitingPhaseId).toBeNull();
    expect(old.budget?.topUpDeclinedPhases).toEqual([]);
    expect(old.epochArchives).toEqual([]);

    const fresh = decodeDiscussionSessionResponse({
      ...makeRawV02SessionPayload(),
      budget: {
        debaterCount: 3,
        totalCallLimit: 18,
        closingReserveCalls: 4,
        draftReserveCalls: 1,
        generalPoolLimit: 13,
        generalCallsUsed: 13,
        closingCallsUsed: 0,
        assistantCallsUsed: 0,
        retryCallsUsed: 0,
        formatRepairCallsUsed: 0,
        extraReviewCyclesUsed: 0,
        maxExtraReviewCycles: 1,
        draftPublished: false,
        budgetExhaustedWaiting: true,
        requiredExtraCallsMin: 3,
        requiredExtraCallsMax: 3,
        waitingPhaseId: 'epoch-2:phase_3_rebuttal',
        topUpDeclinedPhases: ['epoch-1:phase_3_extra_cross_review'],
      },
      phasePlans: [
        {
          planId: 'plan-rebuttal',
          phaseId: 'epoch-2:phase_3_rebuttal',
          cycleIndex: 1,
          baselineId: 'base-1',
          issues: [],
          deferredIssues: [],
          assignments: [
            {
              issueId: 'iss-1',
              sourceClaimId: null,
              sourceTurnSeq: 1,
              participantId: 'seat-3',
              required: true,
              question: '비판에 답하라',
              parallelizable: true,
              maxResponseChars: null,
              askedByParticipantId: 'seat-2',
            },
          ],
        },
      ],
    });
    const withArchive = decodeDiscussionSessionResponse({
      ...makeRawV02SessionPayload(),
      epochArchives: [
        {
          epochNumber: 1,
          archivedAtMs: 1_700_000_100,
          issues: [],
          phasePlans: [],
          resolutionDrafts: [],
          finalStances: [],
          outcomeAxes: null,
        },
      ],
    });
    expect(withArchive.epochArchives?.map((item) => item.epochNumber)).toEqual([1]);
    expect(withArchive.epochArchives?.[0]?.outcomeAxes).toBeNull();
    expect(fresh.budget?.waitingPhaseId).toBe('epoch-2:phase_3_rebuttal');
    expect(fresh.budget?.topUpDeclinedPhases).toEqual(['epoch-1:phase_3_extra_cross_review']);
    expect(fresh.phasePlans?.[0]?.assignments[0]?.askedByParticipantId).toBe('seat-2');
  });

  it('builds unified participants allowing duplicate models, moderator-only system prompt, and passes an explicit call budget through', () => {
    const catalog = getModelCatalogSnapshot();
    const sameModel = catalog.models[0] ?? catalog.defaultModel;
    const assistants = createDefaultDiscussionAssistants();
    const participants = buildUnifiedParticipantsInput({
      moderatorModel: sameModel,
      moderatorEffect: sameModel.defaultEffect,
      moderatorPersonaId: 'neutral-chair',
      moderatorSystemPromptId: 'comparison',
      moderatorSkills: ['discussion-neutral-moderator'],
      seatAModel: sameModel,
      seatAEffect: sameModel.defaultEffect,
      seatAPersonaId: 'macro-bull',
      seatAAssistant: assistants.a,
      seatBModel: sameModel,
      seatBEffect: sameModel.defaultEffect,
      seatBPersonaId: 'macro-bear',
      seatBAssistant: assistants.b,
      extraDebaters: [createExtraDebaterSeat(3)],
    });

    expect(participants).toHaveLength(4);
    const debaters = participants.filter((p) => p.role === 'debater');
    const moderator = participants.find((p) => p.role === 'moderator');
    expect(debaters).toHaveLength(3);
    expect(debaters.every((d) => d.moderatorSystemPromptId === null)).toBe(true);
    expect(moderator?.moderatorSystemPromptId).toBe('comparison');
    expect(moderator?.assistantCount).toBe(0);

    const wireReq = toCreateDiscussionSessionRequest({
      requestId: 'req-1',
      goal: '동일 모델 3자 토론 테스트',
      models: { a: sameModel, moderator: sameModel, b: sameModel },
      seatSkills: {
        moderator: ['$discussion-neutral-moderator'],
        a: ['$code-review'],
        b: [],
      },
      participants,
      moderatorSystemPromptId: 'comparison',
      totalCallBudget: 15,
      maxConcurrency: 2,
    });
    expect(wireReq.participants).toBeUndefined();
    expect(wireReq.totalCallBudget).toBeUndefined();
    expect(wireReq.maxConcurrency).toBeUndefined();
    expect(wireReq.moderatorSystemPromptId).toBe('comparison');
    expect(wireReq.models.moderator.attachedSkills).toEqual(['discussion-neutral-moderator']);
    expect(wireReq.models.a.attachedSkills).toEqual(['code-review']);
    expect(wireReq.models.b.attachedSkills).toBeUndefined();
  });

  it('serializes v0.2 payloads through GatewayClient for intervention, resume, fork, and moderator prompts', async () => {
    const calls: { readonly method: string; readonly url: string; readonly body: unknown }[] = [];
    const fetchImpl: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      const rawBody = typeof init?.body === 'string' ? init.body : '';
      const parsedBody: unknown = rawBody.length > 0 ? JSON.parse(rawBody) : undefined;
      calls.push({ method, url, body: parsedBody });

      let data: unknown = makeRawV02SessionPayload();
      if (url.endsWith('/moderator-prompts') && method === 'GET') {
        data = { prompts: [] };
      } else if (url.endsWith('/moderator-prompts') && method === 'POST') {
        data = {
          promptId: 'custom-ic',
          displayName: '투자심의위원회',
          description: 'IC 규약',
          protocolKind: 'custom',
          instructions: '리스크 먼저 검토',
          builtIn: false,
          sha256: '9999aaaa',
          updatedAtMs: 5,
        };
      } else if (url.includes('/moderator-prompts/') && method === 'DELETE') {
        data = { promptId: 'custom-ic', deleted: true };
      }

      return Promise.resolve(
        new Response(JSON.stringify(data), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    };

    const client = new GatewayClient({ baseUrl: 'http://127.0.0.1:7979', fetchImpl });
    await client.submitDiscussionIntervention('disc-v02-001', '금리 전제 변경', undefined, {
      requestId: 'intv-99',
      kind: 'premise_override',
      premiseOverrideMode: 'restart_phase_immediately',
    });
    await client.resumeDiscussionSession('disc-v02-001', {
      pauseResolution: 'swap_model_and_resume',
      participantModelSwaps: [
        { participantId: 'seat-2', provider: 'agy', modelId: 'gemini-4-neon', effect: 'high' },
      ],
      extraCallBudget: 6,
    });
    await client.forkDiscussionSession('disc-v02-001', {
      upToTurnSeq: 0,
      upToPhaseId: 'phase-2-issues',
      branchLabel: '대안 분기',
    });
    await client.listModeratorSystemPrompts();
    const saved = await client.upsertModeratorSystemPrompt({
      promptId: 'custom-ic',
      displayName: '투자심의위원회',
      description: 'IC 규약',
      protocolKind: 'custom',
      instructions: '리스크 먼저 검토',
    });
    const deleted = await client.deleteModeratorSystemPrompt('custom-ic');

    expect(calls[0]?.body).toEqual({
      text: '금리 전제 변경',
      requestId: 'intv-99',
      kind: 'premise_override',
      premiseOverrideMode: 'restart_phase_immediately',
    });
    expect(calls[1]?.body).toMatchObject({
      pauseResolution: 'swap_model_and_resume',
      extraCallBudget: 6,
    });
    expect(calls[2]?.body).toMatchObject({
      upToTurnSeq: 0,
      upToPhaseId: 'phase-2-issues',
      branchLabel: '대안 분기',
    });
    expect(saved.promptId).toBe('custom-ic');
    expect(deleted.deleted).toBe(true);
  });
});
