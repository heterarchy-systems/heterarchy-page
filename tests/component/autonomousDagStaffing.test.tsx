import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseDagRunId,
  parseWorkspaceId,
} from '../../src/shared/ids';
import type {
  DiscussionPlanHandoffResponse,
} from '../../src/renderer/api/types';
import {
  DiscussionHandoffPanel,
  type DiscussionHandoffDefaults,
  type DiscussionPlannedExecutionPayload,
} from '../../src/renderer/components/center/DiscussionHandoffPanel';
import {
  isDagCoordinatorAutonomousSlots,
  resolveNativeRunAutonomousFlags,
} from '../../src/renderer/components/center/dagNodeSubagentSlots';
import { buildDagRetryLaunchPlan } from '../../src/renderer/components/center/dagRunAuthority';
import {
  extractPromptFromDagRunEvents,
  projectOrchestrationWaveToDagState,
} from '../../src/renderer/components/center/waveDagProjection';
import type { DagRunView } from '../../src/renderer/components/types/uiModels';

afterEach(() => {
  cleanup();
});

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const RUN_ID = parseDagRunId('33333333-3333-4333-8333-333333333333');

const EIGHT_OF_TWELVE_EXCLUSIONS = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'claude-opus-5-5',
  'gpt-6.1-terra',
] as const;

