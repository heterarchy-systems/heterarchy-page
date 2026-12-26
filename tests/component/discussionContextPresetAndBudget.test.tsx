import { createRef } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
} from '../../src/renderer/api/types';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
  type DiscussionRoomHandle,
  type DiscussionSessionSnapshot,
} from '../../src/renderer/components/center/DiscussionRoom';
import type { WorkspaceSkillView } from '../../src/renderer/components/types/uiModels';
import { requireLoadedModelCatalog } from '../../src/renderer/config/modelCatalog';
import { DISCUSSION_SEAT_PERSONAS_STORAGE_KEY } from '../../src/renderer/stores/discussionPersonaAssignmentsStore';

beforeEach(() => {
  window.localStorage.removeItem(DISCUSSION_SEAT_PERSONAS_STORAGE_KEY);
});

afterEach(() => {
  window.localStorage.removeItem(DISCUSSION_SEAT_PERSONAS_STORAGE_KEY);
  cleanup();
});

const SAMPLE_SKILLS: readonly WorkspaceSkillView[] = [
  {
    id: 'dev-skill-guide-pack',
    name: 'Dev Skill Guide Pack',
    description: '공통 개발 가이드 팩',
    scope: 'workspace',
    relativePath: 'dev-skill-guide-pack/SKILL.md',
  },
];

function makeHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.0.0',
    activePresetId: 'standard-debate',
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 4,
      },
    ],
    defaultMaxRounds: 4,
    system: {
      participantPreamble: '읽기 전용 근거 검증',
      untrustedTurnsGuard: '신뢰 경계',
      citationHarness: '인용 규약',
      injectedSteeringPrefix: '사용자 중재',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: '현재 {{round}}/{{max_rounds}}',
      finalSynthesisInstruction: '최종 결론',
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
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        convergenceGate: true,
        shortLabel: '최종 결론',
        title: '최종 종합 결론',
        instruction: '결론 도출',
      },
    ],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '방향 전환',
      instruction: '전환',
    },
  };
}

function makeCreatedSession(req: CreateDiscussionSessionRequest): DiscussionSessionResponse {
  return {
    sessionId: 'disc-preset-1',
    requestId: req.requestId ?? 'req-preset-1',
    title: req.goal,
    goal: req.goal,
    presetId: req.presetId ?? 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'running',
    workspaceId: req.workspaceId,
    workspaceName: req.workspaceName,
    workspacePath: req.workspacePath,
    models: req.models,
    attachedSkills: req.attachedSkills,
    enableWebSearch: req.enableWebSearch,
    enableUiMockups: req.enableUiMockups ?? false,
    contextPreset: req.contextPreset ?? 'standard',
    roundCounter: 1,
    maxRounds: req.maxRounds ?? 4,
    steps: [],
    activeStep: null,
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: 1_796_000_000_000,
    stepStartedAtMs: 1_796_000_000_000,
    createdAtMs: 1_796_000_000_000,
    updatedAtMs: 1_796_000_000_000,
  };
}

