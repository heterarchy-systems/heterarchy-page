import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  CreateScheduleRequest,
  DiscussionScheduleHandoffResponse,
  ScheduleApprovalDecision,
  ScheduleOccurrenceResolution,
  ScheduledJobItem,
} from '../../src/renderer/api/types';
import { CeoScheduleApprovalAlertBar } from '../../src/renderer/components/center/CeoScheduleApprovalAlertBar';
import { DiscussionConclusionSection } from '../../src/renderer/components/center/DiscussionArenaLiveTraceCard';
import { DiscussionScheduleHandoffPanel } from '../../src/renderer/components/center/DiscussionScheduleHandoffPanel';
import {
  buildHandoffCreateScheduleRequest,
  type HandoffScheduleFormValues,
} from '../../src/renderer/components/center/discussionScheduleHandoffHelpers';
import { ScheduledView } from '../../src/renderer/components/center/ScheduledView';
import { TeamSchedulesStrip } from '../../src/renderer/components/center/TeamSchedulesStrip';

afterEach(() => cleanup());

function makeJob(overrides: Partial<ScheduledJobItem>): ScheduledJobItem {
  return {
    scheduleId: 'sched-1',
    title: '주간 리서치 점검',
    workspaceId: 'ws-1',
    workspaceName: 'Herterarchy',
    promptText: '합의 사항 이행 점검',
    cronExpression: '0 9 * * 1',
    frequencyLabel: '매주 월요일 09:00',
    skillPackageId: null,
    enabled: true,
    lastRunAtMs: null,
    lastRunStatus: null,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    teamId: 'team-1',
    teamName: 'Quant Research Team',
    createdByKind: 'user',
    sourceSessionId: null,
    approvalState: 'approved',
    escalationReason: null,
    injectPriorSummary: true,
    trigger: { kind: 'cron', cronExpression: '0 9 * * 1', timezone: 'Asia/Seoul' },
    action: {
      kind: 'chat',
      request: {
        threadId: 'thread-1',
        workspaceId: 'ws-1',
        workspaceName: 'Herterarchy',
        message: '합의 사항 이행 점검',
        modelId: 'gpt-6.2-astra',
        provider: 'codex',
        effect: 'high',
        fastMode: false,
        enableWebSearch: false,
        attachedSkills: [],
        approval_mode: 'read-only',
      },
    },
    nextRunAtMs: 1_800_000_000_000,
    lastOccurrence: null,
    recentOccurrences: [],
    ...overrides,
  };
}

