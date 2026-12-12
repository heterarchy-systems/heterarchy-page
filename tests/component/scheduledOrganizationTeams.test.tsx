import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import {
  decodeNativeOrganizationLedger,
} from '../../src/renderer/api/nativeOrganizationDecoders';
import type {
  CreateScheduleRequest,
  ScheduledJobItem,
  ScheduledOccurrence,
} from '../../src/renderer/api/types';
import { OrganizationModeView } from '../../src/renderer/components/center/OrganizationModeView';
import { ScheduledCreateForm } from '../../src/renderer/components/center/ScheduledCreateForm';
import type {
  ScheduleOrganizationSource,
  ScheduleTeamTarget,
} from '../../src/renderer/components/center/scheduledFormHelpers';
import { ScheduledView, type ScheduledViewProps } from '../../src/renderer/components/center/ScheduledView';
import { useNativeOrganizations } from '../../src/renderer/components/center/useNativeOrganizations';
import {
  MEMBER_A_PARTICIPATION_ID,
  MEMBER_A_PROFILE_ID,
  ORG_ID,
  TEAM_ID,
  ledgerWire,
  organizationTeamWire,
  PROJECT_ID,
  projectOrganizationWire,
} from '../fixtures/nativeOrganizationWire';

const LED_TEAM_ID = '8c8c8c8c-8c8c-4c8c-8c8c-8c8c8c8c8c8c';
const OTHER_ORG_ID = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e9e';

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

function organizationGateway(): GatewayClient {
  return new GatewayClient({
    baseUrl: 'https://gateway.test',
    getAuth: () => ({ orchestrationToken: 'orch-token' }),
    fetchImpl: (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const path = new URL(url).pathname;
      if (path.endsWith('/organization')) return Promise.resolve(json(projectOrganizationWire()));
      if (path.endsWith('/ledger')) return Promise.resolve(json(ledgerWire()));
      return Promise.resolve(new Response('{}', { status: 404 }));
    },
  });
}

function makeJob(overrides: Partial<ScheduledJobItem>): ScheduledJobItem {
  return {
    scheduleId: 'sched-1',
    title: 'Weekly review council',
    workspaceId: null,
    workspaceName: 'Personal',
    promptText: 'Review open contracts.',
    cronExpression: '0 9 * * 1',
    frequencyLabel: '매주 월요일 09:00',
    skillPackageId: null,
    enabled: true,
    lastRunAtMs: null,
    lastRunStatus: null,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    teamId: TEAM_ID,
    teamName: 'Review team',
    organizationId: ORG_ID,
    createdByKind: 'user',
    sourceSessionId: null,
    approvalState: 'approved',
    escalationReason: null,
    injectPriorSummary: true,
    trigger: { kind: 'cron', cronExpression: '0 9 * * 1', timezone: 'Asia/Seoul' },
    action: null,
    nextRunAtMs: 1_800_000_000_000,
    lastOccurrence: null,
    recentOccurrences: [],
    ...overrides,
  };
}

function blockedOccurrence(scheduleId: string, error: string): ScheduledOccurrence {
  return {
    occurrenceId: `occ-${scheduleId}`,
    scheduleId,
    status: 'blocked',
    dueAtMs: 1_799_000_000_000,
    updatedAtMs: 1_799_000_000_000,
    executionKind: 'discussion',
    executionId: null,
    error,
    resultSummary: null,
  };
}

