import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { OrganizationGovernanceCommands } from '../../src/renderer/api/organizationGovernanceCommands';
import { OrchestratorGovernancePanel } from '../../src/renderer/components/center/governance/OrchestratorGovernancePanel';
import { i18n } from '../../src/renderer/i18n';
import { expectRecord } from '../../src/shared/decode';
import { MEMBER_B_PARTICIPATION_ID, ORG_ID } from '../fixtures/nativeOrganizationWire';
import {
  ORG_DECISION_ID,
  ORG_OPENED_AT,
  closedOrchestratorMotionWire,
  orchestratorDecisionWire,
  orchestratorGovernanceWire,
  orchestratorSignalWire,
  replacementWire,
} from '../fixtures/orchestratorGovernanceWire';

type Wire = Record<string, unknown>;

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly body: Record<string, unknown> | null;
}

const G = `/orchestrations/organizations/${ORG_ID}/governance`;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** A gateway whose organization governance read is `governance`; a resolve answers `onResolve`, else with the decision resolved. */
function renderPanel(governance: Wire, onResolve?: () => Response): { seen: Seen[] } {
  const seen: Seen[] = [];
  const client = new GatewayClient({
    baseUrl: 'https://gateway.test',
    getAuth: () => ({ orchestrationToken: 'orch-token' }),
    fetchImpl: (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const raw = init?.body;
      const request: Seen = { method: init?.method ?? 'GET', path: new URL(url).pathname, body: typeof raw === 'string' ? expectRecord(JSON.parse(raw), 'body') : null };
      seen.push(request);
      if (request.method === 'POST' && request.path === `${G}/owner-decisions/${ORG_DECISION_ID}/resolve`) {
        if (onResolve !== undefined) return Promise.resolve(onResolve());
        const decision = expectRecord(governance.ownerDecision, 'decision');
        return Promise.resolve(json({ decision: { ...decision, state: 'SUPERSEDED', closedAtMs: ORG_OPENED_AT + 7_000_000 }, replayed: false }));
      }
      if (request.path === G) return Promise.resolve(json(governance));
      return Promise.resolve(json({ code: 'NOT_FOUND', message: request.path }, 404));
    },
  });
  const access = { reader: client, commands: new OrganizationGovernanceCommands(client), applyTeamLeadership: vi.fn() };
  render(<OrchestratorGovernancePanel organizationId={ORG_ID} access={access} nameOf={(id) => id} readOnly={false} refreshTick={0} />);
  return { seen };
}

const t = i18n.t.bind(i18n);

afterEach(() => {
  cleanup();
});

