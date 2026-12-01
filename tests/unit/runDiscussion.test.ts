import { describe, expect, it, vi } from 'vitest';
import {
  decodeDiscussionHarnessTemplate,
  decodeDiscussionSessionResponse,
  decodeDiscussionStreamFrame,
} from '../../src/renderer/api/decoders';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
} from '../../src/renderer/api/types';
import { DEFAULT_BENCHMARK_MODEL } from '../../src/renderer/config/modelCatalog';
import {
  buildDiscussionMarkdownExport,
  collectUniqueVerificationTargets,
  extractDiscussionSourcesByParticipant,
  sanitizeDiscussionExportFilename,
} from '../../src/renderer/components/center/discussionSources';
import {
  collectLiveActivities,
  deriveClientFallbackCompactions,
  DISCUSSION_PROMPT_BUDGET_BYTES,
  DISCUSSION_PROMPT_BUDGET_CHARS,
  sessionToActiveStep,
  sessionToActiveSteps,
  sessionToResult,
  sessionToTurns,
  toCreateDiscussionSessionRequest,
  type DiscussionRequest,
} from '../../src/renderer/components/center/runDiscussion';

function makeHarnessFixture(presetId = 'standard-debate'): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '1.0.0',
    activePresetId: presetId,
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 심층 토론',
        description: '기본 3자 토론',
        defaultMaxRounds: 4,
      },
      {
        id: 'architecture-critique',
        displayName: '아키텍처 감사·비평',
        description: '설계 검증 집중',
        defaultMaxRounds: 3,
      },
    ],
    defaultMaxRounds: presetId === 'architecture-critique' ? 3 : 4,
    system: {
      participantPreamble: '읽기 전용 근거 검증 원칙',
      untrustedTurnsGuard: '신뢰 경계 규약',
      citationHarness: 'Markdown 링크 인용 원칙',
      injectedSteeringPrefix: '사용자 실시간 중재 지시',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: '현재 {{round}} / 최대 {{max_rounds}} 라운드 판정',
      finalSynthesisInstruction: '최종 결론 정리',
    },
    initialSteps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        convergenceGate: false,
        shortLabel: 'A 초안',
        title: '참가자 A 독립 초안',
        instruction: '독립 분석 제시',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        convergenceGate: false,
        shortLabel: 'B 반론',
        title: '참가자 B 반론·대안',
        instruction: '대안 제시',
      },
    ],
    adaptiveRoundSteps: [
      {
        role: 'a',
        convergenceGate: false,
        shortLabel: 'R{{round}} A',
        title: '심층 보강',
        finalShortLabel: null,
        finalTitle: null,
        instruction: '근거 보강',
      },
    ],
    humanFollowupSteps: [
      {
        role: 'moderator',
        convergenceGate: false,
        shortLabel: '사용자 중재',
        title: '사용자 개입 조율',
        instruction: '개입 반영',
      },
    ],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '중재자 방향 전환',
      instruction: '사용자 지시 정리',
    },
  };
}

