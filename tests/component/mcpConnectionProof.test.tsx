import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseMcpProofFromStreamText,
  reconcileMcpProofState,
} from '../../src/renderer/lib/mcpReceiptStreamParser';
import { McpConnectionProofStrip } from '../../src/renderer/components/common/McpConnectionProofStrip';
import { ActiveThreadStream } from '../../src/renderer/components/center/ActiveThreadStream';
import { StreamCatchupRenderer } from '../../src/renderer/components/center/StreamCatchupRenderer';
import { TeamMemberInspectorTabs } from '../../src/renderer/components/center/organization/TeamMemberInspectorTabs';
import { DagWorkbenchNodeInspector } from '../../src/renderer/components/executions/DagWorkbenchNodeInspector';
import { defaultExecutionStreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import { parseNodeId, parseSnapshotId, parseWorkspaceId } from '../../src/shared/ids';
import type { TeamMemberLiveActivity } from '../../src/renderer/components/center/organization/organizationViewContracts';
import type { WorkbenchNodeModel } from '../../src/renderer/components/executions/workbenchTypes';

afterEach(() => {
  cleanup();
  defaultExecutionStreamBufferStore.abortAll();
});

const SAMPLE_STREAM_TEXT = [
  `[MCP_MOUNT:codex] ${JSON.stringify([
    {
      server_id: 'sky-backcraft',
      transport: 'streamable_http',
      access_class: 'write_capable',
      read_only_tools: false,
      bridged: true,
      warm_running: true,
      initialized: true,
      tools_count: 12,
      last_error: null,
    },
    {
      server_id: 'broken-mcp',
      transport: 'stdio',
      access_class: 'read_only',
      read_only_tools: true,
      bridged: true,
      warm_running: false,
      initialized: false,
      tools_count: null,
      last_error: 'ECONNREFUSED 127.0.0.1:9999',
    },
    {
      server_id: 'direct-unverified',
      transport: 'stdio',
      access_class: 'read_only',
      read_only_tools: true,
      bridged: false,
      warm_running: false,
      initialized: false,
      tools_count: null,
      last_error: null,
    },
  ])}`,
  `[MCP_CALL:codex] ${JSON.stringify({
    sequence: 1,
    event_type: 'mcp_bridge',
    item_type: 'mcp__sky-backcraft__portfolio_overview',
    status: 'completed',
    action_label: 'MCP 호출',
    detail: '200 OK',
  })}`,
  '[TOOL:codex] git status --short',
  '[RESPONSE:codex] 분석을 완료했습니다.',
  `[MCP_RECEIPT:codex] ${JSON.stringify({
    servers: [
      {
        server_id: 'sky-backcraft',
        transport: 'streamable_http',
        access_class: 'write_capable',
        read_only_tools: false,
        bridged: true,
        warm_running: true,
        initialized: true,
        tools_count: 12,
        last_error: null,
        tool_calls_ok: 2,
        tool_calls_failed: 0,
        tools_called: ['portfolio_overview', 'live_status'],
      },
      {
        server_id: 'broken-mcp',
        transport: 'stdio',
        access_class: 'read_only',
        read_only_tools: true,
        bridged: true,
        warm_running: false,
        initialized: false,
        tools_count: null,
        last_error: 'ECONNREFUSED 127.0.0.1:9999',
        tool_calls_ok: 0,
        tool_calls_failed: 1,
        tools_called: ['broken_tool'],
      },
    ],
  })}`,
].join('\n');

describe('Verified MCP connection proof parser and renderer', () => {
  it('parses [MCP_MOUNT:], [MCP_CALL:], and [MCP_RECEIPT:] lines and classifies connected, unverified, and error servers', () => {
    const parsed = parseMcpProofFromStreamText(SAMPLE_STREAM_TEXT);
    expect(parsed.hasAnyEvidence).toBe(true);
    expect(parsed.hasFinalReceipt).toBe(true);
    expect(parsed.liveCalls).toHaveLength(1);
    expect(parsed.liveCalls[0]?.itemType).toBe('mcp__sky-backcraft__portfolio_overview');

    const byId = new Map(parsed.servers.map((s) => [s.serverId, s]));
    expect(byId.get('sky-backcraft')).toMatchObject({
      proofStatus: 'connected',
      accessClass: 'write_capable',
      toolsCount: 12,
      toolCallsOk: 2,
      toolCallsFailed: 0,
    });
    expect(byId.get('broken-mcp')).toMatchObject({
      proofStatus: 'error',
      lastError: 'ECONNREFUSED 127.0.0.1:9999',
      toolCallsFailed: 1,
    });
    expect(byId.get('direct-unverified')).toMatchObject({
      proofStatus: 'unverified',
      bridged: false,
      initialized: false,
    });
  });

  it('renders McpConnectionProofStrip status pills, expandable error/call trace, and hides raw MCP JSON lines in StreamCatchupRenderer', async () => {
    const user = userEvent.setup();

    render(<McpConnectionProofStrip streamText={SAMPLE_STREAM_TEXT} />);
    expect(screen.getByTestId('mcp-proof-server-sky-backcraft').getAttribute('data-mcp-status')).toBe('connected');
    expect(screen.getByTestId('mcp-proof-server-broken-mcp').getAttribute('data-mcp-status')).toBe('error');
    expect(screen.getByTestId('mcp-proof-server-direct-unverified').getAttribute('data-mcp-status')).toBe('unverified');

    await user.click(screen.getByTestId('mcp-proof-details-toggle'));
    expect(screen.getByTestId('mcp-proof-details').textContent).toContain('ECONNREFUSED 127.0.0.1:9999');
    expect(screen.getByTestId('mcp-proof-details').textContent).toContain('portfolio_overview');

    cleanup();
    render(
      <StreamCatchupRenderer
        streamKey="snap-mcp-proof-1"
        text={SAMPLE_STREAM_TEXT}
        offset={SAMPLE_STREAM_TEXT.length}
        isCompleted={true}
        isStreaming={false}
        statusLabel="EXITED"
      />,
    );
    const bodyText = document.body.textContent;
    expect(bodyText).toContain('분석을 완료했습니다.');
    expect(bodyText).toContain('portfolio_overview');
    expect(bodyText).not.toContain('[MCP_MOUNT:codex]');
    expect(bodyText).not.toContain('[MCP_RECEIPT:codex]');
  });

  it('enforces zero false green on 0-tool bridged servers, null-tool unverified servers, and HTTP 502 remote errors', async () => {
    const user = userEvent.setup();
    const zeroToolsAndHttp502Stream = `[MCP_MOUNT:codex] ${JSON.stringify([
      {
        server_id: 'sky-backcraft-local',
        transport: 'stdio',
        access_class: 'read_only',
        read_only_tools: true,
        bridged: true,
        warm_running: true,
        initialized: true,
        tools_count: 0,
        last_error: null,
      },
      {
        server_id: 'sky-backcraft',
        transport: 'streamable_http',
        access_class: 'write_capable',
        read_only_tools: false,
        bridged: false,
        warm_running: false,
        initialized: false,
        tools_count: null,
        last_error: '원격 MCP 서버 연결 불가 (HTTP 502)',
      },
      {
        server_id: 'uncounted-bridge',
        transport: 'stdio',
        access_class: 'read_only',
        read_only_tools: true,
        bridged: true,
        warm_running: true,
        initialized: true,
        tools_count: null,
        last_error: null,
      },
    ])}`;

    const parsed = parseMcpProofFromStreamText(zeroToolsAndHttp502Stream);
    const byId = new Map(parsed.servers.map((server) => [server.serverId, server]));

    expect(byId.get('sky-backcraft-local')).toMatchObject({
      proofStatus: 'error',
      toolsCount: 0,
      availableTools: [],
      lastError: '도구 0개 — 대상 앱/백엔드가 실행 중인지 확인하세요',
    });
    expect(byId.get('sky-backcraft')).toMatchObject({
      proofStatus: 'error',
      bridged: false,
      lastError: '원격 MCP 서버 연결 불가 (HTTP 502)',
    });
    expect(byId.get('uncounted-bridge')).toMatchObject({
      proofStatus: 'unverified',
    });

    render(<McpConnectionProofStrip streamText={zeroToolsAndHttp502Stream} />);
    expect(screen.getByTestId('mcp-proof-server-sky-backcraft-local').getAttribute('data-mcp-status')).toBe('error');
    expect(screen.getByTestId('mcp-proof-server-sky-backcraft').getAttribute('data-mcp-status')).toBe('error');
    expect(screen.getByTestId('mcp-proof-server-uncounted-bridge').getAttribute('data-mcp-status')).toBe('unverified');
    expect(screen.getByTestId('mcp-proof-error-count').textContent).toContain('오류 2건');

    // Collapsed inline error hints surface both failures immediately without clicking.
    const inlineErrors = screen.getByTestId('mcp-proof-inline-errors').textContent;
    expect(inlineErrors).toContain('도구 0개 — 대상 앱/백엔드가 실행 중인지 확인하세요');
    expect(inlineErrors).toContain('원격 MCP 서버 연결 불가 (HTTP 502)');

    await user.click(screen.getByTestId('mcp-proof-details-toggle'));
    const detailsText = screen.getByTestId('mcp-proof-details').textContent;
    expect(detailsText).toContain('도구 0개 — 대상 앱/백엔드가 실행 중인지 확인하세요');
    expect(detailsText).toContain('원격 MCP 서버 연결 불가 (HTTP 502)');
  });

  it('expands per-server available MCP tool chips on pill click, highlights called tools, and merges mount availableTools into receipts', async () => {
    const user = userEvent.setup();

    // Receipt omits availableTools -> reconcile preserves non-empty mounted availableTools.
    const merged = reconcileMcpProofState({
      mountedServers: [
        {
          serverId: 'headroom',
          transport: 'stdio',
          accessClass: 'read_only',
          readOnlyTools: true,
          bridged: true,
          warmRunning: true,
          initialized: true,
          toolsCount: 2,
          availableTools: ['headroom_compress', 'headroom_stats'],
          lastError: null,
        },
      ],
      receipt: {
        servers: [
          {
            serverId: 'headroom',
            transport: 'stdio',
            accessClass: 'read_only',
            readOnlyTools: true,
            bridged: true,
            warmRunning: true,
            initialized: true,
            toolsCount: 2,
            availableTools: [],
            lastError: null,
            toolCallsOk: 1,
            toolCallsFailed: 0,
            toolsCalled: ['headroom_stats'],
          },
        ],
      },
    });
    expect(merged.servers[0]?.availableTools).toEqual(['headroom_compress', 'headroom_stats']);

    render(
      <McpConnectionProofStrip
        receipt={{
          servers: [
            {
              serverId: 'headroom',
              transport: 'stdio',
              accessClass: 'read_only',
              readOnlyTools: true,
              bridged: true,
              warmRunning: true,
              initialized: true,
              toolsCount: 2,
              availableTools: ['headroom_compress', 'headroom_stats'],
              lastError: null,
              toolCallsOk: 1,
              toolCallsFailed: 0,
              toolsCalled: ['headroom_stats'],
            },
            {
              serverId: 'direct-mcp',
              transport: 'stdio',
              accessClass: 'read_only',
              readOnlyTools: true,
              bridged: false,
              warmRunning: false,
              initialized: false,
              toolsCount: null,
              availableTools: [],
              lastError: null,
              toolCallsOk: 0,
              toolCallsFailed: 0,
              toolsCalled: [],
            },
          ],
        }}
      />,
    );

    // Clicking the server pill itself expands the per-server available MCP tool list.
    await user.click(screen.getByTestId('mcp-proof-server-headroom'));
    expect(screen.getByTestId('mcp-available-tools-section').textContent).toContain('사용 가능한 MCP 도구');
    expect(screen.getByTestId('mcp-available-tool-headroom-headroom_stats').getAttribute('data-tool-called')).toBe('true');
    expect(screen.getByTestId('mcp-available-tool-headroom-headroom_compress').getAttribute('data-tool-called')).toBe('false');
    expect(screen.getByTestId('mcp-available-tools-server-direct-mcp').textContent).toContain(
      '노출된 도구 없음 / 직접 연결(미열거)',
    );
  });

  it('surfaces expandable MCP tool proof in 1:1 console chat and on default non-activity inspector headers', async () => {
    const user = userEvent.setup();
    const wsId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
    const nodeId = parseNodeId('33333333-3333-4333-8333-333333333333');
    const snapId = parseSnapshotId('55555555-5555-4555-8555-555555555555');

    // 1. 1:1 Console Chat: live mountedMcpServers while working + final mcpReceipt on assistant reply
    render(
      <ActiveThreadStream
        thread={{
          threadId: 'thread-mcp-1',
          title: 'MCP Chat',
          promptText: '점검해줘',
          attachedSkillIds: [],
          assistantIntro: '',
          microActions: [],
          awaitingReply: true,
          liveChatStatus: {
            actionLabel: 'MCP 호출 중',
            detail: 'headroom',
            textPreview: null,
            mountedMcpServers: [
              {
                serverId: 'headroom',
                transport: 'stdio',
                accessClass: 'read_only',
                readOnlyTools: true,
                bridged: true,
                warmRunning: true,
                initialized: true,
                toolsCount: 2,
                availableTools: ['headroom_compress', 'headroom_stats'],
                lastError: null,
              },
            ],
            liveMcpCalls: [
              {
                sequence: 1,
                eventType: 'mcp_bridge',
                itemType: 'mcp__headroom__headroom_stats',
                status: 'completed',
                actionLabel: 'MCP 호출',
                detail: 'ok',
              },
            ],
          },
          messages: [
            { id: 'u1', role: 'user', content: '점검해줘' },
            {
              id: 'a1',
              role: 'assistant',
              content: '이전 완료 응답',
              mcpReceipt: {
                servers: [
                  {
                    serverId: 'sky-backcraft',
                    transport: 'streamable_http',
                    accessClass: 'write_capable',
                    readOnlyTools: false,
                    bridged: false,
                    warmRunning: false,
                    initialized: false,
                    toolsCount: null,
                    availableTools: [],
                    lastError: '원격 MCP 서버 연결 불가 (HTTP 502)',
                    toolCallsOk: 0,
                    toolCallsFailed: 0,
                    toolsCalled: [],
                  },
                ],
              },
            },
          ],
          stream: {
            streamKey: 'thread-mcp-1',
            snapshotId: null,
            text: '',
            offset: 0,
            isCompleted: false,
            isStreaming: false,
            statusLabel: 'IDLE',
            errorMessage: null,
          },
          inlineProgress: null,
        }}
        onOpenFileDiff={() => undefined}
        onOpenDagTab={() => undefined}
      />,
    );

    expect(screen.getByTestId('mcp-proof-server-sky-backcraft').getAttribute('data-mcp-status')).toBe('error');
    await user.click(screen.getByTestId('mcp-proof-server-headroom'));
    expect(screen.getByTestId('mcp-available-tool-headroom-headroom_stats').getAttribute('data-tool-called')).toBe('true');

    // 2. Seed completed snapshot stream and verify TeamMemberInspectorTabs & DagWorkbenchNodeInspector show header proof on default tab
    cleanup();
    const mountStream = `[MCP_MOUNT:codex] ${JSON.stringify([
      {
        server_id: 'headroom',
        transport: 'stdio',
        access_class: 'read_only',
        read_only_tools: true,
        bridged: true,
        warm_running: true,
        initialized: true,
        tools_count: 2,
        available_tools: ['headroom_compress', 'headroom_stats'],
        last_error: null,
      },
    ])}\n[RESPONSE:codex] 완료`;
    defaultExecutionStreamBufferStore.seedCompletedBuffer({
      snapshotId: snapId,
      workspaceId: wsId,
      nodeId,
      text: mountStream,
      status: 'EXITED',
      exitCode: 0,
    });

    const member: TeamMemberLiveActivity = {
      participationId: 'p-1',
      profileId: 'prof-1',
      displayName: 'Quant Researcher',
      rosterHandle: 'researcher',
      role: 'RESEARCHER',
      personaSkillId: null,
      isLeader: false,
      modelBadge: {
        engine: 'codex',
        engineLabel: 'Codex',
        modelId: 'gpt-6.2-astra',
        reasoning: 'high',
        compactLabel: 'Codex · gpt-6.2-astra',
        shortModelLabel: 'gpt-6.2-astra',
      },
      status: 'completed',
      workspaceId: wsId,
      activeSnapshotId: null,
      latestSnapshotId: snapId,
      snapshotFilter: null,
      turnsUsed: 1,
      liveStreamText: null,
      deliverableMarkdown: '결과물 요약',
      verdictOutcome: null,
      verdictRationale: null,
      receivedPrompts: [],
      outgoingExchanges: [],
      updatedAtMs: 1_000,
    };
    render(
      <TeamMemberInspectorTabs
        teamName="Quant Team"
        member={member}
        currentTask={null}
        editable={false}
        busy={false}
        onRemoveMember={() => undefined}
      />,
    );
    await user.click(screen.getByTestId('mcp-proof-server-headroom'));
    expect(screen.getByTestId('mcp-available-tool-headroom-headroom_compress')).toBeTruthy();

    cleanup();
    const node: WorkbenchNodeModel = {
      nodeId,
      memberId: 'm-1',
      handle: 'researcher',
      roleBucket: 'RESEARCHER',
      rawRoleKind: 'RESEARCHER',
      stageKind: 'execute',
      subtitle: 'Researcher',
      engine: 'codex',
      model: 'gpt-6.2-astra',
      reasoning: 'high',
      modelLabel: 'gpt-6.2-astra',
      workspaceMode: 'shared',
      statusTone: 'success',
      statusKey: 'dag.workbench.statusDispatched',
      completed: true,
      turnsUsed: 1,
      durationMs: 900,
      workspaceId: wsId,
      snapshotId: snapId,
      snapshotFilter: null,
      deliverableKind: 'markdown',
      deliverableMd: '노드 결과물',
      verdictBanner: null,
      silentChecks: [],
      usageReceipt: null,
      writeFiles: [],
      acceptance: [],
      receivedPrompts: [],
      outgoingHandoffs: [],
    };
    render(
      <DagWorkbenchNodeInspector
        node={node}
        allNodes={[node]}
        activeTab="deliverable"
        selectedEdgeSeq={null}
        markdownRawMode={false}
        promptMode="brief"
        onChangeTab={() => undefined}
        onToggleMarkdownRaw={() => undefined}
        onChangePromptMode={() => undefined}
        onSelectNode={() => undefined}
        onJumpToEdgePrompt={() => undefined}
      />,
    );
    await user.click(screen.getByTestId('mcp-proof-server-headroom'));
    expect(screen.getByTestId('mcp-available-tool-headroom-headroom_stats')).toBeTruthy();
  });
});
