import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  decodeDiscussionHarnessTemplate,
  decodeDiscussionSessionResponse,
} from '../../src/renderer/api/decoders';
import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
  DiscussionStreamFrame,
} from '../../src/renderer/api/types';
import {
  getModelCatalogSnapshot,
  isAllowedDiscussionAssistantModel,
  resolveDefaultDiscussionAssistantModel,
} from '../../src/renderer/config/modelCatalog';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
} from '../../src/renderer/components/center/DiscussionRoom';
import {
  collectLiveActivities,
  sessionToRequest,
  toWireDiscussionModels,
} from '../../src/renderer/components/center/runDiscussion';

function makeHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.1.0',
    activePresetId: 'standard-debate',
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 심층 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 2,
      },
    ],
    defaultMaxRounds: 2,
    system: {
      participantPreamble: '읽기 전용 근거 검증 원칙',
      untrustedTurnsGuard: '신뢰 경계 규약',
      citationHarness: '인용 링크 규약',
      injectedSteeringPrefix: '사용자 중재',
      debaterConstitution: '진리 탐구 및 Steelman/Falsifiability 원칙',
      moderatorConstitution: '무사견 중립 및 단독 심판 원칙',
      assistantConstitution: '발언권 없는 1-hop 사실 브리프 원칙',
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
        convergenceGate: false,
        shortLabel: 'A 초안',
        title: '참가자 A 초안',
        instruction: '초안 작성',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        convergenceGate: false,
        shortLabel: 'B 초안',
        title: '참가자 B 초안',
        instruction: '초안 작성',
      },
    ],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '중재자 방향 전환',
      instruction: '방향 전환',
    },
  };
}

function makeRunningSession(
  req: CreateDiscussionSessionRequest,
  overrides: Partial<DiscussionSessionResponse> = {},
): DiscussionSessionResponse {
  const now = Date.now();
  return {
    sessionId: 'disc-round16-assistants',
    requestId: req.requestId ?? 'req-round16',
    title: req.goal,
    goal: req.goal,
    presetId: req.presetId ?? 'standard-debate',
    harnessVersion: '2.1.0',
    status: 'running',
    workspaceId: req.workspaceId,
    workspaceName: req.workspaceName,
    workspacePath: req.workspacePath,
    models: req.models,
    attachedSkills: req.attachedSkills,
    enableWebSearch: req.enableWebSearch,
    roundCounter: 1,
    maxRounds: req.maxRounds ?? 2,
    steps: makeHarness().initialSteps.map((step, idx) => ({
      ...step,
      isSteering: false,
      status: idx === 0 ? 'running' : 'pending',
    })),
    activeStep: {
      stepIndex: 0,
      role: 'a',
      model: req.models.a.id,
      label: 'A 초안',
      title: '참가자 A 초안',
      round: 1,
    },
    activeSteps: [],
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: now,
    stepStartedAtMs: now,
    createdAtMs: now,
    updatedAtMs: now,
    ...overrides,
  };
}

