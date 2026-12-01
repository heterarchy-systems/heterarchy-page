import { describe, expect, it } from 'vitest';
import { WireDecodeError } from '../../src/shared/decode';
import {
  decodePendingScheduledRuns,
  decodeSchedulesResponse,
} from '../../src/renderer/api/scheduledDecoders';

const chatAction = {
  kind: 'chat',
  request: {
    thread_id: 'thread-1',
    workspace_id: null,
    workspace_name: 'Personal',
    workspace_path: null,
    message: 'Discuss the next milestone.',
    model_id: 'gpt-6.2-astra',
    provider: 'codex',
    effect: 'high',
    fast_mode: false,
    enable_web_search: false,
    attached_skills: [],
    approval_mode: 'read-only',
  },
};

const occurrence = {
  occurrence_id: 'occ-1',
  schedule_id: 'sched-1',
  status: 'waiting_executor',
  due_at_ms: 1_800_000_000_000,
  updated_at_ms: 1_800_000_000_000,
  execution_kind: 'chat',
  execution_id: null,
  error: null,
};

describe('Scheduled response decoders', () => {
  it('decodes action, timezone, and nullable workspaces from a saved schedule', () => {
    const response = decodeSchedulesResponse({
      schedules: [{
        schedule_id: 'sched-1',
        title: 'Nightly conversation',
        workspace_id: null,
        workspace_name: 'Personal',
        prompt_text: 'Discuss the next milestone.',
        cron_expression: '0 22 * * *',
        frequency_label: '매일 22:00',
        skill_package_id: null,
        enabled: true,
        last_run_at_ms: null,
        last_run_status: null,
        created_at_ms: 1_700_000_000_000,
        trigger: { kind: 'cron', cron_expression: '0 22 * * *', timezone: 'Asia/Seoul' },
        action: chatAction,
        next_run_at_ms: 1_800_000_000_000,
        last_occurrence: occurrence,
      }],
    });

    expect(response.schedules[0]?.workspaceId).toBeNull();
    expect(response.schedules[0]?.trigger).toEqual({
      kind: 'cron',
      cronExpression: '0 22 * * *',
      timezone: 'Asia/Seoul',
    });
    expect(response.schedules[0]?.action?.kind).toBe('chat');
    expect(response.schedules[0]?.lastOccurrence?.status).toBe('waiting_executor');
  });

  it('decodes the pending executor snapshot and rejects an unknown occurrence state', () => {
    const pending = decodePendingScheduledRuns({
      runs: [{
        occurrence,
        action: chatAction,
        workspace_id: null,
        workspace_name: 'Personal',
        prompt_text: 'Discuss the next milestone.',
        skill_ids: ['safe-read'],
      }],
    });
    expect(pending.runs[0]?.skillIds).toEqual(['safe-read']);
    expect(pending.runs[0]?.action.kind).toBe('chat');

    expect(() => decodePendingScheduledRuns({
      runs: [{
        occurrence: { ...occurrence, status: 'sent' },
        action: chatAction,
        workspace_id: null,
        workspace_name: 'Personal',
        prompt_text: 'Discuss the next milestone.',
        skill_ids: [],
      }],
    })).toThrow(WireDecodeError);

    const skipped = decodeSchedulesResponse({
      schedules: [{
        schedule_id: 'sched-1',
        title: 'Nightly conversation',
        workspace_id: null,
        workspace_name: 'Personal',
        prompt_text: 'Discuss the next milestone.',
        cron_expression: '0 22 * * *',
        frequency_label: '매일 22:00',
        skill_package_id: null,
        enabled: true,
        last_run_at_ms: null,
        last_run_status: null,
        created_at_ms: 1_700_000_000_000,
        trigger: { kind: 'cron', cron_expression: '0 22 * * *', timezone: 'Asia/Seoul' },
        action: chatAction,
        next_run_at_ms: 1_800_000_000_000,
        last_occurrence: { ...occurrence, status: 'blocked' },
      }],
    });
    expect(skipped.schedules[0]?.lastOccurrence?.status).toBe('blocked');
    const coalesced = decodeSchedulesResponse({
      schedules: [
        {
          schedule_id: 'sched-1',
          title: 'Nightly conversation',
          workspace_id: null,
          workspace_name: 'Personal',
          prompt_text: 'Discuss the next milestone.',
          cron_expression: '0 22 * * *',
          frequency_label: '매일 22:00',
          skill_package_id: null,
          enabled: true,
          last_run_at_ms: null,
          last_run_status: null,
          created_at_ms: 1_700_000_000_000,
          trigger: { kind: 'cron', cron_expression: '0 22 * * *', timezone: 'Asia/Seoul' },
          action: chatAction,
          next_run_at_ms: 1_800_000_000_000,
          last_occurrence: { ...occurrence, status: 'skipped' },
        },
      ],
    });
    expect(coalesced.schedules[0]?.lastOccurrence?.status).toBe('skipped');
  });

  it('preserves a valid standalone Swarm mode with an explicit null hybrid target', () => {
    const response = decodeSchedulesResponse({
      schedules: [{
        schedule_id: 'sched-swarm',
        title: 'Workspace swarm',
        workspace_id: '11111111-1111-4111-8111-111111111111',
        workspace_name: 'Project',
        prompt_text: 'Inspect the project.',
        cron_expression: '0 22 * * *',
        frequency_label: '매일 22:00',
        skill_package_id: null,
        enabled: true,
        last_run_at_ms: null,
        last_run_status: null,
        created_at_ms: 1_700_000_000_000,
        trigger: { kind: 'cron', cron_expression: '0 22 * * *', timezone: 'Asia/Seoul' },
        action: {
          kind: 'swarm',
          request: {
            scope: {
              workspace_id: '11111111-1111-4111-8111-111111111111',
              workspace_revision: 4,
              locator: {
                location_id: '22222222-2222-4222-8222-222222222222',
                expected_revision: 2,
                relative_root: 'project',
              },
            },
            authority: {
              writer_lease_id: '33333333-3333-4333-8333-333333333333',
              expected_lease_revision: 5,
              participant_id: '44444444-4444-4444-8444-444444444444',
            },
            mode: { kind: 'STANDALONE', hybridTarget: null },
            count: 3,
            provider: 'codex',
            model_id: 'gpt-6.2-astra',
            effect: 'high',
            prompt: 'Inspect the project.',
            approval_mode: 'ask_for_approval',
            agent_slots: [{
              slotIndex: 0,
              rosterName: 'coordinator',
              role: 'COORDINATOR',
              provider: 'codex',
              modelId: 'gpt-6.2-astra',
              effect: 'high',
              selectionMode: 'manual',
              selectionReason: null,
              writeFiles: null,
              objective: 'Inspect the project.',
              allowSubagents: true,
            }],
            excluded_model_ids: [],
            workspace_host_path: null,
            staged_dag_waves: false,
            autonomous_coordinator: true,
          },
        },
        next_run_at_ms: 1_800_000_000_000,
        last_occurrence: null,
      }],
    });

    const action = response.schedules[0]?.action;
    expect(action?.kind).toBe('swarm');
    if (action?.kind !== 'swarm') throw new Error('Expected Swarm action');
    expect(action.request.mode).toEqual({ kind: 'STANDALONE', hybridTarget: null });
    expect(action.request.authority?.expected_lease_revision).toBe(5);

    const leaseFreeResponse = decodeSchedulesResponse({
      schedules: [{
        schedule_id: 'sched-swarm-ro',
        title: 'Lease-free Swarm',
        workspace_id: '11111111-1111-4111-8111-111111111111',
        workspace_name: 'Project',
        prompt_text: 'Inspect read-only.',
        cron_expression: '0 22 * * *',
        frequency_label: '매일 22:00',
        skill_package_id: null,
        enabled: true,
        last_run_at_ms: null,
        last_run_status: null,
        created_at_ms: 1_700_000_000_000,
        trigger: { kind: 'cron', cron_expression: '0 22 * * *', timezone: 'Asia/Seoul' },
        action: {
          kind: 'swarm',
          request: {
            ...action.request,
            authority: null,
            agent_slots: [],
          },
        },
        next_run_at_ms: null,
        last_occurrence: null,
      }],
    });
    const roAction = leaseFreeResponse.schedules[0]?.action;
    if (roAction?.kind !== 'swarm') throw new Error('Expected lease-free Swarm action');
    expect(roAction.request.authority).toBeNull();
  });

  it('rejects a string Writer Lease revision instead of coercing the schedule wire value', () => {
    const valid = {
      scope: {
        workspace_id: '11111111-1111-4111-8111-111111111111',
        workspace_revision: 4,
        locator: {
          location_id: '22222222-2222-4222-8222-222222222222',
          expected_revision: 2,
          relative_root: 'project',
        },
      },
      authority: {
        writer_lease_id: '33333333-3333-4333-8333-333333333333',
        expected_lease_revision: 5,
        participant_id: '44444444-4444-4444-8444-444444444444',
      },
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 3,
      provider: 'codex',
      model_id: 'gpt-6.2-astra',
      effect: 'high',
      prompt: 'Inspect the project.',
      approval_mode: 'ask_for_approval',
      agent_slots: [],
      excluded_model_ids: [],
      workspace_host_path: null,
      staged_dag_waves: false,
      autonomous_coordinator: true,
    };
    expect(() => decodeSchedulesResponse({
      schedules: [{
        schedule_id: 'sched-swarm',
        title: 'Workspace swarm',
        workspace_id: '11111111-1111-4111-8111-111111111111',
        workspace_name: 'Project',
        prompt_text: 'Inspect the project.',
        cron_expression: '0 22 * * *',
        frequency_label: '매일 22:00',
        skill_package_id: null,
        enabled: true,
        last_run_at_ms: null,
        last_run_status: null,
        created_at_ms: 1_700_000_000_000,
        trigger: { kind: 'cron', cron_expression: '0 22 * * *', timezone: 'Asia/Seoul' },
        action: { kind: 'swarm', request: {
          ...valid,
          authority: { ...valid.authority, expected_lease_revision: '5' },
        } },
        next_run_at_ms: null,
        last_occurrence: null,
      }],
    })).toThrow(WireDecodeError);
  });
});
