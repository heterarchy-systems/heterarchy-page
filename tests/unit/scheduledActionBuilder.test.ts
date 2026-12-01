import { describe, expect, it } from 'vitest';
import {
  buildScheduledCronExpression,
  buildScheduledAction,
} from '../../src/renderer/api/scheduledActionBuilder';
import { parseLocationId, parseLocationRevision, parseWorkspaceId, parseWorkspaceRevision } from '../../src/shared/ids';

describe('Scheduled action configuration', () => {
  it('builds a daily cron from the selected local time', () => {
    expect(buildScheduledCronExpression('daily', '22:00', 1)).toBe('0 22 * * *');
    expect(buildScheduledCronExpression('weekly', '07:45', 1)).toBe('45 7 * * 1');
  });

  it('rejects malformed time and weekday values', () => {
    expect(() => buildScheduledCronExpression('daily', '25:00', 1)).toThrow('실행 시각');
    expect(() => buildScheduledCronExpression('weekly', '07:45', 7)).toThrow('요일');
  });

  it('builds lease-free Swarm schedules by default and validates optional pinned leases', () => {
    expect(() => buildScheduledAction({
      kind: 'swarm',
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
      swarmApprovalMode: 'ask_for_approval',
      swarmCount: 3,
      swarmSlots: [],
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
      kind: 'swarm',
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
      swarmApprovalMode: 'ask_for_approval',
      swarmCount: 3,
      swarmSlots: [],
      swarmAuthority: null,
      excludedModelIds: [],
    });
    expect(leaseFree.kind).toBe('swarm');
    if (leaseFree.kind !== 'swarm') throw new Error('Expected Swarm action');
    expect(leaseFree.request.scope).toEqual(scope);
    expect(leaseFree.request.authority).toBeNull();
    expect(leaseFree.request.approval_mode).toBe('ask_for_approval');
    expect(leaseFree.request.autonomous_coordinator).toBe(true);

    const pinned = buildScheduledAction({
      kind: 'swarm',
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
      swarmApprovalMode: 'approve_for_me',
      swarmCount: 3,
      swarmSlots: [],
      swarmAuthority: {
        writerLeaseId: '33333333-3333-4333-8333-333333333333',
        expectedLeaseRevision: '5',
        participantId: '44444444-4444-4444-8444-444444444444',
      },
      excludedModelIds: [],
    });
    if (pinned.kind !== 'swarm') throw new Error('Expected Swarm action');
    expect(pinned.request.authority?.expected_lease_revision).toBe(5);
  });
});
