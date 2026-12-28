import { idleTeamsProjection, activeProfileView } from '../helpers/organizationProjection';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { GatewayHttpError } from '../../src/renderer/api/gatewayErrors';
import { decodeNativeOrganizationLedger } from '../../src/renderer/api/nativeOrganizationDecoders';
import { OrganizationModeView } from '../../src/renderer/components/center/OrganizationModeView';
import type { TeamLaunchDagRequest } from '../../src/renderer/components/center/organizationTeamExecution';
import { OrganizationTeamsTab } from '../../src/renderer/components/center/OrganizationTeamsTab';
import { TeamBuilderForm } from '../../src/renderer/components/center/TeamBuilderForm';
import { useNativeOrganizations } from '../../src/renderer/components/center/useNativeOrganizations';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import { expectRecord } from '../../src/shared/decode';
import {
  MEMBER_A_PROFILE_ID,
  MEMBER_B_PROFILE_ID,
  ORCH_PROFILE_ID,
  ORG_ID,
  PROJECT_ID,
  TEAM_ID,
  capacityWire,
  ledgerWire,
  organizationTeamWire,
  organizationWire,
  projectOrganizationWire,
  teamMutationWire,
} from '../fixtures/nativeOrganizationWire';

const PROJECT_ORGANIZATION_PATH = `/orchestrations/projects/${PROJECT_ID}/organization`;

const EXTRA_PROFILE_ID = '9d9d9d9d-9d9d-4d9d-8d9d-9d9d9d9d9d9d';
const SPARE_PROFILE_ID = 'aeaeaeae-aeae-4eae-8eae-aeaeaeaeaeae';

const PROFILES: readonly AgentProfileView[] = [
  activeProfileView(ORCH_PROFILE_ID, 'Astra'),
  activeProfileView(MEMBER_A_PROFILE_ID, 'Sol'),
  activeProfileView(MEMBER_B_PROFILE_ID, 'Luna'),
  activeProfileView(EXTRA_PROFILE_ID, 'Vega'),
  activeProfileView(SPARE_PROFILE_ID, 'Rigel'),
];

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly body: Record<string, unknown> | null;
}

type Route = (request: Seen) => Response | undefined;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function fakeGateway(route: Route): { client: GatewayClient; seen: Seen[] } {
  const seen: Seen[] = [];
  const client = new GatewayClient({
    baseUrl: 'https://gateway.test',
    fetchImpl: (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const raw = init?.body;
      const request: Seen = {
        method: init?.method ?? 'GET',
        path: new URL(url).pathname,
        body: typeof raw === 'string' ? expectRecord(JSON.parse(raw), 'body') : null,
      };
      seen.push(request);
      return Promise.resolve(route(request) ?? json({ code: 'NOT_FOUND', message: request.path }, 404));
    },
  });
  return { client, seen };
}

