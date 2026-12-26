import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  DiscoveredMcpCandidateItem,
  McpCliSyncOverviewResponse,
  McpRegistryPreflightResponse,
  SyncMcpServerCliTargetsRequest,
  UpsertMcpRegistryServerRequest,
} from '../../src/renderer/api/types';
import { McpQuickConnectTrigger } from '../../src/renderer/components/common/mcp-quick/McpQuickConnectTrigger';
import { McpCatalogSettingsCard } from '../../src/renderer/components/settings/McpCatalogSettingsCard';
import { i18n } from '../../src/renderer/i18n';

const READY_SERVER: ConsoleMcpServerItem = {
  serverId: 'sky-backcraft',
  displayName: 'Sky Backcraft',
  transport: 'streamable_http',
  command: null,
  args: [],
  url: 'http://127.0.0.1:8787/mcp',
  envKeys: [],
  accessClass: 'write_capable',
  scope: 'global',
  workspaceIds: [],
  enabled: true,
  pinnedTools: [],
  description: 'Trading backtest server',
  updatedAtMs: 1_000,
};

const BROKEN_SERVER: ConsoleMcpServerItem = {
  serverId: 'broken-remote',
  displayName: 'Broken Remote',
  transport: 'streamable_http',
  command: null,
  args: [],
  url: 'https://mcp.broken.example/mcp',
  envKeys: [],
  accessClass: 'read_only',
  scope: 'global',
  workspaceIds: [],
  enabled: true,
  pinnedTools: [],
  description: '',
  updatedAtMs: 1_000,
};

const CLAUDE_CANDIDATE: DiscoveredMcpCandidateItem = {
  serverId: 'claude-context7',
  displayName: 'Context7',
  source: 'claude_global',
  sourcePath: '/Users/test/.claude.json',
  transport: 'stdio',
  command: 'npx',
  args: ['-y', '@upstash/context7-mcp'],
  url: null,
  envKeys: [],
  suggestedAccessClass: 'read_only',
  suggestedScope: 'global',
  suggestedWorkspaceIds: [],
  description: 'Docs lookup MCP',
  alreadyRegistered: false,
  importable: true,
  unimportableReason: null,
};

