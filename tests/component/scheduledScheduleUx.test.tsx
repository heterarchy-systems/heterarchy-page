import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../../src/renderer/i18n';
import { openScheduledOccurrence } from '../../src/renderer/components/center/scheduledNavigation';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { GatewayHttpError } from '../../src/renderer/api/gatewayErrors';
import type {
  ScheduledJobItem,
  ScheduledOccurrence,
} from '../../src/renderer/api/types';
import { ScheduledJobCard } from '../../src/renderer/components/center/ScheduledJobCard';
import {
  ScheduledView,
  type ScheduledViewProps,
} from '../../src/renderer/components/center/ScheduledView';
import { formatScheduledTime } from '../../src/renderer/components/center/scheduledViewHelpers';

afterEach(cleanup);

function scheduledOccurrence(
  overrides: Partial<ScheduledOccurrence> = {},
): ScheduledOccurrence {
  return {
    occurrenceId: 'old-unresolved-occurrence',
    scheduleId: 'schedule-1',
    status: 'dispatch_unknown',
    dueAtMs: Date.parse('2026-12-10T09:00:00Z'),
    updatedAtMs: Date.parse('2026-12-10T09:01:00Z'),
    executionKind: 'chat',
    executionId: null,
    error: null,
    resultSummary: null,
    ...overrides,
  };
}

function scheduledJob(overrides: Partial<ScheduledJobItem> = {}): ScheduledJobItem {
  return {
    scheduleId: 'schedule-1',
    title: 'Daily status',
    workspaceId: 'workspace-1',
    workspaceName: 'Workspace',
    promptText: 'Prepare the status report.',
    cronExpression: '0 9 * * *',
    frequencyLabel: 'Every day',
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
    injectPriorSummary: false,
    trigger: { kind: 'cron', cronExpression: '0 9 * * *', timezone: 'UTC' },
    action: {
      kind: 'chat',
      request: {
        threadId: 'thread-1',
        workspaceId: 'workspace-1',
        workspaceName: 'Workspace',
        message: 'Prepare the status report.',
        modelId: 'gpt-6.2-astra',
        provider: 'codex',
        effect: 'high',
        fastMode: false,
        attachedSkills: [],
        approvalMode: 'read-only',
      },
    },
    nextRunAtMs: Date.parse('2026-12-13T09:00:00Z'),
    lastOccurrence: null,
    recentOccurrences: [],
    ...overrides,
  };
}

