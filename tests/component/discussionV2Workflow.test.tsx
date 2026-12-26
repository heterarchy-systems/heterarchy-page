import { installDesktopBridge } from '../helpers/desktopBridgeStub';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HeterarchyDesktopBridge } from '../../src/shared/ipc';
import { createStubDesktopBridge } from '../helpers/desktopBridgeStub';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  CreateDiscussionSessionRequest,
  DiscussionAdrDraftResponse,
  DiscussionHarnessTemplate,
  DiscussionPersonaItem,
  DiscussionSessionResponse,
  DiscussionStreamFrame,
} from '../../src/renderer/api/types';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
  type DiscussionRoomHandle,
} from '../../src/renderer/components/center/DiscussionRoom';
import { triggerDesktopNotification } from '../../src/renderer/api/desktopNotifications';
import {
  NOTIFICATION_HISTORY_STORAGE_KEY,
  NOTIFICATION_RETENTION_MS,
} from '../../src/renderer/stores/notificationCenterStore';
import { requireLoadedModelCatalog } from '../../src/renderer/config/modelCatalog';
import { TEST_PROJECT } from '../fixtures/consoleProject';

function setDesktopBridgeStub(bridge: HeterarchyDesktopBridge | undefined): void {
  Object.defineProperty(window, 'heterarchyDesktop', {
    configurable: true,
    value: bridge,
  });
}

function makeStubBridge(
  sendNotificationSpy?: (input: { readonly title: string; readonly body: string }) => void,
): HeterarchyDesktopBridge {
  return createStubDesktopBridge({
    pickedPath: '/Users/dev/demo-repo',
    ...(sendNotificationSpy !== undefined
      ? {
          overrides: {
            sendNotification: (input) => {
              sendNotificationSpy(input);
              return Promise.resolve(true);
            },
          },
        }
      : {}),
  });
}

function makeHarness(presetId = 'standard-debate'): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.0.0',
    activePresetId: presetId,
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 심층 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 3,
      },
      {
        id: 'blind-parallel-opening',
        displayName: '1R 독립 블라인드 토론',
        description: '1라운드 A/B 독립 병렬 응답',
        defaultMaxRounds: 4,
      },
    ],
    defaultMaxRounds: presetId === 'blind-parallel-opening' ? 4 : 3,
    system: {
      participantPreamble: '읽기 전용 근거 검증 원칙',
      untrustedTurnsGuard: '신뢰 경계 규약',
      citationHarness: '인용 링크 규약',
      injectedSteeringPrefix: '사용자 중재',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: '현재 {{round}}/{{max_rounds}}',
      finalSynthesisInstruction: '최종 결론 작성',
    },
    initialSteps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        blindParallel: presetId === 'blind-parallel-opening',
        convergenceGate: false,
        shortLabel: '1R 독립 초안 A',
        title: '참가자 A 독립 초안',
        instruction: '독립 작성',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        blindParallel: presetId === 'blind-parallel-opening',
        convergenceGate: false,
        shortLabel: '1R 독립 초안 B',
        title: '참가자 B 독립 초안',
        instruction: '독립 작성',
      },
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        blindParallel: false,
        convergenceGate: true,
        shortLabel: '결론',
        title: '중재자 최종 종합',
        instruction: '결론 도출',
      },
    ],
    adaptiveRoundSteps: [
      { role: 'a', convergenceGate: false, shortLabel: 'R{{round}} A', title: '심층 A', finalShortLabel: null, finalTitle: null, instruction: '보강' },
      { role: 'b', convergenceGate: false, shortLabel: 'R{{round}} B', title: '심층 B', finalShortLabel: null, finalTitle: null, instruction: '보강' },
      { role: 'moderator', convergenceGate: true, shortLabel: 'R{{round}} 판정', title: '판정', finalShortLabel: '최종 결론', finalTitle: '최종 종합 결론', instruction: '판정' },
    ],
    humanFollowupSteps: [
      { role: 'moderator', convergenceGate: false, shortLabel: '중재 반영', title: '중재자 개입 반영', instruction: '개입 정리' },
      { role: 'a', convergenceGate: false, shortLabel: 'A 후속', title: 'A 후속', instruction: '후속' },
      { role: 'b', convergenceGate: false, shortLabel: 'B 후속', title: 'B 후속', instruction: '후속' },
      { role: 'moderator', convergenceGate: false, shortLabel: '최종 종합', title: '최종 결론', instruction: '결론' },
    ],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '중재자 방향 전환',
      instruction: '방향 전환',
    },
  };
}

