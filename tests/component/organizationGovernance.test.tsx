import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { decodeOrganizationSuccessorSelection } from '../../src/renderer/api/organizationSuccessionDecoders';
import { SelectionDetail } from '../../src/renderer/components/center/governance/SelectionDetail';
import { OrganizationModeView } from '../../src/renderer/components/center/OrganizationModeView';
import { useNativeOrganizations } from '../../src/renderer/components/center/useNativeOrganizations';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import { i18n } from '../../src/renderer/i18n';
import { expectRecord } from '../../src/shared/decode';
import {
  MEMBER_A_PARTICIPATION_ID,
  MEMBER_A_PROFILE_ID,
  MEMBER_B_PARTICIPATION_ID,
  MEMBER_B_PROFILE_ID,
  ORCH_PROFILE_ID,
  ORG_ID,
  TEAM_ID,
  ledgerWire,
  memberWire,
  organizationTeamWire,
  organizationWire,
} from '../fixtures/nativeOrganizationWire';
import {
  DECISION_ID,
  MOTION_ID,
  SELECTION_ID,
  SELECTION_OPENED_AT,
  activeLeadershipWire,
  agentRecallWire,
  closedSelectionWire,
  governanceStateWire,
  governanceWire,
  motionSummaryWire,
  ownerDecisionWire,
  recallReviewWire,
  selectionSummaryWire,
} from '../fixtures/organizationGovernanceWire';
import { MEMBER_C_PARTICIPATION_ID, MEMBER_C_PROFILE_ID, leadershipWire } from '../fixtures/organizationMissionWire';
import capture from '../fixtures/successorSelectionCapture.json';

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

const PROFILES = [profile(ORCH_PROFILE_ID, 'Astra'), profile(MEMBER_A_PROFILE_ID, 'Sol'), profile(MEMBER_B_PROFILE_ID, 'Luna'), profile(MEMBER_C_PROFILE_ID, 'Vega')];
const MEMBERS = [
  memberWire(MEMBER_A_PROFILE_ID, MEMBER_A_PARTICIPATION_ID, 'Sol', null),
  memberWire(MEMBER_B_PROFILE_ID, MEMBER_B_PARTICIPATION_ID, 'Luna', null),
  memberWire(MEMBER_C_PROFILE_ID, MEMBER_C_PARTICIPATION_ID, 'Vega', null),
];
const RECALLED = leadershipWire({ state: 'LEADERLESS', basis: 'RECALLED', revision: 3, leaderParticipationId: null, leaderProfileId: null });
const G = `/orchestrations/organizations/${ORG_ID}/teams/${TEAM_ID}/governance`;
const CLOSED_SUMMARY = selectionSummaryWire({
  state: 'CLOSED',
  phase: 'VERIFICATION',
  outcome: 'NOT_SELECTED',
  notSelectedReason: 'NO_ACCEPTED_CANDIDATE',
  closedAtMs: SELECTION_OPENED_AT + 120_000,
});

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly body: Record<string, unknown> | null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** A gateway with one leaderless team whose governance read is `governance`; POSTs answer with `onPost`. */
function fakeGateway(governance: Record<string, unknown>, onPost: (request: Seen) => Response): { client: GatewayClient; seen: Seen[] } {
  const seen: Seen[] = [];
  const route = (request: Seen): Response => {
    if (request.path === '/orchestrations/organizations') return json({ organizations: [organizationWire()] });
    if (request.path.endsWith('/ledger')) {
      return json(ledgerWire({ teams: [organizationTeamWire({ entry: { members: MEMBERS, leadership: RECALLED } })] }));
    }
    if (request.method === 'POST') return onPost(request);
    // The organization-level routes are not served here: a plain 404 without a contract code.
    if (request.path === `/orchestrations/organizations/${ORG_ID}/governance`) return json({ detail: 'Not Found' }, 404);
    if (request.path === G) return json(governanceWire({ leadership: RECALLED, ...governance }));
    if (request.path === `${G}/successor-selections/${SELECTION_ID}`) return json({ selection: closedSelectionWire() });
    if (request.path === `${G}/motions/${MOTION_ID}`) return json({ motion: agentRecallWire() });
    return json({ code: 'NOT_FOUND', message: request.path }, 404);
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

function Harness({ client }: { readonly client: GatewayClient }): ReactElement {
  const organizations = useNativeOrganizations(client);
  const { refresh } = organizations;
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return (
    <OrganizationModeView
      organizations={organizations}
      profiles={PROFILES}
      projects={[]}
      defaultProjectId={null}
      onOpenCreateProject={vi.fn()}
      onLaunchTeamDag={vi.fn(() => Promise.resolve())}
    />
  );
}

async function openGovernance(client: GatewayClient): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(<Harness client={client} />);
  await user.click(await screen.findByRole('tab', { name: '거버넌스' }));
  return user;
}

const posts = (seen: readonly Seen[], suffix: string): readonly Seen[] =>
  seen.filter((request) => request.method === 'POST' && request.path.endsWith(suffix));

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SELECTION_OPENED_AT + 3_600_000);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Organization governance: a server without the Orchestrator routes', () => {
  it('says so in the Orchestrator section as an error and still shows the team section', async () => {
    const { client } = fakeGateway({ governance: governanceStateWire({ successorStanding: 'SELECTION_DUE' }) }, () => json({}, 500));
    await openGovernance(client);

    const orchestrator = await screen.findByTestId('orchestrator-governance');
    expect((await within(orchestrator).findByRole('alert')).textContent).toBe(
      '이 서버는 아직 오케스트레이터 거버넌스를 제공하지 않습니다. 팀 거버넌스에는 영향이 없습니다.',
    );
    expect(await screen.findByTestId('succession-standing')).toBeTruthy();
    expect(screen.getByTestId('governance-team-selector')).toBeTruthy();
  });
});

