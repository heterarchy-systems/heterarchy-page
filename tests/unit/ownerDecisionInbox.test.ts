import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { decodeOwnerDecisionInbox } from '../../src/renderer/api/ownerDecisionInboxDecoders';
import type { OwnerDecisionInbox } from '../../src/renderer/api/ownerDecisionInboxTypes';
import { deriveInboxBadgeState, type GatewayOnlineStatus } from '../../src/renderer/app/ownerDecisionInboxState';
import { useOwnerDecisionInbox } from '../../src/renderer/app/useOwnerDecisionInbox';
import { WireDecodeError } from '../../src/shared/decode';
import {
  MEMBER_A_PARTICIPATION_ID,
  MEMBER_A_PROFILE_ID,
  ORCH_PARTICIPATION_ID,
  ORCH_PROFILE_ID,
  ORG_ID,
  PROJECT_WORKSPACE_ID,
  TEAM_ID,
  organizationWire,
} from '../fixtures/nativeOrganizationWire';
import { orchestratorDecisionWire } from '../fixtures/orchestratorGovernanceWire';
import { DECISION_ID, OPENED_AT, ownerDecisionWire, recallReviewWire } from '../fixtures/organizationGovernanceWire';

type Wire = Record<string, unknown>;

const PROJECT_A_ID = 'proj-alpha';
const PROJECT_B_ID = 'proj-beta';
const ORPHAN_WS_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORPHAN_ORG_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SECOND_DECISION_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const THIRD_DECISION_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ESCALATION_ID = '11111111-1111-4111-8111-111111111111';
const DAG_RUN_ID = '22222222-2222-4222-8222-222222222222';

function orgWire(overrides: Wire = {}): Wire {
  return organizationWire({
    workspaceId: PROJECT_WORKSPACE_ID,
    ...overrides,
  });
}

function teamDecisionItem(overrides: Wire = {}): Wire {
  return {
    projectId: PROJECT_A_ID,
    projectName: 'Alpha Project',
    organization: orgWire(),
    teamId: TEAM_ID,
    teamName: 'Core Team',
    teamDecision: ownerDecisionWire({ decisionId: DECISION_ID, openedAtMs: OPENED_AT }),
    review: null,
    leader: null,
    orchestratorDecision: null,
    ...overrides,
  };
}

function orchestratorInboxItem(overrides: Wire = {}): Wire {
  return {
    projectId: null,
    projectName: null,
    organization: orgWire({
      organizationId: ORPHAN_ORG_ID,
      workspaceId: ORPHAN_WS_ID,
      displayName: 'Orphan Org',
      orchestrator: {
        profileId: ORCH_PROFILE_ID,
        participationId: ORCH_PARTICIPATION_ID,
        displayName: 'Astra',
      },
    }),
    teamId: null,
    teamName: null,
    teamDecision: null,
    review: null,
    leader: null,
    orchestratorDecision: orchestratorDecisionWire('ORCHESTRATOR_REVIEW', {
      decisionId: THIRD_DECISION_ID,
      openedAtMs: OPENED_AT + 200,
    }),
    ...overrides,
  };
}

function inboxWire(overrides: Wire = {}): Wire {
  const sharedA = teamDecisionItem();
  const sharedB = teamDecisionItem({
    teamDecision: ownerDecisionWire({
      kind: 'RECALL_REVIEW',
      decisionId: SECOND_DECISION_ID,
      leadershipRevisionAtOpen: 2,
      openedAtMs: OPENED_AT + 100,
    }),
    review: recallReviewWire({ decisionId: SECOND_DECISION_ID }),
    leader: {
      participationId: MEMBER_A_PARTICIPATION_ID,
      profileId: MEMBER_A_PROFILE_ID,
      displayName: 'Sol',
    },
  });
  const orphan = orchestratorInboxItem();
  return {
    totalCount: 3,
    byProject: [
      { projectId: PROJECT_A_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 2, scheduleAttentionCount: 1 },
      { projectId: PROJECT_B_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 2, scheduleAttentionCount: 0 },
    ],
    decisions: [sharedA, sharedB, orphan],
    dagRunEscalations: [],
    scheduleCircuits: [],
    ...overrides,
  };
}

