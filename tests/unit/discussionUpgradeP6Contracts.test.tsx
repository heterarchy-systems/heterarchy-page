import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeDiscussionSessionResponse } from '../../src/renderer/api/decoders';
import { buildForkDiscussionWireBody } from '../../src/renderer/api/discussionGatewayHelpers';
import { GatewayHttpError } from '../../src/renderer/api/gatewayErrors';
import type {
  DiscussionAssistantReceipt,
  DiscussionOutcomeAxes,
} from '../../src/renderer/api/types';
import { DiscussionMultipartyPauseBanner } from '../../src/renderer/components/center/DiscussionMultipartyPauseBanner';
import { DiscussionOutcomePanel } from '../../src/renderer/components/center/DiscussionOutcomePanel';
import {
  DiscussionRoom,
  type DiscussionRoomHandle,
} from '../../src/renderer/components/center/DiscussionRoom';
import {
  formatEvidenceStatusLabel,
  summarizeSeatAssistantStatus,
} from '../../src/renderer/components/center/discussionMultipartyConfig';
import { extractIncompatibleResumeError } from '../../src/renderer/components/center/discussionRoomMultipartyHelpers';
import { buildDiscussionMarkdownExport } from '../../src/renderer/components/center/discussionSources';
import type { DiscussionRoomClient } from '../../src/renderer/components/center/runDiscussion';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';
import { WireDecodeError } from '../../src/shared/decode';

afterEach(() => {
  cleanup();
});

function makeBaseRawSession(): Record<string, unknown> {
  return {
    sessionId: 'disc-p6-001',
    requestId: 'req-p6-001',
    title: 'P6 업그레이드 계약 검증 토론',
    goal: '프롬프트 번들 호환성과 근거 영수증 분리 표시 검증',
    presetId: 'inquiry',
    harnessVersion: '2.0',
    status: 'partial',
    workspaceId: null,
    workspaceName: null,
    workspacePath: null,
    models: {
      a: {
        id: 'gpt-6.2-sol',
        label: 'GPT-6.2 Sol',
        provider: 'codex',
        modelId: 'gpt-6.2-sol',
        effect: 'high',
        assistantCount: 2,
        assistant: {
          id: 'gemini-4-neon',
          label: 'Gemini 4 Neon',
          provider: 'agy',
          modelId: 'gemini-4-neon',
          effect: 'high',
        },
      },
      moderator: {
        id: 'gpt-6.2-astra',
        label: 'GPT-6.2 Astra',
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        assistantCount: 0,
        assistant: null,
      },
      b: {
        id: 'gpt-6.2-sol',
        label: 'GPT-6.2 Sol',
        provider: 'codex',
        modelId: 'gpt-6.2-sol',
        effect: 'high',
        assistantCount: 1,
        assistant: {
          id: 'gpt-6.2-luna',
          label: 'GPT-6.2 Luna',
          provider: 'codex',
          modelId: 'gpt-6.2-luna',
          effect: 'high',
        },
      },
    },
    personas: { a: null, moderator: null, b: null },
    attachedSkills: [],
    enableWebSearch: false,
    roundCounter: 1,
    maxRounds: 4,
    steps: [],
    activeStep: null,
    activeSteps: [],
    turns: [
      {
        turnSeq: 1,
        role: 'a',
        model: 'gpt-6.2-sol',
        text: '공개 발제 본문입니다.',
        reasoningSummary: null,
        jobId: 'job-1',
        roundIndex: 1,
        stepLabel: 'P1',
        isSteering: false,
        events: [],
        latencyMs: 500,
        createdAtMs: 1_700_000_001,
      },
    ],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: true,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 2,
    parentSessionId: null,
    forkedFromTurnSeq: null,
    branchLabel: null,
    quotaExhaustedRole: null,
    adrReceipt: null,
    compactions: [],
    epochCompletions: [],
    latestCompletion: null,
    pendingExtension: null,
    lastInterventionReceipt: null,
    planHistory: [],
    outcomeAxes: {
      terminationAxis: '정상 종료',
      issueOutcomes: [],
      participationCompleteness: {
        complete: true,
        requiredTotal: 2,
        requiredCompleted: 2,
        missing: [],
      },
      evidenceStatus: 'source_verified',
      unreviewedIssueIds: [],
    },
    startedAtMs: 1_700_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_700_000_000,
    updatedAtMs: 1_700_000_010,
  };
}