function Harness(props: {
  readonly client: GatewayClient;
  readonly onLaunchTeamDag?: (request: TeamLaunchDagRequest) => Promise<void>;
  readonly onCreated?: () => void;
}): ReactElement {
  const organizations = useNativeOrganizations(props.client, PROJECT_ID, props.onCreated ?? vi.fn());
  const { refresh } = organizations;
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return (
    <OrganizationModeView
      organizations={organizations}
      profiles={PROFILES}
      onLaunchTeamDag={props.onLaunchTeamDag ?? vi.fn(() => Promise.resolve())}
    />
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('Organization screen on native organizations', () => {
  it('shows the create area for a project without an organization, creates it with an Orchestrator, and lands on it', async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    let created: Record<string, unknown> | null = null;
    const { client, seen } = fakeGateway(({ path, body }) => {
      if (path === PROJECT_ORGANIZATION_PATH) return json(projectOrganizationWire(created));
      if (path === `${PROJECT_ORGANIZATION_PATH}/create` && body !== null) {
        created = organizationWire({
          organizationId: body.organizationId,
          displayName: body.displayName,
          purpose: body.purpose,
        });
        return json({ organization: created, replayed: false }, 201);
      }
      if (created !== null && path === `/orchestrations/organizations/${String(created.organizationId)}/ledger`) {
        return json({ organization: created, capacity: capacityWire({ teamsUsed: 0, agentsUsed: 1 }), teams: [] });
      }
      return undefined;
    });
    render(<Harness client={client} onCreated={onCreated} />);

    const empty = await screen.findByTestId('org-empty-state');
    expect(screen.queryByTestId('org-selector')).toBeNull();
    await user.click(within(empty).getByRole('button', { name: '오케스트레이터를 골라 조직 만들기' }));
    const flow = screen.getByRole('region', { name: '조직 만들기' });
    await user.type(within(flow).getByLabelText('이름'), 'Platform');
    await user.click(within(flow).getByRole('button', { name: '다음' }));
    await user.selectOptions(within(flow).getByLabelText('오케스트레이터'), ORCH_PROFILE_ID);
    await user.click(within(flow).getByRole('button', { name: '조직 만들기' }));

    expect(await screen.findByTestId('org-created-notice')).toBeTruthy();
    expect(screen.getByRole('button', { name: '첫 팀 꾸리기' })).toBeTruthy();
    expect(screen.getByTestId('org-orchestrator-name').textContent).toBe('Astra');
    const createBody = seen.find((r) => r.method === 'POST')?.body;
    expect(createBody).toMatchObject({ displayName: 'Platform', purpose: '', orchestratorProfileId: ORCH_PROFILE_ID });
    // The project list is re-read once the organization exists (wire §5).
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it('reloads the ledger on a stale revision, and leaves the opened team once the retry deleted it', async () => {
    const user = userEvent.setup();
    let serverRevision = 3;
    let deleted = false;
    const { client, seen } = fakeGateway(({ method, path, body }) => {
      if (path === PROJECT_ORGANIZATION_PATH) return json(projectOrganizationWire());
      if (path.endsWith('/ledger')) {
        return json(ledgerWire({ teams: deleted ? [] : [organizationTeamWire({ team: { revision: serverRevision } })] }));
      }
      if (method === 'POST' && path.endsWith('/delete')) {
        if (body?.expectedTeamRevision !== serverRevision) {
          return json({ code: 'STALE_TEAM_REVISION', message: 'stale', retryable: false }, 409);
        }
        deleted = true;
        return json(teamMutationWire(organizationTeamWire({ team: { revision: serverRevision + 1, state: 'retired' } })));
      }
      return undefined;
    });
    render(<Harness client={client} />);
    await screen.findByTestId(`org-team-leadership-${TEAM_ID}`);
    serverRevision = 4; // someone else changed the team after it was loaded
    const ledgerLoadsBefore = seen.filter((r) => r.path.endsWith('/ledger')).length;

    await user.click(screen.getByRole('button', { name: '팀 삭제' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '팀 삭제' }));

    expect((await screen.findByRole('alert')).textContent).toContain('작업하는 동안 이 팀이 바뀌었습니다');
    await waitFor(() => {
      expect(seen.filter((r) => r.path.endsWith('/ledger')).length).toBe(ledgerLoadsBefore + 1);
    });

    // The dialog stays open; its retry must send the reloaded revision.
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '팀 삭제' }));
    await waitFor(() => {
      expect(seen.filter((r) => r.path.endsWith('/delete')).map((r) => r.body?.expectedTeamRevision)).toEqual([3, 4]);
    });
    await waitFor(() => { expect(screen.queryByTestId(`org-team-leadership-${TEAM_ID}`)).toBeNull(); });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByText('아직 팀이 없습니다')).toBeTruthy();
  });

  it('launches a team DAG with organizationId and teamId, offering no project picker', async () => {
    const user = userEvent.setup();
    const onLaunchTeamDag = vi.fn<(request: TeamLaunchDagRequest) => Promise<void>>(() => Promise.resolve());
    const { client } = fakeGateway(({ path }) => {
      if (path === PROJECT_ORGANIZATION_PATH) return json(projectOrganizationWire());
      if (path.endsWith('/ledger')) return json(ledgerWire());
      return undefined;
    });
    render(<Harness client={client} onLaunchTeamDag={onLaunchTeamDag} />);

    await user.click(await screen.findByTestId(`org-launch-team-dag-${TEAM_ID}`));
    expect(screen.queryByTestId(`org-team-dag-project-${TEAM_ID}`)).toBeNull();
    const prompt = screen.getByTestId(`org-team-dag-prompt-${TEAM_ID}`);
    await user.clear(prompt);
    await user.type(prompt, 'Audit the release contracts');
    await user.click(screen.getByTestId(`org-team-dag-submit-${TEAM_ID}`));

    await waitFor(() => {
      expect(onLaunchTeamDag).toHaveBeenCalledTimes(1);
    });
    expect(onLaunchTeamDag.mock.calls[0]?.[0]).toMatchObject({
      organizationId: ORG_ID,
      teamId: TEAM_ID,
      prompt: 'Audit the release contracts',
      memberCount: 2,
    });
  });
});

