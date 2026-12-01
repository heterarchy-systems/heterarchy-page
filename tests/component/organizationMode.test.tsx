import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GovernanceElection,
  GovernanceProposal,
  GovernanceTeam,
  OrganizationGovernanceResponse,
} from '../../src/renderer/api/types';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { CeoDagProgressPanel } from '../../src/renderer/components/center/CeoDagProgressPanel';
import {
  OrganizationModeView,
  type OrganizationModeViewProps,
} from '../../src/renderer/components/center/OrganizationModeView';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';

const NOW_MS = 1_700_000_000_000;
const DIGEST = 'abcdef0123456789ffffeeeeddddcccc';
const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111';
const LOCATION_ID = '22222222-2222-4222-8222-222222222222';
const ACTIVITY_ID = '33333333-3333-4333-8333-333333333333';
const SECOND_ACTIVITY_ID = '44444444-4444-4444-8444-444444444444';
const GOAL_ID = '55555555-5555-4555-8555-555555555555';
const SECOND_GOAL_ID = '66666666-6666-4666-8666-666666666666';
const NODE_ID = '77777777-7777-4777-8777-777777777777';
const REQUEST_ID = '88888888-8888-4888-8888-888888888888';

interface DashboardClientOptions {
  readonly activityCount?: number;
  readonly goalCount?: number;
  readonly dagProgress?: unknown;
}

function createDashboardClient(
  options: DashboardClientOptions = {},
): { readonly client: GatewayClient; readonly requests: readonly string[] } {
  const requestPaths: string[] = [];
  const activityIds = [ACTIVITY_ID, SECOND_ACTIVITY_ID];
  const goalIds = [GOAL_ID, SECOND_GOAL_ID];
  const activityCount = options.activityCount ?? 1;
  const goalCount = options.goalCount ?? 1;
  const scope = {
    workspaceId: WORKSPACE_ID,
    locationId: LOCATION_ID,
    locationRevision: 1,
    workspaceRevision: 2,
    locator: 'v1:location:1:workspace',
    active: true,
    revision: 1,
    generation: 1,
    updatedAtMs: NOW_MS,
    replayed: false,
  };
  const fetchImpl: typeof fetch = (input) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const pathname = new URL(url).pathname;
    requestPaths.push(pathname);
    let payload: unknown;
    if (pathname === '/orchestrations/workspaces/scopes') {
      payload = [scope];
    } else if (pathname === '/forges/activities/list') {
      payload = {
        forge_api: 1,
        request_id: REQUEST_ID,
        ok: true,
        result: {
          scope: {
            workspace_id: WORKSPACE_ID,
            workspace_revision: 2,
            locator: scope.locator,
          },
          activities: activityIds.slice(0, activityCount).map((activityId) => ({
            activity_id: activityId,
            workspace_id: WORKSPACE_ID,
            state: 'open',
            liveness: 'available',
            revision: 1,
            created_at_ms: NOW_MS - 1000,
            updated_at_ms: NOW_MS,
            lease_owner_id: null,
            lease_until_ms: null,
            lease_revision: 1,
          })),
        },
      };
    } else if (pathname.endsWith('/forge/goal-list')) {
      payload = {
        goals: goalIds.slice(0, goalCount).map((goalId, index) => ({
          goalId,
          workspaceId: WORKSPACE_ID,
          revision: 3,
          status: { kind: 'active', reason: null },
          objective: index === 0 ? 'Read the real DAG' : 'Review the real settlement',
          successCriteria: ['Use source state'],
          constraints: [],
          outOfScope: [],
          verificationRequirements: [
            { kind: 'execution_succeeded', description: 'Read the source state' },
          ],
          stopConditions: [],
          createdAtMs: NOW_MS - 2000,
          updatedAtMs: NOW_MS,
        })),
      };
    } else if (pathname.endsWith('/forge/dag-progress')) {
      payload = options.dagProgress ?? {
        workspaceId: WORKSPACE_ID,
        activityId: ACTIVITY_ID,
        goalId: GOAL_ID,
        goalRevision: 3,
        dagRevision: 4,
        revisionId: 'dag-revision-4',
        sourceState: 'current',
        nodes: [
          { nodeId: NODE_ID, title: 'Run validation', nodeRevision: 2, status: 'stopped' },
        ],
        counts: { pending: 0, running: 0, stopped: 1, verified: 0, failed: 0, unknown: 0 },
        canonical: { status: 'pending' },
      };
    } else {
      payload = { error: { code: 'not_found', message: 'Route not found', retryable: false } };
      return Promise.resolve(new Response(JSON.stringify(payload), { status: 404 }));
    }
    return Promise.resolve(new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }));
  };
  const client = new GatewayClient({
    baseUrl: 'http://127.0.0.1:7979',
    fetchImpl,
    getAuth: () => ({}),
  });
  return { client, requests: requestPaths };
}

