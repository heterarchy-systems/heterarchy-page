import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { OrganizationGovernanceCommands } from '../../src/renderer/api/organizationGovernanceCommands';
import { decodeOwnerDecisionInbox } from '../../src/renderer/api/ownerDecisionInboxDecoders';
import type { ScheduledJobItem, ScheduleOccurrenceResolution } from '../../src/renderer/api/types';
import type { OwnerDecisionInboxController } from '../../src/renderer/app/useOwnerDecisionInbox';
import { DecisionInboxView } from '../../src/renderer/components/center/DecisionInboxView';
import { ScheduledJobCard } from '../../src/renderer/components/center/ScheduledJobCard';
import { DagWorkbenchBody } from '../../src/renderer/components/executions/DagWorkbenchBody';
import { collectRunLevelHoldAlerts } from '../../src/renderer/components/executions/workbenchModel';
import type { WorkbenchModel, WorkbenchNodeModel } from '../../src/renderer/components/executions/workbenchTypes';
import { i18n } from '../../src/renderer/i18n';
import { parseDagRunId } from '../../src/shared/ids';
import { PROJECT_ID, PROJECT_WORKSPACE_ID } from '../fixtures/nativeOrganizationWire';
const RUN_ID = parseDagRunId('9597d41f-1111-4111-8111-111111111111');
const ESCALATION_ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const FAILED_MEMBER_ID = 'bbbbbbbb-2222-4222-8222-222222222222';

const STUB_CLIENT = new GatewayClient({
  baseUrl: 'https://gateway.test',
  fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
});

function makeNode(overrides: Partial<WorkbenchNodeModel> = {}): WorkbenchNodeModel {
  return {
    nodeId: 'coordinator',
    memberId: FAILED_MEMBER_ID,
    handle: '@coordinator',
    roleBucket: 'COORDINATOR',
    stageKind: 'prep',
    subtitle: 'Coordinator',
    engine: 'claude',
    model: 'claude-fable-5-2',
    reasoning: 'high',
    modelLabel: 'claude-fable-5-2',
    workspaceMode: 'INHERIT',
    statusTone: 'warning',
    statusKey: 'dag.workbench.statusStopped',
    completed: false,
    turnsUsed: 2,
    durationMs: 12_000,
    snapshotId: null,
    deliverableKind: 'markdown',
    deliverableMd: 'Stopped for human review.',
    verdictBanner: null,
    silentChecks: [],
    receivedPrompts: [],
    outgoingHandoffs: [],
    ...overrides,
  };
}

function makeNonLoopModel(overrides: Partial<WorkbenchModel> = {}): WorkbenchModel {
  const node = makeNode();
  return {
    isBlueprint: false,
    runId: RUN_ID,
    title: 'Hourly live strategy',
    state: 'HUMAN_REVIEW',
    completedCount: 0,
    totalNodes: 1,
    totalTurnsUsed: 2,
    maxTotalTurns: 24,
    durationMs: 12_000,
    baselineCommitOid: null,
    baselineTreeBlake3Hex: null,
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_012_000,
    hasLoopChrome: false,
    loopSpec: null,
    rounds: [],
    isEscalated: true,
    activeEscalation: {
      escalationId: ESCALATION_ID,
      reasonCode: 'COORDINATOR_HOLD_UNRESOLVED',
      lifecycleStatus: 'OPEN',
      summary: 'Agy worker failed outside quota policy.',
      failedMemberIds: [FAILED_MEMBER_ID],
      openedAtMs: 1_700_000_010_000,
      resolvedAtMs: null,
      resolvedBy: null,
    },
    settlementMode: 'STRUCTURED_DECISION_RECEIPT',
    settlementQuality: null,
    settlementQualityReason: null,
    runLevelAlerts: [],
    stages: [{ stageKind: 'prep', stageNumber: 1, nodes: [node], quorumMet: 0, quorumRequired: 1 }],
    nodes: [node],
    edges: [],
    ...overrides,
  };
}