function scheduledViewProps(
  schedules: readonly ScheduledJobItem[],
  overrides: Partial<ScheduledViewProps> = {},
): ScheduledViewProps {
  return {
    gatewayOnline: true,
    activeWorkspaceId: 'workspace-1',
    activeWorkspaceName: 'Workspace',
    activeWorkspacePath: null,
    activeWorkspaceScope: null,
    schedules,
    outsideSchedules: [],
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
    onCreateSchedule: vi.fn().mockResolvedValue(undefined),
    onToggleSchedule: vi.fn().mockResolvedValue(undefined),
    onRunScheduleNow: vi.fn().mockResolvedValue(undefined),
    onDeleteSchedule: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function renderJobCard(
  job: ScheduledJobItem,
  onResolveOccurrence = vi.fn(),
): ReturnType<typeof render> {
  return render(
    <ScheduledJobCard
      job={job}
      busy={false}
      gatewayOnline
      onRunNow={vi.fn()}
      onToggle={vi.fn()}
      onDelete={vi.fn()}
      onResolveOccurrence={onResolveOccurrence}
    />,
  );
}

function runNowButton(): HTMLElement {
  return screen.getByRole('button', {
    name: /run now|retry same request|지금 실행|같은 요청으로 다시 시도/i,
  });
}

describe('scheduled screen UX', () => {
  it('opens a past DAG receipt in its workspace even when the current schedule now creates chats', () => {
    const nav = {
      client: new GatewayClient({ fetchImpl: vi.fn() }),
      onSelectThread: vi.fn(),
      onOpenDagRun: vi.fn(),
      onDraftLoaded: vi.fn(),
      refreshDiscussionSessions: vi.fn(),
    };
    const receipt = scheduledOccurrence({ executionKind: 'dag', executionId: 'run-1', status: 'completed' });
    const chatJob = scheduledJob();
    openScheduledOccurrence(chatJob, receipt, nav);
    expect(nav.onOpenDagRun).toHaveBeenCalledWith('run-1', 'workspace-1');
    expect(nav.onSelectThread).not.toHaveBeenCalled();
    openScheduledOccurrence({ ...chatJob, scheduleId: 'another-job' }, receipt, nav);
    openScheduledOccurrence({ ...chatJob, workspaceId: null }, receipt, nav);
    expect(nav.onOpenDagRun).toHaveBeenCalledTimes(1);
  });
  it('pins an old unresolved last occurrence once and keeps its resolution reachable without an execution ID', async () => {
    const user = userEvent.setup();
    const receipt = scheduledOccurrence();
    const onResolveOccurrence = vi.fn();
    const { rerender } = renderJobCard(
      scheduledJob({ lastOccurrence: receipt, recentOccurrences: [] }),
      onResolveOccurrence,
    );

    expect(screen.getAllByTestId(`schedule-occurrence-row-${receipt.occurrenceId}`)).toHaveLength(1);
    expect(runNowButton().hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(/earlier occurrence is unresolved|이전 회차 상태/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /open result|결과 열기/i })).toBeNull();
    await user.click(screen.getByTestId(`resolve-mark-failed-${receipt.occurrenceId}`));
    expect(onResolveOccurrence).toHaveBeenCalledWith(receipt.occurrenceId, 'mark_failed');

    rerender(
      <ScheduledJobCard
        job={scheduledJob({ lastOccurrence: receipt, recentOccurrences: [receipt] })}
        busy={false}
        gatewayOnline
        onRunNow={vi.fn()}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        onResolveOccurrence={onResolveOccurrence}
      />,
    );
    expect(screen.getAllByTestId(`schedule-occurrence-row-${receipt.occurrenceId}`)).toHaveLength(1);
  });

  it('shows recorded skipped reasons and states when blocked or skipped reasons were not recorded', async () => {
    const user = userEvent.setup();
    const skipped = scheduledOccurrence({
      occurrenceId: 'skipped-occurrence',
      status: 'skipped',
      error: 'previous run unfinished',
    });
    const blocked = scheduledOccurrence({
      occurrenceId: 'blocked-occurrence',
      status: 'blocked',
      error: null,
    });
    renderJobCard(scheduledJob({
      lastOccurrence: skipped,
      recentOccurrences: [skipped, blocked],
    }));

    await user.click(screen.getByTestId('schedule-history-toggle-schedule-1'));

    expect(screen.getByText('previous run unfinished')).toBeTruthy();
    expect(screen.getByText(/no reason was recorded|사유가 기록되지 않았/i)).toBeTruthy();
  });

  it('formats due times with the IANA zone and distinct daylight-saving offsets', () => {
    const daylightTime = formatScheduledTime(Date.parse('2024-11-03T05:30:00Z'), 'America/New_York');
    const standardTime = formatScheduledTime(Date.parse('2024-11-03T06:30:00Z'), 'America/New_York');

    expect(daylightTime).toContain('America/New_York');
    expect(daylightTime).toContain('GMT-04:00');
    expect(standardTime).toContain('America/New_York');
    expect(standardTime).toContain('GMT-05:00');
  });

  it.each([
    ['paused', { enabled: false }, /schedule is paused|일시정지된 일정/i],
    [
      'approval pending',
      { approvalState: 'pending_ceo_approval' as const },
      /approval is pending|승인 대기 중/i,
    ],
    [
      'approval rejected',
      { approvalState: 'rejected' as const },
      /approval was rejected|승인이 거부/i,
    ],
  ])('does not offer Run Now for a %s schedule', (_label, overrides, reason) => {
    renderJobCard(scheduledJob(overrides));

    expect(runNowButton().hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(reason)).toBeTruthy();
  });

  it('reuses the original request ID after an ambiguous Run Now response', async () => {
    const user = userEvent.setup();
    const requestIds: string[] = [];
    const onRunScheduleNow = vi.fn((_scheduleId: string, requestId: string) => {
      requestIds.push(requestId);
      if (requestIds.length === 1) return Promise.reject(new Error('response outcome unknown'));
      if (requestIds.length === 2) {
        return Promise.reject(new GatewayHttpError(503, 'GATEWAY_FAILURE', 'server response outcome unknown'));
      }
      return Promise.resolve();
    });
    render(
      <ScheduledView
        {...scheduledViewProps([scheduledJob()], { onRunScheduleNow })}
      />,
    );

    await user.click(runNowButton());
    await waitFor(() => expect(onRunScheduleNow).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(runNowButton().hasAttribute('disabled')).toBe(false));
    await user.click(runNowButton());
    await waitFor(() => expect(onRunScheduleNow).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(runNowButton().hasAttribute('disabled')).toBe(false));
    await user.click(runNowButton());
    await waitFor(() => expect(onRunScheduleNow).toHaveBeenCalledTimes(3));

    expect(requestIds[1]).toBe(requestIds[0]);
    expect(requestIds[2]).toBe(requestIds[0]);
  });

  it('allows a fresh Run Now request only after a definite 4xx rejection is reconciled', async () => {
    const user = userEvent.setup();
    const requestIds: string[] = [];
    const events: string[] = [];
    const onRunScheduleNow = vi.fn((_scheduleId: string, requestId: string) => {
      requestIds.push(requestId);
      events.push('run');
      if (requestIds.length === 1) {
        return Promise.reject(new GatewayHttpError(409, 'RUN_REJECTED', 'request rejected'));
      }
      return Promise.resolve();
    });
    const onRefreshSchedules = vi.fn(() => {
      events.push('reconcile');
      return Promise.resolve();
    });
    render(
      <ScheduledView
        {...scheduledViewProps([scheduledJob()], { onRunScheduleNow, onRefreshSchedules })}
      />,
    );

    await user.click(runNowButton());
    await waitFor(() => expect(onRefreshSchedules).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(runNowButton().hasAttribute('disabled')).toBe(false));
    await user.click(runNowButton());
    await waitFor(() => expect(onRunScheduleNow).toHaveBeenCalledTimes(2));

    expect(events).toEqual(['run', 'reconcile', 'run']);
    expect(requestIds[1]).not.toBe(requestIds[0]);
  });

  it('keeps Run Now blocked when reconciliation fails, then allows a fresh ID after refresh succeeds', async () => {
    const user = userEvent.setup();
    const requestIds: string[] = [];
    const onRunScheduleNow = vi.fn((_scheduleId: string, requestId: string) => {
      requestIds.push(requestId);
      if (requestIds.length === 1) {
        return Promise.reject(new GatewayHttpError(409, 'RUN_REJECTED', 'request rejected'));
      }
      return Promise.resolve();
    });
    let refreshCount = 0;
    const onRefreshSchedules = vi.fn(() => {
      refreshCount += 1;
      if (refreshCount === 1) return Promise.reject(new Error('refresh failed'));
      return Promise.resolve();
    });
    render(
      <ScheduledView
        {...scheduledViewProps([scheduledJob()], { onRunScheduleNow, onRefreshSchedules })}
      />,
    );

    await user.click(runNowButton());
    await waitFor(() => expect(runNowButton().hasAttribute('disabled')).toBe(true));
    expect(onRunScheduleNow).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: i18n.t('admin.scheduled.refreshAria') }));
    await waitFor(() => expect(runNowButton().hasAttribute('disabled')).toBe(false));
    await user.click(runNowButton());
    await waitFor(() => expect(onRunScheduleNow).toHaveBeenCalledTimes(2));

    expect(requestIds[1]).not.toBe(requestIds[0]);
  });
});
