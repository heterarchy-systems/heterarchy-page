import { describe, expect, it } from 'vitest';
import { isOrganizationRealtimeEvent } from '../../src/renderer/stores/realtimeSyncStore';
import { WireDecodeError } from '../../src/shared/decode';
import { CanonicalRpcMethod } from '../../src/shared/executionContracts';
import {
  createRequestId,
  parseActivityId,
  parseAssignmentId,
  parseDagRevision,
  parseGoalId,
  parseLocationId,
  parseLocationRevision,
  parseNodeId,
  parseScopeRevision,
  parseSettlementId,
  parseSnapshotId,
  parseDagRunId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { decodeDagRun } from '../../src/renderer/api/decoders';
import {
  GatewayClient,
  type GatewayHttpError,
  GatewayOfflineError,
  resolveBrowserGatewayClientOptions,
  resolveDesktopGatewayClientSwap,
} from '../../src/renderer/api/gatewayClient';
import {
  fetchLocationWorkspacesWithFallback,
  synthesizeRegisteredForgeScope,
} from '../../src/renderer/api/dagRunScopeRecovery';
import {
  IncrementalSseParser,
  MAX_SSE_BUFFER_BYTES,
  readSseFrames,
  SseBufferLimitError,
} from '../../src/renderer/api/sseParser';

const WS_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const GOAL_ID = parseGoalId('22222222-2222-4222-8222-222222222222');
const NODE_ID = parseNodeId('33333333-3333-4333-8333-333333333333');
const ASSIGNMENT_ID = parseAssignmentId('44444444-4444-4444-8444-444444444444');
const SNAPSHOT_ID = parseSnapshotId('55555555-5555-4555-8555-555555555555');

it('fails closed with SseBufferLimitError when an SSE line or frame exceeds the buffer cap', async () => {
  expect(MAX_SSE_BUFFER_BYTES).toBe(8 * 1024 * 1024);
  const encoder = new TextEncoder();

  const lineParser = new IncrementalSseParser(64);
  expect(() => lineParser.feed(encoder.encode(`data: ${'a'.repeat(80)}`))).toThrow(
    SseBufferLimitError,
  );

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`data: ${'x'.repeat(40)}\ndata: ${'y'.repeat(40)}\n\n`));
      controller.close();
    },
  });
  const iter = readSseFrames(body, undefined, 64);
  await expect(iter.next()).rejects.toBeInstanceOf(SseBufferLimitError);
  expect(body.locked).toBe(false);
});

it('releases a fetch body that rejects before the snapshot abort listener runs', async () => {
  const abort = new AbortController();
  const error = new DOMException('Response aborted', 'AbortError');
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      abort.signal.addEventListener('abort', () => controller.error(error), { once: true });
    },
  });
  const next = readSseFrames(body, abort.signal).next();
  abort.abort();
  await expect(next).rejects.toBe(error);
  expect(body.locked).toBe(false);
});