const TEAM: GovernanceTeam = {
  teamId: 'team-1',
  workspaceId: 'ws-1',
  name: 'Architecture Guild',
  mission: 'Keep contracts coherent',
  autoFormThresholdN: 3,
  orchestrationAgentId: 'astra',
  orchestrationAgentName: 'Astra Orchestrator',
  leaderAgentId: null,
  leaderAgentName: null,
  leaderElectedAtMs: null,
  status: 'forming',
  members: [
    {
      agentId: 'a1',
      displayName: 'Luna Alpha',
      model: 'luna-max',
      role: 'WORKER',
      tenureMinutes: 90,
      performancePct: 55,
      voterEligible: true,
      eligibilityReason: 'tenure>=60m',
    },
    {
      agentId: 'a2',
      displayName: 'Sol Beta',
      model: 'sol-xhigh',
      role: 'VERIFIER',
      tenureMinutes: 12,
      performancePct: 71,
      voterEligible: true,
      eligibilityReason: 'performance>30%',
    },
    {
      agentId: 'a3',
      displayName: 'Rookie Gamma',
      model: 'luna-max',
      role: 'WORKER',
      tenureMinutes: 3,
      performancePct: 10,
      voterEligible: false,
      eligibilityReason: 'tenure<60m and performance<=30%',
    },
  ],
  createdAtMs: NOW_MS - 1000,
  updatedAtMs: NOW_MS - 1000,
};

function makeElection(overrides: Partial<GovernanceElection> = {}): GovernanceElection {
  return {
    electionId: 'el-1',
    teamId: 'team-1',
    teamName: 'Architecture Guild',
    workspaceId: 'ws-1',
    scopeKind: 'team_leader',
    state: 'open',
    openedAtMs: NOW_MS,
    deadlineMs: NOW_MS + 300_000,
    resolvedAtMs: null,
    slaWithin5mMet: null,
    electorateDigestSha256: DIGEST,
    electorateSize: 2,
    quorumRequired: 2,
    candidates: [
      {
        candidateId: 'a1',
        displayName: 'Luna Alpha',
        model: 'luna-max',
        manifesto: 'Steady delivery',
        tenureMinutes: 90,
        performancePct: 55,
        yesVotes: 1,
        noVotes: 0,
        abstainVotes: 0,
      },
      {
        candidateId: 'a2',
        displayName: 'Sol Beta',
        model: 'sol-xhigh',
        manifesto: 'Strict review',
        tenureMinutes: 12,
        performancePct: 71,
        yesVotes: 0,
        noVotes: 0,
        abstainVotes: 0,
      },
    ],
    ballots: [
      {
        ballotId: 'b1',
        voterId: 'a2',
        voterName: 'Sol Beta',
        candidateId: 'a1',
        choice: 'YES',
        rationale: 'reliable',
        castAtMs: NOW_MS + 5000,
      },
    ],
    winnerAgentId: null,
    winnerAgentName: null,
    ...overrides,
  };
}

const PROPOSAL: GovernanceProposal = {
  proposalId: 'pr-1',
  workspaceId: 'ws-1',
  teamId: 'team-1',
  title: 'Adopt SSE resync contract',
  description: 'Re-fetch canonical state on resync_required',
  category: 'architecture',
  state: 'open',
  quorumRequired: 3,
  passCount: 1,
  warnCount: 0,
  blockCount: 2,
  votes: [],
  createdAtMs: NOW_MS,
};

function makeGovernance(
  overrides: Partial<OrganizationGovernanceResponse> = {},
): OrganizationGovernanceResponse {
  return {
    workspaceId: 'ws-1',
    autoFormThresholdN: 4,
    electionSlaMs: 300_000,
    voterTenureThresholdMs: 3_600_000,
    voterPerformanceThresholdPct: 30,
    teams: [TEAM],
    elections: [makeElection()],
    proposals: [PROPOSAL],
    ...overrides,
  };
}

const PROFILES: readonly AgentProfileView[] = [
  {
    profileId: 'prof-astra',
    stableName: 'astra',
    displayName: 'Astra Orchestrator',
    providerFamily: 'chatgpt',
    preferredModel: 'astra-high',
    preferredReasoning: 'high',
    lifecycleState: 'active',
    baseCapabilities: [],
    revision: 1,
  },
  {
    profileId: 'prof-luna',
    stableName: 'luna',
    displayName: 'Luna Worker',
    providerFamily: 'chatgpt',
    preferredModel: null,
    preferredReasoning: null,
    lifecycleState: 'active',
    baseCapabilities: [],
    revision: 2,
  },
  {
    profileId: 'prof-old',
    stableName: 'old',
    displayName: 'Retired Ghost',
    providerFamily: 'chatgpt',
    preferredModel: null,
    preferredReasoning: null,
    lifecycleState: 'RETIRED',
    baseCapabilities: [],
    revision: 3,
  },
];

function renderView(overrides: Partial<OrganizationModeViewProps> = {}): OrganizationModeViewProps {
  const props: OrganizationModeViewProps = {
    workspaceName: 'heterarchy-page',
    workspaceId: WORKSPACE_ID,
    client: createDashboardClient().client,
    realtimeStore: new RealtimeSyncStore(),
    governance: makeGovernance(),
    loading: false,
    error: null,
    profiles: PROFILES,
    onRefresh: vi.fn(),
    onCreateTeam: vi.fn(),
    onDeleteTeam: vi.fn(),
    onStartElection: vi.fn(),
    onCastElectionVote: vi.fn(),
    onAutoSimulate: vi.fn(),
    onCreateProposal: vi.fn(),
    onCastProposalVote: vi.fn(),
    ...overrides,
  };
  render(<OrganizationModeView {...props} />);
  return props;
}