describe('decodeOwnerDecisionInbox', () => {
  it('accepts shared-workspace projects plus an orphan organization obeying the partition invariant', () => {
    const decoded = decodeOwnerDecisionInbox(inboxWire());
    expect(decoded.totalCount).toBe(3);
    expect(decoded.byProject.map((p) => [p.projectId, p.openDecisionCount, p.scheduleAttentionCount])).toEqual([
      [PROJECT_A_ID, 2, 1],
      [PROJECT_B_ID, 2, 0],
    ]);
    expect(decoded.decisions[0]?.teamDecision?.kind).toBe('SUCCESSOR_SELECTION_STALLED');
    expect(decoded.decisions[1]?.review?.decisionId).toBe(SECOND_DECISION_ID);
    expect(decoded.decisions[2]?.projectId).toBeNull();
    expect(decoded.decisions[2]?.orchestratorDecision?.kind).toBe('ORCHESTRATOR_REVIEW');
  });

  it.each<[string, Wire]>([
    ['totalCount mismatch', inboxWire({ totalCount: 4 })],
    [
      'shared workspace differing openDecisionCount',
      inboxWire({
        byProject: [
          { projectId: PROJECT_A_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 2, scheduleAttentionCount: 0 },
          { projectId: PROJECT_B_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 1, scheduleAttentionCount: 0 },
        ],
      }),
    ],
    [
      'orphan item workspace present in byProject',
      inboxWire({
        byProject: [
          { projectId: PROJECT_A_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 2, scheduleAttentionCount: 0 },
          { projectId: PROJECT_B_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 2, scheduleAttentionCount: 0 },
          { projectId: 'proj-orphan', workspaceId: ORPHAN_WS_ID, openDecisionCount: 1, scheduleAttentionCount: 0 },
        ],
        totalCount: 3,
      }),
    ],
    [
      'projectId non-null while projectName null',
      inboxWire({
        decisions: [teamDecisionItem({ projectId: PROJECT_A_ID, projectName: null })],
        totalCount: 1,
        byProject: [{ projectId: PROJECT_A_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 1, scheduleAttentionCount: 0 }],
      }),
    ],
    [
      'duplicate effective decisionId',
      inboxWire({
        decisions: [teamDecisionItem(), teamDecisionItem()],
        totalCount: 2,
        byProject: [{ projectId: PROJECT_A_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 2, scheduleAttentionCount: 0 }],
      }),
    ],
    [
      'uppercase byProject workspaceId',
      inboxWire({
        byProject: [{ projectId: PROJECT_A_ID, workspaceId: PROJECT_WORKSPACE_ID.toUpperCase(), openDecisionCount: 0, scheduleAttentionCount: 0 }],
        decisions: [],
        totalCount: 0,
      }),
    ],
    [
      'resolved decision in open inbox',
      inboxWire({
        decisions: [teamDecisionItem({ teamDecision: ownerDecisionWire({ state: 'RESOLVED', resolution: 'RETRY', closedAtMs: 10 }) })],
        totalCount: 1,
        byProject: [{ projectId: PROJECT_A_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 1, scheduleAttentionCount: 0 }],
      }),
    ],
    [
      'archived organization in inbox',
      inboxWire({
        decisions: [
          teamDecisionItem({
            organization: orgWire({ organizationId: ORG_ID, state: 'ARCHIVED' }),
          }),
        ],
        totalCount: 1,
        byProject: [{ projectId: PROJECT_A_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 1, scheduleAttentionCount: 0 }],
      }),
    ],
    [
      'duplicate escalationId in dagRunEscalations',
      inboxWire({
        decisions: [],
        totalCount: 0,
        byProject: [],
        dagRunEscalations: [
          {
            projectId: null,
            projectName: null,
            workspaceId: PROJECT_WORKSPACE_ID,
            dagRunId: DAG_RUN_ID,
            escalationId: ESCALATION_ID,
            reasonCode: 'GATING_SEAT_FAILED',
            lifecycleStatus: 'OPEN',
            summary: 'First',
            failedMemberIds: [],
            openedAtMs: OPENED_AT,
          },
          {
            projectId: null,
            projectName: null,
            workspaceId: PROJECT_WORKSPACE_ID,
            dagRunId: DAG_RUN_ID,
            escalationId: ESCALATION_ID,
            reasonCode: 'GATING_SEAT_FAILED',
            lifecycleStatus: 'OPEN',
            summary: 'Duplicate',
            failedMemberIds: [],
            openedAtMs: OPENED_AT,
          },
        ],
      }),
    ],
    [
      'non-OPEN escalation in dagRunEscalations',
      inboxWire({
        decisions: [],
        totalCount: 0,
        byProject: [],
        dagRunEscalations: [
          {
            projectId: null,
            projectName: null,
            workspaceId: PROJECT_WORKSPACE_ID,
            dagRunId: DAG_RUN_ID,
            escalationId: ESCALATION_ID,
            reasonCode: 'GATING_SEAT_FAILED',
            lifecycleStatus: 'RESOLVED_ABORTED',
            summary: 'Already closed',
            failedMemberIds: [],
            openedAtMs: OPENED_AT,
          },
        ],
      }),
    ],
    [
      'duplicate scheduleId in scheduleCircuits',
      inboxWire({
        decisions: [],
        totalCount: 0,
        byProject: [],
        scheduleCircuits: [
          {
            projectId: null,
            projectName: null,
            workspaceId: null,
            scheduleId: 'sched-dup',
            title: 'A',
            circuitOpenAtMs: 100,
            consecutiveFailures: 3,
            maxConsecutiveFailures: 3,
            lastRunStatus: 'failed',
            blockingOccurrenceId: null,
            blockingOccurrenceStatus: null,
            blockingExecutionId: null,
          },
          {
            projectId: null,
            projectName: null,
            workspaceId: null,
            scheduleId: 'sched-dup',
            title: 'B',
            circuitOpenAtMs: 200,
            consecutiveFailures: 3,
            maxConsecutiveFailures: 3,
            lastRunStatus: 'failed',
            blockingOccurrenceId: null,
            blockingOccurrenceStatus: null,
            blockingExecutionId: null,
          },
        ],
      }),
    ],
    [
      'unpaired blocking occurrence fields in scheduleCircuits',
      inboxWire({
        decisions: [],
        totalCount: 0,
        byProject: [],
        scheduleCircuits: [
          {
            projectId: null,
            projectName: null,
            workspaceId: null,
            scheduleId: 'sched-bad-occ',
            title: 'Bad occ pair',
            circuitOpenAtMs: 100,
            consecutiveFailures: 3,
            maxConsecutiveFailures: 3,
            lastRunStatus: 'parked',
            blockingOccurrenceId: 'occ-only',
            blockingOccurrenceStatus: null,
            blockingExecutionId: null,
          },
        ],
      }),
    ],
    [
      'non-UUID workspaceId in scheduleCircuits',
      inboxWire({
        decisions: [],
        totalCount: 0,
        byProject: [],
        scheduleCircuits: [
          {
            projectId: null,
            projectName: null,
            workspaceId: 'not-a-uuid',
            scheduleId: 'sched-bad-ws',
            title: 'Bad ws',
            circuitOpenAtMs: 100,
            consecutiveFailures: 3,
            maxConsecutiveFailures: 3,
            lastRunStatus: 'failed',
            blockingOccurrenceId: null,
            blockingOccurrenceStatus: null,
            blockingExecutionId: null,
          },
        ],
      }),
    ],
  ])('rejects %s', (_label, broken) => {
    expect(() => decodeOwnerDecisionInbox(broken)).toThrow(WireDecodeError);
  });
});

