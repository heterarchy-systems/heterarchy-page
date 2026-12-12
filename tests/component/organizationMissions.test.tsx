import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { decodeNativeOrganizationLedger } from '../../src/renderer/api/nativeOrganizationDecoders';
import { decodeOrganizationMissionDetail } from '../../src/renderer/api/organizationMissionDecoders';
import { DispositionOutcome } from '../../src/renderer/components/center/missions/DispositionOutcome';
import { participantNamer } from '../../src/renderer/components/center/missions/missionPeople';
import type { StartedMissionView } from '../../src/renderer/components/center/missions/missionView';
import type {
  OrganizationMissionFocus,
  TeamMissionActions,
} from '../../src/renderer/components/center/missions/useTeamMissions';
import { OrganizationModeView } from '../../src/renderer/components/center/OrganizationModeView';
import { useNativeOrganizations } from '../../src/renderer/components/center/useNativeOrganizations';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import { expectRecord } from '../../src/shared/decode';
import {
  MEMBER_A_PARTICIPATION_ID,
  MEMBER_A_PROFILE_ID,
  MEMBER_B_PARTICIPATION_ID,
  MEMBER_B_PROFILE_ID,
  ORCH_PARTICIPATION_ID,
  ORCH_PROFILE_ID,
  ORG_ID,
  TEAM_ID,
  ledgerWire,
  memberWire,
  organizationTeamWire,
  PROJECT_ID,
  projectOrganizationWire,
} from '../fixtures/nativeOrganizationWire';
import {
  MEMBER_C_PARTICIPATION_ID,
  MEMBER_C_PROFILE_ID,
  MISSION_ID,
  OBLIGATION_A_ID,
  OBLIGATION_B_ID,
  SUBMISSION_LATE_ID,
  SUBMISSION_ON_TIME_ID,
  candidateWire,
  dispositionWire,
  leadershipWire,
  missionListWire,
  missionMutationWire,
  missionWire,
  obligationWire,
  planWire,
  submissionWire,
  summaryWire,
} from '../fixtures/organizationMissionWire';

function profile(profileId: string, displayName: string): AgentProfileView {
  return {
    profileId,
    stableName: displayName.toLowerCase(),
    displayName,
    providerFamily: 'claude',
    preferredModel: null,
    preferredReasoning: null,
    lifecycleState: 'active',
    baseCapabilities: [],
    revision: 1,
  };
}

const PROFILES: readonly AgentProfileView[] = [
  profile(ORCH_PROFILE_ID, 'Astra'),
  profile(MEMBER_A_PROFILE_ID, 'Sol'),
  profile(MEMBER_B_PROFILE_ID, 'Luna'),
  profile(MEMBER_C_PROFILE_ID, 'Vega'),
];

/** Local wall-clock times, so the editor's `datetime-local` values line up in any time zone. */
const local = (value: string): number => new Date(value).getTime();
const NOW = local('2026-12-10T09:00');
const T1 = local('2026-12-10T13:00');
const T2 = local('2026-12-10T15:00');

const MEMBERS = [
  memberWire(MEMBER_A_PROFILE_ID, MEMBER_A_PARTICIPATION_ID, 'Sol', null),
  memberWire(MEMBER_B_PROFILE_ID, MEMBER_B_PARTICIPATION_ID, 'Luna', null),
  memberWire(MEMBER_C_PROFILE_ID, MEMBER_C_PARTICIPATION_ID, 'Vega', null),
];
const P = `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_ID}/missions`;
const M = `${P}/${MISSION_ID}`;

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly body: Record<string, unknown> | null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

interface ServerState {
  leadership: Record<string, unknown>;
  mission: Record<string, unknown> | null;
  onPost: (request: Seen) => Response;
}