function makeInboxController(overrides?: {
  readonly notifyMutationSettled?: () => void;
}): OwnerDecisionInboxController {
  const inbox = decodeOwnerDecisionInbox({
    totalCount: 0,
    byProject: [
      {
        projectId: PROJECT_ID,
        workspaceId: PROJECT_WORKSPACE_ID,
        openDecisionCount: 0,
        scheduleAttentionCount: 2,
      },
    ],
    decisions: [],
    dagRunEscalations: [
      {
        projectId: PROJECT_ID,
        projectName: 'sky-financial',
        workspaceId: PROJECT_WORKSPACE_ID,
        dagRunId: RUN_ID,
        escalationId: ESCALATION_ID,
        reasonCode: 'COORDINATOR_HOLD_UNRESOLVED',
        lifecycleStatus: 'OPEN',
        summary: 'Scheduled DAG halted in HUMAN_REVIEW.',
        failedMemberIds: [FAILED_MEMBER_ID],
        openedAtMs: 1_700_000_010_000,
      },
    ],
    scheduleCircuits: [
      {
        projectId: PROJECT_ID,
        projectName: 'sky-financial',
        scheduleId: 'sched-live-1',
        title: '[24/7 1m Live Alpha]',
        workspaceId: PROJECT_WORKSPACE_ID,
        circuitOpenAtMs: 1_700_000_020_000,
        consecutiveFailures: 3,
        maxConsecutiveFailures: 3,
        lastRunStatus: 'parked',
        blockingOccurrenceId: 'occ-parked-1',
        blockingOccurrenceStatus: 'parked',
        blockingExecutionId: RUN_ID,
      },
    ],
  });

  return {
    loadState: { kind: 'loaded', inbox },
    badgeState: { kind: 'loaded', totalCount: 2 },
    switcherState: { kind: 'loaded', byProject: inbox.byProject },
    closingRefusals: new Map(),
    retainedDriftNotes: new Map(),
    resolvedReceipts: [],
    governanceFocus: null,
    refresh: vi.fn(async () => {}),
    notifyMutationSettled: overrides?.notifyMutationSettled ?? vi.fn(),
    recordClosingRefusal: vi.fn(),
    recordResolvedReceipt: vi.fn(),
    dismissReceipt: vi.fn(),
    clearReceipts: vi.fn(),
    openGovernanceFocus: vi.fn(),
    consumeGovernanceFocus: vi.fn(),
  };
}

function DecisionInboxEscalationHarness({
  controller,
  onAbortDagRun,
  onResolveScheduleOccurrence,
}: {
  readonly controller: OwnerDecisionInboxController;
  readonly onAbortDagRun: (workspaceId: string, dagRunId: string) => Promise<void>;
  readonly onResolveScheduleOccurrence: (
    occurrenceId: string,
    resolution: ScheduleOccurrenceResolution,
  ) => Promise<void>;
}) {
  const governance = {
    reader: STUB_CLIENT,
    commands: new OrganizationGovernanceCommands(STUB_CLIENT),
    applyTeamLeadership: vi.fn(),
  };
  return (
    <DecisionInboxView
      inbox={controller}
      gatewayHealth="online"
      governance={governance}
      profiles={[]}
      canResumeProject={() => true}
      onAbortDagRun={onAbortDagRun}
      onResolveScheduleOccurrence={onResolveScheduleOccurrence}
    />
  );
}

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

afterEach(() => {
  cleanup();
});