describe('P6 Discussion wire decoders and fork payload contracts', () => {
  it('defaults omitted assistantReceipts, unresolvedQuestions, and evidenceReceipts to [] for legacy sessions', () => {
    const decoded = decodeDiscussionSessionResponse(makeBaseRawSession());
    expect(decoded.assistantReceipts).toEqual([]);
    expect(decoded.outcomeAxes?.unresolvedQuestions).toEqual([]);
    expect(decoded.outcomeAxes?.evidenceReceipts).toEqual([]);
  });

  it('decodes upgraded assistantReceipts, unresolvedQuestions, and evidenceReceipts and rejects malformed enums', () => {
    const raw = makeBaseRawSession();
    raw.assistantReceipts = [
      {
        receiptId: 'asst-1',
        participantId: 'seat-1',
        phaseId: 'phase-1',
        stepId: 'step-1',
        assistantIndex: 1,
        assistantTotal: 2,
        provider: 'agy',
        modelId: 'gemini-4-neon',
        status: 'skipped',
        reasonCode: 'budget_protected',
        inputSha256: 'abc123',
        budgetSettled: true,
        latencyMs: null,
        updatedAtMs: 1_700_000_005,
      },
    ];
    raw.outcomeAxes = {
      terminationAxis: '정상 종료',
      issueOutcomes: [],
      participationCompleteness: { complete: true, requiredTotal: 2, requiredCompleted: 2, missing: [] },
      evidenceStatus: 'source_verified',
      unreviewedIssueIds: [],
      unresolvedQuestions: [
        {
          questionId: 'q-1',
          issueId: 'iss-1',
          participantId: 'seat-2',
          question: '캐시 무효화 지연 상한은 몇 ms인가?',
          status: 'unanswered',
          reaskCount: 1,
          reasonCode: 'reask_limit_reached',
        },
      ],
      evidenceReceipts: [
        {
          sourceId: 'src-1',
          issueId: 'iss-1',
          claimId: 'clm-1',
          locator: 'src/engine.rs:42',
          mechanicalStatus: 'local_hash_verified',
          contentSha256: '0123456789abcdef',
          modelRelation: 'supports',
          evaluatedBy: 'moderator',
          reasonCode: null,
          verifiedAtMs: 1_700_000_006,
        },
      ],
    };

    const decoded = decodeDiscussionSessionResponse(raw);
    expect(decoded.assistantReceipts).toHaveLength(1);
    expect(decoded.assistantReceipts?.[0]?.status).toBe('skipped');
    expect(decoded.assistantReceipts?.[0]?.reasonCode).toBe('budget_protected');
    expect(decoded.outcomeAxes?.unresolvedQuestions?.[0]?.reaskCount).toBe(1);
    expect(decoded.outcomeAxes?.evidenceReceipts?.[0]?.mechanicalStatus).toBe('local_hash_verified');
    expect(decoded.outcomeAxes?.evidenceReceipts?.[0]?.modelRelation).toBe('supports');

    const badAssistantStatus = makeBaseRawSession();
    badAssistantStatus.assistantReceipts = [
      {
        receiptId: 'asst-bad',
        participantId: 'seat-1',
        phaseId: 'phase-1',
        stepId: 'step-1',
        assistantIndex: 1,
        assistantTotal: 1,
        provider: 'codex',
        modelId: 'gpt-6.2-luna',
        status: 'fabricated',
        reasonCode: null,
        inputSha256: 'abc',
        budgetSettled: false,
        latencyMs: null,
        updatedAtMs: 1,
      },
    ];
    expect(() => decodeDiscussionSessionResponse(badAssistantStatus)).toThrow(WireDecodeError);

    const badMechanical = makeBaseRawSession();
    badMechanical.outcomeAxes = {
      terminationAxis: '완료',
      issueOutcomes: [],
      participationCompleteness: { complete: true, requiredTotal: 1, requiredCompleted: 1, missing: [] },
      evidenceStatus: 'unverified',
      unreviewedIssueIds: [],
      evidenceReceipts: [
        {
          sourceId: 'src-bad',
          issueId: null,
          claimId: null,
          locator: 'missing.md',
          mechanicalStatus: 'truth_proven',
          contentSha256: null,
          modelRelation: null,
          evaluatedBy: null,
          reasonCode: null,
          verifiedAtMs: null,
        },
      ],
    };
    expect(() => decodeDiscussionSessionResponse(badMechanical)).toThrow(WireDecodeError);
  });

  it('serializes applyCurrentPromptBundle in fork wire body only when specified', () => {
    const omitted = buildForkDiscussionWireBody({ upToTurnSeq: 2, branchLabel: '분기 A' });
    expect('applyCurrentPromptBundle' in omitted).toBe(false);

    const explicit = buildForkDiscussionWireBody({
      upToTurnSeq: 2,
      branchLabel: '최신 번들 분기',
      applyCurrentPromptBundle: true,
    });
    expect(explicit.applyCurrentPromptBundle).toBe(true);
  });
});