function scheduledViewProps(overrides: Partial<ScheduledViewProps>): ScheduledViewProps {
  return {
    gatewayOnline: true,
    activeWorkspaceId: null,
    activeWorkspaceName: '',
    activeWorkspacePath: null,
    activeWorkspaceScope: null,
    outsideSchedules: [],
    schedules: [],
    skillPackages: [],
    defaultSelection: { modelId: 'gpt-6.2-astra', provider: 'codex', effect: 'high', fastMode: false },
    defaultChatApprovalMode: 'ask_for_approval',
    defaultDagApprovalMode: 'ask_for_approval',
    defaultDagCount: 3,
    defaultDagSlots: [],
    excludedModelIds: [],
    onCreateSchedule: vi.fn(() => Promise.resolve()),
    onToggleSchedule: vi.fn(() => Promise.resolve()),
    onRunScheduleNow: vi.fn(() => Promise.resolve()),
    onDeleteSchedule: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

/** The App wiring in small: a team card's action opens the Scheduled view preselected with that team. */
function TeamScheduleHarness(props: {
  readonly client: GatewayClient;
  readonly schedules: readonly ScheduledJobItem[];
  readonly onCreateSchedule: (request: CreateScheduleRequest) => Promise<void>;
}): ReactElement {
  const organizations = useNativeOrganizations(props.client, PROJECT_ID, vi.fn());
  const { refresh } = organizations;
  const [target, setTarget] = useState<ScheduleTeamTarget | null>(null);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  if (target !== null) {
    return (
      <ScheduledView
        {...scheduledViewProps({ schedules: props.schedules, onCreateSchedule: props.onCreateSchedule })}
        organizationSource={organizations}
        initialCreateTarget={target}
      />
    );
  }
  return (
    <OrganizationModeView
      organizations={organizations}
      profiles={[]}
      onLaunchTeamDag={vi.fn(() => Promise.resolve())}
      schedules={props.schedules}
      onScheduleTeam={setTarget}
    />
  );
}

function sourceWith(teams: unknown[]): ScheduleOrganizationSource {
  return {
    ledger: decodeNativeOrganizationLedger(ledgerWire({ teams }), ORG_ID),
  };
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('Scheduling native organization teams', () => {
  it('focuses the requested schedule after it appears, prioritizes CEO review, and does not steal focus on refresh', () => {
    const idle = makeJob({ scheduleId: 'sched-idle', enabled: true, approvalState: 'approved' });
    const pending = makeJob({
      scheduleId: 'sched-ceo',
      enabled: false,
      createdByKind: 'agent_mcp',
      approvalState: 'pending_ceo_approval',
      escalationReason: 'CEO approval required',
    });
    const unknownOccurrence: ScheduledOccurrence = {
      occurrenceId: 'occ-unknown',
      scheduleId: 'sched-unknown',
      status: 'dispatch_unknown',
      dueAtMs: 1_795_000_000_000,
      updatedAtMs: 1_795_000_010_000,
      executionKind: 'discussion',
      executionId: 'discussion-unknown',
      error: 'The dispatch result is not known yet.',
      resultSummary: null,
    };
    const unknown = makeJob({
      scheduleId: 'sched-unknown',
      recentOccurrences: [unknownOccurrence],
      lastOccurrence: unknownOccurrence,
    });
    const onDecideScheduleApproval = vi.fn(() => Promise.resolve());
    const { rerender } = render(
      <ScheduledView
        {...scheduledViewProps({
          schedules: [],
          focusScheduleId: idle.scheduleId,
          onDecideScheduleApproval,
        })}
      />,
    );
    expect(screen.queryByTestId(`scheduled-job-card-${idle.scheduleId}`)).toBeNull();

    rerender(
      <ScheduledView
        {...scheduledViewProps({
          schedules: [idle, pending, unknown],
          focusScheduleId: idle.scheduleId,
          onDecideScheduleApproval,
        })}
      />,
    );
    const idleCard = screen.getByTestId(`scheduled-job-card-${idle.scheduleId}`);
    expect(document.activeElement).toBe(idleCard);
    expect(idleCard.getAttribute('tabindex')).toBe('-1');
    expect(idleCard.className).toContain('focus:ring-2');

    const currentFocus = screen.getByTestId(`scheduled-job-card-${unknown.scheduleId}`);
    currentFocus.focus();
    rerender(
      <ScheduledView
        {...scheduledViewProps({
          schedules: [{ ...idle, updatedAtMs: idle.updatedAtMs + 1 }, pending, unknown],
          focusScheduleId: idle.scheduleId,
          onDecideScheduleApproval,
        })}
      />,
    );
    expect(document.activeElement).toBe(currentFocus);

    rerender(
      <ScheduledView
        {...scheduledViewProps({
          schedules: [idle, pending, unknown],
          focusScheduleId: pending.scheduleId,
          onDecideScheduleApproval,
        })}
      />,
    );
    const pendingApproval = screen.getByTestId(`ceo-pending-schedule-${pending.scheduleId}`);
    expect(document.activeElement).toBe(pendingApproval);
    expect(pendingApproval.className).toContain('focus:ring-2');

    rerender(
      <ScheduledView
        {...scheduledViewProps({
          schedules: [idle, pending, unknown],
          focusScheduleId: unknown.scheduleId,
          onDecideScheduleApproval,
        })}
      />,
    );
    const unknownCard = screen.getByTestId(`scheduled-job-card-${unknown.scheduleId}`);
    expect(document.activeElement).toBe(unknownCard);
    expect(unknownCard.className).toContain('focus:ring-2');
  });

  it('opens the create form from a team card preselected with that team and saves its organization target', async () => {
    const user = userEvent.setup();
    const onCreateSchedule = vi.fn<(request: CreateScheduleRequest) => Promise<void>>(() => Promise.resolve());
    const schedules = [
      makeJob({ scheduleId: 'sched-team' }),
      makeJob({ scheduleId: 'sched-other-team', teamId: LED_TEAM_ID }),
    ];
    render(<TeamScheduleHarness client={organizationGateway()} schedules={schedules} onCreateSchedule={onCreateSchedule} />);

    const summary = await screen.findByTestId(`org-team-schedules-${TEAM_ID}`);
    expect(summary.textContent).toContain('예약 1개');
    expect(summary.textContent).toContain('다음 실행');
    await user.click(within(summary).getByRole('button', { name: '이 팀 예약하기' }));

    const form = await screen.findByTestId('scheduled-create-form');
    // The organization is the project's own: only the team is chosen.
    expect(within(form).queryByLabelText('조직')).toBeNull();
    expect(within(form).getByLabelText<HTMLSelectElement>('팀').value).toBe(TEAM_ID);
    expect(within(form).getByLabelText<HTMLSelectElement>('실행 방식').value).toBe('discussion');
    expect(within(form).queryByTestId('schedule-team-debater-warning')).toBeNull();

    await user.type(within(form).getByLabelText('예약 이름'), 'Weekly review council');
    await user.type(within(form).getByLabelText('토론 주제'), 'Review open contracts');
    await user.click(within(form).getByRole('button', { name: '토론 예약 저장' }));

    await waitFor(() => {
      expect(onCreateSchedule).toHaveBeenCalledTimes(1);
    });
    const request = onCreateSchedule.mock.calls[0]?.[0];
    expect(request).toMatchObject({ organizationId: ORG_ID, teamId: TEAM_ID, teamName: 'Review team' });
    expect(request?.action.kind).toBe('discussion');
  });

  it('warns before saving a discussion for a two-member team whose active leader moderates', async () => {
    const user = userEvent.setup();
    const ledTeam = organizationTeamWire({
      team: { teamId: LED_TEAM_ID, name: 'Led team' },
      entry: {
        leadership: {
          state: 'ACTIVE',
          leaderParticipationId: MEMBER_A_PARTICIPATION_ID,
          leaderProfileId: MEMBER_A_PROFILE_ID,
          revision: 2,
          basis: 'MERIT_SELECTED',
          updatedAtMs: 3_000,
        },
      },
    });
    render(
      <ScheduledCreateForm
        activeWorkspaceId={null}
        activeWorkspaceName=""
        activeWorkspacePath={null}
        activeWorkspaceScope={null}
        skillPackages={[]}
        defaultSelection={{ modelId: 'gpt-6.2-astra', provider: 'codex', effect: 'high', fastMode: false }}
        defaultChatApprovalMode="ask_for_approval"
        defaultDagApprovalMode="ask_for_approval"
        defaultDagCount={3}
        defaultDagSlots={[]}
        excludedModelIds={[]}
        onCreateSchedule={vi.fn(() => Promise.resolve())}
        organizationSource={sourceWith([organizationTeamWire(), ledTeam])}
        onClose={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText('실행 방식'), 'discussion');
    await user.selectOptions(screen.getByLabelText('팀'), TEAM_ID);
    expect(screen.queryByTestId('schedule-team-debater-warning')).toBeNull();

    await user.selectOptions(screen.getByLabelText('팀'), LED_TEAM_ID);
    const warning = screen.getByTestId('schedule-team-debater-warning');
    expect(warning.textContent).toContain('토론자가 2명 이상이 될 때까지');
    expect(warning.textContent).toContain('지금은 1명입니다');

    await user.selectOptions(screen.getByLabelText('실행 방식'), 'chat');
    expect(screen.queryByTestId('schedule-team-debater-warning')).toBeNull();
  });

  it('names organization teams and explains blocked native team runs in plain language', () => {
    const schedules = [
      makeJob({
        scheduleId: 'sched-roster',
        lastOccurrence: blockedOccurrence(
          'sched-roster',
          "blocked_team_roster_insufficient: native team 'Review team' has 1 debater(s) besides its coordinator; a Discussion needs 2",
        ),
      }),
      makeJob({
        scheduleId: 'sched-unreadable',
        organizationId: OTHER_ORG_ID,
        lastOccurrence: blockedOccurrence(
          'sched-unreadable',
          'blocked_org_ledger: Orchestration rejected Organization ledger (404 ORGANIZATION_NOT_FOUND)',
        ),
      }),
      makeJob({
        scheduleId: 'sched-unmapped',
        lastOccurrence: blockedOccurrence(
          'sched-unmapped',
          "blocked_team_leader_unresolved: native team 'Review team' leader is not a joined member",
        ),
      }),
    ];
    render(<ScheduledView {...scheduledViewProps({ schedules })} organizationSource={sourceWith([organizationTeamWire()])} />);

    const roster = screen.getByTestId('scheduled-job-card-sched-roster');
    expect(within(roster).getByTestId('schedule-team-badge-sched-roster').textContent).toBe('Platform / Review team');
    expect(roster.textContent).toContain('토론에는 진행자를 빼고 토론자가 2명 이상 필요합니다');
    expect(roster.textContent).not.toContain('blocked_team_roster_insufficient');

    const unreadable = screen.getByTestId('scheduled-job-card-sched-unreadable');
    expect(within(unreadable).getByTestId('schedule-team-badge-sched-unreadable').textContent).toBe('조직 팀');
    expect(unreadable.textContent).toContain('조직 정보를 읽지 못했습니다');

    const unmapped = screen.getByTestId('scheduled-job-card-sched-unmapped');
    expect(unmapped.textContent).toContain('blocked_team_leader_unresolved');
  });
});
