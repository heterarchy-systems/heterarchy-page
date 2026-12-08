import { describe, expect, it } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import {
  decodeBatchDeleteConsoleProjectsResponse,
  decodeBrokerSettingsResponse,
  decodeConsoleChatResponse,
  decodeConsoleItemMetaListResponse,
  decodeOAuthMcpStatusResponse,
  decodeOperatorLeadershipMutationResponse,
  decodeOrganizationLeadershipViewResponse,
  decodeOrganizationTeamMembersPageResponse,
  decodeOrganizationTeamPageResponse,
  decodeRetireOrganizationTeamResponse,
  decodeWorkCreditScoreSnapshot,
} from '../../src/renderer/api/decoders';
import { loadOrganizationLedger } from '../../src/renderer/api/organizationLedgerLoader';
import { parseWorkspaceId } from '../../src/shared/ids';
import { WireDecodeError } from '../../src/shared/decode';

interface Captured {
  readonly url: string;
  readonly method: string;
  readonly body: unknown;
}

function makeClient(responseJson: unknown): { client: GatewayClient; calls: Captured[] } {
  const calls: Captured[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const rawBody = init?.body;
    calls.push({
      url,
      method: init?.method ?? 'GET',
      body: typeof rawBody === 'string' ? JSON.parse(rawBody) : undefined,
    });
    return Promise.resolve(new Response(JSON.stringify(responseJson), { status: 200 }));
  };
  return { client: new GatewayClient({ baseUrl: 'https://gw.test', fetchImpl }), calls };
}

const ORG_WS_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const ORG_OTHER_WS_ID = parseWorkspaceId('99999999-9999-4999-8999-999999999999');
const ORG_LOC_ID = '22222222-2222-4222-8222-222222222222';
const ORG_TEAM_ID = '33333333-3333-4333-8333-333333333333';
const ORG_PARTICIPATION_ID = '44444444-4444-4444-8444-444444444444';
const ORG_PROFILE_ID = '55555555-5555-4555-8555-555555555555';
const ORG_ELECTION_ID = '66666666-6666-4666-8666-666666666666';
const ORG_REQ_ID = '77777777-7777-4777-8777-777777777777';