describe('P6 Honest backstage assistant status rendering (AC08-AC09)', () => {
  it('never labels assistantCount > 0 with zero receipts as completed, and renders honest per-seat receipt states', () => {
    const waiting = summarizeSeatAssistantStatus(2, []);
    expect(waiting?.kind).toBe('waiting');
    expect(waiting?.badgeText).toContain('조사 대기');
    expect(waiting?.badgeText).not.toContain('완료');

    const receipts: readonly DiscussionAssistantReceipt[] = [
      {
        receiptId: 'r-1',
        participantId: 'seat-2',
        phaseId: 'phase-1',
        stepId: 'step-1',
        assistantIndex: 1,
        assistantTotal: 1,
        provider: 'codex',
        modelId: 'gpt-6.2-luna',
        status: 'skipped',
        reasonCode: 'budget_protected',
        inputSha256: 'hash-2',
        budgetSettled: true,
        latencyMs: null,
        updatedAtMs: 100,
      },
      {
        receiptId: 'r-2',
        participantId: 'seat-3',
        phaseId: 'phase-1',
        stepId: 'step-1',
        assistantIndex: 1,
        assistantTotal: 1,
        provider: 'codex',
        modelId: 'gpt-6.2-luna',
        status: 'failed',
        reasonCode: 'timeout',
        inputSha256: 'hash-3',
        budgetSettled: true,
        latencyMs: 30_000,
        updatedAtMs: 110,
      },
    ];

    const seat2Status = summarizeSeatAssistantStatus(
      1,
      receipts.filter((item) => item.participantId === 'seat-2'),
    );
    expect(seat2Status?.kind).toBe('skipped');
    expect(seat2Status?.badgeText).toContain('조사 생략');
    expect(seat2Status?.badgeText).toContain('예산 보호');

    const seat3Status = summarizeSeatAssistantStatus(
      1,
      receipts.filter((item) => item.participantId === 'seat-3'),
    );
    expect(seat3Status?.kind).toBe('failed');
    expect(seat3Status?.badgeText).toContain('조사 실패');
    expect(seat3Status?.badgeText).toContain('시간 초과');

    expect(summarizeSeatAssistantStatus(0, [])).toBeNull();
  });
});

