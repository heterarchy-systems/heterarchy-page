import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NativeOrganizationLedger } from '../../src/renderer/api/nativeOrganizationTypes';
import { OrgRunFilterDropdown } from '../../src/renderer/components/center/organization/OrgRunFilterDropdown';
import type {
  OrganizationCollaborationGraph,
  TeamActiveTaskSummary,
} from '../../src/renderer/components/center/organization/organizationViewContracts';
import { OrganizationTeamsTab } from '../../src/renderer/components/center/OrganizationTeamsTab';
import {
  parseDagRunId,
  parseProfileId,
  parseWorkspaceId,
} from '../../src/shared/ids';
import '../../src/renderer/i18n';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const ORG_ID = 'org-alpha-1';
const TEAM_ID = 'team-research-1';
const TEAM_2_ID = 'team-quant-2';
const CEO_PROFILE_ID = parseProfileId('22222222-2222-4222-8222-222222222222');
const WORKER_PROFILE_ID = parseProfileId('33333333-3333-4333-8333-333333333333');
const WORKER_2_PROFILE_ID = parseProfileId('55555555-5555-4555-8555-555555555555');
const COLLAB_SESSION_ID = 'collab-session-99';
const STANDALONE_DAG_ID = parseDagRunId('44444444-4444-4444-8444-444444444444');

function makeCollabRun(): TeamActiveTaskSummary {
  return {
    dagRunId: COLLAB_SESSION_ID,
    entryKind: 'collab_session',
    collabSessionId: COLLAB_SESSION_ID,
    title: '매크로 리서치 합동 리뷰',
    runState: 'ACTIVE',
    isLive: true,
    turnsUsed: 7,
    maxTurns: 24,
    workingMemberCount: 2,
    completedMemberCount: 1,
    totalParticipatingCount: 3,
    updatedAtMs: 2_000,
  };
}

function makeStandaloneRun(): TeamActiveTaskSummary {
  return {
    dagRunId: STANDALONE_DAG_ID,
    entryKind: 'dag_run',
    title: '단독 백테스트 파이프라인',
    runState: 'SETTLED',
    isLive: false,
    turnsUsed: 3,
    maxTurns: 12,
    workingMemberCount: 0,
    completedMemberCount: 2,
    totalParticipatingCount: 2,
    updatedAtMs: 1_500,
  };
}

function makeLedger(): NativeOrganizationLedger {
  return {
    organization: {
      organizationId: ORG_ID,
      displayName: 'Quant Research Org',
      purpose: 'Multi-team quant execution',
      state: 'ACTIVE',
      revision: 1,
      orchestrator: {
        profileId: CEO_PROFILE_ID,
        participationId: 'part-ceo',
        displayName: 'CEO Neon',
        cliEngine: 'agy',
        modelId: 'gemini-4-neon',
        reasoningEffort: 'high',
      },
      createdAtMs: 1_000,
      updatedAtMs: 2_000,
      workspaceId: WORKSPACE_ID,
    },
    capacity: {
      teamsUsed: 1,
      teamsLimit: 8,
      agentsUsed: 2,
      agentsLimit: 16,
      teamMembersLimit: 8,
    },
    teams: [
      {
        team: {
          teamId: TEAM_ID,
          workspaceId: WORKSPACE_ID,
          name: '리서치팀',
          purpose: '거시·미시 분석',
          state: 'active',
          revision: 1,
          createdBy: {
            key: 'owner',
            displayName: 'Owner',
            participationId: null,
            profileId: null,
            participantId: null,
            sessionId: null,
          },
          createdAtMs: 1_000,
          updatedAtMs: 2_000,
          formedAtMs: 1_000,
        },
        maxMembers: 8,
        leadership: {
          state: 'LEADERLESS',
          leaderParticipationId: null,
          leaderProfileId: null,
          revision: 1,
          basis: 'CREATED',
          updatedAtMs: 1_000,
        },
        members: [
          {
            workspaceId: WORKSPACE_ID,
            participationId: 'part-worker-1',
            teamId: TEAM_ID,
            profileId: WORKER_PROFILE_ID,
            displayName: '전략 아키텍트',
            role: '전략 설계',
            personaSkillId: null,
            state: 'joined',
            revision: 1,
            joinedAtMs: 1_000,
            leftAtMs: null,
          },
        ],
      },
      {
        team: {
          teamId: TEAM_2_ID,
          workspaceId: WORKSPACE_ID,
          name: '퀀트팀',
          purpose: '백테스트·모의투자',
          state: 'active',
          revision: 1,
          createdBy: {
            key: 'owner',
            displayName: 'Owner',
            participationId: null,
            profileId: null,
            participantId: null,
            sessionId: null,
          },
          createdAtMs: 1_000,
          updatedAtMs: 2_000,
          formedAtMs: 1_000,
        },
        maxMembers: 8,
        leadership: {
          state: 'LEADERLESS',
          leaderParticipationId: null,
          leaderProfileId: null,
          revision: 1,
          basis: 'CREATED',
          updatedAtMs: 1_000,
        },
        members: [
          {
            workspaceId: WORKSPACE_ID,
            participationId: 'part-worker-2',
            teamId: TEAM_2_ID,
            profileId: WORKER_2_PROFILE_ID,
            displayName: '퀀트 백테스터',
            role: '백테스트',
            personaSkillId: null,
            state: 'joined',
            revision: 1,
            joinedAtMs: 1_000,
            leftAtMs: null,
          },
        ],
      },
    ],
  };
}

