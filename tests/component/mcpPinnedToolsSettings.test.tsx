import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ConsoleMcpRegistryProbeResponse,
  ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  ConsoleProjectItem,
  McpPinnedTool,
  UpsertMcpRegistryServerRequest,
} from '../../src/renderer/api/types';
import { McpCatalogSettingsCard } from '../../src/renderer/components/settings/McpCatalogSettingsCard';
import { i18n } from '../../src/renderer/i18n';
import { parseWorkspaceId } from '../../src/shared/ids';

const ACTIVE_WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const OTHER_WORKSPACE_ID = parseWorkspaceId('22222222-2222-4222-8222-222222222222');
const SCHEMA_HASH = 'a'.repeat(64);
const PINNED_TOOLS: readonly McpPinnedTool[] = [
  { toolName: 'search', inputSchemaHash: SCHEMA_HASH, access: 'READ' },
];

function makeServer(overrides: Partial<ConsoleMcpServerItem> = {}): ConsoleMcpServerItem {
  return {
    serverId: 'runner',
    displayName: 'Runner MCP',
    transport: 'stdio',
    command: 'runner-v1',
    args: [],
    url: null,
    envKeys: [],
    accessClass: 'read_only',
    scope: 'global',
    workspaceIds: [],
    enabled: true,
    pinnedTools: PINNED_TOOLS,
    description: 'Reviewed Runner tool pin',
    updatedAtMs: 1_000,
    ...overrides,
  };
}

function makeRegistry(
  server: ConsoleMcpServerItem,
  runnerSyncStatus: ConsoleMcpRegistryResponse['runnerSyncStatus'] = 'not_checked',
  runnerSyncSnapshotHash: string | null = null,
): ConsoleMcpRegistryResponse {
  return {
    catalogProfileHash: 'catalog-hash',
    runnerSyncStatus,
    runnerSyncSnapshotHash,
    servers: [server],
  };
}