describe('console API decoders', () => {
  it('decodes chat responses and rejects malformed ones', () => {
const legacyWire = {
      thread_id: 't',
      turn_id: 'u',
      reply: 'hi',
      model_id: 'm',
      provider: 'agy',
      effect: 'high',
      fast_mode: true,
      latency_ms: 12,
      created_at_ms: 3,
      messages: [
        {
          message_id: 'm1',
          role: 'assistant',
          content: 'hi',
          model_id: 'm',
          effect: 'high',
          fast_mode: true,
          attached_skills: [],
          created_at_ms: 3,
        },
      ],
};
const chat = decodeConsoleChatResponse({
...legacyWire,
execution_status: 'completed',
reasoning_summary: 'Checked the available inputs.',
events: [
{
sequence: 1,
event_type: 'RESPONSE',
item_type: 'agent_response',
status: 'completed',
},
],
error_code: null,
});
    expect(chat.reply).toBe('hi');
    expect(chat.messages[0]?.role).toBe('assistant');
expect(chat.executionStatus).toBe('completed');
expect(chat.reasoningSummary).toBe('Checked the available inputs.');
expect(chat.events[0]?.eventType).toBe('RESPONSE');
expect(chat.events[0]?.itemType).toBe('agent_response');
expect(chat.errorCode).toBeNull();
const legacy = decodeConsoleChatResponse(legacyWire);
expect(legacy.executionStatus).toBe('unknown');
expect(legacy.reasoningSummary).toBeNull();
expect(legacy.events).toEqual([]);
expect(legacy.errorCode).toBeNull();
    expect(() => decodeConsoleChatResponse({ thread_id: 't' })).toThrow(WireDecodeError);
  });

  it('decodes broker and OAuth/MCP status wire shapes', () => {
    const broker = decodeBrokerSettingsResponse({
      mode: 'cluster',
      broker_address: '127.0.0.1:8811',
      operations_address: '127.0.0.1:9811',
      tls_enabled: false,
      quorum_size: 2,
      fencing_epoch: 4,
      healthy: true,
      probed_at_ms: 5,
      nodes: [
        {
          node_id: 'node-1',
          broker_address: '127.0.0.1:8811',
          operations_address: '127.0.0.1:9811',
          broker_reachable: true,
          operations_reachable: false,
          health_ok: false,
        },
      ],
      updated_at_ms: 6,
    });
    expect(broker.mode).toBe('cluster');
    expect(broker.nodes[0]?.operationsReachable).toBe(false);
    const oauth = decodeOAuthMcpStatusResponse({
      protected_resource_url: '/.well-known/oauth-protected-resource/mcp',
      authorization_server_url: '/.well-known/oauth-authorization-server',
      mcp_endpoint_url: '/mcp',
      oauth_enabled: true,
      registered_clients_count: 2,
      active_tokens_count: 1,
      supported_scopes: ['mcp:tools'],
      mcp_tools: ['alexandria.search'],
    });
    expect(oauth.mcpTools).toEqual(['alexandria.search']);
  });

  it('decodes live gateway single_node broker mode and numeric node_id', () => {
    const broker = decodeBrokerSettingsResponse({
      mode: 'single_node',
      broker_address: '127.0.0.1:8811',
      operations_address: '127.0.0.1:9811',
      tls_enabled: false,
      quorum_size: 1,
      fencing_epoch: 1,
      healthy: true,
      probed_at_ms: 100,
      nodes: [
        {
          node_id: 1,
          broker_address: '127.0.0.1:8811',
          operations_address: '127.0.0.1:9811',
          broker_reachable: true,
          operations_reachable: true,
          health_ok: true,
        },
      ],
      updated_at_ms: 200,
    });
    expect(broker.mode).toBe('single');
    expect(broker.nodes[0]?.nodeId).toBe('node-1');
  });

  it('decodes organization ledger wire contracts and rejects correlation or enum mismatches', () => {
    const teams = decodeOrganizationTeamPageResponse(
      {
        items: [
          {
            teamId: ORG_TEAM_ID,
            workspaceId: ORG_WS_ID,
            name: 'Core',
            purpose: 'Ship verified contracts',
            state: 'active',
            revision: 3,
            createdAtMs: 100,
            updatedAtMs: 200,
            formedAtMs: 150,
          },
        ],
        truncated: false,
      },
      ORG_WS_ID,
    );
    expect(teams.items[0]?.revision).toBe(3);
    expect(() =>
      decodeOrganizationTeamPageResponse({ items: [teams.items[0]], truncated: false }, ORG_OTHER_WS_ID),
    ).toThrow(WireDecodeError);

    const members = decodeOrganizationTeamMembersPageResponse({
      items: [
        {
          participationId: ORG_PARTICIPATION_ID,
          profileId: ORG_PROFILE_ID,
          role: 'VERIFIER',
          state: 'active',
          revision: 2,
          joinedAtMs: 120,
          leftAtMs: null,
        },
      ],
      truncated: false,
    });
    expect(members.items[0]?.role).toBe('VERIFIER');

    const leadership = decodeOrganizationLeadershipViewResponse(
      {
        leadership: {
          workspaceId: ORG_WS_ID,
          activityId: null,
          teamId: ORG_TEAM_ID,
          state: 'stabilizing',
          leadershipRevision: 5,
          leaderParticipationId: ORG_PARTICIPATION_ID,
          leaderProfileId: ORG_PROFILE_ID,
          leaderParticipantId: ORG_PARTICIPATION_ID,
          leaderDisplayName: 'Luna',
          stabilizationUntilMs: 5000,
          updatedAtMs: 3000,
          currentElection: {
            electionId: ORG_ELECTION_ID,
            state: 'electing',
            ballotDeadlineMs: 9000,
            deadlinePassed: false,
            electorateSize: 4,
            castYes: 2,
            castNo: 0,
            castAbstain: 1,
          },
        },
        reviewHistory: {
          entries: [
            {
              requestId: ORG_REQ_ID,
              electionId: ORG_ELECTION_ID,
              createdAtMs: 2500,
              reasonPreview: 'review motion',
              phase: 'ballot_open',
            },
          ],
          nextCursor: null,
        },
      },
      ORG_WS_ID,
    );
    expect(leadership.leadership?.state).toBe('stabilizing');
    expect(leadership.leadership?.currentElection?.castYes).toBe(2);
    expect(() =>
      decodeOrganizationLeadershipViewResponse(
        {
          leadership: { ...leadership.leadership, state: 'bogus_state' },
          reviewHistory: { entries: [], nextCursor: null },
        },
        ORG_WS_ID,
      ),
    ).toThrow(WireDecodeError);

    const mutation = decodeOperatorLeadershipMutationResponse(
      {
        record: {
          workspaceId: ORG_WS_ID,
          activityId: null,
          teamId: ORG_TEAM_ID,
          state: 'failover_required',
          leaderParticipantId: ORG_PARTICIPATION_ID,
          leadershipRevision: 6,
          stabilizationUntilMs: null,
          updatedAtMs: 4000,
        },
        leadership: null,
      },
      ORG_WS_ID,
    );
    expect(mutation.record.state).toBe('failover_required');

    const retired = decodeRetireOrganizationTeamResponse(
      {
        scope: {
          workspaceId: ORG_WS_ID,
          locationId: ORG_LOC_ID,
          locationRevision: 1,
          workspaceRevision: 2,
          locator: 'v1:loc:1:ws',
        },
        requestId: ORG_REQ_ID,
        teamId: ORG_TEAM_ID,
        mutation: {
          team: {
            teamId: ORG_TEAM_ID,
            workspaceId: ORG_WS_ID,
            name: 'Core',
            purpose: 'Ship verified contracts',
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
            createdAtMs: 100,
            updatedAtMs: 500,
            formedAtMs: 150,
          },
          membership: null,
          initialMembers: [],
          created: false,
          replayed: false,
        },
      },
      ORG_WS_ID,
      ORG_TEAM_ID,
    );
    expect(retired.mutation.team.state).toBe('retired');

    const credits = decodeWorkCreditScoreSnapshot(
      {
        workspaceId: ORG_WS_ID,
        teamId: null,
        windowMs: 604_800_000,
        perSubject: [
          {
            kind: 'profile',
            subjectId: ORG_PROFILE_ID,
            profileId: ORG_PROFILE_ID,
            sourceParticipantCount: 2,
            totalCredits: 15,
            entryCount: 3,
          },
        ],
        totalCredits: 15,
        subjectArithmeticMean: 7,
        subjectMeanRemainderNumerator: 1,
        meanSubjectCount: 2,
        subjectTotalCredits: 15,
        unattributedCount: 0,
        fulfillmentCompleted: 4,
        fulfillmentEvaluated: 5,
      },
      ORG_WS_ID,
    );
    expect(credits.fulfillmentCompleted).toBe(4);
  });
});