describe('Team formation limits', () => {
  function ledgerAt(capacity: Record<string, unknown>): ReturnType<typeof decodeNativeOrganizationLedger> {
    return decodeNativeOrganizationLedger(ledgerWire({ capacity: capacityWire(capacity), teams: [] }), ORG_ID);
  }

  it('disables forming a team at the team cap', () => {
    const ledger = ledgerAt({ teamsUsed: 4, teamsLimit: 4 });
    render(
      <OrganizationTeamsTab
        ledger={ledger}
        profiles={PROFILES}
        {...idleTeamsProjection(ledger, PROFILES)}
        readOnly={false}
        actions={{ addMember: vi.fn(), removeMember: vi.fn(), deleteTeam: vi.fn(), launchTeamDag: vi.fn() }}
        onOpenBuilder={vi.fn()}
      />,
    );
    expect(screen.getByTestId<HTMLButtonElement>('org-form-team').disabled).toBe(true);
    expect(screen.getByTestId('org-team-create-block').textContent).toContain('팀 4개로 한도에 도달했습니다');
  });

  it('validates the form, stops picks at the agent cap, and maps a server cap error to the same wording', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() =>
      Promise.reject(new GatewayHttpError(409, 'ORG_TEAM_CAP_REACHED', 'team cap reached')),
    );
    // Orchestrator counted plus two free slots: a third new agent cannot be picked.
    render(
      <TeamBuilderForm
        ledger={ledgerAt({ teamsUsed: 0, agentsUsed: 22, agentsLimit: 24 })}
        profiles={PROFILES}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );
    const form = screen.getByRole('form', { name: '팀 꾸리기' });
    const submit = within(form).getByRole('button', { name: '팀 꾸리기' });
    expect(within(form).queryByRole('checkbox', { name: 'Astra을(를) 팀에 추가' })).toBeNull();

    await user.click(within(form).getByRole('checkbox', { name: 'Sol을(를) 팀에 추가' }));
    await user.click(within(form).getByRole('checkbox', { name: 'Luna을(를) 팀에 추가' }));
    expect(within(form).getByRole<HTMLInputElement>('checkbox', { name: 'Vega을(를) 팀에 추가' }).disabled).toBe(true);
    expect(within(form).getByRole('status').textContent).toContain('에이전트 한도(24명)');

    await user.type(within(form).getByLabelText('팀 이름'), 'Review team');
    expect(submit).toHaveProperty('disabled', true);
    await user.type(within(form).getByLabelText('목적'), 'Review contracts');
    await user.type(within(form).getByLabelText('Sol의 역할 이름'), 'x'.repeat(65));
    expect(submit).toHaveProperty('disabled', true);
    await user.clear(within(form).getByLabelText('Sol의 역할 이름'));
    await user.type(within(form).getByLabelText('Sol의 역할 이름'), 'Reviewer');
    await user.click(submit);

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Review team',
      purpose: 'Review contracts',
      maxMembers: 8,
      members: [
        { profileId: MEMBER_A_PROFILE_ID, role: 'Reviewer', personaSkillId: null },
        { profileId: MEMBER_B_PROFILE_ID, role: null, personaSkillId: null },
      ],
    });
    expect((await within(form).findByRole('alert')).textContent).toBe(
      '이 조직은 이미 팀 한도에 도달했습니다.',
    );
  });

  it("never shows project A's organization after the user moved to project B, however late A's read answers", async () => {
    const projectB = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
    const lateA: { resolve: ((response: Response) => void) | null } = { resolve: null };
    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        if (path === PROJECT_ORGANIZATION_PATH) {
          return new Promise<Response>((resolve) => {
            lateA.resolve = resolve;
          });
        }
        if (path === `/orchestrations/projects/${projectB}/organization`) {
          return Promise.resolve(json({ ...projectOrganizationWire(null), projectId: projectB }));
        }
        if (path === `/orchestrations/organizations/${ORG_ID}/ledger`) return Promise.resolve(json(ledgerWire()));
        return Promise.resolve(json({ code: 'NOT_FOUND', message: path }, 404));
      },
    });
    function Switching(props: { readonly projectId: string }): ReactElement {
      const organizations = useNativeOrganizations(client, props.projectId, vi.fn());
      const { refresh } = organizations;
      useEffect(() => {
        void refresh();
      }, [refresh, props.projectId]);
      return <OrganizationModeView organizations={organizations} profiles={PROFILES} onLaunchTeamDag={vi.fn()} />;
    }

    const { rerender } = render(<Switching projectId={PROJECT_ID} />);
    await waitFor(() => {
      expect(lateA.resolve).not.toBeNull();
    });
    rerender(<Switching projectId={projectB} />);
    expect(await screen.findByTestId('org-empty-state')).toBeTruthy();

    lateA.resolve?.(json(projectOrganizationWire()));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByTestId('org-empty-state')).toBeTruthy();
    expect(screen.queryByText('Platform')).toBeNull();
  });
});