describe('Autonomous 3-Wave DAG specialist staffing & DiscussionHandoffPanel defaults', () => {
  it('keeps 1-node autonomous Stage 1 DAG pending during recruitment and preserves maxMembers + autonomousCoordinator on Stage 1 retry', () => {
    const stage1OnlyDagRun: DagRunView = {
      dagRunId: RUN_ID,
      workspaceId: WORKSPACE_ID,
      title: 'Autonomous Stage 1 Retry Check',
      state: 'ACTIVE',
      maxMembers: 4,
      maxSpawnDepth: 2,
      excludedModelIds: [...EIGHT_OF_TWELVE_EXCLUSIONS],
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 1,
      maxTotalTurns: 16,
      committedSeenWatermark: 1,
      members: [
        {
          memberId: 'm-coord',
          rosterName: 'coordinator',
          roleKind: 'COORDINATOR',
          workspaceMode: 'INHERIT',
          memberState: 'WAITING',
          profileId: 'p-coord',
          cliEngine: 'codex',
          preferredModel: 'gpt-6.2-astra',
          preferredReasoning: 'high',
          modelLabel: 'gpt-6.2-astra · high',
          committedSeenSeq: 1,
          inflightTargetSeq: 1,
          activeSnapshotId: null,
          latestSnapshotId: 'snap-1',
          turnsUsed: 1,
        },
      ],
      events: [
        {
          seq: 1,
          authorKind: 'SYSTEM',
          authorName: 'operator',
          recipients: ['coordinator'],
          mentionsAll: false,
          body: [
            '@coordinator',
            'Implement disjoint API and UI modules',
            '',
            '[HETERARCHY DAG HARNESS CONTRACT] Autonomous 3-Wave Pipeline:',
            '- Stage 1 (@coordinator, read-only): analyze scope.',
          ].join('\n'),
          createdAtMs: 1_000,
        },
      ],
      verdicts: [],
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      timestampMs: 1_000,
    };

    const midRunProjected = projectOrchestrationWaveToDagState({
      activeThreadSummary: null,
      activeDraftTurn: {
        title: 'Autonomous Stage 1 Retry Check',
        executionMode: 'dag',
        dagRunId: RUN_ID,
        awaitingReply: true,
      },
      resolvedActiveThread: null,
      dagRun: stage1OnlyDagRun,
      dagRunHistory: [stage1OnlyDagRun],
      activeWorkspaceId: WORKSPACE_ID,
    });
    expect(midRunProjected?.dagRunItem.state).toBe('ACTIVE');
    expect(midRunProjected?.dagProgress.canonical.status).toBe('pending');

    const recoveredPrompt = extractPromptFromDagRunEvents(stage1OnlyDagRun.events);
    expect(recoveredPrompt).toBe('Implement disjoint API and UI modules');

    expect(
      extractPromptFromDagRunEvents([
        {
          seq: 1,
          authorKind: 'SYSTEM',
          authorName: 'operator',
          recipients: [],
          mentionsAll: true,
          body: '@all\nImplement disjoint API and UI modules\n\n[PRIOR VERIFIED STAGE CONTEXT — RESUMING FROM STAGE 2]\nStage 1 verified',
          createdAtMs: 2_000,
        },
      ]),
    ).toBe('Implement disjoint API and UI modules');

    const retryPlan = buildDagRetryLaunchPlan({
      targetRunId: RUN_ID,
      authoritativeDagRun: stage1OnlyDagRun,
      slots: [
        {
          slotIndex: 0,
          rosterName: 'coordinator',
          role: 'COORDINATOR',
          provider: 'codex',
          modelId: 'gpt-6.2-astra',
          effect: 'high',
          selectionMode: 'manual',
        },
      ],
      eventsPrompt: recoveredPrompt,
      existingDagMeta: undefined,
      existingExecMeta: undefined,
      discussionSessions: [],
      activeThreadParentId: undefined,
      activeDraftParentId: undefined,
      activeDraftPrompt: undefined,
      activeThreadPrompt: undefined,
      activeThreadTitle: undefined,
      activeThreadFavorite: undefined,
      defaultExcludedModelIds: [],
    });
    expect(retryPlan.kind).toBe('ok');
    if (retryPlan.kind !== 'ok') {
      throw new Error('Expected ok retry plan');
    }
    expect(retryPlan.count).toBe(4);
    expect(retryPlan.autonomousCoordinator).toBe(true);
    expect(retryPlan.prompt).toBe('Implement disjoint API and UI modules');
    expect(
      resolveNativeRunAutonomousFlags({
        startFromWaveIndex: 0,
        effectiveRunSlots: [
          {
            slotIndex: 0,
            rosterName: 'coordinator',
            role: 'COORDINATOR',
            provider: 'codex',
            modelId: 'gpt-6.2-astra',
            effect: 'high',
            selectionMode: 'manual',
          },
        ],
        count: retryPlan.count,
        forceAutonomousCoordinator: retryPlan.autonomousCoordinator,
      }),
    ).toEqual({ autonomousCoordinator: true, expectedDagMemberCount: 1 });
  });

  it('defaults DiscussionHandoffPanel dagAgentSlots to Coordinator-led auto mode and preserves downstream auto on count expansion', async () => {
    const user = userEvent.setup();
    const launchSpy = vi.fn<(payload: DiscussionPlannedExecutionPayload) => Promise<void>>(() =>
      Promise.resolve(),
    );

    const planDraft: DiscussionPlanHandoffResponse = {
      sessionId: 'disc-auto-dag-1',
      planId: 'plan-auto-dag-1',
      moderatorModel: 'gpt-6.2-astra',
      planTitle: 'Coordinator 자율 편성 DAG 계획',
      planPrompt: '## 실행 목표\n- 하위 Wave 전문가 모델을 자율 편성합니다.',
      recommendedMode: 'dag',
      citedPaths: ['src/renderer/api/runComposerDag.ts'],
      generatedAtMs: 1_795_000_010_000,
    };

    const defaults: DiscussionHandoffDefaults = {
      dagModelMode: 'mixed',
      dagAgentCount: 4,
      dagExcludedModelIds: [...EIGHT_OF_TWELVE_EXCLUSIONS],
      dagAgentSlots: [],
      approvalMode: 'approve_for_me',
    };

    render(
      <DiscussionHandoffPanel
        sessionId="disc-auto-dag-1"
        planDraft={planDraft}
        stage="execution_setup"
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="heterarchy-page"
        attachedSkillIds={[]}
        defaults={defaults}
        onChangeStage={() => undefined}
        onRegeneratePlan={() => Promise.resolve()}
        onLaunchPlannedExecution={launchSpy}
        onDismiss={() => undefined}
      />,
    );

    const coordStrip = screen.getByTestId('discussion-handoff-coordinator-strip');
    expect(coordStrip.textContent).toContain('최대 4인 범위에서 Coordinator가 하위 단계 자율 편성');

    await user.click(within(coordStrip).getByTestId('discussion-handoff-model-pool-toggle'));
    expect(screen.getByTestId('discussion-handoff-model-pool-panel').textContent).toContain(
      '선택된 모델 풀 안에서 Coordinator가 하위 Wave의 역할·모델·추론 강도를 자율 편성합니다.',
    );

    await user.click(screen.getByTestId('discussion-handoff-slots-toggle'));
    const autoBtn = screen.getByTestId('discussion-handoff-auto-select-btn');
    expect(autoBtn.getAttribute('aria-pressed')).toBe('true');

    expect(screen.getByLabelText<HTMLSelectElement>('Slot 1 모델').value).toBe('gpt-6.2-astra');
    expect(screen.getByLabelText<HTMLSelectElement>('Slot 2 모델').value).toBe('gpt-6-luna');
    expect(screen.getByLabelText<HTMLSelectElement>('Slot 3 모델').value).toBe('claude-sonnet-5-6');
    expect(screen.getByLabelText<HTMLSelectElement>('Slot 4 모델').value).toBe('gpt-6.2-sol');

    await user.click(screen.getByTestId('agent-count-option-5'));
    expect(screen.getByTestId('discussion-handoff-auto-select-btn').getAttribute('aria-pressed')).toBe('true');

    await user.click(screen.getByTestId('discussion-handoff-launch-button'));
    await waitFor(() => {
      expect(launchSpy).toHaveBeenCalledTimes(1);
    });
    const payload = launchSpy.mock.calls[0]?.[0];
    expect(payload).toBeDefined();
    if (payload === undefined) {
      throw new Error('Expected launch payload');
    }
    expect(payload.agentCount).toBe(5);
    expect(payload.agentSlots).toHaveLength(5);
    expect(payload.agentSlots[0]?.selectionMode).toBe('manual');
    expect(payload.agentSlots.slice(1).every((s) => s.selectionMode === 'auto')).toBe(true);
    expect(isDagCoordinatorAutonomousSlots(payload.agentSlots)).toBe(true);

    expect(
      resolveNativeRunAutonomousFlags({
        startFromWaveIndex: undefined,
        effectiveRunSlots: payload.agentSlots,
        count: payload.agentCount,
      }),
    ).toEqual({ autonomousCoordinator: true, expectedDagMemberCount: 1 });

    expect(
      resolveNativeRunAutonomousFlags({
        startFromWaveIndex: 1,
        effectiveRunSlots: payload.agentSlots,
        count: payload.agentCount,
      }),
    ).toEqual({ autonomousCoordinator: false, expectedDagMemberCount: 5 });
  });
});
