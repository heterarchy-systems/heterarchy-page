import { describe, expect, it } from 'vitest';
import { isPlainRecord, parseJsonText } from '../../src/shared/decode';
import {
  parseLocationId,
  parseLocationRevision,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type { CreateScheduleRequest, UpdateScheduleRequest } from '../../src/renderer/api/types';

function makeChatAction() {
  return {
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
}

describe('GatewayClient scheduled execution and discussion handoff routes', () => {
  it.each([
    {
      label: 'legacy team target with handoff metadata',
      teamId: 'team-quant',
      teamName: 'Quant Research Team',
      organizationId: undefined,
      onParked: 'safe_mode_tick' as const,
      maxTickDurationSeconds: 180,
      maxConsecutiveFailures: 5,
    },
    {
      label: 'native organization team target',
      teamId: '1b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b',
      teamName: 'Review team',
      organizationId: '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a',
      onParked: 'continue' as const,
      maxTickDurationSeconds: null,
      maxConsecutiveFailures: 2,
    },
  ])(
    'serializes create/update wire contract including liveness fields ($label)',
    async ({ teamId, teamName, organizationId, onParked, maxTickDurationSeconds, maxConsecutiveFailures }) => {
      const requests: { readonly path: string; readonly method: string; readonly body: string | null }[] = [];
      const client = new GatewayClient({
        baseUrl: 'http://127.0.0.1:7979',
        fetchImpl: (input, init) => {
          const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
          const path = new URL(url).pathname;
          requests.push({
            path,
            method: init?.method ?? 'GET',
            body: typeof init?.body === 'string' ? init.body : null,
          });
          return Promise.resolve(
            new Response(JSON.stringify({ schedules: [] }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
          );
        },
      });
      const base: Omit<CreateScheduleRequest, 'promptText' | 'cronExpression'> = {
        title: 'Team weekly sync',
        workspaceId: organizationId === undefined ? 'ws-1' : null,
        workspaceName: organizationId === undefined ? 'Herterarchy' : 'Personal',
        frequencyLabel: '평일(월~금) 09:00',
        skillPackageId: null,
        trigger: { kind: 'cron', cronExpression: '0 9 * * 1-5', timezone: 'Asia/Seoul' },
        action: makeChatAction(),
        teamId,
        teamName,
        organizationId,
        onParked,
        maxTickDurationSeconds,
        maxConsecutiveFailures,
      };

      await client.createSchedule({
        ...base,
        promptText: 'Discuss a milestone.',
        cronExpression: '0 9 * * 1-5',
        createdByKind: 'discussion_handoff',
        sourceSessionId: 'disc-42',
        injectPriorSummary: true,
        requiresCeoApproval: true,
        escalationReason: '자본 한도 변경 점검',
      });
      const updateReq: UpdateScheduleRequest = {
        ...base,
        injectPriorSummary: false,
        enabled: true,
      };
      await client.updateSchedule('sched-1', updateReq);

      const createBody = parseJsonText(requests[0]?.body ?? '{}', 'create');
      const updateBody = parseJsonText(requests[1]?.body ?? '{}', 'update');
      expect(createBody).toMatchObject({
        team_id: teamId,
        team_name: teamName,
        organization_id: organizationId ?? null,
        on_parked: onParked,
        max_tick_duration_seconds: maxTickDurationSeconds,
        max_consecutive_failures: maxConsecutiveFailures,
      });
      expect(updateBody).toMatchObject({
        team_id: teamId,
        team_name: teamName,
        organization_id: organizationId ?? null,
        on_parked: onParked,
        max_tick_duration_seconds: maxTickDurationSeconds,
        max_consecutive_failures: maxConsecutiveFailures,
        inject_prior_summary: false,
        enabled: true,
      });
      expect(createBody).not.toHaveProperty('prompt_text');
      expect(createBody).not.toHaveProperty('cron_expression');
    },
  );

  it('rejects organization_id without team_id before sending, and serializes approval, resolve, run-now, handoff, and optional DAG settlement_mode', async () => {
    const requests: { readonly path: string; readonly method: string; readonly body: string | null }[] = [];
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        requests.push({
          path,
          method: init?.method ?? 'GET',
          body: typeof init?.body === 'string' ? init.body : null,
        });
        const response: unknown = path.endsWith('/schedule-handoff')
          ? {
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
            }
          : { schedules: [] };
        return Promise.resolve(
          new Response(JSON.stringify(response), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        );
      },
    });

    await expect(
      client.updateSchedule('sched-native', {
        title: 'Bad target',
        workspaceId: null,
        workspaceName: 'Personal',
        skillPackageId: null,
        trigger: { kind: 'cron', cronExpression: '0 9 * * 1', timezone: 'Asia/Seoul' },
        action: makeChatAction(),
        teamId: null,
        organizationId: '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a',
      }),
    ).rejects.toThrow('must also name the team');
    expect(requests).toHaveLength(0);

    await client.decideScheduleApproval('sched-1', 'approve');
    await client.resolveScheduleOccurrence('occ-1', 'mark_completed', 'Verified manual output');
    await client.runScheduleNow('sched-1', '11111111-1111-4111-8111-111111111111');
    const handoff = await client.createScheduleHandoff('disc-42', {
      additionalInstructions: '평일 오전 기준으로 제안해줘',
    });

    expect(requests.map((req) => `${req.method} ${req.path}`)).toEqual([
      'POST /diagnostics/console/schedules/sched-1/approval',
      'POST /diagnostics/console/schedule-runs/occ-1/resolve',
      'POST /diagnostics/console/schedules/sched-1/run-now',
      'POST /diagnostics/console/discussions/disc-42/schedule-handoff',
    ]);
    expect(parseJsonText(requests[0]?.body ?? '{}', 'approval')).toEqual({ decision: 'approve' });
    expect(parseJsonText(requests[1]?.body ?? '{}', 'resolve')).toEqual({
      resolution: 'mark_completed',
      note: 'Verified manual output',
    });
    expect(parseJsonText(requests[2]?.body ?? '{}', 'runNow')).toEqual({
      request_id: '11111111-1111-4111-8111-111111111111',
    });
    expect(handoff.requiresCeoApproval).toBe(true);

    const baseDag = {
      scope: {
        workspace_id: parseWorkspaceId('11111111-1111-4111-8111-111111111111'),
        workspace_revision: parseWorkspaceRevision(1),
        locator: {
          location_id: parseLocationId('22222222-2222-4222-8222-222222222222'),
          expected_revision: parseLocationRevision(1),
          relative_root: 'project',
        },
      },
      authority: null,
      count: 3,
      provider: 'codex' as const,
      model_id: 'gpt-6.2-astra',
      effect: 'high',
      prompt: 'Inspect.',
      approval_mode: 'ask_for_approval' as const,
      agent_slots: [],
      excluded_model_ids: [],
      workspace_host_path: '/workspace/project',
      staged_dag_waves: true,
      autonomous_coordinator: true,
    };
    await client.createSchedule({
      title: 'DAG default settlement',
      workspaceId: null,
      workspaceName: 'Project',
      promptText: 'Inspect.',
      cronExpression: '0 22 * * *',
      frequencyLabel: '매일 22:00',
      skillPackageId: null,
      trigger: { kind: 'cron', cronExpression: '0 22 * * *', timezone: 'Asia/Seoul' },
      action: { kind: 'dag', request: baseDag },
    });
    await client.createSchedule({
      title: 'DAG explicit settlement',
      workspaceId: null,
      workspaceName: 'Project',
      promptText: 'Inspect.',
      cronExpression: '0 22 * * *',
      frequencyLabel: '매일 22:00',
      skillPackageId: null,
      trigger: { kind: 'cron', cronExpression: '0 22 * * *', timezone: 'Asia/Seoul' },
      action: {
        kind: 'dag',
        request: { ...baseDag, settlement_mode: 'STRUCTURED_DECISION_RECEIPT' },
      },
    });
    const omittedParsed = parseJsonText(requests[4]?.body ?? '{}', 'dag-omitted');
    const explicitParsed = parseJsonText(requests[5]?.body ?? '{}', 'dag-explicit');
    if (
      !isPlainRecord(omittedParsed) ||
      !isPlainRecord(omittedParsed.action) ||
      !isPlainRecord(omittedParsed.action.request) ||
      !isPlainRecord(explicitParsed) ||
      !isPlainRecord(explicitParsed.action) ||
      !isPlainRecord(explicitParsed.action.request)
    ) {
      throw new Error('Expected DAG action request records');
    }
    expect(omittedParsed.action.request).not.toHaveProperty('settlement_mode');
    expect(explicitParsed.action.request.settlement_mode).toBe('STRUCTURED_DECISION_RECEIPT');
  });
});