function makeGraph(
  availableRuns: readonly TeamActiveTaskSummary[],
  selectedRunId: string | null,
): OrganizationCollaborationGraph {
  return {
    units: [
      {
        unitId: 'org:orchestrator',
        kind: 'orchestrator',
        teamId: null,
        displayName: 'CEO Neon',
        subtitle: '오케스트레이터',
        modelLabel: 'Neon · high',
        status: 'working',
        workingCount: 1,
        memberCount: 1,
      },
      {
        unitId: `team:${TEAM_ID}`,
        kind: 'team',
        teamId: TEAM_ID,
        displayName: '리서치팀',
        subtitle: '거시·미시 분석',
        modelLabel: 'Sonnet 5.5',
        status: 'working',
        workingCount: 1,
        memberCount: 1,
      },
    ],
    edges: [],
    exchanges: [],
    availableRuns,
    selectedRunId,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('OrgRunFilterDropdown and collaboration run hard-delete', () => {
  it('renders Collab badge vs standalone DAG run, stops propagation on inline delete, and confirms deletion', async () => {
    const user = userEvent.setup();
    const collabRun = makeCollabRun();
    const dagRun = makeStandaloneRun();
    const onSelectRunId = vi.fn();
    const onDeleteRun = vi.fn(() => Promise.resolve());

    render(
      <OrgRunFilterDropdown
        availableRuns={[collabRun, dagRun]}
        selectedRunId={collabRun.dagRunId}
        onSelectRunId={onSelectRunId}
        onDeleteRun={onDeleteRun}
      />,
    );

    const trigger = screen.getByTestId('org-collab-run-filter');
    expect(trigger.textContent).toContain('Collab');
    expect(trigger.textContent).toContain('매크로 리서치 합동 리뷰');

    await user.click(trigger);
    const menu = screen.getByTestId('org-collab-run-filter-menu');
    expect(within(menu).getByTestId(`org-collab-run-option-${COLLAB_SESSION_ID}`).textContent).toContain('Collab');
    expect(within(menu).getByTestId(`org-collab-run-option-${STANDALONE_DAG_ID}`).textContent).not.toContain('Collab');

    await user.click(within(menu).getByTestId(`org-collab-run-delete-${COLLAB_SESSION_ID}`));
    expect(onSelectRunId).not.toHaveBeenCalled();
    expect(onDeleteRun).not.toHaveBeenCalled();

    const confirmBtn = screen.getByTestId('org-collab-run-confirm-delete');
    await user.click(confirmBtn);
    await waitFor(() => {
      expect(onDeleteRun).toHaveBeenCalledTimes(1);
    });
    expect(onDeleteRun).toHaveBeenCalledWith(collabRun);
  });

  it('wires collab_session DELETE and dag_run batch hard-delete endpoints and resets selected run', async () => {
    const user = userEvent.setup();
    const requests: Array<{ readonly method: string; readonly path: string; readonly body: unknown }> = [];
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
      const url = new URL(input);
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      requests.push({ method: init?.method ?? 'GET', path: url.pathname, body });
      if (url.pathname === `/orchestrations/organizations/${ORG_ID}/collaborations/${COLLAB_SESSION_ID}`) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              organizationId: ORG_ID,
              collabSessionId: COLLAB_SESSION_ID,
              deleted: true,
              deletedDagRunIds: [],
            }),
            { status: 200 },
          ),
        );
      }
      if (url.pathname === '/diagnostics/console/dag-run-records/delete') {
        return Promise.resolve(
          new Response(JSON.stringify({ deleted_dag_run_ids: [STANDALONE_DAG_ID] }), { status: 200 }),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    const collabRun = makeCollabRun();
    const dagRun = makeStandaloneRun();
    const onSelectRunId = vi.fn();

    render(
      <OrganizationTeamsTab
        ledger={makeLedger()}
        profiles={[]}
        readOnly={false}
        actions={{
          addMember: vi.fn(() => Promise.resolve()),
          removeMember: vi.fn(() => Promise.resolve()),
          retireTeam: vi.fn(() => Promise.resolve()),
          launchTeamDag: vi.fn(() => Promise.resolve()),
        }}
        onOpenBuilder={vi.fn()}
        collaborationGraph={makeGraph([collabRun, dagRun], COLLAB_SESSION_ID)}
        onSelectRunId={onSelectRunId}
        gatewayUrl="https://gw.test"
        liveSyncEnabled={false}
      />,
    );

    // 1. Delete selected collab_session -> DELETE /collaborations/{collabId} + selection reset
    await user.click(screen.getByTestId('org-collab-run-filter'));
    await user.click(screen.getByTestId(`org-collab-run-delete-${COLLAB_SESSION_ID}`));
    await user.click(screen.getByTestId('org-collab-run-confirm-delete'));

    await waitFor(() => {
      expect(
        requests.some(
          (req) =>
            req.method === 'DELETE' &&
            req.path === `/orchestrations/organizations/${ORG_ID}/collaborations/${COLLAB_SESSION_ID}`,
        ),
      ).toBe(true);
    });
    expect(onSelectRunId).toHaveBeenCalledWith(null);

    // 2. Delete standalone dag_run -> POST /diagnostics/console/dag-run-records/delete
    await user.click(screen.getByTestId('org-collab-run-filter'));
    await user.click(screen.getByTestId(`org-collab-run-delete-${STANDALONE_DAG_ID}`));
    await user.click(screen.getByTestId('org-collab-run-confirm-delete'));

    await waitFor(() => {
      expect(
        requests.some(
          (req) =>
            req.method === 'POST' &&
            req.path === '/diagnostics/console/dag-run-records/delete',
        ),
      ).toBe(true);
    });
    const dagDeleteReq = requests.find((req) => req.path === '/diagnostics/console/dag-run-records/delete');
    expect(dagDeleteReq?.body).toEqual({
      workspace_id: WORKSPACE_ID,
      dag_run_ids: [STANDALONE_DAG_ID],
    });
  });
});
