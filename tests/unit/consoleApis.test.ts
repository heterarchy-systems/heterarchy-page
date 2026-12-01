import { describe, expect, it } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import {
  decodeBatchDeleteConsoleProjectsResponse,
  decodeBrokerSettingsResponse,
  decodeConsoleChatResponse,
  decodeConsoleItemMetaListResponse,
  decodeOAuthMcpStatusResponse,
  decodeOrganizationGovernanceResponse,
} from '../../src/renderer/api/decoders';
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

const GOVERNANCE_WIRE = {
  workspace_id: 'ws-1',
  auto_form_threshold_n: 3,
  election_sla_ms: 300000,
  voter_tenure_threshold_ms: 3600000,
  voter_performance_threshold_pct: 30,
  teams: [
    {
      team_id: 't1',
      workspace_id: 'ws-1',
      name: 'Core',
      mission: 'ship',
      auto_form_threshold_n: 3,
      orchestration_agent_id: 'o1',
      orchestration_agent_name: 'Astra',
      leader_agent_id: null,
      leader_agent_name: null,
      leader_elected_at_ms: null,
      status: 'forming',
      members: [
        {
          agent_id: 'a1',
          display_name: 'Luna',
          model: 'gpt',
          role: 'WORKER',
          tenure_minutes: 75,
          performance_pct: 42.5,
          voter_eligible: true,
          eligibility_reason: 'tenure >= 60m',
        },
      ],
      created_at_ms: 1,
      updated_at_ms: 2,
    },
  ],
  elections: [
    {
      election_id: 'e1',
      team_id: 't1',
      team_name: 'Core',
      workspace_id: 'ws-1',
      scope_kind: 'team_leader',
      state: 'open',
      opened_at_ms: 10,
      deadline_ms: 310010,
      resolved_at_ms: null,
      sla_within_5m_met: null,
      electorate_digest_sha256: 'a'.repeat(64),
      electorate_size: 1,
      quorum_required: 1,
      candidates: [
        {
          candidate_id: 'a1',
          display_name: 'Luna',
          manifesto: 'lead',
          model: 'gpt',
          tenure_minutes: 75,
          performance_pct: 42.5,
          yes_votes: 0,
          no_votes: 0,
          abstain_votes: 0,
        },
      ],
      ballots: [],
      winner_agent_id: null,
      winner_agent_name: null,
    },
  ],
  proposals: [],
};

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

  it('decodes governance snapshots with nullable leader and election fields', () => {
    const gov = decodeOrganizationGovernanceResponse(GOVERNANCE_WIRE);
    expect(gov.teams[0]?.leaderAgentId).toBeNull();
    expect(gov.teams[0]?.members[0]?.performancePct).toBe(42.5);
    expect(gov.elections[0]?.resolvedAtMs).toBeNull();
    expect(gov.elections[0]?.slaWithin5mMet).toBeNull();
  });

  it('decodes live gateway single_node broker mode, numeric node_id, and ELECTED election state', () => {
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

    const electedWire = {
      ...GOVERNANCE_WIRE,
      elections: [
        {
          ...GOVERNANCE_WIRE.elections[0],
          state: 'ELECTED',
          resolved_at_ms: 50_000,
          sla_within_5m_met: true,
          winner_agent_id: 'a1',
          winner_agent_name: 'Luna',
        },
      ],
    };
    const gov = decodeOrganizationGovernanceResponse(electedWire);
    expect(gov.elections[0]?.state).toBe('ELECTED');
    expect(gov.elections[0]?.slaWithin5mMet).toBe(true);
    expect(gov.elections[0]?.winnerAgentName).toBe('Luna');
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

  it('routes governance calls to the diagnostics paths', async () => {
    const { client, calls } = makeClient(GOVERNANCE_WIRE);
    await client.getGovernance('ws 1');
    await client.deleteGovernanceTeam('ws-1', 't1');
    await client.autoSimulateElection('ws-1', 'e1');
    await client.castElectionVote('e1', {
      workspaceId: 'ws-1',
      voterId: 'a1',
      voterName: 'Luna',
      candidateId: 'a1',
      choice: 'YES',
      rationale: 'ok',
    });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET https://gw.test/diagnostics/console/governance?workspace_id=ws%201',
      'DELETE https://gw.test/diagnostics/console/governance/teams/t1?workspace_id=ws-1',
      'POST https://gw.test/diagnostics/console/governance/elections/e1/auto-simulate',
      'POST https://gw.test/diagnostics/console/governance/elections/e1/vote',
    ]);
    expect(calls[3]?.body).toEqual({
      workspace_id: 'ws-1',
      voter_id: 'a1',
      voter_name: 'Luna',
      candidate_id: 'a1',
      choice: 'YES',
      rationale: 'ok',
    });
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

    const teamClient = makeClient(GOVERNANCE_WIRE);
    await teamClient.client.createGovernanceTeam({
      workspaceId: 'ws-1',
      name: 'Core',
      mission: 'ship',
      autoFormThresholdN: 3,
      orchestrationAgentName: 'Astra',
      memberSpecs: [
        {
          agentId: 'a1',
          displayName: 'Luna',
          model: 'gpt',
          role: 'LEADER_CANDIDATE',
          tenureMinutes: 80,
          performancePct: 50,
        },
      ],
      triggerLeaderElection: true,
    });
    expect(teamClient.calls[0]?.body).toMatchObject({
      member_specs: [expect.objectContaining({ role: 'LEADER' })],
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