describe('OrganizationModeView', () => {
  beforeEach(() => {
    // jsdom has no viewport scrolling implementation.
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows the policy banner with the governance threshold and three tabs', () => {
    renderView();
    expect(screen.getByText('Active Workspace')).toBeTruthy();
    expect(screen.getByText('heterarchy-page')).toBeTruthy();
    expect(screen.getByText('4명 이상 소집 시 자동 팀 결성 (현재 기준: N = 4)')).toBeTruthy();
    expect(screen.getByText('리더 선출 SLA: 5분 (300초) 이내')).toBeTruthy();
    expect(screen.getByText('투표권 자격: 60분 이상 근속 OR 확정 성과 > 30%')).toBeTruthy();
    expect(screen.getByRole('button', { name: /\+ 새 조직 팀 결성/ })).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      '조직 계층 및 팀 현황',
      '5분 SLA 리더 선출 센터',
      '조직 안건 투표 · Review Council',
    ]);
    expect(screen.getByRole('tab', { name: '조직 계층 및 팀 현황' }).getAttribute('aria-selected')).toBe('true');
  });

  it('falls back to N = 3 and renders an empty state without governance', () => {
    renderView({ governance: null });
    expect(screen.getByText('3명 이상 소집 시 자동 팀 결성 (현재 기준: N = 3)')).toBeTruthy();
    expect(screen.getByText('거버넌스 데이터가 없습니다')).toBeTruthy();
  });

  it('renders an empty teams state', () => {
    renderView({ governance: makeGovernance({ teams: [], elections: [], proposals: [] }) });
    expect(screen.getByText('결성된 조직 팀이 없습니다')).toBeTruthy();
  });

  it('renders the hierarchy tree with tenure, performance and voter eligibility', () => {
    renderView();
    const team = screen.getByRole('article', { name: '팀 Architecture Guild' });
    expect(within(team).getByText('Orchestration Agent (총괄 조율)')).toBeTruthy();
    expect(within(team).getByText('Astra Orchestrator')).toBeTruthy();
    expect(within(team).getByText('Elected Team Leader (선출 리더)')).toBeTruthy();
    expect(within(team).getByText('선출 대기 중')).toBeTruthy();
    expect(within(team).getByText('근속 90분 · 성과 55%')).toBeTruthy();
    expect(within(team).getAllByText('투표권 보유: 60m+ / 성과 >30%')).toHaveLength(2);
    expect(within(team).getByText('투표권 없음: tenure<60m and performance<=30%')).toBeTruthy();
  });

  it('starts a leader election with eligible members and switches to the election tab when none is open', async () => {
    const user = userEvent.setup();
    const props = renderView({ governance: makeGovernance({ elections: [] }) });
    await user.click(screen.getByRole('button', { name: /5분 리더 선출 시작/ }));
    expect(props.onStartElection).toHaveBeenCalledWith('team-1', ['a1', 'a2']);
    expect(
      (await screen.findByRole('tab', { name: '5분 SLA 리더 선출 센터' })).getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('switches directly to the election tab without POSTing when an election is already OPEN', async () => {
    const user = userEvent.setup();
    const props = renderView();
    await user.click(screen.getByRole('button', { name: /진행 중인 5분 리더 선출 보기/ }));
    expect(props.onStartElection).not.toHaveBeenCalled();
    expect(
      (await screen.findByRole('tab', { name: '5분 SLA 리더 선출 센터' })).getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('deletes a team through the callback', async () => {
    const user = userEvent.setup();
    const props = renderView();
    await user.click(screen.getByRole('button', { name: '팀 삭제 Architecture Guild' }));
    expect(props.onDeleteTeam).toHaveBeenCalledWith('team-1');
  });

  it('surfaces callback failures inside the view', async () => {
    const user = userEvent.setup();
    renderView({ onDeleteTeam: vi.fn(() => Promise.reject(new Error('delete exploded'))) });
    await user.click(screen.getByRole('button', { name: '팀 삭제 Architecture Guild' }));
    expect((await screen.findByRole('alert')).textContent).toContain('delete exploded');
  });

  it('creates a team from the Team Builder modal', async () => {
    const user = userEvent.setup();
    const props = renderView();
    await user.click(screen.getByRole('button', { name: /\+ 새 조직 팀 결성/ }));
    const dialog = screen.getByRole('dialog', { name: '새 조직 팀 결성' });
    expect(within(dialog).queryByText('Retired Ghost')).toBeNull();
    await user.type(within(dialog).getByLabelText('팀 이름'), 'Delivery Squad');
    await user.selectOptions(within(dialog).getByLabelText(/오케스트레이션 에이전트/), 'prof-astra');
    await user.click(within(dialog).getByRole('checkbox', { name: '멤버 선택 Luna Worker' }));
    const tenure = within(dialog).getByLabelText('Luna Worker 근속(분)');
    await user.clear(tenure);
    await user.type(tenure, '75');
    await user.selectOptions(within(dialog).getByLabelText('Luna Worker 역할'), 'VERIFIER');
    await user.click(within(dialog).getByRole('checkbox', { name: /triggerLeaderElection/ }));
    await user.click(within(dialog).getByRole('button', { name: '팀 결성' }));
    expect(props.onCreateTeam).toHaveBeenCalledWith({
      name: 'Delivery Squad',
      mission: '',
      autoFormThresholdN: 3,
      orchestrationAgentName: 'Astra Orchestrator',
      memberSpecs: [
        {
          agentId: 'prof-luna',
          displayName: 'Luna Worker',
          model: 'default',
          role: 'VERIFIER',
          tenureMinutes: 75,
          performancePct: 0,
        },
      ],
      triggerLeaderElection: true,
    });
    expect(screen.queryByRole('dialog', { name: '새 조직 팀 결성' })).toBeNull();
  });

  it('ticks the MM:SS countdown every second and cleans up its interval', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_MS);
    renderView();
    act(() => {
      screen.getByRole('tab', { name: '5분 SLA 리더 선출 센터' }).click();
    });
    const timer = screen.getByRole('timer', { name: '선출 남은 시간' });
    expect(timer.textContent).toBe('05:00');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(timer.textContent).toBe('04:59');
    act(() => {
      vi.advanceTimersByTime(59_000);
    });
    expect(timer.textContent).toBe('04:00');
    act(() => {
      vi.advanceTimersByTime(240_000);
    });
    expect(timer.textContent).toBe('00:00');
    expect(screen.getByText('기한 만료 폴백')).toBeTruthy();
    cleanup();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows SLA badge, frozen digest slice, quorum and audit log in the election center', async () => {
    const user = userEvent.setup();
    vi.spyOn(Date, 'now').mockReturnValue(NOW_MS + 1000);
    renderView();
    await user.click(screen.getByRole('tab', { name: '5분 SLA 리더 선출 센터' }));
    expect(screen.getByText('5분 SLA 진행 중')).toBeTruthy();
    expect(screen.getByText(/abcdef0123456789\.\.\./)).toBeTruthy();
    expect(screen.queryByText(new RegExp(DIGEST))).toBeNull();
    const progress = screen.getByRole('progressbar', { name: '정족수 진행률' });
    expect(progress.getAttribute('aria-valuenow')).toBe('1');
    expect(progress.getAttribute('aria-valuemax')).toBe('2');
    const audit = screen.getByRole('region', { name: '투표 감사 로그' });
    expect(within(audit).getByText('Sol Beta')).toBeTruthy();
    expect(within(audit).getByText('reliable')).toBeTruthy();
  });

  it('shows the completed SLA badge and winner for a resolved or ELECTED election', async () => {
    const user = userEvent.setup();
    renderView({
      governance: makeGovernance({
        elections: [
          makeElection({
            state: 'ELECTED',
            slaWithin5mMet: true,
            resolvedAtMs: NOW_MS + 60_000,
            winnerAgentId: 'a1',
            winnerAgentName: 'Luna Alpha',
          }),
        ],
      }),
    });
    await user.click(screen.getByRole('tab', { name: '5분 SLA 리더 선출 센터' }));
    expect(screen.getByText('5분 이내 선출 완료')).toBeTruthy();
    expect(screen.getByText('선출 리더: Luna Alpha')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Luna Alpha YES' }).hasAttribute('disabled')).toBe(true);
  });

  it('casts an election vote as the selected eligible voter and runs auto-simulate', async () => {
    const user = userEvent.setup();
    vi.spyOn(Date, 'now').mockReturnValue(NOW_MS + 1000);
    const props = renderView();
    await user.click(screen.getByRole('tab', { name: '5분 SLA 리더 선출 센터' }));
    const voter = screen.getByLabelText('투표자');
    expect(within(voter).queryByText('Rookie Gamma')).toBeNull();
    await user.selectOptions(voter, 'a2');
    await user.type(screen.getByLabelText('선출 투표 사유'), 'best fit');
    await user.click(screen.getByRole('button', { name: 'Luna Alpha YES' }));
    expect(props.onCastElectionVote).toHaveBeenCalledWith('el-1', {
      voterId: 'a2',
      voterName: 'Sol Beta',
      candidateId: 'a1',
      choice: 'YES',
      rationale: 'best fit',
    });
    await user.click(screen.getByRole('button', { name: 'Sol Beta ABSTAIN' }));
    expect(props.onCastElectionVote).toHaveBeenLastCalledWith(
      'el-1',
      expect.objectContaining({ candidateId: 'a2', choice: 'ABSTAIN' }),
    );
    await user.click(screen.getByRole('button', { name: /에이전트 자율 투표 실행 \(Auto-Simulate Quorum\)/ }));
    expect(props.onAutoSimulate).toHaveBeenCalledWith('el-1');
  });

  it('shows an empty election state when there are no elections', async () => {
    const user = userEvent.setup();
    renderView({ governance: makeGovernance({ elections: [] }) });
    await user.click(screen.getByRole('tab', { name: '5분 SLA 리더 선출 센터' }));
    expect(screen.getByText('진행 중인 리더 선출이 없습니다')).toBeTruthy();
  });

  it('casts proposal verdicts with rationale and shows counts', async () => {
    const user = userEvent.setup();
    const props = renderView();
    await user.click(screen.getByRole('tab', { name: '조직 안건 투표 · Review Council' }));
    const card = screen.getByRole('article', { name: '안건 Adopt SSE resync contract' });
    expect(within(card).getByText('PASS 1')).toBeTruthy();
    expect(within(card).getByText('WARN 0')).toBeTruthy();
    expect(within(card).getByText('BLOCK 2')).toBeTruthy();
    expect(within(card).getByText('상태: open')).toBeTruthy();
    await user.type(within(card).getByLabelText(/안건 투표 사유/), 'contract is sound');
    await user.click(within(card).getByRole('button', { name: 'Adopt SSE resync contract PASS' }));
    expect(props.onCastProposalVote).toHaveBeenCalledWith('pr-1', {
      voterId: 'a1',
      voterName: 'Luna Alpha',
      verdict: 'PASS',
      rationale: 'contract is sound',
    });
    await user.click(within(card).getByRole('button', { name: 'Adopt SSE resync contract BLOCK' }));
    expect(props.onCastProposalVote).toHaveBeenLastCalledWith(
      'pr-1',
      expect.objectContaining({ verdict: 'BLOCK' }),
    );
  });

  it('submits a new proposal', async () => {
    const user = userEvent.setup();
    const props = renderView({ governance: makeGovernance({ proposals: [] }) });
    await user.click(screen.getByRole('tab', { name: '조직 안건 투표 · Review Council' }));
    expect(screen.getByText('상정된 안건이 없습니다')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /\+ 안건 상정/ }));
    const form = screen.getByRole('form', { name: '안건 상정' });
    await user.type(within(form).getByLabelText('안건 제목'), 'Settle weekly');
    await user.type(within(form).getByLabelText('안건 설명'), 'Weekly settlement cadence');
    await user.selectOptions(within(form).getByLabelText('분류'), 'settlement');
    await user.selectOptions(within(form).getByLabelText('대상 팀'), 'team-1');
    const quorum = within(form).getByLabelText(/정족수/);
    await user.clear(quorum);
    await user.type(quorum, '5');
    await user.click(within(form).getByRole('button', { name: '안건 상정' }));
    expect(props.onCreateProposal).toHaveBeenCalledWith({
      teamId: 'team-1',
      title: 'Settle weekly',
      description: 'Weekly settlement cadence',
      category: 'settlement',
      quorumRequired: 5,
    });
  });

  it('forwards refresh and shows the parent error', async () => {
    const user = userEvent.setup();
    const props = renderView({ error: 'gateway unreachable' });
    expect(screen.getByRole('alert').textContent).toContain('gateway unreachable');
    await user.click(screen.getByRole('button', { name: /새로고침/ }));
    expect(props.onRefresh).toHaveBeenCalledTimes(1);
  });

  it('renders org-hard-caps-strip with Orchestrator boundary and 4/12/8 gauges', () => {
    const secondTeam: GovernanceTeam = {
      ...TEAM,
      teamId: 'team-2',
      name: 'Verification Guild',
      members: [
        ...TEAM.members.slice(0, 2),
        {
          agentId: 'a4',
          displayName: 'Delta Worker',
          model: 'luna-max',
          role: 'WORKER',
          tenureMinutes: 65,
          performancePct: 40,
          voterEligible: true,
          eligibilityReason: 'tenure>=60m',
        },
      ],
    };

    const dashboardClient = createDashboardClient();
    const realtimeStore = new RealtimeSyncStore();
    const { rerender, container } = render(
      <OrganizationModeView
        client={dashboardClient.client}
        realtimeStore={realtimeStore}
        workspaceName="heterarchy-page"
        workspaceId={WORKSPACE_ID}
        governance={makeGovernance({ teams: [TEAM, secondTeam] })}
        loading={false}
        error={null}
        profiles={PROFILES}
        onRefresh={vi.fn()}
        onCreateTeam={vi.fn()}
        onDeleteTeam={vi.fn()}
        onStartElection={vi.fn()}
        onCastElectionVote={vi.fn()}
        onAutoSimulate={vi.fn()}
        onCreateProposal={vi.fn()}
        onCastProposalVote={vi.fn()}
      />,
    );

    const strip = screen.getByTestId('org-hard-caps-strip');
    expect(within(strip).getByText('Workspace Orchestrator')).toBeTruthy();
    expect(within(strip).getByText('Team 비소속 · dag.settle 단독 권한')).toBeTruthy();
    expect(within(strip).getByText('Astra Orchestrator')).toBeTruthy();
    expect(within(strip).getByText('2 / 4 팀 (DISABLED/RETIRED 포함 상한 4)')).toBeTruthy();
    // Deduplicates astra + a1, a2, a3, a4 = 5 unique logical agents
    expect(within(strip).getByText('5 / 12 에이전트 (Orchestrator 포함 상한 12)')).toBeTruthy();
    expect(within(strip).getByText('팀별 정원 상한 <= 8명 · 단일 Home Team 불변식')).toBeTruthy();
    expect(within(strip).getByRole('progressbar', { name: 'Workspace Team Cap 게이지' }).getAttribute('aria-valuenow')).toBe('2');
    expect(within(strip).getByRole('progressbar', { name: 'Unique Logical Agent Cap 게이지' }).getAttribute('aria-valuenow')).toBe('5');
    expect(within(strip).getByRole('progressbar', { name: 'Per-Team Member Cap 게이지' }).getAttribute('aria-valuenow')).toBe('3');
    expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(container.textContent)).toBe(false);

    rerender(
      <OrganizationModeView
        client={dashboardClient.client}
        realtimeStore={realtimeStore}
        workspaceName="heterarchy-page"
        workspaceId={WORKSPACE_ID}
        governance={null}
        loading={false}
        error={null}
        profiles={PROFILES}
        onRefresh={vi.fn()}
        onCreateTeam={vi.fn()}
        onDeleteTeam={vi.fn()}
        onStartElection={vi.fn()}
        onCastElectionVote={vi.fn()}
        onAutoSimulate={vi.fn()}
        onCreateProposal={vi.fn()}
        onCastProposalVote={vi.fn()}
      />,
    );

    const emptyStrip = screen.getByTestId('org-hard-caps-strip');
    expect(within(emptyStrip).getByText('0 / 4 팀 (DISABLED/RETIRED 포함 상한 4)')).toBeTruthy();
    expect(within(emptyStrip).getByText('0 / 12 에이전트 (Orchestrator 포함 상한 12)')).toBeTruthy();
  });

  it('renders org-phase14-governance-panel with Phase 1-4 lifecycle and mobility rules and toggles cleanly', async () => {
    const user = userEvent.setup();
    renderView();
    const panel = screen.getByTestId('org-phase14-governance-panel');
    expect(within(panel).getByText('초기 팀(LEADERLESS) 성과 부트스트랩')).toBeTruthy();
    expect(within(panel).getByText(/MissionEvaluation \(T0 < T1 <= T2\)/)).toBeTruthy();
    expect(within(panel).getByText(/WorkCredit 2중 증인/)).toBeTruthy();

    expect(within(panel).getByText(/현직 리더 불신임\(Recall\) & 승계 4단계 파이프라인/)).toBeTruthy();
    expect(within(panel).getByText(/Team ⌈2E\/3⌉ · Workspace ⌈3E\/4⌉ 정족수/)).toBeTruthy();
    expect(within(panel).getByText(/Y_min = max\(⌊E\/2⌋ \+ 1, 2\)/)).toBeTruthy();
    expect(within(panel).getByText(/원소속 N=4 현직 리더 투표 특례/)).toBeTruthy();
    expect(within(panel).getByText(/INVALIDATED \+ 30분 재발의 잠금/)).toBeTruthy();
    expect(within(panel).getByText(/후임 후보 토론\(Statements\)/)).toBeTruthy();
    expect(within(panel).getByText(/WorkRoster 인수인계 & Broker authority\.record 펜싱/)).toBeTruthy();

    expect(within(panel).getByText('인력 증원·전배·TF 파견·자율 퇴장 규약')).toBeTruthy();
    expect(within(panel).getByText(/AgentProfile 유휴 우선 배정 \(60분 쿨다운 · 슬롯 Hold\)/)).toBeTruthy();
    expect(within(panel).getByText(/Orchestrator 승인 \+ 원소속 Leader 동의 \+ 대상 Agent 수락/)).toBeTruthy();
    expect(within(panel).getByText(/3회\/60분 롤링 쿼터 \+ 60분 잠금 · 투표권 0/)).toBeTruthy();
    expect(within(panel).getByText(/DRAINING 완수 후 복귀/)).toBeTruthy();
    expect(within(panel).getByText(/2차 확인 \+ 1회 자체회고 리뷰 후 LEFT/)).toBeTruthy();

    const toggle = within(panel).getByRole('button', { name: '규약 접기' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await user.click(toggle);
    expect(within(panel).getByRole('button', { name: '규약 펼치기' }).getAttribute('aria-expanded')).toBe('false');
    expect(within(panel).queryByText('초기 팀(LEADERLESS) 성과 부트스트랩')).toBeNull();
  });

  it('displays Phase 3 quorum formula, N=4 exception, and INVALIDATED 30m lock hint in ElectionTab', async () => {
    const user = userEvent.setup();
    vi.spyOn(Date, 'now').mockReturnValue(NOW_MS + 350_000);
    renderView({
      governance: makeGovernance({
        elections: [
          makeElection({
            electorateSize: 4,
            quorumRequired: 3,
            ballots: [],
          }),
        ],
      }),
    });
    await user.click(screen.getByRole('tab', { name: '5분 SLA 리더 선출 센터' }));
    expect(screen.getByText('정족수 공식: Team ⌈2E/3⌉ = 3명')).toBeTruthy();
    expect(screen.getByText('가결 하한: Y_min = max(⌊E/2⌋ + 1, 2) = 3표')).toBeTruthy();
    expect(screen.getByText('N=4 현직 리더 투표 특례 적용 가능')).toBeTruthy();
    expect(screen.getByText('정족수 미달 만료: INVALIDATED + 30분 재발의 잠금')).toBeTruthy();
  });

  it('guides the CEO through the 5-Step Progressive Onboarding Flow (1..12 agents, excluded models, Full access purple shield) into the Step 5 CEO Operations Dashboard', async () => {
    const user = userEvent.setup();
    const onCreateProject = vi.fn(() => Promise.resolve());
    const onPickDirectory = vi.fn(() => Promise.resolve('/Users/test/Documents/heterarchy-core'));
    const onLaunchMission = vi.fn();
    const onChangeExcludedModelIds = vi.fn();
    const onChangePermissionLevel = vi.fn();
const dashboardFixture = createDashboardClient();

    const props = renderView({
  workspaceId: WORKSPACE_ID,
  client: dashboardFixture.client,
  realtimeStore: new RealtimeSyncStore(),
      governance: makeGovernance({ teams: [], elections: [], proposals: [] }),
      onCreateProject,
      onPickDirectory,
      onLaunchMission,
      onChangeExcludedModelIds,
      onChangePermissionLevel,
    });

    // Step 1: Workspace Setup ("워크스페이스를 설정해주세요")
    expect(screen.getByTestId('ceo-onboarding-wizard')).toBeTruthy();
    expect(screen.getByText('워크스페이스를 설정해주세요')).toBeTruthy();
    await user.click(screen.getByTestId('onboarding-pick-folder-btn'));
    expect(onPickDirectory).toHaveBeenCalledTimes(1);
    await user.click(screen.getByTestId('onboarding-register-workspace-btn'));
    expect(onCreateProject).toHaveBeenCalledWith({
      displayName: 'heterarchy-core',
      hostPath: '/Users/test/Documents/heterarchy-core',
    });

    await user.click(screen.getByTestId('onboarding-next-step-1'));

    // Step 2: Workspace Orchestrator & Capability-Validated Reasoning Effect
    expect(screen.getByText('워크스페이스 총괄 오케스트레이터를 선택해주세요')).toBeTruthy();
    await user.click(screen.getByTestId('onboarding-orch-provider-agy'));
    await user.click(screen.getByTestId('onboarding-orch-model-gemini-4-hydrogen'));
    expect(screen.queryByTestId('onboarding-orch-effect-ultra')).toBeNull();
    await user.click(screen.getByTestId('onboarding-orch-effect-extra'));
    await user.click(screen.getByTestId('onboarding-next-step-2'));

    // Step 3: Agent Count (1..12) + Excluded Agents/Models ("제외할 Agent 설정")
    expect(screen.getByText('투입할 에이전트 수(1~12명)와 제외할 모델을 설정해주세요')).toBeTruthy();
    await user.click(screen.getByTestId(' onboarding-agent-count-12'.trim()));
    expect(screen.getAllByTestId(/^onboarding-agent-slot-row-/)).toHaveLength(12);

    // Exclude gpt-6-luna and verify it is removed from slot dropdowns and triggers notice
    await user.click(screen.getByTestId('exclude-model-chip-gpt-6-luna'));
    expect(onChangeExcludedModelIds).toHaveBeenCalledWith(['gpt-6-luna']);
    expect(screen.getByTestId('excluded-model-notice')).toBeTruthy();
    const firstSlotModelSelect = screen.getByTestId('onboarding-slot-model-0');
    expect(within(firstSlotModelSelect).queryByText(/GPT-6 Luna/)).toBeNull();

    await user.click(screen.getByTestId('onboarding-next-step-3'));

    // Step 4: Mission Prompt Composer ("어떤 일을 시킬까요?") + Full Access Purple Shield Modal
    expect(screen.getByText('어떤 일을 시킬까요?')).toBeTruthy();
    await user.type(screen.getByTestId('onboarding-team-name-input'), 'Executive Swarm Unit');
    await user.type(
      screen.getByTestId('onboarding-mission-prompt'),
      '게이트웨이와 프론트엔드의 정산 계약을 검증하고 회귀 테스트를 완수해줘.',
    );
    await user.click(screen.getByTestId('onboarding-mode-dag'));

    // Clicking Full access opens the unified Codex & AGY confirmation dialog
    await user.click(screen.getByTestId('onboarding-permission-full-access'));
    const fullAccessModal = screen.getByTestId('onboarding-full-access-modal');
    expect(within(fullAccessModal).getByText('전체 액세스를 켤까요?')).toBeTruthy();
    expect(within(fullAccessModal).getByText(/Full access · Codex & AGY/)).toBeTruthy();
    await user.click(screen.getByTestId('onboarding-full-access-confirm-btn'));
    expect(onChangePermissionLevel).toHaveBeenCalledWith('full-access');

    // Launch Mission -> Auto-shards 12 agents into 8 + 4 teams and transitions to Step 5 CEO Operations Dashboard
    await user.click(screen.getByTestId('onboarding-launch-mission-btn'));
    expect(props.onCreateTeam).toHaveBeenCalledTimes(2);
    expect(onLaunchMission).toHaveBeenCalledWith(
      expect.objectContaining({
        teamName: 'Executive Swarm Unit',
        orchestratorModelId: 'gemini-4-hydrogen',
        orchestratorEffect: 'extra',
        agentCount: 12,
        excludedModelIds: ['gpt-6-luna'],
        executionMode: 'dag',
      }),
    );

    // Step 5: CEO Operations Dashboard ("사용자는 팀을 이끄는 CEO")
    const dashboard = await screen.findByTestId('ceo-operations-dashboard');
    expect(within(dashboard).getByText('사용자는 팀을 이끄는 CEO')).toBeTruthy();
    expect(within(dashboard).getByTestId('ceo-executive-header')).toBeTruthy();
    expect(within(dashboard).getByTestId('ceo-excluded-models-pill').textContent).toContain('차단 모델 1개');
    expect(within(dashboard).queryByTestId('ceo-agent-roster-section')).toBeNull();
    expect(within(dashboard).queryByTestId('ceo-live-stream-inspector')).toBeNull();
    expect(within(dashboard).queryByTestId('ceo-swarm-board-feed')).toBeNull();

    const progressResult = await within(dashboard).findByTestId('ceo-dag-progress-result');
    expect(within(progressResult).getByTestId('ceo-dag-source-state').textContent).toContain('CURRENT');
    expect(within(progressResult).getByTestId('ceo-dag-canonical-status').textContent).toContain('PENDING');
    expect(within(progressResult).getByTestId('ceo-dag-node-list').textContent).toContain('STOPPED');
    expect(dashboardFixture.requests).toContain(
      `/orchestrations/workspaces/${WORKSPACE_ID}/forge/goal-list`,
    );
    expect(dashboardFixture.requests).toContain(
      `/orchestrations/workspaces/${WORKSPACE_ID}/forge/dag-progress`,
    );
  });

  it('requires explicit Activity and Goal choices and preserves an unknown no-DAG source state', async () => {
    const user = userEvent.setup();
    const noDagFixture = createDashboardClient({
      activityCount: 2,
      goalCount: 2,
      dagProgress: {
        workspaceId: WORKSPACE_ID,
        activityId: ACTIVITY_ID,
        goalId: GOAL_ID,
        goalRevision: 3,
        dagRevision: null,
        revisionId: null,
        sourceState: 'unknown',
        nodes: [],
        counts: { pending: 0, running: 0, stopped: 0, verified: 0, failed: 0, unknown: 0 },
        canonical: { status: 'unknown' },
      },
    });
    render(
      <CeoDagProgressPanel
        client={noDagFixture.client}
        realtimeStore={new RealtimeSyncStore()}
        workspaceId={WORKSPACE_ID}
      />,
    );

    const activitySelect = await screen.findByTestId('ceo-dag-activity-select');
    if (!(activitySelect instanceof HTMLSelectElement)) {
      throw new Error('Activity selector did not render a select element');
    }
    expect(activitySelect.value).toBe('');
    expect(noDagFixture.requests.some((requestPath) => requestPath.endsWith('/forge/goal-list'))).toBe(false);
    expect(noDagFixture.requests.some((requestPath) => requestPath.endsWith('/forge/dag-progress'))).toBe(false);

    await user.selectOptions(activitySelect, ACTIVITY_ID);
    await screen.findByRole('option', { name: /Read the real DAG/ });
    const goalSelect = screen.getByTestId('ceo-dag-goal-select');
    if (!(goalSelect instanceof HTMLSelectElement)) {
      throw new Error('Goal selector did not render a select element');
    }
    expect(goalSelect.value).toBe('');
    expect(noDagFixture.requests.some((requestPath) => requestPath.endsWith('/forge/dag-progress'))).toBe(false);

    await user.selectOptions(goalSelect, GOAL_ID);
    const progressResult = await screen.findByTestId('ceo-dag-progress-result');
    expect(within(progressResult).getByTestId('ceo-dag-source-state').textContent).toContain('UNKNOWN');
    expect(within(progressResult).getByTestId('ceo-dag-canonical-status').textContent).toContain('UNKNOWN');
    expect(within(progressResult).getByText('선택한 Goal에 관측된 DAG node가 없습니다.')).toBeTruthy();
    expect(noDagFixture.requests.some((requestPath) => requestPath.endsWith('/forge/dag-progress'))).toBe(true);
  });

  it('supports runtime excluded-model toggling, Full access purple shield confirmation, and excluded-model filtering in TeamBuilderForm from the CEO Operations Dashboard', async () => {
    const user = userEvent.setup();
    const onChangeExcludedModelIds = vi.fn();
    const onChangePermissionLevel = vi.fn();

    renderView({
      profiles: [
        ...PROFILES,
        {
          profileId: 'prof-sol',
          stableName: 'sol',
          displayName: 'Sol Verifier',
          providerFamily: 'openai',
          preferredModel: 'gpt-6.2-sol',
          preferredReasoning: 'xhigh',
          lifecycleState: 'ACTIVE',
          baseCapabilities: ['verify'],
          revision: 1,
        },
      ],
      onChangeExcludedModelIds,
      onChangePermissionLevel,
    });

    const dashboard = screen.getByTestId('ceo-operations-dashboard');

    // Runtime Excluded Models drawer toggle & chip click
    await user.click(within(dashboard).getByTestId('ceo-toggle-excluded-models-drawer'));
    const drawer = within(dashboard).getByTestId('ceo-excluded-models-drawer');
    await user.click(within(drawer).getByTestId('ceo-runtime-exclude-chip-gpt-6.2-sol'));
    expect(onChangeExcludedModelIds).toHaveBeenCalledWith(['gpt-6.2-sol']);

    // Runtime Full access switch opens confirmation dialog
    await user.click(within(dashboard).getByTestId('ceo-permission-switch-full-access'));
    const dialog = screen.getByRole('dialog', { name: '전체 액세스를 켤까요?' });
    expect(within(dialog).getByText(/Codex 및 Antigravity 에이전트 모두에게 동일하게 Full access/)).toBeTruthy();
    await user.click(within(dialog).getByTestId('ceo-confirm-full-access-btn'));
    expect(onChangePermissionLevel).toHaveBeenCalledWith('full-access');

    // Open manual Team Builder modal and verify excluded model (gpt-6.2-sol -> Sol Verifier) is filtered out
    await user.click(within(dashboard).getByTestId('ceo-open-manual-team-builder'));
    const builderDialog = screen.getByRole('dialog', { name: '새 조직 팀 결성' });
    expect(within(builderDialog).queryByRole('checkbox', { name: '멤버 선택 Sol Verifier' })).toBeNull();
    expect(within(builderDialog).getByRole('checkbox', { name: '멤버 선택 Luna Worker' })).toBeTruthy();
  });
});