function makeRawSessionWire(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    sessionId: 'disc-session-1',
    requestId: 'req-discussion-1',
    title: '단순화 전략',
    goal: '첫 작업을 어떻게 단순화할까?',
    presetId: 'standard-debate',
    harnessVersion: '1.0.0',
    status: 'completed',
    workspaceId: '11111111-1111-4111-8111-111111111111',
    workspaceName: 'herterarchy',
    workspacePath: '/Users/dev/herterarchy',
    models: {
      a: {
        id: 'gpt-participant-a',
        label: 'Participant A',
        provider: 'codex',
        modelId: 'gpt-participant-a',
        effect: 'high',
      },
      moderator: {
        id: 'gemini-4-carbon',
        label: 'Moderator',
        provider: 'agy',
        modelId: 'gemini-4-carbon',
        effect: 'extra',
      },
      b: {
        id: 'gpt-participant-b',
        label: 'Participant B',
        provider: 'codex',
        modelId: 'gpt-participant-b',
        effect: 'medium',
      },
    },
    attachedSkills: ['codex-heterarchy'],
    enableWebSearch: true,
    roundCounter: 2,
    maxRounds: 4,
    steps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        convergenceGate: false,
        isSteering: false,
        shortLabel: 'A 초안',
        title: '참가자 A 독립 초안',
        instruction: '초안 작성',
        status: 'completed',
      },
      {
        stepIndex: 1,
        round: 2,
        role: 'moderator',
        opening: false,
        convergenceGate: true,
        isSteering: true,
        shortLabel: '스티어링',
        title: '중재자 최종 종합',
        instruction: '결론 도출',
        status: 'completed',
      },
    ],
    activeStep: null,
    turns: [
      {
        turnSeq: 1,
        role: 'a',
        model: 'gpt-participant-a',
        text: '초안 제안 본문',
        reasoningSummary: '핵심 근거 검토 완료',
        jobId: 'job-a-1',
        roundIndex: 1,
        stepLabel: 'A 초안',
        isSteering: false,
        events: [{ sequence: 1, event_type: 'turn.completed', item_type: null, status: 'completed' }],
        createdAtMs: 1_795_000_000_100,
      },
      {
        turnSeq: 2,
        role: 'human',
        model: '사용자 중재',
        text: '운영 복잡도를 최소화해줘',
        reasoningSummary: null,
        jobId: 'human-1',
        roundIndex: 2,
        stepLabel: null,
        isSteering: true,
        events: [],
        createdAtMs: 1_795_000_000_200,
      },
      {
        turnSeq: 3,
        role: 'moderator',
        model: 'gemini-4-carbon',
        text: '최종 중재 결론',
        reasoningSummary: null,
        jobId: 'job-mod-2',
        roundIndex: 2,
        stepLabel: '스티어링',
        isSteering: true,
        events: [],
        createdAtMs: 1_795_000_000_300,
      },
    ],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: true,
    revision: 4,
    startedAtMs: 1_795_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_000_300,
    ...overrides,
  };
}

function makeSessionFixture(
  overrides: Partial<DiscussionSessionResponse> = {},
): DiscussionSessionResponse {
  return {
    ...decodeDiscussionSessionResponse(makeRawSessionWire()),
    ...overrides,
  };
}

