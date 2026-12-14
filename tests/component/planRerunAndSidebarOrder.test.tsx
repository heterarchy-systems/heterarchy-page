import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  DiscussionHarnessTemplate,
  DiscussionPlanHandoffResponse,
  DiscussionSessionResponse,
  DiscussionSessionSummary,
} from '../../src/renderer/api/types';
import {
  DiscussionHandoffPanel,
  type DiscussionHandoffDefaults,
  type DiscussionPlanHistoryEntry,
  type DiscussionPlannedExecutionPayload,
} from '../../src/renderer/components/center/DiscussionHandoffPanel';
import {
  buildPlanExecutionStatusIndex,
  type PlanExecutionStatusIndex,
} from '../../src/renderer/components/center/planExecutionStatus';
import {
  applySlotRoleUpdate,
  buildDefaultAgentSlots,
  reconcileAgentSlots,
  type ComposerAgentSlotSpec,
} from '../../src/renderer/components/center/orchestrationPromptBuilders';
import { projectOrchestrationWaveToDagState } from '../../src/renderer/components/center/waveDagProjection';
import { normalizeDagRunRosterEntry } from '../../src/renderer/config/slotRosterRules';
import type { DagRunView } from '../../src/renderer/components/types/uiModels';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import { parseWorkspaceId } from '../../src/shared/ids';
import type {
  DesktopAppInfo,
  HeterarchyDesktopBridge,
  TerminalCapabilityStatus,
} from '../../src/shared/ipc';
import { rememberSelectedProject } from '../fixtures/consoleProject';

const WORKSPACE_ID = parseWorkspaceId('fa4d3418-6e8c-4ffe-8a6a-b645a7c20a34');
const HOST_PATH = '/workspace/herterarchy';

const HANDOFF_DEFAULTS: DiscussionHandoffDefaults = {
  dagModelMode: 'mixed',
  dagAgentCount: 3,
  worktreeIsolated: true,
  dagExcludedModelIds: [],
  dagAgentSlots: [],
  approvalMode: 'approve_for_me',
  selectedProfileId: null,
};

function makeStubBridge(): HeterarchyDesktopBridge {
  const appInfo: DesktopAppInfo = {
    appName: 'Heterarchy',
    appVersion: '0.1.0',
    electronVersion: '45.3.4',
    platform: 'darwin',
    gatewayUrl: 'http://127.0.0.1:7979',
    sandboxed: true,
    contextIsolated: true,
    nodeIntegration: false,
  };
  const terminalStatus: TerminalCapabilityStatus = {
    available: false,
    mode: 'status-only',
    defaultShell: '/bin/zsh',
    reason: 'stub',
  };
  return {
    pickDirectory: vi.fn(() => Promise.resolve(HOST_PATH)),
    getAppInfo: vi.fn(() => Promise.resolve(appInfo)),
    getTerminalCapability: vi.fn(() => Promise.resolve(terminalStatus)),
    closeWindow: vi.fn(() => Promise.resolve()),
  };
}

function makeHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.0.0',
    activePresetId: 'standard-debate',
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 심층 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 3,
      },
    ],
    defaultMaxRounds: 3,
    system: {
      participantPreamble: '읽기 전용 근거 검증',
      untrustedTurnsGuard: '신뢰 경계 규약',
      citationHarness: '인용 규약',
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
        role: 'moderator',
        opening: true,
        blindParallel: false,
        convergenceGate: true,
        shortLabel: '결론',
        title: '중재자 결론',
        instruction: '최종 결론',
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

function makeDiscussionResponse(
  sessionId: string,
  title: string,
  updatedAtMs: number,
): DiscussionSessionResponse {
  const modelSeat = {
    id: 'gpt-6.2-sol',
    modelId: 'gpt-6.2-sol',
    provider: 'codex' as const,
    effect: 'high',
    label: 'GPT 6.2 Sol',
  };
  return {
    sessionId,
    requestId: `req-${sessionId}`,
    title,
    goal: title,
    presetId: 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'completed',
    workspaceId: WORKSPACE_ID,
    workspaceName: 'herterarchy',
    workspacePath: HOST_PATH,
    models: { a: modelSeat, moderator: modelSeat, b: modelSeat },
    attachedSkills: [],
    enableWebSearch: false,
    roundCounter: 1,
    maxRounds: 3,
    steps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'moderator',
        opening: true,
        blindParallel: false,
        convergenceGate: true,
        isSteering: false,
        shortLabel: '결론',
        title: '중재자 결론',
        instruction: '최종 결론',
        status: 'completed',
      },
    ],
    activeStep: null,
    turns: [
      {
        turnSeq: 1,
        role: 'moderator',
        model: 'gpt-6.2-sol',
        stepLabel: '결론',
        roundIndex: 1,
        isSteering: false,
        text: `${title} 합의 결론입니다.`,
        jobId: `job-${sessionId}`,
        createdAtMs: updatedAtMs,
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
    startedAtMs: updatedAtMs - 1000,
    stepStartedAtMs: null,
    createdAtMs: updatedAtMs - 1000,
    updatedAtMs,
  };
}

function toSummary(session: DiscussionSessionResponse): DiscussionSessionSummary {
  return {
    sessionId: session.sessionId,
    title: session.title,
    goal: session.goal,
    presetId: session.presetId,
    status: session.status,
    workspaceId: session.workspaceId,
    workspaceName: session.workspaceName,
    workspacePath: session.workspacePath,
    models: session.models,
    attachedSkills: session.attachedSkills,
    roundCounter: session.roundCounter,
    maxRounds: session.maxRounds,
    turnCount: session.turns.length,
    unavailableMessage: session.unavailableMessage,
    stoppedByUser: session.stoppedByUser,
    favorite: session.favorite,
    revision: session.revision,
    startedAtMs: session.startedAtMs,
    stepStartedAtMs: session.stepStartedAtMs,
    createdAtMs: session.createdAtMs,
    updatedAtMs: session.updatedAtMs,
  };
}

function makeDagRunView(
  dagRunId: string,
  state: DagRunView['state'],
  memberState: 'WORKING' | 'WAITING' | 'STOPPED',
  turnsUsed: number,
): DagRunView {
  return {
    dagRunId,
    workspaceId: WORKSPACE_ID,
    title: '회차별 토론 종료 확정과 부재중 알림 복구',
    state,
    requiredVerifierQuorum: 1,
    totalTurnsUsed: turnsUsed,
    maxTotalTurns: 12,
    committedSeenWatermark: turnsUsed > 0 ? 1 : 0,
    members: [
      {
        memberId: '11111111-1111-4111-8111-111111111111',
        rosterName: 'coordinator',
        roleKind: 'COORDINATOR',
        workspaceMode: 'INHERIT',
        worktreePath: null,
        memberState,
        profileId: 'prof-1',
        modelLabel: 'gpt-6.2-sol',
        committedSeenSeq: turnsUsed > 0 ? 1 : 0,
        inflightTargetSeq: 1,
        activeSnapshotId: null,
        turnsUsed,
      },
    ],
    events: [],
    verdicts: [],
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementId: null,
    settledFileCount: null,
    outboxSequence: null,
  };
}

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
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('Plan execution status deduplication, rerun confirmation, and sidebar order stability', () => {
  const planDraft: DiscussionPlanHandoffResponse = {
    sessionId: 'disc-plan-1',
    planId: 'plan-alpha',
    moderatorModel: 'gpt-6.2-sol',
    planTitle: '회차별 토론 종료 확정과 부재중 알림 복구',
    planPrompt: '1. 종료 확정 처리\n2. 알림 복구 검증',
    recommendedMode: 'dag',
    citedPaths: [],
    generatedAtMs: 1_795_500_000_000,
  };

  const sixStaleLaunchesHistory: readonly DiscussionPlanHistoryEntry[] = [
    {
      planId: 'plan-alpha',
      planTitle: planDraft.planTitle,
      planPrompt: planDraft.planPrompt,
      recommendedMode: 'dag',
      moderatorModel: 'gpt-6.2-sol',
      generatedAtMs: planDraft.generatedAtMs,
      launches: [
        { runId: 'run-6', executionMode: 'dag', title: planDraft.planTitle, launchedAtMs: 600 },
        { runId: 'run-5', executionMode: 'dag', title: planDraft.planTitle, launchedAtMs: 500 },
        { runId: 'run-4', executionMode: 'dag', title: planDraft.planTitle, launchedAtMs: 400 },
        { runId: 'run-3', executionMode: 'dag', title: planDraft.planTitle, launchedAtMs: 300 },
        { runId: 'run-2', executionMode: 'dag', title: planDraft.planTitle, launchedAtMs: 200 },
        { runId: 'run-1', executionMode: 'dag', title: planDraft.planTitle, launchedAtMs: 100 },
      ],
    },
  ];

  it('collapses 6 historical launches into 1 accurate status badge (진행 중 / 완료 / 종료됨)', () => {
    const runningIndex: PlanExecutionStatusIndex = buildPlanExecutionStatusIndex({
      dagRunHistory: [makeDagRunView('run-6', 'ACTIVE', 'WORKING', 0)],
      dagRun: null,
      draftThreads: [],
      threadsByWorkspace: new Map(),
      pausedRunIds: [],
    });

    const { rerender } = render(
      <DiscussionHandoffPanel
        sessionId="disc-plan-1"
        planDraft={planDraft}
        activePlanId="plan-alpha"
        planHistory={sixStaleLaunchesHistory}
        executionStatusIndex={runningIndex}
        stage="planning_review"
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="herterarchy"
        attachedSkillIds={[]}
        skills={[]}
        skillPackages={[]}
        profiles={[]}
        defaults={HANDOFF_DEFAULTS}
        onChangeStage={() => undefined}
        onRegeneratePlan={() => Promise.resolve()}
        onLaunchPlannedExecution={() => Promise.resolve()}
        onDismiss={() => undefined}
      />,
    );

    const historyStrip = screen.getByTestId('discussion-plan-history-strip');
    expect(within(historyStrip).queryAllByText('DAG 실행됨')).toHaveLength(0);
    const runningBadge = within(historyStrip).getByTestId(
      'discussion-plan-history-status-plan-alpha',
    );
    expect(runningBadge.textContent).toBe('DAG 진행 중');
    expect(runningBadge.getAttribute('data-execution-state')).toBe('running');

    const completedIndex = buildPlanExecutionStatusIndex({
      dagRunHistory: [makeDagRunView('run-6', 'SETTLED', 'WAITING', 1)],
      dagRun: null,
      draftThreads: [],
      threadsByWorkspace: new Map(),
      pausedRunIds: [],
    });
    rerender(
      <DiscussionHandoffPanel
        sessionId="disc-plan-1"
        planDraft={planDraft}
        activePlanId="plan-alpha"
        planHistory={sixStaleLaunchesHistory}
        executionStatusIndex={completedIndex}
        stage="planning_review"
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="herterarchy"
        attachedSkillIds={[]}
        skills={[]}
        skillPackages={[]}
        profiles={[]}
        defaults={HANDOFF_DEFAULTS}
        onChangeStage={() => undefined}
        onRegeneratePlan={() => Promise.resolve()}
        onLaunchPlannedExecution={() => Promise.resolve()}
        onDismiss={() => undefined}
      />,
    );
    const completedBadge = within(historyStrip).getByTestId(
      'discussion-plan-history-status-plan-alpha',
    );
    expect(completedBadge.textContent).toBe('DAG 완료');
    expect(completedBadge.getAttribute('data-execution-state')).toBe('completed');

    const terminatedIndex = buildPlanExecutionStatusIndex({
      dagRunHistory: [makeDagRunView('run-6', 'ABORTED', 'STOPPED', 0)],
      dagRun: null,
      draftThreads: [],
      threadsByWorkspace: new Map(),
      pausedRunIds: [],
    });
    rerender(
      <DiscussionHandoffPanel
        sessionId="disc-plan-1"
        planDraft={planDraft}
        activePlanId="plan-alpha"
        planHistory={sixStaleLaunchesHistory}
        executionStatusIndex={terminatedIndex}
        stage="planning_review"
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="herterarchy"
        attachedSkillIds={[]}
        skills={[]}
        skillPackages={[]}
        profiles={[]}
        defaults={HANDOFF_DEFAULTS}
        onChangeStage={() => undefined}
        onRegeneratePlan={() => Promise.resolve()}
        onLaunchPlannedExecution={() => Promise.resolve()}
        onDismiss={() => undefined}
      />,
    );
    const terminatedBadge = within(historyStrip).getByTestId(
      'discussion-plan-history-status-plan-alpha',
    );
    expect(terminatedBadge.textContent).toBe('DAG 종료됨');
    expect(terminatedBadge.getAttribute('data-execution-state')).toBe('terminated');
  });

  it('requires explicit confirmation with data-loss warning when running or past execution exists', async () => {
    const user = userEvent.setup();
    const launchSpy = vi.fn<(payload: DiscussionPlannedExecutionPayload) => Promise<void>>(() =>
      Promise.resolve(),
    );

    const runningIndex = buildPlanExecutionStatusIndex({
      dagRunHistory: [makeDagRunView('run-6', 'ACTIVE', 'WORKING', 0)],
      dagRun: null,
      draftThreads: [],
      threadsByWorkspace: new Map(),
      pausedRunIds: [],
    });

    const { rerender } = render(
      <DiscussionHandoffPanel
        sessionId="disc-plan-1"
        planDraft={planDraft}
        activePlanId="plan-alpha"
        planHistory={sixStaleLaunchesHistory}
        executionStatusIndex={runningIndex}
        stage="execution_setup"
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="herterarchy"
        attachedSkillIds={[]}
        skills={[]}
        skillPackages={[]}
        profiles={[]}
        defaults={HANDOFF_DEFAULTS}
        onChangeStage={() => undefined}
        onRegeneratePlan={() => Promise.resolve()}
        onLaunchPlannedExecution={launchSpy}
        onDismiss={() => undefined}
      />,
    );

    // 1) In-progress execution -> warns that it is currently running and all progress will be lost
    await user.click(screen.getByTestId('discussion-handoff-launch-button'));
    expect(launchSpy).not.toHaveBeenCalled();
    const runningDialog = screen.getByTestId('plan-rerun-confirm-dialog');
    expect(runningDialog.getAttribute('data-rerun-kind')).toBe('running');
    expect(runningDialog.textContent).toContain('현재 실행이 진행 중입니다');
    expect(runningDialog.textContent).toContain('모두 사라집니다');

    await user.click(within(runningDialog).getByTestId('plan-rerun-cancel-button'));
    expect(screen.queryByTestId('plan-rerun-confirm-dialog')).toBeNull();
    expect(launchSpy).not.toHaveBeenCalled();

    // 2) Past execution record -> warns that prior record exists and will be erased on rerun
    const finishedIndex = buildPlanExecutionStatusIndex({
      dagRunHistory: [makeDagRunView('run-6', 'SETTLED', 'WAITING', 1)],
      dagRun: null,
      draftThreads: [],
      threadsByWorkspace: new Map(),
      pausedRunIds: [],
    });
    rerender(
      <DiscussionHandoffPanel
        sessionId="disc-plan-1"
        planDraft={planDraft}
        activePlanId="plan-alpha"
        planHistory={sixStaleLaunchesHistory}
        executionStatusIndex={finishedIndex}
        stage="execution_setup"
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="herterarchy"
        attachedSkillIds={[]}
        skills={[]}
        skillPackages={[]}
        profiles={[]}
        defaults={HANDOFF_DEFAULTS}
        onChangeStage={() => undefined}
        onRegeneratePlan={() => Promise.resolve()}
        onLaunchPlannedExecution={launchSpy}
        onDismiss={() => undefined}
      />,
    );

    await user.click(screen.getByTestId('discussion-handoff-launch-button'));
    expect(launchSpy).not.toHaveBeenCalled();
    const pastDialog = screen.getByTestId('plan-rerun-confirm-dialog');
    expect(pastDialog.getAttribute('data-rerun-kind')).toBe('past_record');
    expect(pastDialog.textContent).toContain('이미 실행한 기록이 있습니다');
    expect(pastDialog.textContent).toContain('모두 사라집니다');

    await user.click(within(pastDialog).getByTestId('plan-rerun-confirm-button'));
    await waitFor(() => {
      expect(launchSpy).toHaveBeenCalledTimes(1);
    });
    const dispatched = launchSpy.mock.calls[0]?.[0];
    expect(dispatched?.sessionId).toBe('disc-plan-1');
    expect(dispatched?.planId).toBe('plan-alpha');
    expect(dispatched?.replaceExistingExecution).toBe(true);
    expect(dispatched?.replaceRunIds).toContain('run-6');
  });

  it('keeps clicked discussion rooms at their exact sidebar row index instead of jumping to top', async () => {
    const user = userEvent.setup();
    const topSession = makeDiscussionResponse('disc-row-1', '첫 번째 아키텍처 토론', 3_000_000);
    const midSession = makeDiscussionResponse('disc-row-2', '두 번째 프로토콜 토론', 2_000_000);
    const botSession = makeDiscussionResponse('disc-row-3', '세 번째 스토리지 토론', 1_000_000);
    const byId = new Map<string, DiscussionSessionResponse>([
      [topSession.sessionId, topSession],
      [midSession.sessionId, midSession],
      [botSession.sessionId, botSession],
    ]);

    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });
    vi.spyOn(client, 'healthz').mockResolvedValue({ status: 'alive', requestId: 'req-hz' });
    vi.spyOn(client, 'getDiscussionHarnessTemplate').mockResolvedValue(makeHarness());
    vi.spyOn(client, 'listDiscussionPersonas').mockResolvedValue({ personas: [] });
    vi.spyOn(client, 'fetchConsoleProjects').mockResolvedValue({
      projects: [
        {
          projectId: WORKSPACE_ID,
          workspaceId: WORKSPACE_ID,
          displayName: 'herterarchy',
          hostPath: HOST_PATH,
          createdAtMs: 1_000_000,
          updatedAtMs: 1_000_000,
        },
      ],
    });
    vi.spyOn(client, 'fetchConsoleItemMetadata').mockResolvedValue({ items: [] });
    vi.spyOn(client, 'listForgeLocations').mockResolvedValue([]);
    vi.spyOn(client, 'listWorkspaceScopes').mockResolvedValue([]);
    vi.spyOn(client, 'listProfiles').mockResolvedValue([]);
    vi.spyOn(client, 'listDiscussions').mockResolvedValue({
      sessions: [toSummary(topSession), toSummary(midSession), toSummary(botSession)],
    });
    const getDiscussionSpy = vi
      .spyOn(client, 'getDiscussion')
      .mockImplementation((sessionId) => {
        const found = byId.get(sessionId);
        return found !== undefined
          ? Promise.resolve(found)
          : Promise.reject(new Error('missing session'));
      });

    rememberSelectedProject(WORKSPACE_ID);
    render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        desktopBridge={makeStubBridge()}
        initialCenterView="discussion"
      />,
    );

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await within(sidebar).findByTestId('sidebar-project-thread-disc-row-3');

    const readSidebarOrder = (): readonly string[] =>
      Array.from(sidebar.querySelectorAll('[data-testid^="sidebar-project-thread-"]')).map(
        (el) => el.getAttribute('data-testid') ?? '',
      );

    expect(readSidebarOrder()).toEqual([
      'sidebar-project-thread-disc-row-1',
      'sidebar-project-thread-disc-row-2',
      'sidebar-project-thread-disc-row-3',
    ]);

    // Click the bottom room -> loads full session via getDiscussion, MUST stay at index 2
    const botRow = within(sidebar).getByTestId('sidebar-project-thread-disc-row-3');
    await user.click(within(botRow).getByRole('button', { name: /세 번째 스토리지 토론/ }));
    await waitFor(() => {
      expect(getDiscussionSpy).toHaveBeenCalledWith('disc-row-3');
      expect(screen.getByTestId('discussion-arena-view').textContent).toContain(
        '세 번째 스토리지 토론 합의 결론입니다.',
      );
    });
    expect(readSidebarOrder()).toEqual([
      'sidebar-project-thread-disc-row-1',
      'sidebar-project-thread-disc-row-2',
      'sidebar-project-thread-disc-row-3',
    ]);

    // Click the middle room -> MUST stay at index 1
    const midRow = within(sidebar).getByTestId('sidebar-project-thread-disc-row-2');
    await user.click(within(midRow).getByRole('button', { name: /두 번째 프로토콜 토론/ }));
    await waitFor(() => {
      expect(getDiscussionSpy).toHaveBeenCalledWith('disc-row-2');
      expect(screen.getByTestId('discussion-arena-view').textContent).toContain(
        '두 번째 프로토콜 토론 합의 결론입니다.',
      );
    });
    expect(readSidebarOrder()).toEqual([
      'sidebar-project-thread-disc-row-1',
      'sidebar-project-thread-disc-row-2',
      'sidebar-project-thread-disc-row-3',
    ]);
  });

  it('preserves all 4 DAG nodes with unique rosterNames when scaling 3->4 or configuring 2 verifiers', () => {
    // 1) Scaling 3인 -> 4인 inserts the 2nd worker in Stage 2 instead of duplicating @verifier-1
    const threeSlots = buildDefaultAgentSlots(3, 'gemini-4-argon', 'high');
    expect(threeSlots.map((s) => `${s.role}:${s.rosterName}`)).toEqual([
      'COORDINATOR:coordinator',
      'WORKER:worker-1',
      'VERIFIER:verifier-1',
    ]);
    const scaledFourSlots = reconcileAgentSlots(threeSlots, 4, 'gemini-4-argon', 'high');
    expect(scaledFourSlots).toHaveLength(4);
    expect(scaledFourSlots.map((s) => `${s.role}:${s.rosterName}`)).toEqual([
      'COORDINATOR:coordinator',
      'WORKER:worker-1',
      'WORKER:worker-2',
      'VERIFIER:verifier-1',
    ]);

    // 2) Exact reproduction of screenshot: 4 manual slots where #3 and #4 are both VERIFIER with colliding 'verifier-1'
    const collidingManualFourSlots: readonly ComposerAgentSlotSpec[] = [
      {
        slotIndex: 1,
        rosterName: 'coordinator',
        role: 'COORDINATOR',
        provider: 'agy',
        modelId: 'gemini-4-argon',
        effect: 'high',
        selectionMode: 'manual',
      },
      {
        slotIndex: 2,
        rosterName: 'worker-1',
        role: 'WORKER',
        provider: 'agy',
        modelId: 'gemini-4-neon',
        effect: 'xhigh',
        selectionMode: 'manual',
      },
      {
        slotIndex: 3,
        rosterName: 'verifier-1',
        role: 'VERIFIER',
        provider: 'agy',
        modelId: 'claude-sonnet-5-5',
        effect: 'medium',
        selectionMode: 'manual',
      },
      {
        slotIndex: 4,
        rosterName: 'verifier-1',
        role: 'VERIFIER',
        provider: 'codex',
        modelId: 'gpt-6.2-sol',
        effect: 'high',
        selectionMode: 'manual',
      },
    ];

    const repairedFourSlots = reconcileAgentSlots(
      collidingManualFourSlots,
      4,
      'gemini-4-argon',
      'high',
    );
    expect(repairedFourSlots).toHaveLength(4);
    expect(repairedFourSlots.map((s) => `${s.role}:${s.rosterName}:${s.modelId}`)).toEqual([
      'COORDINATOR:coordinator:gemini-4-argon',
      'WORKER:worker-1:gemini-4-neon',
      'VERIFIER:verifier-1:claude-sonnet-5-5',
      'VERIFIER:verifier-2:gpt-6.2-sol',
    ]);

    // 3) Wire-level defense-in-depth also deduplicates colliding handles and prevents >1 coordinator
    const wireCounts = {
      coordinator: 0,
      researcher: 0,
      worker: 0,
      reviewer: 0,
      verifier: 0,
      synthesizer: 0,
      helper: 0,
      monitor: 0,
    };
    const wireUsed = new Set<string>();
    const wireEntries = applySlotRoleUpdate(collidingManualFourSlots, 2, 'COORDINATOR').map(
      (slot, index, arr) =>
        normalizeDagRunRosterEntry({
          slotRole: slot.role,
          rawRosterName: slot.rosterName,
          index,
          total: arr.length,
          roleCounts: wireCounts,
          usedNames: wireUsed,
        }),
    );
    expect(wireEntries).toHaveLength(4);
    expect(wireEntries.filter((e) => e.role === 'coordinator')).toHaveLength(1);
    expect(new Set(wireEntries.map((e) => e.rosterName)).size).toBe(4);

    // 4) DAG wave projection builds all 4 DAG nodes (Stage 1: 1, Stage 2: 1, Stage 3: 2)
    const dagRunWithFourMembers: DagRunView = {
      ...makeDagRunView('run-4nodes', 'ACTIVE', 'WAITING', 0),
      members: repairedFourSlots.map((slot, idx) => ({
        memberId: `${String(idx + 1).repeat(8)}-1111-4111-8111-111111111111`,
        rosterName: slot.rosterName,
        roleKind: slot.role === 'COORDINATOR' ? 'COORDINATOR' : slot.role === 'VERIFIER' ? 'VERIFIER' : 'WORKER',
        workspaceMode: slot.role === 'WORKER' ? 'SHARE' : 'INHERIT',
        worktreePath: null,
        memberState: 'WAITING',
        profileId: `prof-${String(idx + 1)}`,
        modelLabel: slot.modelId,
        committedSeenSeq: 0,
        inflightTargetSeq: 1,
        activeSnapshotId: null,
        turnsUsed: 0,
      })),
    };
    const projected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: {
        id: 'exec-run-4nodes',
        workspaceId: WORKSPACE_ID,
        goalId: null,
        dagRunId: 'run-4nodes',
        kind: 'execution',
        executionMode: 'dag',
        status: 'running',
        title: '4노드 DAG 검증',
        relativeAge: 'now',
        unread: true,
      },
      activeDraftTurn: null,
      resolvedActiveThread: null,
      dagRun: dagRunWithFourMembers,
      dagRunHistory: [dagRunWithFourMembers],
      activeWorkspaceId: WORKSPACE_ID,
    });
    expect(projected?.dagState.nodes).toHaveLength(4);
    expect(projected?.dagState.nodes.map((n) => n.title)).toEqual([
      '@coordinator · 설계·조율',
      '@worker-1 · 구현',
      '@verifier-1 · 검증',
      '@verifier-2 · 검증',
    ]);
  });
});