describe('MCP pinned tools settings', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('submits manually entered tool name, schema hash, and access pins', async () => {
    const user = userEvent.setup();
    const registry: ConsoleMcpRegistryResponse = {
      catalogProfileHash: 'empty-catalog',
      runnerSyncStatus: 'not_checked',
      runnerSyncSnapshotHash: null,
      servers: [],
    };
    const upsertMcpRegistryServer = vi.fn<
      (...args: [UpsertMcpRegistryServerRequest]) => Promise<ConsoleMcpRegistryResponse>
    >(() => Promise.resolve(registry));
    render(
      <McpCatalogSettingsCard
        gatewayHealth="online"
        client={{
          listMcpRegistry: () => Promise.resolve(registry),
          upsertMcpRegistryServer,
        }}
      />,
    );

    await user.type(screen.getByTestId('mcp-form-server-id'), 'runner');
    await user.type(screen.getByTestId('mcp-form-command'), 'runner');
    await user.click(screen.getByTestId('mcp-form-add-pinned-tool'));
    const toolNameInput = screen.getByTestId('mcp-form-pin-name-0');
    await user.type(toolNameInput, 'search');
    expect(toolNameInput.isConnected).toBe(true);
    expect(document.activeElement).toBe(toolNameInput);
    expect(toolNameInput).toHaveProperty('value', 'search');
    await user.type(screen.getByTestId('mcp-form-pin-hash-0'), SCHEMA_HASH);
    await user.click(screen.getByTestId('mcp-form-submit-btn'));

    await waitFor(() => expect(upsertMcpRegistryServer).toHaveBeenCalledTimes(1));
    const savedRequest = upsertMcpRegistryServer.mock.calls[0]?.[0];
    expect(savedRequest).toMatchObject({
      serverId: 'runner',
      pinnedTools: PINNED_TOOLS,
    });
  });

  it('shows saved pins and Runner sync status, then requires review before saving a changed target', async () => {
    const user = userEvent.setup();
    const registry = makeRegistry(makeServer(), 'applied', 'runner-snapshot');
    const upsertMcpRegistryServer = vi.fn<
      (...args: [UpsertMcpRegistryServerRequest]) => Promise<ConsoleMcpRegistryResponse>
    >(() => Promise.resolve(registry));
    render(
      <McpCatalogSettingsCard
        gatewayHealth="online"
        client={{
          listMcpRegistry: () => Promise.resolve(registry),
          upsertMcpRegistryServer,
        }}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('mcp-catalog-row-runner')).toBeTruthy());
    expect(screen.getByTestId('mcp-runner-sync-status').getAttribute('data-state')).toBe('applied');
    expect(screen.getByTestId('mcp-pinned-tools-runner').textContent).toContain('search');

    await user.click(screen.getByTestId('mcp-edit-btn-runner'));
    await user.clear(screen.getByTestId('mcp-form-command'));
    await user.type(screen.getByTestId('mcp-form-command'), 'runner-v2');
    await user.click(screen.getByTestId('mcp-form-submit-btn'));

    await waitFor(() => expect(screen.getByTestId('mcp-catalog-error')).toBeTruthy());
    expect(upsertMcpRegistryServer).not.toHaveBeenCalled();
    expect(screen.getByTestId('mcp-form-pin-review')).toBeTruthy();

    await user.click(screen.getByTestId('mcp-form-pin-review'));
    await user.clear(screen.getByTestId('mcp-form-command'));
    await user.type(screen.getByTestId('mcp-form-command'), 'runner-v3');
    expect(screen.getByTestId('mcp-form-pin-review')).toHaveProperty('checked', false);
    await user.click(screen.getByTestId('mcp-form-submit-btn'));
    expect(upsertMcpRegistryServer).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('mcp-form-pin-review'));
    await user.click(screen.getByTestId('mcp-form-submit-btn'));
    await waitFor(() => expect(upsertMcpRegistryServer).toHaveBeenCalledTimes(1));
    const savedRequest = upsertMcpRegistryServer.mock.calls[0]?.[0];
    expect(savedRequest).toMatchObject({
      command: 'runner-v3',
      pinnedTools: PINNED_TOOLS,
    });
  });

  it('checks initialization only on request and drops a pending result after switching folders', async () => {
    const user = userEvent.setup();
    const server = makeServer({
      scope: 'workspace',
      workspaceIds: [ACTIVE_WORKSPACE_ID, OTHER_WORKSPACE_ID],
    });
    const registry = makeRegistry(server);
    const response: ConsoleMcpRegistryProbeResponse = {
      serverId: server.serverId,
      status: 'ready',
      toolsCount: 2,
    };
    let resolveProbe: ((value: ConsoleMcpRegistryProbeResponse) => void) | undefined;
    const probeMcpRegistryServer = vi.fn<
      (...args: [serverId: string, workspaceId?: string | null, signal?: AbortSignal]) =>
        Promise<ConsoleMcpRegistryProbeResponse>
    >(() => Promise.resolve(response));
    probeMcpRegistryServer.mockImplementationOnce(() => Promise.resolve(response));
    probeMcpRegistryServer.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveProbe = resolve;
        }),
    );
    const client = {
      listMcpRegistry: () => Promise.resolve(registry),
      probeMcpRegistryServer,
    };
    const view = render(
      <McpCatalogSettingsCard
        scopeMode="project"
        gatewayHealth="online"
        activeWorkspaceId={ACTIVE_WORKSPACE_ID}
        client={client}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('mcp-catalog-row-runner')).toBeTruthy());
    expect(probeMcpRegistryServer).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('mcp-probe-btn-runner'));
    await waitFor(() => expect(probeMcpRegistryServer).toHaveBeenCalledTimes(1));
    expect(probeMcpRegistryServer.mock.calls[0]?.slice(0, 2)).toEqual([
      server.serverId,
      ACTIVE_WORKSPACE_ID,
    ]);
    await waitFor(() =>
      expect(screen.getByTestId('mcp-probe-status-runner').getAttribute('data-state')).toBe('ready'),
    );
    expect(screen.getByTestId('mcp-probe-status-runner').textContent).toContain('2 tools returned');

    await user.click(screen.getByTestId('mcp-probe-btn-runner'));
    await waitFor(() => expect(probeMcpRegistryServer).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('mcp-probe-status-runner').textContent).toContain('Checking MCP initialization');
    const pendingSignal = probeMcpRegistryServer.mock.calls[1]?.[2];
    view.rerender(
      <McpCatalogSettingsCard
        scopeMode="project"
        gatewayHealth="online"
        activeWorkspaceId={OTHER_WORKSPACE_ID}
        client={client}
      />,
    );
    await waitFor(() => expect(pendingSignal?.aborted).toBe(true));
    expect(probeMcpRegistryServer).toHaveBeenCalledTimes(2);
    expect(resolveProbe).toBeDefined();
    await act(async () => {
      resolveProbe?.(response);
      await Promise.resolve();
    });
    expect(screen.queryByTestId('mcp-probe-status-runner')).toBeNull();
  });

  it('reviews the remaining folder target before unbinding one folder from a pinned multi-folder server', async () => {
    const user = userEvent.setup();
    const server = makeServer({
      scope: 'workspace',
      workspaceIds: [ACTIVE_WORKSPACE_ID, OTHER_WORKSPACE_ID],
    });
    const registry = makeRegistry(server);
    const projects: readonly ConsoleProjectItem[] = [
      {
        projectId: ACTIVE_WORKSPACE_ID,
        workspaceId: ACTIVE_WORKSPACE_ID,
        displayName: 'Current folder',
        hostPath: '/workspace/current',
        createdAtMs: 1_000,
        updatedAtMs: 1_000,
      },
      {
        projectId: OTHER_WORKSPACE_ID,
        workspaceId: OTHER_WORKSPACE_ID,
        displayName: 'Remaining folder',
        hostPath: '/workspace/remaining',
        createdAtMs: 1_000,
        updatedAtMs: 1_000,
      },
    ];
    const upsertMcpRegistryServer = vi.fn<
      (...args: [UpsertMcpRegistryServerRequest]) => Promise<ConsoleMcpRegistryResponse>
    >(() => Promise.resolve(registry));
    const deleteMcpRegistryServer = vi.fn(() => Promise.resolve(registry));
    render(
      <McpCatalogSettingsCard
        scopeMode="project"
        gatewayHealth="online"
        projects={projects}
        activeWorkspaceId={ACTIVE_WORKSPACE_ID}
        activeProjectName="Current folder"
        client={{
          listMcpRegistry: () => Promise.resolve(registry),
          upsertMcpRegistryServer,
          deleteMcpRegistryServer,
        }}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('mcp-catalog-row-runner')).toBeTruthy());
    await user.click(screen.getByTestId('mcp-delete-btn-runner'));
    expect(screen.getByTestId('mcp-form-static-scope').textContent).toContain('Remaining folder');
    expect(screen.getByTestId('mcp-form-pin-review')).toBeTruthy();

    await user.click(screen.getByTestId('mcp-form-submit-btn'));
    await waitFor(() => expect(screen.getByTestId('mcp-catalog-error')).toBeTruthy());
    expect(upsertMcpRegistryServer).not.toHaveBeenCalled();
    expect(deleteMcpRegistryServer).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('mcp-form-pin-review'));
    await user.click(screen.getByTestId('mcp-form-submit-btn'));
    await waitFor(() => expect(upsertMcpRegistryServer).toHaveBeenCalledTimes(1));
    const unbindRequest = upsertMcpRegistryServer.mock.calls[0]?.[0];
    expect(unbindRequest).toMatchObject({
      scope: 'workspace',
      workspaceIds: [OTHER_WORKSPACE_ID],
      pinnedTools: PINNED_TOOLS,
    });
  });

  it('scans tools via sync-pins when editing a bridged server and hides scan for HTTPS servers', async () => {
    const user = userEvent.setup();
    const initial = makeServer({ accessClass: 'write_capable', pinnedTools: [] });
    const refreshedPin: McpPinnedTool = {
      toolName: 'lab_status',
      inputSchemaHash: 'b'.repeat(64),
      access: 'WRITE',
    };
    const syncedRegistry = makeRegistry(
      makeServer({ accessClass: 'write_capable', pinnedTools: [refreshedPin] }),
      'applied',
      'snap-after-scan',
    );
    const syncMcpRegistryServerPins = vi.fn<
      (...args: [serverId: string, signal?: AbortSignal]) => Promise<ConsoleMcpRegistryResponse>
    >(() => Promise.resolve(syncedRegistry));
    render(
      <McpCatalogSettingsCard
        gatewayHealth="online"
        client={{
          listMcpRegistry: () => Promise.resolve(makeRegistry(initial)),
          syncMcpRegistryServerPins,
        }}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('mcp-catalog-row-runner')).toBeTruthy());
    await user.click(screen.getByTestId('mcp-edit-btn-runner'));
    await user.click(screen.getByTestId('mcp-form-sync-pins-btn'));

    await waitFor(() => expect(syncMcpRegistryServerPins).toHaveBeenCalledWith('runner'));
    await waitFor(() =>
      expect(screen.getByTestId('mcp-form-pin-name-0')).toHaveProperty('value', 'lab_status'),
    );
    expect(screen.getByTestId('mcp-form-pin-hash-0')).toHaveProperty('value', 'b'.repeat(64));

    await user.selectOptions(screen.getByTestId('mcp-form-transport'), 'streamable_http');
    await user.type(screen.getByTestId('mcp-form-url'), 'https://remote.example.com/mcp');
    expect(screen.queryByTestId('mcp-form-sync-pins-btn')).toBeNull();
  });
});
