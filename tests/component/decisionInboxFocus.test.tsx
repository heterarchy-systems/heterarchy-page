import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeOwnerDecisionInbox } from '../../src/renderer/api/ownerDecisionInboxDecoders';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { DecisionInboxView } from '../../src/renderer/components/center/DecisionInboxView';
import { useNativeOrganizations } from '../../src/renderer/components/center/useNativeOrganizations';
import type { OwnerDecisionInboxController } from '../../src/renderer/app/useOwnerDecisionInbox';
import { i18n } from '../../src/renderer/i18n';
import {
  MEMBER_A_PARTICIPATION_ID,
  MEMBER_A_PROFILE_ID,
  ORG_ID,
  PROJECT_ID,
  PROJECT_WORKSPACE_ID,
  TEAM_ID,
  organizationWire,
} from '../fixtures/nativeOrganizationWire';
import {
  DECISION_ID,
  OPENED_AT,
  ownerDecisionWire,
  recallReviewWire,
} from '../fixtures/organizationGovernanceWire';

const CLIENT = new GatewayClient({
  baseUrl: 'https://gateway.test',
  getAuth: () => ({ orchestrationToken: 'test-token' }),
  fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
});

function inboxController(hasDecision: boolean): OwnerDecisionInboxController {
  const decisions = hasDecision
    ? [
        {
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
          leader: {
            participationId: MEMBER_A_PARTICIPATION_ID,
            profileId: MEMBER_A_PROFILE_ID,
            displayName: 'Sol',
          },
          orchestratorDecision: null,
        },
      ]
    : [];
  const inbox = decodeOwnerDecisionInbox({
    totalCount: decisions.length,
    byProject:
      decisions.length > 0
        ? [{ projectId: PROJECT_ID, workspaceId: PROJECT_WORKSPACE_ID, openDecisionCount: 1, scheduleAttentionCount: 0 }]
        : [],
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
}

function Harness(props: {
  readonly inbox: OwnerDecisionInboxController;
  readonly focusTarget: { readonly organizationId: string; readonly decisionId: string; readonly nonce: number };
  readonly onFocusConsumed: () => void;
}): ReactElement {
  const organizations = useNativeOrganizations(CLIENT, PROJECT_ID, () => {});
  return (
    <DecisionInboxView
      inbox={props.inbox}
      gatewayHealth="online"
      governance={organizations.governance}
      profiles={[]}
      focusTarget={props.focusTarget}
      onFocusConsumed={props.onFocusConsumed}
    />
  );
}

describe('DecisionInboxView board focus', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ko');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('focuses the matching decision card after the loaded inbox renders it', async () => {
    const onFocusConsumed = vi.fn();
    render(
      <Harness
        inbox={inboxController(true)}
        focusTarget={{ organizationId: ORG_ID, decisionId: DECISION_ID, nonce: 1 }}
        onFocusConsumed={onFocusConsumed}
      />,
    );

    const card = await screen.findByTestId('owner-decision');
    await waitFor(() => expect(document.activeElement).toBe(card));
    expect(onFocusConsumed).toHaveBeenCalledTimes(1);
  });

  it('announces when a focused decision is no longer open in the inbox', async () => {
    const onFocusConsumed = vi.fn();
    render(
      <Harness
        inbox={inboxController(false)}
        focusTarget={{ organizationId: ORG_ID, decisionId: DECISION_ID, nonce: 2 }}
        onFocusConsumed={onFocusConsumed}
      />,
    );

    expect(await screen.findByTestId('inbox-focus-unavailable')).toBeTruthy();
    expect(screen.getByTestId('inbox-focus-unavailable').textContent).toContain('열린 결정함');
    expect(onFocusConsumed).not.toHaveBeenCalled();
  });
});
