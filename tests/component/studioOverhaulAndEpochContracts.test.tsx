import { createRef } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
} from '../../src/renderer/api/types';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
  type DiscussionRoomHandle,
  type DiscussionSessionSnapshot,
} from '../../src/renderer/components/center/DiscussionRoom';
import { buildPriorContextAndOutputsForReusedNodes } from '../../src/renderer/components/center/dagNodeRerunPlan';
import {
  DAG_WAVE_BOARD_MARKER,
  filterNativeSwarmRunsOnly,
} from '../../src/renderer/components/center/waveDagProjection';
import { SidebarNotificationBell } from '../../src/renderer/components/common/NotificationCenterUi';
import type { SwarmRunView } from '../../src/renderer/components/types/uiModels';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';
import { NotificationCenterStore } from '../../src/renderer/stores/notificationCenterStore';
import { parseWorkspaceId } from '../../src/shared/ids';

const TEST_WORKSPACE_ID = parseWorkspaceId('00000000-0000-4000-8000-000000000101');

function makeSwarmRunView(overrides: Partial<SwarmRunView> = {}): SwarmRunView {
  return {
    swarmRunId: overrides.swarmRunId ?? 'run-native-1',
    workspaceId: overrides.workspaceId ?? TEST_WORKSPACE_ID,
    title: overrides.title ?? 'Native Swarm Run',
    state: overrides.state ?? 'ACTIVE',
    requiredVerifierQuorum: overrides.requiredVerifierQuorum ?? 1,
    totalTurnsUsed: overrides.totalTurnsUsed ?? 0,
    maxTotalTurns: overrides.maxTotalTurns ?? 12,
    committedSeenWatermark: overrides.committedSeenWatermark ?? 0,
    members: overrides.members ?? [],
    messages: overrides.messages ?? [],
    verdicts: overrides.verdicts ?? [],
    convergedCommitOid: overrides.convergedCommitOid ?? null,
    convergedTreeBlake3Hex: overrides.convergedTreeBlake3Hex ?? null,
    convergedDiffDigestHex: overrides.convergedDiffDigestHex ?? null,
    settlementId: overrides.settlementId ?? null,
    settledFileCount: overrides.settledFileCount ?? null,
    outboxSequence: overrides.outboxSequence ?? null,
    ...(overrides.timestampMs !== undefined ? { timestampMs: overrides.timestampMs } : {}),
  };
}

function makeHarnessTemplate(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'test-harness',
    version: 'v4-test',
    activePresetId: 'balanced',
    defaultMaxRounds: 2,
    presets: [
      {
        id: 'balanced',
        displayName: '균형 토론',
        description: '테스트 하네스',
        defaultMaxRounds: 2,
      },
    ],
    system: {
      participantPreamble: 'preamble',
      untrustedTurnsGuard: 'guard',
      citationHarness: 'citation',
      injectedSteeringPrefix: 'steering',
    },
    convergenceGate: {
      concludedTag: '[CONVERGED]',
      continueTag: '[CONTINUE]',
      gateInstructionTemplate: 'gate',
      finalSynthesisInstruction: 'final',
    },
    initialSteps: [],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '중재자 스티어링',
      instruction: 'steer',
    },
  };
}

