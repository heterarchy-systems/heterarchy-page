import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { SettingsView } from '../../src/renderer/components/center/SettingsView';
import type {
  DesktopAppInfo,
  DesktopRuntimeSettings,
  DesktopRuntimeSettingsInput,
  HeterarchyDesktopBridge,
  TerminalCapabilityStatus,
} from '../../src/shared/ipc';

afterEach(() => {
  cleanup();
});

function createRuntimeStubBridge(options?: {
  readonly pickedPath?: string | null;
  readonly initialRuntime?: DesktopRuntimeSettings;
  readonly onSaveRuntime?: (input: DesktopRuntimeSettingsInput) => DesktopRuntimeSettings;
}): HeterarchyDesktopBridge {
  const initial: DesktopRuntimeSettings = options?.initialRuntime ?? {
    publicDomain: null,
    excludedBuildRoot: null,
    effectiveGatewayUrl: 'http://127.0.0.1:7979',
  };
  return {
    pickDirectory: vi.fn(() => Promise.resolve(options?.pickedPath ?? '/Volumes/ExternalSSD/RustBuild')),
    getAppInfo: vi.fn(
      (): Promise<DesktopAppInfo> =>
        Promise.resolve({
          appName: 'Heterarchy',
          appVersion: '0.1.0',
          electronVersion: '45.3.4',
          platform: 'darwin',
          gatewayUrl: initial.effectiveGatewayUrl,
          sandboxed: true,
          contextIsolated: true,
          nodeIntegration: false,
        }),
    ),
    getTerminalCapability: vi.fn(
      (): Promise<TerminalCapabilityStatus> =>
        Promise.resolve({
          available: false,
          mode: 'status-only',
          defaultShell: '/bin/zsh',
          reason: 'status-only',
        }),
    ),
    closeWindow: vi.fn(() => Promise.resolve()),
    getRuntimeSettings: vi.fn(() => Promise.resolve(initial)),
    saveRuntimeSettings: vi.fn((input: DesktopRuntimeSettingsInput) =>
      Promise.resolve(
        options?.onSaveRuntime !== undefined
          ? options.onSaveRuntime(input)
          : {
              publicDomain: input.publicDomain,
              excludedBuildRoot: input.excludedBuildRoot,
              effectiveGatewayUrl: input.publicDomain ?? 'http://127.0.0.1:7979',
            },
      ),
    ),
  };
}

