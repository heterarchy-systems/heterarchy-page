import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  CreateScheduleRequest,
  ScheduledJobItem,
  UpdateScheduleRequest,
} from '../../src/renderer/api/types';
import { decodeNativeOrganizationLedger } from '../../src/renderer/api/nativeOrganizationDecoders';
import { parseLocationId, parseLocationRevision, parseWorkspaceId, parseWorkspaceRevision } from '../../src/shared/ids';
import { ORG_ID, TEAM_ID, ledgerWire } from '../fixtures/nativeOrganizationWire';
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
    defaultDagApprovalMode: 'ask_for_approval',
    defaultDagCount: 3,
    defaultDagSlots: [],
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

  it('blocks DAG scheduling only when no registered workspace is selected and requires zero manual UUIDs', async () => {
    const user = userEvent.setup();
    const onCreateSchedule = vi.fn<(request: CreateScheduleRequest) => Promise<void>>().mockResolvedValue(undefined);
    const { container } = render(<ScheduledCreateForm {...formProps(onCreateSchedule)} />);

    await user.selectOptions(screen.getByLabelText('실행 방식'), 'dag');

    expect(screen.getByText(/DAG 실행은 프로젝트 안에서 작업하므로 프로젝트가 필요합니다/)).toBeTruthy();
    expect(container.textContent).not.toContain('Forge Writer Lease ID');
    expect(screen.getByRole('button', { name: 'DAG 예약 저장' }).hasAttribute('disabled')).toBe(true);
    expect(onCreateSchedule).not.toHaveBeenCalled();
  });

  it('saves lease-free read-only DAG schedules directly when a registered workspace is active', async () => {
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

    await user.type(screen.getByLabelText('예약 이름'), 'Workspace dag');
    await user.selectOptions(screen.getByLabelText('실행 방식'), 'dag');
    await user.selectOptions(screen.getByLabelText('스킬 패키지'), 'code_core_skills');
    await user.type(screen.getByLabelText('DAG 작업 지시'), 'Review the next milestone.');
    await user.click(screen.getByRole('button', { name: 'DAG 예약 저장' }));

    await waitFor(() => expect(onCreateSchedule).toHaveBeenCalledTimes(1));
    const saved = onCreateSchedule.mock.calls[0]?.[0];
    expect(saved?.workspaceId).toBe(scope.workspace_id);
    expect(saved?.skillPackageId).toBe('code_core_skills');
    const action = saved?.action;
    expect(action?.kind).toBe('dag');
    if (action?.kind !== 'dag') throw new Error('Expected DAG action');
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
    await user.selectOptions(screen.getByLabelText('실행 방식'), 'dag');
    expect(screen.getByText('단계형 DAG (3-Wave)')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '단기 쓰기 Lease 자동 발급·반납' }));
    await user.type(screen.getByLabelText('DAG 작업 지시'), 'Run 3-wave verification.');
    await user.click(screen.getByRole('button', { name: 'DAG 예약 저장' }));

    await waitFor(() => expect(onCreateSchedule).toHaveBeenCalledTimes(1));
    const saved = onCreateSchedule.mock.calls[0]?.[0];
    expect(saved?.workspaceName).toBe('Personal');
    if (saved?.action.kind !== 'dag') throw new Error('Expected DAG action');
    expect(saved.action.request.staged_dag_waves).toBe(true);
    expect(saved.action.request.authority).toBeNull();
    expect(saved.action.request.approval_mode).toBe('approve_for_me');
  });

  it('supports team binding, prior summary toggle, weekday/custom 5-field cron validation, and editing existing schedules', async () => {
    const user = userEvent.setup();
    const onCreateSchedule = vi.fn<(request: CreateScheduleRequest) => Promise<void>>().mockResolvedValue(undefined);
    render(
      <ScheduledCreateForm
        {...formProps(onCreateSchedule)}
        organizationSource={{
          ledger: decodeNativeOrganizationLedger(ledgerWire(), ORG_ID),
        }}
      />,
    );

    await user.type(screen.getByLabelText('예약 이름'), '팀 평일 스탠드업');
    await user.selectOptions(screen.getByLabelText('팀'), TEAM_ID);
    expect(screen.getByText(/실행 시점의 팀 구성으로 실행됩니다/)).toBeTruthy();

    // Test custom 5-field cron rejection then valid weekday cron
    await user.selectOptions(screen.getByLabelText('반복 주기'), 'custom');
    const cronInput = screen.getByLabelText(/5필드 Cron 표현식/);
    await user.clear(cronInput);
    await user.type(cronInput, '60 9 * * *');
    await user.type(screen.getByLabelText('대화 메시지'), '오늘 실험 리스크 점검');
    await user.click(screen.getByRole('button', { name: '대화 예약 저장' }));
    expect(onCreateSchedule).not.toHaveBeenCalled();
    expect(screen.getAllByText(/올바른 5필드 Cron 표현식/).length).toBeGreaterThan(0);

    await user.selectOptions(screen.getByLabelText('반복 주기'), 'weekdays');
    fireEvent.change(screen.getByLabelText('실행 시각'), { target: { value: '09:30' } });
    await user.click(screen.getByLabelText(/이전 실행 결과 요약 이어받기/));
    await user.click(screen.getByRole('button', { name: '대화 예약 저장' }));

    await waitFor(() => expect(onCreateSchedule).toHaveBeenCalledTimes(1));
    const created = onCreateSchedule.mock.calls[0]?.[0];
    expect(created?.teamId).toBe(TEAM_ID);
    expect(created?.teamName).toBe('Review team');
    expect(created?.organizationId).toBe(ORG_ID);
    expect(created?.injectPriorSummary).toBe(false);
    expect(created?.frequencyLabel).toBe('평일(월~금) 09:30');
    if (created?.trigger.kind !== 'cron') throw new Error('Expected cron trigger');
    expect(created.trigger.cronExpression).toBe('30 9 * * 1-5');

    cleanup();

    // Edit existing schedule via onUpdateSchedule
    const onUpdateSchedule = vi
      .fn<(scheduleId: string, request: UpdateScheduleRequest) => Promise<void>>()
      .mockResolvedValue(undefined);
    const existingJob: ScheduledJobItem = {
      scheduleId: 'sched-existing',
      title: '기존 6시간 점검',
      workspaceId: '11111111-1111-4111-8111-111111111111',
      workspaceName: 'Herterarchy',
      promptText: '기존 점검 프롬프트',
      cronExpression: '0 */6 * * *',
      frequencyLabel: '매 6시간마다',
      skillPackageId: null,
      enabled: true,
      lastRunAtMs: null,
      lastRunStatus: null,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
      teamId: 'team-retired',
      teamName: 'Legacy Research Team',
      organizationId: null,
      createdByKind: 'agent_mcp',
      sourceSessionId: null,
      approvalState: 'pending_ceo_approval',
      escalationReason: '점검 필요',
      injectPriorSummary: true,
      trigger: { kind: 'cron', cronExpression: '0 */6 * * *', timezone: 'Asia/Seoul' },
      action: null,
      nextRunAtMs: null,
      lastOccurrence: null,
      recentOccurrences: [],
    };

    render(
      <ScheduledCreateForm
        {...formProps(onCreateSchedule)}
        editingJob={existingJob}
        onUpdateSchedule={onUpdateSchedule}
      />,
    );

    const nameInput = screen.getByLabelText('예약 이름');
    await user.clear(nameInput);
    await user.type(nameInput, '수정된 4시간 점검');
    await user.selectOptions(screen.getByLabelText('시간 간격'), '4');
    await user.click(screen.getByRole('button', { name: '대화 예약 수정' }));

    await waitFor(() => expect(onUpdateSchedule).toHaveBeenCalledTimes(1));
    const [updatedId, updatePayload] = onUpdateSchedule.mock.calls[0] ?? [];
    expect(updatedId).toBe('sched-existing');
    expect(updatePayload?.title).toBe('수정된 4시간 점검');
    expect(updatePayload?.teamId).toBe('team-retired');
    expect(updatePayload?.teamName).toBe('Legacy Research Team');
    expect(updatePayload?.organizationId).toBeNull();
    expect(updatePayload?.frequencyLabel).toBe('매 4시간마다');
    if (updatePayload?.trigger.kind !== 'cron') throw new Error('Expected cron trigger');
    expect(updatePayload.trigger.cronExpression).toBe('0 */4 * * *');
  });

  it("keeps an edited team schedule's team and organization while the organization is not loaded", async () => {
    const user = userEvent.setup();
    const onUpdateSchedule = vi
      .fn<(scheduleId: string, request: UpdateScheduleRequest) => Promise<void>>()
      .mockResolvedValue(undefined);
    const teamJob: ScheduledJobItem = {
      scheduleId: 'sched-team',
      title: '팀 점검',
      workspaceId: '11111111-1111-4111-8111-111111111111',
      workspaceName: 'Herterarchy',
      promptText: '팀 점검 프롬프트',
      cronExpression: '0 */6 * * *',
      frequencyLabel: '매 6시간마다',
      skillPackageId: null,
      enabled: true,
      lastRunAtMs: null,
      lastRunStatus: null,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
      teamId: TEAM_ID,
      teamName: 'Review team',
      organizationId: ORG_ID,
      createdByKind: 'user',
      sourceSessionId: null,
      approvalState: 'approved',
      escalationReason: null,
      injectPriorSummary: true,
      trigger: { kind: 'cron', cronExpression: '0 */6 * * *', timezone: 'Asia/Seoul' },
      action: null,
      nextRunAtMs: null,
      lastOccurrence: null,
      recentOccurrences: [],
    };
    render(
      <ScheduledCreateForm
        {...formProps(vi.fn())}
        organizationSource={{ ledger: null }}
        editingJob={teamJob}
        onUpdateSchedule={onUpdateSchedule}
      />,
    );

    await user.clear(screen.getByLabelText('예약 이름'));
    await user.type(screen.getByLabelText('예약 이름'), '팀 점검 수정');
    await user.click(screen.getByRole('button', { name: '대화 예약 수정' }));

    await waitFor(() => expect(onUpdateSchedule).toHaveBeenCalledTimes(1));
    // Whether the team still belongs to the project is the gateway's call (409), not the form's.
    expect(onUpdateSchedule.mock.calls[0]?.[1]).toMatchObject({ teamId: TEAM_ID, organizationId: ORG_ID });
  });
});
