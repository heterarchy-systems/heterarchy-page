import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { i18n } from '../../src/renderer/i18n';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import { decodeOwnerDecisionInbox } from '../../src/renderer/api/ownerDecisionInboxDecoders';
import { DecisionInboxView } from '../../src/renderer/components/center/DecisionInboxView';
import { useNativeOrganizations } from '../../src/renderer/components/center/useNativeOrganizations';
import type { OwnerDecisionInboxController } from '../../src/renderer/app/useOwnerDecisionInbox';
import { MEMBER_A_PARTICIPATION_ID, MEMBER_A_PROFILE_ID } from '../fixtures/nativeOrganizationWire';
import {
  ORCH_PARTICIPATION_ID,
  ORCH_PROFILE_ID,
  ORG_ID,
  PROJECT_ID,
  PROJECT_WORKSPACE_ID,
  TEAM_ID,
  ledgerWire,
  memberWire,
  organizationTeamWire,
  organizationWire,
  projectOrganizationWire,
} from '../fixtures/nativeOrganizationWire';
import {
  DECISION_ID,
  MOTION_ID,
  OPENED_AT,
  governanceStateWire,
  governanceWire,
  openRecallWire,
  ownerDecisionWire,
  recallReviewWire,
} from '../fixtures/organizationGovernanceWire';
import { TEAM_2_ID } from '../fixtures/orchestratorGovernanceWire';

type Wire = Record<string, unknown>;

const PROJECT_ALPHA = {
  project_id: PROJECT_ID,
  workspace_id: PROJECT_WORKSPACE_ID,
  display_name: 'alpha',
  host_path: '/tmp/alpha',
  created_at_ms: 1_000,
  updated_at_ms: 2_000,
};

const ORPHAN_ORG_ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const ORPHAN_WS_ID = 'bbbbbbbb-2222-4222-8222-222222222222';
const STALLED_DECISION_ID = 'cccccccc-3333-4333-8333-333333333333';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function teamRecallInboxItem(overrides: Wire = {}): Wire {
  return {
    projectId: PROJECT_ID,
    projectName: 'alpha',
    organization: organizationWire(),
    teamId: TEAM_ID,
    teamName: 'Core Team',
    teamDecision: ownerDecisionWire({
      decisionId: DECISION_ID,
      kind: 'RECALL_REVIEW',
      leadershipRevisionAtOpen: 2,
      openedAtMs: OPENED_AT,
    }),
    review: recallReviewWire({ decisionId: DECISION_ID }),
    leader: { participationId: '6a6a6a6a-6a6a-4a6a-8a6a-6a6a6a6a6a6a', profileId: '4e4e4e4e-4e4e-4e4e-8e4e-4e4e4e4e4e4e', displayName: 'Sol' },
    orchestratorDecision: null,
    ...overrides,
  };
}

function stalledOrphanItem(): Wire {
  return {
    projectId: null,
    projectName: null,
    organization: organizationWire({
      organizationId: ORPHAN_ORG_ID,
      workspaceId: ORPHAN_WS_ID,
      displayName: 'Orphan Org',
      orchestrator: { profileId: ORCH_PROFILE_ID, participationId: ORCH_PARTICIPATION_ID, displayName: 'Astra' },
    }),
    teamId: TEAM_2_ID,
    teamName: 'Team Orphan',
    teamDecision: ownerDecisionWire({ decisionId: STALLED_DECISION_ID, kind: 'SUCCESSOR_SELECTION_STALLED', openedAtMs: OPENED_AT + 100 }),
    review: null,
    leader: null,
    orchestratorDecision: null,
  };
}

function fullInboxResponse(items: readonly Wire[] = [teamRecallInboxItem(), stalledOrphanItem()], scheduleAttentionCount = 1): Wire {
  const alphaCount = items.filter((item) => item.projectId === PROJECT_ID).length;
  return {
    totalCount: items.length,
    byProject: [
      {
        projectId: PROJECT_ID,
        workspaceId: PROJECT_WORKSPACE_ID,
        openDecisionCount: alphaCount,
        scheduleAttentionCount,
      },
    ],
    decisions: items,
    dagRunEscalations: [],
    scheduleCircuits: [],
  };
}