describe('Orchestrator decision card', () => {
  it('offers exactly the allowed answers, picks no candidate, and sends APPOINT with the chosen leader', async () => {
    const pending = orchestratorGovernanceWire({
      orchestrator: { ...expectRecord(orchestratorGovernanceWire().orchestrator, 'seat'), standing: 'REPLACEMENT_PENDING' },
      replacement: replacementWire(),
      ownerDecision: orchestratorDecisionWire('ORCHESTRATOR_APPOINTMENT'),
    });
    const { seen } = renderPanel(pending);
    const user = userEvent.setup();
    const card = await screen.findByTestId('owner-decision');
    const answers = within(card).getAllByRole('button').filter((button) => button.dataset.resolution !== undefined);
    expect(answers.map((button) => button.dataset.resolution)).toEqual(['APPOINT', 'KEEP_CURRENT']);
    const appoint = within(card).getByRole('button', { name: t('orchestratorGovernance.decision.resolution.APPOINT') });
    expect(appoint.hasAttribute('disabled')).toBe(true);
    expect(within(card).getAllByRole('radio').every((radio) => !(radio instanceof HTMLInputElement) || !radio.checked)).toBe(true);
    expect(document.activeElement).not.toBe(appoint);

    await user.click(within(card).getByRole('radio', { name: t('orchestratorGovernance.decision.choose', { name: 'Luna' }) }));
    await user.click(appoint);
    const dialog = screen.getByRole('alertdialog');
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: t('common.cancel') }));
    await user.click(within(dialog).getByRole('button', { name: t('orchestratorGovernance.decision.resolution.APPOINT') }));

    await waitFor(() => {
      expect(seen.some((item) => item.method === 'POST')).toBe(true);
    });
    const sent = seen.find((item) => item.method === 'POST');
    expect(sent?.path).toBe(`${G}/owner-decisions/${ORG_DECISION_ID}/resolve`);
    expect(sent?.body).toMatchObject({ resolution: 'APPOINT', participationId: MEMBER_B_PARTICIPATION_ID });
    expect(Object.keys(sent?.body ?? {}).sort()).toEqual(['participationId', 'requestId', 'resolution']);
  });

  it('shows a keep for too few leaders as not counting as keeping the Orchestrator', async () => {
    const review = orchestratorDecisionWire('ORCHESTRATOR_REVIEW', {
      cause: 'TOO_FEW_LEADERS',
      review: { signal: orchestratorSignalWire({ state: 'ESCALATED', motionId: null, decisionId: ORG_DECISION_ID }), ownerGrounds: null, priorMotion: null, priorDecisionId: null },
    });
    const earlierKeep = {
      decisionId: '0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f',
      kind: 'ORCHESTRATOR_REVIEW',
      cause: 'TOO_FEW_LEADERS',
      state: 'RESOLVED',
      resolution: 'KEEP',
      countsAsRetention: false,
      openedAtMs: ORG_OPENED_AT - 86_400_000,
      closedAtMs: ORG_OPENED_AT - 86_000_000,
    };
    renderPanel(
      orchestratorGovernanceWire({
        policy: { ...expectRecord(orchestratorGovernanceWire().policy, 'policy'), countedLeaderCount: 1, votePossible: false, requiredQuorum: null, minimumYes: null },
        ownerDecision: review,
        history: { seats: [], motions: [], selections: [], decisions: [earlierKeep] },
      }),
    );
    const card = await screen.findByTestId('owner-decision');
    expect(within(card).getByText(t('orchestratorGovernance.decision.consequence.KEEP_TOO_FEW', { name: 'Astra' }))).toBeTruthy();
    expect(card.textContent).toContain('Astra이(가) 오케스트레이터로 계속 맡습니다. 유지 결정으로 세지 않습니다.');
    expect(card.textContent).not.toContain('팀장 표결로 갑니다');
    expect(within(card).queryByText(t('orchestratorGovernance.decision.consequence.KEEP', { name: 'Astra' }))).toBeNull();
    const row = screen.getByTestId(`org-decision-${earlierKeep.decisionId}`);
    expect(within(row).getByText(t('orchestratorGovernance.history.decisions.retention.notCounted'))).toBeTruthy();
    expect(screen.getByTestId('vote-possibility').textContent).toBe(t('orchestratorGovernance.leaders.voteTooFew', { counted: 1, total: 3 }));
  });

  it('after a refused pick (STALE_OPTION) re-reads, says it changed, and asks for a fresh pick', async () => {
    const pending = orchestratorGovernanceWire({
      orchestrator: { ...expectRecord(orchestratorGovernanceWire().orchestrator, 'seat'), standing: 'REPLACEMENT_PENDING' },
      replacement: replacementWire(),
      ownerDecision: orchestratorDecisionWire('ORCHESTRATOR_APPOINTMENT'),
    });
    const { seen } = renderPanel(pending, () => json({ code: 'STALE_OPTION', message: 'stale' }, 409));
    const user = userEvent.setup();
    const card = await screen.findByTestId('owner-decision');
    await user.click(within(card).getByRole('radio', { name: t('orchestratorGovernance.decision.choose', { name: 'Luna' }) }));
    await user.click(within(card).getByRole('button', { name: t('orchestratorGovernance.decision.resolution.APPOINT') }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: t('orchestratorGovernance.decision.resolution.APPOINT') }));

    expect((await within(card).findByRole('alert')).textContent).toContain(t('organizationGovernance.errors.STALE_OPTION'));
    expect(await screen.findByTestId('governance-changed')).toBeTruthy();
    const post = seen.findIndex((item) => item.method === 'POST');
    expect(seen.slice(post + 1).some((item) => item.method === 'GET' && item.path === G)).toBe(true);
    const after = screen.getByTestId('owner-decision');
    expect(within(after).getByRole('button', { name: t('orchestratorGovernance.decision.resolution.APPOINT') }).hasAttribute('disabled')).toBe(true);
    expect(within(after).getAllByRole('radio').every((radio) => !(radio instanceof HTMLInputElement) || !radio.checked)).toBe(true);
  });

  it('shows every opinion of the earlier vote in a review, whatever order the server sent them in', async () => {
    const prior = closedOrchestratorMotionWire();
    const opinions: readonly unknown[] = Array.isArray(prior.opinions) ? prior.opinions : [];
    expect(opinions).toHaveLength(2);
    const review = orchestratorDecisionWire('ORCHESTRATOR_REVIEW', {
      review: {
        signal: orchestratorSignalWire({ state: 'ESCALATED', motionId: null, decisionId: ORG_DECISION_ID }),
        ownerGrounds: null,
        priorMotion: { ...prior, opinions: [...opinions].reverse() },
        priorDecisionId: null,
      },
    });
    renderPanel(orchestratorGovernanceWire({ ownerDecision: review }));
    const card = await screen.findByTestId('owner-decision');
    expect(card.textContent).toContain('Gamma lost two missions under direct lead.');
    expect(card.textContent).toContain('One bad mission is not a pattern.');
  });
});