function makeDiscussionSessionResponse(
  overrides: Partial<DiscussionSessionResponse> = {},
): DiscussionSessionResponse {
  const catalog = getModelCatalogSnapshot();
  const modelA = catalog.models[0] ?? catalog.defaultModel;
  const modelMod = catalog.models[1] ?? catalog.defaultModel;
  const modelB = catalog.models[2] ?? catalog.defaultModel;
  return {
    sessionId: overrides.sessionId ?? 'disc-v4-1',
    requestId: overrides.requestId ?? 'req-v4-1',
    title: overrides.title ?? '아키텍처 검증 토론',
    goal: overrides.goal ?? '결론 및 확장 에포크 계약을 검증합니다.',
    presetId: 'balanced',
    harnessVersion: 'v4',
    status: overrides.status ?? 'partial',
    workspaceId: TEST_WORKSPACE_ID,
    workspaceName: 'repo',
    workspacePath: '/repo',
    models: {
      a: {
        id: modelA.id,
        label: modelA.displayName,
        provider: modelA.provider,
        modelId: modelA.id,
        effect: modelA.defaultEffect,
      },
      moderator: {
        id: modelMod.id,
        label: modelMod.displayName,
        provider: modelMod.provider,
        modelId: modelMod.id,
        effect: modelMod.defaultEffect,
      },
      b: {
        id: modelB.id,
        label: modelB.displayName,
        provider: modelB.provider,
        modelId: modelB.id,
        effect: modelB.defaultEffect,
      },
    },
    attachedSkills: [],
    enableWebSearch: false,
    roundCounter: overrides.roundCounter ?? 2,
    maxRounds: overrides.maxRounds ?? 2,
    steps: overrides.steps ?? [],
    activeStep: overrides.activeStep ?? null,
    activeSteps: overrides.activeSteps ?? [],
    turns: overrides.turns ?? [
      {
        turnSeq: 1,
        role: 'a',
        model: modelA.id,
        text: '초안 A 의견',
        reasoningSummary: null,
        jobId: 'job-1',
        roundIndex: 1,
        stepLabel: 'R1-A',
        isSteering: false,
        events: [],
        createdAtMs: 1_700_000_001_000,
      },
      {
        turnSeq: 2,
        role: 'moderator',
        model: modelMod.id,
        text: 'Epoch 1 종합 결론 본문입니다.',
        reasoningSummary: null,
        jobId: 'job-2',
        roundIndex: 2,
        stepLabel: '결론',
        isSteering: false,
        events: [],
        createdAtMs: 1_700_000_002_000,
      },
    ],
    liveEvents: [],
    unavailableMessage: overrides.unavailableMessage ?? null,
    stoppedByUser: overrides.stoppedByUser ?? false,
    pendingInterventionsCount: overrides.pendingInterventionsCount ?? 0,
    favorite: false,
    revision: overrides.revision ?? 2,
    startedAtMs: 1_700_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_003_000,
    ...(overrides.epochCompletions !== undefined
      ? { epochCompletions: overrides.epochCompletions }
      : {}),
    ...(overrides.latestCompletion !== undefined
      ? { latestCompletion: overrides.latestCompletion }
      : {}),
    ...(overrides.pendingExtension !== undefined
      ? { pendingExtension: overrides.pendingExtension }
      : {}),
    ...(overrides.lastInterventionReceipt !== undefined
      ? { lastInterventionReceipt: overrides.lastInterventionReceipt }
      : {}),
    ...(overrides.planHistory !== undefined ? { planHistory: overrides.planHistory } : {}),
  };
}

