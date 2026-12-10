import { describe, expect, it } from 'vitest';
import { isPlainRecord } from '../../src/shared/decode';
import { i18n } from '../../src/renderer/i18n';
import {
  parseDagRunEventSeq,
  parseDagRunId,
  parseDagRunMemberId,
  parseDagRunRevision,
  parseGoalId,
  parseLocationId,
  parseLocationRevision,
  parseNodeId,
  parseProfileId,
  parseScopeRevision,
  parseSnapshotId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { GatewayHttpError } from '../../src/renderer/api/gatewayErrors';
import { resumeComposerDagRun } from '../../src/renderer/api/resumeComposerDag';
import {
  isComposerModelExcluded,
  mapApprovalModeToWire,
  resolveComposerDagTarget,
  resolveDagRunExecutionPermissions,
  runComposerDag,
  type ComposerDagRunMember,
  type ComposerDagRunObserver,
} from '../../src/renderer/api/runComposerDag';
import type {
  DagRun,
  DagRunMember,
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
} from '../../src/renderer/api/types';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const LOCATION_ID = parseLocationId('22222222-2222-4222-8222-222222222222');
const GOAL_ID = parseGoalId('33333333-3333-4333-8333-333333333333');
const NODE_ID = parseNodeId('44444444-4444-4444-8444-444444444444');
const RUN_ID = parseDagRunId('55555555-5555-4555-8555-555555555555');
const COORD_ID = parseDagRunMemberId('77777777-7777-4777-8777-777777777701');
const WORKER_ID = parseDagRunMemberId('77777777-7777-4777-8777-777777777702');
const SNAP_1 = parseSnapshotId('88888888-8888-4888-8888-888888888801');
const LEASE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PARTICIPANT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const SCOPE: ForgeWorkspaceScope = {
  workspace_id: WORKSPACE_ID,
  workspace_revision: parseWorkspaceRevision(1),
  locator: {
    location_id: LOCATION_ID,
    expected_revision: parseLocationRevision(1),
    relative_root: '/tmp/heterarchy-page-test',
  },
};

const REGISTERED_SCOPE: RegisteredWorkspaceScope = {
  workspaceId: WORKSPACE_ID,
  revision: parseScopeRevision(1),
  locationId: LOCATION_ID,
  locationRevision: parseLocationRevision(1),
  workspaceRevision: parseWorkspaceRevision(1),
  locator: `v1:${LOCATION_ID}:1:/tmp/heterarchy-page-test`,
  generation: 1,
  active: true,
  updatedAtMs: 1_000,
  replayed: false,
};

const RESPONSE_QUERY_SCOPE = {
  workspaceId: WORKSPACE_ID,
  locationId: LOCATION_ID,
  locationRevision: 1,
  workspaceRevision: 1,
  locator: REGISTERED_SCOPE.locator,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeRun(state: DagRun['state'] = 'ACTIVE'): DagRun {
  return {
    dagRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'Composer DAG Run',
    state,
    maxMembers: 2,
    maxSpawnDepth: 2,
    maxTotalTurns: 8,
    totalTurnsUsed: state === 'SETTLED' ? 2 : 0,
    requiredVerifierQuorum: 1,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: parseDagRunRevision(1),
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
    replayed: false,
  };
}

function makeWireMember(
  memberId: DagRunMember['memberId'],
  rosterName: string,
  roleKind: DagRunMember['roleKind'],
  memberState: DagRunMember['memberState'],
  turnsUsed: number,
  activeSnapshotId: DagRunMember['activeSnapshotId'] = null,
  latestSnapshotId: DagRunMember['latestSnapshotId'] = null,
): DagRunMember {
  return {
    memberId,
    dagRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    rosterName,
    roleKind,
    parentMemberId: null,
    spawnDepth: roleKind === 'COORDINATOR' ? 0 : 1,
    workspaceMode: roleKind === 'WORKER' ? 'SHARE' : 'INHERIT',
    worktreePath: '/tmp/heterarchy-page-test',
    memberState,
    identity: {
      profileId: parseProfileId('12121212-1212-4121-8121-121212121212'),
      participantId: PARTICIPANT_ID,
      principal: { kind: 'direct_token', id: PARTICIPANT_ID },
    },
    committedSeenSeq: parseDagRunEventSeq(turnsUsed),
    inflightTargetSeq: parseDagRunEventSeq(turnsUsed),
    activeSnapshotId,
    latestSnapshotId,
    latestSnapshotAttempt: latestSnapshotId !== null ? 1 : null,
    attemptEpoch: 1,
    turnsUsed,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
  };
}

describe('runComposerDag Console BFF launcher & contract boundaries', () => {
  it('launches via single Console BFF POST with zero client preflight calls, awaits onRunCreated before onRun, and forwards authoritative terminalSummary', async () => {
    const events: string[] = [];
    const seenPaths: string[] = [];
    const launchedBodies: Record<string, unknown>[] = [];
    let inspectCalls = 0;

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        seenPaths.push(path);
        const body: unknown =
          typeof init?.body === 'string' && init.body.length > 0 ? JSON.parse(init.body) : null;

        if (path === `/diagnostics/console/workspaces/${WORKSPACE_ID}/dag-runs/launch`) {
          events.push('launchConsoleDagRun');
          if (isPlainRecord(body)) {
            launchedBodies.push(body);
          }
          return Promise.resolve(
            jsonResponse(
              {
                run: makeRun('ACTIVE'),
                members: [
                  makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WORKING', 0, SNAP_1),
                  makeWireMember(WORKER_ID, 'worker-1', 'WORKER', 'WAITING', 0, null),
                ],
                driverStatus: 'RUNNING',
                replayed: false,
                registeredScope: RESPONSE_QUERY_SCOPE,
              },
              201,
            ),
          );
        }
        if (path === `/orchestrations/workspaces/${WORKSPACE_ID}/dag-runs/${RUN_ID}`) {
          inspectCalls += 1;
          return Promise.resolve(
            jsonResponse({
              run: makeRun('SETTLED'),
              members: [
                makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAITING', 1, null, SNAP_1),
                makeWireMember(WORKER_ID, 'worker-1', 'WORKER', 'WAITING', 1, null, null),
              ],
              acceptanceCriteria: [],
              verificationPanel: null,
              verdicts: [],
              driverStatus: 'IDLE',
              terminalDisposition: 'DELIVERED',
              terminalSummary: 'Authoritative backend synthesis summary.',
            }),
          );
        }
        return Promise.resolve(new Response(`unexpected ${path}`, { status: 404 }));
      },
    });

    const runReadbacks: { readonly run: DagRun; readonly members: readonly ComposerDagRunMember[] }[] = [];
    const dispositions: { readonly disposition: string; readonly summaryText: string }[] = [];
    const observer: ComposerDagRunObserver = {
      onCreateRequested: () => {
        events.push('onCreateRequested');
      },
      onRunCreated: async () => {
        await Promise.resolve();
        events.push('onRunCreated');
      },
      onRun: (run, members) => {
        events.push(`onRun:${run.state}`);
        runReadbacks.push({ run, members });
      },
      onSnapshot: (member, snapshotId) => {
        events.push(`onSnapshot:${member.rosterName}:${snapshotId}`);
      },
      onOutcome: (member, status) => {
        events.push(`onOutcome:${member.rosterName}:${status}`);
      },
      onDisposition: (disposition, summaryText) => {
        events.push(`onDisposition:${disposition}`);
        dispositions.push({ disposition, summaryText });
      },
    };

    await runComposerDag({
      client,
      scope: SCOPE,
      registeredScope: REGISTERED_SCOPE,
      count: 2,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      approvalMode: 'approve_for_me',
      workspaceHostPath: '/tmp/heterarchy-page-test',
      prompt: 'Inspect architecture and report findings',
      pollIntervalMs: 5,
      signal: new AbortController().signal,
      observer,
    });

    expect(inspectCalls).toBe(1);
    expect(seenPaths).toEqual([
      `/diagnostics/console/workspaces/${WORKSPACE_ID}/dag-runs/launch`,
      `/orchestrations/workspaces/${WORKSPACE_ID}/dag-runs/${RUN_ID}`,
    ]);
    expect(launchedBodies).toHaveLength(1);
    expect(launchedBodies[0]).toMatchObject({
      prompt: 'Inspect architecture and report findings',
      count: 2,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      approvalMode: 'approve_for_me',
      workspaceHostPath: '/tmp/heterarchy-page-test',
      executionPlan: 'GRAPH',
      staffingPolicy: 'MANUAL',
      stagedDagWaves: true,
      autonomousCoordinator: false,
      registeredScope: {
        workspaceId: WORKSPACE_ID,
        revision: 1,
        locationId: LOCATION_ID,
        locationRevision: 1,
        workspaceRevision: 1,
        locator: REGISTERED_SCOPE.locator,
        active: true,
      },
    });
    expect(launchedBodies[0]?.['title']).toBeUndefined();
    expect(launchedBodies[0]?.['mode']).toBeUndefined();
    expect(events.indexOf('onRunCreated')).toBeLessThan(events.indexOf('onRun:ACTIVE'));
    expect(events).toContain(`onSnapshot:coordinator:${SNAP_1}`);
    expect(dispositions).toEqual([
      { disposition: 'DELIVERED', summaryText: 'Authoritative backend synthesis summary.' },
    ]);
    expect(runReadbacks.at(-1)?.run.state).toBe('SETTLED');
  });

  it('rejects invalid client inputs before BFF call and maps typed Gateway preflight error codes cleanly', async () => {
    const launchErrorQueue: readonly { readonly status: number; readonly code: string; readonly message: string }[] = [
      { status: 409, code: 'SCOPE_STALE', message: 'scope mismatch' },
      { status: 409, code: 'LEASE_CONFLICT', message: 'Active foreign writer lease conflicts with write run' },
      { status: 409, code: 'CLI_PROVIDER_NOT_READY', message: "CLI provider 'codex' is not executable or logged out" },
    ];
    let callIndex = 0;

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: () => {
        const next = launchErrorQueue[callIndex];
        callIndex += 1;
        return Promise.resolve(
          jsonResponse(
            { code: next?.code ?? 'ERR', message: next?.message ?? 'err', retryable: false },
            next?.status ?? 500,
          ),
        );
      },
    });
    const noopObserver: ComposerDagRunObserver = {
      onCreateRequested: () => undefined,
      onRun: () => undefined,
      onSnapshot: () => undefined,
      onOutcome: () => undefined,
    };

    await expect(
      runComposerDag({
        client,
        scope: SCOPE,
        count: 0,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'Bad count',
        signal: new AbortController().signal,
        observer: noopObserver,
      }),
    ).rejects.toThrow();

    await expect(
      runComposerDag({
        client,
        scope: SCOPE,
        authority: { writerLeaseId: 'not-a-uuid', expectedLeaseRevision: '1', participantId: PARTICIPANT_ID },
        count: 2,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'Bad lease UUID',
        signal: new AbortController().signal,
        observer: noopObserver,
      }),
    ).rejects.toThrow();
    await expect(
      runComposerDag({
        client,
        scope: SCOPE,
        count: 2,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'Duplicate criterion ids',
        launchAcceptance: {
          criteria: [
            { id: 'tests-pass', text: 'Unit tests pass' },
            { id: 'tests-pass', text: 'Integration tests pass' },
          ],
          captureBaseline: false,
        },
        signal: new AbortController().signal,
        observer: noopObserver,
      }),
    ).rejects.toThrow(/tests-pass/);
    expect(callIndex).toBe(0);

    await expect(
      runComposerDag({
        client,
        scope: SCOPE,
        authority: { writerLeaseId: LEASE_ID, expectedLeaseRevision: '1', participantId: PARTICIPANT_ID },
        count: 2,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'Stale scope',
        signal: new AbortController().signal,
        observer: noopObserver,
      }),
    ).rejects.toMatchObject({ code: 'SCOPE_STALE' });

    await expect(
      runComposerDag({
        client,
        scope: SCOPE,
        count: 2,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'Lease conflict',
        signal: new AbortController().signal,
        observer: noopObserver,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof GatewayHttpError &&
        err.code === 'LEASE_CONFLICT' &&
        err.message.includes('foreign writer lease'),
    );

    await expect(
      runComposerDag({
        client,
        scope: SCOPE,
        count: 2,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'CLI not ready',
        signal: new AbortController().signal,
        observer: noopObserver,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof GatewayHttpError &&
        err.code === 'CLI_PROVIDER_NOT_READY' &&
        err.message.includes('codex'),
    );
  });

  it('forwards raw prompt, dagTarget, explicit authority, and untouched agentSlots directly to Console BFF without client catalog fallback', async () => {
    const launchedBodies: Record<string, unknown>[] = [];
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        const body: unknown =
          typeof init?.body === 'string' && init.body.length > 0 ? JSON.parse(init.body) : null;
        if (path === `/diagnostics/console/workspaces/${WORKSPACE_ID}/dag-runs/launch`) {
          if (isPlainRecord(body)) {
            launchedBodies.push(body);
          }
          return Promise.resolve(
            jsonResponse(
              {
                run: makeRun('SETTLED'),
                members: [makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAITING', 1)],
                driverStatus: 'IDLE',
                replayed: false,
                registeredScope: RESPONSE_QUERY_SCOPE,
              },
              201,
            ),
          );
        }
        return Promise.resolve(new Response(`unexpected ${path}`, { status: 404 }));
      },
    });

    const rawJsonEnvelope = JSON.stringify({
      planTitle: 'Unwrapped On Server',
      planPrompt: 'Use claude-opus-5-5 to implement module A cleanly.',
    });

    await runComposerDag({
      client,
      scope: SCOPE,
      registeredScope: REGISTERED_SCOPE,
      authority: {
        writerLeaseId: LEASE_ID,
        expectedLeaseRevision: '3',
        participantId: PARTICIPANT_ID,
      },
      dagTarget: {
        goalId: GOAL_ID,
        nodeId: NODE_ID,
        declaredWriteManifestBlake3Hex: 'c'.repeat(64),
      },
      count: 2,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      excludedModelIds: ['claude-opus-5-5'],
      agentSlots: [
        {
          slotIndex: 0,
          rosterName: 'coordinator',
          role: 'COORDINATOR',
          provider: 'codex',
          modelId: 'gpt-6.2-astra',
          effect: 'high',
          objective: 'Lead',
        },
        {
          slotIndex: 1,
          rosterName: 'worker-1',
          role: 'WORKER',
          provider: 'claude',
          modelId: 'claude-opus-5-5',
          effect: 'high',
          objective: 'Implement',
          writeFiles: ['src/moduleA.ts'],
        },
      ],
      prompt: rawJsonEnvelope,
      launchAcceptance: {
        criteria: [{ id: 'module-a-tests', text: 'Module A unit tests pass' }],
        captureBaseline: true,
      },
      signal: new AbortController().signal,
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
    });

    expect(launchedBodies).toHaveLength(1);
    expect(launchedBodies[0]).toMatchObject({
      prompt: rawJsonEnvelope,
      acceptanceCriteria: [{ id: 'module-a-tests', text: 'Module A unit tests pass' }],
      captureBaseline: true,
      authority: {
        writerLeaseId: LEASE_ID,
        expectedLeaseRevision: 3,
        participantId: PARTICIPANT_ID,
      },
      dagTarget: {
        goalId: GOAL_ID,
        nodeId: NODE_ID,
        declaredWriteManifestBlake3Hex: 'c'.repeat(64),
      },
      excludedModelIds: ['claude-opus-5-5'],
      agentSlots: [
        {
          role: 'COORDINATOR',
          rosterName: 'coordinator',
          provider: 'codex',
          modelId: 'gpt-6.2-astra',
          effect: 'high',
          objective: 'Lead',
          allowSubagents: false,
          writeFiles: null,
        },
        {
          role: 'WORKER',
          rosterName: 'worker-1',
          provider: 'claude',
          modelId: 'claude-opus-5-5',
          effect: 'high',
          objective: 'Implement',
          allowSubagents: false,
          writeFiles: ['src/moduleA.ts'],
        },
      ],
    });
    expect(launchedBodies[0]?.['title']).toBeUndefined();
    expect(launchedBodies[0]?.['mode']).toBeUndefined();
  });

  it('resolves DAG targets fail-closed without fabricating manifest digests or swallowing Forge errors', async () => {
    expect(isComposerModelExcluded('claude-sonnet-4-6', ['claude-sonnet'])).toBe(true);
    expect(isComposerModelExcluded('gpt-6.2-astra', ['claude-sonnet'])).toBe(false);
    expect(mapApprovalModeToWire('full_access')).toBe('full-access');
    expect(mapApprovalModeToWire('approve_for_me')).toBe('workspace-write');
    expect(mapApprovalModeToWire('ask_for_approval')).toBe('read-only');
    expect(resolveDagRunExecutionPermissions('full_access')).toEqual({
      allowWorkspaceWrite: true,
      allowLocalShell: true,
      allowNetwork: true,
    });
    expect(resolveDagRunExecutionPermissions('ask_for_approval')).toEqual({
      allowWorkspaceWrite: false,
      allowLocalShell: false,
      allowNetwork: false,
    });

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: () =>
        Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: 'dag-1',
            ok: true,
            result: {
              found: true,
              goal_id: GOAL_ID,
              revision_id: 'rev-3',
              base_goal_revision: 1,
              dag_revision: 3,
              parent_revision: 2,
              created_at_ms: 1_000,
              head_revision: 3,
              head_updated_at_ms: 2_000,
              node_count: 1,
              nodes: [
                {
                  node_id: NODE_ID,
                  ordinal: 1,
                  title: 'Node 1',
                  objective: 'Build',
                  acceptance: [],
                  lifecycle: 'active',
                  lifecycle_reason: null,
                  status: 'active',
                  waiting_on: [],
                  revision: 1,
                  evidence_count: 0,
                  created_at_ms: 1_000,
                  updated_at_ms: 1_000,
                },
              ],
              edges: [],
              lineage: [],
            },
          }),
        ),
    });

    const resolvedTarget = await resolveComposerDagTarget(client, SCOPE, {
      goalId: GOAL_ID,
      nodeId: NODE_ID,
      declaredWriteManifestBlake3Hex: 'c'.repeat(64),
    });
    expect(resolvedTarget).toEqual({
      goalId: GOAL_ID,
      nodeId: NODE_ID,
      dagRevision: 3,
      declaredWriteManifestBlake3Hex: 'c'.repeat(64),
    });

    await expect(
      resolveComposerDagTarget(client, SCOPE, {
        goalId: GOAL_ID,
        nodeId: NODE_ID,
        declaredWriteManifestBlake3Hex: '',
      }),
    ).rejects.toThrow();
    await expect(
      resolveComposerDagTarget(client, SCOPE, {
        goalId: GOAL_ID,
        nodeId: NODE_ID,
        declaredWriteManifestBlake3Hex: '0'.repeat(64),
      }),
    ).rejects.toThrow();

    const failingClient = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: () => Promise.resolve(jsonResponse({ code: 'UPSTREAM', message: 'boom' }, 502)),
    });
    await expect(
      resolveComposerDagTarget(failingClient, SCOPE, {
        goalId: GOAL_ID,
        nodeId: NODE_ID,
        declaredWriteManifestBlake3Hex: 'c'.repeat(64),
      }),
    ).rejects.toThrow();

    const absentTarget = await resolveComposerDagTarget(client, SCOPE, null);
    expect(absentTarget).toBeNull();
  });

  it('auto-refreshes stale scope once via ensureConsoleProjectScope and retries launch when authority is unpinned', async () => {
    const projectId = parseWorkspaceId('365a0baf-af8a-41cb-b6db-b47e84bb1129');
    let launchCalls = 0;
    const ensureProjectIds: string[] = [];
    const refreshedRevisions: number[] = [];

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        if (path === '/diagnostics/console/projects') {
          return Promise.resolve(
            jsonResponse({
              projects: [
                {
                  project_id: projectId,
                  display_name: 'sky-backcraft',
                  host_path: '/tmp/sky-backcraft',
                  created_at_ms: 1_000,
                  updated_at_ms: 2_000,
                  workspace_id: projectId,
                },
              ],
            }),
          );
        }
        if (path === `/diagnostics/console/projects/${projectId}/ensure-scope`) {
          ensureProjectIds.push(projectId);
          return Promise.resolve(
            jsonResponse({
              projectId,
              workspaceId: WORKSPACE_ID,
              displayName: 'sky-backcraft',
              hostPath: '/tmp/sky-backcraft',
              locationId: LOCATION_ID,
              locationRevision: 1,
              workspaceRevision: 3,
              locator: `hf1:${LOCATION_ID}:1:c2t5LWJhY2tjcmFmdA`,
              scopeRevision: 2,
              generation: 1,
              active: true,
            }),
          );
        }
        if (path === `/diagnostics/console/workspaces/${WORKSPACE_ID}/dag-runs/launch`) {
          launchCalls += 1;
          if (launchCalls === 1) {
            return Promise.resolve(
              jsonResponse({ code: 'SCOPE_STALE', message: 'stale scope', retryable: false }, 409),
            );
          }
          const parsedBody: unknown =
            typeof init?.body === 'string' && init.body.length > 0 ? JSON.parse(init.body) : null;
          if (isPlainRecord(parsedBody) && isPlainRecord(parsedBody['scope'])) {
            const rev = parsedBody['scope']['workspace_revision'];
            if (typeof rev === 'number') {
              refreshedRevisions.push(rev);
            }
          }
          return Promise.resolve(
            jsonResponse(
              {
                run: makeRun('SETTLED'),
                members: [],
                driverStatus: 'IDLE',
                replayed: false,
                registeredScope: {
                  workspaceId: WORKSPACE_ID,
                  locationId: LOCATION_ID,
                  locationRevision: 1,
                  workspaceRevision: 3,
                  locator: `hf1:${LOCATION_ID}:1:c2t5LWJhY2tjcmFmdA`,
                },
              },
              201,
            ),
          );
        }
        return Promise.resolve(new Response(`unexpected ${path}`, { status: 404 }));
      },
    });

    const observedRuns: DagRun[] = [];
    await runComposerDag({
      client,
      scope: SCOPE,
      registeredScope: REGISTERED_SCOPE,
      count: 2,
      provider: 'agy',
      modelId: 'gemini-4-carbon',
      effect: 'high',
      workspaceHostPath: '/tmp/sky-backcraft',
      prompt: 'test launch',
      signal: new AbortController().signal,
      observer: {
        onCreateRequested: () => undefined,
        onRun: (run) => {
          observedRuns.push(run);
        },
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
    });

    expect(ensureProjectIds).toEqual([projectId]);
    expect(launchCalls).toBe(2);
    expect(refreshedRevisions).toEqual([3]);
    expect(observedRuns).toHaveLength(1);
  });

  it('rejects count == 2 autonomous write DAG run fail-closed before dispatch, allows read-only/solo/3+, and maps INSUFFICIENT_ROSTER_FOR_QUORUM', async () => {
    let fetchCalls = 0;
    let createRequestedCalls = 0;
    let rejectWithQuorumCode = false;

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input) => {
        fetchCalls += 1;
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        if (rejectWithQuorumCode) {
          return Promise.resolve(
            jsonResponse(
              {
                code: 'INSUFFICIENT_ROSTER_FOR_QUORUM',
                message: 'count=2 cannot satisfy independent verification quorum',
                retryable: false,
              },
              422,
            ),
          );
        }
        if (path === `/diagnostics/console/workspaces/${WORKSPACE_ID}/dag-runs/launch`) {
          return Promise.resolve(
            jsonResponse(
              {
                run: makeRun('SETTLED'),
                members: [makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAITING', 1)],
                driverStatus: 'IDLE',
                replayed: false,
                registeredScope: RESPONSE_QUERY_SCOPE,
              },
              201,
            ),
          );
        }
        return Promise.resolve(new Response(`unexpected ${path}`, { status: 404 }));
      },
    });
    const observer: ComposerDagRunObserver = {
      onCreateRequested: () => {
        createRequestedCalls += 1;
      },
      onRun: () => undefined,
      onSnapshot: () => undefined,
      onOutcome: () => undefined,
    };

    const expectedMessage = i18n.t('dag.run.insufficientRosterForQuorum');
    for (const writeMode of [undefined, 'approve_for_me', 'full_access'] as const) {
      await expect(
        runComposerDag({
          client,
          scope: SCOPE,
          count: 2,
          autonomousCoordinator: true,
          approvalMode: writeMode,
          provider: 'codex',
          modelId: 'gpt-6.2-astra',
          effect: 'high',
          prompt: 'Autonomous write with 2 agents',
          signal: new AbortController().signal,
          observer,
        }),
      ).rejects.toThrow(expectedMessage);
    }
    expect(fetchCalls).toBe(0);
    expect(createRequestedCalls).toBe(0);

    await runComposerDag({
      client,
      scope: SCOPE,
      count: 2,
      autonomousCoordinator: true,
      approvalMode: 'ask_for_approval',
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      prompt: 'Read-only autonomous count 2',
      signal: new AbortController().signal,
      observer,
    });
    await runComposerDag({
      client,
      scope: SCOPE,
      count: 1,
      autonomousCoordinator: true,
      approvalMode: 'approve_for_me',
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      prompt: 'Solo write',
      signal: new AbortController().signal,
      observer,
    });
    expect(fetchCalls).toBe(2);

    rejectWithQuorumCode = true;
    await expect(
      runComposerDag({
        client,
        scope: SCOPE,
        count: 3,
        autonomousCoordinator: true,
        approvalMode: 'approve_for_me',
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: 'Server quorum rejection',
        signal: new AbortController().signal,
        observer,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof GatewayHttpError &&
        err.status === 422 &&
        err.code === 'INSUFFICIENT_ROSTER_FOR_QUORUM' &&
        err.message === expectedMessage,
    );
  });

  it('sends explicit (executionPlan: GRAPH, staffingPolicy) across launch combinations and localizes contract errors in ko and en', async () => {
    const capturedBodies: Record<string, unknown>[] = [];
    let launchError: { readonly status: number; readonly code: string; readonly message: string } | null = null;
    let resumeError: { readonly status: number; readonly code: string; readonly message: string } | null = null;

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        const body: unknown =
          typeof init?.body === 'string' && init.body.length > 0 ? JSON.parse(init.body) : null;
        if (path === `/diagnostics/console/workspaces/${WORKSPACE_ID}/dag-runs/launch`) {
          if (isPlainRecord(body)) {
            capturedBodies.push(body);
          }
          if (launchError !== null) {
            return Promise.resolve(
              jsonResponse(
                { code: launchError.code, message: launchError.message, retryable: false },
                launchError.status,
              ),
            );
          }
          return Promise.resolve(
            jsonResponse(
              {
                run: makeRun('SETTLED'),
                members: [makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAITING', 1)],
                driverStatus: 'IDLE',
                replayed: false,
                registeredScope: RESPONSE_QUERY_SCOPE,
              },
              201,
            ),
          );
        }
        if (path === `/orchestrations/workspaces/${WORKSPACE_ID}/dag-runs/${RUN_ID}/resume`) {
          if (resumeError !== null) {
            return Promise.resolve(
              jsonResponse(
                { code: resumeError.code, message: resumeError.message, retryable: false },
                resumeError.status,
              ),
            );
          }
        }
        return Promise.resolve(new Response(`unexpected ${path}`, { status: 404 }));
      },
    });
    const noopObserver: ComposerDagRunObserver = {
      onCreateRequested: () => undefined,
      onRun: () => undefined,
      onSnapshot: () => undefined,
      onOutcome: () => undefined,
    };

    const matrix = [
      { stagedDagWaves: true, autonomousCoordinator: true, count: 4, expectedPolicy: 'AUTO' },
      { stagedDagWaves: true, autonomousCoordinator: false, count: 3, expectedPolicy: 'MANUAL' },
      { stagedDagWaves: false, autonomousCoordinator: true, count: 3, expectedPolicy: 'AUTO' },
      { stagedDagWaves: false, autonomousCoordinator: false, count: 2, expectedPolicy: 'MANUAL' },
    ] as const;

    for (const row of matrix) {
      await runComposerDag({
        client,
        scope: SCOPE,
        count: row.count,
        stagedDagWaves: row.stagedDagWaves,
        autonomousCoordinator: row.autonomousCoordinator,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        prompt: `Launch GRAPH/${row.expectedPolicy}`,
        ...(row.stagedDagWaves ? {} : { launchAcceptance: { criteria: [], captureBaseline: true } }),
        signal: new AbortController().signal,
        observer: noopObserver,
      });
    }
    for (const body of capturedBodies) {
      expect(Object.keys(body)).not.toContain('acceptanceCriteria');
      expect(Object.keys(body)).not.toContain('captureBaseline');
    }
    expect(
      capturedBodies.map((body) => ({
        executionPlan: body['executionPlan'],
        staffingPolicy: body['staffingPolicy'],
        stagedDagWaves: body['stagedDagWaves'],
        autonomousCoordinator: body['autonomousCoordinator'],
      })),
    ).toEqual([
      { executionPlan: 'GRAPH', staffingPolicy: 'AUTO', stagedDagWaves: true, autonomousCoordinator: true },
      { executionPlan: 'GRAPH', staffingPolicy: 'MANUAL', stagedDagWaves: true, autonomousCoordinator: false },
      { executionPlan: 'GRAPH', staffingPolicy: 'AUTO', stagedDagWaves: false, autonomousCoordinator: true },
      { executionPlan: 'GRAPH', staffingPolicy: 'MANUAL', stagedDagWaves: false, autonomousCoordinator: false },
    ]);

    const prevLocale = i18n.language;
    try {
      for (const locale of ['ko', 'en'] as const) {
        await i18n.changeLanguage(locale);
        const expectedAnchor = i18n.t('dag.run.forgeAnchorRequiredForWrite');
        const expectedMissingPref = i18n.t('dag.run.missingExecutionPreference');
        const expectedQuorum = i18n.t('dag.run.insufficientRosterForQuorum');
        expect(expectedAnchor.length).toBeGreaterThan(10);
        expect(expectedMissingPref.length).toBeGreaterThan(10);
        expect(expectedQuorum.length).toBeGreaterThan(10);

        launchError = { status: 409, code: 'FORGE_ANCHOR_REQUIRED_FOR_WRITE', message: 'raw anchor err' };
        await expect(
          runComposerDag({
            client,
            scope: SCOPE,
            count: 3,
            autonomousCoordinator: true,
            provider: 'codex',
            modelId: 'gpt-6.2-astra',
            effect: 'high',
            prompt: 'Write without worktree',
            signal: new AbortController().signal,
            observer: noopObserver,
          }),
        ).rejects.toSatisfy(
          (err: unknown) =>
            err instanceof GatewayHttpError &&
            err.status === 409 &&
            err.code === 'FORGE_ANCHOR_REQUIRED_FOR_WRITE' &&
            err.message === expectedAnchor,
        );

        resumeError = { status: 409, code: 'MISSING_EXECUTION_PREFERENCE', message: 'raw pref err' };
        await expect(
          resumeComposerDagRun({
            client,
            scope: SCOPE,
            dagRunId: RUN_ID,
            signal: new AbortController().signal,
            observer: noopObserver,
          }),
        ).rejects.toSatisfy(
          (err: unknown) =>
            err instanceof GatewayHttpError &&
            err.status === 409 &&
            err.code === 'MISSING_EXECUTION_PREFERENCE' &&
            err.message === expectedMissingPref,
        );
      }
    } finally {
      await i18n.changeLanguage(prevLocale);
    }
  });
});
