import { describe, expect, it } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import {
  decodeBatchDeleteConsoleProjectsResponse,
  decodeBrokerSettingsResponse,
  decodeConsoleChatResponse,
  decodeConsoleItemMetaListResponse,
  decodeOAuthMcpStatusResponse,
  decodeTurnLimitsResponse,
} from '../../src/renderer/api/decoders';
import { decodeRecordFolderSnapshot } from '../../src/renderer/components/sidebar/recordFolders/recordFolderClient';
import { parseDagRunId, parseWorkspaceId } from '../../src/shared/ids';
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

  it('refuses a turn limits answer with a missing or non-integer field', () => {
    const withoutMax = { verdictTurnMinutes: 60, defaultVerdictTurnMinutes: 60, minMinutes: 5 };
    const answer = { ...withoutMax, maxMinutes: 720 };
    expect(decodeTurnLimitsResponse(answer)).toEqual(answer);
    expect(() => decodeTurnLimitsResponse({ ...answer, verdictTurnMinutes: 60.5 })).toThrow(WireDecodeError);
    expect(() => decodeTurnLimitsResponse(withoutMax)).toThrow(WireDecodeError);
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
});

describe('GatewayClient console endpoints', () => {
  it('posts chat requests with the exact wire body', async () => {
    const { client, calls } = makeClient({});
    await expect(client.sendConsoleChatStream({
      threadId: 't',
      workspaceId: 'ws',
      workspaceName: 'Proj',
      message: '안녕',
      modelId: 'm',
      provider: 'agy',
      effect: 'high',
      fastMode: true,
      attachedSkills: ['a'],
      approvalMode: 'read-only',
    })).rejects.toMatchObject({ code: 'STREAM_ENDED_WITHOUT_FINAL' });
    expect(calls[0]?.url).toBe('https://gw.test/diagnostics/console/chat/stream');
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
      approval_mode: 'read-only',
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
  });

  it('hard-delete cutover: decodes cleaned console contracts without soft-delete fields and calls real delete endpoints', async () => {
    const batchClient = makeClient({
      projects: [
        {
          project_id: '11111111-1111-4111-8111-111111111111',
          display_name: 'herterarchy',
          host_path: '/Users/dev/herterarchy',
          created_at_ms: 10,
          updated_at_ms: 20,
          workspace_id: '11111111-1111-4111-8111-111111111111',
        },
      ],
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
    expect(decodeBatchDeleteConsoleProjectsResponse({ projects: [] })).toEqual({ projects: [] });

    // workspace_id is sent lowercase; any other spelling would split one workspace into two ids.
    expect(() =>
      decodeBatchDeleteConsoleProjectsResponse({
        projects: [
          {
            project_id: '11111111-1111-4111-8111-111111111111',
            display_name: 'herterarchy',
            host_path: '/Users/dev/herterarchy',
            created_at_ms: 10,
            updated_at_ms: 20,
            workspace_id: 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA',
          },
        ],
      }),
    ).toThrow(WireDecodeError);

    const decodedMeta = decodeConsoleItemMetaListResponse({
      items: [
        {
          item_kind: 'organization',
          item_id: 'org-1',
          workspace_id: '11111111-1111-4111-8111-111111111111',
          custom_title: '퀀트 전략 조직',
          is_favorite: true,
          updated_at_ms: 100,
        },
      ],
    });
    expect(decodedMeta.items[0]?.itemKind).toBe('organization');
    expect(decodedMeta.items[0]?.customTitle).toBe('퀀트 전략 조직');
    expect('isDeleted' in (decodedMeta.items[0] ?? {})).toBe(false);

    const metaClient = makeClient({ items: [] });
    await metaClient.client.upsertConsoleItemMetadata({
      itemKind: 'organization',
      itemId: 'org-1',
      workspaceId: '11111111-1111-4111-8111-111111111111',
      customTitle: '퀀트 전략 조직',
      isFavorite: true,
    });
    expect(metaClient.calls[0]?.body).toEqual({
      item_kind: 'organization',
      item_id: 'org-1',
      workspace_id: '11111111-1111-4111-8111-111111111111',
      custom_title: '퀀트 전략 조직',
      is_favorite: true,
    });

    const folderSnap = decodeRecordFolderSnapshot({
      item_kind: 'organization',
      folders: [
        {
          folder_id: 'fld-org-1',
          item_kind: 'organization',
          workspace_id: '11111111-1111-4111-8111-111111111111',
          name: '리서치 그룹',
          item_count: 1,
        },
      ],
      assignments: [{ item_id: 'org-1', folder_id: 'fld-org-1' }],
    });
    expect(folderSnap.folders).toHaveLength(1);
    expect(folderSnap.assignments.get('org-1')).toBe('fld-org-1');

    const wsId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
    const runId = parseDagRunId('22222222-2222-4222-8222-222222222222');
    const dagDelete = makeClient({ workspaceId: wsId, dagRunId: runId, deleted: true });
    const dagRes = await dagDelete.client.deleteDagRun(wsId, runId);
    expect(dagDelete.calls[0]?.method).toBe('DELETE');
    expect(dagDelete.calls[0]?.url).toBe(`https://gw.test/orchestrations/workspaces/${wsId}/dag-runs/${runId}`);
    expect(dagRes.deleted).toBe(true);

    const collabDelete = makeClient({
      organizationId: 'org-1',
      collabSessionId: 'collab-1',
      deleted: true,
      deletedDagRunIds: [runId],
    });
    const collabRes = await collabDelete.client.deleteOrganizationCollaboration('org-1', 'collab-1');
    expect(collabDelete.calls[0]?.method).toBe('DELETE');
    expect(collabDelete.calls[0]?.url).toBe(
      'https://gw.test/orchestrations/organizations/org-1/collaborations/collab-1',
    );
    expect(collabRes.deletedDagRunIds).toEqual([runId]);

    const orgDelete = makeClient({
      organization_id: 'org-1',
      deleted: true,
      deleted_dag_run_ids: [runId],
      deleted_team_ids: ['team-1'],
      deleted_schedule_ids: [],
      deleted_ceo_message_count: 4,
    });
    const orgRes = await orgDelete.client.deleteOrganization('org-1');
    expect(orgDelete.calls[0]?.method).toBe('DELETE');
    expect(orgDelete.calls[0]?.url).toBe('https://gw.test/diagnostics/console/organizations/org-1');
    expect(orgRes.deletedTeamIds).toEqual(['team-1']);
    expect(orgRes.deletedCeoMessageCount).toBe(4);
  });
});
