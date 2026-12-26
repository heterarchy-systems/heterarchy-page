import { installDesktopBridge } from '../helpers/desktopBridgeStub';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  HeterarchyDesktopBridge,
} from '../../src/shared/ipc';
import { createStubDesktopBridge } from '../helpers/desktopBridgeStub';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
} from '../../src/renderer/api/types';
import { TEST_PROJECT } from '../fixtures/consoleProject';

function createStubBridge(pickedPath: string | null = '/Users/dev/herterarchy'): HeterarchyDesktopBridge {
  return createStubDesktopBridge({
    pickedPath,
    appInfo: { gatewayUrl: 'https://gateway.example.com' },
    terminalCapability: { reason: 'Status-only capability in Electron sandbox' },
  });
}

function makeHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '1.0.0',
    activePresetId: 'standard-debate',
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 심층 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 4,
      },
    ],
    defaultMaxRounds: 4,
    system: {
      participantPreamble: '읽기 전용 근거 기반 원칙',
      untrustedTurnsGuard: '신뢰 경계 규약',
      citationHarness: '인용 링크 규약',
      injectedSteeringPrefix: '사용자 중재 반영',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: '현재 {{round}}/{{max_rounds}}',
      finalSynthesisInstruction: '최종 결론 작성',
    },
    initialSteps: [
      { stepIndex: 0, round: 1, role: 'a', opening: true, convergenceGate: false, shortLabel: 'A 초안', title: '참가자 A 초안', instruction: '초안 작성' },
      { stepIndex: 1, round: 1, role: 'b', opening: true, convergenceGate: false, shortLabel: 'B 초안', title: '참가자 B 초안', instruction: '초안 작성' },
      { stepIndex: 2, round: 1, role: 'moderator', opening: false, convergenceGate: false, shortLabel: '중재 1R', title: '중재자 요약', instruction: '요약' },
      { stepIndex: 3, round: 2, role: 'a', opening: false, convergenceGate: false, shortLabel: 'A 반론', title: '참가자 A 재반론', instruction: '반론' },
      { stepIndex: 4, round: 2, role: 'b', opening: false, convergenceGate: false, shortLabel: 'B 반론', title: '참가자 B 재반론', instruction: '반론' },
      { stepIndex: 5, round: 2, role: 'moderator', opening: false, convergenceGate: true, shortLabel: '판정/결론', title: '중재자 결론', instruction: '결론' },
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

function makeSession(
  req: CreateDiscussionSessionRequest,
  sessionId: string,
): DiscussionSessionResponse {
  return {
    sessionId,
    requestId: req.requestId ?? 'req-1',
    title: req.goal,
    goal: req.goal,
    presetId: req.presetId ?? 'standard-debate',
    harnessVersion: '1.0.0',
    status: 'running',
    workspaceId: req.workspaceId,
    workspaceName: req.workspaceName,
    workspacePath: req.workspacePath,
    models: req.models,
    attachedSkills: req.attachedSkills,
    enableWebSearch: req.enableWebSearch,
    roundCounter: 1,
    maxRounds: req.maxRounds ?? 4,
    steps: makeHarness().initialSteps.map((step) => ({
      ...step,
      isSteering: false,
      status: step.stepIndex === 0 ? ('running' as const) : ('pending' as const),
    })),
    activeStep: {
      stepIndex: 0,
      role: 'a',
      model: req.models.a.id,
      label: 'A 초안',
      title: '참가자 A 초안',
      round: 1,
    },
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: 1_795_000_000_000,
    stepStartedAtMs: 1_795_000_000_000,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_000_000,
  };
}

describe('Discussion duplicate reconciliation & horizontal resize', () => {
  beforeEach(() => {
    window.localStorage.clear();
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
    cleanup();
    window.localStorage.clear();
  });

  it('reconciles discussion creation to 1 canonical sidebar item without requestId ghost or Recents duplicate', async () => {
    const user = userEvent.setup();
    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });

    const pending: {
      request: CreateDiscussionSessionRequest | null;
      resolve: ((session: DiscussionSessionResponse) => void) | null;
    } = { request: null, resolve: null };

    vi.spyOn(client, 'getDiscussionHarnessTemplate').mockResolvedValue(makeHarness());
    vi.spyOn(client, 'listDiscussions').mockResolvedValue({ sessions: [] });
    vi.spyOn(client, 'createDiscussion').mockImplementation((req) => {
      pending.request = req;
      return new Promise<DiscussionSessionResponse>((resolve) => {
        pending.resolve = resolve;
      });
    });
    vi.spyOn(client, 'streamDiscussion').mockImplementation(() => new Promise<void>(() => undefined));
    const getDiscussionSpy = vi.spyOn(client, 'getDiscussion').mockRejectedValue(new Error('not found'));

    installDesktopBridge(createStubBridge());
    render(
      <App
        client={client}
        initialCenterView="discussion"
        skipInitialFetch={true} initialProject={TEST_PROJECT}
      />,
    );

    const room = screen.getByRole('region', { name: '모델 토론' });
    await user.type(
      within(room).getByLabelText('공통 목표'),
      '우리 헤테라키 프로젝트 개선점 점검해줘',
    );
    await user.click(within(room).getByRole('button', { name: '토론 시작' }));

    const sidebar = screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' });

    // While POST /discussions is still in-flight, no temporary requestId ghost row is published.
    await waitFor(() => {
      expect(pending.request).not.toBeNull();
    });
    expect(
      within(sidebar).queryAllByRole('button', { name: /우리 헤테라키 프로젝트 개선점/ }),
    ).toHaveLength(0);
    expect(getDiscussionSpy).not.toHaveBeenCalled();

    if (pending.request === null || pending.resolve === null) {
      throw new Error('createDiscussion should have been invoked');
    }
    const createdSession = makeSession(pending.request, 'disc-canonical-01');
    pending.resolve(createdSession);

    // Exactly 1 canonical item appears under the project; Recents must NOT duplicate it.
    await waitFor(() => {
      const rows = within(sidebar).getAllByRole('button', {
        name: /우리 헤테라키 프로젝트 개선점/,
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]?.textContent).toContain('진행 중');
    });
    // The discussion belongs to the selected project, so nothing is listed outside it.
    expect(within(sidebar).queryByTestId('sidebar-other-threads')).toBeNull();
    expect(getDiscussionSpy).not.toHaveBeenCalled();
  });

  it('does not leave a requestId ghost error item when createDiscussion rejects', async () => {
    const user = userEvent.setup();
    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });
    vi.spyOn(client, 'getDiscussionHarnessTemplate').mockResolvedValue(makeHarness());
    vi.spyOn(client, 'listDiscussions').mockResolvedValue({ sessions: [] });
    vi.spyOn(client, 'createDiscussion').mockRejectedValue(new Error('Upstream creation failed'));

    installDesktopBridge(createStubBridge());
    render(
      <App
        client={client}
        initialCenterView="discussion"
        skipInitialFetch={true} initialProject={TEST_PROJECT}
      />,
    );

    const room = screen.getByRole('region', { name: '모델 토론' });
    await user.type(within(room).getByLabelText('공통 목표'), '실패 시 유령 항목 금지 테스트');
    await user.click(within(room).getByRole('button', { name: '토론 시작' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Upstream creation failed');
    const sidebar = screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' });
    expect(
      within(sidebar).queryAllByRole('button', { name: /실패 시 유령 항목 금지/ }),
    ).toHaveLength(0);
  });
});
