import { describe, expect, it } from 'vitest';
import { isPlainRecord, parseJsonText } from '../../src/shared/decode';
import {
  parseLocationId,
  parseLocationRevision,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type { ScheduledOccurrence } from '../../src/renderer/api/types';

const OCCURRENCE: ScheduledOccurrence = {
  occurrenceId: 'occ-1',
  scheduleId: 'sched-1',
  status: 'blocked',
  dueAtMs: 1_800_000_000_000,
  updatedAtMs: 1_800_000_000_001,
  executionKind: 'chat',
  executionId: null,
  error: 'Chat CLI is unavailable.',
};

describe('GatewayClient scheduled execution routes', () => {
  it('sends immutable action and trigger config and uses stable occurrence IDs for run, claim, and report', async () => {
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
      if (path.endsWith('/schedule-runs/pending')) response = { runs: [] };
      if (path.endsWith('/claim')) {
        response = { claimed: false, occurrence: null, claim_token: null, action: null };
      }
      if (path.endsWith('/report')) {
        response = {
          occurrence_id: OCCURRENCE.occurrenceId,
          schedule_id: OCCURRENCE.scheduleId,
          status: OCCURRENCE.status,
          due_at_ms: OCCURRENCE.dueAtMs,
          updated_at_ms: OCCURRENCE.updatedAtMs,
          execution_kind: OCCURRENCE.executionKind,
          execution_id: OCCURRENCE.executionId,
          error: OCCURRENCE.error,
        };
      }
      return Promise.resolve(new Response(JSON.stringify(response), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));
    };
    const client = new GatewayClient({ baseUrl: 'http://127.0.0.1:7979', fetchImpl });

    await client.createSchedule({
      title: 'Daily discussion',
      workspaceId: null,
      workspaceName: 'Personal',
      promptText: 'Discuss a milestone.',
      cronExpression: '0 22 * * *',
      frequencyLabel: '매일 22:00',
      skillPackageId: null,
      trigger: { kind: 'cron', cronExpression: '0 22 * * *', timezone: 'Asia/Seoul' },
      action: {
        kind: 'chat',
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
          approval_mode: 'read-only',
        },
      },
    });
    await client.runScheduleNow('sched-1', '11111111-1111-4111-8111-111111111111');
    await client.fetchPendingScheduledRuns();
    const claim = await client.claimScheduledRun('occ-1', '22222222-2222-4222-8222-222222222222');
    const report = await client.reportScheduledRun('occ-1', {
      claimToken: 'claim-token',
      status: 'blocked',
      executionId: null,
      error: 'Chat CLI is unavailable.',
    });

    expect(requests.map((request) => request.path)).toEqual([
      '/diagnostics/console/schedules',
      '/diagnostics/console/schedules/sched-1/run-now',
      '/diagnostics/console/schedule-runs/pending',
      '/diagnostics/console/schedule-runs/occ-1/claim',
      '/diagnostics/console/schedule-runs/occ-1/report',
    ]);
    const createBody: unknown = JSON.parse(requests[0]?.body ?? '{}');
    expect(createBody).toMatchObject({
      trigger: { kind: 'cron', cron_expression: '0 22 * * *', timezone: 'Asia/Seoul' },
      action: { kind: 'chat', request: { thread_id: 'thread-1', workspace_id: null } },
    });
    expect(createBody).not.toHaveProperty('prompt_text');
    expect(createBody).not.toHaveProperty('cron_expression');
    expect(createBody).not.toHaveProperty('frequency_label');
    expect(JSON.parse(requests[1]?.body ?? '{}')).toEqual({
      request_id: '11111111-1111-4111-8111-111111111111',
    });
    expect(JSON.parse(requests[3]?.body ?? '{}')).toEqual({
      executor_id: '22222222-2222-4222-8222-222222222222',
    });
    expect(JSON.parse(requests[4]?.body ?? '{}')).toEqual({
      claim_token: 'claim-token',
      status: 'blocked',
      execution_id: null,
      error: 'Chat CLI is unavailable.',
    });
    expect(claim.claimed).toBe(false);
    expect(report).toEqual(OCCURRENCE);
  });

  it('serializes the Swarm lease revision as a strict JSON integer', async () => {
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
      title: 'Workspace swarm',
      workspaceId: parseWorkspaceId('11111111-1111-4111-8111-111111111111'),
      workspaceName: 'Project',
      promptText: 'Inspect the project.',
      cronExpression: '0 22 * * *',
      frequencyLabel: '매일 22:00',
      skillPackageId: null,
      trigger: { kind: 'cron', cronExpression: '0 22 * * *', timezone: 'Asia/Seoul' },
      action: {
        kind: 'swarm',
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
          mode: { kind: 'STANDALONE', hybridTarget: null },
          count: 3,
          provider: 'codex',
          model_id: 'gpt-6.2-astra',
          effect: 'high',
          prompt: 'Inspect the project.',
          approval_mode: 'ask_for_approval',
          agent_slots: [],
          excluded_model_ids: [],
          workspace_host_path: '/workspace/project',
          staged_dag_waves: false,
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
      throw new Error('Expected Swarm authority object');
    }
    expect(request.authority.expected_lease_revision).toBe(5);
    expect(typeof request.authority.expected_lease_revision).toBe('number');
  });
});
