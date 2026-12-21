import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  ProjectSituationBoardResponse,
  SituationBoardDrillDown,
  SituationBoardItem,
} from '../../src/renderer/api/situationBoardTypes';
import type { OrchestrationRealtimeEvent } from '../../src/renderer/api/types';
import { SituationBoardView } from '../../src/renderer/components/board/SituationBoardView';
import { LeftIconRail } from '../../src/renderer/components/rail/LeftIconRail';
import {
  useProjectSituationBoard,
  type SituationBoardClient,
} from '../../src/renderer/hooks/useProjectSituationBoard';
import { i18n } from '../../src/renderer/i18n';
import type { GatewayOnlineStatus } from '../../src/renderer/app/ownerDecisionInboxState';
import type { RealtimeSyncStatus } from '../../src/renderer/stores/realtimeSyncStore';
import { parseSseEpoch, parseSseSequence, parseWorkspaceId } from '../../src/shared/ids';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import { TEST_PROJECT } from '../fixtures/consoleProject';

const PROJECT_A = '11111111-1111-4111-8111-111111111111';
const PROJECT_B = '12121212-1212-4121-8121-121212121212';
const WORKSPACE_A = '22222222-2222-4222-8222-222222222222';
const WORKSPACE_B = '23232323-2323-4232-8232-232323232323';
const ORG_ID = '33333333-3333-4333-8333-333333333333';
const TEAM_CORE = '44444444-4444-4444-8444-444444444444';
const TEAM_INFRA = '55555555-5555-4555-8555-555555555555';
const DAG_RUN_ID = '66666666-6666-4666-8666-666666666666';
const DECISION_ID = '77777777-7777-4777-8777-777777777777';
const MISSION_ID = '88888888-8888-4888-8888-888888888888';

