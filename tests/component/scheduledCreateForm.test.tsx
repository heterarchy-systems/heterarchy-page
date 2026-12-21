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
import {
  MEMBER_A_PROFILE_ID,
  ORCH_PROFILE_ID,
  ORG_ID,
  TEAM_ID,
  ledgerWire,
} from '../fixtures/nativeOrganizationWire';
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

  it.each([
    {
      label: 'lease-free read-only DAG with skill package',
      activeWorkspaceName: 'Herterarchy',
      expectedWorkspaceName: 'Herterarchy',
      writeLease: false,
      expectedApprovalMode: 'ask_for_approval',
      onParked: 'safe_mode_tick' as const,
      expectedOnParked: 'safe_mode_tick',
    },
    {
      label: 'empty workspaceName normalized to Personal with ephemeral write lease',
      activeWorkspaceName: '',
      expectedWorkspaceName: 'Personal',
      writeLease: true,
      expectedApprovalMode: 'approve_for_me',
      onParked: 'continue' as const,
      expectedOnParked: 'continue',
    },
  ])(
    'saves DAG schedule ($label)',
    async ({
      activeWorkspaceName,
      expectedWorkspaceName,
      writeLease,
      expectedApprovalMode,
      onParked,
      expectedOnParked,
    }) => {
      const user = userEvent.setup();
      const onCreateSchedule = vi
        .fn<(request: CreateScheduleRequest) => Promise<void>>()
        .mockResolvedValue(undefined);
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
          activeWorkspaceName={activeWorkspaceName}
          skillPackages={[
            {
              packageId: 'code_core_skills',
              displayName: 'Core code',
              description: 'Workspace harness skills',
              skillIds: ['rust-engineering'],
              updatedAtMs: 1,
            },
          ]}
        />,
      );

      await user.type(screen.getByLabelText('예약 이름'), 'Workspace dag');
      await user.selectOptions(screen.getByLabelText('실행 방식'), 'dag');
      if (writeLease) {
        await user.click(screen.getByRole('button', { name: '단기 쓰기 Lease 자동 발급·반납' }));
      } else {
        await user.selectOptions(screen.getByLabelText('스킬 패키지'), 'code_core_skills');
      }
      await user.selectOptions(screen.getByLabelText('이전 회차 보류 시 동작'), onParked);
      await user.type(screen.getByLabelText('DAG 작업 지시'), 'Verify milestone.');
      await user.click(screen.getByRole('button', { name: 'DAG 예약 저장' }));

      await waitFor(() => expect(onCreateSchedule).toHaveBeenCalledTimes(1));
      const saved = onCreateSchedule.mock.calls[0]?.[0];
      expect(saved?.workspaceName).toBe(expectedWorkspaceName);
      expect(saved?.onParked).toBe(expectedOnParked);
      if (saved?.action.kind !== 'dag') throw new Error('Expected DAG action');
      expect(saved.action.request.scope).toEqual(scope);
      expect(saved.action.request.authority).toBeNull();
      expect(saved.action.request.staged_dag_waves).toBe(true);
      expect(saved.action.request.autonomous_coordinator).toBe(true);
      expect(saved.action.request.approval_mode).toBe(expectedApprovalMode);
      expect(saved.action.request).not.toHaveProperty('settlement_mode');
    },
  );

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
  });

  it.each([
    {
      label: 'preserves legacy team target and updates cron interval',
      teamId: 'team-retired',
      teamName: 'Legacy Research Team',
      organizationId: null,
      hours: '4',
      expectedCron: '0 */4 * * *',
      expectedLabel: '매 4시간마다',
    },
    {
      label: 'keeps native team and organization while ledger is unloaded',
      teamId: TEAM_ID,
      teamName: 'Review team',
      organizationId: ORG_ID,
      hours: '6',
      expectedCron: '0 */6 * * *',
      expectedLabel: '매 6시간마다',
    },
  ])(
    'edits existing schedule ($label)',
    async ({ teamId, teamName, organizationId, hours, expectedCron, expectedLabel }) => {
      const user = userEvent.setup();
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
        teamId,
        teamName,
        organizationId,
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
          editingJob={existingJob}
          onUpdateSchedule={onUpdateSchedule}
        />,
      );

      await user.clear(screen.getByLabelText('예약 이름'));
      await user.type(screen.getByLabelText('예약 이름'), '수정된 점검');
      await user.selectOptions(screen.getByLabelText('시간 간격'), hours);
      await user.click(screen.getByRole('button', { name: '대화 예약 수정' }));

      await waitFor(() => expect(onUpdateSchedule).toHaveBeenCalledTimes(1));
      const [updatedId, updatePayload] = onUpdateSchedule.mock.calls[0] ?? [];
      expect(updatedId).toBe('sched-existing');
      expect(updatePayload).toMatchObject({
        title: '수정된 점검',
        teamId,
        teamName,
        organizationId,
        frequencyLabel: expectedLabel,
      });
      if (updatePayload?.trigger.kind !== 'cron') throw new Error('Expected cron trigger');
      expect(updatePayload.trigger.cronExpression).toBe(expectedCron);
    },
  );

  it('binds the selected organization initiator as organizer using their AgentProfile model and fails closed when no model exists', async () => {
    const user = userEvent.setup();
    const onCreateSchedule = vi.fn<(request: CreateScheduleRequest) => Promise<void>>().mockResolvedValue(undefined);
    render(
      <ScheduledCreateForm
        {...formProps(onCreateSchedule)}
        organizationSource={{
          ledger: decodeNativeOrganizationLedger(ledgerWire(), ORG_ID),
        }}
        profiles={[
          {
            profileId: ORCH_PROFILE_ID,
            stableName: 'ceo',
            displayName: 'Astra CEO',
            providerFamily: 'unbound',
            cliEngine: 'claude',
            preferredModel: 'claude-fable-5-2',
            preferredReasoning: 'high',
            lifecycleState: 'active',
            baseCapabilities: [],
            revision: 1,
            executionPreference: {
              cliEngine: 'claude',
              preferredModel: 'claude-fable-5-2',
              preferredReasoning: 'high',
              capabilities: [],
              rolePromptDigestHex: null,
            },
          },
          {
            profileId: MEMBER_A_PROFILE_ID,
            stableName: 'alpha-member',
            displayName: 'Alpha Strategist',
            providerFamily: 'unbound',
            cliEngine: 'agy',
            preferredModel: 'gemini-4-neon',
            preferredReasoning: 'high',
            lifecycleState: 'active',
            baseCapabilities: [],
            revision: 1,
            executionPreference: {
              cliEngine: 'agy',
              preferredModel: 'gemini-4-neon',
              preferredReasoning: 'high',
              capabilities: [],
              rolePromptDigestHex: null,
            },
          },
        ]}
      />,
    );

    await user.type(screen.getByLabelText('예약 이름'), '멤버 주최 리밸런싱');
    await user.selectOptions(screen.getByLabelText('팀'), TEAM_ID);
    await user.selectOptions(screen.getByLabelText('주최자 (예약 당사자)'), MEMBER_A_PROFILE_ID);
    await user.type(screen.getByLabelText('대화 메시지'), '1분봉 알파 점검');
    await user.click(screen.getByRole('button', { name: '대화 예약 저장' }));

    await waitFor(() => expect(onCreateSchedule).toHaveBeenCalledTimes(1));
    const created = onCreateSchedule.mock.calls[0]?.[0];
    expect(created?.organizerProfileId).toBe(MEMBER_A_PROFILE_ID);
    if (created?.action.kind !== 'chat') throw new Error('Expected chat action');
    expect(created.action.request.provider).toBe('agy');
    expect(created.action.request.modelId).toBe('gemini-4-neon');

    cleanup();

    // Missing/unknown model selection fails closed instead of inventing a codex default
    const onCreateWithoutModel = vi.fn<(request: CreateScheduleRequest) => Promise<void>>().mockResolvedValue(undefined);
    render(
      <ScheduledCreateForm
        {...formProps(onCreateWithoutModel)}
        defaultSelection={{ modelId: '', provider: '', effect: '', fastMode: false }}
      />,
    );
    await user.type(screen.getByLabelText('예약 이름'), '모델 없는 예약');
    await user.type(screen.getByLabelText('대화 메시지'), '실패해야 함');
    await user.click(screen.getByRole('button', { name: '대화 예약 저장' }));
    expect(onCreateWithoutModel).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('기본 모델이 없습니다');
  });
});
