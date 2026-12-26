import { describe, expect, it } from 'vitest';
import { WireDecodeError } from '../../src/shared/decode';
import {
  decodeDiscussionScheduleHandoffResponse,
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

const REQUIRED_SCHEDULE_GOVERNANCE_FIELDS = {
  created_by_kind: 'user',
  approval_state: 'approved',
} as const;

describe('Scheduled response decoders', () => {
  it('decodes action, timezone, and nullable workspaces from a saved schedule', () => {
    const response = decodeSchedulesResponse({
      schedules: [{
        ...REQUIRED_SCHEDULE_GOVERNANCE_FIELDS,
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

  it('omits skipped occurrences cleanly in schedule list decoding', () => {
    const skipped = decodeSchedulesResponse({
      schedules: [{
        ...REQUIRED_SCHEDULE_GOVERNANCE_FIELDS,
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
          ...REQUIRED_SCHEDULE_GOVERNANCE_FIELDS,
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

  it('decodes a DAG schedule action with optional pinned or null authority', () => {
    const response = decodeSchedulesResponse({
      schedules: [{
        ...REQUIRED_SCHEDULE_GOVERNANCE_FIELDS,
        schedule_id: 'sched-dag',
        title: 'Workspace DAG',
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
          kind: 'dag',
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
            staged_dag_waves: true,
            autonomous_coordinator: true,
          },
        },
        next_run_at_ms: 1_800_000_000_000,
        last_occurrence: null,
      }],
    });

    const action = response.schedules[0]?.action;
    expect(action?.kind).toBe('dag');
    if (action?.kind !== 'dag') throw new Error('Expected DAG action');
    expect(action.request.staged_dag_waves).toBe(true);
    expect(action.request.authority?.expected_lease_revision).toBe(5);

    const leaseFreeResponse = decodeSchedulesResponse({
      schedules: [{
        ...REQUIRED_SCHEDULE_GOVERNANCE_FIELDS,
        schedule_id: 'sched-dag-ro',
        title: 'Lease-free DAG',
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
          kind: 'dag',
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
    if (roAction?.kind !== 'dag') throw new Error('Expected lease-free DAG action');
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
      count: 3,
      provider: 'codex',
      model_id: 'gpt-6.2-astra',
      effect: 'high',
      prompt: 'Inspect the project.',
      approval_mode: 'ask_for_approval',
      agent_slots: [],
      excluded_model_ids: [],
      workspace_host_path: null,
      staged_dag_waves: true,
      autonomous_coordinator: true,
    };
    expect(() => decodeSchedulesResponse({
      schedules: [{
        ...REQUIRED_SCHEDULE_GOVERNANCE_FIELDS,
        schedule_id: 'sched-dag',
        title: 'Workspace DAG',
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
        action: { kind: 'dag', request: {
          ...valid,
          authority: { ...valid.authority, expected_lease_revision: '5' },
        } },
        next_run_at_ms: null,
        last_occurrence: null,
      }],
    })).toThrow(WireDecodeError);
  });

  it('rejects omitted created_by_kind/approval_state/authority fail-closed and validates present autonomy fields', () => {
    const baseMissingGovernance = {
      schedule_id: 'sched-legacy',
      title: 'Legacy schedule',
      workspace_id: null,
      workspace_name: 'Personal',
      prompt_text: 'Run nightly summary.',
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
    };
    expect(() => decodeSchedulesResponse({ schedules: [baseMissingGovernance] })).toThrow(WireDecodeError);
    expect(() =>
      decodeSchedulesResponse({
        schedules: [{ ...baseMissingGovernance, created_by_kind: 'user' }],
      }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeSchedulesResponse({
        schedules: [{ ...baseMissingGovernance, approval_state: 'approved' }],
      }),
    ).toThrow(WireDecodeError);

    const legacyDecoded = decodeSchedulesResponse({
      schedules: [{
        ...baseMissingGovernance,
        ...REQUIRED_SCHEDULE_GOVERNANCE_FIELDS,
      }],
    });
    const legacyJob = legacyDecoded.schedules[0];
    expect(legacyJob?.updatedAtMs).toBe(1_700_000_000_000);
    expect(legacyJob?.teamId).toBeNull();
    expect(legacyJob?.teamName).toBeNull();
    expect(legacyJob?.organizationId).toBeNull();
    expect(legacyJob?.createdByKind).toBe('user');
    expect(legacyJob?.sourceSessionId).toBeNull();
    expect(legacyJob?.approvalState).toBe('approved');
    expect(legacyJob?.escalationReason).toBeNull();
    expect(legacyJob?.injectPriorSummary).toBe(true);
    expect(legacyJob?.lastOccurrence?.resultSummary).toBeNull();
    expect(legacyJob?.recentOccurrences).toHaveLength(1);

    const enrichedDecoded = decodeSchedulesResponse({
      schedules: [{
        schedule_id: 'sched-org',
        title: 'Autonomous team audit',
        workspace_id: 'ws-1',
        workspace_name: 'Herterarchy',
        prompt_text: 'Audit risk limits.',
        cron_expression: '*/30 * * * *',
        frequency_label: '매 30분마다',
        skill_package_id: null,
        enabled: false,
        last_run_at_ms: 1_799_000_000_000,
        last_run_status: 'dispatch_unknown',
        created_at_ms: 1_700_000_000_000,
        updated_at_ms: 1_799_000_005_000,
        team_id: 'team-1',
        team_name: 'Quant Team',
        created_by_kind: 'agent_mcp',
        source_session_id: null,
        approval_state: 'pending_ceo_approval',
        escalation_reason: '쓰기 권한 DAG 60분 미만 주기',
        inject_prior_summary: false,
        trigger: { kind: 'cron', cron_expression: '*/30 * * * *', timezone: 'Asia/Seoul' },
        action: chatAction,
        next_run_at_ms: null,
        last_occurrence: {
          ...occurrence,
          status: 'dispatch_unknown',
          result_summary: '직전 회차 결론 요약',
        },
        recent_occurrences: [
          {
            ...occurrence,
            status: 'dispatch_unknown',
            result_summary: '직전 회차 결론 요약',
          },
        ],
      }],
    });
    const orgJob = enrichedDecoded.schedules[0];
    expect(orgJob?.teamName).toBe('Quant Team');
    expect(orgJob?.createdByKind).toBe('agent_mcp');
    expect(orgJob?.approvalState).toBe('pending_ceo_approval');
    expect(orgJob?.escalationReason).toBe('쓰기 권한 DAG 60분 미만 주기');
    expect(orgJob?.injectPriorSummary).toBe(false);
    expect(orgJob?.recentOccurrences[0]?.resultSummary).toBe('직전 회차 결론 요약');

    expect(() =>
      decodeSchedulesResponse({
        schedules: [{
          schedule_id: 'sched-bad',
          title: 'Invalid enum',
          workspace_id: null,
          workspace_name: 'Personal',
          prompt_text: 'Run.',
          cron_expression: '0 22 * * *',
          frequency_label: '매일 22:00',
          skill_package_id: null,
          enabled: true,
          last_run_at_ms: null,
          last_run_status: null,
          created_at_ms: 1_700_000_000_000,
          approval_state: 'auto_approved',
          trigger: null,
          action: null,
          next_run_at_ms: null,
          last_occurrence: null,
        }],
      }),
    ).toThrow(WireDecodeError);
  });

  it('reads a native organization team target and rejects organization_id without team_id', () => {
    const nativeJob = {
      ...REQUIRED_SCHEDULE_GOVERNANCE_FIELDS,
      schedule_id: 'sched-native',
      title: 'Weekly review council',
      workspace_id: null,
      workspace_name: 'Personal',
      prompt_text: 'Review open contracts.',
      cron_expression: '0 9 * * 1',
      frequency_label: '매주 월요일 09:00',
      skill_package_id: null,
      enabled: true,
      last_run_at_ms: null,
      last_run_status: null,
      created_at_ms: 1_700_000_000_000,
      team_id: '1b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b',
      team_name: 'Review team',
      organization_id: '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a',
      trigger: { kind: 'cron', cron_expression: '0 9 * * 1', timezone: 'Asia/Seoul' },
      action: chatAction,
      next_run_at_ms: null,
      last_occurrence: null,
    };
    const decoded = decodeSchedulesResponse({ schedules: [nativeJob] }).schedules[0];
    expect(decoded?.organizationId).toBe('0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a');
    expect(decoded?.teamId).toBe('1b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b');

    expect(() =>
      decodeSchedulesResponse({ schedules: [{ ...nativeJob, team_id: null }] }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeSchedulesResponse({ schedules: [{ ...nativeJob, team_id: null }] }),
    ).toThrow(/organization_id: requires team_id/);
  });

  it('enforces DiscussionScheduleHandoffResponse trigger and CEO escalation invariants', () => {
    const validCron = decodeDiscussionScheduleHandoffResponse({
      sessionId: 'disc-1',
      moderatorModel: 'gpt-6.2-astra',
      scheduleTitle: '  주간 전략 점검  ',
      recommendedActionKind: 'discussion',
      triggerKind: 'cron',
      cronExpression: '0  9 * * 1-5',
      offsetMinutes: null,
      agendaPrompt: '직전 합의 사항 이행 점검',
      discussionMaxRounds: 4,
      dagWriteAccess: false,
      injectPriorSummary: true,
      requiresCeoApproval: false,
      escalationReason: null,
      generatedAtMs: 1_800_000_000_000,
    });
    expect(validCron.scheduleTitle).toBe('주간 전략 점검');
    expect(validCron.cronExpression).toBe('0 9 * * 1-5');

    const validOnce = decodeDiscussionScheduleHandoffResponse({
      sessionId: 'disc-2',
      moderatorModel: 'gpt-6.2-astra',
      scheduleTitle: '24시간 후 재점검',
      recommendedActionKind: 'chat',
      triggerKind: 'once',
      cronExpression: null,
      offsetMinutes: 1440,
      agendaPrompt: '장애 복구 결과 확인',
      discussionMaxRounds: 2,
      dagWriteAccess: false,
      injectPriorSummary: true,
      requiresCeoApproval: true,
      escalationReason: '외부 운영 환경 점검',
      generatedAtMs: 1_800_000_000_000,
    });
    expect(validOnce.offsetMinutes).toBe(1440);

    // Reject cron trigger when offsetMinutes is non-null or cron has 6 fields
    expect(() =>
      decodeDiscussionScheduleHandoffResponse({
        ...validCron,
        offsetMinutes: 60,
      }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeDiscussionScheduleHandoffResponse({
        ...validCron,
        cronExpression: '0 0 9 * * 1',
      }),
    ).toThrow(WireDecodeError);
    // Reject requiresCeoApproval=true without escalationReason
    expect(() =>
      decodeDiscussionScheduleHandoffResponse({
        ...validCron,
        requiresCeoApproval: true,
        escalationReason: '   ',
      }),
    ).toThrow(WireDecodeError);
  });
});