describe('GatewayClient console endpoints', () => {
  it('posts chat requests with the exact wire body', async () => {
    const { client, calls } = makeClient({
      thread_id: 't',
      turn_id: 'u',
      reply: 'hi',
      model_id: 'm',
      provider: 'agy',
      effect: 'high',
      fast_mode: false,
      latency_ms: 1,
      created_at_ms: 1,
      execution_status: 'completed',
      reasoning_summary: null,
      events: [],
      error_code: null,
      messages: [],
    });
    await client.sendConsoleChat({
      threadId: 't',
      workspaceId: 'ws',
      workspaceName: 'Proj',
      message: '안녕',
      modelId: 'm',
      provider: 'agy',
      effect: 'high',
      fastMode: true,
      attachedSkills: ['a'],
    });
    expect(calls[0]?.url).toBe('https://gw.test/diagnostics/console/chat');
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.body).toEqual({
      thread_id: 't',
      workspace_id: 'ws',
      workspace_name: 'Proj',
      message: '안녕',
      model_id: 'm',
      provider: 'agy',
      effect: 'high',
      fast_mode: true,
      attached_skills: ['a'],
    });
  });

  it('loads empty non-canonical ledger for draft workspaces without HTTP calls and projects live teams for canonical UUIDs', async () => {
    const seenPaths: string[] = [];
    const fetchImpl: typeof fetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(url);
      seenPaths.push(`${parsed.pathname}${parsed.search}`);
      if (parsed.pathname.endsWith('/teams')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  teamId: ORG_TEAM_ID,
                  workspaceId: ORG_WS_ID,
                  name: 'Core',
                  purpose: 'Verify contracts',
                  state: 'active',
                  revision: 2,
                  createdAtMs: 100,
                  updatedAtMs: 200,
                  formedAtMs: 150,
                },
              ],
              truncated: false,
            }),
            { status: 200 },
          ),
        );
      }
      if (parsed.pathname.endsWith('/members')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  participationId: ORG_PARTICIPATION_ID,
                  profileId: ORG_PROFILE_ID,
                  role: 'WORKER',
                  state: 'active',
                  revision: 1,
                  joinedAtMs: 110,
                  leftAtMs: null,
                },
              ],
              truncated: false,
            }),
            { status: 200 },
          ),
        );
      }
      if (parsed.pathname.endsWith('/leadership')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              leadership: null,
              reviewHistory: { entries: [], nextCursor: null },
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            workspaceId: ORG_WS_ID,
            teamId: parsed.searchParams.get('teamId'),
            windowMs: 604_800_000,
            perSubject: [],
            totalCredits: 0,
            subjectArithmeticMean: 0,
            subjectMeanRemainderNumerator: 0,
            meanSubjectCount: 0,
            subjectTotalCredits: 0,
            unattributedCount: 0,
            fulfillmentCompleted: 0,
            fulfillmentEvaluated: 0,
          }),
          { status: 200 },
        ),
      );
    };
    const client = new GatewayClient({ baseUrl: 'https://gw.test', fetchImpl });

    const draftLedger = await loadOrganizationLedger({
      client,
      workspaceId: 'local-draft-1',
    });
    expect(draftLedger.workspaceCanonical).toBe(false);
    expect(draftLedger.teams).toEqual([]);
    expect(seenPaths).toEqual([]);

    const liveLedger = await loadOrganizationLedger({
      client,
      workspaceId: ORG_WS_ID,
      profiles: [{ profileId: ORG_PROFILE_ID, displayName: 'Luna Worker', preferredModel: 'gpt-6-luna' }],
    });
    expect(liveLedger.workspaceCanonical).toBe(true);
    expect(liveLedger.teams).toHaveLength(1);
    expect(liveLedger.teams[0]?.activeMembers[0]?.displayName).toBe('Luna Worker');
    expect(seenPaths).toContain(`/orchestrations/workspaces/${ORG_WS_ID}/teams?limit=64`);
    expect(seenPaths).toContain(
      `/orchestrations/workspaces/${ORG_WS_ID}/teams/${ORG_TEAM_ID}/members?limit=64`,
    );
    expect(seenPaths).toContain(`/orchestrations/workspaces/${ORG_WS_ID}/work-credits/scores`);
    expect(seenPaths).toContain(
      `/orchestrations/workspaces/${ORG_WS_ID}/work-credits/team-scores?teamId=${ORG_TEAM_ID}`,
    );
  });

  it('posts an empty body for broker probe and maps single_node + integer node_id + LEADER role on mutations', async () => {
    const { client, calls } = makeClient({
      mode: 'single_node',
      broker_address: 'a',
      operations_address: 'b',
      tls_enabled: false,
      quorum_size: 1,
      fencing_epoch: 0,
      healthy: false,
      probed_at_ms: 0,
      nodes: [],
      updated_at_ms: 0,
    });
    await client.probeBroker();
    expect(calls[0]?.url).toBe('https://gw.test/diagnostics/console/broker/probe');
    expect(calls[0]?.body).toEqual({});

    await client.saveBrokerSettings({
      mode: 'single',
      brokerAddress: '127.0.0.1:8811',
      operationsAddress: '127.0.0.1:9811',
      clusterNodes: [
        {
          nodeId: 'node-1',
          brokerAddress: '127.0.0.1:8811',
          operationsAddress: '127.0.0.1:9811',
        },
      ],
      tlsEnabled: false,
      quorumSize: 1,
      fencingEpoch: 2,
    });
    expect(calls[1]?.body).toEqual({
      mode: 'single_node',
      broker_address: '127.0.0.1:8811',
      operations_address: '127.0.0.1:9811',
      cluster_nodes: [
        {
          node_id: 1,
          broker_address: '127.0.0.1:8811',
          operations_address: '127.0.0.1:9811',
        },
      ],
      tls_enabled: false,
      quorum_size: 1,
      fencing_epoch: 2,
    });
  });

  it('batch-deletes projects and decodes workspace item metadata contracts strictly', async () => {
    const batchClient = makeClient({
      projects: [
        {
          project_id: '11111111-1111-4111-8111-111111111111',
          display_name: 'herterarchy',
          host_path: '/Users/dev/herterarchy',
          created_at_ms: 10,
          updated_at_ms: 20,
        },
      ],
      hidden_workspace_ids: ['ws-noise-1', 'ws-noise-2'],
    });

    const batchResult = await batchClient.client.batchDeleteConsoleProjects([
      'ws-noise-1',
      'ws-noise-2',
    ]);
    expect(batchClient.calls[0]?.url).toBe('https://gw.test/diagnostics/console/projects/batch-delete');
    expect(batchClient.calls[0]?.method).toBe('POST');
    expect(batchClient.calls[0]?.body).toEqual({
      project_ids: ['ws-noise-1', 'ws-noise-2'],
    });
    expect(batchResult.projects.map((p) => p.displayName)).toEqual(['herterarchy']);
    expect(batchResult.hiddenWorkspaceIds).toEqual(['ws-noise-1', 'ws-noise-2']);

    expect(() =>
      decodeBatchDeleteConsoleProjectsResponse({ projects: [] }),
    ).toThrow(WireDecodeError);

    const decodedMeta = decodeConsoleItemMetaListResponse({
      items: [
        {
          item_kind: 'workspace',
          item_id: 'ws-noise-1',
          workspace_id: 'ws-noise-1',
          custom_title: null,
          is_favorite: false,
          is_deleted: true,
          updated_at_ms: 100,
        },
      ],
    });
    expect(decodedMeta.items[0]?.itemKind).toBe('workspace');
    expect(decodedMeta.items[0]?.isDeleted).toBe(true);
  });
});
