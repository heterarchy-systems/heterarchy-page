import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CreateScheduleRequest } from '../../src/renderer/api/types';
import { parseLocationId, parseLocationRevision, parseWorkspaceId, parseWorkspaceRevision } from '../../src/shared/ids';
import {
  ScheduledCreateForm,
  type ScheduledCreateFormProps,
} from '../../src/renderer/components/center/ScheduledCreateForm';

afterEach(() => cleanup());

function formProps(
  onCreateSchedule: (request: CreateScheduleRequest) => Promise<void>,
  scope: ScheduledCreateFormProps['activeWorkspaceScope'] = null,
): ScheduledCreateFormProps {
  return {
    activeWorkspaceId: '11111111-1111-4111-8111-111111111111',
    activeWorkspaceName: 'Herterarchy',
    activeWorkspacePath: '/workspace/herterarchy',
    activeWorkspaceScope: scope,
    skillPackages: [],
    defaultSelection: {
      modelId: 'gpt-6.2-astra',
      provider: 'codex',
      effect: 'high',
      fastMode: false,
    },
    defaultChatApprovalMode: 'ask_for_approval',
    defaultSwarmApprovalMode: 'ask_for_approval',
    defaultSwarmCount: 3,
    defaultSwarmSlots: [],
    excludedModelIds: [],
    onCreateSchedule,
    onClose: vi.fn(),
  };
}

