import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  OrganizationElectionWire,
  OrganizationLeadershipWire,
  OrganizationLedgerSnapshot,
  OrganizationTeamLedgerView,
  WorkCreditScoreSnapshot,
} from '../../src/renderer/api/types';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { CeoDagProgressPanel } from '../../src/renderer/components/center/CeoDagProgressPanel';
import {
  OrganizationModeView,
  type OrganizationModeViewProps,
} from '../../src/renderer/components/center/OrganizationModeView';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import { parseSseEpoch, parseSseSequence, parseWorkspaceId } from '../../src/shared/ids';

const NOW_MS = 1_700_000_000_000;
const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const LOCATION_ID = '22222222-2222-4222-8222-222222222222';
const ACTIVITY_ID = '33333333-3333-4333-8333-333333333333';
const SECOND_ACTIVITY_ID = '44444444-4444-4444-8444-444444444444';
const GOAL_ID = '55555555-5555-4555-8555-555555555555';
const SECOND_GOAL_ID = '66666666-6666-4666-8666-666666666666';
const NODE_ID = '77777777-7777-4777-8777-777777777777';
const REQUEST_ID = '88888888-8888-4888-8888-888888888888';
const TEAM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SECOND_TEAM_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ELECTION_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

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
    return Promise.resolve(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  };
  const client = new GatewayClient({
    baseUrl: 'http://127.0.0.1:7979',
    fetchImpl,
    getAuth: () => ({}),
  });
  return { client, requests: requestPaths };
}

function makeWorkCredits(
  overrides: Partial<WorkCreditScoreSnapshot> = {},
): WorkCreditScoreSnapshot {
  return {
    workspaceId: WORKSPACE_ID,
    teamId: null,
    windowMs: 604_800_000,
    perSubject: [
      {
        kind: 'profile',
        subjectId: 'prof-luna',
        profileId: 'prof-luna',
        sourceParticipantCount: 1,
        totalCredits: 18,
        entryCount: 3,
      },
    ],
    totalCredits: 25,
    subjectArithmeticMean: 12,
    subjectMeanRemainderNumerator: 1,
    meanSubjectCount: 2,
    subjectTotalCredits: 25,
    unattributedCount: 0,
    fulfillmentCompleted: 4,
    fulfillmentEvaluated: 5,
    ...overrides,
  };
}

function makeElection(overrides: Partial<OrganizationElectionWire> = {}): OrganizationElectionWire {
  return {
    electionId: ELECTION_ID,
    state: 'electing',
    ballotDeadlineMs: NOW_MS + 300_000,
    deadlinePassed: false,
    electorateSize: 4,
    castYes: 2,
    castNo: 0,
    castAbstain: 0,
    ...overrides,
  };
}

function makeLeadership(
  overrides: Partial<OrganizationLeadershipWire> = {},
): OrganizationLeadershipWire {
  return {
    workspaceId: WORKSPACE_ID,
    activityId: null,
    teamId: TEAM_ID,
    state: 'active',
    leadershipRevision: 7,
    leaderParticipationId: 'part-luna',
    leaderProfileId: 'prof-luna',
    leaderParticipantId: 'part-luna',
    leaderDisplayName: 'Luna Worker',
    stabilizationUntilMs: null,
    updatedAtMs: NOW_MS,
    currentElection: null,
    ...overrides,
  };
}