const SAMPLE_PERSONAS: readonly DiscussionPersonaItem[] = [
  {
    personaId: 'perf-architect',
    displayName: '성능 아키텍트',
    description: '지연·메모리 집중 검토',
    roleScope: 'a',
    instructions: '지연시간과 캐시 히트율을 우선 검토하세요.',
    seats: null,
    builtIn: false,
    updatedAtMs: 1_700_000_000_000,
  },
  {
    personaId: 'security-auditor',
    displayName: '보안 감사관',
    description: '권한 경계 집중 검토',
    roleScope: 'b',
    instructions: '인가 경계와 크로스 사이트 공격 벡터를 검증하세요.',
    seats: null,
    builtIn: false,
    updatedAtMs: 1_700_000_000_000,
  },
  {
    personaId: 'principal-mod',
    displayName: '수석 중재자',
    description: '상충 트레이드오프 조정',
    roleScope: 'moderator',
    instructions: '근거 일치 여부로 결론을 도출하세요.',
    seats: null,
    builtIn: true,
    updatedAtMs: 1_700_000_000_000,
  },
  {
    personaId: 'sec-vs-perf',
    displayName: '보안 vs 성능 3인 세트',
    description: '아키텍트 · 중재자 · 보안감사 세트',
    roleScope: 'triad',
    instructions: '3인 세트 적용',
    seats: {
      a: 'perf-architect',
      moderator: 'principal-mod',
      b: 'security-auditor',
    },
    builtIn: true,
    updatedAtMs: 1_700_000_000_000,
  },
];

function makeSession(
  req: CreateDiscussionSessionRequest,
  overrides: Partial<DiscussionSessionResponse> = {},
): DiscussionSessionResponse {
  const now = 1_700_000_000_000;
  return {
    sessionId: 'disc-v2-1',
    requestId: req.requestId ?? 'req-v2-1',
    title: req.goal.slice(0, 48),
    goal: req.goal,
    presetId: req.presetId ?? 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'completed',
    workspaceId: req.workspaceId ?? 'ws-1',
    workspaceName: req.workspaceName ?? 'heterarchy',
    workspacePath: req.workspacePath ?? '/Users/dev/herterarchy',
    models: req.models,
    attachedSkills: req.attachedSkills,
    enableWebSearch: req.enableWebSearch,
    roundCounter: 2,
    maxRounds: req.maxRounds ?? 3,
    steps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        blindParallel: true,
        convergenceGate: false,
        isSteering: false,
        shortLabel: '1R A',
        title: '참가자 A 1R',
        instruction: '독립 분석',
        status: 'completed',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        blindParallel: true,
        convergenceGate: false,
        isSteering: false,
        shortLabel: '1R B',
        title: '참가자 B 1R',
        instruction: '독립 반론',
        status: 'completed',
      },
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        blindParallel: false,
        convergenceGate: true,
        isSteering: false,
        shortLabel: '결론',
        title: '중재자 최종 종합',
        instruction: '결론 정리',
        status: 'completed',
      },
    ],
    activeStep: null,
    turns: [
      {
        turnSeq: 1,
        role: 'a',
        model: req.models.a.id,
        stepLabel: '1R A',
        roundIndex: 1,
        isSteering: false,
        text: '캐시 어댑터 근거는 [cache.ts](src/cache.ts#L10-L24) 입니다.',
        jobId: 'job-a-1',
        latencyMs: 1200,
        createdAtMs: now,
        reasoningSummary: null,
        events: [],
      },
      {
        turnSeq: 2,
        role: 'b',
        model: req.models.b.id,
        stepLabel: '1R B',
        roundIndex: 1,
        isSteering: false,
        text: '보안 경로는 `src/missing.rs:3-9` 검증이 필요합니다.',
        jobId: 'job-b-1',
        latencyMs: 950,
        createdAtMs: now + 500,
        reasoningSummary: null,
        events: [],
      },
      {
        turnSeq: 3,
        role: 'moderator',
        model: req.models.moderator.id,
        stepLabel: '결론',
        roundIndex: 2,
        isSteering: false,
        text: '결론: `src/cache.ts` 기반 하이브리드 캐시를 적용합니다.',
        jobId: 'job-mod-final',
        latencyMs: 1650,
        createdAtMs: now + 1000,
        reasoningSummary: null,
        events: [],
      },
    ],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: now,
    stepStartedAtMs: null,
    createdAtMs: now,
    updatedAtMs: now + 3000,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  setDesktopBridgeStub(undefined);
});

