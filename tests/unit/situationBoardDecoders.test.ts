import { describe, expect, it } from 'vitest';
import {
  decodeProjectSituationBoardResponse,
  scheduleIdFromUpcomingEventId,
} from '../../src/renderer/api/situationBoardDecoders';
import { WireDecodeError } from '../../src/shared/decode';

type Wire = Record<string, unknown>;

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const WORKSPACE_ID = '22222222-2222-4222-8222-222222222222';
const ORG_ID = '33333333-3333-4333-8333-333333333333';
const TEAM_A_ID = '44444444-4444-4444-8444-444444444444';
const TEAM_B_ID = '55555555-5555-4555-8555-555555555555';
const DAG_RUN_ID = '66666666-6666-4666-8666-666666666666';
const DECISION_ID = '77777777-7777-4777-8777-777777777777';
const MISSION_ID = '88888888-8888-4888-8888-888888888888';

function drillDownWire(overrides: Wire = {}): Wire {
  return {
    target: 'DAG_RUN',
    dagRunId: DAG_RUN_ID,
    organizationId: null,
    teamId: null,
    decisionId: null,
    missionId: null,
    discussionSessionId: null,
    scheduleId: null,
    ...overrides,
  };
}

function itemWire(overrides: Wire = {}): Wire {
  return {
    itemId: 'dag:1',
    kind: 'DAG_RUN',
    bucket: 'IN_PROGRESS',
    waitReason: 'NONE',
    title: 'Implement Situation Board',
    stateLabel: 'ACTIVE',
    statusDetail: '2 workers active',
    teamId: TEAM_A_ID,
    teamName: 'Core Team',
    organizationId: ORG_ID,
    subjectId: DAG_RUN_ID,
    artifactHint: null,
    startedAtMs: 1_000,
    waitingOwnerSinceMs: null,
    lastActivityAtMs: 2_000,
    nextDeadlineAtMs: null,
    drillDown: drillDownWire(),
    ...overrides,
  };
}

function upcomingWire(overrides: Wire = {}): Wire {
  return {
    eventId: 'evt-1',
    kind: 'GOVERNANCE_BALLOTS_DEADLINE',
    title: 'Core Team recall ballot deadline',
    dueAtMs: 10_000,
    teamId: TEAM_A_ID,
    teamName: 'Core Team',
    itemId: 'gov-proc:1',
    ...overrides,
  };
}