function baseLedger(): Wire {
  return ledgerWire({
    teams: [
      organizationTeamWire({
        team: { teamId: TEAM_ID, organizationId: ORG_ID, name: 'Core Team', purpose: 'Core', state: 'active', revision: 1, createdAtMs: 1_000, updatedAtMs: 1_000 },
        entry: {
          members: [memberWire('4e4e4e4e-4e4e-4e4e-8e4e-4e4e4e4e4e4e', '6a6a6a6a-6a6a-4a6a-8a6a-6a6a6a6a6a6a', 'Sol', 'Lead')],
          leadership: { state: 'ACTIVE', basis: 'MERIT_SELECTED', leaderParticipationId: '6a6a6a6a-6a6a-4a6a-8a6a-6a6a6a6a6a6a', leaderProfileId: '4e4e4e4e-4e4e-4e4e-8e4e-4e4e4e4e4e4e', revision: 2, updatedAtMs: 1_000 },
        },
      }),
    ],
  });
}

function isWireRecord(value: unknown): value is Wire {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function setupGatewayApp(handlers: {
  readonly onInbox: (ctx: { readonly signal?: AbortSignal | undefined; readonly callCount: number }) => Promise<Response>;
  readonly onResolve?: (body: Wire) => Promise<Response>;
  readonly onMotion?: () => Promise<Response>;
  readonly initialCenterView?: 'empty' | 'inbox';
}) {
  let inboxCalls = 0;
  const requests: { method: string; path: string; body: unknown }[] = [];

  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';
    const path = new URL(url).pathname;
    const parsedBody: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    requests.push({ method, path, body: parsedBody });

    if (path === '/healthz') return json({ status: 'alive', request_id: 'req-hz' });
    if (path === '/diagnostics/console/projects') return json({ projects: [PROJECT_ALPHA] });
    if (path === '/diagnostics/console/schedules') return json({ schedules: [] });
    if (path === '/orchestrations/owner-decisions') {
      inboxCalls += 1;
      return handlers.onInbox({ signal: init?.signal ?? undefined, callCount: inboxCalls });
    }
    if (path === `/orchestrations/projects/${PROJECT_ID}/organization`) return json(projectOrganizationWire());
    if (path === `/orchestrations/organizations/${ORG_ID}/ledger`) return json(baseLedger());
    if (path === `/orchestrations/organizations/${ORG_ID}/governance`) {
      return json({
        organizationId: ORG_ID,
        orchestrator: {
          actor: { participationId: ORCH_PARTICIPATION_ID, profileId: ORCH_PROFILE_ID, displayName: 'Astra' },
          seatRevision: 1,
          seatedAtMs: 1_000,
          standing: 'SEATED',
          retention: null,
          verifierMistakes: 0,
          verifierBaselineMs: 0,
        },
        policy: { leaderCount: 1, countedLeaderCount: 1, votePossible: false, requiredQuorum: null, minimumYes: null, opinionsWindowMs: 1_000, ballotsWindowMs: 1_000, verifierMistakesBeforeReplacement: 2, failedRoundsBeforeOwner: 3, successorPolicy: { minAccepted: 5, minHighDifficultyAccepted: 2, highDifficultyStars: 4, minRatePercent: 30, maxStars: 5, minMembersForLeader: 3 } },
        leaders: [],
        pendingSignals: [],
        replacement: null,
        motion: null,
        selection: null,
        ownerDecision: null,
        history: { seats: [], motions: [], selections: [], decisions: [] },
      });
    }
    if (path === `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_ID}/governance`) {
      return json(
        governanceWire({
          governance: governanceStateWire({
            ownerDecision: ownerDecisionWire({ decisionId: DECISION_ID, kind: 'RECALL_REVIEW', leadershipRevisionAtOpen: 2 }),
            ownerReview: recallReviewWire({ decisionId: DECISION_ID }),
          }),
        }),
      );
    }
    if (path === `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_ID}/governance/motions/${MOTION_ID}`) {
      return handlers.onMotion !== undefined ? handlers.onMotion() : json({ motion: openRecallWire() });
    }
    if (path.endsWith('/resolve') && handlers.onResolve !== undefined) {
      return handlers.onResolve(isWireRecord(parsedBody) ? parsedBody : {});
    }
    return new Response('{}', { status: 404 });
  };

  const client = new GatewayClient({
    baseUrl: 'https://gateway.test',
    getAuth: () => ({ orchestrationToken: 'orch-token', forgeToken: 'forge-token' }),
    fetchImpl,
  });

  render(
    <App
      client={client}
      streamStore={new StreamBufferStore()}
      realtimeStore={new RealtimeSyncStore()}
      initialCenterView={handlers.initialCenterView ?? 'inbox'}
    />,
  );
  return { requests, getInboxCalls: () => inboxCalls };
}