describe('Studio overhaul & Discussion/Notification v4 contracts', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('strictly excludes DAG runs (by executionMode or board marker) from Swarm Studio and builds prior wave context', () => {
    const dagByMeta = makeSwarmRunView({
      swarmRunId: 'run-dag-meta',
      title: 'DAG via metadata',
    });
    const dagByMarker = makeSwarmRunView({
      swarmRunId: 'run-dag-marker',
      title: 'DAG without metadata yet',
      messages: [
        {
          messageId: 'm-1',
          sequence: 1,
          authorRosterName: 'user',
          recipients: ['coordinator'],
          mentionsAll: false,
          body: `Implement auth\n${DAG_WAVE_BOARD_MARKER}\n`,
          submittedAtMs: 1_700_000_000_000,
        },
      ],
    });
    const nativeSwarm = makeSwarmRunView({
      swarmRunId: 'run-swarm-native',
      title: 'True Swarm Collaboration',
      messages: [
        {
          messageId: 'm-2',
          sequence: 1,
          authorRosterName: 'user',
          recipients: ['coordinator'],
          mentionsAll: false,
          body: '@coordinator\nCollaborate on design review',
          submittedAtMs: 1_700_000_000_000,
        },
      ],
    });

    const filtered = filterNativeSwarmRunsOnly(
      [dagByMeta, dagByMarker, nativeSwarm],
      (runId) => (runId === 'run-dag-meta' ? 'dag' : null),
    );
    expect(filtered.map((run) => run.swarmRunId)).toEqual(['run-swarm-native']);

    const { priorWaveContext: priorContext } = buildPriorContextAndOutputsForReusedNodes({
      nodes: [
        {
          nodeId: 'node-stage-1',
          ordinal: 1,
          title: '@coordinator · 설계·조율',
          objective: 'Plan waves',
          acceptance: [],
          lifecycle: 'completed',
          lifecycleReason: null,
          status: 'completed',
          waitingOn: [],
          revision: 1,
          evidenceCount: 1,
          snapshotId: null,
        },
        {
          nodeId: 'node-stage-2',
          ordinal: 2,
          title: '@worker-1 · 구현',
          objective: 'Implement slice',
          acceptance: [],
          lifecycle: 'failed',
          lifecycleReason: 'timeout',
          status: 'failed',
          waitingOn: ['node-stage-1'],
          revision: 1,
          evidenceCount: 0,
          snapshotId: null,
        },
      ],
      edges: [{ upstream: 'node-stage-1', downstream: 'node-stage-2' }],
      reusedNodeIds: new Set(['node-stage-1']),
      streamTextByNodeId: new Map([['node-stage-1', 'Stage 1 verified slice plan ready.']]),
    });
    expect(priorContext).toContain('Stage 1 verified slice plan ready.');
    expect(priorContext).not.toContain('Implement slice');
  });

  it('wires interactive pendingExtension decision, intervention receipt requestId, and durable planHistory restoration in DiscussionRoom', async () => {
    const user = userEvent.setup();
    const roomRef = createRef<DiscussionRoomHandle>();
    const sentRequestIds: Array<string | undefined> = [];
    const submitIntervention = vi.fn(
      (sessionId: string, _text: string, _signal?: AbortSignal, requestId?: string) => {
        sentRequestIds.push(requestId);
        return Promise.resolve(
          makeDiscussionSessionResponse({
            sessionId,
            status: 'partial',
            lastInterventionReceipt: {
              requestId: requestId ?? 'req-fallback',
              assignedEpoch: 2,
              disposition: 'next_epoch',
              committedAtMs: 1_700_000_005_000,
              summaryHeadline: '사용자 중재가 다음 에포크 지시로 등록되었습니다.',
            },
          }),
        );
      },
    );
    const submitExtensionDecision = vi.fn().mockResolvedValue(
      makeDiscussionSessionResponse({
        sessionId: 'disc-v4-1',
        status: 'completed',
        pendingExtension: null,
        latestCompletion: {
          epochNumber: 1,
          conclusionTurnSeq: 2,
          endedAtMs: 1_700_000_006_000,
          terminationReason: 'user_stopped',
          consensusOutcome: 'explicit_consensus',
          hasConcreteDisagreement: false,
          summaryHeadline: 'Epoch 1 최종 결론이 확정되었습니다.',
        },
      }),
    );

    const mockClient: DiscussionRoomClient = {
      fetchHarness: vi.fn().mockResolvedValue(makeHarnessTemplate()),
      createSession: vi.fn(),
      streamSession: vi.fn().mockResolvedValue(undefined),
      submitIntervention,
      submitExtensionDecision,
      stopSession: vi.fn(),
    };

    const catalog = getModelCatalogSnapshot();
    const modelA = catalog.models[0] ?? catalog.defaultModel;
    const modelMod = catalog.models[1] ?? catalog.defaultModel;
    const modelB = catalog.models[2] ?? catalog.defaultModel;

    render(
      <DiscussionRoom
        active={true}
        controllerRef={roomRef}
        discussionClient={mockClient}
        focusTurnSeq={2}
        focusTurnNonce={1}
      />,
    );

    const restoredSnapshot: DiscussionSessionSnapshot = {
      sessionId: 'disc-v4-1',
      workspaceId: TEST_WORKSPACE_ID,
      workspaceName: 'repo',
      workspacePath: '/repo',
      title: '아키텍처 검증 토론',
      goal: '결론 및 확장 에포크 계약을 검증합니다.',
      models: { a: modelA, moderator: modelMod, b: modelB },
      effects: {
        a: modelA.defaultEffect,
        moderator: modelMod.defaultEffect,
        b: modelB.defaultEffect,
      },
      attachedSkillIds: [],
      steps: [],
      turns: [
        {
          turnSeq: 1,
          role: 'a',
          model: modelA.id,
          text: '초안 A 의견',
          jobId: 'job-1',
        },
        {
          turnSeq: 2,
          role: 'moderator',
          model: modelMod.id,
          text: 'Epoch 1 종합 결론 본문입니다.',
          jobId: 'job-2',
        },
      ],
      status: 'partial',
      result: {
        requestId: 'req-v4-1',
        status: 'partial',
        turns: [
          {
            turnSeq: 1,
            role: 'a',
            model: modelA.id,
            text: '초안 A 의견',
            jobId: 'job-1',
          },
          {
            turnSeq: 2,
            role: 'moderator',
            model: modelMod.id,
            text: 'Epoch 1 종합 결론 본문입니다.',
            jobId: 'job-2',
          },
        ],
      },
      unavailableMessage: null,
      roundCounter: 2,
      latestCompletion: {
        epochNumber: 1,
        conclusionTurnSeq: 2,
        endedAtMs: 1_700_000_002_000,
        terminationReason: 'max_rounds_reached',
        consensusOutcome: 'remaining_disagreement',
        hasConcreteDisagreement: true,
        summaryHeadline: '핵심 쟁점이 남아 추가 토론 확인이 필요합니다.',
      },
      pendingExtension: {
        epochNumber: 1,
        suggestedExtraRounds: 2,
        reason: '참가자 A와 B가 마이그레이션 롤백 전략에서 이견을 유지하고 있습니다.',
        triggerKind: 'remaining_disagreement',
        requestedAtMs: 1_700_000_003_000,
      },
      planHistory: [
        {
          planId: 'plan-durable-1',
          planTitle: '1차 롤백 안전화 구현 계획',
          planPrompt: 'Implement staged rollback guards',
          recommendedMode: 'dag',
          moderatorModel: modelMod.id,
          citedPaths: ['src/rollback.ts'],
          generatedAtMs: 1_700_000_004_000,
          launches: [
            {
              runId: 'run-prev-dag-1',
              executionMode: 'dag',
              title: '1차 롤백 안전화 실행',
              launchedAtMs: 1_700_000_004_500,
            },
          ],
        },
      ],
      updatedAtMs: 1_700_000_004_500,
    };

    act(() => {
      roomRef.current?.restoreSession(restoredSnapshot);
    });

    // Interactive pendingExtension banner renders without generic error alert
    await waitFor(() => {
      expect(screen.getByTestId('discussion-extension-decision-banner')).not.toBeNull();
    });
    expect(screen.getByTestId('discussion-extension-decision-banner').textContent).toContain(
      '마이그레이션 롤백 전략에서 이견',
    );
    expect(screen.queryByText('토론이 중간에 멈췄어요.')).toBeNull();

    // Durable plan history auto-restores into DiscussionHandoffPanel with past launch badge
    expect(screen.getByTestId('discussion-plan-history-strip')).not.toBeNull();
    expect(screen.getByTestId('discussion-plan-history-strip').textContent).toContain(
      '1차 롤백 안전화 구현 계획',
    );
    expect(screen.getByTestId('discussion-plan-history-strip').textContent).toContain('DAG 종료됨');

    // Focus highlight marks the conclusion turn matching focusTurnSeq=2
    const conclusionSection = screen.getByLabelText('토론 결론');
    expect(conclusionSection.getAttribute('data-turn-seq')).toBe('2');
    expect(conclusionSection.getAttribute('data-focused')).toBe('true');

    // Approving extension calls submitExtensionDecision with approve=true and suggestedExtraRounds=2
    await user.click(screen.getByTestId('discussion-extension-approve-btn'));
    await waitFor(() => {
      expect(submitExtensionDecision).toHaveBeenCalledWith('disc-v4-1', {
        approve: true,
        extraRounds: 2,
      });
    });

    // Submitting a human intervention passes a non-empty requestId and renders the confirmation receipt banner
    const interventionBox = screen.getByLabelText('직접 중재 입력');
    await user.type(interventionBox, '롤백 검증 기준을 명확히 해주세요{Control>}{Enter}{/Control}');

    await waitFor(() => {
      expect(submitIntervention).toHaveBeenCalledTimes(1);
    });
    const sentRequestId = sentRequestIds[0];
    expect(typeof sentRequestId).toBe('string');
    expect(sentRequestId !== undefined && sentRequestId.length > 0).toBe(true);

    await waitFor(() => {
      expect(screen.getByTestId('discussion-intervention-receipt-banner').textContent).toContain(
        '사용자 중재가 다음 에포크 지시로 등록되었습니다.',
      );
    });
  });

  it('deduplicates notifications by dedupeKey and forwards targetTurnSeq on notification click', async () => {
    const user = userEvent.setup();
    const store = new NotificationCenterStore();
    const onSelectSession = vi.fn();

    store.push({
      title: '토론 완료',
      body: 'Epoch 1 결론이 확정되었습니다.',
      category: 'discussion',
      tone: 'success',
      targetSessionId: 'disc-deep-1',
      targetTurnSeq: 7,
      epochNumber: 1,
      dedupeKey: 'disc-epoch:disc-deep-1:1',
    });
    store.push({
      title: '토론 완료',
      body: 'Epoch 1 결론이 확정되었습니다. (갱신)',
      category: 'discussion',
      tone: 'success',
      targetSessionId: 'disc-deep-1',
      targetTurnSeq: 7,
      epochNumber: 1,
      dedupeKey: 'disc-epoch:disc-deep-1:1',
    });

    expect(store.getSnapshot().items).toHaveLength(1);
    expect(store.getSnapshot().items[0]?.targetTurnSeq).toBe(7);

    render(<SidebarNotificationBell store={store} onSelectSession={onSelectSession} />);
    await user.click(screen.getByTestId('sidebar-notification-bell-button'));
    await user.click(screen.getByText('토론 완료'));

    expect(onSelectSession).toHaveBeenCalledWith('disc-deep-1', 7);
  });
});
