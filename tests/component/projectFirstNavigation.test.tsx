import { act, cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import type { ScheduledJobItem } from '../../src/renderer/api/types';
import { useProjectSelection } from '../../src/renderer/app/projectSelection';
import { TEST_PROJECT, rememberSelectedProject } from '../fixtures/consoleProject';

const ALPHA_ID = '1a1a1a1a-1a1a-4a1a-8a1a-1a1a1a1a1a1a';
const GONE_ID = '2b2b2b2b-2b2b-4b2b-8b2b-2b2b2b2b2b2b';
const BETA_ID = '3c3c3c3c-3c3c-4c3c-8c3c-3c3c3c3c3c3c';

type ExtraRoute = (method: string, path: string, body: unknown) => Response | undefined;

/** A reachable gateway whose project list read answers `projects`, or 500 when `projects` is null. */
function gatewayListing(projects: readonly Record<string, unknown>[] | null, extra?: ExtraRoute): GatewayClient {
  return new GatewayClient({
    baseUrl: 'https://gateway.test',
    fetchImpl: (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';
      const path = new URL(url).pathname;
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      const routed = extra?.(method, path, body);
      if (routed !== undefined) return Promise.resolve(routed);
      if (path === '/healthz') {
        return Promise.resolve(new Response(JSON.stringify({ status: 'alive', request_id: 'req-hz' }), { status: 200 }));
      }
      if (path === '/diagnostics/console/projects' && method === 'GET') {
        return Promise.resolve(
          projects === null
            ? new Response(JSON.stringify({ code: 'UPSTREAM_UNAVAILABLE', message: 'down' }), { status: 500 })
            : new Response(JSON.stringify({ projects }), { status: 200 }),
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    },
  });
}

function projectWire(projectId: string, workspaceId: string, name: string): Record<string, unknown> {
  return {
    project_id: projectId,
    workspace_id: workspaceId,
    display_name: name,
    host_path: `/tmp/${name}`,
    created_at_ms: 1,
    updated_at_ms: 1,
  };
}

function scheduleItem(scheduleId: string, workspaceId: string | null): ScheduledJobItem {
  return {
    scheduleId,
    title: `Schedule ${scheduleId}`,
    workspaceId,
    workspaceName: '',
    promptText: `Prompt ${scheduleId}`,
    cronExpression: '0 9 * * 1',
    frequencyLabel: '매주 월요일 09:00',
    skillPackageId: null,
    enabled: true,
    lastRunAtMs: null,
    lastRunStatus: null,
    createdAtMs: 1,
    updatedAtMs: 1,
    teamId: null,
    teamName: null,
    organizationId: null,
    createdByKind: 'user',
    sourceSessionId: null,
    approvalState: 'approved',
    escalationReason: null,
    injectPriorSummary: true,
    trigger: { kind: 'cron', cronExpression: '0 9 * * 1', timezone: 'Asia/Seoul' },
    action: null,
    nextRunAtMs: null,
    lastOccurrence: null,
    recentOccurrences: [],
  };
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('Project-first navigation', () => {
  it('starts at the workspace list even after a prior selection and opens global settings without provisioning', async () => {
    const user = userEvent.setup();
    rememberSelectedProject(BETA_ID);
    const requests: string[] = [];
    const client = gatewayListing([projectWire(ALPHA_ID, ALPHA_ID, 'alpha'), projectWire(BETA_ID, BETA_ID, 'beta')], (method, path) => {
      if (method === 'POST' && path.endsWith('/ensure-scope')) requests.push(path);
      return undefined;
    });
    render(<App client={client} />);
    const gate = await screen.findByTestId('project-gate');
    const recent = await within(gate).findByTestId(`open-workspace-${BETA_ID}`);
    expect(within(gate).getAllByTestId(/^open-workspace-/)[0]).toBe(recent);
    expect(screen.queryByTestId('project-home-view')).toBeNull();
    expect(screen.queryByLabelText('프롬프트 입력')).toBeNull();
    await user.click(within(gate).getByRole('button', { name: '전역 설정' }));
    expect(await screen.findByTestId('settings-section-cli')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '워크스페이스 목록' }));
    expect(await screen.findByTestId('project-gate')).toBeTruthy();
    expect(requests).toEqual([]);
    await user.click(screen.getByTestId(`open-workspace-${ALPHA_ID}`));
    expect(await screen.findByTestId('project-home-view')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '워크스페이스 목록' }));
    expect(screen.getAllByTestId(/^open-workspace-/)[0]?.textContent).toContain('alpha');
  });

  it('protects workspace removal with cancellation, exact name matching and a visible server refusal', async () => {
    const user = userEvent.setup();
    const removed: unknown[] = [];
    const client = gatewayListing([projectWire(BETA_ID, ALPHA_ID, 'Beta')], (method, path, body) => {
      if (method !== 'POST' || !path.endsWith('/batch-delete')) return undefined;
      removed.push(body);
      return Response.json({ code: 'PROJECT_DELETE_TARGET_CHANGED', message: 'stale' }, { status: 409 });
    });
    render(<App client={client} />);
    const remove = await screen.findByTestId(`remove-workspace-${BETA_ID}`);
    await user.click(remove);
    const prompt = await screen.findByRole('dialog');
    expect(prompt.textContent).toContain('원본 폴더');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(remove);
    await user.click(screen.getByRole('button', { name: '계속' }));
    const name = screen.getByLabelText('워크스페이스 이름');
    const confirm = screen.getByRole('button', { name: '워크스페이스 삭제' });
    await user.type(name, 'beta');
    expect(confirm.hasAttribute('disabled')).toBe(true);
    expect(removed).toEqual([]);
    await user.clear(name);
    await user.type(name, 'Beta');
    await user.dblClick(confirm);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(removed).toHaveLength(1);
    expect(confirm.hasAttribute('disabled')).toBe(true);
    await user.click(screen.getByRole('button', { name: '완료' }));
    expect(screen.getByTestId(`open-workspace-${BETA_ID}`)).toBeTruthy();
  });

  it('clears a remembered project the gateway no longer lists, says why, and opens a chosen project on 홈', async () => {
    const user = userEvent.setup();
    rememberSelectedProject(GONE_ID);
    const alpha = {
      project_id: ALPHA_ID,
      workspace_id: ALPHA_ID,
      display_name: 'alpha',
      host_path: '/tmp/alpha',
      created_at_ms: 1,
      updated_at_ms: 1,
    };
    render(
      <App
        client={gatewayListing([alpha])}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        initialCenterView="organization"
      />,
    );

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    expect(await within(sidebar).findByText('고른 프로젝트가 더 이상 없어 선택을 해제했습니다')).toBeTruthy();
    expect(window.localStorage.getItem('heterarchy:selected-project:v1')).toBeNull();
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    expect(within(nav).queryByRole('group')).toBeNull();
    // Nothing is auto-selected: the project views wait behind the gate and no composer is offered.
    expect(within(screen.getByTestId('project-gate')).getByRole('heading').textContent).toBe('워크스페이스를 선택하세요');
    expect(screen.queryByLabelText('프롬프트 입력')).toBeNull();

    await user.selectOptions(within(sidebar).getByTestId('project-switcher'), ALPHA_ID);
    await waitFor(() => {
      expect(within(nav).getByRole('group', { name: 'alpha' })).toBeTruthy();
    });
    expect(within(nav).getByRole('button', { name: '홈' }).getAttribute('aria-current')).toBe('page');
    expect(screen.queryByTestId('project-gate')).toBeNull();
    expect(screen.getByLabelText('프롬프트 입력')).toBeTruthy();
    expect(window.localStorage.getItem('heterarchy:selected-project:v1')).toBe(ALPHA_ID);
  });

  it('shows only the first-run screen in the center when the gateway lists no project', async () => {
    render(
      <App
        client={gatewayListing([])}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        initialCenterView="empty"
      />,
    );
    const gate = await screen.findByTestId('project-gate');
    await waitFor(() => {
      expect(within(gate).getByRole('heading').textContent).toBe('워크스페이스를 선택하세요');
    });
    expect(within(gate).getByRole('button', { name: '워크스페이스 등록' })).toBeTruthy();
    expect(screen.queryByLabelText('프롬프트 입력')).toBeNull();
    expect(within(screen.getByLabelText('프로젝트와 최근 스레드')).getByRole('status').textContent).toBe(
      '등록된 프로젝트가 없습니다',
    );
  });

  it('reports a failed first project-list read without offering registration', async () => {
    render(
      <App
        client={gatewayListing(null)}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        initialCenterView="empty"
      />,
    );
    const gate = await screen.findByTestId('project-gate');
    expect(await within(gate).findByRole('alert')).toBeTruthy();
    expect(within(gate).getByRole('alert').textContent).toBe('프로젝트 목록을 불러오지 못했습니다');
    expect(within(gate).getByRole('button', { name: '다시 시도' })).toBeTruthy();
    expect(within(gate).queryByRole('button', { name: '워크스페이스 등록' })).toBeNull();
    expect(screen.queryByLabelText('프롬프트 입력')).toBeNull();
  });

  it('keeps the selected project and the last list when a later re-read fails', () => {
    const { result } = renderHook(() => useProjectSelection());
    act(() => {
      result.current.applyProjectList([TEST_PROJECT]);
      result.current.selectProject(TEST_PROJECT.projectId);
    });
    let stillSelected: unknown = null;
    act(() => {
      stillSelected = result.current.applyProjectList(null);
    });
    expect(stillSelected).toEqual(TEST_PROJECT);
    expect(result.current.selectedProject).toEqual(TEST_PROJECT);
    expect(result.current.projects).toEqual({ status: 'ready', projects: [TEST_PROJECT] });
    expect(result.current.readFailed).toBe(true);
  });

  it('keeps the second of two projects sharing a workspace selected, and deletes that project', async () => {
    const user = userEvent.setup();
    const deleted: unknown[] = [];
    const listed = [projectWire(ALPHA_ID, ALPHA_ID, 'alpha'), projectWire(BETA_ID, ALPHA_ID, 'beta')];
    const client = gatewayListing(listed, (method, path, body) => {
      if (method !== 'POST' || path !== '/diagnostics/console/projects/batch-delete') return undefined;
      deleted.push(body);
      return new Response(JSON.stringify({ projects: [listed[0]], hidden_workspace_ids: [] }), { status: 200 });
    });
    render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        initialCenterView="empty"
      />,
    );
    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    const switcher = await within(sidebar).findByTestId('project-switcher');
    await waitFor(() => {
      expect(within(switcher).getAllByRole('option')).toHaveLength(3);
    });
    await user.selectOptions(switcher, BETA_ID);
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    await user.click(within(nav).getByRole('button', { name: '스케줄' }));
    await user.click(within(nav).getByRole('button', { name: '대화' }));
    expect(within(nav).getByRole('group', { name: 'beta' })).toBeTruthy();
    expect(within(screen.getByLabelText('프로젝트와 최근 스레드')).getByTestId<HTMLSelectElement>('project-switcher').value).toBe(
      BETA_ID,
    );

    const [deleteButton] = screen.getAllByTestId(/^delete-project-/);
    if (deleteButton === undefined) throw new Error('Expected the project row delete button');
    await user.click(deleteButton);
    await user.click(await screen.findByRole('button', { name: '계속' }));
    await user.type(screen.getByLabelText('워크스페이스 이름'), 'beta');
    await user.click(screen.getByRole('button', { name: '워크스페이스 삭제' }));
    await waitFor(() => {
      expect(deleted).toEqual([{
        project_ids: [BETA_ID],
        expected_project: { project_id: BETA_ID, workspace_id: ALPHA_ID, display_name: 'beta', host_path: '/tmp/beta' },
      }]);
    });
  });

  it("lists only the project's schedules and keeps schedules outside every project pausable and deletable", async () => {
    const user = userEvent.setup();
    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });
    const inProject = scheduleItem('in-project', TEST_PROJECT.workspaceId);
    const noWorkspace = scheduleItem('no-workspace', null);
    const unlisted = scheduleItem('unlisted', '4d4d4d4d-4d4d-4d4d-8d4d-4d4d4d4d4d4d');
    const all = { schedules: [inProject, noWorkspace, unlisted] };
    vi.spyOn(client, 'fetchSchedules').mockResolvedValue(all);
    const toggle = vi.spyOn(client, 'toggleSchedule').mockResolvedValue(all);
    const remove = vi.spyOn(client, 'deleteSchedule').mockResolvedValue({ schedules: [inProject, noWorkspace] });
    render(<App client={client} initialCenterView="scheduled" skipInitialFetch={true} initialProject={TEST_PROJECT} />);

    await user.click(screen.getByRole('button', { name: '예약 목록 새로고침' }));
    const list = await screen.findByTestId('scheduled-jobs-list');
    expect(within(list).getByTestId('scheduled-job-card-in-project')).toBeTruthy();
    expect(within(list).queryByTestId('scheduled-job-card-no-workspace')).toBeNull();
    expect(within(list).queryByTestId('scheduled-job-card-unlisted')).toBeNull();

    const outside = screen.getByRole('region', { name: '프로젝트 밖 스케줄' });
    const unlistedCard = within(outside).getByTestId('scheduled-job-card-unlisted');
    expect(within(outside).getByTestId('scheduled-job-card-no-workspace')).toBeTruthy();
    // Pause/resume and delete only: such a schedule is neither edited nor run from here.
    expect(within(unlistedCard).queryByTestId('schedule-edit-unlisted')).toBeNull();
    expect(within(unlistedCard).queryByRole('button', { name: '지금 실행' })).toBeNull();
    await user.click(within(unlistedCard).getByRole('button', { name: '새 실행 일시중지' }));
    expect(toggle).toHaveBeenCalledWith('unlisted', false);
    await user.click(within(unlistedCard).getByRole('button', { name: '삭제' }));
    expect(remove).toHaveBeenCalledWith('unlisted');
    await waitFor(() => {
      expect(screen.queryByTestId('scheduled-job-card-unlisted')).toBeNull();
    });
  });
});