function sampleBoard(
  overrides: Partial<ProjectSituationBoardResponse> = {},
): ProjectSituationBoardResponse {
  const now = Date.now();
  const items: readonly SituationBoardItem[] = [
    {
      itemId: 'gov-dec:1',
      kind: 'GOVERNANCE_DECISION',
      bucket: 'NEEDS_OWNER',
      waitReason: 'OWNER_DECISION',
      title: 'Core Team recall owner review',
      stateLabel: 'OPEN',
      statusDetail: 'Decision pending',
      teamId: TEAM_CORE,
      teamName: 'Core Team',
      organizationId: ORG_ID,
      subjectId: DECISION_ID,
      artifactHint: null,
      startedAtMs: now - 30 * 60_000,
      waitingOwnerSinceMs: now - 12 * 60_000,
      lastActivityAtMs: now - 12 * 60_000,
      nextDeadlineAtMs: null,
      drillDown: {
        target: 'DECISION_INBOX',
        dagRunId: null,
        organizationId: ORG_ID,
        teamId: TEAM_CORE,
        decisionId: DECISION_ID,
        missionId: null,
        discussionSessionId: null,
        scheduleId: null,
      },
    },
    {
      itemId: 'dag:ready',
      kind: 'DAG_RUN',
      bucket: 'READY_FOR_REVIEW',
      waitReason: 'OWNER_SETTLEMENT',
      title: 'Release candidate build',
      stateLabel: 'CANDIDATE_READY',
      statusDetail: null,
      teamId: TEAM_CORE,
      teamName: 'Core Team',
      organizationId: ORG_ID,
      subjectId: DAG_RUN_ID,
      artifactHint: 'commit/abc1234',
      startedAtMs: now - 45 * 60_000,
      waitingOwnerSinceMs: now - 5 * 60_000,
      lastActivityAtMs: now - 5 * 60_000,
      nextDeadlineAtMs: null,
      drillDown: {
        target: 'DAG_RUN',
        dagRunId: DAG_RUN_ID,
        organizationId: ORG_ID,
        teamId: TEAM_CORE,
        decisionId: null,
        missionId: null,
        discussionSessionId: null,
        scheduleId: null,
      },
    },
    {
      itemId: 'mission:open',
      kind: 'MISSION',
      bucket: 'IN_PROGRESS',
      waitReason: 'PLAN_DRAFT',
      title: 'Memory compaction hardening',
      stateLabel: 'DRAFT',
      statusDetail: 'Drafting milestones',
      teamId: TEAM_INFRA,
      teamName: 'Infra Team',
      organizationId: ORG_ID,
      subjectId: MISSION_ID,
      artifactHint: null,
      startedAtMs: now - 20 * 60_000,
      waitingOwnerSinceMs: null,
      lastActivityAtMs: now - 4 * 60_000,
      nextDeadlineAtMs: now + 18 * 60_000,
      drillDown: {
        target: 'MISSION',
        dagRunId: null,
        organizationId: ORG_ID,
        teamId: TEAM_INFRA,
        decisionId: null,
        missionId: MISSION_ID,
        discussionSessionId: null,
        scheduleId: null,
      },
    },
    {
      itemId: 'gov-proc:open',
      kind: 'GOVERNANCE_PROCEDURE',
      bucket: 'IN_PROGRESS',
      waitReason: 'AGENT_RESPONSE',
      title: 'Infra Team successor vote',
      stateLabel: 'BALLOTS',
      statusDetail: null,
      teamId: TEAM_INFRA,
      teamName: 'Infra Team',
      organizationId: ORG_ID,
      subjectId: 'sel-1',
      artifactHint: null,
      startedAtMs: now - 15 * 60_000,
      waitingOwnerSinceMs: null,
      lastActivityAtMs: now - 2 * 60_000,
      nextDeadlineAtMs: now + 6 * 60_000,
      drillDown: {
        target: 'GOVERNANCE',
        dagRunId: null,
        organizationId: ORG_ID,
        teamId: TEAM_INFRA,
        decisionId: null,
        missionId: null,
        discussionSessionId: null,
        scheduleId: null,
      },
    },
    {
      itemId: 'disc:paused',
      kind: 'DISCUSSION',
      bucket: 'BLOCKED',
      waitReason: 'BUDGET_LIMIT',
      title: 'Protocol revision debate',
      stateLabel: 'PAUSED',
      statusDetail: null,
      teamId: null,
      teamName: null,
      organizationId: null,
      subjectId: 'disc-session-42',
      artifactHint: null,
      startedAtMs: now - 50 * 60_000,
      waitingOwnerSinceMs: null,
      lastActivityAtMs: now - 9 * 60_000,
      nextDeadlineAtMs: null,
      drillDown: {
        target: 'DISCUSSION',
        dagRunId: null,
        organizationId: null,
        teamId: null,
        decisionId: null,
        missionId: null,
        discussionSessionId: 'disc-session-42',
        scheduleId: null,
      },
    },
    {
      itemId: 'sched:done',
      kind: 'SCHEDULE',
      bucket: 'COMPLETED',
      waitReason: 'NONE',
      title: 'Nightly QA sweep',
      stateLabel: 'COMPLETED',
      statusDetail: null,
      teamId: null,
      teamName: null,
      organizationId: null,
      subjectId: 'sched-99',
      artifactHint: null,
      startedAtMs: now - 90 * 60_000,
      waitingOwnerSinceMs: null,
      lastActivityAtMs: now - 10 * 60_000,
      nextDeadlineAtMs: null,
      drillDown: {
        target: 'SCHEDULE',
        dagRunId: null,
        organizationId: null,
        teamId: null,
        decisionId: null,
        missionId: null,
        discussionSessionId: null,
        scheduleId: 'sched-99',
      },
    },
  ];
  return {
    projectId: PROJECT_A,
    projectName: 'Heterarchy',
    workspaceId: WORKSPACE_A,
    organizationId: ORG_ID,
    organizationName: 'Heterarchy Org',
    generatedAtMs: now,
    counts: {
      needsOwner: 1,
      readyForReview: 1,
      inProgress: 2,
      blocked: 1,
      completed: 1,
    },
    items,
    upcoming: [
      {
        eventId: 'evt-vote',
        kind: 'GOVERNANCE_BALLOTS_DEADLINE',
        title: 'Infra Team successor vote',
        dueAtMs: now + 6 * 60_000,
        teamId: TEAM_INFRA,
        teamName: 'Infra Team',
        itemId: 'gov-proc:open',
      },
      {
        eventId: 'schedule:nightly:qa:NEXT',
        kind: 'SCHEDULE_NEXT_RUN',
        title: 'Nightly QA sweep',
        dueAtMs: now + 30 * 60_000,
        teamId: null,
        teamName: null,
        itemId: null,
      },
    ],
    ...overrides,
  };
}

