import { describe, expect, it } from 'vitest';
import { isPlainRecord, parseJsonText } from '../../src/shared/decode';
import {
  parseLocationId,
  parseLocationRevision,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';

describe('GatewayClient scheduled execution and discussion handoff routes', () => {
  it('serializes create, update, approval, occurrence resolution, and discussion schedule handoff contracts', async () => {
    const requests: { readonly path: string; readonly method: string; readonly body: string | null }[] = [];
    const fetchImpl: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const path = new URL(url).pathname;
      requests.push({
        path,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? init.body : null,
      });
      let response: unknown = { schedules: [] };
      if (path.endsWith('/schedule-handoff')) {
        response = {
          sessionId: 'disc-42',
          moderatorModel: 'gpt-6.2-astra',
          scheduleTitle: '주간 리서치 전략 정기 토론',
          recommendedActionKind: 'discussion',
          triggerKind: 'cron',
          cronExpression: '0 9 * * 1',
          offsetMinutes: null,
          agendaPrompt: '직전 회차 합의 사항 이행 여부를 점검한다.',
          discussionMaxRounds: 3,
          dagWriteAccess: false,
          injectPriorSummary: true,
          requiresCeoApproval: true,
          escalationReason: '자본 한도 조정 검토 포함',
          generatedAtMs: 1_800_000_000_000,
        };
      }
      return Promise.resolve(new Response(JSON.stringify(response), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));
    };
    const client = new GatewayClient({ baseUrl: 'http://127.0.0.1:7979', fetchImpl });

    const chatAction = {
      kind: 'chat' as const,
      request: {
        threadId: 'thread-1',
        workspaceId: null,
        workspaceName: 'Personal',
        workspacePath: null,
        message: 'Discuss a milestone.',
        modelId: 'gpt-6.2-astra',
        provider: 'codex',
        effect: 'high',
        fastMode: false,
        enableWebSearch: false,
        attachedSkills: [],
        approval_mode: 'read-only' as const,
      },
    };

    await client.createSchedule({
      title: 'Team weekly sync',
      workspaceId: 'ws-1',
      workspaceName: 'Herterarchy',
      promptText: 'Discuss a milestone.',
      cronExpression: '0 9 * * 1-5',
      frequencyLabel: '평일(월~금) 09:00',
      skillPackageId: null,
      trigger: { kind: 'cron', cronExpression: '0 9 * * 1-5', timezone: 'Asia/Seoul' },
      action: chatAction,
      teamId: 'team-quant',
      teamName: 'Quant Research Team',
      createdByKind: 'discussion_handoff',
      sourceSessionId: 'disc-42',
      injectPriorSummary: true,
      requiresCeoApproval: true,
      escalationReason: '자본 한도 변경 점검',
    });

    await client.updateSchedule('sched-1', {
      title: 'Updated team sync',
      workspaceId: 'ws-1',
      workspaceName: 'Herterarchy',
      frequencyLabel: '매 4시간마다',
      skillPackageId: null,
      trigger: { kind: 'cron', cronExpression: '0 */4 * * *', timezone: 'Asia/Seoul' },
      action: chatAction,
      teamId: 'team-quant',
      teamName: 'Quant Research Team',
      injectPriorSummary: false,
      enabled: true,
    });

    await client.decideScheduleApproval('sched-1', 'approve');
    await client.resolveScheduleOccurrence('occ-1', 'mark_completed', 'Verified manual output');
    await client.runScheduleNow('sched-1', '11111111-1111-4111-8111-111111111111');
    const handoff = await client.createScheduleHandoff('disc-42', {
      additionalInstructions: '평일 오전 기준으로 제안해줘',
    });

    expect(requests.map((req) => `${req.method} ${req.path}`)).toEqual([
      'POST /diagnostics/console/schedules',
      'PUT /diagnostics/console/schedules/sched-1',
      'POST /diagnostics/console/schedules/sched-1/approval',
      'POST /diagnostics/console/schedule-runs/occ-1/resolve',
      'POST /diagnostics/console/schedules/sched-1/run-now',
      'POST /diagnostics/console/discussions/disc-42/schedule-handoff',
    ]);

    const createBody: unknown = parseJsonText(requests[0]?.body ?? '{}', 'create');
    expect(createBody).toMatchObject({
      title: 'Team weekly sync',
      workspace_id: 'ws-1',
      workspace_name: 'Herterarchy',
      frequency_label: '평일(월~금) 09:00',
      team_id: 'team-quant',
      team_name: 'Quant Research Team',
      created_by_kind: 'discussion_handoff',
      source_session_id: 'disc-42',
      inject_prior_summary: true,
      requires_ceo_approval: true,
      escalation_reason: '자본 한도 변경 점검',
      trigger: { kind: 'cron', cron_expression: '0 9 * * 1-5', timezone: 'Asia/Seoul' },
    });
    expect(createBody).not.toHaveProperty('prompt_text');
    expect(createBody).not.toHaveProperty('cron_expression');

    const updateBody: unknown = parseJsonText(requests[1]?.body ?? '{}', 'update');
    expect(updateBody).toMatchObject({
      title: 'Updated team sync',
      frequency_label: '매 4시간마다',
      team_id: 'team-quant',
      team_name: 'Quant Research Team',
      inject_prior_summary: false,
      enabled: true,
    });

    expect(parseJsonText(requests[2]?.body ?? '{}', 'approval')).toEqual({ decision: 'approve' });
    expect(parseJsonText(requests[3]?.body ?? '{}', 'resolve')).toEqual({
      resolution: 'mark_completed',
      note: 'Verified manual output',
    });
    expect(parseJsonText(requests[4]?.body ?? '{}', 'runNow')).toEqual({
      request_id: '11111111-1111-4111-8111-111111111111',
    });
    expect(parseJsonText(requests[5]?.body ?? '{}', 'handoff')).toEqual({
      additionalInstructions: '평일 오전 기준으로 제안해줘',
    });
    expect(handoff.scheduleTitle).toBe('주간 리서치 전략 정기 토론');
    expect(handoff.requiresCeoApproval).toBe(true);
  });

  it('serializes the DAG lease revision as a strict JSON integer', async () => {
    const requestBodies: string[] = [];
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (new URL(url).pathname.endsWith('/schedules')) {
          if (typeof init?.body === 'string') requestBodies.push(init.body);
        }
        return Promise.resolve(new Response(JSON.stringify({ schedules: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }));
      },
    });
    await client.createSchedule({
      title: 'Workspace DAG',
      workspaceId: parseWorkspaceId('11111111-1111-4111-8111-111111111111'),
      workspaceName: 'Project',
      promptText: 'Inspect the project.',
      cronExpression: '0 22 * * *',
      frequencyLabel: '매일 22:00',
      skillPackageId: null,
      trigger: { kind: 'cron', cronExpression: '0 22 * * *', timezone: 'Asia/Seoul' },
      action: {
        kind: 'dag',
        request: {
          scope: {
            workspace_id: parseWorkspaceId('11111111-1111-4111-8111-111111111111'),
            workspace_revision: parseWorkspaceRevision(4),
            locator: {
              location_id: parseLocationId('22222222-2222-4222-8222-222222222222'),
              expected_revision: parseLocationRevision(2),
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
          workspace_host_path: '/workspace/project',
          staged_dag_waves: true,
          autonomous_coordinator: true,
        },
      },
    });

    const requestBody = requestBodies[0];
    if (requestBody === undefined) throw new Error('Expected schedule create body');
    const parsed = parseJsonText(requestBody, 'scheduled.create');
    if (!isPlainRecord(parsed) || !isPlainRecord(parsed.action)) {
      throw new Error('Expected action object');
    }
    const request = parsed.action.request;
    if (!isPlainRecord(request) || !isPlainRecord(request.authority)) {
      throw new Error('Expected DAG authority object');
    }
    expect(request.authority.expected_lease_revision).toBe(5);
    expect(typeof request.authority.expected_lease_revision).toBe('number');
  });

  it('sends a native organization team target as team_id plus organization_id, and never organization_id alone', async () => {
    const bodies: Record<string, unknown>[] = [];
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (_input, init) => {
        if (typeof init?.body === 'string') {
          const parsed = parseJsonText(init.body, 'schedule body');
          if (isPlainRecord(parsed)) bodies.push(parsed);
        }
        return Promise.resolve(new Response(JSON.stringify({ schedules: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }));
      },
    });
    const organizationId = '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a';
    const teamId = '1b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b';
    const base = {
      title: 'Weekly review council',
      workspaceId: null,
      workspaceName: 'Personal',
      skillPackageId: null,
      trigger: { kind: 'cron' as const, cronExpression: '0 9 * * 1', timezone: 'Asia/Seoul' },
      action: {
        kind: 'chat' as const,
        request: {
          threadId: 'thread-native',
          workspaceId: null,
          workspaceName: 'Personal',
          workspacePath: null,
          message: 'Review open contracts.',
          modelId: 'gpt-6.2-astra',
          provider: 'codex',
          effect: 'high',
          fastMode: false,
          enableWebSearch: false,
          attachedSkills: [],
          approval_mode: 'read-only' as const,
        },
      },
    };

    await client.createSchedule({
      ...base,
      promptText: 'Review open contracts.',
      cronExpression: '0 9 * * 1',
      frequencyLabel: '매주 월요일 09:00',
      teamId,
      teamName: 'Review team',
      organizationId,
    });
    await client.updateSchedule('sched-native', {
      ...base,
      frequencyLabel: '매주 월요일 09:00',
      teamId,
      teamName: 'Review team',
      organizationId,
    });

    const [createBody, updateBody] = bodies;
    expect(Object.keys(createBody ?? {}).sort()).toEqual([
      'action',
      'created_by_kind',
      'escalation_reason',
      'frequency_label',
      'inject_prior_summary',
      'organization_id',
      'requires_ceo_approval',
      'skill_package_id',
      'source_session_id',
      'team_id',
      'team_name',
      'title',
      'trigger',
      'workspace_id',
      'workspace_name',
    ]);
    expect(Object.keys(updateBody ?? {}).sort()).toEqual([
      'action',
      'enabled',
      'frequency_label',
      'inject_prior_summary',
      'organization_id',
      'skill_package_id',
      'team_id',
      'team_name',
      'title',
      'trigger',
      'workspace_id',
      'workspace_name',
    ]);
    for (const body of [createBody, updateBody]) {
      expect(body).toMatchObject({ team_id: teamId, team_name: 'Review team', organization_id: organizationId });
    }

    await expect(
      client.updateSchedule('sched-native', {
        ...base,
        frequencyLabel: '매주 월요일 09:00',
        teamId: null,
        organizationId,
      }),
    ).rejects.toThrow('must also name the team');
    expect(bodies).toHaveLength(2);
  });
});