describe('Autonomous scheduling governance, occurrence resolution, and discussion handoff UI', () => {
  it('renders CEO pending approval queue, enforces run/enable lock until approved, and resolves dispatch_unknown occurrences', async () => {
    const user = userEvent.setup();
    const onDecideScheduleApproval = vi
      .fn<(scheduleId: string, decision: ScheduleApprovalDecision) => Promise<void>>()
      .mockResolvedValue(undefined);
    const onResolveScheduleOccurrence = vi
      .fn<
        (
          occurrenceId: string,
          resolution: ScheduleOccurrenceResolution,
          note?: string | null,
        ) => Promise<void>
      >()
      .mockResolvedValue(undefined);

    const pendingJob = makeJob({
      scheduleId: 'sched-ceo',
      title: '고빈도 자율 배포 점검',
      enabled: false,
      createdByKind: 'agent_mcp',
      approvalState: 'pending_ceo_approval',
      escalationReason: '쓰기 권한 DAG가 30분 주기로 요청되어 CEO 결재가 필요합니다.',
    });
    const unknownOcc = {
      occurrenceId: 'occ-unknown-1',
      scheduleId: 'sched-active',
      status: 'dispatch_unknown' as const,
      dueAtMs: 1_795_000_000_000,
      updatedAtMs: 1_795_000_010_000,
      executionKind: 'discussion' as const,
      executionId: 'disc-99',
      error: '게이트웨이 재기동 중 응답 유실',
      resultSummary: '직전 회차 결론 요약 스니펫',
    };
    const activeWithUnknown = makeJob({
      scheduleId: 'sched-active',
      title: '정기 아키텍처 토론',
      createdByKind: 'discussion_handoff',
      lastOccurrence: unknownOcc,
      recentOccurrences: [unknownOcc],
    });

    render(
      <ScheduledView
        gatewayOnline
        activeWorkspaceId="ws-1"
        activeWorkspaceName="Herterarchy"
        activeWorkspacePath="/workspace/herterarchy"
        activeWorkspaceScope={null}
        schedules={[pendingJob, activeWithUnknown]}
        skillPackages={[]}
        defaultSelection={{
          modelId: 'gpt-6.2-astra',
          provider: 'codex',
          effect: 'high',
          fastMode: false,
        }}
        defaultChatApprovalMode="ask_for_approval"
        defaultDagApprovalMode="ask_for_approval"
        defaultDagCount={3}
        defaultDagSlots={[]}
        excludedModelIds={[]}
        onCreateSchedule={vi.fn().mockResolvedValue(undefined)}
        onDecideScheduleApproval={onDecideScheduleApproval}
        onResolveScheduleOccurrence={onResolveScheduleOccurrence}
        onToggleSchedule={vi.fn().mockResolvedValue(undefined)}
        onRunScheduleNow={vi.fn().mockResolvedValue(undefined)}
        onDeleteSchedule={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByTestId('scheduled-ceo-approval-queue')).toBeTruthy();
    expect(
      screen.getByText('쓰기 권한 DAG가 30분 주기로 요청되어 CEO 결재가 필요합니다.'),
    ).toBeTruthy();
    expect(screen.getAllByText('팀 자율').length).toBeGreaterThan(0);
    expect(screen.getAllByText('토론 핸드오프').length).toBeGreaterThan(0);

    await user.click(screen.getByTestId('schedule-approve-sched-ceo'));
    await waitFor(() =>
      expect(onDecideScheduleApproval).toHaveBeenCalledWith('sched-ceo', 'approve'),
    );

    await user.click(screen.getByTestId('schedule-reject-sched-ceo'));
    await waitFor(() =>
      expect(onDecideScheduleApproval).toHaveBeenCalledWith('sched-ceo', 'reject'),
    );

    // dispatch_unknown occurrence auto-expands history with resultSummary and resolve actions
    expect(screen.getByText('직전 회차 결론 요약 스니펫')).toBeTruthy();
    await user.click(screen.getByTestId('resolve-mark-failed-occ-unknown-1'));
    await waitFor(() =>
      expect(onResolveScheduleOccurrence).toHaveBeenCalledWith(
        'occ-unknown-1',
        'mark_failed',
        null,
      ),
    );
    await user.click(screen.getByTestId('resolve-mark-completed-occ-unknown-1'));
    await waitFor(() =>
      expect(onResolveScheduleOccurrence).toHaveBeenCalledWith(
        'occ-unknown-1',
        'mark_completed',
        null,
      ),
    );
  });

  it('reviews and registers a Moderator-synthesized DiscussionScheduleHandoffResponse with team binding and confirmation receipt', async () => {
    const user = userEvent.setup();
    const draft: DiscussionScheduleHandoffResponse = {
      sessionId: 'disc-session-7',
      moderatorModel: 'gpt-6.2-astra',
      scheduleTitle: '주간 리스크 점검 토론',
      recommendedActionKind: 'discussion',
      triggerKind: 'cron',
      cronExpression: '0 9 * * 1',
      offsetMinutes: null,
      agendaPrompt: '직전 결론 이행 상태를 점검하고 후속 과제를 도출한다.',
      discussionMaxRounds: 3,
      dagWriteAccess: false,
      injectPriorSummary: true,
      requiresCeoApproval: false,
      escalationReason: null,
      generatedAtMs: 1_800_000_000_000,
    };

    const capturedRequests: CreateScheduleRequest[] = [];
    const handleRegister = vi.fn((values: HandoffScheduleFormValues): Promise<void> => {
      const built = buildHandoffCreateScheduleRequest({
        sessionId: draft.sessionId,
        values,
        activeWorkspaceId: 'ws-1',
        activeWorkspaceName: 'Herterarchy',
        activeWorkspacePath: '/workspace/herterarchy',
        activeWorkspaceScope: null,
        organizationTeams: [
          {
            teamId: 'team-quant',
            name: 'Quant Research Team',
            activeMemberCount: 4,
            hasConfirmedLeader: true,
          },
        ],
        defaultTeamPreset: { teamId: 'team-quant', teamName: 'Quant Research Team' },
        defaultSelection: {
          modelId: 'gpt-6.2-astra',
          provider: 'codex',
          effect: 'high',
          fastMode: false,
        },
        fallbackModel: { modelId: 'gpt-6.2-astra', provider: 'codex', effect: 'high' },
        approvalMode: 'ask_for_approval',
        dagAgentCount: 3,
        dagAgentSlots: [],
        excludedModelIds: [],
      });
      if (!built.ok) return Promise.reject(new Error(built.message));
      capturedRequests.push(built.request);
      return Promise.resolve();
    });

    const { rerender } = render(
      <DiscussionScheduleHandoffPanel
        draft={draft}
        draftBusy={false}
        draftError={null}
        registerBusy={false}
        registerError={null}
        receipt={null}
        moderatorModelName="GPT-6.2 Astra"
        workspaceScopeReady={false}
        organizationTeams={[
          {
            teamId: 'team-quant',
            name: 'Quant Research Team',
            activeMemberCount: 4,
            hasConfirmedLeader: true,
          },
        ]}
        defaultTeamPreset={{ teamId: 'team-quant', teamName: 'Quant Research Team' }}
        onRequestSynthesize={vi.fn()}
        onCancelSynthesize={vi.fn()}
        onRegisterSchedule={handleRegister}
      />,
    );

    const titleInput = screen.getByTestId('discussion-schedule-title-input');
    await user.clear(titleInput);
    await user.type(titleInput, '평일 아침 리스크 정기 토론');
    await user.click(screen.getByRole('button', { name: '평일 09:00' }));
    await user.click(screen.getByTestId('discussion-schedule-ceo-approval-checkbox'));
    await user.type(
      screen.getByTestId('discussion-schedule-escalation-input'),
      '전략 리스크 한도 변경 안건 포함',
    );
    await user.click(screen.getByTestId('discussion-schedule-register-button'));

    await waitFor(() => expect(capturedRequests).toHaveLength(1));
    const req = capturedRequests[0];
    expect(req?.createdByKind).toBe('discussion_handoff');
    expect(req?.sourceSessionId).toBe('disc-session-7');
    expect(req?.teamId).toBe('team-quant');
    expect(req?.teamName).toBe('Quant Research Team');
    expect(req?.injectPriorSummary).toBe(true);
    expect(req?.requiresCeoApproval).toBe(true);
    expect(req?.escalationReason).toBe('전략 리스크 한도 변경 안건 포함');
    if (req?.trigger.kind !== 'cron') throw new Error('Expected cron trigger');
    expect(req.trigger.cronExpression).toBe('0 9 * * 1-5');

    rerender(
      <DiscussionScheduleHandoffPanel
        draft={draft}
        draftBusy={false}
        draftError={null}
        registerBusy={false}
        registerError={null}
        receipt={{
          scheduleId: 'sched-new',
          title: '평일 아침 리스크 정기 토론',
          approvalState: 'pending_ceo_approval',
        }}
        moderatorModelName="GPT-6.2 Astra"
        workspaceScopeReady={false}
        organizationTeams={[]}
        defaultTeamPreset={{ teamId: 'team-quant', teamName: 'Quant Research Team' }}
        onRequestSynthesize={vi.fn()}
        onCancelSynthesize={vi.fn()}
        onRegisterSchedule={handleRegister}
      />,
    );
    expect(screen.getByTestId('discussion-schedule-handoff-receipt').textContent).toContain(
      'CEO 결재 대기열',
    );
  });

  it('surfaces CEO pending schedule alert bar and team bound schedule reservation controls in Organization Mode', async () => {
    const user = userEvent.setup();
    const onDecide = vi
      .fn<(scheduleId: string, decision: ScheduleApprovalDecision) => Promise<void>>()
      .mockResolvedValue(undefined);
    const onOpenScheduledView = vi.fn();
    const onOpenTeamSchedule = vi.fn();

    const pendingTeamJob = makeJob({
      scheduleId: 'sched-team-pending',
      title: '팀 자율 야간 회귀 점검',
      teamId: 'team-1',
      teamName: 'Quant Research Team',
      createdByKind: 'agent_mcp',
      enabled: false,
      approvalState: 'pending_ceo_approval',
      escalationReason: '전체 액세스 권한 요청',
    });

    render(
      <div>
        <CeoScheduleApprovalAlertBar
          schedules={[pendingTeamJob]}
          onDecideScheduleApproval={onDecide}
          onOpenScheduledView={onOpenScheduledView}
        />
        <TeamSchedulesStrip
          teamId="team-1"
          isRetired={false}
          schedules={[pendingTeamJob]}
          onOpenTeamSchedule={onOpenTeamSchedule}
        />
      </div>,
    );

    expect(screen.getByTestId('ceo-schedule-approval-alert')).toBeTruthy();
    await user.click(screen.getByTestId('ceo-approve-schedule-sched-team-pending'));
    await waitFor(() =>
      expect(onDecide).toHaveBeenCalledWith('sched-team-pending', 'approve'),
    );
    await user.click(screen.getByTestId('ceo-open-scheduled-view-btn'));
    expect(onOpenScheduledView).toHaveBeenCalledTimes(1);

    expect(screen.getByTestId('team-schedules-strip-team-1').textContent).toContain(
      '팀 자율 야간 회귀 점검',
    );
    await user.click(screen.getByTestId('team-reserve-schedule-team-1'));
    expect(onOpenTeamSchedule).toHaveBeenCalledWith('team-1');
  });

  it('activates the post-conclusion schedule segment button and shows saved badge after registration', async () => {
    const user = userEvent.setup();
    const onSelectSchedule = vi.fn();

    render(
      <DiscussionConclusionSection
        conclusion={{
          role: 'moderator',
          roundIndex: 2,
          stepIndex: 5,
          phaseTitle: 'Final conclusion',
          model: 'gpt-6.2-astra',
          effect: 'high',
          jobId: 'job-conclusion-1',
          text: '최종 결론 요약입니다.',
          turnSeq: 6,
          latencyMs: 1200,
        }}
        conclusionTurnSeq={6}
        isFocused={false}
        latestCompletion={null}
        adrReceipt={null}
        running={false}
        canRun
        reduceMotion
        canShowPlanningSegment
        canShowMemorySegment
        canShowScheduleSegment
        hasPlanContent={false}
        hasMemoryContent={false}
        hasScheduleContent
        scheduleSaved
        effectivePostMode="schedule"
        onSelectPlanning={vi.fn()}
        onSelectMemory={vi.fn()}
        onSelectSchedule={onSelectSchedule}
        onExportMarkdown={vi.fn()}
        onOpenFullTurn={vi.fn()}
      />,
    );

    const scheduleBtn = screen.getByTestId('discussion-schedule-handoff-button');
    expect(scheduleBtn.getAttribute('aria-pressed')).toBe('true');
    expect(scheduleBtn.textContent).toContain('후속·정기 스케줄');
    expect(screen.getByTestId('discussion-schedule-saved-badge').textContent).toContain('등록됨');
    await user.click(scheduleBtn);
    expect(onSelectSchedule).toHaveBeenCalledTimes(1);
  });
});