describe('RuntimeEnvironmentSettingsCard & App integration', () => {
  it('shows local-only status, OAuth unregistered notice, and rejects invalid domain or relative build root before saving', async () => {
    const user = userEvent.setup();
    const onSaveRuntimeSettings = vi.fn();

    render(
      <SettingsView
        gatewayHealth="online"
        daemonLogs={null}
        isLoadingLogs={false}
        logsError={null}
        onRefreshLogs={() => undefined}
        onRetryGateway={() => undefined}
        onSaveRuntimeSettings={onSaveRuntimeSettings}
        oauthMcpStatus={{
          protectedResourceUrl: 'http://127.0.0.1:7979/.well-known/oauth-protected-resource/mcp',
          authorizationServerUrl: 'http://127.0.0.1:7979/.well-known/oauth-authorization-server',
          mcpEndpointUrl: 'http://127.0.0.1:7979/mcp',
          oauthEnabled: false,
          registeredClientsCount: 0,
          activeTokensCount: 0,
          supportedScopes: ['mcp:read'],
          mcpTools: [],
        }}
      />,
    );

    expect(screen.queryByTestId('runtime-environment-settings-card')).toBeNull();
    await user.click(screen.getByTestId('settings-section-runtime'));

    expect(screen.getByTestId('oauth-domain-unregistered-notice').textContent).toContain(
      '공개 HTTPS 도메인이 등록되지 않아 원격 OAuth MCP가 비활성 상태입니다.',
    );
    expect(screen.getByTestId('oauth-domain-unregistered-notice').textContent).toContain(
      '위 공개 도메인 설정에서',
    );

    expect(screen.getByTestId('runtime-domain-status-badge').textContent).toContain(
      '로컬 전용 (127.0.0.1:7979 · 원격 MCP 도메인 미등록)',
    );

    const domainInput = screen.getByTestId('runtime-public-domain-input');
    await user.type(domainInput, 'http://127.0.0.1:7979');
    await user.click(screen.getByTestId('save-runtime-settings-btn'));
    expect(onSaveRuntimeSettings).not.toHaveBeenCalled();
    expect(screen.getByTestId('runtime-settings-error').textContent).toContain('https://');

    await user.clear(domainInput);
    await user.type(domainInput, 'mcp.example.com');
    const buildRootInput = screen.getByTestId('runtime-excluded-build-root-input');
    await user.type(buildRootInput, 'relative/build-cache');
    await user.click(screen.getByTestId('save-runtime-settings-btn'));
    expect(onSaveRuntimeSettings).not.toHaveBeenCalled();
    expect(screen.getByTestId('runtime-settings-error').textContent).toContain('절대 경로');
  });

  it('saves normalized domain and picked excluded build root across Electron IPC + Gateway PUT and refreshes OAuth MCP + CLI status', async () => {
    const user = userEvent.setup();
    let currentDomain: string | null = null;
    let currentBuildRoot: string | null = null;
    let oauthReads = 0;
    let cliReads = 0;
    const putPayloads: unknown[] = [];

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/healthz')) {
        return Promise.resolve(Response.json({ status: 'alive' }));
      }
      if (url.endsWith('/diagnostics/console/runtime-settings') && method === 'GET') {
        return Promise.resolve(
          Response.json({
            public_domain: currentDomain,
            effective_gateway_origin: 'http://127.0.0.1:7979',
            effective_mcp_origin: currentDomain ?? 'http://127.0.0.1:7979',
            mcp_domain_registered: currentDomain !== null,
            excluded_build_root: currentBuildRoot,
            effective_excluded_build_roots: currentBuildRoot !== null ? [currentBuildRoot] : [],
            updated_at_ms: 1700000000000,
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/runtime-settings') && method === 'PUT') {
        const parsed: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
        putPayloads.push(parsed);
        currentDomain = 'https://mcp.example.com';
        currentBuildRoot = '/Volumes/ExternalSSD/RustBuild';
        return Promise.resolve(
          Response.json({
            public_domain: currentDomain,
            effective_gateway_origin: 'http://127.0.0.1:7979',
            effective_mcp_origin: 'https://mcp.example.com',
            mcp_domain_registered: true,
            excluded_build_root: currentBuildRoot,
            effective_excluded_build_roots: ['/Volumes/ExternalSSD/RustBuild'],
            updated_at_ms: 1700000005000,
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/oauth-mcp-status')) {
        oauthReads += 1;
        const activeOrigin = currentDomain ?? 'http://127.0.0.1:7979';
        return Promise.resolve(
          Response.json({
            protected_resource_url: `${activeOrigin}/.well-known/oauth-protected-resource/mcp`,
            authorization_server_url: `${activeOrigin}/.well-known/oauth-authorization-server`,
            mcp_endpoint_url: `${activeOrigin}/mcp`,
            oauth_enabled: currentDomain !== null,
            registered_clients_count: 1,
            active_tokens_count: 1,
            supported_scopes: ['mcp:read'],
            mcp_tools: ['heterarchy_list_goals'],
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        cliReads += 1;
        return Promise.resolve(Response.json({ detected_at_ms: 10, tools: [] }));
      }
      return Promise.resolve(Response.json({}, { status: 404 }));
    };

    const bridge = createRuntimeStubBridge({
      pickedPath: '/Volumes/ExternalSSD/RustBuild/',
      onSaveRuntime: (input) => ({
        publicDomain: input.publicDomain,
        excludedBuildRoot: input.excludedBuildRoot,
        effectiveGatewayUrl: 'http://127.0.0.1:7979',
      }),
    });
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: fakeFetch,
    });

    render(<App client={client} desktopBridge={bridge} initialCenterView="settings" />);

    expect(screen.queryByTestId('runtime-environment-settings-card')).toBeNull();
    await user.click(await screen.findByTestId('settings-section-runtime'));

    const domainInput = await screen.findByTestId('runtime-public-domain-input');
    await user.type(domainInput, 'mcp.example.com');
    await user.click(screen.getByTestId('pick-excluded-build-root-btn'));
    expect(bridge.pickDirectory).toHaveBeenCalledTimes(1);

    const cliReadsBeforeSave = cliReads;
    const oauthReadsBeforeSave = oauthReads;
    await user.click(screen.getByTestId('save-runtime-settings-btn'));

    await waitFor(() => {
      expect(bridge.saveRuntimeSettings).toHaveBeenCalledWith({
        publicDomain: 'https://mcp.example.com',
        excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
      });
      expect(putPayloads).toEqual([
        {
          public_domain: 'https://mcp.example.com',
          excluded_build_root: '/Volumes/ExternalSSD/RustBuild',
        },
      ]);
      expect(screen.getByTestId('runtime-domain-status-badge').textContent).toContain(
        '도메인 적용됨 · MCP 활성',
      );
      expect(oauthReads).toBeGreaterThan(oauthReadsBeforeSave);
      expect(cliReads).toBeGreaterThan(cliReadsBeforeSave);
      expect(screen.getByTestId('oauth-enabled-badge').getAttribute('data-ok')).toBe('true');
    });

    await user.click(screen.getByTestId('settings-section-connection'));
    await waitFor(() => {
      expect(screen.queryByTestId('runtime-environment-settings-card')).toBeNull();
      expect(screen.queryByTestId('oauth-mcp-card')).toBeNull();
    });
  });

  it('falls back to Electron desktopBridge.getRuntimeSettings when Gateway is offline', async () => {
    const user = userEvent.setup();
    const bridge = createRuntimeStubBridge({
      initialRuntime: {
        publicDomain: 'https://remote.example.com',
        excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
        effectiveGatewayUrl: 'https://remote.example.com',
      },
    });
    const offlineClient = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: () => Promise.reject(new TypeError('ECONNREFUSED')),
    });

    render(<App client={offlineClient} desktopBridge={bridge} initialCenterView="settings" />);
    await user.click(await screen.findByTestId('settings-section-runtime'));

    await waitFor(() => {
      const domainInput = screen.getByTestId('runtime-public-domain-input');
      const buildRootInput = screen.getByTestId('runtime-excluded-build-root-input');
      expect(domainInput instanceof HTMLInputElement && domainInput.value).toBe(
        'https://remote.example.com',
      );
      expect(buildRootInput instanceof HTMLInputElement && buildRootInput.value).toBe(
        '/Volumes/ExternalSSD/RustBuild',
      );
    });
  });
});