describe('P6 Evidence verification scope, unresolved questions, and redacted Markdown export (AC09, AC13-AC15)', () => {
  it('distinguishes mechanical source receipt from model semantic relation and renders unresolved questions', () => {
    expect(formatEvidenceStatusLabel('source_verified')).toBe(
      '출처 영수증 확인됨 (내용 진위는 별개)',
    );
    expect(formatEvidenceStatusLabel('claim_compared')).toBe('모델 주장 대조 (독립 출처 미검증)');
    expect(formatEvidenceStatusLabel('unverified')).toBe('미확인 출처 포함');

    const outcomeAxes: DiscussionOutcomeAxes = {
      terminationAxis: '정상 종료',
      issueOutcomes: [],
      participationCompleteness: {
        complete: true,
        requiredTotal: 2,
        requiredCompleted: 2,
        missing: [],
      },
      evidenceStatus: 'source_verified',
      unreviewedIssueIds: [],
      evidenceReceipts: [
        {
          sourceId: 'src-local',
          issueId: 'iss-1',
          claimId: 'clm-1',
          locator: 'crates/discussion/engine.rs:100',
          mechanicalStatus: 'local_hash_verified',
          contentSha256: 'abcdef0123456789',
          modelRelation: 'supports',
          evaluatedBy: 'moderator',
          reasonCode: null,
          verifiedAtMs: 1_700_000_010,
        },
        {
          sourceId: 'src-failed',
          issueId: 'iss-1',
          claimId: null,
          locator: 'https://example.invalid/spec',
          mechanicalStatus: 'fetch_or_match_failed',
          contentSha256: null,
          modelRelation: 'insufficient',
          evaluatedBy: 'moderator',
          reasonCode: 'remote_fetch_blocked',
          verifiedAtMs: 1_700_000_011,
        },
      ],
      unresolvedQuestions: [
        {
          questionId: 'uq-1',
          issueId: 'iss-1',
          participantId: 'seat-2',
          question: '장애 시 롤백 RTO 근거는 무엇인가?',
          status: 'unanswered',
          reaskCount: 1,
          reasonCode: 'no_direct_answer_after_reask',
        },
      ],
    };

    render(<DiscussionOutcomePanel outcomeAxes={outcomeAxes} hasWorkspace={false} />);

    expect(screen.getByTestId('discussion-outcome-axis-evidence').textContent).toContain(
      '출처 영수증 확인됨 (내용 진위는 별개)',
    );
    expect(screen.getByTestId('discussion-evidence-mechanical-src-local').textContent).toContain(
      '로컬 파일 해시 검증됨',
    );
    expect(screen.getByTestId('discussion-evidence-relation-src-local').textContent).toContain(
      '지지 (모델 판단)',
    );
    expect(screen.getByTestId('discussion-evidence-mechanical-src-failed').textContent).toContain(
      '출처 조회·일치 실패',
    );
    expect(screen.getByTestId('discussion-evidence-relation-src-failed').textContent).toContain(
      '근거 불충분 (모델 판단)',
    );

    const questionRow = screen.getByTestId('discussion-unresolved-question-uq-1');
    expect(questionRow.textContent).toContain('iss-1');
    expect(questionRow.textContent).toContain('seat-2');
    expect(questionRow.textContent).toContain('미응답');
    expect(questionRow.textContent).toContain('재질문 1회');
    expect(questionRow.textContent).toContain('no_direct_answer_after_reask');

    const defaultModel = getModelCatalogSnapshot().defaultModel;
    const exported = buildDiscussionMarkdownExport({
      title: '공개 보고서',
      goal: '근거 영수증 분리 검증',
      workspaceName: null,
      models: {
        a: defaultModel,
        moderator: defaultModel,
        b: defaultModel,
      },
      turns: [
        {
          turnSeq: 1,
          role: 'a',
          model: 'gpt-6.2-sol',
          text: '공개 발언만 포함됩니다.',
          jobId: 'job-1',
        },
      ],
      conclusion: undefined,
      outcomeAxes,
      assistantReceipts: [
        {
          receiptId: 'asst-pub-1',
          participantId: 'seat-1',
          phaseId: 'phase-1',
          stepId: 'step-1',
          assistantIndex: 1,
          assistantTotal: 1,
          provider: 'agy',
          modelId: 'gemini-4-neon',
          status: 'completed',
          reasonCode: null,
          inputSha256: 'deadbeef',
          budgetSettled: true,
          latencyMs: 820,
          updatedAtMs: 1_700_000_009,
        },
      ],
    });
    expect(exported).toContain('출처 영수증 확인됨 (내용 진위는 별개)');
    expect(exported).toContain('로컬 파일 해시 검증됨');
    expect(exported).toContain('미해결 · 재질문 질문 기록');
    expect(exported).toContain('탐색 조수 실행 영수증 (공개 상태 요약)');
    expect(exported).not.toContain('privateBrief');
  });
});