function BoardHost(props: {
  readonly client: SituationBoardClient;
  readonly projectId: string;
  readonly projectName: string;
  readonly workspaceId: string;
  readonly gatewayHealth?: GatewayOnlineStatus;
  readonly realtimeStatus?: RealtimeSyncStatus;
  readonly realtimeLastEvent?: OrchestrationRealtimeEvent | null;
  readonly onDrillDown: (drillDown: SituationBoardDrillDown) => void;
}) {
  const gatewayHealth = props.gatewayHealth ?? 'online';
  const realtimeStatus = props.realtimeStatus ?? 'live';
  const controller = useProjectSituationBoard({
    client: props.client,
    projectId: props.projectId,
    workspaceId: props.workspaceId,
    active: true,
    gatewayHealth,
    realtimeLastEvent: props.realtimeLastEvent ?? null,
  });
  return (
    <SituationBoardView
      projectId={props.projectId}
      projectName={props.projectName}
      controller={controller}
      gatewayHealth={gatewayHealth}
      realtimeStatus={realtimeStatus}
      onDrillDown={props.onDrillDown}
    />
  );
}

describe('SituationBoardView & LeftIconRail P3 contracts', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ko');
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
  });

  it('merges 상황판 into 홈 and removes the duplicate 상황판 icon from LeftIconRail', () => {
    render(
      <LeftIconRail
        activeView="home"
        projectName="Heterarchy"
        sidebarOpen={false}
        gatewayHealth="online"
        quotaUsage={{ data: null, busy: false, error: null, refresh: vi.fn() }}
        onSelectView={vi.fn()}
        onOpenHealthPanel={vi.fn()}
      />,
    );
    const projectGroup = screen.getByRole('group', { name: 'Heterarchy' });
    const labels = within(projectGroup)
      .getAllByRole('button')
      .map((btn) => btn.getAttribute('aria-label'));
    expect(labels[0]).toBe('홈');
    expect(labels).not.toContain('상황판');
    expect(within(projectGroup).getByRole('button', { name: '홈' }).getAttribute('aria-current')).toBe('page');
  });

  it('renders 5 fixed buckets in canonical order, keeps COMPLETED collapsed by default, reserves accent strictly for NEEDS_OWNER, shows 3 clocks & wait reasons, and supports view mode switching and drill-downs', async () => {
    const user = userEvent.setup();
    const board = sampleBoard();
    const drillDowns: SituationBoardDrillDown[] = [];
    const client: SituationBoardClient = {
      getProjectSituationBoard: vi.fn(() => Promise.resolve(board)),
    };

    render(
      <BoardHost
        client={client}
        projectId={PROJECT_A}
        projectName="Heterarchy"
        workspaceId={WORKSPACE_A}
        onDrillDown={(d) => {
          drillDowns.push(d);
        }}
      />,
    );

    const bucketsRoot = await screen.findByTestId('board-status-buckets');
    const bucketOrder = [...bucketsRoot.querySelectorAll('[data-testid^="board-bucket-"]')]
      .map((el) => el.getAttribute('data-testid'))
      .filter((id) => id !== null && !id.startsWith('board-bucket-count-'));
    expect(bucketOrder).toEqual([
      'board-bucket-NEEDS_OWNER',
      'board-bucket-READY_FOR_REVIEW',
      'board-bucket-IN_PROGRESS',
      'board-bucket-BLOCKED',
      'board-bucket-COMPLETED',
    ]);

    // COMPLETED is collapsed by default, then expands on toggle click
    const completedToggle = screen.getByTestId('board-completed-toggle');
    expect(completedToggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('board-row-sched:done')).toBeNull();
    await user.click(completedToggle);
    expect(completedToggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('board-row-sched:done')).toBeTruthy();

    // Accent strictly reserved for NEEDS_OWNER; IN_PROGRESS stays monochrome neutral (no green/blue)
    const ownerRow = screen.getByTestId('board-row-gov-dec:1');
    const progressRow = screen.getByTestId('board-row-mission:open');
    expect(ownerRow.getAttribute('data-accent')).toBe('owner');
    expect(screen.getByTestId('board-owner-accent-gov-dec:1')).toBeTruthy();
    expect(progressRow.getAttribute('data-accent')).toBe('neutral');
    expect(progressRow.className).not.toContain('--success');
    expect(progressRow.className).not.toContain('--link');
    expect(screen.queryByTestId('board-owner-accent-mission:open')).toBeNull();

    // Three clocks & wait reasons
    expect(screen.getByTestId('board-clock-started-gov-dec:1')).toBeTruthy();
    expect(screen.getByTestId('board-clock-waiting-gov-dec:1')).toBeTruthy();
    expect(screen.getByTestId('board-clock-activity-gov-dec:1')).toBeTruthy();
    expect(screen.queryByTestId('board-clock-waiting-mission:open')).toBeNull();
    expect(screen.getByTestId('board-wait-reason-disc:paused').textContent).toBe('예산 한도 도달');

    // Freshness badge shows live snapshot
    const freshness = screen.getByTestId('board-freshness-badge');
    expect(freshness.getAttribute('data-freshness')).toBe('live');
    expect(freshness.textContent).toContain('실시간 ·');

    // Upcoming strip highlights linked row and drills down on schedule upcoming event
    const upcomingStrip = screen.getByTestId('board-upcoming-strip');
    await user.click(within(upcomingStrip).getByTestId('board-upcoming-evt-vote'));
    expect(screen.getByTestId('board-row-gov-proc:open').getAttribute('data-highlighted')).toBe('true');

    // Click-to-drill-down across all 6 targets
    await user.click(screen.getByTestId('board-row-dag:ready'));
    await user.click(screen.getByTestId('board-row-gov-dec:1'));
    await user.click(screen.getByTestId('board-row-gov-proc:open'));
    await user.click(screen.getByTestId('board-row-mission:open'));
    await user.click(screen.getByTestId('board-row-disc:paused'));
    await user.click(screen.getByTestId('board-row-sched:done'));
    expect(drillDowns.map((d) => d.target)).toEqual([
      'DAG_RUN',
      'DECISION_INBOX',
      'GOVERNANCE',
      'MISSION',
      'DISCUSSION',
      'SCHEDULE',
    ]);

    await user.click(screen.getByTestId('board-upcoming-schedule:nightly:qa:NEXT'));
    expect(drillDowns.at(-1)).toMatchObject({ target: 'SCHEDULE', scheduleId: 'nightly:qa' });

    // View mode switching: 팀별 & 종류별
    await user.click(screen.getByTestId('board-mode-team'));
    expect(screen.getByTestId('board-team-groups')).toBeTruthy();
    expect(screen.getByTestId(`board-group-${TEAM_CORE}`)).toBeTruthy();
    expect(screen.getByTestId('board-group-__project_wide__')).toBeTruthy();
    await user.click(screen.getByTestId('board-row-gov-dec:1'));
    expect(drillDowns.at(-1)).toMatchObject({
      target: 'DECISION_INBOX',
      organizationId: ORG_ID,
      decisionId: DECISION_ID,
    });

    await user.click(screen.getByTestId('board-mode-kind'));
    expect(screen.getByTestId('board-kind-groups')).toBeTruthy();
    expect(screen.getByTestId('board-group-DAG_RUN')).toBeTruthy();
    expect(screen.getByTestId('board-group-SCHEDULE')).toBeTruthy();
    await user.click(screen.getByTestId('board-row-mission:open'));
    expect(drillDowns.at(-1)).toMatchObject({
      target: 'MISSION',
      organizationId: ORG_ID,
      teamId: TEAM_INFRA,
      missionId: MISSION_ID,
    });
  });

  it('recomputes displayed elapsed clocks on the board clock tick', async () => {
    vi.useFakeTimers();
    const now = Date.now();
    const board = sampleBoard();
    const clockBoard: ProjectSituationBoardResponse = {
      ...board,
      items: board.items.map((item) =>
        item.itemId === 'mission:open'
          ? { ...item, startedAtMs: now - 59_000, lastActivityAtMs: now - 59_000 }
          : item,
      ),
    };

    render(
      <SituationBoardView
        projectId={PROJECT_A}
        projectName="Heterarchy"
        controller={{
          status: 'ready',
          board: clockBoard,
          errorMessage: null,
          lastFetchedAtMs: now,
          isRefreshing: false,
          refresh: async () => {},
        }}
        gatewayHealth="online"
        realtimeStatus="live"
        onDrillDown={vi.fn()}
      />,
    );

    const clock = screen.getByTestId('board-clock-started-mission:open');
    const before = clock.textContent;
    expect(before).toContain('1분 미만');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(clock.textContent).not.toBe(before);
    expect(clock.textContent).toContain('1분');
  });

  it('pauses board polling while hidden and refreshes immediately on return to visible', async () => {
    vi.useFakeTimers();
    let visibility: DocumentVisibilityState = 'visible';
    const visibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    const client: SituationBoardClient = {
      getProjectSituationBoard: vi.fn(() => Promise.resolve(sampleBoard())),
    };

    try {
      const { unmount } = render(
        <BoardHost
          client={client}
          projectId={PROJECT_A}
          projectName="Heterarchy"
          workspaceId={WORKSPACE_A}
          onDrillDown={vi.fn()}
        />,
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(client.getProjectSituationBoard).toHaveBeenCalledTimes(1);

      visibility = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15_000);
      });
      expect(client.getProjectSituationBoard).toHaveBeenCalledTimes(1);

      visibility = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      await act(async () => {
        await Promise.resolve();
      });
      expect(client.getProjectSituationBoard).toHaveBeenCalledTimes(2);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(15_000);
      });
      expect(client.getProjectSituationBoard).toHaveBeenCalledTimes(3);

      unmount();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15_000);
      });
      expect(client.getProjectSituationBoard).toHaveBeenCalledTimes(3);
    } finally {
      if (visibilityDescriptor !== undefined) {
        Object.defineProperty(document, 'visibilityState', visibilityDescriptor);
      } else {
        Reflect.deleteProperty(document, 'visibilityState');
      }
    }
  });

  it('never disguises initial error as an empty board and retains prior snapshot on transient refresh failure', async () => {
    const user = userEvent.setup();
    const board = sampleBoard();
    let callCount = 0;
    const client: SituationBoardClient = {
      getProjectSituationBoard: vi.fn(() => {
        callCount += 1;
        if (callCount === 1) return Promise.reject(new Error('gateway 503'));
        if (callCount === 2) return Promise.resolve(board);
        return Promise.reject(new Error('transient timeout'));
      }),
    };

    render(
      <BoardHost
        client={client}
        projectId={PROJECT_A}
        projectName="Heterarchy"
        workspaceId={WORKSPACE_A}
        onDrillDown={vi.fn()}
      />,
    );

    expect(await screen.findByTestId('board-status-error')).toBeTruthy();
    expect(screen.queryByTestId('board-status-empty')).toBeNull();

    // Retry succeeds and populates board
    await user.click(within(screen.getByTestId('board-status-error')).getByRole('button', { name: '다시 연결' }));
    expect(await screen.findByTestId('board-row-gov-dec:1')).toBeTruthy();

    // Subsequent refresh failure keeps prior board visible with non-blocking stale banner
    await user.click(screen.getByTestId('board-refresh-button'));
    expect(await screen.findByTestId('board-stale-error-banner')).toBeTruthy();
    expect(screen.getByTestId('board-row-gov-dec:1')).toBeTruthy();
    expect(screen.queryByTestId('board-status-empty')).toBeNull();
  });

  it('aborts in-flight requests on project switch and never displays Project A board for Project B', async () => {
    const projectABoard = sampleBoard({ projectId: PROJECT_A, projectName: 'Alpha' });
    const projectBBoard = sampleBoard({
      projectId: PROJECT_B,
      projectName: 'Beta',
      workspaceId: WORKSPACE_B,
      counts: { needsOwner: 0, readyForReview: 0, inProgress: 0, blocked: 0, completed: 0 },
      items: [],
      upcoming: [],
    });

    let signalA: AbortSignal | undefined;
    let resolveA: ((value: ProjectSituationBoardResponse) => void) | null = null;
    const client: SituationBoardClient = {
      getProjectSituationBoard: vi.fn((projectId: string, signal?: AbortSignal) => {
        if (projectId === PROJECT_A) {
          signalA = signal;
          return new Promise<ProjectSituationBoardResponse>((resolve) => {
            resolveA = resolve;
          });
        }
        return Promise.resolve(projectBBoard);
      }),
    };

    const { rerender } = render(
      <BoardHost
        client={client}
        projectId={PROJECT_A}
        projectName="Alpha"
        workspaceId={WORKSPACE_A}
        onDrillDown={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(resolveA).not.toBeNull();
    });

    rerender(
      <BoardHost
        client={client}
        projectId={PROJECT_B}
        projectName="Beta"
        workspaceId={WORKSPACE_B}
        onDrillDown={vi.fn()}
      />,
    );

    expect(signalA?.aborted).toBe(true);
    expect(await screen.findByTestId('board-status-empty')).toBeTruthy();

    // Late resolution from Project A must be discarded
    await act(async () => {
      resolveA?.(projectABoard);
      await Promise.resolve();
    });
    expect(screen.queryByTestId('board-row-gov-dec:1')).toBeNull();
    expect(screen.getByTestId('board-status-empty')).toBeTruthy();
  });

  it('drops the old snapshot when a project adopts a different workspace', async () => {
    const client = { getProjectSituationBoard: vi.fn(() => Promise.resolve(sampleBoard())) };
    const props = { client, projectId: PROJECT_A, projectName: 'A', onDrillDown: vi.fn() };
    const view = render(<BoardHost {...props} workspaceId={WORKSPACE_A} />);
    expect(await screen.findByTestId('board-row-gov-dec:1')).toBeTruthy();
    view.rerender(<BoardHost {...props} workspaceId={WORKSPACE_B} />);
    expect(await screen.findByTestId('board-status-error')).toBeTruthy();
    expect(screen.queryByTestId('board-row-gov-dec:1')).toBeNull();
  });

  it('triggers a 1000ms debounced refresh when realtimeLastEvent advances for the active workspace only', async () => {
    vi.useFakeTimers();
    const board = sampleBoard();
    const fetchMock = vi.fn(() => Promise.resolve(board));
    const client: SituationBoardClient = {
      getProjectSituationBoard: fetchMock,
    };

    const { rerender } = render(
      <BoardHost
        client={client}
        projectId={PROJECT_A}
        projectName="Heterarchy"
        workspaceId={WORKSPACE_A}
        realtimeLastEvent={null}
        onDrillDown={vi.fn()}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Event for another workspace does not schedule a refresh
    rerender(
      <BoardHost
        client={client}
        projectId={PROJECT_A}
        projectName="Heterarchy"
        workspaceId={WORKSPACE_A}
        realtimeLastEvent={{
          epoch: parseSseEpoch(1),
          sequence: parseSseSequence(1),
          kind: 'dag_run_changed',
          resourceId: DAG_RUN_ID,
          resourceRevision: 2,
          workspaceId: parseWorkspaceId(WORKSPACE_B),
          occurredAtMs: Date.now(),
        }}
        onDrillDown={vi.fn()}
      />,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_200);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Two rapid events for active workspace debounce into 1 refresh after 1000ms
    rerender(
      <BoardHost
        client={client}
        projectId={PROJECT_A}
        projectName="Heterarchy"
        workspaceId={WORKSPACE_A}
        realtimeLastEvent={{
          epoch: parseSseEpoch(1),
          sequence: parseSseSequence(2),
          kind: 'dag_run_changed',
          resourceId: DAG_RUN_ID,
          resourceRevision: 3,
          workspaceId: parseWorkspaceId(WORKSPACE_A),
          occurredAtMs: Date.now(),
        }}
        onDrillDown={vi.fn()}
      />,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    rerender(
      <BoardHost
        client={client}
        projectId={PROJECT_A}
        projectName="Heterarchy"
        workspaceId={WORKSPACE_A}
        realtimeLastEvent={{
          epoch: parseSseEpoch(1),
          sequence: parseSseSequence(3),
          kind: 'dag_run_changed',
          resourceId: DAG_RUN_ID,
          resourceRevision: 4,
          workspaceId: parseWorkspaceId(WORKSPACE_A),
          occurredAtMs: Date.now(),
        }}
        onDrillDown={vi.fn()}
      />,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('opens the inbox from the board and reports a decision that closed before refresh', async () => {
    const user = userEvent.setup();
    const board = sampleBoard({
      projectId: TEST_PROJECT.projectId,
      projectName: TEST_PROJECT.displayName,
      workspaceId: TEST_PROJECT.workspaceId,
    });
    const requestedPaths: string[] = [];
    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const path = new URL(url).pathname;
        requestedPaths.push(path);
        if (path === '/healthz') {
          return Promise.resolve(new Response(JSON.stringify({ status: 'alive', request_id: 'req-hz' }), { status: 200 }));
        }
        if (path === `/orchestrations/projects/${TEST_PROJECT.projectId}/situation-board`) {
          return Promise.resolve(new Response(JSON.stringify(board), { status: 200 }));
        }
        if (path === '/orchestrations/owner-decisions') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                totalCount: 0,
                byProject: [],
                decisions: [],
                dagRunEscalations: [],
                scheduleCircuits: [],
              }),
              { status: 200 },
            ),
          );
        }
        return Promise.resolve(new Response('{}', { status: 404 }));
      },
    });

    render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        initialProject={TEST_PROJECT}
        initialCenterView="home"
      />,
    );

    expect(await screen.findByTestId('project-home-view')).toBeTruthy();
    expect(await screen.findByTestId('situation-board-view')).toBeTruthy();
    expect(await screen.findByTestId('board-row-gov-dec:1')).toBeTruthy();
    expect(requestedPaths).toContain(`/orchestrations/projects/${TEST_PROJECT.projectId}/situation-board`);

    await user.click(screen.getByTestId('board-row-gov-dec:1'));
    expect(await screen.findByTestId('inbox-status-empty')).toBeTruthy();
    expect(screen.getByTestId('inbox-focus-unavailable')).toBeTruthy();
  });
});