describe('F4 escalation workbench banner, decision inbox, and parked resolution UI', () => {
  it('renders DagWorkbenchEscalationBanner unconditionally for non-loop HUMAN_REVIEW and SYSTEM hold alerts', async () => {
    const user = userEvent.setup();
    const onResumeRun = vi.fn(async () => {});
    const onAbortRun = vi.fn(async () => {});
    const onOpenDecisionInbox = vi.fn();

    const { rerender } = render(
      <DagWorkbenchBody
        model={makeNonLoopModel()}
        layoutMode="stack"
        onResumeRun={onResumeRun}
        onAbortRun={onAbortRun}
        onOpenDecisionInbox={onOpenDecisionInbox}
      />,
    );

    expect(screen.getByTestId('dag-workbench-escalation-banner')).not.toBeNull();
    expect(screen.getByText('Agy worker failed outside quota policy.')).not.toBeNull();
    expect(screen.getByTestId(`dag-escalation-member-${FAILED_MEMBER_ID}`)).not.toBeNull();

    await user.click(screen.getByTestId('dag-escalation-resume-btn'));
    await user.click(screen.getByTestId('dag-escalation-abort-btn'));
    await user.click(screen.getByTestId('dag-escalation-jump-inbox-btn'));

    expect(onResumeRun).toHaveBeenCalledTimes(1);
    expect(onAbortRun).toHaveBeenCalledTimes(1);
    expect(onOpenDecisionInbox).toHaveBeenCalledWith(RUN_ID);

    const runLevelAlerts = collectRunLevelHoldAlerts([
      {
        seq: 17,
        authorKind: 'SYSTEM',
        authorName: 'SYSTEM',
        recipients: ['coordinator'],
        mentionsAll: false,
        body: '[hold] @coordinator Unresolved tension between live risk limit and execution.',
        createdAtMs: 1_700_000_030_000,
      },
    ]);
    rerender(
      <DagWorkbenchBody
        model={makeNonLoopModel({
          state: 'ACTIVE',
          activeEscalation: null,
          settlementQuality: 'INDETERMINATE',
          runLevelAlerts,
        })}
        layoutMode="stack"
      />,
    );

    expect(screen.getByTestId('dag-escalation-alert-17').textContent).toContain(
      'Unresolved tension between live risk limit and execution.',
    );
    expect(screen.getByTestId('dag-settlement-quality-badge').textContent).toBe('INDETERMINATE');
    expect(screen.queryByTestId('dag-escalation-resume-btn')).toBeNull();

    await act(async () => {
      await i18n.changeLanguage('ko');
    });
    const degraded = makeNonLoopModel({ settlementQuality: 'DEGRADED_PARTIAL_ROSTER' });
    rerender(<DagWorkbenchBody model={degraded} layoutMode="stack" />);
    expect(screen.getByTestId('dag-settlement-quality-badge').textContent).toBe(
      '일부 구성원의 결과 없이 완료됨',
    );
    rerender(
      <DagWorkbenchBody
        model={{ ...degraded, settlementQualityReason: 'REVIEW_INCOMPLETE' }}
        layoutMode="stack"
      />,
    );
    expect(screen.getByTestId('dag-settlement-quality-badge').textContent).toBe(
      '검토를 마치지 못한 채 완료됨',
    );
  });

  it('suppresses empty inbox placeholder and dispatches abort and circuit reset actions', async () => {
    const user = userEvent.setup();
    const notifyMutationSettled = vi.fn();
    const onAbortDagRun = vi.fn(async () => {});
    const onResolveScheduleOccurrence = vi.fn(async () => {});

    render(
      <DecisionInboxEscalationHarness
        controller={makeInboxController({ notifyMutationSettled })}
        onAbortDagRun={onAbortDagRun}
        onResolveScheduleOccurrence={onResolveScheduleOccurrence}
      />,
    );

    expect(screen.queryByTestId('inbox-status-empty')).toBeNull();
    expect(screen.getByTestId(`inbox-escalation-${ESCALATION_ID}`)).not.toBeNull();
    expect(screen.getByTestId('inbox-schedule-circuit-sched-live-1')).not.toBeNull();

    await user.click(screen.getByTestId(`inbox-escalation-abort-${ESCALATION_ID}`));
    expect(onAbortDagRun).toHaveBeenCalledWith(
      PROJECT_WORKSPACE_ID,
      RUN_ID,
      expect.any(AbortSignal),
    );

    await user.click(screen.getByTestId('inbox-circuit-fail-sched-live-1'));
    expect(onResolveScheduleOccurrence).toHaveBeenCalledWith('occ-parked-1', 'mark_failed');
    expect(notifyMutationSettled).toHaveBeenCalledTimes(2);
  });

  it('renders manual resolution buttons on parked schedule occurrences', async () => {
    const user = userEvent.setup();
    const onResolveOccurrence = vi.fn();
    const job: ScheduledJobItem = {
      scheduleId: 'sched-parked',
      title: 'Live strategy schedule',
      workspaceId: PROJECT_WORKSPACE_ID,
      workspaceName: 'sky-financial',
      promptText: 'Run strategy loop',
      cronExpression: '25 * * * *',
      frequencyLabel: 'Hourly',
      skillPackageId: null,
      enabled: true,
      lastRunAtMs: null,
      lastRunStatus: 'parked',
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
      teamId: null,
      teamName: null,
      organizationId: null,
      createdByKind: 'user',
      sourceSessionId: null,
      approvalState: 'approved',
      escalationReason: null,
      injectPriorSummary: false,
      trigger: { kind: 'cron', cronExpression: '25 * * * *', timezone: 'Asia/Seoul' },
      action: {
        kind: 'chat',
        request: {
          threadId: 'thread-parked',
          workspaceId: PROJECT_WORKSPACE_ID,
          workspaceName: 'sky-financial',
          message: 'Run strategy loop',
          modelId: 'gpt-6.2-astra',
          provider: 'codex',
          effect: 'high',
          fastMode: false,
          enableWebSearch: false,
          attachedSkills: [],
          approvalMode: 'read-only',
        },
      },
      nextRunAtMs: null,
      lastOccurrence: null,
      recentOccurrences: [
        {
          occurrenceId: 'occ-parked-99',
          scheduleId: 'sched-parked',
          status: 'parked',
          dueAtMs: 1_700_000_000_000,
          updatedAtMs: 1_700_000_010_000,
          executionKind: 'dag',
          executionId: RUN_ID,
          error: 'HUMAN_REVIEW unresolved',
          resultSummary: null,
        },
      ],
    };

    render(
      <ScheduledJobCard
        job={job}
        busy={false}
        gatewayOnline={true}
        onRunNow={vi.fn()}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        onResolveOccurrence={onResolveOccurrence}
      />,
    );

    expect(screen.getByRole('button', { name: 'Run now' }).hasAttribute('disabled')).toBe(false);
    await user.click(screen.getByTestId(`schedule-history-toggle-${job.scheduleId}`));
    expect(screen.getByTestId('resolve-occurrence-occ-parked-99')).not.toBeNull();
    await user.click(screen.getByTestId('resolve-mark-completed-occ-parked-99'));
    expect(onResolveOccurrence).toHaveBeenCalledWith('occ-parked-99', 'mark_completed');
  });
});