describe('Discussion Arena v2 workflows and invariants', () => {
  it('forwards the preset, maxRounds, enableWebSearch and persona pack chosen in setup to createSession', async () => {
    const user = userEvent.setup();

    const createSession = vi.fn<DiscussionRoomClient['createSession']>((req) =>
      Promise.resolve(makeSession(req, { status: 'running', turns: [] })),
    );

    const discussionClient: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>((preset) =>
        Promise.resolve(makeHarness(preset ?? 'standard-debate')),
      ),
      listPersonas: vi.fn(() => Promise.resolve({ personas: SAMPLE_PERSONAS })),
      createSession,
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => new Promise(() => undefined)),
      submitIntervention: vi.fn(),
      stopSession: vi.fn(),
      getSession: vi.fn<DiscussionRoomClient['getSession']>(),
    };

    render(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy"
        discussionClient={discussionClient}
      />,
    );

    await user.click(await screen.findByTestId('discussion-packs-tab'));
    const triadBar = await screen.findByTestId('discussion-triad-persona-bar');
    await user.click(within(triadBar).getByTestId('discussion-triad-persona-sec-vs-perf'));

    await user.click(screen.getByTestId('discussion-preset-blind-parallel-opening'));
    const maxRoundsSelect = screen.getByTestId<HTMLSelectElement>('discussion-max-rounds-select');
    expect(maxRoundsSelect.value).toBe('4');

    await user.selectOptions(maxRoundsSelect, '5');
    const webSearchBtn = screen.getByTestId('discussion-web-search-toggle');
    await user.click(webSearchBtn);

    await user.type(screen.getByLabelText('공통 목표'), '블라인드 1R 병렬 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await waitFor(() => {
      expect(createSession).toHaveBeenCalledTimes(1);
    });
    const capturedCreateReq = createSession.mock.calls[0]?.[0];
    expect(capturedCreateReq?.presetId).toBe('blind-parallel-opening');
    expect(capturedCreateReq?.maxRounds).toBe(5);
    expect(capturedCreateReq?.enableWebSearch).toBe(false);
    expect(capturedCreateReq?.personas?.triadPersonaId).toBe('sec-vs-perf');
  });

  it('notifies ONLY on live transition to quota halt, supports seat swap + resume, and avoids false notification on restore', async () => {
    const user = userEvent.setup();
    const notifySpy = vi.fn<(input: { readonly title: string; readonly body: string }) => void>();
    setDesktopBridgeStub(makeStubBridge(notifySpy));

    const controllerRef = createRef<DiscussionRoomHandle>();
    let emitFrame: ((frame: DiscussionStreamFrame) => void) | undefined;
    let streamCount = 0;

    const resumeSession = vi.fn<NonNullable<DiscussionRoomClient['resumeSession']>>((sessionId, req) =>
      Promise.resolve(
        makeSession(
          {
            requestId: 'req-resumed',
            goal: '복구 토론',
            presetId: 'standard-debate',
            maxRounds: 3,
            enableWebSearch: true,
            models: req?.models ?? {
              a: {
                id: requireLoadedModelCatalog().defaultModel.id,
                modelId: requireLoadedModelCatalog().defaultModel.id,
                provider: requireLoadedModelCatalog().defaultModel.provider,
                effect: requireLoadedModelCatalog().defaultModel.defaultEffect,
                label: requireLoadedModelCatalog().defaultModel.displayName,
              },
              moderator: {
                id: requireLoadedModelCatalog().defaultModel.id,
                modelId: requireLoadedModelCatalog().defaultModel.id,
                provider: requireLoadedModelCatalog().defaultModel.provider,
                effect: requireLoadedModelCatalog().defaultModel.defaultEffect,
                label: requireLoadedModelCatalog().defaultModel.displayName,
              },
              b: {
                id: 'claude-sonnet-5-5',
                modelId: 'claude-sonnet-5-5',
                provider: 'agy',
                effect: 'high',
                label: 'Claude 5.5',
              },
            },
            attachedSkills: [],
            workspaceId: null,
            workspaceName: null,
            workspacePath: null,
          },
          { sessionId, status: 'completed' },
        ),
      ),
    );

    const discussionClient: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
        Promise.resolve(makeHarness()),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
        Promise.resolve(
          makeSession(req, {
            sessionId: 'disc-quota-1',
            status: 'running',
            turns: [],
            activeStep: {
              stepIndex: 1,
              role: 'b',
              model: req.models.b.id,
              label: '1R B',
              title: '참가자 B 1R',
              round: 1,
            },
          }),
        ),
      ),
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(async (_sessionId, onFrame) => {
        streamCount += 1;
        emitFrame = onFrame;
        if (streamCount === 1) {
          await new Promise<void>(() => {
            // stays open until halt snapshot arrives
          });
        }
      }),
      submitIntervention: vi.fn(),
      stopSession: vi.fn(),
      getSession: vi.fn<DiscussionRoomClient['getSession']>(),
      resumeSession,
    };

    render(
      <DiscussionRoom
        active
        controllerRef={controllerRef}
        discussionClient={discussionClient}
      />,
    );

    // Restoring an already completed historical session must NOT trigger desktop notifications.
    act(() => {
      controllerRef.current?.restoreSession({
        sessionId: 'old-finished-1',
        workspaceId: null,
        workspaceName: null,
        workspacePath: null,
        title: '과거 완료 토론',
        goal: '과거 완료 토론',
        models: {
          a: requireLoadedModelCatalog().models[0] ?? requireLoadedModelCatalog().defaultModel,
          moderator: requireLoadedModelCatalog().defaultModel,
          b: requireLoadedModelCatalog().models[1] ?? requireLoadedModelCatalog().defaultModel,
        },
        effects: { a: 'high', moderator: 'high', b: 'high' },
        attachedSkillIds: [],
        steps: [],
        turns: [],
        status: 'completed',
        result: { requestId: 'old-finished-1', status: 'completed', turns: [] },
        unavailableMessage: null,
        roundCounter: 2,
        updatedAtMs: 1_700_000_000_000,
      });
    });
    expect(notifySpy).not.toHaveBeenCalled();

    // Go back to setup and start a live session that hits quota exhaustion on seat B.
    await user.click(await screen.findByRole('button', { name: '토론 설정' }));
    const goalBox = await screen.findByLabelText('공통 목표');
    await user.type(goalBox, '한도 소진 복구 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    const runningReq: CreateDiscussionSessionRequest = await waitFor(() => {
      expect(emitFrame).toBeDefined();
      return {
        requestId: 'req-quota',
        goal: '한도 소진 복구 검증',
        presetId: 'standard-debate',
        maxRounds: 3,
        enableWebSearch: true,
        models: {
          a: {
            id: 'gpt-6.2-sol',
            modelId: 'gpt-6.2-sol',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.2',
          },
          moderator: {
            id: 'gpt-6.2-sol',
            modelId: 'gpt-6.2-sol',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.2',
          },
          b: {
            id: 'gpt-6.1-terra',
            modelId: 'gpt-6.1-terra',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.1',
          },
        },
        attachedSkills: [],
        workspaceId: null,
        workspaceName: null,
        workspacePath: null,
      };
    });

    emitFrame?.({
      kind: 'snapshot',
      session: makeSession(runningReq, {
        sessionId: 'disc-quota-1',
        status: 'partial',
        quotaExhaustedRole: 'b',
        unavailableMessage: '참가자 B 사용 한도 소진',
        steps: [
          {
            stepIndex: 0,
            round: 1,
            role: 'a',
            opening: true,
            convergenceGate: false,
            isSteering: false,
            shortLabel: '1R A',
            title: 'A 1R',
            instruction: '분석',
            status: 'completed',
          },
          {
            stepIndex: 1,
            round: 1,
            role: 'b',
            opening: true,
            convergenceGate: false,
            isSteering: false,
            shortLabel: '1R B',
            title: 'B 1R',
            instruction: '반론',
            status: 'failed',
          },
        ],
        turns: [
          {
            turnSeq: 1,
            role: 'a',
            model: 'gpt-6.2-sol',
            stepLabel: '1R A',
            roundIndex: 1,
            isSteering: false,
            text: 'A 완료 발언',
            jobId: 'j-a',
            createdAtMs: 1_700_000_000_000,
            reasoningSummary: null,
            events: [],
          },
        ],
      }),
    });

    const recoveryBar = await screen.findByTestId('discussion-resume-recovery-bar');
    expect(recoveryBar.textContent).toContain('참가자 B 모델의 사용 한도가 소진');
    expect(notifySpy).toHaveBeenCalledWith(
      expect.objectContaining({ title: '토론 일시 정지 (조치 필요)' }),
    );

    // Swap model for Seat B and click Resume.
    const seatBRecovery = within(recoveryBar).getByTestId('discussion-resume-seat-b');
    await user.click(within(seatBRecovery).getByRole('button', { name: /참가자 B 재개 모델/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Gemini 4 Carbon' }));

    await user.click(screen.getByTestId('discussion-resume-submit-button'));
    await waitFor(() => {
      expect(resumeSession).toHaveBeenCalledTimes(1);
    });
    expect(resumeSession.mock.calls[0]?.[1]?.models?.b.id).toBe('gemini-4-carbon');
  });

  it('verifies citations with snippet drawer, gates ADR commit behind explicit human approval, and exports markdown conclusion', async () => {
    const user = userEvent.setup();
    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-md');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const adrDraft: DiscussionAdrDraftResponse = {
      sessionId: 'disc-adr-1',
      moderatorModel: 'gpt-6.2-sol',
      title: '하이브리드 캐시 아키텍처 결정',
      suggestedPath: '03_Decisions/ADR-cache.md',
      tags: ['cache', 'architecture'],
      markdownBody: '# ADR\n결정 내용 본문',
      approvalToken: 'tok-adr-99',
      generatedAtMs: 1_700_000_002_000,
    };

    const verifyCitations = vi.fn(() =>
      Promise.resolve({
        items: [
          {
            rawTarget: 'src/cache.ts#L10-L24',
            kind: 'file' as const,
            verified: true,
            relativePath: 'src/cache.ts',
            startLine: 10,
            endLine: 24,
            totalLines: 120,
            reason: null,
          },
          {
            rawTarget: 'src/missing.rs:3-9',
            kind: 'file' as const,
            verified: false,
            relativePath: null,
            startLine: 3,
            endLine: 9,
            totalLines: null,
            reason: 'not found',
          },
        ],
      }),
    );

    const readSourceSnippet = vi.fn(() =>
      Promise.resolve({
        relativePath: 'src/cache.ts',
        startLine: 10,
        endLine: 12,
        totalLines: 120,
        lines: [
          { lineNumber: 10, content: 'export function invalidateCache(): void {' },
          { lineNumber: 11, content: '  store.clear();' },
          { lineNumber: 12, content: '}' },
        ],
      }),
    );

    const createAdrDraft = vi.fn<NonNullable<DiscussionRoomClient['createAdrDraft']>>(() =>
      Promise.resolve(adrDraft),
    );
    const commitAdr = vi.fn<NonNullable<DiscussionRoomClient['commitAdr']>>((_sessionId, req) =>
      Promise.resolve({
        sessionId: 'disc-adr-1',
        receipt: {
          noteId: 'note-1',
          path: req.path,
          contentHash: 'abc123',
          wikilink: '[[ADR-cache]]',
          savedAtMs: 1_700_000_005_000,
        },
      }),
    );

    const discussionClient: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
        Promise.resolve(makeHarness()),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
        Promise.resolve(makeSession(req, { sessionId: 'disc-adr-1', status: 'completed' })),
      ),
      streamSession: vi.fn(() => Promise.resolve()),
      submitIntervention: vi.fn(),
      stopSession: vi.fn(),
      getSession: vi.fn<DiscussionRoomClient['getSession']>(),
      verifyCitations,
      readSourceSnippet,
      createAdrDraft,
      commitAdr,
    };

    const roomRef = createRef<DiscussionRoomHandle>();
    render(
      <DiscussionRoom
        active
        controllerRef={roomRef}
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy"
        activeWorkspacePath="/Users/dev/herterarchy"
        externalRightTabRequest={{ tab: 'artifacts', nonce: 1 }}
        discussionClient={discussionClient}
      />,
    );

    await user.type(screen.getByLabelText('공통 목표'), 'ADR 및 인용 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await screen.findByRole('region', { name: '토론 결론' });
    expect(screen.queryByRole('button', { name: '토론 기록 복사' })).toBeNull();
    expect(screen.queryByTestId('discussion-sources-section')).toBeNull();
    expect(screen.getByTestId('discussion-sources-sidebar-hint')).toBeTruthy();

    // Transparent icon-only verified (green check) vs unverified (red slashed circle) badges in right sidebar + snippet preview drawer.
    const verifiedBadge = await screen.findByTestId('discussion-pane-citation-verified-badge');
    expect(verifiedBadge.textContent).toBe('');
    expect(verifiedBadge.className).toContain('bg-transparent');
    expect(verifiedBadge.className).toContain('text-[var(--success)]');
    expect(verifiedBadge.querySelector('svg')).not.toBeNull();

    const unverifiedBadge = screen.getByTestId('discussion-pane-citation-unverified-badge');
    expect(unverifiedBadge.textContent).toBe('');
    expect(unverifiedBadge.getAttribute('aria-label')).toBe('경로 미확인');
    expect(unverifiedBadge.className).toContain('bg-transparent');
    expect(unverifiedBadge.className).toContain('text-[var(--error)]');
    expect(unverifiedBadge.querySelector('svg')).not.toBeNull();

    await user.click(screen.getByTestId('discussion-pane-citation-preview-button'));
    const drawer = await screen.findByTestId('discussion-source-preview-drawer');
    expect(drawer.textContent).toContain('invalidateCache');
    expect(readSourceSnippet).toHaveBeenCalledWith(
      expect.objectContaining({
        workspacePath: '/Users/dev/herterarchy',
        relativePath: 'src/cache.ts',
        startLine: 10,
        endLine: 24,
      }),
    );
    await user.click(within(drawer).getByRole('button', { name: '코드 미리보기 닫기' }));

    // Conclusion .md export triggers blob URL generation + download click.
    await user.click(screen.getByTestId('discussion-export-md-button'));
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);

    // Authority invariant: ADR draft opens modal without committing until explicit human approval.
    await user.click(screen.getByTestId('discussion-adr-draft-button'));
    const adrModal = await screen.findByTestId('discussion-adr-approval-modal');
    expect(createAdrDraft).toHaveBeenCalledTimes(1);
    expect(commitAdr).not.toHaveBeenCalled();

    const titleInput = within(adrModal).getByLabelText('제목');
    await user.clear(titleInput);
    await user.type(titleInput, '수정된 캐시 ADR 제목');
    await user.click(within(adrModal).getByTestId('discussion-adr-approve-submit'));

    await waitFor(() => {
      expect(commitAdr).toHaveBeenCalledTimes(1);
    });
    expect(commitAdr).toHaveBeenCalledWith(
      'disc-adr-1',
      expect.objectContaining({
        title: '수정된 캐시 ADR 제목',
        approvalToken: 'tok-adr-99',
        humanApproved: true,
      }),
    );
    expect((await screen.findByTestId('discussion-adr-saved-badge')).textContent).toContain(
      'Alexandria 보관됨',
    );
  });

  it('displays live in-app toast on test notification even without OS banner support, persists history next to Heterarchy, and deep-links to discussion sessions', async () => {
    const user = userEvent.setup();
    const appClient = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });
    vi.spyOn(appClient, 'getDiscussionHarnessTemplate').mockResolvedValue(makeHarness());
    vi.spyOn(appClient, 'listDiscussionPersonas').mockResolvedValue({ personas: [] });
    const targetSession = makeSession(
      {
        requestId: 'req-notif-1',
        goal: '알림 딥링크 대상 토론',
        presetId: 'standard-debate',
        maxRounds: 3,
        enableWebSearch: true,
        models: {
          a: {
            id: 'gpt-6.2-sol',
            modelId: 'gpt-6.2-sol',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.2',
          },
          moderator: {
            id: 'gpt-6.2-sol',
            modelId: 'gpt-6.2-sol',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.2',
          },
          b: {
            id: 'gpt-6.1-terra',
            modelId: 'gpt-6.1-terra',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.1',
          },
        },
        attachedSkills: [],
        workspaceId: null,
        workspaceName: null,
        workspacePath: null,
      },
      {
        sessionId: 'disc-notif-target',
        title: '알림 딥링크 대상 토론',
        status: 'completed',
      },
    );
    const getDiscussionSpy = vi
      .spyOn(appClient, 'getDiscussion')
      .mockResolvedValue(targetSession);

    // Seed an expired notification (> 3 days old) in localStorage and verify automatic 3-day TTL pruning!
    window.localStorage.setItem(
      NOTIFICATION_HISTORY_STORAGE_KEY,
      JSON.stringify([
        {
          id: 'expired-old-1',
          title: '4일 전 만료 알림',
          body: '3일 초과 알림은 자동 삭제되어야 합니다.',
          category: 'system',
          tone: 'info',
          createdAtMs: Date.now() - NOTIFICATION_RETENTION_MS - 60_000,
          read: false,
          nativeDelivered: false,
        },
      ]),
    );

    installDesktopBridge(makeStubBridge());
    render(
      <App
        client={appClient}
        initialCenterView="settings"
        skipInitialFetch={true} initialProject={TEST_PROJECT}
      />,
    );

    // Expired (> 3 days) notification was pruned automatically -> zero unread badge on LeftIconRail 알림.
    expect(screen.getByTestId('nav-rail-notifications')).toBeTruthy();
    expect(screen.queryByTestId('notifications-rail-badge')).toBeNull();

    // Open "알림" tab (settings-section-notifications) in Settings and click "테스트 알림 보내기".
    await user.click(screen.getByTestId('settings-section-notifications'));
    await user.click(screen.getByTestId('test-desktop-notification-btn'));

    // Even when OS sendNotification is absent/suppressed, live in-app toast & rail unread badge appear immediately.
    const toast = await screen.findByTestId('in-app-notification-toast');
    expect(toast.textContent).toContain('Heterarchy 데스크톱 알림 테스트');
    expect(screen.getByTestId('notifications-rail-badge').textContent).toBe('1');
    expect(window.localStorage.getItem(NOTIFICATION_HISTORY_STORAGE_KEY)).not.toBeNull();

    await user.click(within(toast).getByTestId('dismiss-notification-toast-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('in-app-notification-toast')).toBeNull();
    });
    expect(screen.getByTestId('notifications-rail-badge').textContent).toBe('1');

    // Emit a Discussion completion notification with targetSessionId.
    await act(async () => {
      await triggerDesktopNotification('토론 완료', '알림 딥링크 대상 토론 결론 도출 완료', {
        category: 'discussion',
        tone: 'success',
        targetSessionId: 'disc-notif-target',
      });
    });
    expect(screen.getByTestId('notifications-rail-badge').textContent).toBe('2');

    // Open dedicated Master–Detail Notifications Triage view via LeftIconRail.
    await user.click(screen.getByTestId('nav-rail-notifications'));
    const masterList = await screen.findByTestId('notifications-master-list');
    expect(masterList.textContent).not.toContain('4일 전 만료 알림');
    expect(masterList.textContent).toContain('토론 완료');

    // Select the Discussion notification item -> marks read, displays full body in Detail pane, and 1-click jump navigates to target Discussion session!
    await user.click(within(masterList).getByText('토론 완료'));
    expect(screen.getByTestId('notifications-triage-view').textContent).toContain(
      '알림 딥링크 대상 토론 결론 도출 완료',
    );
    expect(screen.getByTestId('notifications-rail-badge').textContent).toBe('1');
    await user.click(screen.getByTestId('notifications-open-source-btn'));
    await waitFor(() => {
      expect(getDiscussionSpy).toHaveBeenCalledWith('disc-notif-target');
      expect(screen.getByTestId('discussion-stage-container').hidden).toBe(false);
    });

    // Return to Notifications Triage -> bulk mark all read -> bulk archive read.
    await user.click(screen.getByTestId('nav-rail-notifications'));
    await user.click(screen.getByTestId('notifications-bulk-mark-all-read'));
    expect(screen.queryByTestId('notifications-rail-badge')).toBeNull();

    await user.click(screen.getByTestId('notifications-bulk-archive-read'));
    expect(screen.getByTestId('notifications-master-empty')).toBeTruthy();
  });
});