describe('GatewayClient route contracts and error classification', () => {
  it('routes packaged file:// desktop builds through Main gatewayProxyUrl while preserving displayUrl', () => {
    const swapped = resolveDesktopGatewayClientSwap(
      false,
      {
        gatewayUrl: 'http://127.0.0.1:7979',
        gatewayProxyUrl: 'http://127.0.0.1:54321/__heterarchy_gateway/',
      },
      {
        baseUrl: 'https://gateway.example.com',
        displayUrl: 'https://gateway.example.com',
      },
    );
    expect(swapped).toEqual({
      baseUrl: 'http://127.0.0.1:54321/__heterarchy_gateway',
      displayUrl: 'http://127.0.0.1:7979',
    });
    expect(
      resolveDesktopGatewayClientSwap(
        false,
        {
          gatewayUrl: 'http://127.0.0.1:7979',
          gatewayProxyUrl: 'http://127.0.0.1:54321/__heterarchy_gateway',
        },
        {
          baseUrl: 'http://127.0.0.1:54321/__heterarchy_gateway',
          displayUrl: 'http://127.0.0.1:7979',
        },
      ),
    ).toBeNull();
  });

  it('calls /forges/dags/current and /mixed/workspace-skills with exact headers and query params', async () => {
    const capturedRequests: { url: string; method: string; headers: Headers; body: string | null }[] =
      [];

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      const body = typeof init?.body === 'string' ? init.body : null;
      capturedRequests.push({ url, method: init?.method ?? 'GET', headers, body });

      if (url.endsWith('/forges/dags/current')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              forge_api: 1,
              request_id: '66666666-6666-4666-8666-666666666666',
              ok: true,
              result: { found: false },
            }),
            { status: 200 },
          ),
        );
      }

      if (url.includes('/mixed/workspace-skills')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              workspaceId: WS_ID,
              skills: [
                {
                  name: 'impeccable',
                  description: 'UI craft',
                  scope: 'global',
                  relativeId: 'impeccable/SKILL.md',
                },
              ],
              truncated: false,
            }),
            { status: 200 },
          ),
        );
      }

      return Promise.resolve(new Response('not found', { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com/',
      fetchImpl: fakeFetch,
      getAuth: () => ({ forgeToken: 'forge-tok', orchestrationToken: 'orch-tok' }),
    });

    const dag = await client.readCurrentDag(
      {
        workspace_id: WS_ID,
        workspace_revision: parseWorkspaceRevision(1),
        locator: {
          location_id: parseLocationId('77777777-7777-4777-8777-777777777777'),
          expected_revision: parseLocationRevision(1),
          relative_root: 'repo',
        },
      },
      GOAL_ID,
    );
    expect(dag).toEqual({ found: false });

    const skills = await client.fetchWorkspaceSkills(WS_ID);
    expect(skills.skills).toHaveLength(1);

    const globalSkills = await client.fetchWorkspaceSkills();
    expect(globalSkills.skills).toHaveLength(1);

    expect(capturedRequests[0]?.url).toBe('https://gateway.example.com/forges/dags/current');
    expect(capturedRequests[0]?.headers.get('authorization')).toBe('Bearer forge-tok');

    expect(capturedRequests[1]?.url).toBe(
      `https://gateway.example.com/mixed/workspace-skills?workspaceId=${WS_ID}`,
    );
    expect(capturedRequests[1]?.headers.get('x-forge-authorization')).toBe('Bearer forge-tok');

    expect(capturedRequests[2]?.url).toBe('https://gateway.example.com/mixed/workspace-skills');
    expect(capturedRequests[2]?.headers.get('x-forge-authorization')).toBeNull();
  });

  it('sends canonical 5 attempt-key params + fromOffset on execution-snapshots output-stream', async () => {
    let requestedUrl = '';
    const encoder = new TextEncoder();

    const fakeFetch: typeof fetch = (input) => {
      requestedUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `event: snapshot_prefix\ndata: ${JSON.stringify({
                snapshotId: SNAPSHOT_ID,
                workspaceId: WS_ID,
                offset: 3,
                text: 'abc',
                status: 'SPAWNED',
              })}\n\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: completed\ndata: ${JSON.stringify({
                snapshotId: SNAPSHOT_ID,
                totalBytes: 3,
                status: 'EXITED',
                exitCode: 0,
              })}\n\n`,
            ),
          );
          controller.close();
        },
      });
      return Promise.resolve(
        new Response(stream, {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        }),
      );
    };

    const client = new GatewayClient({ fetchImpl: fakeFetch });
    const frames = [];
    for await (const frame of client.streamSnapshotOutput(WS_ID, SNAPSHOT_ID, {
      goalId: GOAL_ID,
      dagRevision: parseDagRevision(4),
      nodeId: NODE_ID,
      assignmentId: ASSIGNMENT_ID,
      attempt: 0,
      fromOffset: 2,
    })) {
      frames.push(frame);
    }

    const parsed = new URL(requestedUrl);
    expect(parsed.pathname).toBe(
      `/orchestrations/workspaces/${WS_ID}/execution-snapshots/${SNAPSHOT_ID}/output-stream`,
    );
    expect(parsed.searchParams.get('goalId')).toBe(GOAL_ID);
    expect(parsed.searchParams.get('dagRevision')).toBe('4');
    expect(parsed.searchParams.get('nodeId')).toBe(NODE_ID);
    expect(parsed.searchParams.get('assignmentId')).toBe(ASSIGNMENT_ID);
    expect(parsed.searchParams.get('attempt')).toBe('0');
    expect(parsed.searchParams.get('fromOffset')).toBe('2');
    expect(frames.map((f) => f.type)).toEqual(['snapshot_prefix', 'completed']);
  });

  it('classifies connection failures as GatewayOfflineError and HTTP 404/409 as GatewayHttpError without swallowing AbortError', async () => {
    const offlineClient = new GatewayClient({
      fetchImpl: () => Promise.reject(new TypeError('fetch failed')),
    });
    await expect(offlineClient.healthz()).rejects.toBeInstanceOf(GatewayOfflineError);

    const httpErrorClient = new GatewayClient({
      fetchImpl: () =>
        Promise.resolve(
          new Response(
            JSON.stringify({ code: 'SNAPSHOT_NOT_FOUND', message: 'Missing snapshot', retryable: false }),
            { status: 404 },
          ),
        ),
    });
    await expect(httpErrorClient.listProfiles()).rejects.toMatchObject({
      status: 404,
      code: 'SNAPSHOT_NOT_FOUND',
    } satisfies Partial<GatewayHttpError>);

    const mixedFailureClient = new GatewayClient({
      fetchImpl: () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              backend: 'forge',
              kind: 'forge_source',
              status_code: 404,
              response: {
                forge_api: 1,
                request_id: '66666666-6666-4666-8666-666666666666',
                ok: false,
                error: {
                  code: 'WORKSPACE_NOT_FOUND',
                  message: 'Workspace missing in Forge',
                  category: 'not_found',
                  retryable: false,
                  recovery_action: 'refresh',
                  recovery_hint: 'Reload workspaces',
                  readback: null,
                },
              },
            }),
            { status: 404 },
          ),
        ),
    });
    await expect(mixedFailureClient.fetchWorkspaceSkills(WS_ID)).rejects.toMatchObject({
      status: 404,
      code: 'WORKSPACE_NOT_FOUND',
      message: 'Workspace missing in Forge',
    } satisfies Partial<GatewayHttpError>);

    const mixedFailuresEnvelopeClient = new GatewayClient({
      fetchImpl: () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              failures: [
                {
                  backend: 'forge',
                  kind: 'forge_source',
                  status_code: 409,
                  response: {
                    forge_api: 1,
                    request_id: '0c72939b-ff6a-4cf9-b733-9a0016277312',
                    ok: false,
                    error: {
                      code: 'FORGE_UNAVAILABLE',
                      message: 'the Location is unavailable',
                      category: 'workspace_state',
                      retryable: false,
                      recovery_action: 'inspect_workspace',
                      recovery_hint: '',
                      readback: null,
                    },
                  },
                },
              ],
            }),
            { status: 409 },
          ),
        ),
    });
    await expect(mixedFailuresEnvelopeClient.fetchWorkspaceSkills(WS_ID)).rejects.toMatchObject({
      status: 409,
      code: 'FORGE_UNAVAILABLE',
      message: 'the Location is unavailable',
    } satisfies Partial<GatewayHttpError>);

    const controller = new AbortController();
    controller.abort();
    const abortClient = new GatewayClient({
      fetchImpl: (_input, init) => {
        if (init?.signal?.aborted) {
          return Promise.reject(new DOMException('Aborted', 'AbortError'));
        }
        return Promise.resolve(new Response('{}'));
      },
    });
    await expect(abortClient.healthz(controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('calls mixed governance-overview, forge dag settle, and workspace events SSE', async () => {
    const seenUrls: string[] = [];
    const seenHeaders: Headers[] = [];
    const encoder = new TextEncoder();

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      seenUrls.push(url);
      seenHeaders.push(new Headers(init?.headers));

      if (url.includes('/forges/dags/settle')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              forge_api: 1,
              request_id: '66666666-6666-4666-8666-666666666666',
              ok: true,
              result: {
                settlement_id: '88888888-8888-4888-8888-888888888888',
                goal_id: GOAL_ID,
                dag_revision: 4,
                state: 'applied',
                settled_at_ms: 1700000500,
                terminal_sink_node_ids: [NODE_ID],
                baseline_commit_oid: 'a'.repeat(40),
                candidate_commit_oid: 'b'.repeat(40),
                baseline_tree_blake3: 'c'.repeat(64),
                settled_tree_blake3: 'd'.repeat(64),
                settled_file_count: 2,
                upserted_paths: ['src/a.ts'],
                deleted_paths: [],
              },
            }),
            { status: 200 },
          ),
        );
      }

      if (url.includes('/mixed/workspaces/') && url.includes('/dags/governance-overview')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              workspaceId: WS_ID,
              goalId: GOAL_ID,
              forgeRequestId: '66666666-6666-4666-8666-666666666666',
              forge: {
                forge_api: 1,
                request_id: '66666666-6666-4666-8666-666666666666',
                ok: true,
                result: { found: false },
              },
              governance: {
                workspaceId: WS_ID,
                goalId: GOAL_ID,
                dagRevision: 4,
                migrationId: '99999999-9999-4999-8999-999999999999',
                sourceSequence: 11,
                settlementId: '88888888-8888-4888-8888-888888888888',
                coordinatorAgentId: 'agent-1',
                coordinatorParticipantId: null,
                workspaceLeadershipRevision: 2,
                acceptedWorkCreditCount: 1,
                evaluatedAssignmentCount: 1,
                startedMissionPlanId: null,
                startedMissionPlanRevision: null,
                settledAtMs: 1700000600,
                recallVoterFulfillmentEligible: true,
              },
            }),
            { status: 200 },
          ),
        );
      }

      if (url.includes('/orchestrations/workspaces/') && url.endsWith('/events')) {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                `event: state_changed\nid: 2:9\ndata: ${JSON.stringify({
                  epoch: 2,
                  sequence: 9,
                  kind: 'dag_run_changed',
                  resourceId: NODE_ID,
                  resourceRevision: 3,
                  workspaceId: WS_ID,
                  occurredAtMs: 1700000700,
                })}\n\n`,
              ),
            );
            controller.close();
          },
        });
        return Promise.resolve(new Response(stream, { status: 200 }));
      }

      return Promise.resolve(new Response('{}', { status: 404 }));
    };

    const client = new GatewayClient({
      fetchImpl: fakeFetch,
      getAuth: () => ({ forgeToken: 'f1', orchestrationToken: 'o1' }),
    });

    const locId = parseLocationId('77777777-7777-4777-8777-777777777777');
    const settled = await client.settleDag({
      scope: {
        workspace_id: WS_ID,
        workspace_revision: parseWorkspaceRevision(1),
        locator: {
          location_id: locId,
          expected_revision: parseLocationRevision(1),
          relative_root: 'repo',
        },
      },
      activity_id: parseActivityId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
      actor: {
        session_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        principal: { kind: 'trusted_stdio', token_id: null, grant_id: null },
        workspace_id: WS_ID,
      },
      goal_id: GOAL_ID,
      expected_goal_revision: 1,
      expected_dag_revision: parseDagRevision(4),
      settlement_id: parseSettlementId('88888888-8888-4888-8888-888888888888'),
      observed_at_ms: 1700000400,
    });
    expect(settled.state).toBe('applied');
    expect(settled.settled_file_count).toBe(2);

    const gov = await client.fetchDagGovernanceOverview(
      WS_ID,
      {
        workspace_id: WS_ID,
        workspace_revision: parseWorkspaceRevision(1),
        locator: {
          location_id: locId,
          expected_revision: parseLocationRevision(1),
          relative_root: 'repo',
        },
      },
      GOAL_ID,
      4,
    );
    expect(gov.governance.sourceSequence).toBe(11);
    expect(seenHeaders[1]?.get('x-forge-authorization')).toBe('Bearer f1');
    expect(seenHeaders[1]?.get('x-orchestration-authorization')).toBe('Bearer o1');

    const events = [];
    for await (const ev of client.streamWorkspaceEvents(WS_ID, { lastEventId: '2:8' })) {
      events.push(ev);
    }
    expect(events).toHaveLength(1);
    expect(seenUrls[2]).toBe(`http://127.0.0.1:7979/orchestrations/workspaces/${WS_ID}/events`);
    expect(seenHeaders[2]?.get('last-event-id')).toBe('2:8');
  });

  it('routes Vite loopback dev runtime through /__heterarchy_gateway and summarizes HTML 502 cleanly', async () => {
    const devOpts = resolveBrowserGatewayClientOptions(
      'https://gateway.example.com',
      {
        protocol: 'http:',
        hostname: 'localhost',
        origin: 'http://localhost:5173',
      },
      false,
    );
    expect(devOpts.baseUrl).toBe('http://localhost:5173/__heterarchy_gateway');
    expect(devOpts.displayUrl).toBe('https://gateway.example.com');

    const packagedOpts = resolveBrowserGatewayClientOptions(
      'https://gateway.example.com',
      {
        protocol: 'file:',
        hostname: '',
        origin: 'file://',
      },
      false,
    );
    expect(packagedOpts.baseUrl).toBe('https://gateway.example.com');
    expect(packagedOpts.displayUrl).toBe('https://gateway.example.com');

    const html502Client = new GatewayClient({
      ...devOpts,
      fetchImpl: () =>
        Promise.resolve(
          new Response('<!DOCTYPE html><html><body>502 Bad Gateway</body></html>', {
            status: 502,
            headers: { 'Content-Type': 'text/html' },
          }),
        ),
    });

    await expect(html502Client.healthz()).rejects.toMatchObject({
      status: 502,
      code: 'HTTP_502',
      message: 'Upstream gateway returned HTTP 502',
      retryable: true,
    } satisfies Partial<GatewayHttpError>);
  });

  it('uses the same-origin dev proxy for a local Gateway override', () => {
    const gatewayUrl = 'http://127.0.0.1:7979';
    expect(
      resolveBrowserGatewayClientOptions(
        gatewayUrl,
        { protocol: 'http:', hostname: 'localhost', origin: 'http://localhost:5173' },
        false,
      ),
    ).toEqual({
      baseUrl: 'http://localhost:5173/__heterarchy_gateway',
      displayUrl: gatewayUrl,
    });
  });

  it('uses an AxiosInstance for REST calls and aborts DAG runs via POST /dag-runs/{id}/abort', async () => {
    const dagRunId = parseDagRunId('99999999-9999-4999-8999-999999999999');
    let capturedUrl = '';
    let capturedMethod = '';

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: (input, init) => {
        capturedUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        capturedMethod = init?.method ?? 'GET';
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dagRunId,
              workspaceId: WS_ID,
              title: 'DAG Run to Abort',
              state: 'ABORTED',
              maxMembers: 8,
              maxSpawnDepth: 3,
              maxTotalTurns: 16,
              totalTurnsUsed: 2,
              requiredVerifierQuorum: 1,
              baselineCommitOid: 'a'.repeat(40),
              baselineTreeBlake3Hex: 'b'.repeat(64),
              convergedCommitOid: null,
              convergedTreeBlake3Hex: null,
              convergedDiffDigestHex: null,
              settlementRequestId: null,
              revision: 2,
              createdAtMs: 1700000000000,
              updatedAtMs: 1700000010000,
              replayed: false,
            }),
            { status: 200 },
          ),
        );
      },
    });

    expect(typeof client.axiosInstance.request).toBe('function');
    expect(client.axiosInstance.defaults.baseURL).toBe('https://gateway.example.com');

    const abortedRun = await client.abortDagRun(WS_ID, dagRunId);
    expect(capturedMethod).toBe('POST');
    expect(capturedUrl).toBe(
      `https://gateway.example.com/orchestrations/workspaces/${WS_ID}/dag-runs/${dagRunId}/abort`,
    );
    expect(abortedRun.state).toBe('ABORTED');
  });

  it('routes all 8 organization ledger endpoints with orchestration auth, fail-closed CAS guards, and SSE refresh predicates', async () => {
    const teamId = '33333333-3333-4333-8333-333333333333';
    const locId = parseLocationId('77777777-7777-4777-8777-777777777777');
    const requestId = createRequestId();
    const seen: { method: string; url: string; auth: string | null; body: unknown }[] = [];

    const scope = {
      workspaceId: WS_ID,
      locationId: locId,
      locationRevision: parseLocationRevision(1),
      workspaceRevision: parseWorkspaceRevision(2),
      locator: 'v1:location:1:workspace',
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      getAuth: () => ({ orchestrationToken: 'orch-op-token' }),
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const headers = new Headers(init?.headers);
        const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
        seen.push({
          method: init?.method ?? 'GET',
          url,
          auth: headers.get('authorization'),
          body,
        });
        if (url.endsWith('/teams?limit=64')) {
          return Promise.resolve(new Response(JSON.stringify({ items: [], truncated: false }), { status: 200 }));
        }
        if (url.endsWith(`/teams/${teamId}/members?limit=64`)) {
          return Promise.resolve(new Response(JSON.stringify({ items: [], truncated: false }), { status: 200 }));
        }
        if (url.endsWith(`/teams/${teamId}/retire`)) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                scope,
                requestId,
                teamId,
                mutation: {
                  team: {
                    teamId,
                    workspaceId: WS_ID,
                    name: 'Core',
                    purpose: 'Ops',
                    state: 'retired',
                    revision: 4,
                    createdBy: {
                      key: 'operator',
                      displayName: 'Operator',
                      participationId: null,
                      profileId: null,
                      participantId: null,
                      sessionId: null,
                    },
                    createdAtMs: 10,
                    updatedAtMs: 20,
                    formedAtMs: 15,
                  },
                  membership: null,
                  initialMembers: [],
                  created: false,
                  replayed: false,
                },
              }),
              { status: 200 },
            ),
          );
        }
        if (url.includes('/leadership?')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ leadership: null, reviewHistory: { entries: [], nextCursor: null } }),
              { status: 200 },
            ),
          );
        }
        if (url.endsWith('/leadership/failover') || url.endsWith('/leadership/vacate')) {
          const nextState = url.endsWith('/failover') ? 'failover_required' : 'vacant';
          return Promise.resolve(
            new Response(
              JSON.stringify({
                record: {
                  workspaceId: WS_ID,
                  activityId: null,
                  teamId,
                  state: nextState,
                  leaderParticipantId: null,
                  leadershipRevision: 5,
                  stabilizationUntilMs: null,
                  updatedAtMs: 30,
                },
                leadership: null,
              }),
              { status: 200 },
            ),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              workspaceId: WS_ID,
              teamId: url.includes('team-scores') ? teamId : null,
              windowMs: 604_800_000,
              perSubject: [],
              totalCredits: 10,
              subjectArithmeticMean: 5,
              subjectMeanRemainderNumerator: 0,
              meanSubjectCount: 2,
              subjectTotalCredits: 10,
              unattributedCount: 0,
              fulfillmentCompleted: 2,
              fulfillmentEvaluated: 3,
            }),
            { status: 200 },
          ),
        );
      },
    });

    await client.listOrganizationTeams(WS_ID, 64);
    await client.listOrganizationTeamMembers(WS_ID, teamId, 64);
    await client.retireOrganizationTeam(WS_ID, teamId, {
      scope,
      requestId,
      teamId,
      expectedTeamRevision: 3,
    });
    await client.getOrganizationLeadership(WS_ID, { teamId, limit: 32 });
    const failover = await client.failoverOrganizationLeadership(WS_ID, {
      scope,
      teamId,
      expectedLeadershipRevision: 4,
    });
    const vacate = await client.vacateOrganizationLeadership(WS_ID, {
      teamId,
      expectedLeadershipRevision: 5,
    });
    const wsCredits = await client.getWorkspaceWorkCreditScores(WS_ID);
    const teamCredits = await client.getTeamWorkCreditScores(WS_ID, teamId);

    expect(failover.record.state).toBe('failover_required');
    expect(vacate.record.state).toBe('vacant');
    expect(wsCredits.totalCredits).toBe(10);
    expect(teamCredits.teamId).toBe(teamId);
    expect(seen.every((entry) => entry.auth === 'Bearer orch-op-token')).toBe(true);
    expect(seen.map((entry) => `${entry.method} ${new URL(entry.url).pathname}${new URL(entry.url).search}`)).toEqual([
      `GET /orchestrations/workspaces/${WS_ID}/teams?limit=64`,
      `GET /orchestrations/workspaces/${WS_ID}/teams/${teamId}/members?limit=64`,
      `POST /orchestrations/workspaces/${WS_ID}/teams/${teamId}/retire`,
      `GET /orchestrations/workspaces/${WS_ID}/leadership?teamId=${teamId}&limit=32`,
      `POST /orchestrations/workspaces/${WS_ID}/leadership/failover`,
      `POST /orchestrations/workspaces/${WS_ID}/leadership/vacate`,
      `GET /orchestrations/workspaces/${WS_ID}/work-credits/scores`,
      `GET /orchestrations/workspaces/${WS_ID}/work-credits/team-scores?teamId=${teamId}`,
    ]);
    expect(seen[2]?.body).toEqual({ scope, requestId, teamId, expectedTeamRevision: 3 });
    expect(seen[4]?.body).toEqual({ scope, teamId, expectedLeadershipRevision: 4 });
    expect(seen[5]?.body).toEqual({ teamId, expectedLeadershipRevision: 5 });

    // Fail-closed validation boundaries
    await expect(
      client.failoverOrganizationLeadership(WS_ID, { teamId, expectedLeadershipRevision: 0 }),
    ).rejects.toThrow(RangeError);
    await expect(
      client.retireOrganizationTeam(WS_ID, teamId, {
        scope,
        requestId,
        teamId: 'other-team',
        expectedTeamRevision: 1,
      }),
    ).rejects.toThrow(WireDecodeError);

    // SSE organization refresh predicates
    expect(isOrganizationRealtimeEvent('leadership_changed')).toBe(true);
    expect(isOrganizationRealtimeEvent('team_changed')).toBe(true);
    expect(isOrganizationRealtimeEvent('membership_changed')).toBe(true);
    expect(isOrganizationRealtimeEvent('settlement_projected')).toBe(true);
    expect(isOrganizationRealtimeEvent('agent_state_changed')).toBe(false);
    expect(isOrganizationRealtimeEvent('dag_run_event_posted')).toBe(false);
  });

  it('discovers Forge workspaces via workspace.scope_snapshot, falls back only on 404/405 or absent method, and filters ghost Orchestration scopes', async () => {
    const locId = parseLocationId('77777777-7777-4777-8777-777777777777');
    const locRev = parseLocationRevision(2);
    const ghostWsId = parseWorkspaceId('99999999-9999-4999-8999-999999999999');
    const liveEntry = {
      workspace_id: WS_ID,
      display_name: 'repo-root',
      workspace_revision: 3,
      locator: `hf1:${locId}:2:cmVwby1yb290`,
    };
    const forgeOk = (entries: readonly unknown[]): Response =>
      new Response(
        JSON.stringify({
          forge_api: 1,
          request_id: '66666666-6666-4666-8666-666666666666',
          ok: true,
          result: { entries },
        }),
        { status: 200 },
      );

    // 1. Primary path uses POST /forges/workspaces/scope-snapshot with CanonicalRpcMethod.WORKSPACE_SCOPE_SNAPSHOT.
    const primarySeen: { path: string; op: unknown; auth: string | null }[] = [];
    const primaryClient = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      getAuth: () => ({ forgeToken: 'forge-tok' }),
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const parsed: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
        const op = typeof parsed === 'object' && parsed !== null && 'op' in parsed ? parsed.op : undefined;
        primarySeen.push({ path: new URL(url).pathname, op, auth: new Headers(init?.headers).get('authorization') });
        return Promise.resolve(forgeOk([liveEntry]));
      },
    });
    const liveList = await fetchLocationWorkspacesWithFallback(primaryClient, locId, locRev);
    expect(liveList).toHaveLength(1);
    expect(primarySeen).toEqual([
      {
        path: '/forges/workspaces/scope-snapshot',
        op: CanonicalRpcMethod.WORKSPACE_SCOPE_SNAPSHOT,
        auth: 'Bearer forge-tok',
      },
    ]);

    // 2. Fallback to /forges/workspaces/list ONLY on 404 or 405; non-404/405 errors fail closed.
    for (const status of [404, 405] as const) {
      const seenPaths: string[] = [];
      const fallbackClient = new GatewayClient({
        baseUrl: 'https://gateway.example.com',
        fetchImpl: (input) => {
          const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
          const pathname = new URL(url).pathname;
          seenPaths.push(pathname);
          if (pathname === '/forges/workspaces/scope-snapshot') {
            return Promise.resolve(
              new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'unsupported' }), { status }),
            );
          }
          return Promise.resolve(forgeOk([liveEntry]));
        },
      });
      const recovered = await fetchLocationWorkspacesWithFallback(fallbackClient, locId, locRev);
      expect(recovered).toHaveLength(1);
      expect(seenPaths).toEqual(['/forges/workspaces/scope-snapshot', '/forges/workspaces/list']);
    }

    const failClosedPaths: string[] = [];
    const failingClient = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        failClosedPaths.push(new URL(url).pathname);
        return Promise.resolve(
          new Response(JSON.stringify({ code: 'UPSTREAM_ERROR', message: 'boom' }), { status: 500 }),
        );
      },
    });
    await expect(fetchLocationWorkspacesWithFallback(failingClient, locId, locRev)).rejects.toMatchObject({
      status: 500,
      code: 'UPSTREAM_ERROR',
    });
    expect(failClosedPaths).toEqual(['/forges/workspaces/scope-snapshot']);

    // 3. Mock client omitting listForgeWorkspaceScopeSnapshot falls back cleanly to listForgeWorkspaces.
    const legacyMockResult = await fetchLocationWorkspacesWithFallback(
      { listForgeWorkspaces: () => Promise.resolve(liveList) },
      locId,
      locRev,
    );
    expect(legacyMockResult).toEqual(liveList);

    // 4. Ghost Orchestration scope filtering: drop synthesized scope when absent from enabled location snapshot.
    const enabledLocations = [
      { location_id: locId, display_name: 'root', revision: locRev, state: 'enabled' as const },
    ];
    const ghostScope = {
      workspaceId: ghostWsId,
      revision: parseScopeRevision(1),
      locationId: locId,
      locationRevision: locRev,
      workspaceRevision: parseWorkspaceRevision(1),
      locator: `hf1:${locId}:2:Z2hvc3Q`,
      generation: 1,
      active: true,
      updatedAtMs: 1_000,
      replayed: false,
    };
    const liveScope = { ...ghostScope, workspaceId: WS_ID, locator: liveEntry.locator };
    const snapshotMap = new Map<string, typeof liveList>([[locId, liveList]]);

    expect(synthesizeRegisteredForgeScope(ghostScope, enabledLocations, snapshotMap)).toBeNull();
    expect(synthesizeRegisteredForgeScope(liveScope, enabledLocations, snapshotMap)).not.toBeNull();
    expect(synthesizeRegisteredForgeScope(ghostScope, [], snapshotMap)).not.toBeNull();
    expect(synthesizeRegisteredForgeScope(ghostScope, enabledLocations, new Map())).not.toBeNull();
  });

  it('decodes optional DagRun executionPlan and staffingPolicy with backward, null, and fail-closed enum compatibility', () => {
    const baseWire = {
      dagRunId: parseDagRunId('55555555-5555-4555-8555-555555555555'),
      workspaceId: WS_ID,
      title: 'Contract Run',
      state: 'ACTIVE',
      maxMembers: 4,
      maxSpawnDepth: 2,
      maxTotalTurns: 20,
      totalTurnsUsed: 1,
      requiredVerifierQuorum: 1,
      baselineCommitOid: 'a'.repeat(40),
      baselineTreeBlake3Hex: 'b'.repeat(64),
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementRequestId: null,
      revision: 1,
      createdAtMs: 1_000,
      updatedAtMs: 2_000,
      replayed: false,
    };

    const legacy = decodeDagRun(baseWire, 'dagRun.run');
    expect(legacy.executionPlan).toBeUndefined();
    expect(legacy.staffingPolicy).toBeUndefined();

    const nullableWire = decodeDagRun(
      { ...baseWire, executionPlan: null, staffingPolicy: null },
      'dagRun.run',
    );
    expect(nullableWire.executionPlan).toBeUndefined();
    expect(nullableWire.staffingPolicy).toBeUndefined();

    const graphAuto = decodeDagRun(
      { ...baseWire, executionPlan: 'GRAPH', staffingPolicy: 'AUTO' },
      'dagRun.run',
    );
    expect(graphAuto.executionPlan).toBe('GRAPH');
    expect(graphAuto.staffingPolicy).toBe('AUTO');

    const graphManual = decodeDagRun(
      { ...baseWire, executionPlan: 'GRAPH', staffingPolicy: 'MANUAL' },
      'dagRun.run',
    );
    expect(graphManual.executionPlan).toBe('GRAPH');
    expect(graphManual.staffingPolicy).toBe('MANUAL');

    expect(() =>
      decodeDagRun({ ...baseWire, executionPlan: 'BOARD' }, 'dagRun.run'),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeDagRun({ ...baseWire, executionPlan: 'UNKNOWN_PLAN' }, 'dagRun.run'),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeDagRun({ ...baseWire, staffingPolicy: 'HYBRID' }, 'dagRun.run'),
    ).toThrow(WireDecodeError);

    // Extended lifecycle states decode cleanly; unknown states still fail closed.
    const replan = decodeDagRun({ ...baseWire, state: 'REPLAN_REQUESTED' }, 'dagRun.run');
    expect(replan.state).toBe('REPLAN_REQUESTED');
    const humanReview = decodeDagRun({ ...baseWire, state: 'HUMAN_REVIEW' }, 'dagRun.run');
    expect(humanReview.state).toBe('HUMAN_REVIEW');
    expect(() =>
      decodeDagRun({ ...baseWire, state: 'PAUSED_UNKNOWN' }, 'dagRun.run'),
    ).toThrow(WireDecodeError);
  });
});