/** A gateway holding one team with members Sol, Luna and Vega, and that team's missions. */
function fakeGateway(state: ServerState): { client: GatewayClient; seen: Seen[] } {
  const seen: Seen[] = [];
  const route = (request: Seen): Response => {
    const { method, path } = request;
    if (path.endsWith('/organization')) return json(projectOrganizationWire());
    if (path.endsWith('/ledger')) {
      return json(ledgerWire({ teams: [organizationTeamWire({ entry: { members: MEMBERS, leadership: state.leadership } })] }));
    }
    if (method === 'POST') return state.onPost(request);
    if (path === P) {
      const missions =
        state.mission === null
          ? []
          : [
              summaryWire(
                state.mission.state === 'CLOSED'
                  ? {
                      state: 'CLOSED',
                      closeReason: state.mission.closeReason,
                      closedAtMs: state.mission.closedAtMs,
                      planState: 'DECIDED',
                      latestDispositionKind: 'DECIDED',
                      meritOutcome: 'SELECTED',
                    }
                  : { state: state.mission.state },
              ),
            ];
      return json(missionListWire(missions, state.leadership));
    }
    if (path === M && state.mission !== null) return json({ mission: state.mission });
    return json({ code: 'NOT_FOUND', message: path }, 404);
  };
  const client = new GatewayClient({
    baseUrl: 'https://gateway.test',
    getAuth: () => ({ orchestrationToken: 'orch-token' }),
    fetchImpl: (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const raw = init?.body;
      const request: Seen = {
        method: init?.method ?? 'GET',
        path: new URL(url).pathname,
        body: typeof raw === 'string' ? expectRecord(JSON.parse(raw), 'body') : null,
      };
      seen.push(request);
      return Promise.resolve(route(request));
    },
  });
  return { client, seen };
}

function Harness(props: {
  readonly client: GatewayClient;
  readonly missionFocus?: OrganizationMissionFocus | undefined;
}): ReactElement {
  const { client } = props;
  const organizations = useNativeOrganizations(client, PROJECT_ID, vi.fn());
  const { refresh } = organizations;
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return (
    <OrganizationModeView
      organizations={organizations}
      profiles={PROFILES}
      onLaunchTeamDag={vi.fn(() => Promise.resolve())}
      missionFocus={props.missionFocus}
    />
  );
}

async function openMissions(client: GatewayClient): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(<Harness client={client} />);
  await user.click(await screen.findByRole('tab', { name: '미션' }));
  return user;
}