describe('Orchestration-backed Discussion contract & client', () => {
  it('decodes canonical harness & session payloads and rejects invalid roles', () => {
    const rawHarness = makeHarnessFixture('architecture-critique');
    const decodedHarness = decodeDiscussionHarnessTemplate(rawHarness);
    expect(decodedHarness.activePresetId).toBe('architecture-critique');
    expect(decodedHarness.presets.map((p) => p.id)).toEqual([
      'standard-debate',
      'architecture-critique',
    ]);

    const rawSession = makeRawSessionWire();
    const decodedSession = decodeDiscussionSessionResponse(rawSession);
    expect(decodedSession.sessionId).toBe('disc-session-1');
    expect(decodedSession.favorite).toBe(true);
    expect(decodedSession.turns[0]?.events[0]?.eventType).toBe('turn.completed');

    expect(() =>
      decodeDiscussionSessionResponse({
        ...rawSession,
        status: 'invented_status',
      }),
    ).toThrow(/unexpected enum value/);

    expect(() =>
      decodeDiscussionHarnessTemplate({
        ...rawHarness,
        injectedSteeringStep: {
          ...rawHarness.injectedSteeringStep,
          role: 'observer',
        },
      }),
    ).toThrow(/unexpected enum value/);
  });

  it('serializes CreateDiscussionSessionRequest with explicit nulls for StrictSchemaModel compatibility', () => {
    const req: DiscussionRequest = {
      requestId: 'req-123',
      goal: '핵심 설계 결정',
      models: {
        a: { ...DEFAULT_BENCHMARK_MODEL, id: 'gpt-6.2-sol', provider: 'codex' },
        moderator: { ...DEFAULT_BENCHMARK_MODEL, id: 'gemini-4-carbon', provider: 'agy' },
        b: { ...DEFAULT_BENCHMARK_MODEL, id: 'gpt-6.1-terra', provider: 'codex' },
      },
      effects: {
        a: 'ultra',
        moderator: 'high',
        b: 'medium',
      },
    };
    const wire: CreateDiscussionSessionRequest = toCreateDiscussionSessionRequest(req);
    expect(wire.presetId).toBeNull();
    expect(wire.maxRounds).toBeNull();
    expect(wire.workspaceId).toBeNull();
    expect(wire.workspaceName).toBeNull();
    expect(wire.workspacePath).toBeNull();
    expect(wire.models.moderator.provider).toBe('agy');
    expect(wire.models.a.label).toBe(DEFAULT_BENCHMARK_MODEL.displayName);
    expect('presetId' in wire && 'workspaceId' in wire && 'workspacePath' in wire).toBe(true);
  });

  it('fails closed on getDiscussionHarnessTemplate errors instead of falling back to local static templates', async () => {
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: vi.fn<typeof fetch>(() =>
        Promise.resolve(
          new Response(JSON.stringify({ code: 'UNAVAILABLE', message: 'Orchestration down' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
      ),
    });

    await expect(client.getDiscussionHarnessTemplate('architecture-critique')).rejects.toThrow(
      /Orchestration down/,
    );
  });

  it('streams snapshot, live_event, and done SSE frames cleanly from GatewayClient.streamDiscussion', async () => {
    const runningRaw = makeRawSessionWire({
      status: 'running',
      activeStep: {
        stepIndex: 0,
        role: 'a',
        model: 'gpt-participant-a',
        label: 'A 초안',
        title: '참가자 A 독립 초안',
        round: 1,
      },
    });
    const completedRaw = makeRawSessionWire({ status: 'completed' });
    const encoder = new TextEncoder();
    const ssePayload = [
      `event: snapshot\ndata: ${JSON.stringify(runningRaw)}\n\n`,
      `event: live_event\ndata: ${JSON.stringify({
        sessionId: 'disc-session-1',
        revision: 2,
        stepIndex: 0,
        role: 'a',
        event: {
          sequence: 1,
          eventType: 'item.started',
          itemType: 'command_execution',
          status: 'in_progress',
          actionKind: 'files',
          actionLabel: '파일 읽는 중',
          detail: 'src/lib.rs',
          reasoningSummary: null,
          textPreview: null,
        },
      })}\n\n`,
      `event: snapshot\ndata: ${JSON.stringify(completedRaw)}\n\n`,
      `event: done\ndata: ${JSON.stringify({
        sessionId: 'disc-session-1',
        revision: 4,
        status: 'completed',
      })}\n\n`,
    ].join('');

    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      expect(url).toContain('/diagnostics/console/discussions/disc-session-1/stream');
      return Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(encoder.encode(ssePayload));
              controller.close();
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
      );
    });

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: fetchMock,
    });

    const kinds: string[] = [];
    await client.streamDiscussion('disc-session-1', (frame) => {
      kinds.push(frame.kind);
    });
    expect(kinds).toEqual(['snapshot', 'live_event', 'snapshot', 'done']);
    expect(
      decodeDiscussionStreamFrame({
        event: 'unknown_keepalive',
        data: '{}',
        id: null,
        retry: null,
      }),
    ).toBeNull();
  });

  it('projects turns, steering metadata, live activity filtering, and unavailable results without mutating completed records', () => {
    const session = makeSessionFixture({
      status: 'unavailable',
      unavailableMessage: 'Runner timeout reached',
    });
    const activities = collectLiveActivities([
      {
        sequence: 1,
        eventType: 'step.started',
        itemType: null,
        status: null,
        actionKind: 'lifecycle',
        actionLabel: '시작됨',
        detail: null,
        reasoningSummary: null,
        textPreview: null,
      },
      {
        sequence: 2,
        eventType: 'item.started',
        itemType: 'command_execution',
        status: 'in_progress',
        actionKind: 'files',
        actionLabel: '파일 읽는 중',
        detail: 'wire.rs',
        reasoningSummary: null,
        textPreview: null,
      },
    ]);
    expect(activities).toEqual([{ actionKind: 'files', label: '파일 읽는 중', detail: 'wire.rs' }]);

    const turns = sessionToTurns(session, new Map([['job-a-1', activities]]));
    expect(turns[0]?.stepIndex).toBe(0);
    expect(turns[0]?.effect).toBe('high');
    expect(turns[0]?.activityLog).toEqual(activities);
    expect(turns[1]?.role).toBe('human');
    expect(turns[1]?.effect).toBeUndefined();
    expect(turns[2]?.isModeratorSteering).toBe(true);
    expect(turns[2]?.stepIndex).toBe(1);

    const projectedResult = sessionToResult(session, turns);
    expect(projectedResult?.status).toBe('partial');
    expect(projectedResult?.error).toBe('Runner timeout reached');

    const active = sessionToActiveStep(
      makeSessionFixture({
        status: 'running',
        activeStep: {
          stepIndex: 1,
          role: 'moderator',
          model: 'gemini-4-carbon',
          label: '스티어링',
          title: '중재자 최종 종합',
          round: 2,
        },
      }),
    );
    expect(active?.totalSteps).toBe(2);
    expect(active?.effect).toBe('extra');
  });

  it('maps v2 personas, maxRounds, enableWebSearch, and blind parallel activeSteps without colliding turn step indices', () => {
    const wire = toCreateDiscussionSessionRequest({
      requestId: '  req-v2  ',
      goal: '캐시 무효화 설계',
      presetId: 'blind-parallel-opening',
      maxRounds: 5,
      enableWebSearch: false,
      models: {
        a: DEFAULT_BENCHMARK_MODEL,
        moderator: {
          ...DEFAULT_BENCHMARK_MODEL,
          id: 'gemini-4-carbon',
          provider: 'agy',
          displayName: 'Gemini 4 Carbon',
          effects: ['high'],
          defaultEffect: 'high',
        },
        b: {
          ...DEFAULT_BENCHMARK_MODEL,
          id: 'claude-sonnet-5-5',
          provider: 'agy',
          displayName: 'Claude 5.5',
          effects: ['high'],
          defaultEffect: 'high',
        },
      },
      effects: { a: 'high', moderator: 'high', b: 'high' },
      personas: {
        triadPersonaId: 'sec-vs-perf',
        a: 'perf-architect',
        moderator: 'principal-mod',
        b: 'security-auditor',
      },
    });
    expect(wire.requestId).toBe('req-v2');
    expect(wire.maxRounds).toBe(5);
    expect(wire.enableWebSearch).toBe(false);
    expect(wire.personas).toEqual({
      triadPersonaId: 'sec-vs-perf',
      a: 'perf-architect',
      moderator: 'principal-mod',
      b: 'security-auditor',
    });

    const parallelSession = makeSessionFixture({
      status: 'running',
      steps: [
        {
          stepIndex: 0,
          round: 1,
          role: 'a',
          opening: true,
          blindParallel: true,
          convergenceGate: false,
          isSteering: false,
          shortLabel: '1R 블라인드 A',
          title: 'A 독립 초안',
          instruction: '독립 작성',
          status: 'running',
        },
        {
          stepIndex: 1,
          round: 1,
          role: 'b',
          opening: true,
          blindParallel: true,
          convergenceGate: false,
          isSteering: false,
          shortLabel: '1R 블라인드 B',
          title: 'B 독립 초안',
          instruction: '독립 작성',
          status: 'running',
        },
      ],
      activeSteps: [
        {
          stepIndex: 0,
          role: 'a',
          model: 'gpt-6.2-sol',
          label: '1R 블라인드 A',
          title: 'A 독립 초안',
          round: 1,
        },
        {
          stepIndex: 1,
          role: 'b',
          model: 'gemini-4-carbon',
          label: '1R 블라인드 B',
          title: 'B 독립 초안',
          round: 1,
        },
      ],
      turns: [
        {
          turnSeq: 1,
          role: 'a',
          model: 'gpt-6.2-sol',
          stepLabel: '1R 블라인드 A',
          roundIndex: 1,
          isSteering: false,
          text: 'A 독립 근거 [cache.ts](file:///repo/src/cache.ts#L10-L24)',
          jobId: 'job-par-a',
          latencyMs: 1420,
          createdAtMs: 1_700_000_000_000,
          reasoningSummary: null,
          events: [],
        },
        {
          turnSeq: 2,
          role: 'b',
          model: 'gemini-4-carbon',
          stepLabel: '1R 블라인드 B',
          roundIndex: 1,
          isSteering: false,
          text: 'B 독립 근거 `src/store.rs:5-12`',
          jobId: 'job-par-b',
          latencyMs: 980,
          createdAtMs: 1_700_000_001_000,
          reasoningSummary: null,
          events: [],
        },
      ],
    });

    const activeSteps = sessionToActiveSteps(parallelSession);
    expect(activeSteps.map((item) => `${item.role}:${String(item.stepIndex)}`)).toEqual([
      'a:0',
      'b:1',
    ]);

    const turns = sessionToTurns(parallelSession);
    expect(turns[0]?.stepIndex).toBe(0);
    expect(turns[0]?.latencyMs).toBe(1420);
    expect(turns[1]?.stepIndex).toBe(1);
    expect(turns[1]?.turnSeq).toBe(2);
  });

  it('extracts line ranges, unique verification targets, markdown export, and safe export filenames', () => {
    const models = {
      a: DEFAULT_BENCHMARK_MODEL,
      moderator: DEFAULT_BENCHMARK_MODEL,
      b: DEFAULT_BENCHMARK_MODEL,
    };
    const turns = [
      {
        turnSeq: 1,
        role: 'a' as const,
        model: 'gpt-6.2-sol',
        text: '근거 [service.ts](src/service.ts#L12-L20) 및 `src/store.ts:30-35`와 https://example.com/spec',
        jobId: 'j1',
      },
      {
        turnSeq: 2,
        role: 'moderator' as const,
        model: 'gpt-6.2-sol',
        text: '최종 결정: 하이브리드 캐시 전략 적용',
        jobId: 'j2',
      },
    ];

    const extracted = extractDiscussionSourcesByParticipant(turns, models);
    const aSources = extracted.groups[0]?.sources ?? [];
    expect(aSources.some((s) => s.kind === 'file' && s.startLine === 12 && s.endLine === 20)).toBe(true);
    expect(aSources.some((s) => s.kind === 'file' && s.startLine === 30 && s.endLine === 35)).toBe(true);
    expect(aSources.some((s) => s.kind === 'web' && s.rawTarget === 'https://example.com/spec')).toBe(
      true,
    );

    const targets = collectUniqueVerificationTargets(extracted.groups);
    expect(targets).toContain('src/service.ts#L12-L20');
    expect(targets).toContain('src/store.ts:30-35');
    expect(targets).toContain('https://example.com/spec');

    const md = buildDiscussionMarkdownExport({
      title: '캐시/전략: 검토?',
      goal: '캐시 전략 비교',
      workspaceName: 'heterarchy',
      models,
      turns,
      conclusion: turns[1],
    });
    expect(md).toContain('# 캐시/전략: 검토?');
    expect(md).toContain('## 토론 결론 (중재 종합 결론)');
    expect(md).toContain('최종 결정: 하이브리드 캐시 전략 적용');

    expect(sanitizeDiscussionExportFilename('cache/design: v2?\u0007')).toBe('cache-design- v2--.md');
    expect(sanitizeDiscussionExportFilename('report.md')).toBe('report.md');
  });

  it('derives client fallback compactions per round and omits middle A/B turns only when prompt budget is exceeded', () => {
    expect(deriveClientFallbackCompactions('목표', [])).toEqual([]);

    const livePartial = deriveClientFallbackCompactions('아키텍처 비교', [
      { turnSeq: 1, role: 'a', model: 'gpt-6.2-sol', text: 'A 1차 제안', jobId: 'j1' },
    ]);
    expect(livePartial).toHaveLength(1);
    expect(livePartial[0]?.roundIndex).toBe(1);
    expect(livePartial[0]?.upToTurnSeq).toBe(1);
    expect(livePartial[0]?.anchoredTurnSeqs).toEqual([1]);
    expect(livePartial[0]?.omittedTurnSeqs).toEqual([]);

    const hugeFiller = 'x'.repeat(90_000);
    const overBudgetCompactions = deriveClientFallbackCompactions('대규모 컨텍스트 압축', [
      { turnSeq: 1, role: 'a', model: 'gpt-6.2-sol', text: '핵심 오프닝 턴', jobId: 'j1' },
      { turnSeq: 2, role: 'b', model: 'gpt-6-astra', text: hugeFiller, jobId: 'j2' },
      { turnSeq: 3, role: 'moderator', model: 'gemini-4-carbon', text: '1R 중재 결론', jobId: 'j3' },
      { turnSeq: 4, role: 'human', model: '사용자 중재', text: '인간 개입', jobId: 'j4' },
      { turnSeq: 5, role: 'a', model: 'gpt-6.2-sol', text: hugeFiller, jobId: 'j5' },
      { turnSeq: 6, role: 'moderator', model: 'gemini-4-carbon', text: '2R 최종 결론', jobId: 'j6' },
    ]);
    expect(overBudgetCompactions).toHaveLength(2);
    const latest = overBudgetCompactions[1];
    expect(latest?.budgetChars).toBe(DISCUSSION_PROMPT_BUDGET_CHARS);
    expect(latest?.budgetBytes).toBe(DISCUSSION_PROMPT_BUDGET_BYTES);
    expect(latest?.anchoredTurnSeqs).toEqual([1, 3, 4, 6]);
    expect(latest?.omittedTurnSeqs).toEqual([2]);
  });
});