describe('useOwnerDecisionInbox gateway transitions', () => {
  it('never shows the last-good count as current after the gateway goes offline and comes back', async () => {
    let pending: ((inbox: OwnerDecisionInbox) => void) | null = null;
    let calls = 0;
    const client = {
      getOwnerDecisionInbox: (): Promise<OwnerDecisionInbox> => {
        calls += 1;
        if (calls === 1) return Promise.resolve(decodeOwnerDecisionInbox(inboxWire()));
        return new Promise((resolve) => {
          pending = resolve;
        });
      },
    };
    const { result, rerender } = renderHook(
      ({ health }: { readonly health: GatewayOnlineStatus }) =>
        useOwnerDecisionInbox({ client, gatewayHealth: health, onOpenGovernanceProject: () => undefined }),
      { initialProps: { health: 'online' } },
    );
    await waitFor(() => {
      expect(result.current.badgeState).toEqual({ kind: 'loaded', totalCount: 3 });
    });

    rerender({ health: 'offline' });
    expect(result.current.badgeState).toEqual({ kind: 'unknown' });
    expect(result.current.switcherState).toEqual({ kind: 'unknown' });

    // Back online with the new read still in flight: still Unknown, not the old 3.
    rerender({ health: 'online' });
    await waitFor(() => {
      expect(pending).not.toBeNull();
    });
    expect(result.current.badgeState).toEqual({ kind: 'unknown' });

    act(() => {
      pending?.(decodeOwnerDecisionInbox(inboxWire({ decisions: [], totalCount: 0, byProject: [] })));
    });
    await waitFor(() => {
      expect(result.current.badgeState).toEqual({ kind: 'loaded', totalCount: 0 });
    });
  });

  it('decodes dagRunEscalations and scheduleCircuits (with optional degraded and deadman fields) and adds them to badgeState', () => {
    const valid = decodeOwnerDecisionInbox(
      inboxWire({
        totalCount: 0,
        byProject: [
          {
            projectId: PROJECT_A_ID,
            workspaceId: PROJECT_WORKSPACE_ID,
            openDecisionCount: 0,
            scheduleAttentionCount: 2,
          },
        ],
        decisions: [],
        dagRunEscalations: [
          {
            projectId: PROJECT_A_ID,
            projectName: 'Alpha Project',
            workspaceId: PROJECT_WORKSPACE_ID,
            dagRunId: DAG_RUN_ID,
            escalationId: ESCALATION_ID,
            reasonCode: 'COORDINATOR_HOLD_UNRESOLVED',
            lifecycleStatus: 'OPEN',
            summary: 'Hold guard awaiting owner check',
            failedMemberIds: [],
            openedAtMs: OPENED_AT,
          },
        ],
        scheduleCircuits: [
          {
            projectId: PROJECT_A_ID,
            projectName: 'Alpha Project',
            scheduleId: 'sched-1',
            title: 'Hourly live strategy',
            workspaceId: PROJECT_WORKSPACE_ID,
            circuitOpenAtMs: OPENED_AT + 50,
            consecutiveFailures: 3,
            consecutiveDegradedCount: 2,
            maxConsecutiveFailures: 3,
            deadmanAlertedAtMs: OPENED_AT + 99,
            lastRunStatus: 'parked',
            blockingOccurrenceId: 'occ-1',
            blockingOccurrenceStatus: 'parked',
            blockingExecutionId: DAG_RUN_ID,
          },
        ],
      }),
    );

    expect(valid.totalCount).toBe(0);
    expect(valid.dagRunEscalations).toHaveLength(1);
    expect(valid.dagRunEscalations[0]?.resolvedAtMs).toBeNull();
    expect(valid.scheduleCircuits).toHaveLength(1);
    expect(valid.scheduleCircuits[0]?.consecutiveDegradedCount).toBe(2);
    expect(valid.scheduleCircuits[0]?.deadmanAlertedAtMs).toBe(OPENED_AT + 99);
    expect(deriveInboxBadgeState({ kind: 'loaded', inbox: valid }, 'online')).toEqual({
      kind: 'loaded',
      totalCount: 2,
    });
  });
});