describe('P6 Incompatible session resume -> explicit current-bundle fork escape hatch (AC04)', () => {
  it('extracts all three incompatible resume error codes and ignores unrelated errors', () => {
    for (const code of [
      'CORRUPT_PROMPT_SNAPSHOT',
      'UNSUPPORTED_PROMPT_BUNDLE',
      'UNREPRODUCIBLE_SESSION_INPUT',
    ] as const) {
      const info = extractIncompatibleResumeError(
        new GatewayHttpError(409, code, `Blocked by ${code}`, false),
      );
      expect(info).toEqual({ code, message: `Blocked by ${code}` });
    }
    expect(
      extractIncompatibleResumeError(new GatewayHttpError(500, 'INTERNAL_ERROR', 'boom', true)),
    ).toBeNull();
  });

  it('renders incompatible resume notice in pause banner and invokes one-click fork', () => {
    const onFork = vi.fn().mockResolvedValue(undefined);
    render(
      <DiscussionMultipartyPauseBanner
        participantFailures={[]}
        busy={false}
        incompatibleResumeError={{
          code: 'CORRUPT_PROMPT_SNAPSHOT',
          message: 'Saved prompt snapshot checksum mismatch',
        }}
        onForkWithCurrentPromptBundle={onFork}
      />,
    );

    const banner = screen.getByTestId('discussion-incompatible-resume-banner');
    expect(banner.textContent).toContain('CORRUPT_PROMPT_SNAPSHOT');
    expect(banner.textContent).toContain('프롬프트 스냅샷');

    fireEvent.click(screen.getByTestId('discussion-fork-current-bundle-btn'));
    expect(onFork).toHaveBeenCalledTimes(1);
  });

  describe('budget waiting and pause banner', () => {
    const waitingBudget = {
      debaterCount: 3,
      totalCallLimit: 15,
      closingReserveCalls: 4,
      draftReserveCalls: 1,
      generalPoolLimit: 10,
      generalCallsUsed: 10,
      closingCallsUsed: 0,
      assistantCallsUsed: 0,
      retryCallsUsed: 0,
      formatRepairCallsUsed: 0,
      extraReviewCyclesUsed: 0,
      maxExtraReviewCycles: 1,
      draftPublished: false,
      budgetExhaustedWaiting: true,
      requiredExtraCallsMin: 3,
      requiredExtraCallsMax: 6,
      waitingPhaseId: 'epoch-2:phase_3_rebuttal',
    };

    it('asks the budget question for the waiting round and maps each choice to a resume request', () => {
      const onResume = vi.fn().mockResolvedValue(undefined);
      render(
        <DiscussionMultipartyPauseBanner
          pauseReason="budget_waiting"
          pauseMessage="재반박 라운드를 실행하려면 호출 예산이 3회 더 필요합니다."
          participantFailures={[]}
          budget={waitingBudget}
          busy={false}
          onResumeMultiparty={onResume}
        />,
      );

      const banner = screen.getByTestId('discussion-multiparty-pause-banner');
      expect(banner.textContent).toContain('재반박 라운드: 예산이 부족합니다. 더 진행할까요?');
      expect(banner.textContent).toContain('재반박 라운드를 실행하려면 호출 예산이 3회 더 필요합니다.');
      expect(banner.textContent).not.toContain('budget_waiting');
      expect(screen.queryByTestId('discussion-pause-action-defer')).toBeNull();
      expect(screen.getByTestId('discussion-extra-budget-input')).toHaveValue(3);

      fireEvent.change(screen.getByTestId('discussion-extra-budget-input'), { target: { value: '500' } });
      expect(screen.getByTestId('discussion-extra-budget-input')).toHaveValue(128);
      fireEvent.change(screen.getByTestId('discussion-extra-budget-input'), { target: { value: '5' } });
      fireEvent.click(screen.getByTestId('discussion-approve-extra-budget-btn'));
      expect(onResume).toHaveBeenLastCalledWith({ extraCallBudget: 5, pauseResolution: 'retry' });

      fireEvent.click(screen.getByTestId('discussion-skip-extra-budget-btn'));
      expect(onResume).toHaveBeenLastCalledWith({ pauseResolution: 'retry' });

      fireEvent.click(screen.getByTestId('discussion-pause-action-finish-partial'));
      expect(onResume).toHaveBeenLastCalledWith({ pauseResolution: 'finish_partial' });
    });

    it('names a follow-up epoch wait and labels declining as ending the session', () => {
      const onResume = vi.fn().mockResolvedValue(undefined);
      render(
        <DiscussionMultipartyPauseBanner
          pauseReason="budget_waiting"
          participantFailures={[]}
          budget={{ ...waitingBudget, waitingPhaseId: 'epoch-2:phase_2_issue_structuring' }}
          busy={false}
          onResumeMultiparty={onResume}
        />,
      );
      const banner = screen.getByTestId('discussion-multiparty-pause-banner');
      expect(banner.textContent).toContain('후속 회차: 예산이 부족합니다. 더 진행할까요?');
      const skip = screen.getByTestId('discussion-skip-extra-budget-btn');
      expect(skip.textContent).toBe('추가 없이 종료');
      fireEvent.click(skip);
      expect(onResume).toHaveBeenLastCalledWith({ pauseResolution: 'retry' });
    });

    it('never prints a raw pause reason code and falls back to a localized label', () => {
      render(
        <DiscussionMultipartyPauseBanner
          pauseReason="review_required"
          participantFailures={[]}
          busy={false}
          onResumeMultiparty={vi.fn().mockResolvedValue(undefined)}
        />,
      );
      const banner = screen.getByTestId('discussion-multiparty-pause-banner');
      expect(banner.textContent).not.toContain('review_required');
      expect(banner.textContent).toContain('검증이 끝나지 않은 단계가 있어 일시정지했습니다');
      expect(screen.getByTestId('discussion-pause-action-defer')).toBeTruthy();
    });
  });

  it('surfaces one-click applyCurrentPromptBundle fork in DiscussionRoom when resume fails with 409', async () => {
    const initialSession = decodeDiscussionSessionResponse(makeBaseRawSession());
    const forkedSession = decodeDiscussionSessionResponse({
      ...makeBaseRawSession(),
      sessionId: 'disc-p6-forked',
      status: 'completed',
      stoppedByUser: false,
      parentSessionId: initialSession.sessionId,
      forkedFromTurnSeq: 1,
      branchLabel: '최신 프롬프트 번들 분기',
    });

    const resumeSession = vi.fn().mockRejectedValue(
      new GatewayHttpError(
        409,
        'UNSUPPORTED_PROMPT_BUNDLE',
        'Prompt bundle schema v1 is not resumable in-place',
        false,
      ),
    );
    const forkSession = vi.fn().mockResolvedValue(forkedSession);

    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn().mockResolvedValue({
        schemaVersion: 1,
        harnessId: 'heterarchy',
        version: '2.0',
        activePresetId: 'inquiry',
        presets: [
          {
            id: 'inquiry',
            displayName: '탐구·설명',
            description: '설명',
            defaultMaxRounds: 4,
          },
        ],
        defaultMaxRounds: 4,
        system: {
          participantPreamble: '',
          untrustedTurnsGuard: '',
          citationHarness: '',
          injectedSteeringPrefix: '',
        },
        convergenceGate: {
          concludedTag: '',
          continueTag: '',
          gateInstructionTemplate: '',
          finalSynthesisInstruction: '',
        },
        initialSteps: [],
        adaptiveRoundSteps: [],
        humanFollowupSteps: [],
        injectedSteeringStep: {
          role: 'moderator',
          shortLabel: 'S',
          title: 'S',
          instruction: '',
        },
      }),
      createSession: vi.fn(),
      streamSession: vi.fn().mockResolvedValue(undefined),
      submitIntervention: vi.fn(),
      stopSession: vi.fn(),
      getSession: vi.fn().mockResolvedValue(initialSession),
      resumeSession,
      forkSession,
    };

    const controllerRef = createRef<DiscussionRoomHandle>();
    render(
      <DiscussionRoom
        active={true}
        controllerRef={controllerRef}
        discussionClient={client}
        activeWorkspaceId={null}
        activeWorkspaceName={null}
        activeWorkspacePath={null}
        skills={[]}
        profiles={[]}
        cliSettings={null}
      />,
    );

    act(() => {
      controllerRef.current?.restoreSession({
        sessionId: initialSession.sessionId,
        requestId: initialSession.requestId,
        workspaceId: null,
        workspaceName: null,
        workspacePath: null,
        title: initialSession.title,
        goal: initialSession.goal,
        presetId: initialSession.presetId,
        maxRounds: initialSession.maxRounds,
        enableWebSearch: false,
        models: {
          a: getModelCatalogSnapshot().defaultModel,
          moderator: getModelCatalogSnapshot().defaultModel,
          b: getModelCatalogSnapshot().defaultModel,
        },
        effects: { a: 'high', moderator: 'high', b: 'high' },
        attachedSkillIds: [],
        steps: [],
        turns: [
          {
            turnSeq: 1,
            role: 'a',
            model: getModelCatalogSnapshot().defaultModel.id,
            text: '공개 발제 본문입니다.',
            jobId: 'job-1',
          },
        ],
        status: 'partial',
        result: {
          requestId: initialSession.requestId,
          status: 'partial',
          turns: [
            {
              turnSeq: 1,
              role: 'a',
              model: getModelCatalogSnapshot().defaultModel.id,
              text: '공개 발제 본문입니다.',
              jobId: 'job-1',
            },
          ],
          stoppedByUser: true,
        },
        unavailableMessage: null,
        stoppedByUser: true,
        roundCounter: 1,
        updatedAtMs: initialSession.updatedAtMs,
      });
    });

    const resumeBtn = await screen.findByTestId('discussion-quick-resume-button');
    fireEvent.click(resumeBtn);

    const incompatibleBanner = await screen.findByTestId('discussion-incompatible-resume-banner');
    expect(incompatibleBanner.textContent).toContain('UNSUPPORTED_PROMPT_BUNDLE');

    fireEvent.click(screen.getByTestId('discussion-fork-current-bundle-btn'));
    await waitFor(() => {
      expect(forkSession).toHaveBeenCalledTimes(1);
    });
    expect(forkSession).toHaveBeenCalledWith(
      initialSession.sessionId,
      expect.objectContaining({
        upToTurnSeq: 1,
        applyCurrentPromptBundle: true,
      }),
    );
  });
});