describe('Discussion setup context preset toggle, budget summary pill, and duplicate skill hint', () => {
  it('toggles 심층 200k, updates call/skill budget pill, and forwards contextPreset: deep in createSession', async () => {
    const user = userEvent.setup();
    const capturedRequests: CreateDiscussionSessionRequest[] = [];
    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
      listPersonas: vi.fn(() => Promise.resolve({ personas: [] })),
      createSession: vi.fn((req: CreateDiscussionSessionRequest) => {
        capturedRequests.push(req);
        return Promise.resolve(makeCreatedSession(req));
      }),
      streamSession: vi.fn(() => new Promise<void>(() => undefined)),
      submitIntervention: vi.fn(() => Promise.reject(new Error('unused'))),
      stopSession: vi.fn(() => Promise.reject(new Error('unused'))),
      getSession: vi.fn(() => Promise.reject(new Error('unused'))),
    };

    render(<DiscussionRoom active discussionClient={client} skills={SAMPLE_SKILLS} />);

    const standardBtn = await screen.findByTestId('discussion-context-preset-standard');
    const deepBtn = screen.getByTestId('discussion-context-preset-deep');
    const badge = screen.getByTestId('discussion-call-estimate-badge');

    expect(standardBtn.getAttribute('aria-pressed')).toBe('true');
    expect(deepBtn.getAttribute('aria-pressed')).toBe('false');
    expect(badge.textContent).toContain('6~12');
    expect(badge.textContent).toContain('24k tok');

    // Switch to 심층 200k -> per-seat skill cap switches from 24k tok to 48k tok
    await user.click(deepBtn);
    expect(standardBtn.getAttribute('aria-pressed')).toBe('false');
    expect(deepBtn.getAttribute('aria-pressed')).toBe('true');
    expect(badge.textContent).toContain('48k tok');

    // Change max rounds from 4 -> 5 => maxCalls increases from 12 to 15
    await user.selectOptions(screen.getByTestId('discussion-max-rounds-select'), '5');
    expect(badge.textContent).toContain('6~15');

    const goalInput = screen.getByLabelText(/공통 목표|Shared goal/i);
    await user.type(goalInput, '심층 200k 컨텍스트로 아키텍처 트레이드오프를 토론해 주세요');
    await user.click(screen.getByRole('button', { name: /토론 시작|Start discussion/i }));

    await waitFor(() => {
      expect(capturedRequests).toHaveLength(1);
    });
    expect(capturedRequests[0]?.contextPreset).toBe('deep');
  });

  it('shows the non-blocking duplicate skill advisory banner when the same skill is bound to both Seat A and Seat B', async () => {
    const user = userEvent.setup();
    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
      listPersonas: vi.fn(() => Promise.resolve({ personas: [] })),
      createSession: vi.fn((req: CreateDiscussionSessionRequest) =>
        Promise.resolve(makeCreatedSession(req)),
      ),
      streamSession: vi.fn(() => new Promise<void>(() => undefined)),
      submitIntervention: vi.fn(() => Promise.reject(new Error('unused'))),
      stopSession: vi.fn(() => Promise.reject(new Error('unused'))),
      getSession: vi.fn(() => Promise.reject(new Error('unused'))),
    };

    render(<DiscussionRoom active discussionClient={client} skills={SAMPLE_SKILLS} />);

    await screen.findByTestId('discussion-context-preset-toggle');
    expect(screen.queryByTestId('discussion-duplicate-skill-hint')).toBeNull();

    // Seat A is expanded by default -> attach $dev-skill-guide-pack
    const seatAInput = screen.getByTestId<HTMLTextAreaElement>('discussion-seat-skills-a');
    await user.type(seatAInput, '$dev-skill-guide-pack');
    expect(screen.queryByTestId('discussion-duplicate-skill-hint')).toBeNull();

    // Expand Seat B and attach the same $dev-skill-guide-pack -> advisory banner appears
    await user.click(screen.getByTestId('discussion-seat-toggle-b'));
    const seatBInput = screen.getByTestId<HTMLTextAreaElement>('discussion-seat-skills-b');
    await user.type(seatBInput, '$dev-skill-guide-pack');

    const hintBanner = screen.getByTestId('discussion-duplicate-skill-hint');
    expect(hintBanner.textContent).toContain('동일 스킬이 여러 좌석에 중복 지정되어 있습니다.');
    expect(hintBanner.textContent).toContain('$dev-skill-guide-pack');

    // Clear Seat B -> advisory banner disappears
    await user.clear(seatBInput);
    expect(screen.queryByTestId('discussion-duplicate-skill-hint')).toBeNull();
  });

  it('restores contextPreset when loading a deep session and preserves it on setup return', async () => {
    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
      listPersonas: vi.fn(() => Promise.resolve({ personas: [] })),
      createSession: vi.fn((req: CreateDiscussionSessionRequest) =>
        Promise.resolve(makeCreatedSession(req)),
      ),
      streamSession: vi.fn(() => new Promise<void>(() => undefined)),
      submitIntervention: vi.fn(() => Promise.reject(new Error('unused'))),
      stopSession: vi.fn(() => Promise.reject(new Error('unused'))),
      getSession: vi.fn(() => Promise.reject(new Error('unused'))),
    };

    const controllerRef = createRef<DiscussionRoomHandle>();
    const { rerender } = render(
      <DiscussionRoom active controllerRef={controllerRef} newSessionNonce={0} discussionClient={client} />,
    );
    await screen.findByTestId('discussion-context-preset-standard');

    const defaultModel = requireLoadedModelCatalog().defaultModel;
    const deepSnapshot: DiscussionSessionSnapshot = {
      sessionId: 'disc-deep-restored',
      workspaceId: null,
      workspaceName: null,
      workspacePath: null,
      title: '심층 세션',
      goal: '심층 복원 검증',
      presetId: 'standard-debate',
      maxRounds: 4,
      enableWebSearch: true,
      enableUiMockups: false,
      contextPreset: 'deep',
      models: {
        a: defaultModel,
        moderator: defaultModel,
        b: defaultModel,
      },
      effects: {
        a: defaultModel.defaultEffect,
        moderator: defaultModel.defaultEffect,
        b: defaultModel.defaultEffect,
      },
      attachedSkillIds: [],
      steps: [],
      turns: [],
      status: 'completed',
      result: {
        requestId: 'req-deep-1',
        status: 'completed',
        turns: [],
      },
      unavailableMessage: null,
      roundCounter: 2,
      updatedAtMs: 1_796_000_000_000,
    };

    act(() => {
      controllerRef.current?.restoreSession(deepSnapshot);
    });

    // Return to setup view via newSessionNonce -> restored deep preset remains selected
    rerender(
      <DiscussionRoom active controllerRef={controllerRef} newSessionNonce={1} discussionClient={client} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId('discussion-context-preset-deep').getAttribute('aria-pressed')).toBe(
        'true',
      );
      expect(screen.getByTestId('discussion-call-estimate-badge').textContent).toContain('48k tok');
    });
  });

  it('threads authoritative harness.contextBudgets from DiscussionRoom into DiscussionBudgetControls', async () => {
    const harnessWithServerBudgets: DiscussionHarnessTemplate = {
      ...makeHarness(),
      contextBudgets: {
        standard: {
          promptTokens: 90_000,
          promptBytes: 270_000,
          perSeatSkillTokens: 32_000,
          sessionUniqueSkillTokens: 112_000,
        },
        deep: {
          promptTokens: 240_000,
          promptBytes: 720_000,
          perSeatSkillTokens: 64_000,
          sessionUniqueSkillTokens: 192_000,
        },
        perSkillCapTokens: 16_000,
        maxAttachedSkills: 32,
      },
    };
    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn(() => Promise.resolve(harnessWithServerBudgets)),
      listPersonas: vi.fn(() => Promise.resolve({ personas: [] })),
      createSession: vi.fn((req: CreateDiscussionSessionRequest) =>
        Promise.resolve(makeCreatedSession(req)),
      ),
      streamSession: vi.fn(() => new Promise<void>(() => undefined)),
      submitIntervention: vi.fn(() => Promise.reject(new Error('unused'))),
      stopSession: vi.fn(() => Promise.reject(new Error('unused'))),
      getSession: vi.fn(() => Promise.reject(new Error('unused'))),
    };

    render(<DiscussionRoom active discussionClient={client} skills={SAMPLE_SKILLS} />);

    await waitFor(() => {
      expect(screen.getByTestId('discussion-call-estimate-badge').textContent).toContain('32k tok');
    });
  });
});
