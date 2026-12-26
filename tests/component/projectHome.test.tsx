import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectRunsView } from '../../src/renderer/components/executions/ProjectRunsView';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { i18n } from '../../src/renderer/i18n';
import { parseWorkspaceId } from '../../src/shared/ids';
import { rememberSelectedProject } from '../fixtures/consoleProject';
import {
  ORCH_PARTICIPATION_ID,
  ORCH_PROFILE_ID,
  ORG_ID,
  PROJECT_ID,
  PROJECT_WORKSPACE_ID,
  TEAM_ID,
  capacityWire,
  ledgerWire,
  memberWire,
  organizationTeamWire,
  projectOrganizationWire,
} from '../fixtures/nativeOrganizationWire';
import { TEAM_2_ID } from '../fixtures/orchestratorGovernanceWire';
import { missionListWire, summaryWire } from '../fixtures/organizationMissionWire';

type Wire = Record<string, unknown>;

const ADOPTED_PROJECT = {
  project_id: PROJECT_ID,
  workspace_id: PROJECT_WORKSPACE_ID,
  display_name: 'adopted-repo',
  host_path: '/tmp/adopted-repo',
  created_at_ms: 1_000,
  updated_at_ms: 2_000,
};

const DISMISSED_RUN_ID = '99999999-9999-4999-8999-999999999999';
const RETIRED_TEAM_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function dagRunWire(dagRunId: string, state: string, title: string, updatedAtMs: number): Wire {
  return {
    dagRunId,
    workspaceId: PROJECT_WORKSPACE_ID,
    title,
    state,
    maxMembers: 4,
    maxSpawnDepth: 1,
    maxTotalTurns: 12,
    totalTurnsUsed: 3,
    requiredVerifierQuorum: 1,
    baselineCommitOid: '0'.repeat(40),
    baselineTreeBlake3Hex: '1'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: 1,
    createdAtMs: 10_000,
    updatedAtMs,
    replayed: false,
    teamId: TEAM_ID,
    organizationId: ORG_ID,
  };
}

function emptyDagRunUsageWire(workspaceId: string, dagRunId: string): Wire {
  const total = { total: null, receiptCount: 0 };
  return {
    workspaceId,
    dagRunId,
    snapshotCount: 0,
    scannedSnapshotCount: 0,
    unavailableSnapshotCount: 0,
    usageReceiptCount: 0,
    receipts: [],
    totals: { inputTokens: total, cachedInputTokens: total, outputTokens: total },
    currentContextUsage: null,
  };
}

function orchestratorPendingGovWire(): Wire {
  return {
    organizationId: ORG_ID,
    orchestrator: {
      actor: { participationId: ORCH_PARTICIPATION_ID, profileId: ORCH_PROFILE_ID, displayName: 'Astra' },
      seatRevision: 1,
      seatedAtMs: 1_000,
      standing: 'REPLACEMENT_PENDING',
      retention: null,
      verifierMistakes: 0,
      verifierBaselineMs: 0,
    },
    policy: { leaderCount: 1, countedLeaderCount: 1, votePossible: false, requiredQuorum: null, minimumYes: null, opinionsWindowMs: 1_000, ballotsWindowMs: 1_000, verifierMistakesBeforeReplacement: 2, failedRoundsBeforeOwner: 3, successorPolicy: { minAccepted: 5, minHighDifficultyAccepted: 2, highDifficultyStars: 4, minRatePercent: 30, maxStars: 5, minMembersForLeader: 3 } },
    leaders: [],
    pendingSignals: [],
    replacement: {
      replacementId: '11111111-1111-4111-8111-111111111111',
      seatRevision: 1,
      state: 'PENDING',
      causeKind: 'MOTION',
      causeId: '22222222-2222-4222-8222-222222222222',
      failedRounds: 1,
      openedAtMs: 25_000,
      closedAtMs: null,
      closedBy: null,
    },
    motion: null,
    selection: null,
    ownerDecision: null,
    history: { seats: [], motions: [], selections: [], decisions: [] },
  };
}