describe('Round 16 Discussion backstage assistants (0..3), 4-model allowlist, and Moderator solo lock', () => {
  beforeEach(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      class StubResizeObserver {
        public observe(): void {}
        public unobserve(): void {}
        public disconnect(): void {}
      }
      Object.defineProperty(globalThis, 'ResizeObserver', {
        value: StubResizeObserver,
        configurable: true,
        writable: true,
      });
    }
    if (typeof Element.prototype.scrollIntoView !== 'function') {
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        value: () => undefined,
        configurable: true,
        writable: true,
      });
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('enforces the exact 6-model assistant allowlist, provider matching, and default usable fallback', () => {
    const catalog = getModelCatalogSnapshot();
    expect(catalog.discussionAssistantModelIds).toEqual([
      'gpt-6.1-terra',
      'gpt-6-luna',
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
    ]);
    expect(catalog.discussionAssistantModels.map((m) => m.id)).toEqual([
      'gpt-6.1-terra',
      'gpt-6-luna',
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
    ]);

    expect(isAllowedDiscussionAssistantModel('gpt-6.1-terra', 'codex')).toBe(true);
    expect(isAllowedDiscussionAssistantModel('gpt-6-luna', 'codex')).toBe(true);
    expect(isAllowedDiscussionAssistantModel('gemini-4-hydrogen', 'agy')).toBe(true);
    expect(isAllowedDiscussionAssistantModel('gemini-4-neon', 'agy')).toBe(true);
    expect(isAllowedDiscussionAssistantModel('gemini-4-neon:extra', 'agy')).toBe(true);
    expect(isAllowedDiscussionAssistantModel('claude-sonnet-5-5', 'claude')).toBe(true);
    expect(isAllowedDiscussionAssistantModel('claude-haiku-5-5', 'claude')).toBe(true);
    expect(isAllowedDiscussionAssistantModel('gpt-6.1-terra', 'agy')).toBe(false);
    expect(isAllowedDiscussionAssistantModel('gemini-4-neon', 'codex')).toBe(false);
    expect(isAllowedDiscussionAssistantModel('claude-sonnet-5-5', 'agy')).toBe(false);

    for (const disallowed of [
      'gpt-6.2-sol',
      'gpt-6.2-astra',
      'gpt-6.1-sol',
      'gpt-6-astra',
      'claude-fable-5-2',
      'claude-opus-5-5',
      'agy/claude-opus-5-5',
      'agy/claude-sonnet-5-5',
      'gemini-4-carbon',
      'gemini-4-argon',
      'gpt-6-sol',
      'gpt-5.6-terra',
      'gemini-3.8-flash',
    ]) {
      expect(isAllowedDiscussionAssistantModel(disallowed)).toBe(false);
    }

    expect(resolveDefaultDiscussionAssistantModel().id).toBe('gpt-6.1-terra');
    const fallbackWhenCodexDown = resolveDefaultDiscussionAssistantModel(
      new Map([
        ['gpt-6.1-terra', { usable: false }],
        ['gpt-6-luna', { usable: false }],
        ['gemini-4-hydrogen', { usable: true }],
        ['gemini-4-neon', { usable: true }],
      ]),
    );
    expect(fallbackWhenCodexDown.id).toBe('gemini-4-hydrogen');
  });

  it('decodes 3-layer system constitutions + per-seat assistant wire fields and roundtrips legacy/modern sessions cleanly', () => {
    const rawHarness = makeHarness();
    const decodedHarness = decodeDiscussionHarnessTemplate(rawHarness);
    expect(decodedHarness.system.debaterConstitution).toContain('Steelman');
    expect(decodedHarness.system.moderatorConstitution).toContain('무사견');
    expect(decodedHarness.system.assistantConstitution).toContain('1-hop');

    const [terra, luna, hydrogen] = getModelCatalogSnapshot().discussionAssistantModels;
    if (terra === undefined || luna === undefined || hydrogen === undefined) {
      throw new Error('expected 4 discussion assistant models');
    }
    const baseModels = toWireDiscussionModels({
      a: terra,
      moderator: luna,
      b: hydrogen,
    });
    expect(baseModels.moderator.assistantCount).toBe(0);
    expect(baseModels.moderator.assistant).toBeNull();

    const wireWithCrossProvider = decodeDiscussionSessionResponse({
      ...makeRunningSession({
        requestId: 'req-rt',
        goal: 'Cross-provider assistant roundtrip',
        presetId: 'standard-debate',
        maxRounds: 2,
        models: {
          a: {
            id: 'gpt-6.2-sol',
            label: 'GPT-6.2 Sol',
            provider: 'codex',
            modelId: 'gpt-6.2-sol',
            effect: 'xhigh',
            assistantCount: 2,
            assistant: {
              id: 'gemini-4-neon',
              label: 'Gemini 4 Neon',
              provider: 'agy',
              modelId: 'gemini-4-neon',
              effect: 'extra',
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
            id: 'claude-opus-5-5',
            label: 'Claude Opus 5.5',
            provider: 'agy',
            modelId: 'claude-opus-5-5',
            effect: 'high',
          },
        },
        enableWebSearch: true,
        attachedSkills: [],
        workspaceId: null,
        workspaceName: null,
        workspacePath: null,
      }),
    });

    const roundtripped = sessionToRequest(wireWithCrossProvider);
    expect(roundtripped.assistants?.a.count).toBe(2);
    expect(roundtripped.assistants?.a.model.id).toBe('gemini-4-neon');
    expect(roundtripped.assistants?.a.effect).toBe('extra');
    // Omitted legacy fields default cleanly to count 0 without crashing
    expect(roundtripped.assistants?.b.count).toBe(0);

    // Backstage `[조수 #k ...]` lifecycle events are preserved inside parent debater activity trace
    const activities = collectLiveActivities([
      {
        sequence: 1,
        eventType: 'status',
        itemType: 'assistant_scout',
        status: 'in_progress',
        actionKind: 'lifecycle',
        actionLabel: '[조수 #1 · gemini-4-neon] 백스테이지 조사 시작',
        detail: 'src/renderer/config/modelCatalog.ts',
        reasoningSummary: null,
        textPreview: null,
      },
      {
        sequence: 2,
        eventType: 'status',
        itemType: 'turn',
        status: 'in_progress',
        actionKind: 'lifecycle',
        actionLabel: '일반 lifecycle 이벤트',
        detail: null,
        reasoningSummary: null,
        textPreview: null,
      },
    ]);
    expect(activities).toHaveLength(1);
    expect(activities[0]?.label).toContain('[조수 #1 · gemini-4-neon]');
  });

  it('locks Moderator solo, limits A/B pickers to 4 models, serializes cross-provider assistants, and renders backstage scouting trace without creating assistant turns', async () => {
    const user = userEvent.setup();
    const capturedRef: { current: CreateDiscussionSessionRequest | null } = { current: null };
    const emitRef: { current: ((frame: DiscussionStreamFrame) => void) | undefined } = {
      current: undefined,
    };

    const createSession = vi.fn<DiscussionRoomClient['createSession']>((req) => {
      capturedRef.current = req;
      return Promise.resolve(makeRunningSession(req));
    });
    const streamSession = vi.fn<DiscussionRoomClient['streamSession']>(
      async (_sessionId, onFrame, signal) => {
        emitRef.current = onFrame;
        await new Promise<void>((resolve) => {
          signal?.addEventListener('abort', () => resolve(), { once: true });
        });
      },
    );

    render(
      <DiscussionRoom
        active
        discussionClient={{
          fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
          createSession,
          streamSession,
          submitIntervention: vi.fn(),
          stopSession: vi.fn(),
        }}
      />,
    );

    // Moderator seat shows quiet solo-lock label and NO assistant count picker.
    const moderatorLock = await screen.findByTestId('discussion-seat-assistants-locked-moderator');
    expect(moderatorLock.textContent).toContain('조수 없음');
    expect(screen.queryByTestId('discussion-seat-assistant-count-moderator')).toBeNull();

    // Select 2 assistants on Participant A (expanded by default) and choose cross-provider Gemini 4 Neon.
    const countGroupA = screen.getByTestId('discussion-seat-assistant-count-a');
    await user.click(within(countGroupA).getByRole('button', { name: '2명' }));

    expect(screen.getByTestId('discussion-seat-assistant-panel-a')).toBeTruthy();
    expect(screen.queryByTestId('discussion-seat-assistant-panel-b')).toBeNull();
    expect(screen.getByTestId('discussion-seat-b').className).not.toContain('justify-between');

    const modelSelectA = screen.getByTestId<HTMLSelectElement>(
      'discussion-seat-assistant-model-select-a',
    );
    const modelOptions = within(modelSelectA).getAllByRole('option');
    expect(modelOptions).toHaveLength(6);
    expect(modelSelectA.textContent).toContain('GPT-6.1 Terra');
    expect(modelSelectA.textContent).toContain('GPT-6 Luna');
    expect(modelSelectA.textContent).toContain('Gemini 4 Hydrogen');
    expect(modelSelectA.textContent).toContain('Gemini 4 Neon');
    expect(modelSelectA.textContent).toContain('Claude Sonnet 5.5');
    expect(modelSelectA.textContent).toContain('Claude Haiku 5.5');
    expect(modelSelectA.textContent).not.toContain('Claude Opus 5.5');
    expect(modelSelectA.textContent).not.toContain('GPT-6.2 Sol');

    await user.selectOptions(modelSelectA, 'gemini-4-neon');

    await user.type(screen.getByLabelText('공통 목표'), '교차 프로바이더 백스테이지 조수 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await waitFor(() => {
      expect(createSession).toHaveBeenCalledTimes(1);
    });
    const capturedCreateRequest = capturedRef.current;
    expect(capturedCreateRequest).not.toBeNull();
    expect(capturedCreateRequest?.models.a.provider).toBe('codex');
    expect(capturedCreateRequest?.models.a.assistantCount).toBe(2);
    expect(capturedCreateRequest?.models.a.assistant).toEqual({
      id: 'gemini-4-neon',
      label: 'Gemini 4 Neon',
      provider: 'agy',
      modelId: 'gemini-4-neon',
      effect: 'extra',
    });
    expect(capturedCreateRequest?.models.moderator.assistantCount).toBe(0);
    expect(capturedCreateRequest?.models.moderator.assistant).toBeNull();
    expect(capturedCreateRequest?.models.b.assistantCount).toBe(0);
    expect(capturedCreateRequest?.models.b.assistant).toBeNull();

    // Arena displays Participant A's assistant badge and renders backstage `[조수 #1 ...]` live activity inside A's trace.
    const arenaBadgeA = await screen.findByTestId('discussion-arena-assistant-badge-a');
    expect(arenaBadgeA.textContent).toContain('조수 2명 · Gemini 4 Neon');
    expect(screen.queryByTestId('discussion-arena-assistant-badge-b')).toBeNull();

    await waitFor(() => {
      expect(emitRef.current).toBeDefined();
    });
    emitRef.current?.({
      kind: 'live_event',
      liveEvent: {
        sessionId: 'disc-round16-assistants',
        revision: 1,
        stepIndex: 0,
        role: 'a',
        event: {
          sequence: 1,
          eventType: 'tool_call',
          itemType: 'search',
          status: 'in_progress',
          actionKind: 'search',
          actionLabel: '[조수 #1 · gemini-4-neon] 코드 검색',
          detail: 'discussion/engine.rs',
          reasoningSummary: null,
          textPreview: null,
        },
      },
    });

    const backstageRow = await screen.findByTestId('discussion-backstage-assistant-activity');
    expect(backstageRow.textContent).toContain('[조수 #1 · gemini-4-neon]');
    expect(backstageRow.textContent).toContain('discussion/engine.rs');
  });
});