describe('McpQuickConnectTrigger, auto-preflight, and 3-CLI sync', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ko');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('auto-preflights on open, shows tool chips and red failure details, syncs 3 CLIs, and quick-pastes JSON with secret redaction', async () => {
    const user = userEvent.setup();
    let servers: ConsoleMcpServerItem[] = [READY_SERVER, BROKEN_SERVER];
    let cliState: McpCliSyncOverviewResponse = {
      cliConfigPaths: {
        codex: '/Users/test/.codex/config.toml',
        claude: '/Users/test/.claude.json',
        gemini: '/Users/test/.gemini/antigravity/mcp_config.json',
      },
      servers: [
        { serverId: 'sky-backcraft', codex: true, claude: false, gemini: true },
        { serverId: 'broken-remote', codex: false, claude: false, gemini: false },
      ],
    };

    const preflightResponse: McpRegistryPreflightResponse = {
      runnerSyncStatus: 'applied',
      items: [
        {
          serverId: 'sky-backcraft',
          status: 'ready',
          toolsCount: 2,
          toolNames: ['portfolio_overview', 'live_status'],
          detail: null,
        },
        {
          serverId: 'broken-remote',
          status: 'unavailable',
          toolsCount: 0,
          toolNames: [],
          detail: 'HTTP 502 Bad Gateway',
        },
      ],
    };

    const listMcpRegistry = vi.fn(
      (): Promise<ConsoleMcpRegistryResponse> =>
        Promise.resolve({
          servers,
          catalogProfileHash: `hash-${String(servers.length)}`,
          runnerSyncStatus: 'applied',
          runnerSyncSnapshotHash: 'snap-1',
          discoveredCandidates: [CLAUDE_CANDIDATE],
        }),
    );
    const fetchMcpCliSyncStatus = vi.fn(() => Promise.resolve(cliState));
    const preflightMcpRegistry = vi.fn(() => Promise.resolve(preflightResponse));
    const syncMcpServerCliTargets = vi.fn(
      (serverId: string, req: SyncMcpServerCliTargetsRequest): Promise<McpCliSyncOverviewResponse> => {
        const current = cliState.servers.find((s) => s.serverId === serverId) ?? {
          serverId,
          codex: false,
          claude: false,
          gemini: false,
        };
        const updated = {
          serverId,
          codex: req.connectClis.includes('codex')
            ? true
            : req.disconnectClis?.includes('codex')
              ? false
              : current.codex,
          claude: req.connectClis.includes('claude')
            ? true
            : req.disconnectClis?.includes('claude')
              ? false
              : current.claude,
          gemini: req.connectClis.includes('gemini')
            ? true
            : req.disconnectClis?.includes('gemini')
              ? false
              : current.gemini,
        };
        cliState = {
          ...cliState,
          servers: [...cliState.servers.filter((s) => s.serverId !== serverId), updated],
        };
        return Promise.resolve(cliState);
      },
    );
    const upsertMcpRegistryServer = vi.fn(
      (req: UpsertMcpRegistryServerRequest): Promise<ConsoleMcpRegistryResponse> => {
        const added: ConsoleMcpServerItem = {
          serverId: req.serverId,
          displayName: req.displayName ?? req.serverId,
          transport: req.transport,
          command: req.command ?? null,
          args: req.args ?? [],
          url: req.url ?? null,
          envKeys: req.envKeys ?? [],
          accessClass: req.accessClass,
          scope: req.scope,
          workspaceIds: req.workspaceIds ?? [],
          enabled: req.enabled,
          pinnedTools: [],
          description: req.description ?? '',
          updatedAtMs: 2_000,
        };
        servers = [...servers.filter((s) => s.serverId !== req.serverId), added];
        return Promise.resolve({
          servers,
          catalogProfileHash: `hash-${String(servers.length)}`,
          runnerSyncStatus: 'applied',
          runnerSyncSnapshotHash: 'snap-2',
          discoveredCandidates: [CLAUDE_CANDIDATE],
        });
      },
    );

    render(
      <McpQuickConnectTrigger
        workspaceName="herterarchy"
        activeCli="codex"
        client={{
          listMcpRegistry,
          fetchMcpCliSyncStatus,
          preflightMcpRegistry,
          syncMcpServerCliTargets,
          upsertMcpRegistryServer,
        }}
      />,
    );

    expect(preflightMcpRegistry).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('mcp-quick-trigger'));
    await waitFor(() => expect(screen.getByTestId('mcp-quick-popover')).toBeTruthy());
    await waitFor(() => expect(preflightMcpRegistry).toHaveBeenCalledTimes(1));

    // Ready server expands available tool chips on badge click
    const readyBadge = screen.getByTestId('mcp-preflight-badge-sky-backcraft');
    expect(readyBadge.getAttribute('data-state')).toBe('ready');
    await user.click(readyBadge);
    expect(screen.getByTestId('mcp-preflight-tools-sky-backcraft').textContent).toContain(
      'portfolio_overview',
    );
    expect(screen.getByTestId('mcp-preflight-tools-sky-backcraft').textContent).toContain(
      'live_status',
    );

    // Broken server shows exact red detail + 0 tools
    const brokenDetail = screen.getByTestId('mcp-preflight-detail-broken-remote');
    expect(brokenDetail.textContent).toContain('HTTP 502 Bad Gateway');
    expect(screen.getByTestId('mcp-quick-row-broken-remote').textContent).toContain('0 tools');

    // 1-click Claude CLI toggle connects sky-backcraft to Claude
    const claudePill = screen.getByTestId('mcp-cli-pill-sky-backcraft-claude');
    expect(claudePill.getAttribute('data-connected')).toBe('false');
    await user.click(claudePill);
    await waitFor(() => expect(syncMcpServerCliTargets).toHaveBeenCalledWith(
      'sky-backcraft',
      { connectClis: ['claude'], disconnectClis: [], workspaceId: null },
    ));
    await waitFor(() =>
      expect(screen.getByTestId('mcp-cli-pill-sky-backcraft-claude').getAttribute('data-connected')).toBe('true'),
    );

    // Quick JSON paste with env secret value strips secret, registers server, and syncs 3 CLIs
    await user.click(screen.getByTestId('mcp-quick-paste-toggle'));
    const pasteJson = JSON.stringify({
      mcpServers: {
        github: {
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-github'],
          env: { GITHUB_TOKEN: 'ghp_never_sent_value' },
        },
      },
    });
    await user.click(screen.getByTestId('mcp-quick-paste-input'));
    await user.paste(pasteJson);
    expect(screen.getByTestId('mcp-quick-paste-redacted-env')).toBeTruthy();

    await user.click(screen.getByTestId('mcp-quick-paste-submit'));
    await waitFor(() => expect(upsertMcpRegistryServer).toHaveBeenCalledTimes(1));
    expect(upsertMcpRegistryServer.mock.calls[0]?.[0]).toMatchObject({
      serverId: 'github',
      transport: 'stdio',
      command: 'npx',
      envKeys: ['GITHUB_TOKEN'],
    });
    expect(JSON.stringify(upsertMcpRegistryServer.mock.calls[0])).not.toContain('ghp_never_sent_value');
    await waitFor(() =>
      expect(syncMcpServerCliTargets).toHaveBeenCalledWith('github', {
        connectClis: ['codex', 'claude', 'gemini'],
        disconnectClis: [],
        workspaceId: null,
      }),
    );

    // Escape closes the popover cleanly
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('mcp-quick-popover')).toBeNull();
  });

  it('filters claude_global candidates and supports bulk import + recheck all in McpCatalogSettingsCard', async () => {
    const user = userEvent.setup();
    const preflightMcpRegistry = vi.fn(() =>
      Promise.resolve<McpRegistryPreflightResponse>({
        runnerSyncStatus: 'applied',
        items: [
          {
            serverId: 'sky-backcraft',
            status: 'ready',
            toolsCount: 1,
            toolNames: ['live_status'],
            detail: null,
          },
        ],
      }),
    );
    const fetchMcpCliSyncStatus = vi.fn(() =>
      Promise.resolve<McpCliSyncOverviewResponse>({
        cliConfigPaths: { codex: '', claude: '', gemini: '' },
        servers: [{ serverId: 'sky-backcraft', codex: true, claude: false, gemini: false }],
      }),
    );
    const syncMcpServerCliTargets = vi.fn(
      (): Promise<McpCliSyncOverviewResponse> =>
        Promise.resolve({
          cliConfigPaths: { codex: '', claude: '', gemini: '' },
          servers: [{ serverId: 'sky-backcraft', codex: true, claude: true, gemini: true }],
        }),
    );
    const upsertMcpRegistryServer = vi.fn<
      (...args: [UpsertMcpRegistryServerRequest]) => Promise<ConsoleMcpRegistryResponse>
    >(() =>
      Promise.resolve({
        servers: [READY_SERVER],
        catalogProfileHash: 'hash-updated',
        runnerSyncStatus: 'applied',
        runnerSyncSnapshotHash: 'snap-2',
      }),
    );

    render(
      <McpCatalogSettingsCard
        gatewayHealth="online"
        client={{
          listMcpRegistry: () =>
            Promise.resolve({
              servers: [READY_SERVER],
              catalogProfileHash: 'hash-1',
              runnerSyncStatus: 'applied',
              runnerSyncSnapshotHash: 'snap-1',
            }),
          discoverMcpCandidates: () => Promise.resolve({ candidates: [CLAUDE_CANDIDATE] }),
          preflightMcpRegistry,
          fetchMcpCliSyncStatus,
          syncMcpServerCliTargets,
          upsertMcpRegistryServer,
        }}
      />,
    );

    await waitFor(() => expect(preflightMcpRegistry).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId('mcp-preflight-badge-sky-backcraft').getAttribute('data-state')).toBe('ready'),
    );

    // Filter to Claude source and bulk import
    await user.click(screen.getByTestId('mcp-discovered-filter-claude_global'));
    expect(screen.getByTestId('mcp-discovered-row-claude-context7')).toBeTruthy();
    await user.click(screen.getByTestId('mcp-discovered-bulk-import-btn'));
    await waitFor(() => expect(upsertMcpRegistryServer).toHaveBeenCalledTimes(1));
    expect(upsertMcpRegistryServer.mock.calls[0]?.[0]).toMatchObject({
      serverId: 'claude-context7',
    });
    await waitFor(() => expect(syncMcpServerCliTargets).toHaveBeenCalledWith(
      'claude-context7',
      { connectClis: ['codex', 'claude', 'gemini'], disconnectClis: [], workspaceId: null },
    ));

    // Recheck all connections button triggers preflight again
    await user.click(screen.getByTestId('mcp-catalog-preflight-all-btn'));
    await waitFor(() => expect(preflightMcpRegistry.mock.calls.length).toBeGreaterThanOrEqual(2));
  });
});