describe('DecisionInboxView & global badges', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await i18n.changeLanguage('ko');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows neutral "?" Unknown badge and hides stale switcher counts when G6 fails after succeeding', async () => {
    let failMode = false;
    const user = userEvent.setup();
    setupGatewayApp({
      initialCenterView: 'empty',
      onInbox: () => {
        if (failMode) {
          return Promise.resolve(json({ code: 'ORCHESTRATION_UNAVAILABLE', message: 'down', retryable: true }, 503));
        }
        return Promise.resolve(json(fullInboxResponse([teamRecallInboxItem()], 2)));
      },
    });

    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    const badge = await within(nav).findByTestId('inbox-rail-badge');
    expect(badge.textContent).toBe('1');
    const switcher = await screen.findByTestId('project-switcher');
    await waitFor(() => {
      expect(within(switcher).getAllByRole('option').map((o) => o.textContent)).toContain('alpha (1) · 스케줄 2');
    });
    expect(screen.getByTestId('switcher-governance-pill').textContent).toBe('1');

    await user.selectOptions(switcher, PROJECT_ID);
    await user.click(within(nav).getByTestId('nav-rail-inbox'));
    failMode = true;
    await user.click(screen.getByRole('button', { name: '새로고침' }));

    const unknownBadge = await within(nav).findByTestId('inbox-rail-badge-unknown');
    expect(unknownBadge.textContent).toBe('?');
    expect(within(nav).getByTestId('nav-rail-inbox').getAttribute('aria-label')).toBe('열린 결정을 불러오지 못함');
    expect(screen.getByTestId('inbox-status-error')).toBeTruthy();

    await user.click(within(nav).getByRole('button', { name: '대화' }));
    const refreshedSwitcher = await screen.findByTestId('project-switcher');
    expect(screen.queryByTestId('switcher-governance-pill')).toBeNull();
    expect(screen.getByTestId('switcher-decisions-unknown').textContent).toBe('결정 건수를 불러오지 못함');
    expect(within(refreshedSwitcher).getAllByRole('option').map((o) => o.textContent)).toEqual(['alpha']);
  });

  it('omits rail warning badge and switcher governance pill when openDecisionCount is 0 even with scheduleAttentionCount > 0', async () => {
    const user = userEvent.setup();
    setupGatewayApp({
      initialCenterView: 'empty',
      onInbox: () => Promise.resolve(json(fullInboxResponse([], 3))),
    });

    const switcher = await screen.findByTestId('project-switcher');
    await waitFor(() => {
      expect(within(switcher).getAllByRole('option').map((o) => o.textContent)).toContain('alpha · 스케줄 3');
    });
    expect(screen.queryByTestId('inbox-rail-badge')).toBeNull();
    expect(screen.queryByTestId('inbox-rail-badge-unknown')).toBeNull();
    expect(screen.queryByTestId('switcher-governance-pill')).toBeNull();

    await user.click(screen.getByTestId('nav-rail-inbox'));
    await waitFor(() => {
      expect(screen.getByTestId('inbox-status-empty')).toBeTruthy();
    });
  });

  it('reuses the same requestId on retry, renders 200 receipt, renders orphan without governance link, and deep-links non-orphan to #owner-decision-id', async () => {
    const user = userEvent.setup();
    let resolveCount = 0;
    let resolvedReplayed = false;
    const { requests } = setupGatewayApp({
      onInbox: () =>
        Promise.resolve(
          json(
            fullInboxResponse(
              resolvedReplayed ? [teamRecallInboxItem()] : [teamRecallInboxItem(), stalledOrphanItem()],
              0,
            ),
          ),
        ),
      onResolve: () => {
        resolveCount += 1;
        if (resolveCount === 1) {
          return Promise.reject(new Error('network reset'));
        }
        resolvedReplayed = true;
        return Promise.resolve(
          json({
            decision: ownerDecisionWire({
              decisionId: STALLED_DECISION_ID,
              kind: 'SUCCESSOR_SELECTION_STALLED',
              state: 'RESOLVED',
              resolution: 'RETRY',
              closedAtMs: OPENED_AT + 5_000,
            }),
            replayed: true,
          }),
        );
      },
    });

    const teamCard = await screen.findByTestId(`inbox-card-${DECISION_ID}`);
    const orphanCard = await screen.findByTestId(`inbox-card-${STALLED_DECISION_ID}`);

    // Orphan card renders "프로젝트 없음", no Governance link, and has the missing "아무것도 고르지 않으면" footer.
    expect(within(orphanCard).getByTestId('inbox-orphan-badge').textContent).toBe('프로젝트 없음');
    expect(within(orphanCard).queryByRole('button', { name: '조직 → 거버넌스' })).toBeNull();
    expect(orphanCard.textContent).toContain('아무것도 고르지 않으면');

    // Non-orphan RECALL_REVIEW card renders updated KEEP copy (no "언제든") and expands inline vote in 1 read.
    expect(teamCard.textContent).not.toContain('언제든');
    await user.click(within(teamCard).getByRole('button', { name: '그때의 투표 보기' }));
    expect(await within(teamCard).findByTestId('vote-record')).toBeTruthy();

    // First resolve attempt fails -> no receipt; retry reuses identical requestId -> HTTP 200 replayed:true shows receipt.
    await user.click(within(orphanCard).getByRole('button', { name: '다시 시도' }));
    expect(screen.queryByTestId(`inbox-receipt-${STALLED_DECISION_ID}`)).toBeNull();
    await user.click(within(orphanCard).getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByTestId(`inbox-receipt-${STALLED_DECISION_ID}`)).toBeTruthy();

    const resolveBodies = requests
      .filter((r) => r.path.endsWith(`/${STALLED_DECISION_ID}/resolve`))
      .map((r) => (isWireRecord(r.body) && typeof r.body.requestId === 'string' ? r.body.requestId : null));
    expect(resolveBodies).toHaveLength(2);
    expect(resolveBodies[0]).not.toBeNull();
    expect(resolveBodies[0]).toBe(resolveBodies[1]);

    // Deep-link from non-orphan card navigates to Organization -> Governance and focuses #owner-decision-{id}.
    await user.click(within(teamCard).getByRole('button', { name: '조직 → 거버넌스' }));
    await waitFor(() => {
      const target = document.getElementById(`owner-decision-${DECISION_ID}`);
      expect(target).not.toBeNull();
      expect(document.activeElement).toBe(target);
    });
  });

  it('handles 409 closing state, latest-wins ignoring pre-mutation G6 & abort, >5s re-enable with drift note, and post-refusal vanish', async () => {
    const user = userEvent.setup();
    let nowMs = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs);

    let holdNextPoll = false;
    const stalePollResolver: { fn: ((res: Response) => void) | null } = { fn: null };
    let pollAborted = false;
    let omitDecision = false;

    setupGatewayApp({
      onInbox: ({ signal, callCount }) => {
        if (callCount === 1) {
          return Promise.resolve(json(fullInboxResponse([teamRecallInboxItem()], 0)));
        }
        if (holdNextPoll) {
          holdNextPoll = false;
          return new Promise<Response>((resolve, reject) => {
            stalePollResolver.fn = resolve;
            signal?.addEventListener('abort', () => {
              pollAborted = true;
              reject(new DOMException('aborted', 'AbortError'));
            });
          });
        }
        return Promise.resolve(json(fullInboxResponse(omitDecision ? [] : [teamRecallInboxItem()], 0)));
      },
      onResolve: () => Promise.resolve(json({ code: 'OWNER_DECISION_NOT_OPEN', message: 'already closed', retryable: false }, 409)),
    });

    await screen.findByTestId(`inbox-card-${DECISION_ID}`);
    holdNextPoll = true;
    await user.click(screen.getByRole('button', { name: '새로고침' }));
    await waitFor(() => {
      expect(stalePollResolver.fn).not.toBeNull();
    });

    // Resolve refuses with 409 while pre-mutation G6 poll is still in flight -> aborts it cleanly without Unknown badge.
    const card = screen.getByTestId(`inbox-card-${DECISION_ID}`);
    await user.click(within(card).getByRole('button', { name: '유지' }));

    expect(await within(card).findByTestId('inbox-closing-banner')).toBeTruthy();
    expect(within(card).getByRole('button', { name: '유지' }).hasAttribute('disabled')).toBe(true);
    expect(screen.queryByTestId(`inbox-receipt-${DECISION_ID}`)).toBeNull();
    expect(pollAborted).toBe(true);
    expect(screen.queryByTestId('inbox-rail-badge-unknown')).toBeNull();

    // Even if stale promise settles, latest-wins ignores it; post-refusal G6 within 5s keeps card disabled.
    stalePollResolver.fn?.(json(fullInboxResponse([teamRecallInboxItem()], 0)));
    await user.click(screen.getByRole('button', { name: '새로고침' }));
    expect(within(screen.getByTestId(`inbox-card-${DECISION_ID}`)).getByTestId('inbox-closing-banner')).toBeTruthy();

    // A G6 read issued > 5s after refusal that still lists the decision re-enables buttons and keeps the drift note.
    nowMs += 5_500;
    await user.click(screen.getByRole('button', { name: '새로고침' }));
    const reenabledCard = screen.getByTestId(`inbox-card-${DECISION_ID}`);
    await waitFor(() => {
      expect(within(reenabledCard).queryByTestId('inbox-closing-banner')).toBeNull();
    });
    expect(within(reenabledCard).getByTestId('inbox-retained-drift')).toBeTruthy();
    expect(within(reenabledCard).getByRole('button', { name: '유지' }).hasAttribute('disabled')).toBe(false);

    // Once G6 omits the decision, the card vanishes cleanly.
    omitDecision = true;
    await user.click(screen.getByRole('button', { name: '새로고침' }));
    await waitFor(() => {
      expect(screen.queryByTestId(`inbox-card-${DECISION_ID}`)).toBeNull();
    });
  });

  it('retries failed inline evidence load inside the drawer instead of closing it', async () => {
    const user = userEvent.setup();
    let motionCalls = 0;
    setupGatewayApp({
      onInbox: () => Promise.resolve(json(fullInboxResponse([teamRecallInboxItem()], 0))),
      onMotion: () => {
        motionCalls += 1;
        if (motionCalls === 1) {
          return Promise.resolve(json({ code: 'ORCHESTRATION_UNAVAILABLE', message: 'busy', retryable: true }, 503));
        }
        return Promise.resolve(json({ motion: openRecallWire() }));
      },
    });

    const card = await screen.findByTestId(`inbox-card-${DECISION_ID}`);
    await user.click(within(card).getByRole('button', { name: '그때의 투표 보기' }));

    const drawer = await within(card).findByTestId('inbox-evidence-drawer');
    expect(await within(drawer).findByRole('alert')).toBeTruthy();

    await user.click(within(drawer).getByRole('button', { name: '다시 연결' }));
    await waitFor(() => {
      expect(motionCalls).toBe(2);
      expect(within(card).queryByRole('alert')).toBeNull();
      expect(within(card).getByTestId('inbox-evidence-drawer')).toBeTruthy();
    });
  });

  it('focuses matching card on board jump and announces when the decision is no longer open', async () => {
    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      getAuth: () => ({ orchestrationToken: 'test-token' }),
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });
    const makeCtrl = (hasDecision: boolean): OwnerDecisionInboxController => {
      const decisions = hasDecision
        ? [{
            projectId: PROJECT_ID,
            projectName: 'alpha',
            organization: organizationWire(),
            teamId: TEAM_ID,
            teamName: 'Core Team',
            teamDecision: ownerDecisionWire({ decisionId: DECISION_ID, kind: 'RECALL_REVIEW', leadershipRevisionAtOpen: 2, openedAtMs: OPENED_AT }),
            review: recallReviewWire({ decisionId: DECISION_ID }),
            leader: { participationId: MEMBER_A_PARTICIPATION_ID, profileId: MEMBER_A_PROFILE_ID, displayName: 'Sol' },
            orchestratorDecision: null,
          }]
        : [];
      const inbox = decodeOwnerDecisionInbox({
        totalCount: decisions.length,
        byProject: decisions.length > 0 ? [{ projectId: PROJECT_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 1, scheduleAttentionCount: 0 }] : [],
        decisions,
        dagRunEscalations: [],
        scheduleCircuits: [],
      });
      return {
        loadState: { kind: 'loaded', inbox },
        badgeState: { kind: 'loaded', totalCount: inbox.totalCount },
        switcherState: { kind: 'loaded', byProject: inbox.byProject },
        closingRefusals: new Map(),
        retainedDriftNotes: new Map(),
        resolvedReceipts: [],
        governanceFocus: null,
        refresh: vi.fn(async () => {}),
        notifyMutationSettled: vi.fn(),
        recordClosingRefusal: vi.fn(),
        recordResolvedReceipt: vi.fn(),
        dismissReceipt: vi.fn(),
        clearReceipts: vi.fn(),
        openGovernanceFocus: vi.fn(),
        consumeGovernanceFocus: vi.fn(),
      };
    };
    const Harness = ({ has, nonce, onConsumed }: { readonly has: boolean; readonly nonce: number; readonly onConsumed: () => void }) => {
      const orgs = useNativeOrganizations(client, PROJECT_ID, () => {});
      return (
        <DecisionInboxView
          inbox={makeCtrl(has)}
          gatewayHealth="online"
          governance={orgs.governance}
          profiles={[]}
          focusTarget={{ organizationId: ORG_ID, decisionId: DECISION_ID, nonce }}
          onFocusConsumed={onConsumed}
        />
      );
    };
    const onConsumed = vi.fn();
    const view = render(<Harness has nonce={1} onConsumed={onConsumed} />);
    const card = await screen.findByTestId('owner-decision');
    await waitFor(() => expect(document.activeElement).toBe(card));
    expect(onConsumed).toHaveBeenCalledTimes(1);
    view.rerender(<Harness has={false} nonce={2} onConsumed={onConsumed} />);
    expect((await screen.findByTestId('inbox-focus-unavailable')).textContent).toContain('열린 결정함');
    expect(onConsumed).toHaveBeenCalledTimes(1);
  });
});