function makeTeamEntry(
  overrides: Partial<OrganizationTeamLedgerView> = {},
): OrganizationTeamLedgerView {
  const members = [
    {
      participationId: 'part-luna',
      profileId: 'prof-luna',
      displayName: 'Luna Worker',
      preferredModel: 'gpt-6-luna',
      role: 'WORKER',
      state: 'active',
      revision: 2,
      joinedAtMs: NOW_MS - 5000,
      leftAtMs: null,
    },
    {
      participationId: 'part-sol',
      profileId: 'prof-sol',
      displayName: 'Sol Beta',
      preferredModel: 'gpt-6.2-sol',
      role: 'VERIFIER',
      state: 'active',
      revision: 1,
      joinedAtMs: NOW_MS - 3000,
      leftAtMs: null,
    },
    {
      participationId: 'part-gamma',
      profileId: 'prof-gamma',
      displayName: 'Gamma Worker',
      preferredModel: null,
      role: 'WORKER',
      state: 'active',
      revision: 1,
      joinedAtMs: NOW_MS - 2000,
      leftAtMs: null,
    },
  ];
  return {
    team: {
      teamId: TEAM_ID,
      workspaceId: WORKSPACE_ID,
      name: 'Architecture Guild',
      purpose: 'Keep contracts coherent',
      state: 'active',
      revision: 4,
      createdAtMs: NOW_MS - 10_000,
      updatedAtMs: NOW_MS - 1000,
      formedAtMs: NOW_MS - 9000,
    },
    members,
    activeMembers: members,
    membersTruncated: false,
    leadership: makeLeadership(),
    reviewHistory: {
      entries: [
        {
          requestId: REQUEST_ID,
          electionId: ELECTION_ID,
          createdAtMs: NOW_MS - 500,
          reasonPreview: 'scheduled leadership review',
          phase: 'ballot_open',
        },
      ],
      nextCursor: null,
    },
    workCredits: makeWorkCredits({ teamId: TEAM_ID, totalCredits: 18, fulfillmentCompleted: 3, fulfillmentEvaluated: 4 }),
    ...overrides,
  };
}

function makeLedger(
  overrides: Partial<OrganizationLedgerSnapshot> = {},
): OrganizationLedgerSnapshot {
  return {
    workspaceId: WORKSPACE_ID,
    workspaceCanonical: true,
    teams: [makeTeamEntry()],
    teamsTruncated: false,
    workspaceLeadership: makeLeadership({
      teamId: null,
      state: 'active',
      leadershipRevision: 9,
      leaderParticipationId: 'part-astra',
      leaderProfileId: 'prof-astra',
      leaderParticipantId: 'part-astra',
      leaderDisplayName: 'Astra Orchestrator',
    }),
    workspaceReviewHistory: { entries: [], nextCursor: null },
    workspaceWorkCredits: makeWorkCredits(),
    loadedAtMs: NOW_MS,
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
    workspaceScopeAvailable: true,
    client: createDashboardClient().client,
    realtimeStore: new RealtimeSyncStore(),
    ledger: makeLedger(),
    loading: false,
    error: null,
    profiles: PROFILES,
    onRefresh: vi.fn(),
    onRetireTeam: vi.fn(),
    onFailoverLeadership: vi.fn(),
    onVacateLeadership: vi.fn(),
    ...overrides,
  };
  render(<OrganizationModeView {...props} />);
  return props;
}

