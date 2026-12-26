import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseMcpProofFromStreamText,
} from '../../src/renderer/lib/mcpReceiptStreamParser';
import { McpConnectionProofStrip } from '../../src/renderer/components/common/McpConnectionProofStrip';
import { StreamCatchupRenderer } from '../../src/renderer/components/center/StreamCatchupRenderer';
import { defaultExecutionStreamBufferStore } from '../../src/renderer/stores/streamBufferStore';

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
});