describe('ScheduledCreateForm', () => {
  it('saves a discussion for the selected daily time and supports round and web search options', async () => {
    const user = userEvent.setup();
    const onCreateSchedule = vi.fn<(request: CreateScheduleRequest) => Promise<void>>().mockResolvedValue(undefined);
    render(<ScheduledCreateForm {...formProps(onCreateSchedule)} />);

    await user.type(screen.getByLabelText('예약 이름'), '밤 토론');
    await user.selectOptions(screen.getByLabelText('실행 방식'), 'discussion');
    fireEvent.change(screen.getByLabelText('실행 시각'), { target: { value: '22:00' } });
    await user.type(screen.getByLabelText('토론 주제'), '다음 분기 제품 우선순위를 토론해줘');

    expect(screen.getByText(/gpt-6.2-sol.*gpt-6.2-astra.*gpt-6.1-terra/)).toBeTruthy();
    expect(screen.getByText(/3라운드.*웹 검색 끔/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '4R' }));
    await user.click(screen.getByRole('button', { name: '웹 검색 끔' }));
    expect(screen.getByText(/4라운드.*웹 검색 켜짐/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '토론 예약 저장' }));

    await waitFor(() => expect(onCreateSchedule).toHaveBeenCalledTimes(1));
    const saved = onCreateSchedule.mock.calls[0]?.[0];
    expect(saved?.frequencyLabel).toBe('매일 22:00');
    const trigger = saved?.trigger;
    expect(trigger?.kind).toBe('cron');
    if (trigger?.kind !== 'cron') throw new Error('Expected recurring trigger');
    expect(trigger.cronExpression).toBe('0 22 * * *');
    const action = saved?.action;
    expect(action?.kind).toBe('discussion');
    if (action?.kind !== 'discussion') throw new Error('Expected discussion action');
    expect(action.request.goal).toBe('다음 분기 제품 우선순위를 토론해줘');
    expect(action.request.maxRounds).toBe(4);
    expect(action.request.enableWebSearch).toBe(true);
  });

  it('blocks Swarm scheduling only when no registered workspace is selected and requires zero manual UUIDs', async () => {
    const user = userEvent.setup();
    const onCreateSchedule = vi.fn<(request: CreateScheduleRequest) => Promise<void>>().mockResolvedValue(undefined);
    const { container } = render(<ScheduledCreateForm {...formProps(onCreateSchedule)} />);

    await user.selectOptions(screen.getByLabelText('실행 방식'), 'swarm');

    expect(screen.getByText('등록된 Heterarchy 워크스페이스를 선택해야 Swarm을 예약할 수 있습니다.')).toBeTruthy();
    expect(container.textContent).not.toContain('Forge Writer Lease ID');
    expect(screen.getByRole('button', { name: 'Swarm 예약 저장' }).hasAttribute('disabled')).toBe(true);
    expect(onCreateSchedule).not.toHaveBeenCalled();
  });

  it('saves lease-free read-only Swarm schedules directly when a registered workspace is active', async () => {
    const user = userEvent.setup();
    const onCreateSchedule = vi.fn<(request: CreateScheduleRequest) => Promise<void>>().mockResolvedValue(undefined);
    const scope = {
      workspace_id: parseWorkspaceId('11111111-1111-4111-8111-111111111111'),
      workspace_revision: parseWorkspaceRevision(4),
      locator: {
        location_id: parseLocationId('22222222-2222-4222-8222-222222222222'),
        expected_revision: parseLocationRevision(2),
        relative_root: 'project',
      },
    };
    render(<ScheduledCreateForm {...formProps(onCreateSchedule, scope)} skillPackages={[{
      packageId: 'code_core_skills',
      displayName: 'Core code',
      description: 'Workspace harness skills',
      skillIds: ['rust-engineering'],
      updatedAtMs: 1,
    }]} />);

    await user.type(screen.getByLabelText('예약 이름'), 'Workspace swarm');
    await user.selectOptions(screen.getByLabelText('실행 방식'), 'swarm');
    await user.selectOptions(screen.getByLabelText('스킬 패키지'), 'code_core_skills');
    await user.type(screen.getByLabelText('Swarm 작업 지시'), 'Review the next milestone.');
    await user.click(screen.getByRole('button', { name: 'Swarm 예약 저장' }));

    await waitFor(() => expect(onCreateSchedule).toHaveBeenCalledTimes(1));
    const saved = onCreateSchedule.mock.calls[0]?.[0];
    expect(saved?.workspaceId).toBe(scope.workspace_id);
    expect(saved?.skillPackageId).toBe('code_core_skills');
    const action = saved?.action;
    expect(action?.kind).toBe('swarm');
    if (action?.kind !== 'swarm') throw new Error('Expected Swarm action');
    expect(action.request.scope).toEqual(scope);
    expect(action.request.authority).toBeNull();
    expect(action.request.approval_mode).toBe('ask_for_approval');
    expect(action.request.autonomous_coordinator).toBe(true);
  });

  it('normalizes empty workspaceName to Personal and supports ephemeral write lease plus staged DAG mode', async () => {
    const user = userEvent.setup();
    const onCreateSchedule = vi.fn<(request: CreateScheduleRequest) => Promise<void>>().mockResolvedValue(undefined);
    const scope = {
      workspace_id: parseWorkspaceId('11111111-1111-4111-8111-111111111111'),
      workspace_revision: parseWorkspaceRevision(4),
      locator: {
        location_id: parseLocationId('22222222-2222-4222-8222-222222222222'),
        expected_revision: parseLocationRevision(2),
        relative_root: 'project',
      },
    };
    render(
      <ScheduledCreateForm
        {...formProps(onCreateSchedule, scope)}
        activeWorkspaceName=""
      />,
    );

    await user.type(screen.getByLabelText('예약 이름'), 'Staged DAG schedule');
    await user.selectOptions(screen.getByLabelText('실행 방식'), 'swarm');
    await user.click(screen.getByRole('button', { name: '단계형 DAG (3-Wave)' }));
    await user.click(screen.getByRole('button', { name: '단기 쓰기 Lease 자동 발급·반납' }));
    await user.type(screen.getByLabelText('Swarm 작업 지시'), 'Run 3-wave verification.');
    await user.click(screen.getByRole('button', { name: 'DAG 예약 저장' }));

    await waitFor(() => expect(onCreateSchedule).toHaveBeenCalledTimes(1));
    const saved = onCreateSchedule.mock.calls[0]?.[0];
    expect(saved?.workspaceName).toBe('Personal');
    if (saved?.action.kind !== 'swarm') throw new Error('Expected Swarm/DAG action');
    expect(saved.action.request.staged_dag_waves).toBe(true);
    expect(saved.action.request.authority).toBeNull();
    expect(saved.action.request.approval_mode).toBe('approve_for_me');
  });
});