describe('Organization governance: successor selection', () => {
  it('asks the owner only with the answers the decision allows, and shows the refusal of a decision already gone', async () => {
    const state = governanceStateWire({ ownerDecision: ownerDecisionWire(), successorStanding: 'OWNER_DECISION_OPEN' });
    const { client, seen } = fakeGateway({ governance: state, selections: [CLOSED_SUMMARY] }, () =>
      json({ code: 'OWNER_DECISION_NOT_OPEN', message: 'superseded' }, 409),
    );
    const user = await openGovernance(client);

    const decision = await screen.findByTestId('owner-decision');
    expect(screen.getByTestId('succession-standing').textContent).toBe('후임 선출을 이어가려면 결정이 필요합니다.');
    const answers = within(decision).getAllByRole('button').map((button) => button.textContent);
    expect(answers).toEqual(['다시 시도', '오케스트레이터 유지']);

    await user.click(within(decision).getByRole('button', { name: '다시 시도' }));
    expect((await within(decision).findByRole('alert')).textContent).toContain('이미 결정되었거나 더 이상 필요 없는 결정입니다.');
    expect(await screen.findByTestId('governance-changed')).toBeTruthy();
    const [resolve] = posts(seen, `/owner-decisions/${DECISION_ID}/resolve`);
    expect(resolve?.body).toMatchObject({ resolution: 'RETRY' });
    expect(Object.keys(resolve?.body ?? {}).sort()).toEqual(['requestId', 'resolution']);
  });

  it('shows a past selection with each statement, the judgments, and the agent tasks including a released one', async () => {
    const { client } = fakeGateway(
      {
        governance: governanceStateWire({ successorStanding: 'WAITING_REOPEN', successorWaiting: { reason: 'ORCHESTRATOR_KEPT', reopenAtMs: null } }),
        selections: [CLOSED_SUMMARY],
      },
      () => json({}, 500),
    );
    const user = await openGovernance(client);

    await user.click(await screen.findByRole('button', { name: /1회차 후임 선출 보기/ }));
    expect((await screen.findByTestId('selection-outcome')).textContent).toBe('아무도 정해지지 않았습니다. 네 기준을 모두 충족한 후보가 없었습니다.');
    expect(screen.getByTestId(`selection-member-${MEMBER_A_PARTICIPATION_ID}`).textContent).toContain('리콜된 리더라 이번에는 설 수 없음');
    expect(screen.getByTestId(`statement-${MEMBER_C_PARTICIPATION_ID}`).textContent).toContain('후보를 사양함: I am on another critical task');
    const judgments = screen.getByTestId(`judgments-${MEMBER_B_PARTICIPATION_ID}`);
    expect(within(judgments).getByText('판정이 없어 충족하지 못한 것으로 처리')).toBeTruthy();
    expect(within(judgments).getByText('근거 없음')).toBeTruthy();
    const tasks = screen.getByRole('region', { name: '에이전트 작업 기록' });
    expect(tasks.textContent).toContain('시작하지 못한 횟수 1회 (마지막 이유: 러너가 가득 차 있었습니다. 작업은 기다렸다가 다시 시작합니다.)');
    expect(tasks.textContent).toContain('Luna의 진술 검증');
    expect(tasks.textContent).toContain('답의 JSON을 읽을 수 없습니다.');
  });

  it('runs the due steps on request and says what they did, without claiming to skip a deadline', async () => {
    const { client, seen } = fakeGateway({ governance: governanceStateWire({ successorStanding: 'SELECTION_DUE' }) }, (request) =>
      json({
        advance: {
          requestId: request.body?.requestId,
          leaderReleased: false,
          opened: { kind: 'SUCCESSOR_SELECTION', id: SELECTION_ID },
          launchedTurnIds: [DECISION_ID],
          skippedTurnIds: [],
          decided: null,
        },
        governance: governanceWire({ leadership: RECALLED, governance: governanceStateWire({ successorStanding: 'SELECTION_DUE' }) }),
      }),
    );
    const user = await openGovernance(client);

    const run = await screen.findByRole('button', { name: '지금 진행' });
    expect(screen.getByText(/기한을 앞당기지 않으며/)).toBeTruthy();
    await user.click(run);
    expect((await screen.findByTestId('advance-result')).textContent).toBe('후임 선출을 열었습니다 · 에이전트 작업 1개 시작');
    expect(posts(seen, '/governance/advance')).toHaveLength(1);
    expect(Object.keys(posts(seen, '/governance/advance')[0]?.body ?? {})).toEqual(['requestId']);
  });

  it('asks once more before keeping the Orchestrator, and sends nothing when that is cancelled', async () => {
    const state = governanceStateWire({ ownerDecision: ownerDecisionWire(), successorStanding: 'OWNER_DECISION_OPEN' });
    const { client, seen } = fakeGateway({ governance: state }, () => json({ code: 'OWNER_DECISION_NOT_OPEN', message: 'gone' }, 409));
    const user = await openGovernance(client);
    const decision = await screen.findByTestId('owner-decision');

    await user.click(within(decision).getByRole('button', { name: '오케스트레이터 유지' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(posts(seen, '/resolve')).toHaveLength(0);

    await user.click(within(decision).getByRole('button', { name: '오케스트레이터 유지' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '오케스트레이터 유지' }));
    await waitFor(() => {
      expect(posts(seen, '/resolve')).toHaveLength(1);
    });
    expect(posts(seen, '/resolve')[0]?.body).toMatchObject({ resolution: 'KEEP_ORCHESTRATOR' });
  });
});

describe('Organization governance: agent-run recall', () => {
  const REVIEW_DECISION = ownerDecisionWire({ kind: 'RECALL_REVIEW', openingSelectionId: null });
  const RETAINED = motionSummaryWire({ state: 'CLOSED', outcome: 'RETAINED', closedAtMs: SELECTION_OPENED_AT });

  it('asks the owner to keep or replace the leader with the facts and why, confirms the replacement, and offers no vote meanwhile', async () => {
    const state = governanceStateWire({ ownerDecision: REVIEW_DECISION, ownerReview: recallReviewWire() });
    const { client, seen } = fakeGateway({ leadership: activeLeadershipWire(), governance: state, motions: [RETAINED] }, () =>
      json({ decision: ownerDecisionWire({ kind: 'RECALL_REVIEW', openingSelectionId: null, state: 'RESOLVED', resolution: 'REPLACE', closedAtMs: 1 }), replayed: false }),
    );
    const user = await openGovernance(client);

    const card = await screen.findByRole('group', { name: 'Sol을(를) 계속 팀 리더로 둘까요?' });
    expect(within(card).getByTestId('review-facts').textContent).toContain(i18n.t('organizationGovernance.signal.stars', { accepted: 3, total: 10, obligations: 4 }));
    expect(card.textContent).toContain('이 리더는 이미 한 번 유지되었습니다.');
    expect(card.textContent).toContain('아무것도 고르지 않으면 Sol이(가) 계속 팀을 이끌고');
    expect(card.textContent).toContain('되돌릴 수 없습니다.');
    expect(within(card).getByRole('button', { name: '그때의 투표 보기' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '의견을 들어 투표에 부치기' })).toBeNull();

    await user.click(within(card).getByRole('button', { name: '교체' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('리더를 교체할까요? 되돌릴 수 없습니다.');
    await user.click(within(dialog).getByRole('button', { name: '교체' }));
    await waitFor(() => {
      expect(posts(seen, `/owner-decisions/${DECISION_ID}/resolve`)).toHaveLength(1);
    });
    expect(posts(seen, '/resolve')[0]?.body).toMatchObject({ resolution: 'REPLACE' });
  });

  it('shows a running recall as one table of every elector with the opinion, the vote in words and why a vote is invalid', async () => {
    const state = governanceStateWire({ openMotion: motionSummaryWire() });
    const { client } = fakeGateway({ leadership: activeLeadershipWire(), governance: state }, () => json({}, 500));
    await openGovernance(client);

    const record = await screen.findByTestId('vote-record');
    expect(within(record).getAllByRole('table')).toHaveLength(1);
    expect(within(record).getByTestId('vote-phase-BALLOTS').getAttribute('aria-current')).toBe('step');
    expect(within(record).getByTestId(`elector-${MEMBER_B_PARTICIPATION_ID}`).textContent).toContain('Two missions in a row fell short.');
    expect(within(record).getByTestId(`elector-${MEMBER_C_PARTICIPATION_ID}`).textContent).toContain('무효 (응답 없음)');
    expect(within(record).getByTestId('vote-result').textContent).toContain('찬성 1 · 반대 0 · 기권 0 · 무효 1');
  });
});

describe('A recorded successor selection', () => {
  it('decodes and renders the live capture: the interrupted first statement, its retry, and why the leader was chosen', () => {
    const selection = decodeOrganizationSuccessorSelection(
      { selection: capture },
      { organizationId: capture.organizationId, teamId: capture.teamId, selectionId: capture.selectionId },
    );
    const names = new Map([
      [capture.members[0]?.participationId, 'Sol'],
      [capture.members[1]?.participationId, 'Luna'],
      [capture.members[2]?.participationId, 'Vega'],
      [capture.verifier.participationId, 'Astra'],
    ]);
    const policy = { minAccepted: 5, minHighDifficultyAccepted: 2, highDifficultyStars: 4, minRatePercent: 30, maxStars: 5, minMembersForLeader: 3 };
    render(<SelectionDetail view={{ selection, nameOf: (id) => names.get(id) ?? '?', policy }} onBack={null} />);

    expect(screen.getByTestId('selection-outcome').textContent).toBe(
      'Luna이(가) 새 리더로 정해졌습니다. 네 기준을 모두 충족한 후보는 한 명뿐이었습니다.',
    );
    expect(screen.getByTestId(`selection-member-${capture.members[2]?.participationId ?? ''}`).textContent).toContain('승인된 일이 5건 미만');
    const [lost, retry, verdict] = capture.turns;
    const lostRow = screen.getByTestId(`turn-${lost?.turnId ?? ''}`);
    expect(lostRow.textContent).toContain('중단됨');
    expect(lostRow.textContent).toContain('첫 시도였다면 한 번 더 시도합니다.');
    const retryRow = screen.getByTestId(`turn-${retry?.turnId ?? ''}`);
    expect(within(retryRow).getAllByRole('cell')[2]?.textContent).toBe('2');
    expect(retryRow.textContent).toContain('완료');
    expect(screen.getByTestId(`turn-${verdict?.turnId ?? ''}`).textContent).toContain('Luna의 진술 검증');
    expect(within(screen.getByTestId(`judgments-${capture.members[1]?.participationId ?? ''}`)).getAllByText('충족')).toHaveLength(4);
  });
});