function fullBoardWire(overrides: Wire = {}): Wire {
  const needsOwnerDecision = itemWire({
    itemId: 'gov-dec:1',
    kind: 'GOVERNANCE_DECISION',
    bucket: 'NEEDS_OWNER',
    waitReason: 'OWNER_DECISION',
    title: 'Core Team recall review',
    stateLabel: 'OPEN',
    statusDetail: 'Owner decision required',
    subjectId: DECISION_ID,
    startedAtMs: 1_000,
    waitingOwnerSinceMs: 1_000,
    lastActivityAtMs: 1_000,
    drillDown: drillDownWire({
      target: 'DECISION_INBOX',
      dagRunId: null,
      organizationId: ORG_ID,
      teamId: TEAM_A_ID,
      decisionId: DECISION_ID,
    }),
  });
  const readyForReviewRun = itemWire({
    itemId: 'dag:2',
    kind: 'DAG_RUN',
    bucket: 'READY_FOR_REVIEW',
    waitReason: 'OWNER_SETTLEMENT',
    title: 'Release packaging DAG',
    stateLabel: 'CANDIDATE_READY',
    statusDetail: null,
    artifactHint: 'diff/a1b2c3d',
    startedAtMs: 1_200,
    waitingOwnerSinceMs: 2_400,
    lastActivityAtMs: 2_400,
  });
  const inProgressMission = itemWire({
    itemId: 'mission:1',
    kind: 'MISSION',
    bucket: 'IN_PROGRESS',
    waitReason: 'PLAN_DRAFT',
    title: 'Harden indexing pipeline',
    stateLabel: 'DRAFT',
    statusDetail: null,
    teamId: TEAM_B_ID,
    teamName: 'Infra Team',
    subjectId: MISSION_ID,
    startedAtMs: 1_500,
    waitingOwnerSinceMs: null,
    lastActivityAtMs: 2_500,
    nextDeadlineAtMs: 12_000,
    drillDown: drillDownWire({
      target: 'MISSION',
      dagRunId: null,
      organizationId: ORG_ID,
      teamId: TEAM_B_ID,
      missionId: MISSION_ID,
    }),
  });
  const inProgressGovProc = itemWire({
    itemId: 'gov-proc:1',
    kind: 'GOVERNANCE_PROCEDURE',
    bucket: 'IN_PROGRESS',
    waitReason: 'AGENT_RESPONSE',
    title: 'Core Team recall vote',
    stateLabel: 'BALLOTS',
    statusDetail: '2 of 3 ballots cast',
    subjectId: 'motion-1',
    startedAtMs: 1_800,
    waitingOwnerSinceMs: null,
    lastActivityAtMs: 2_600,
    nextDeadlineAtMs: 10_000,
    drillDown: drillDownWire({
      target: 'GOVERNANCE',
      dagRunId: null,
      organizationId: ORG_ID,
      teamId: TEAM_A_ID,
    }),
  });
  const blockedDiscussion = itemWire({
    itemId: 'disc:1',
    kind: 'DISCUSSION',
    bucket: 'BLOCKED',
    waitReason: 'BUDGET_LIMIT',
    title: 'Architecture trade-off debate',
    stateLabel: 'PAUSED',
    statusDetail: 'Token budget reached',
    teamId: null,
    teamName: null,
    organizationId: null,
    subjectId: 'disc-session-1',
    startedAtMs: 1_100,
    waitingOwnerSinceMs: null,
    lastActivityAtMs: 2_100,
    drillDown: drillDownWire({
      target: 'DISCUSSION',
      dagRunId: null,
      discussionSessionId: 'disc-session-1',
    }),
  });
  const completedSchedule = itemWire({
    itemId: 'sched:1',
    kind: 'SCHEDULE',
    bucket: 'COMPLETED',
    waitReason: 'NONE',
    title: 'Nightly regression sweep',
    stateLabel: 'COMPLETED',
    statusDetail: null,
    teamId: null,
    teamName: null,
    organizationId: null,
    subjectId: 'schedule-nightly',
    startedAtMs: 500,
    waitingOwnerSinceMs: null,
    lastActivityAtMs: 3_000,
    drillDown: drillDownWire({
      target: 'SCHEDULE',
      dagRunId: null,
      scheduleId: 'schedule-nightly',
    }),
  });

  return {
    projectId: PROJECT_ID,
    projectName: 'Heterarchy',
    workspaceId: WORKSPACE_ID,
    organizationId: ORG_ID,
    organizationName: 'Heterarchy Org',
    generatedAtMs: 5_000,
    counts: {
      needsOwner: 1,
      readyForReview: 1,
      inProgress: 2,
      blocked: 1,
      completed: 1,
    },
    items: [
      needsOwnerDecision,
      readyForReviewRun,
      inProgressMission,
      inProgressGovProc,
      blockedDiscussion,
      completedSchedule,
    ],
    upcoming: [
      upcomingWire({ eventId: 'evt-1', dueAtMs: 10_000, kind: 'GOVERNANCE_BALLOTS_DEADLINE', itemId: 'gov-proc:1' }),
      upcomingWire({
        eventId: 'evt-2',
        dueAtMs: 12_000,
        kind: 'MISSION_CHECKPOINT',
        title: 'Harden indexing checkpoint',
        teamId: TEAM_B_ID,
        teamName: 'Infra Team',
        itemId: 'mission:1',
      }),
      upcomingWire({
        eventId: 'schedule:schedule-nightly:NEXT',
        dueAtMs: 15_000,
        kind: 'SCHEDULE_NEXT_RUN',
        title: 'Nightly regression sweep',
        teamId: null,
        teamName: null,
        itemId: null,
      }),
    ],
    ...overrides,
  };
}