describe('OrganizationModeView', () => {
  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('enforces Week-1 Consensus MVP tabs (hides Proposals), cap=12, and honest WorkCredit provenance badge', () => {
    renderView();
    expect(screen.getByText('활성 워크스페이스')).toBeTruthy();
    expect(screen.getByText('heterarchy-page')).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      '조직 계층 및 팀 현황',
      '리더십 · 선출 및 복구',
    ]);
    expect(screen.queryByRole('tab', { name: /안건|Review Council/ })).toBeNull();

    const strip = screen.getByTestId('org-hard-caps-strip');
    expect(within(strip).getByText('팀별 정원 상한 <= 12명 · 단일 Home Team 불변식')).toBeTruthy();
    expect(
      within(strip).getByRole('progressbar', { name: 'Per-Team Member Cap 게이지' }).getAttribute('aria-valuemax'),
    ).toBe('12');

    const workCredit = screen.getByTestId('org-workspace-work-credit');
    expect(within(workCredit).getByTestId('org-workspace-work-credit-provenance-badge').textContent).toBe(
      '에이전트 ID 불일치만 확인됨 (3축 독립성 필터 적용 전)',
    );
    expect(within(workCredit).getByText('25')).toBeTruthy();
    expect(within(workCredit).getByText('12 (+1/2)')).toBeTruthy();
    expect(within(workCredit).getByText('4 / 5')).toBeTruthy();
  });

  it('renders an explicit empty state for non-canonical draft workspaces and session-anchored guidance for empty canonical teams', () => {
    const { rerender } = render(
      <OrganizationModeView
        client={createDashboardClient().client}
        realtimeStore={new RealtimeSyncStore()}
        workspaceName="local-draft"
        workspaceId="local-draft-1"
        workspaceScopeAvailable={false}
        ledger={makeLedger({ workspaceId: 'local-draft-1', workspaceCanonical: false, teams: [], workspaceWorkCredits: null })}
        loading={false}
        error={null}
        profiles={PROFILES}
        onRefresh={vi.fn()}
        onRetireTeam={vi.fn()}
        onFailoverLeadership={vi.fn()}
        onVacateLeadership={vi.fn()}
      />,
    );
    expect(screen.getByText('등록된 워크스페이스를 선택하세요')).toBeTruthy();

    rerender(
      <OrganizationModeView
        client={createDashboardClient().client}
        realtimeStore={new RealtimeSyncStore()}
        workspaceName="heterarchy-page"
        workspaceId={WORKSPACE_ID}
        workspaceScopeAvailable
        ledger={makeLedger({ teams: [] })}
        loading={false}
        error={null}
        profiles={PROFILES}
        onRefresh={vi.fn()}
        onRetireTeam={vi.fn()}
        onFailoverLeadership={vi.fn()}
        onVacateLeadership={vi.fn()}
      />,
    );
    expect(screen.getByText('결성된 조직 팀이 없습니다')).toBeTruthy();
    expect(screen.getByText(/Forge\/Orchestration 에이전트 세션에 고정/)).toBeTruthy();
  });

  it('retires a team with expectedTeamRevision only when ForgeWorkspaceScope is available and surfaces failures', async () => {
    const user = userEvent.setup();
    const onRetireTeam = vi.fn(() => Promise.reject(new Error('revision conflict')));
    const { rerender } = render(
      <OrganizationModeView
        client={createDashboardClient().client}
        realtimeStore={new RealtimeSyncStore()}
        workspaceName="heterarchy-page"
        workspaceId={WORKSPACE_ID}
        workspaceScopeAvailable={false}
        ledger={makeLedger()}
        loading={false}
        error={null}
        profiles={PROFILES}
        onRefresh={vi.fn()}
        onRetireTeam={onRetireTeam}
        onFailoverLeadership={vi.fn()}
        onVacateLeadership={vi.fn()}
      />,
    );
    const disabledRetire = screen.getByRole('button', { name: '팀 해산(Retire) Architecture Guild' });
    expect(disabledRetire.hasAttribute('disabled')).toBe(true);

    rerender(
      <OrganizationModeView
        client={createDashboardClient().client}
        realtimeStore={new RealtimeSyncStore()}
        workspaceName="heterarchy-page"
        workspaceId={WORKSPACE_ID}
        workspaceScopeAvailable
        ledger={makeLedger()}
        loading={false}
        error={null}
        profiles={PROFILES}
        onRefresh={vi.fn()}
        onRetireTeam={onRetireTeam}
        onFailoverLeadership={vi.fn()}
        onVacateLeadership={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: '팀 해산(Retire) Architecture Guild' }));
    expect(onRetireTeam).toHaveBeenCalledWith(TEAM_ID, 4);
    expect((await screen.findByRole('alert')).textContent).toContain('revision conflict');
  });

  it('triggers operator Failover/Vacant CAS transitions based on leadership state and locks during SSE resync', async () => {
    const user = userEvent.setup();
    const onFailoverLeadership = vi.fn();
    const onVacateLeadership = vi.fn();
    const realtimeStore = new RealtimeSyncStore();
    const { rerender } = render(
      <OrganizationModeView
        client={createDashboardClient().client}
        realtimeStore={realtimeStore}
        workspaceName="heterarchy-page"
        workspaceId={WORKSPACE_ID}
        workspaceScopeAvailable
        ledger={makeLedger({
          teams: [
            makeTeamEntry({
              leadership: makeLeadership({ state: 'stabilizing', leadershipRevision: 11, stabilizationUntilMs: NOW_MS + 60_000 }),
            }),
          ],
        })}
        loading={false}
        error={null}
        profiles={PROFILES}
        onRefresh={vi.fn()}
        onRetireTeam={vi.fn()}
        onFailoverLeadership={onFailoverLeadership}
        onVacateLeadership={onVacateLeadership}
      />,
    );

    // Jump directly to team leadership scope via Team card button
    await user.click(screen.getByRole('button', { name: '리더십 관리' }));
    const failoverBtn = await screen.findByTestId('org-leadership-failover-btn');
    expect(failoverBtn.textContent).toContain('Failover 전환');
    expect(screen.queryByTestId('org-leadership-vacate-btn')).toBeNull();
    await user.click(failoverBtn);
    expect(onFailoverLeadership).toHaveBeenCalledWith(TEAM_ID, 11);

    // Transitioned to failover_required -> Vacate button shown, Failover hidden
    rerender(
      <OrganizationModeView
        client={createDashboardClient().client}
        realtimeStore={realtimeStore}
        workspaceName="heterarchy-page"
        workspaceId={WORKSPACE_ID}
        workspaceScopeAvailable
        ledger={makeLedger({
          teams: [
            makeTeamEntry({
              leadership: makeLeadership({ state: 'failover_required', leadershipRevision: 12 }),
            }),
          ],
        })}
        loading={false}
        error={null}
        profiles={PROFILES}
        onRefresh={vi.fn()}
        onRetireTeam={vi.fn()}
        onFailoverLeadership={onFailoverLeadership}
        onVacateLeadership={onVacateLeadership}
      />,
    );
    expect(screen.queryByTestId('org-leadership-failover-btn')).toBeNull();
    const vacateBtn = screen.getByTestId('org-leadership-vacate-btn');
    expect(vacateBtn.textContent).toContain('공석(Vacant) 전환');
    await user.click(vacateBtn);
    expect(onVacateLeadership).toHaveBeenCalledWith(TEAM_ID, 12);

    // SSE resync lock disables operator mutations fail-closed
    act(() => {
      realtimeStore.applySseMessage({
        type: 'resync_required',
        retryMs: null,
        notice: { reason: 'observation_gap', currentEpoch: parseSseEpoch(2), lastDeliveredSequence: parseSseSequence(1) },
      });
    });
    expect(screen.getByTestId('org-leadership-vacate-btn').hasAttribute('disabled')).toBe(true);
  });

  it('renders read-only election countdown + Phase 3 quorum formula without AutoSimulate or manual ballot buttons and cleans up timer', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_MS);
    renderView({
      ledger: makeLedger({
        teams: [
          makeTeamEntry({
            leadership: makeLeadership({
              state: 'electing',
              currentElection: makeElection({ electorateSize: 4, castYes: 0, castNo: 0, castAbstain: 0 }),
            }),
          }),
        ],
      }),
    });
    act(() => {
      screen.getByRole('button', { name: '리더십 관리' }).click();
    });
    const timer = screen.getByRole('timer', { name: '선출 남은 시간' });
    expect(timer.textContent).toBe('05:00');
    expect(screen.getByText('정족수 공식: Team ⌈2E/3⌉ = 3명')).toBeTruthy();
    expect(screen.getByText('가결 하한: Y_min = max(⌊E/2⌋ + 1, 2) = 3표')).toBeTruthy();
    expect(screen.getByText('N=4 현직 리더 투표 특례 적용 가능')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Auto-Simulate|자율 투표/ })).toBeNull();
    expect(screen.queryByLabelText('투표자')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(300_000);
    });
    expect(timer.textContent).toBe('00:00');
    expect(screen.getByText('정족수 미달 만료: INVALIDATED + 30분 재발의 잠금')).toBeTruthy();
    cleanup();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('renders org-hard-caps-strip with deduplicated unique agents, 4/12/12 caps, and zero emojis', () => {
    const secondTeam = makeTeamEntry({
      team: {
        teamId: SECOND_TEAM_ID,
        workspaceId: WORKSPACE_ID,
        name: 'Verification Guild',
        purpose: 'Verify',
        state: 'active',
        revision: 2,
        createdAtMs: NOW_MS - 4000,
        updatedAtMs: NOW_MS - 1000,
        formedAtMs: NOW_MS - 3500,
      },
      activeMembers: [
        ...makeTeamEntry().activeMembers.slice(0, 2),
        {
          participationId: 'part-delta',
          profileId: 'prof-delta',
          displayName: 'Delta Worker',
          preferredModel: 'gpt-6-luna',
          role: 'WORKER',
          state: 'active',
          revision: 1,
          joinedAtMs: NOW_MS - 1000,
          leftAtMs: null,
        },
      ],
    });
    const { container } = render(
      <OrganizationModeView
        client={createDashboardClient().client}
        realtimeStore={new RealtimeSyncStore()}
        workspaceName="heterarchy-page"
        workspaceId={WORKSPACE_ID}
        workspaceScopeAvailable
        ledger={makeLedger({ teams: [makeTeamEntry(), secondTeam] })}
        loading={false}
        error={null}
        profiles={PROFILES}
        onRefresh={vi.fn()}
        onRetireTeam={vi.fn()}
        onFailoverLeadership={vi.fn()}
        onVacateLeadership={vi.fn()}
      />,
    );
    const strip = screen.getByTestId('org-hard-caps-strip');
    expect(within(strip).getByText('Astra Orchestrator')).toBeTruthy();
    expect(within(strip).getByText('2 / 4 팀 (DISABLED/RETIRED 포함 상한 4)')).toBeTruthy();
    // Deduplicates prof-astra + prof-luna, prof-sol, prof-gamma, prof-delta = 5 unique logical agents
    expect(within(strip).getByText('5 / 12 에이전트 (Orchestrator 포함 상한 12)')).toBeTruthy();
    expect(within(strip).getByText('3 / 12명')).toBeTruthy();
    expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(container.textContent)).toBe(false);
  });

  it('renders org-phase14-governance-panel and toggles cleanly', async () => {
    const user = userEvent.setup();
    renderView();
    const panel = screen.getByTestId('org-phase14-governance-panel');
    expect(within(panel).getByText('초기 팀(LEADERLESS) 성과 부트스트랩')).toBeTruthy();
    const toggle = within(panel).getByRole('button', { name: '규약 접기' });
    await user.click(toggle);
    expect(within(panel).getByRole('button', { name: '규약 펼치기' }).getAttribute('aria-expanded')).toBe('false');
    expect(within(panel).queryByText('초기 팀(LEADERLESS) 성과 부트스트랩')).toBeNull();
  });

  it('guides the CEO through the 5-Step Onboarding Flow (1..12 agents) into the CEO Operations Dashboard without mock governance POSTs', async () => {
    const user = userEvent.setup();
    const onCreateProject = vi.fn(() => Promise.resolve());
    const onPickDirectory = vi.fn(() => Promise.resolve('/Users/test/Documents/heterarchy-core'));
    const onLaunchMission = vi.fn();
    const onChangeExcludedModelIds = vi.fn();
    const onChangePermissionLevel = vi.fn();
    const dashboardFixture = createDashboardClient();

    renderView({
      workspaceId: WORKSPACE_ID,
      client: dashboardFixture.client,
      realtimeStore: new RealtimeSyncStore(),
      ledger: makeLedger({ teams: [] }),
      onCreateProject,
      onPickDirectory,
      onLaunchMission,
      onChangeExcludedModelIds,
      onChangePermissionLevel,
    });

    expect(screen.getByTestId('ceo-onboarding-wizard')).toBeTruthy();
    await user.click(screen.getByTestId('onboarding-pick-folder-btn'));
    expect(onPickDirectory).toHaveBeenCalledTimes(1);
    await user.click(screen.getByTestId('onboarding-register-workspace-btn'));
    expect(onCreateProject).toHaveBeenCalledWith({
      displayName: 'heterarchy-core',
      hostPath: '/Users/test/Documents/heterarchy-core',
    });

    await user.click(screen.getByTestId('onboarding-next-step-1'));
    await user.click(screen.getByTestId('onboarding-orch-provider-agy'));
    await user.click(screen.getByTestId('onboarding-orch-model-gemini-4-hydrogen'));
    await user.click(screen.getByTestId('onboarding-orch-effect-extra'));
    await user.click(screen.getByTestId('onboarding-next-step-2'));

    await user.click(screen.getByTestId('onboarding-agent-count-12'));
    expect(screen.getAllByTestId(/^onboarding-agent-slot-row-/)).toHaveLength(12);
    await user.click(screen.getByTestId('exclude-model-chip-gpt-6-luna'));
    expect(onChangeExcludedModelIds).toHaveBeenCalledWith(['gpt-6-luna']);
    await user.click(screen.getByTestId('onboarding-next-step-3'));

    await user.type(screen.getByTestId('onboarding-team-name-input'), 'Executive DAG Unit');
    await user.type(
      screen.getByTestId('onboarding-mission-prompt'),
      '게이트웨이와 프론트엔드의 정산 계약을 검증하고 회귀 테스트를 완수해줘.',
    );
    await user.click(screen.getByTestId('onboarding-mode-dag'));
    await user.click(screen.getByTestId('onboarding-permission-full-access'));
    await user.click(screen.getByTestId('onboarding-full-access-confirm-btn'));
    expect(onChangePermissionLevel).toHaveBeenCalledWith('full-access');

    await user.click(screen.getByTestId('onboarding-launch-mission-btn'));
    expect(onLaunchMission).toHaveBeenCalledWith(
      expect.objectContaining({
        teamName: 'Executive DAG Unit',
        orchestratorModelId: 'gemini-4-hydrogen',
        orchestratorEffect: 'extra',
        agentCount: 12,
        excludedModelIds: ['gpt-6-luna'],
        executionMode: 'dag',
      }),
    );

    const dashboard = await screen.findByTestId('ceo-operations-dashboard');
    expect(within(dashboard).getByTestId('ceo-excluded-models-pill').textContent).toContain('차단 모델 1개');
    const progressResult = await within(dashboard).findByTestId('ceo-dag-progress-result');
    expect(within(progressResult).getByTestId('ceo-dag-source-state').textContent).toContain('CURRENT');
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
    await user.selectOptions(activitySelect, ACTIVITY_ID);
    await screen.findByRole('option', { name: /Read the real DAG/ });
    const goalSelect = screen.getByTestId('ceo-dag-goal-select');
    await user.selectOptions(goalSelect, GOAL_ID);
    const progressResult = await screen.findByTestId('ceo-dag-progress-result');
    expect(within(progressResult).getByTestId('ceo-dag-source-state').textContent).toContain('UNKNOWN');
  });

  it('filters excluded models in TeamBuilderForm and omits fake tenureMinutes/performancePct inputs', async () => {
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
    await user.click(within(dashboard).getByTestId('ceo-toggle-excluded-models-drawer'));
    const drawer = within(dashboard).getByTestId('ceo-excluded-models-drawer');
    await user.click(within(drawer).getByTestId('ceo-runtime-exclude-chip-gpt-6.2-sol'));
    expect(onChangeExcludedModelIds).toHaveBeenCalledWith(['gpt-6.2-sol']);

    await user.click(within(dashboard).getByTestId('ceo-open-manual-team-builder'));
    const builderDialog = screen.getByRole('dialog', { name: '팀 구성 안내 및 로스터 초안' });
    expect(within(builderDialog).getByTestId('team-builder-session-anchor-notice')).toBeTruthy();
    expect(within(builderDialog).queryByRole('checkbox', { name: '멤버 선택 Sol Verifier' })).toBeNull();
    expect(within(builderDialog).queryByText('Retired Ghost')).toBeNull();
    await user.click(within(builderDialog).getByRole('checkbox', { name: '멤버 선택 Luna Worker' }));
    expect(within(builderDialog).queryByLabelText(/근속\(분\)/)).toBeNull();
    expect(within(builderDialog).queryByLabelText(/성과\(%\)/)).toBeNull();
    expect(within(builderDialog).queryByRole('checkbox', { name: /triggerLeaderElection/ })).toBeNull();
  });
});
