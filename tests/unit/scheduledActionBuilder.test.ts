import { describe, expect, it } from 'vitest';
import {
  buildScheduledCronExpression,
  buildScheduledAction,
  parseCronExpressionToFormState,
} from '../../src/renderer/api/scheduledActionBuilder';
import { parseLocationId, parseLocationRevision, parseWorkspaceId, parseWorkspaceRevision } from '../../src/shared/ids';

describe('Scheduled action configuration', () => {
  it('builds daily, weekday, every-N-hours, and custom 5-field crons and round-trips to form state', () => {
    expect(buildScheduledCronExpression('every_30_minutes', '09:00', 1)).toBe('*/30 * * * *');
    expect(buildScheduledCronExpression('hourly', '09:00', 1)).toBe('0 * * * *');
    expect(buildScheduledCronExpression('every_n_hours', '09:00', 1, { everyNHours: 4 })).toBe(
      '0 */4 * * *',
    );
    expect(buildScheduledCronExpression('daily', '22:00', 1)).toBe('0 22 * * *');
    expect(buildScheduledCronExpression('weekdays', '09:30', 1)).toBe('30 9 * * 1-5');
    expect(buildScheduledCronExpression('weekly', '07:45', 1)).toBe('45 7 * * 1');
    expect(
      buildScheduledCronExpression('custom', '09:00', 1, {
        customCron: '  15  10  1,15  *  1-5  ',
      }),
    ).toBe('15 10 1,15 * 1-5');

    expect(parseCronExpressionToFormState('0 */6 * * *')).toMatchObject({
      cadence: 'every_n_hours',
      everyNHours: 6,
    });
    expect(parseCronExpressionToFormState('30 9 * * 1-5')).toMatchObject({
      cadence: 'weekdays',
      cronTime: '09:30',
    });
    expect(parseCronExpressionToFormState('15 10 1,15 * 1-5')).toMatchObject({
      cadence: 'custom',
      customCron: '15 10 1,15 * 1-5',
    });
  });

  it('rejects malformed time, weekday, hour intervals, and invalid 5-field custom cron syntax', () => {
    expect(() => buildScheduledCronExpression('daily', '25:00', 1)).toThrow('실행 시각');
    expect(() => buildScheduledCronExpression('weekly', '07:45', 7)).toThrow('요일');
    expect(() =>
      buildScheduledCronExpression('every_n_hours', '09:00', 1, { everyNHours: 5 }),
    ).toThrow('시간 간격');
    for (const badCron of [
      '0 0 9 * * *',
      '60 9 * * *',
      '0 24 * * *',
      '0 9 0 * *',
      '0 9 * 13 *',
      '0 9 * * 8',
      '0 9 * * 5-1',
      '*/0 * * * *',
      '0 9 * * MON',
    ]) {
      expect(() =>
        buildScheduledCronExpression('custom', '09:00', 1, { customCron: badCron }),
      ).toThrow('5필드 Cron');
    }
  });

  it('builds lease-free DAG schedules by default and validates optional pinned leases', () => {
    expect(() => buildScheduledAction({
      kind: 'dag',
      prompt: 'Inspect this workspace',
      workspaceId: null,
      workspaceName: '',
      workspacePath: null,
      workspaceScope: null,
      modelId: 'gpt-6.2-astra',
      provider: 'codex',
      effect: 'high',
      fastMode: false,
      chatApprovalMode: 'read-only',
      dagApprovalMode: 'ask_for_approval',
      dagCount: 3,
      dagSlots: [],
      excludedModelIds: [],
    })).toThrow('등록된 Heterarchy 워크스페이스');

    const scope = {
      workspace_id: parseWorkspaceId('11111111-1111-4111-8111-111111111111'),
      workspace_revision: parseWorkspaceRevision(4),
      locator: {
        location_id: parseLocationId('22222222-2222-4222-8222-222222222222'),
        expected_revision: parseLocationRevision(2),
        relative_root: 'project',
      },
    };
    const leaseFree = buildScheduledAction({
      kind: 'dag',
      prompt: 'Inspect this workspace',
      workspaceId: scope.workspace_id,
      workspaceName: 'Project',
      workspacePath: '/workspace/project',
      workspaceScope: scope,
      modelId: 'gpt-6.2-astra',
      provider: 'codex',
      effect: 'high',
      fastMode: false,
      chatApprovalMode: 'read-only',
      dagApprovalMode: 'ask_for_approval',
      dagCount: 3,
      dagSlots: [],
      dagAuthority: null,
      excludedModelIds: [],
    });
    expect(leaseFree.kind).toBe('dag');
    if (leaseFree.kind !== 'dag') throw new Error('Expected DAG action');
    expect(leaseFree.request.scope).toEqual(scope);
    expect(leaseFree.request.authority).toBeNull();
    expect(leaseFree.request.approval_mode).toBe('ask_for_approval');
    expect(leaseFree.request.autonomous_coordinator).toBe(true);

    const pinned = buildScheduledAction({
      kind: 'dag',
      prompt: 'Inspect this workspace',
      workspaceId: scope.workspace_id,
      workspaceName: 'Project',
      workspacePath: '/workspace/project',
      workspaceScope: scope,
      modelId: 'gpt-6.2-astra',
      provider: 'codex',
      effect: 'high',
      fastMode: false,
      chatApprovalMode: 'read-only',
      dagApprovalMode: 'approve_for_me',
      dagCount: 3,
      dagSlots: [],
      dagAuthority: {
        writerLeaseId: '33333333-3333-4333-8333-333333333333',
        expectedLeaseRevision: '5',
        participantId: '44444444-4444-4444-8444-444444444444',
      },
      excludedModelIds: [],
    });
    if (pinned.kind !== 'dag') throw new Error('Expected DAG action');
    expect(pinned.request.authority?.expected_lease_revision).toBe(5);
  });
});