function startedMission(planOverrides: Record<string, unknown>): Record<string, unknown> {
  return missionWire({
    plan: planWire({ t0CommitAtMs: NOW - 3_600_000, t1SubmissionCutoffMs: T1, t2CheckpointMs: T2, ...planOverrides }),
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The body with each named client-chosen id checked to be a UUID and replaced by the placeholder 'id'. */
function withIds(body: unknown, keys: readonly string[]): Record<string, unknown> {
  const record = { ...expectRecord(body, 'body') };
  for (const key of keys) {
    expect(String(record[key])).toMatch(UUID);
    record[key] = 'id';
  }
  return record;
}

const posts = (seen: readonly Seen[], suffix: string): readonly Seen[] =>
  seen.filter((request) => request.method === 'POST' && request.path.endsWith(suffix));

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Organization missions', () => {
  it('opens the exact closed mission targeted from the situation board', async () => {
    const sourceMission = startedMission({});
    const closedMission = missionWire({
      purpose: 'Board-targeted closed mission',
      state: 'CLOSED',
      closeReason: 'PLAN_DECIDED',
      closedAtMs: T2 + 120_000,
      plan: {
        ...expectRecord(sourceMission.plan, 'plan'),
        state: 'DECIDED',
        dispositions: [
          dispositionWire({
            kind: 'DECIDED',
            meritOutcome: 'SELECTED',
            selectedParticipationId: MEMBER_A_PARTICIPATION_ID,
            leadershipRevisionAfter: 2,
            revalidated: true,
          }),
        ],
      },
    });
    const { client } = fakeGateway({
      leadership: leadershipWire(),
      mission: closedMission,
      onPost: () => json({}, 500),
    });

    render(
      <Harness
        client={client}
        missionFocus={{ organizationId: ORG_ID, teamId: TEAM_ID, missionId: MISSION_ID, nonce: 1 }}
      />,
    );

    expect(await screen.findByText('Board-targeted closed mission')).toBeTruthy();
    expect(screen.getByRole('tab', { name: '미션' }).getAttribute('aria-selected')).toBe('true');
  });

  it('validates the plan before publishing and sends difficulty stars, explicit deadlines and assignee candidates', async () => {
    const state: ServerState = {
      leadership: leadershipWire(),
      mission: missionWire({ plan: null }),
      onPost: () =>
        json(missionMutationWire(missionWire({ plan: planWire({ state: 'DRAFT', startedAtMs: null, factRevision: 0, t0CommitAtMs: NOW, t1SubmissionCutoffMs: T1, t2CheckpointMs: T2, ledger: [] }) }))),
    };
    const { client, seen } = fakeGateway(state);
    const user = await openMissions(client);

    const plan = await screen.findByRole('region', { name: '계획' });
    fireEvent.change(within(plan).getByLabelText('제출 마감'), { target: { value: '2026-12-10T13:00' } });
    fireEvent.change(within(plan).getByLabelText('결정 시점'), { target: { value: '2026-12-10T12:00' } });
    await user.selectOptions(within(plan).getByLabelText('구성원'), MEMBER_A_PARTICIPATION_ID);
    await user.type(within(plan).getByLabelText('승인 기준'), 'Ship the parser');
    await user.click(within(plan).getByRole('checkbox', { name: 'Sol' }));
    // Sol stops being an assignee but stays a checked candidate.
    await user.selectOptions(within(plan).getByLabelText('구성원'), MEMBER_B_PARTICIPATION_ID);
    await user.click(within(plan).getByRole('button', { name: '계획 게시' }));

    expect(plan.textContent).toContain('결정 시점은 제출 마감보다 이를 수 없습니다.');
    expect(plan.textContent).toContain('리더 후보는 이 계획에 해낼 일이 있어야 합니다.');
    expect(posts(seen, '/plan/publish')).toHaveLength(0);

    fireEvent.change(within(plan).getByLabelText('결정 시점'), { target: { value: '2026-12-10T15:00' } });
    const difficulty = within(plan).getByRole('group', { name: '난이도' });
    await user.click(within(difficulty).getByRole('radio', { name: '별 5개 중 5개' }));
    await user.click(within(plan).getByRole('checkbox', { name: 'Sol' }));
    await user.click(within(plan).getByRole('checkbox', { name: 'Luna' }));
    await user.click(within(plan).getByRole('button', { name: '계획 게시' }));

    await waitFor(() => {
      expect(posts(seen, '/plan/publish')).toHaveLength(1);
    });
    const body = withIds(posts(seen, '/plan/publish')[0]?.body, ['requestId', 'planId']);
    const obligations = Array.isArray(body.obligations) ? body.obligations.map((o: unknown) => withIds(o, ['obligationId'])) : null;
    expect({ ...body, obligations }).toEqual({
      requestId: 'id',
      planId: 'id',
      expectedPlanRevision: 0,
      t1SubmissionCutoffMs: T1,
      t2CheckpointMs: T2,
      candidateParticipationIds: [MEMBER_B_PARTICIPATION_ID],
      obligations: [
        { obligationId: 'id', assigneeParticipationId: MEMBER_B_PARTICIPATION_ID, weight: 5, acceptanceCriteria: 'Ship the parser' },
      ],
    });
    expect((await screen.findByTestId('plan-version')).textContent).toContain('버전 1');
  });

  it('does not offer leader candidates on a team that already had a leader', async () => {
    const vacated = leadershipWire({ basis: 'VACATED', revision: 3 });
    const { client } = fakeGateway({ leadership: vacated, mission: missionWire({ plan: null }), onPost: () => json({}, 500) });
    await openMissions(client);

    expect((await screen.findByTestId('plan-candidates-unavailable')).textContent).toBe(
      '이 팀은 이미 리더가 있었으므로, 이 미션은 성과만 기록합니다.',
    );
    expect(screen.queryByTestId('plan-candidates')).toBeNull();
  });

  it('never lets a late submission be accepted, nor the assignee or a candidate verify', async () => {
    vi.setSystemTime(T1 + 30 * 60_000);
    const submissions = [
      submissionWire(SUBMISSION_ON_TIME_ID, { submittedAtMs: T1 - 60_000, summary: 'Parser v1' }),
      submissionWire(SUBMISSION_LATE_ID, { submittedAtMs: T1 + 60_000, summary: 'Parser v2', late: true }),
    ];
    const mission = startedMission({
      candidates: [candidateWire(MEMBER_B_PARTICIPATION_ID, MEMBER_B_PROFILE_ID)],
      obligations: [
        obligationWire({ submissions }),
        obligationWire({ obligationId: OBLIGATION_B_ID, assigneeParticipationId: MEMBER_B_PARTICIPATION_ID, assigneeProfileId: MEMBER_B_PROFILE_ID, weight: 12 }),
      ],
    });
    const { client, seen } = fakeGateway({ leadership: leadershipWire(), mission, onPost: () => json(missionMutationWire(mission)) });
    const user = await openMissions(client);

    const obligation = await screen.findByTestId(`obligation-${OBLIGATION_A_ID}`);
    // One weight above the star maximum makes the whole plan an earlier-weight plan: no stars anywhere in it.
    expect(within(obligation).getByText('이전 방식 비중 3')).toBeTruthy();
    expect(within(screen.getByTestId(`obligation-${OBLIGATION_B_ID}`)).getByText('이전 방식 비중 12')).toBeTruthy();
    expect(screen.queryByRole('img', { name: /난이도/ })).toBeNull();
    expect(within(obligation).getByText('기한 후')).toBeTruthy();
    await user.click(within(obligation).getByRole('button', { name: '판정 기록' }));
    const form = within(obligation).getByRole('form', { name: '판정 기록' });
    const cited = within(form).getByLabelText<HTMLSelectElement>('승인할 제출');
    const late = [...cited.options].find((option) => option.value === SUBMISSION_LATE_ID);
    expect(late?.disabled).toBe(true);
    expect(late?.textContent).toContain('기한 후, 승인 불가');
    expect(cited.value).toBe(SUBMISSION_ON_TIME_ID);
    const verifiers = [...within(form).getByTestId<HTMLSelectElement>('verdict-verifier').options].map((o) => o.value);
    expect(verifiers).toEqual([ORCH_PARTICIPATION_ID, MEMBER_C_PARTICIPATION_ID]);

    await user.type(within(form).getByLabelText('근거'), 'Meets the criteria');
    await user.click(within(form).getByRole('button', { name: '판정 기록' }));
    await waitFor(() => {
      expect(posts(seen, '/verdicts/record')).toHaveLength(1);
    });
    expect(withIds(posts(seen, '/verdicts/record')[0]?.body, ['requestId', 'verdictId'])).toEqual({
      requestId: 'id',
      verdictId: 'id',
      obligationId: OBLIGATION_A_ID,
      expectedVerdictSequence: 0,
      verdict: 'ACCEPTED',
      submissionId: SUBMISSION_ON_TIME_ID,
      verifierParticipationId: ORCH_PARTICIPATION_ID,
      rationale: 'Meets the criteria',
    });
  });

  it('confirms the remaining candidates after a decline, records the decision and shows the new leader in Teams', async () => {
    vi.setSystemTime(T2 + 60_000);
    const accepted = 'ACCEPTED';
    const mission = startedMission({
      candidates: [
        candidateWire(MEMBER_A_PARTICIPATION_ID, MEMBER_A_PROFILE_ID, { effectiveResponse: accepted }),
        candidateWire(MEMBER_B_PARTICIPATION_ID, MEMBER_B_PROFILE_ID, { recordedResponse: 'DECLINED', effectiveResponse: 'DECLINED' }),
      ],
      obligations: [
        obligationWire({ status: 'ACCEPTED', verdictSequence: 1 }),
        obligationWire({ obligationId: OBLIGATION_B_ID, assigneeParticipationId: MEMBER_B_PARTICIPATION_ID, assigneeProfileId: MEMBER_B_PROFILE_ID, status: 'ACCEPTED', verdictSequence: 1 }),
      ],
    });
    const selectedLeadership = leadershipWire({
      state: 'ACTIVE',
      leaderParticipationId: MEMBER_A_PARTICIPATION_ID,
      leaderProfileId: MEMBER_A_PROFILE_ID,
      revision: 2,
      basis: 'MERIT_SELECTED',
    });
    const state: ServerState = {
      leadership: leadershipWire(),
      mission,
      onPost: () => {
        const decided = missionWire({
          state: 'CLOSED',
          closeReason: 'PLAN_DECIDED',
          revision: 2,
          closedAtMs: T2 + 120_000,
          plan: { ...expectRecord(mission.plan, 'plan'), state: 'DECIDED', dispositions: [dispositionWire({ kind: 'DECIDED', meritOutcome: 'SELECTED', selectedParticipationId: MEMBER_A_PARTICIPATION_ID, leadershipRevisionAfter: 2, revalidated: true })] },
        });
        state.mission = decided;
        state.leadership = selectedLeadership;
        return json(missionMutationWire(decided, selectedLeadership));
      },
    };
    const { client, seen } = fakeGateway(state);
    const user = await openMissions(client);

    await user.click(await screen.findByRole('button', { name: '결정 기록' }));
    const dialog = screen.getByRole('alertdialog', { name: '남은 후보 확인' });
    expect(within(dialog).getByTestId('remaining-candidates').textContent).toBe('Sol');
    expect(posts(seen, '/dispositions/evaluate')).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: '확인하고 결정 기록' }));

    expect((await screen.findByTestId('disposition-outcome')).textContent).toContain('Sol이(가) 팀 리더로 선출되었습니다.');
    expect(withIds(posts(seen, '/dispositions/evaluate')[0]?.body, ['requestId', 'dispositionId'])).toEqual({
      requestId: 'id',
      dispositionId: 'id',
      expectedFactRevision: 4,
      expectedLeadershipRevision: 1,
      revalidatedEligibleCandidateIds: [MEMBER_A_PARTICIPATION_ID],
    });

    await user.click(screen.getByRole('tab', { name: '팀' }));
    expect((await screen.findByTestId(`org-team-leadership-${TEAM_ID}`)).textContent).toBe('리더: Sol');
  });

  it('reloads the mission and says it changed when the decision hits a stale fact revision', async () => {
    vi.setSystemTime(T2 + 60_000);
    const mission = startedMission({});
    const { client, seen } = fakeGateway({
      leadership: leadershipWire(),
      mission,
      onPost: () => json({ code: 'STALE_FACT_REVISION', message: 'stale', retryable: false }, 409),
    });
    const user = await openMissions(client);
    await user.click(await screen.findByRole('button', { name: '결정 기록' }));

    expect((await screen.findByRole('alert')).textContent).toContain('그사이 새 작업이나 판정이 기록되었습니다.');
    expect(await screen.findByTestId('mission-changed')).toBeTruthy();
    const afterPost = seen.slice(seen.findIndex((request) => request.method === 'POST') + 1);
    expect(afterPost.map((request) => `${request.method} ${request.path}`)).toEqual([`GET ${P}`, `GET ${M}`]);
    expect(posts(seen, '/dispositions/evaluate')[0]?.body?.revalidatedEligibleCandidateIds).toBeNull();
  });
});