describe('decodeProjectSituationBoardResponse', () => {
  it('accepts a valid payload spanning all 6 item kinds, 5 buckets, and ordered upcoming events', () => {
    const decoded = decodeProjectSituationBoardResponse(fullBoardWire(), PROJECT_ID);
    expect(decoded.projectId).toBe(PROJECT_ID);
    expect(decoded.projectName).toBe('Heterarchy');
    expect(decoded.counts).toEqual({
      needsOwner: 1,
      readyForReview: 1,
      inProgress: 2,
      blocked: 1,
      completed: 1,
    });
    expect(decoded.items.map((item) => item.kind)).toEqual([
      'GOVERNANCE_DECISION',
      'DAG_RUN',
      'MISSION',
      'GOVERNANCE_PROCEDURE',
      'DISCUSSION',
      'SCHEDULE',
    ]);
    expect(decoded.upcoming.map((entry) => entry.eventId)).toEqual([
      'evt-1',
      'evt-2',
      'schedule:schedule-nightly:NEXT',
    ]);
  });

  it('extracts a colon-containing schedule ID from its event key', () => {
    expect(scheduleIdFromUpcomingEventId('schedule:night:batch:7:NEXT')).toBe('night:batch:7');
    expect(scheduleIdFromUpcomingEventId('schedule::NEXT')).toBeNull();
  });

  it.each<[string, Wire]>([
    ['unknown extra root field', fullBoardWire({ unexpectedField: true })],
    [
      'unknown extra counts field',
      fullBoardWire({
        counts: {
          needsOwner: 1,
          readyForReview: 1,
          inProgress: 2,
          blocked: 1,
          completed: 1,
          extra: 0,
        },
      }),
    ],
    [
      'unknown extra item field',
      fullBoardWire({
        counts: { needsOwner: 0, readyForReview: 0, inProgress: 1, blocked: 0, completed: 0 },
        items: [itemWire({ bogus: 123 })],
      }),
    ],
    [
      'unknown extra drillDown field',
      fullBoardWire({
        counts: { needsOwner: 0, readyForReview: 0, inProgress: 1, blocked: 0, completed: 0 },
        items: [itemWire({ drillDown: drillDownWire({ extraTarget: 'x' }) })],
      }),
    ],
    [
      'unknown extra upcoming field',
      fullBoardWire({
        upcoming: [upcomingWire({ extraUpcoming: true })],
      }),
    ],
    [
      'upcoming item references an item absent from the board',
      fullBoardWire({
        upcoming: [upcomingWire({ eventId: 'evt-missing-item', itemId: 'missing:item' })],
      }),
    ],
    [
      'unlinked schedule upcoming event has no canonical schedule ID',
      fullBoardWire({
        upcoming: [upcomingWire({ eventId: 'evt-schedule', kind: 'SCHEDULE_NEXT_RUN', itemId: null })],
      }),
    ],
    [
      'governance decision drill-down omits its decision ID',
      fullBoardWire({
        counts: { needsOwner: 1, readyForReview: 0, inProgress: 0, blocked: 0, completed: 0 },
        items: [
          itemWire({
            itemId: 'gov-dec:missing',
            kind: 'GOVERNANCE_DECISION',
            bucket: 'NEEDS_OWNER',
            waitReason: 'OWNER_DECISION',
            waitingOwnerSinceMs: 1_000,
            drillDown: drillDownWire({
              target: 'DECISION_INBOX',
              dagRunId: null,
              organizationId: ORG_ID,
              teamId: TEAM_A_ID,
              decisionId: null,
            }),
          }),
        ],
      }),
    ],
    [
      'counts mismatch against items',
      fullBoardWire({
        counts: { needsOwner: 2, readyForReview: 1, inProgress: 2, blocked: 1, completed: 1 },
      }),
    ],
    [
      'lastActivityAtMs earlier than startedAtMs',
      fullBoardWire({
        counts: { needsOwner: 0, readyForReview: 0, inProgress: 1, blocked: 0, completed: 0 },
        items: [itemWire({ startedAtMs: 3_000, lastActivityAtMs: 2_999 })],
      }),
    ],
    [
      'missing waitingOwnerSinceMs on NEEDS_OWNER',
      fullBoardWire({
        counts: { needsOwner: 1, readyForReview: 0, inProgress: 0, blocked: 0, completed: 0 },
        items: [itemWire({ bucket: 'NEEDS_OWNER', waitReason: 'OWNER_DECISION', waitingOwnerSinceMs: null })],
      }),
    ],
    [
      'non-null waitingOwnerSinceMs on IN_PROGRESS',
      fullBoardWire({
        counts: { needsOwner: 0, readyForReview: 0, inProgress: 1, blocked: 0, completed: 0 },
        items: [itemWire({ bucket: 'IN_PROGRESS', waitReason: 'NONE', waitingOwnerSinceMs: 1_500 })],
      }),
    ],
    [
      'mismatched (teamId, teamName) pair on item',
      fullBoardWire({
        counts: { needsOwner: 0, readyForReview: 0, inProgress: 1, blocked: 0, completed: 0 },
        items: [itemWire({ teamId: TEAM_A_ID, teamName: null })],
      }),
    ],
    [
      'mismatched (organizationId, organizationName) pair at root',
      fullBoardWire({ organizationId: ORG_ID, organizationName: null }),
    ],
    [
      'duplicate itemId',
      fullBoardWire({
        counts: { needsOwner: 0, readyForReview: 0, inProgress: 2, blocked: 0, completed: 0 },
        items: [itemWire({ itemId: 'dag:dup', startedAtMs: 1_000 }), itemWire({ itemId: 'dag:dup', startedAtMs: 2_000 })],
      }),
    ],
    [
      'duplicate upcoming eventId',
      fullBoardWire({
        upcoming: [
          upcomingWire({ eventId: 'evt-dup', dueAtMs: 10_000 }),
          upcomingWire({ eventId: 'evt-dup', dueAtMs: 11_000 }),
        ],
      }),
    ],
    [
      'items out of canonical bucket order',
      fullBoardWire({
        counts: { needsOwner: 1, readyForReview: 0, inProgress: 1, blocked: 0, completed: 0 },
        items: [
          itemWire({ itemId: 'dag:in-progress', bucket: 'IN_PROGRESS', startedAtMs: 1_000 }),
          itemWire({
            itemId: 'gov:needs-owner',
            bucket: 'NEEDS_OWNER',
            waitReason: 'OWNER_DECISION',
            startedAtMs: 1_000,
            waitingOwnerSinceMs: 1_000,
          }),
        ],
      }),
    ],
    [
      'upcoming out of dueAtMs ascending order',
      fullBoardWire({
        upcoming: [
          upcomingWire({ eventId: 'evt-late', dueAtMs: 20_000 }),
          upcomingWire({ eventId: 'evt-early', dueAtMs: 10_000 }),
        ],
      }),
    ],
  ])('rejects invalid payload: %s', (_label, payload) => {
    expect(() => decodeProjectSituationBoardResponse(payload)).toThrow(WireDecodeError);
  });

  it('rejects projectId mismatch when expectedProjectId is provided', () => {
    expect(() =>
      decodeProjectSituationBoardResponse(fullBoardWire(), '99999999-9999-4999-8999-999999999999'),
    ).toThrow(WireDecodeError);
  });
});