function emptyTeamGovWire(teamId: string): Wire {
  return {
    teamId,
    leadership: { state: 'LEADERLESS', basis: 'CREATED', leaderParticipationId: null, leaderProfileId: null, revision: 1, updatedAtMs: 1_000 },
    governance: {
      openMotion: null,
      recallLockedUntilMs: null,
      openSelection: null,
      ownerDecision: null,
      ownerReview: null,
      pendingSignals: [],
      successorStanding: 'NOT_APPLICABLE',
      successorWaiting: null,
      successorPolicy: { minAccepted: 5, minHighDifficultyAccepted: 2, highDifficultyStars: 4, minRatePercent: 30, maxStars: 5, minMembersForLeader: 3 },
    },
    motions: [],
    selections: [],
  };
}

function isRecord(value: unknown): value is Wire {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

describe('ProjectHomeView boundary contracts', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await i18n.changeLanguage('ko');
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
  });

  it('selects an adopted project from the launcher, submits on home with project.workspaceId + forceNewThread -> thread, renders dismissed active run, replacement, "외 3건", and active-only team counts', async () => {
    rememberSelectedProject(PROJECT_ID);
    const seen: { method: string; path: string; body: unknown }[] = [];
    let folderStatus = 'UNCERTAIN';
    const thirtyTwoMissions = Array.from({ length: 32 }, (_, idx) =>
      summaryWire({ missionId: `00000000-0000-4000-8000-${String(idx).padStart(12, '0')}`, purpose: `Mission ${String(idx)}` }),
    );

    const ledgerWithRetired = ledgerWire({
      capacity: capacityWire({ teamsUsed: 3 }),
      teams: [
        organizationTeamWire({
          team: { teamId: TEAM_ID, organizationId: ORG_ID, name: 'Team Led', purpose: 'Core', state: 'active', revision: 1, createdAtMs: 1_000, updatedAtMs: 1_000 },
          entry: {
            members: [memberWire('4e4e4e4e-4e4e-4e4e-8e4e-4e4e4e4e4e4e', '6a6a6a6a-6a6a-4a6a-8a6a-6a6a6a6a6a6a', 'Sol', 'Lead')],
            leadership: { state: 'ACTIVE', basis: 'MERIT_SELECTED', leaderParticipationId: '6a6a6a6a-6a6a-4a6a-8a6a-6a6a6a6a6a6a', leaderProfileId: '4e4e4e4e-4e4e-4e4e-8e4e-4e4e4e4e4e4e', revision: 2, updatedAtMs: 1_000 },
          },
        }),
        organizationTeamWire({
          team: { teamId: TEAM_2_ID, organizationId: ORG_ID, name: 'Team Small', purpose: 'Support', state: 'active', revision: 1, createdAtMs: 1_000, updatedAtMs: 1_000 },
          entry: {
            members: [memberWire('5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f', '7b7b7b7b-7b7b-4b7b-8b7b-7b7b7b7b7b7b', 'Luna', 'Dev')],
            leadership: { state: 'LEADERLESS', basis: 'CREATED', leaderParticipationId: null, leaderProfileId: null, revision: 1, updatedAtMs: 1_000 },
          },
        }),
        organizationTeamWire({
          team: { teamId: RETIRED_TEAM_ID, organizationId: ORG_ID, name: 'Team Retired', purpose: 'Old', state: 'retired', revision: 2, createdAtMs: 1_000, updatedAtMs: 2_000 },
        }),
      ],
    });

    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const method = init?.method ?? 'GET';
        const path = new URL(url).pathname;
        const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
        seen.push({ method, path, body });

        if (path === '/healthz') return Promise.resolve(json({ status: 'alive', request_id: 'req-hz' }));
        if (path === '/diagnostics/console/projects') return Promise.resolve(json({ projects: [ADOPTED_PROJECT] }));
        if (path === '/diagnostics/console/schedules') return Promise.resolve(json({ schedules: [] }));
        if (path === '/diagnostics/console/profiles') return Promise.resolve(json({ profiles: [] }));
        if (path === '/diagnostics/console/settings') return Promise.resolve(json({ cli_settings: {} }));
        if (path === '/diagnostics/console/item-metadata') {
          return Promise.resolve(
            json({
              items: [
                {
                  item_kind: 'dag',
                  item_id: DISMISSED_RUN_ID,
                  workspace_id: PROJECT_WORKSPACE_ID,
                  custom_title: null,
                  is_favorite: false,
                  updated_at_ms: 9_000,
                  parent_item_id: null,
                  execution_mode: null,
                },
              ],
            }),
          );
        }
        if (path === '/diagnostics/console/workspaces') return Promise.resolve(json({ workspaces: [] }));
        if (path === '/diagnostics/console/locations') return Promise.resolve(json({ locations: [] }));
        if (path === '/diagnostics/console/scopes') return Promise.resolve(json({ scopes: [] }));
        if (path === '/orchestrations/owner-decisions') {
          return Promise.resolve(
            json({
              totalCount: 0,
              byProject: [{ projectId: PROJECT_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 0, scheduleAttentionCount: 2 }],
              decisions: [],
              dagRunEscalations: [],
              scheduleCircuits: [],
            }),
          );
        }
        if (path === '/diagnostics/console/projects/scope-intents') {
          return Promise.resolve(json({
            corrupted_count: 0,
            items: [{
              project_id: PROJECT_ID, project_exists: true, workspace_id: PROJECT_WORKSPACE_ID, delete_requested: false,
              status: folderStatus,
              updated_at_ms: 10000, uncertain_reason: folderStatus === 'UNCERTAIN' ? 'forge_upstream_error' : null,
            }],
          }));
        }
        if (path === '/forges/locations/list' || path === '/forges/workspaces/scope-snapshot') {
          // Forge already holds this project's workspace.
          const entry = path.includes('/locations/')
            ? { location_id: PROJECT_WORKSPACE_ID, display_name: 'root', revision: 1, state: 'enabled' }
            : { workspace_id: PROJECT_WORKSPACE_ID, display_name: 'adopted-repo', workspace_revision: 1, locator: 'adopted-repo' };
          return Promise.resolve(json({ forge_api: 1, request_id: PROJECT_ID, ok: true, result: { entries: [entry] } }));
        }
        if (path === `/diagnostics/console/projects/${PROJECT_ID}/ensure-scope`) {
          folderStatus = 'CONFIRMED';
          return Promise.resolve(json({
            projectId: PROJECT_ID, workspaceId: PROJECT_WORKSPACE_ID, displayName: 'adopted-repo', hostPath: '/tmp/adopted-repo',
            locationId: PROJECT_WORKSPACE_ID, locationRevision: 1, workspaceRevision: 1, locator: 'adopted-repo',
          }));
        }
        if (path === `/orchestrations/workspaces/${PROJECT_WORKSPACE_ID}/dag-runs`) {
          return Promise.resolve(json({ runs: [dagRunWire(DISMISSED_RUN_ID, 'ACTIVE', 'Dismissed Live Run', 20_000)] }));
        }
        if (path === `/orchestrations/workspaces/${PROJECT_WORKSPACE_ID}/dag-runs/${DISMISSED_RUN_ID}`) {
          return Promise.resolve(json({ run: dagRunWire(DISMISSED_RUN_ID, 'ACTIVE', 'Dismissed Live Run', 20_000), members: [], verificationPanel: null, verdicts: [], acceptanceCriteria: [] }));
        }
        if (path === `/orchestrations/workspaces/${PROJECT_WORKSPACE_ID}/dag-runs/${DISMISSED_RUN_ID}/events`) {
          return Promise.resolve(json({ events: [], nextAfterSeq: null, hasMore: false }));
        }
        if (path === `/orchestrations/projects/${PROJECT_ID}/organization`) {
          return Promise.resolve(
            json({
              ...projectOrganizationWire(),
              activity: { runningRuns: 1, openMissions: 35, openGovernance: 1, dispatchedTurns: 0 },
            }),
          );
        }
        if (path === `/orchestrations/organizations/${ORG_ID}/ledger`) return Promise.resolve(json(ledgerWithRetired));
        if (path === `/orchestrations/organizations/${ORG_ID}/governance`) return Promise.resolve(json(orchestratorPendingGovWire()));
        if (path === `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_ID}/missions`) {
          return Promise.resolve(json(missionListWire(thirtyTwoMissions)));
        }
        if (path === `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_2_ID}/missions`) {
          return Promise.resolve(json({ ...missionListWire([]), teamId: TEAM_2_ID }));
        }
        if (path.endsWith('/governance') && path.includes('/teams/')) {
          const teamId = path.split('/').at(-2) ?? TEAM_ID;
          return Promise.resolve(json(emptyTeamGovWire(teamId)));
        }
        if (path === '/diagnostics/console/chat' && method === 'POST') {
          return Promise.resolve(
            json({
              reply: 'Started',
              session_id: 'sess-1',
              execution_mode: 'chat',
            }),
          );
        }
        return Promise.resolve(new Response('{}', { status: 404 }));
      },
    });

    render(<App client={client} />);

    const user = userEvent.setup();
    await user.click(await screen.findByTestId(`open-workspace-${PROJECT_ID}`));
    const homeView = await screen.findByTestId('project-home-view');
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    expect(within(nav).getByRole('button', { name: '홈' }).getAttribute('aria-current')).toBe('page');

    // Dismissed active DagRun STILL appears in Home Ongoing, PENDING replacement shows, and exact "외 3건" fallback renders.
    expect(await within(homeView).findByTestId(`home-active-run-${DISMISSED_RUN_ID}`)).toBeTruthy();
    expect(await within(homeView).findByTestId('home-open-gov-orchestratorReplacement')).toBeTruthy();
    expect((await within(homeView).findByTestId('home-missions-more')).textContent).toBe('외 3건');

    // Organization summary shows active-only teams (2, NOT 3 from capacity) and neutral leaderless label (1).
    expect(within(homeView).getByTestId('home-org-summary').textContent).toContain('팀 2개');
    expect(within(homeView).getByTestId('home-org-leaderless').textContent).toContain('오케스트레이터 직접 담당 1개');
    // G6 scheduleAttentionCount > 0 with no named schedules renders clean count-only copy (no dangling "외 N건").
    expect(within(homeView).getByTestId('home-schedule-attention').textContent).toBe('확인이 필요한 예약: 2건');

    const folder = within(homeView).getByTestId('home-folder-card');
    expect(await within(folder).findByText(i18n.t('launcher.forgeIssue'))).toBeTruthy();
    await user.click(within(folder).getByRole('button', { name: i18n.t('launcher.reconnect') }));
    await waitFor(() => { expect(within(folder).queryByRole('status')).toBeNull(); });
    expect(seen.filter((entry) => entry.path.endsWith('/ensure-scope'))).toEqual([
      { method: 'POST', path: `/diagnostics/console/projects/${PROJECT_ID}/ensure-scope`, body: undefined },
    ]);

    // Submitting from IsolatedFloatingComposer on Home sends project.workspaceId (NOT project.projectId) and switches to 'thread'.
    const input = screen.getByLabelText('프롬프트 입력');
    await user.type(input, 'Check adopted workspace');
    await user.click(screen.getByRole('button', { name: '보내기' }));

    await waitFor(() => {
      const chatPost = seen.find((r) => r.path === '/diagnostics/console/chat' && r.method === 'POST');
      expect(chatPost).toBeDefined();
      const body = isRecord(chatPost?.body) ? chatPost.body : {};
      expect(body.workspace_id).toBe(PROJECT_WORKSPACE_ID);
      expect(within(nav).getByRole('button', { name: '대화' }).getAttribute('aria-current')).toBe('page');
    });

    // Returning to Home and clicking a sidebar-dismissed active DagRun inspects that exact run directly.
    await user.click(within(nav).getByRole('button', { name: '홈' }));
    const returnedHome = await screen.findByTestId('project-home-view');
    await user.click(await within(returnedHome).findByTestId(`home-active-run-${DISMISSED_RUN_ID}`));
    await waitFor(() => {
      expect(
        seen.some(
          (r) =>
            r.method === 'GET' &&
            r.path === `/orchestrations/workspaces/${PROJECT_WORKSPACE_ID}/dag-runs/${DISMISSED_RUN_ID}`,
        ),
      ).toBe(true);
    });
  });

  it('reports a scoped terminal inspection to the workspace snapshot owner', async () => {
    const workspaceId = parseWorkspaceId(PROJECT_WORKSPACE_ID);
    const runId = DISMISSED_RUN_ID;
    const activeRun = dagRunWire(runId, 'ACTIVE', 'Terminal owner task', 20_000);
    const terminalRun = { ...dagRunWire(runId, 'ABORTED', 'Terminal owner task', 30_000), revision: 2 };
    const root = `/orchestrations/workspaces/${workspaceId}/dag-runs`;
    const project = {
      projectId: parseWorkspaceId(PROJECT_ID),
      workspaceId,
      displayName: 'alpha',
      hostPath: '/tmp/alpha',
      createdAtMs: 1,
      updatedAtMs: 1,
    };
    const onTerminalRunObserved = vi.fn();
    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        if (url.pathname === root) return Promise.resolve(json({ runs: [activeRun] }));
        if (url.pathname === `${root}/${runId}`) {
          return Promise.resolve(json({
            run: terminalRun,
            members: [],
            verificationPanel: null,
            verdicts: [],
            acceptanceCriteria: [],
          }));
        }
        if (url.pathname === `${root}/${runId}/events`) {
          return Promise.resolve(json({ events: [], nextAfterSeq: null, hasMore: false }));
        }
        if (url.pathname === `${root}/${runId}/usage`) {
          return Promise.resolve(json(emptyDagRunUsageWire(workspaceId, runId)));
        }
        if (url.pathname === `/diagnostics/console/workspaces/${workspaceId}/dag-runs/${runId}/convergence`) {
          return Promise.resolve(json({ workspaceId, dagRunId: runId, convergenceLoop: null, rounds: [], promptReceipts: [] }));
        }
        return Promise.resolve(json({}, 404));
      },
    });

    render(
      <ProjectRunsView
        client={client}
        project={project}
        online
        selectedRunId={runId}
        onTerminalRunObserved={onTerminalRunObserved}
      />,
    );

    await waitFor(() => { expect(onTerminalRunObserved).toHaveBeenCalledTimes(1); });
    expect(onTerminalRunObserved).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId, dagRunId: runId, state: 'ABORTED' }),
    );
  });

  it('rejects foreign runs and late inspection/event data after a workspace change', async () => {
    let deliver: (response: Response) => void = () => { throw new Error('No event request'); };
    let deliverInspection: (response: Response) => void = () => { throw new Error('No inspection request'); };
    const response = new Promise<Response>((resolve) => { deliver = resolve; });
    const inspectionResponse = new Promise<Response>((resolve) => { deliverInspection = resolve; });
    const project = { projectId: parseWorkspaceId(PROJECT_ID), workspaceId: parseWorkspaceId(PROJECT_WORKSPACE_ID),
      displayName: 'alpha', hostPath: '/tmp/alpha', createdAtMs: 1, updatedAtMs: 1 };
    const run = dagRunWire(DISMISSED_RUN_ID, 'ACTIVE', 'Alpha run', 20_000);
    let signal: AbortSignal | null | undefined;
    let inspectionSignal: AbortSignal | null | undefined;
    const onTerminalRunObserved = vi.fn();
    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.includes('/events')) {
          signal = init?.signal;
          return response;
        }
        if (url.endsWith(`/${DISMISSED_RUN_ID}`)) {
          inspectionSignal = init?.signal;
          return inspectionResponse;
        }
        return Promise.resolve(json({ runs: [run] }));
      },
    });
    const view = (p: typeof project) => (
      <ProjectRunsView
        client={client}
        project={p}
        online
        onTerminalRunObserved={onTerminalRunObserved}
      />
    );
    const ui = render(view(project));
    await waitFor(() => {
      expect(signal?.aborted).toBe(false);
      expect(inspectionSignal?.aborted).toBe(false);
    });
    expect(screen.getByRole('heading', { name: 'Alpha run' })).toBeTruthy();
    ui.rerender(view({ ...project, workspaceId: parseWorkspaceId(RETIRED_TEAM_ID) }));
    await screen.findByRole('alert');
    await act(async () => {
      deliver(json({ events: [], nextAfterSeq: null, hasMore: false }));
      deliverInspection(json({
        run: { ...run, state: 'ABORTED', updatedAtMs: 30_000 },
        members: [],
        verificationPanel: null,
        verdicts: [],
        acceptanceCriteria: [],
      }));
      await Promise.all([response, inspectionResponse]);
    });
    expect(signal?.aborted).toBe(true);
    expect(inspectionSignal?.aborted).toBe(true);
    expect(screen.queryByText('Alpha run')).toBeNull();
    expect(onTerminalRunObserved).not.toHaveBeenCalled();
  });

  it('follows the event cursor once per page, auto-hydrates inspection, and fails closed on mismatched workspaceId', async () => {
    const user = userEvent.setup();
    const workspaceId = parseWorkspaceId(PROJECT_WORKSPACE_ID);
    const run = dagRunWire(DISMISSED_RUN_ID, 'SETTLED', 'Release check', 33_000);
    const event = (seq: number): Wire => ({
      eventId: seq === 1 ? ORG_ID : TEAM_ID, workspaceId, dagRunId: DISMISSED_RUN_ID, seq,
      authorKind: 'SYSTEM', authorMemberId: null, authorName: 'Runner', authorEpoch: null,
      body: `event-${String(seq)}`, createdAtMs: 1000 * seq,
    });
    const requested: string[] = [];
    const client = new GatewayClient({ baseUrl: 'https://gateway.test', fetchImpl: (input) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      const root = `/orchestrations/workspaces/${workspaceId}/dag-runs`;
      if (url.pathname === root) return Promise.resolve(json({ runs: [run] }));
      if (url.pathname === `${root}/${DISMISSED_RUN_ID}/events`) {
        return Promise.resolve(json(url.searchParams.get('afterSeq') === '1'
          ? { events: [event(1), event(2)], nextAfterSeq: null, hasMore: false }
          : { events: [event(1)], nextAfterSeq: 1, hasMore: true }));
      }
      if (url.pathname === `${root}/${DISMISSED_RUN_ID}/usage`) {
        return Promise.resolve(json(emptyDagRunUsageWire(workspaceId, DISMISSED_RUN_ID)));
      }
      if (url.pathname === `${root}/${DISMISSED_RUN_ID}`) {
        requested.push(url.pathname);
        return Promise.resolve(json({
          run: { ...run, workspaceId: PROJECT_ID }, members: [], verificationPanel: null, verdicts: [], acceptanceCriteria: [],
        }));
      }
      return Promise.resolve(json({}, 404));
    } });
    render(<App client={client} initialCenterView="home" skipInitialFetch
      initialProject={{ projectId: parseWorkspaceId(PROJECT_ID), workspaceId, displayName: 'alpha', hostPath: '/tmp/alpha', createdAtMs: 1, updatedAtMs: 1 }} />);
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    await user.click(within(nav).getByRole('button', { name: '실행' }));
    const list = await screen.findByTestId('project-runs');
    expect(await within(list).findByText('event-2')).toBeTruthy();
    expect(within(list).getAllByText('event-1')).toHaveLength(1);
    expect(within(list).queryByRole('button', { name: /DAG 열기|Open DAG/ })).toBeNull();
    const alert = await within(list).findByRole('alert');
    expect(alert.textContent).toContain(i18n.t('executions.error'));
    expect(within(list).queryByText(i18n.t('executions.runUsage.error'))).toBeNull();
    expect(requested).toHaveLength(1);
    expect(screen.getByTestId('project-runs')).toBe(list);
  });

  it('never renders create-organization CTA when G1 fails on Home', async () => {
    rememberSelectedProject(PROJECT_ID);
    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        if (path === '/healthz') return Promise.resolve(json({ status: 'alive', request_id: 'req-hz' }));
        if (path === '/diagnostics/console/projects') return Promise.resolve(json({ projects: [ADOPTED_PROJECT] }));
        if (path === '/diagnostics/console/schedules') return Promise.resolve(json({ schedules: [] }));
        if (path === `/orchestrations/projects/${PROJECT_ID}/organization`) {
          return Promise.resolve(json({ code: 'ORCHESTRATION_UNAVAILABLE', message: 'down', retryable: true }, 503));
        }
        if (path === '/orchestrations/owner-decisions') {
          return Promise.resolve(json({ totalCount: 0, byProject: [], decisions: [], dagRunEscalations: [], scheduleCircuits: [] }));
        }
        return Promise.resolve(new Response('{}', { status: 404 }));
      },
    });

    render(<App client={client} />);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId(`open-workspace-${PROJECT_ID}`));
    const home = await screen.findByTestId('project-home-view');
    expect(await within(home).findByTestId('home-org-failed')).toBeTruthy();
    expect(within(home).queryByTestId('home-org-create-cta')).toBeNull();

    // Expanding Recently Finished while G1 failed must show failure + retry, never empty state.
    await user.click(within(home).getByTestId('home-recent-toggle'));
    const recent = within(home).getByTestId('home-recent-section');
    expect(await within(recent).findByRole('alert')).toBeTruthy();
    expect(within(recent).queryByText('최근 끝난 작업이 없습니다.')).toBeNull();
  });

  it('pauses 15s and 30s Home pollers when document is hidden and fires immediately on return to visible', async () => {
    vi.useFakeTimers();
    let visibility: DocumentVisibilityState = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });

    let g6Calls = 0;
    let g1Calls = 0;
    let scheduleCalls = 0;
    let missionCalls = 0;
    let govCalls = 0;

    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        if (path === '/healthz') return Promise.resolve(json({ status: 'alive', request_id: 'req-hz' }));
        if (path === '/diagnostics/console/projects') return Promise.resolve(json({ projects: [ADOPTED_PROJECT] }));
        if (path === '/diagnostics/console/schedules') {
          scheduleCalls += 1;
          return Promise.resolve(json({ schedules: [] }));
        }
        if (path === '/orchestrations/owner-decisions') {
          g6Calls += 1;
          return Promise.resolve(json({ totalCount: 0, byProject: [], decisions: [], dagRunEscalations: [], scheduleCircuits: [] }));
        }
        if (path === `/orchestrations/projects/${PROJECT_ID}/organization`) {
          g1Calls += 1;
          return Promise.resolve(
            json({
              ...projectOrganizationWire(),
              activity: { runningRuns: 0, openMissions: 1, openGovernance: 1, dispatchedTurns: 0 },
            }),
          );
        }
        if (path === `/orchestrations/organizations/${ORG_ID}/ledger`) {
          return Promise.resolve(
            json(
              ledgerWire({
                teams: [
                  organizationTeamWire({
                    team: { teamId: TEAM_ID, organizationId: ORG_ID, name: 'Team Led', purpose: 'Core', state: 'active', revision: 1, createdAtMs: 1_000, updatedAtMs: 1_000 },
                  }),
                ],
              }),
            ),
          );
        }
        if (path === `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_ID}/missions`) {
          missionCalls += 1;
          return Promise.resolve(json(missionListWire([summaryWire()])));
        }
        if (path === `/orchestrations/organizations/${ORG_ID}/governance`) {
          govCalls += 1;
          return Promise.resolve(json(orchestratorPendingGovWire()));
        }
        if (path === `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_ID}/governance`) {
          return Promise.resolve(json(emptyTeamGovWire(TEAM_ID)));
        }
        return Promise.resolve(new Response('{}', { status: 404 }));
      },
    });

    render(
      <App
        client={client}
        initialCenterView="home"
        initialProject={{
          projectId: parseWorkspaceId(PROJECT_ID),
          workspaceId: parseWorkspaceId(PROJECT_WORKSPACE_ID),
          displayName: 'adopted-repo',
          hostPath: '/tmp/adopted-repo',
          createdAtMs: 1_000,
          updatedAtMs: 2_000,
        }}
      />,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(g6Calls).toBeGreaterThanOrEqual(1);
    expect(g1Calls).toBeGreaterThanOrEqual(1);
    expect(scheduleCalls).toBeGreaterThanOrEqual(1);
    expect(missionCalls).toBeGreaterThanOrEqual(1);
    expect(govCalls).toBeGreaterThanOrEqual(1);

    const g6BeforeHidden = g6Calls;
    const g1BeforeHidden = g1Calls;
    const schedBeforeHidden = scheduleCalls;
    const missionsBeforeHidden = missionCalls;
    const govBeforeHidden = govCalls;

    visibility = 'hidden';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await act(async () => {
      vi.advanceTimersByTime(65_000);
      await Promise.resolve();
    });

    expect(g6Calls).toBe(g6BeforeHidden);
    expect(g1Calls).toBe(g1BeforeHidden);
    expect(scheduleCalls).toBe(schedBeforeHidden);
    expect(missionCalls).toBe(missionsBeforeHidden);
    expect(govCalls).toBe(govBeforeHidden);

    visibility = 'visible';
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(g6Calls).toBeGreaterThan(g6BeforeHidden);
    expect(g1Calls).toBeGreaterThan(g1BeforeHidden);
    expect(scheduleCalls).toBeGreaterThan(schedBeforeHidden);
    // Activity-gated mission and governance reads re-run even when openMissions/openGovernance stay at 1.
    expect(missionCalls).toBeGreaterThan(missionsBeforeHidden);
    expect(govCalls).toBeGreaterThan(govBeforeHidden);
  });
});