describe('Recorded decision outcomes', () => {
  const ledger = decodeNativeOrganizationLedger(
    ledgerWire({ teams: [organizationTeamWire({ entry: { members: MEMBERS } })] }),
    ORG_ID,
  );
  const entry = ledger.teams[0];
  const noop = (): Promise<void> => Promise.resolve();
  const actions: TeamMissionActions = {
    createMission: noop,
    closeMission: noop,
    publishPlan: noop,
    startPlan: noop,
    recordSubmission: noop,
    recordVerdict: noop,
    recordCandidateResponse: noop,
    recordCandidateEvidence: noop,
    evaluate: noop,
    replan: noop,
  };

  function outcomeText(disposition: Record<string, unknown>): string {
    const mission = decodeOrganizationMissionDetail(
      { mission: startedMission({ dispositions: [disposition] }) },
      { organizationId: ORG_ID, teamId: TEAM_ID },
    );
    if (mission.plan === null || entry === undefined) throw new Error('fixture');
    const view: StartedMissionView = {
      ledger,
      entry,
      mission,
      plan: mission.plan,
      leadership: entry.leadership,
      nameOf: participantNamer(ledger, PROFILES),
      nowMs: T2 + 60_000,
      phase: 'decision',
      editable: true,
      actions,
    };
    const latest = mission.plan.dispositions[0];
    if (latest === undefined) throw new Error('fixture');
    const { container, unmount } = render(<DispositionOutcome disposition={latest} view={view} />);
    const text = container.textContent;
    unmount();
    return text;
  }

  it('renders pending review, hold, selection and an exact tie in plain language', () => {
    const pending = outcomeText(dispositionWire());
    expect(pending).toContain('판정 대기 중');
    expect(pending).toContain('Sol: Ship the parser');
    expect(pending).toContain('Luna: Review the parser');

    const hold = outcomeText(
      dispositionWire({ kind: 'HOLD', meritOutcome: 'HOLD', holdReason: 'TOP_CANDIDATE_NO_RESPONSE', holdCandidateParticipationId: MEMBER_B_PARTICIPATION_ID }),
    );
    expect(hold).toContain('선두 후보 Luna이(가) 아직 응답하지 않았습니다.');
    expect(hold).toContain('Luna의 응답을 기록한 뒤 결정을 다시 기록하세요.');

    const selected = outcomeText(
      dispositionWire({ kind: 'DECIDED', meritOutcome: 'SELECTED', selectedParticipationId: MEMBER_A_PARTICIPATION_ID, leadershipRevisionAfter: 2 }),
    );
    expect(selected).toContain('Sol이(가) 팀 리더로 선출되었습니다.');

    const tie = outcomeText(
      dispositionWire({
        kind: 'DECIDED',
        meritOutcome: 'LEADERLESS',
        leaderlessReason: 'EXACT_TIE',
        tiedCandidateParticipationIds: [MEMBER_A_PARTICIPATION_ID, MEMBER_B_PARTICIPATION_ID],
      }),
    );
    expect(tie).toContain('리더 없음: Sol, Luna이(가) 정확히 동률입니다.');
  });
});
