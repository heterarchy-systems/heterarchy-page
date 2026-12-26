import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { SettingsView } from '../../src/renderer/components/center/SettingsView';
import { expectRecord, parseJsonText } from '../../src/shared/decode';
import { createStubDesktopBridge, installDesktopBridge } from '../helpers/desktopBridgeStub';

afterEach(() => {
  cleanup();
});

const BUILD_ROOT = '/Volumes/ExternalSSD/RustBuild';

const EMPTY = { public_domain: null, excluded_build_root: null };
const STORED = {
  public_domain: 'https://stored.example.com',
  excluded_build_root: '/Volumes/Stored/RustBuild',
};

function settingsResponse(stored: Record<string, unknown>): Response {
  return Response.json({
    ...stored,
    effective_gateway_origin: 'http://127.0.0.1:7979',
    effective_mcp_origin: stored.public_domain ?? 'http://127.0.0.1:7979',
    mcp_domain_registered: stored.public_domain !== null,
    effective_excluded_build_roots:
      stored.excluded_build_root !== null ? [stored.excluded_build_root] : [],
    updated_at_ms: 1700000000000,
  });
}

/**
 * Gateway that stores what is PUT. Tests set `settingsRead` (settles a settings GET, optionally with
 * another response) and `rejectPutWith`.
 */
function createRuntimeGateway(initial: Record<keyof typeof EMPTY, string | null>) {
  const gateway: {
    settingsRead: Promise<Response | undefined>;
    rejectPutWith: string | null;
    readonly putPayloads: Record<string, unknown>[];
    oauthReads: number;
    cliReads: number;
  } = { settingsRead: Promise.resolve(undefined), rejectPutWith: null, putPayloads: [], oauthReads: 0, cliReads: 0 };
  let stored: Record<string, unknown> = initial;
  const fetchImpl: typeof fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith('/healthz')) {
      return Promise.resolve(Response.json({ status: 'alive' }));
    }
    if (url.endsWith('/diagnostics/console/runtime-settings')) {
      if (init?.method === 'PUT') {
        const body = expectRecord(
          parseJsonText(typeof init.body === 'string' ? init.body : '', 'put'),
          'put',
        );
        gateway.putPayloads.push(body);
        if (gateway.rejectPutWith !== null) {
          return Promise.resolve(
            Response.json({ code: 'INVALID_INPUT', message: gateway.rejectPutWith }, { status: 422 }),
          );
        }
        stored = body;
      }
      const override = init?.method === 'PUT' ? Promise.resolve(undefined) : gateway.settingsRead;
      return override.then((response) => response ?? settingsResponse(stored));
    }
    if (url.endsWith('/diagnostics/console/oauth-mcp-status')) {
      gateway.oauthReads += 1;
      return Promise.resolve(
        Response.json({
          protected_resource_url: 'http://127.0.0.1:7979/.well-known/oauth-protected-resource/mcp',
          authorization_server_url: 'http://127.0.0.1:7979/.well-known/oauth-authorization-server',
          mcp_endpoint_url: 'http://127.0.0.1:7979/mcp',
          oauth_enabled: stored.public_domain !== null,
          registered_clients_count: 1,
          active_tokens_count: 1,
          supported_scopes: ['mcp:read'],
          mcp_tools: ['heterarchy_list_goals'],
        }),
      );
    }
    if (url.endsWith('/diagnostics/console/cli')) {
      gateway.cliReads += 1;
      return Promise.resolve(Response.json({ detected_at_ms: 10, tools: [] }));
    }
    return Promise.resolve(Response.json({}, { status: 404 }));
  };
  const client = new GatewayClient({ baseUrl: 'http://127.0.0.1:7979', fetchImpl });
  return { gateway, client };
}

function inputValue(testId: string): string | null {
  const element = screen.getByTestId(testId);
  return element instanceof HTMLInputElement ? element.value : null;
}

function isDisabled(testId: string): boolean {
  return screen.getByTestId(testId).hasAttribute('disabled');
}

function refreshButton(): HTMLElement {
  return screen.getByRole('button', { name: '환경 설정 새로고침' });
}

/** Lets a Gateway read that already settled reach the card. */
async function flushReads(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function failedRead(): Promise<never> {
  const read = Promise.reject(new TypeError('ECONNREFUSED'));
  read.catch(() => undefined);
  return read;
}

describe('RuntimeEnvironmentSettingsCard & App integration', () => {
  it('shows local-only status, OAuth unregistered notice, and rejects an invalid domain or relative build root before saving', async () => {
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
        runtimeSettings={{
          publicDomain: null,
          effectiveGatewayOrigin: 'http://127.0.0.1:7979',
          effectiveMcpOrigin: 'http://127.0.0.1:7979',
          mcpDomainRegistered: false,
          excludedBuildRoot: null,
          effectiveExcludedBuildRoots: [],
          updatedAtMs: null,
          source: 'gateway',
        }}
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

    expect(screen.getByTestId('oauth-domain-unregistered-notice')).toBeDefined();
    expect(screen.getByTestId('runtime-domain-status-badge').dataset.registered).toBe('false');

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

  it('saves the normalized domain and picked excluded build root across Electron IPC and Gateway PUT, then refreshes OAuth MCP and CLI status', async () => {
    const user = userEvent.setup();
    const { gateway, client } = createRuntimeGateway(EMPTY);
    const bridge = createStubDesktopBridge({ pickedPath: `${BUILD_ROOT}/` });
    installDesktopBridge(bridge);
    render(<App client={client} initialCenterView="settings" />);

    await user.click(await screen.findByTestId('settings-section-runtime'));
    await user.type(await screen.findByTestId('runtime-public-domain-input'), 'mcp.example.com');
    await user.click(screen.getByTestId('pick-excluded-build-root-btn'));

    const { cliReads, oauthReads } = gateway;
    await user.click(screen.getByTestId('save-runtime-settings-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('runtime-domain-status-badge').dataset.registered).toBe('true');
      expect(screen.getByTestId('oauth-enabled-badge').getAttribute('data-ok')).toBe('true');
      expect(gateway.oauthReads).toBeGreaterThan(oauthReads);
      expect(gateway.cliReads).toBeGreaterThan(cliReads);
    });
    expect(bridge.saveRuntimeSettings).toHaveBeenCalledExactlyOnceWith({
      publicDomain: 'https://mcp.example.com',
      excludedBuildRoot: BUILD_ROOT,
    });
    expect(gateway.putPayloads).toEqual([
      {
        public_domain: 'https://mcp.example.com',
        excluded_build_root: BUILD_ROOT,
      },
    ]);
  });

  it('keeps the inputs and Save disabled until settings are loaded, and shows a 404', async () => {
    const user = userEvent.setup();
    const { gateway, client } = createRuntimeGateway(STORED);
    let finishFirstRead: (response: Response) => void = () => undefined;
    gateway.settingsRead = new Promise((resolve) => {
      finishFirstRead = resolve;
    });
    render(<App client={client} initialCenterView="settings" />);
    await user.click(await screen.findByTestId('settings-section-runtime'));
    await screen.findByTestId('runtime-environment-settings-card');
    const lockable = [
      'runtime-public-domain-input',
      'runtime-excluded-build-root-input',
      'pick-excluded-build-root-btn',
      'reset-runtime-settings-btn',
      'save-runtime-settings-btn',
    ];
    expect(lockable.filter((id) => !isDisabled(id))).toEqual([]);

    finishFirstRead(Response.json({ detail: 'Not Found' }, { status: 404 }));
    await screen.findByTestId('runtime-settings-error');
    expect(lockable.filter((id) => !isDisabled(id))).toEqual([]);

    gateway.settingsRead = Promise.resolve(undefined);
    await user.click(refreshButton());
    await waitFor(() => {
      expect(lockable.filter(isDisabled)).toEqual([]);
    });
    expect(inputValue('runtime-excluded-build-root-input')).toBe(STORED.excluded_build_root);
  });

  it('ignores Refreshes that began before a save and answer or fail after it', async () => {
    const user = userEvent.setup();
    const { gateway, client } = createRuntimeGateway(STORED);
    installDesktopBridge(createStubDesktopBridge());
    render(<App client={client} initialCenterView="settings" />);
    await user.click(await screen.findByTestId('settings-section-runtime'));
    await waitFor(() => {
      expect(inputValue('runtime-excluded-build-root-input')).toBe(STORED.excluded_build_root);
    });

    let finishRefresh: (response: Response) => void = () => undefined;
    gateway.settingsRead = new Promise((resolve) => {
      finishRefresh = resolve;
    });
    await user.click(refreshButton());
    let failRefresh: (reason: Error) => void = () => undefined;
    gateway.settingsRead = new Promise((_resolve, reject) => {
      failRefresh = reject;
    });
    await user.click(refreshButton());
    const rootInput = screen.getByTestId('runtime-excluded-build-root-input');
    await user.clear(rootInput);
    await user.type(rootInput, BUILD_ROOT);
    await user.click(screen.getByTestId('save-runtime-settings-btn'));
    await screen.findByTestId('runtime-settings-saved-notice');

    finishRefresh(settingsResponse(STORED));
    failRefresh(new TypeError('ECONNREFUSED'));
    await flushReads();
    expect(inputValue('runtime-excluded-build-root-input')).toBe(BUILD_ROOT);
    expect(screen.queryByTestId('runtime-settings-error')).toBeNull();
  });

  describe('on a stale desktop copy after a failed Gateway read', () => {
    async function renderDesktopCopy(publicDomain: string | null) {
      const user = userEvent.setup();
      const { gateway, client } = createRuntimeGateway(STORED);
      gateway.settingsRead = failedRead();
      const bridge = createStubDesktopBridge({
        initialRuntime: {
          publicDomain,
          excludedBuildRoot: BUILD_ROOT,
          effectiveGatewayUrl: 'http://127.0.0.1:7979',
        },
      });
      installDesktopBridge(bridge);
      render(<App client={client} initialCenterView="settings" />);
      await user.click(await screen.findByTestId('settings-section-runtime'));
      await waitFor(() => {
        expect(inputValue('runtime-excluded-build-root-input')).toBe(BUILD_ROOT);
      });
      return { user, gateway, bridge, saveButton: screen.getByTestId('save-runtime-settings-btn') };
    }

    it('has nothing to save while an empty copy is untouched, and saves a typed domain with the stored path', async () => {
      const { user, gateway, bridge, saveButton } = await renderDesktopCopy(null);
      expect(isDisabled('runtime-excluded-build-root-input')).toBe(true);
      expect(isDisabled('pick-excluded-build-root-btn')).toBe(true);
      expect(isDisabled('save-runtime-settings-btn')).toBe(true);
      const domainInput = screen.getByTestId('runtime-public-domain-input');
      await user.type(domainInput, ' ');
      expect(isDisabled('save-runtime-settings-btn')).toBe(true);

      await user.type(domainInput, 'typed.example.com');
      await user.click(saveButton);
      await waitFor(() => {
        expect(isDisabled('save-runtime-settings-btn')).toBe(false);
      });
      expect(screen.getByTestId('runtime-settings-error')).toBeDefined();
      // The desktop save comes first, so it happened although the stored read failed.
      expect(bridge.saveRuntimeSettings).toHaveBeenCalledExactlyOnceWith({
        publicDomain: 'https://typed.example.com',
        excludedBuildRoot: BUILD_ROOT,
      });
      expect(gateway.putPayloads).toEqual([]);
      await user.click(refreshButton());
      await flushReads();
      expect(inputValue('runtime-public-domain-input')).toBe('https://typed.example.com');

      gateway.settingsRead = Promise.resolve(undefined);
      await user.click(saveButton);
      await waitFor(() => {
        expect(gateway.putPayloads).toEqual([
          { ...STORED, public_domain: 'https://typed.example.com' },
        ]);
        expect(inputValue('runtime-excluded-build-root-input')).toBe(STORED.excluded_build_root);
      });
    });

    it('has nothing to save while a shown domain is untouched, and a deliberate reset clears only the domain', async () => {
      const { user, gateway, saveButton } = await renderDesktopCopy('https://remote.example.com');
      expect(isDisabled('save-runtime-settings-btn')).toBe(true);

      gateway.settingsRead = Promise.resolve(undefined);
      await user.click(screen.getByTestId('reset-runtime-settings-btn'));
      expect(inputValue('runtime-excluded-build-root-input')).toBe(BUILD_ROOT);
      await user.click(saveButton);
      await waitFor(() => {
        expect(gateway.putPayloads).toEqual([{ ...STORED, public_domain: null }]);
      });
    });
  });

  it('keeps the typed domain through a rejected save and a failed Refresh, and sends it on the next save', async () => {
    const user = userEvent.setup();
    const { gateway, client } = createRuntimeGateway(EMPTY);
    gateway.rejectPutWith = 'rejected by the Gateway';
    installDesktopBridge(createStubDesktopBridge());
    render(<App client={client} initialCenterView="settings" />);
    await user.click(await screen.findByTestId('settings-section-runtime'));
    await waitFor(() => {
      expect(isDisabled('save-runtime-settings-btn')).toBe(false);
    });

    await user.type(screen.getByTestId('runtime-public-domain-input'), 'typed.example.com');
    await user.click(screen.getByTestId('save-runtime-settings-btn'));
    expect((await screen.findByTestId('runtime-settings-error')).textContent).toContain(
      gateway.rejectPutWith,
    );

    gateway.settingsRead = failedRead();
    await user.click(refreshButton());
    await waitFor(() => {
      expect(screen.getByTestId('runtime-settings-error').textContent).toContain('ECONNREFUSED');
    });
    expect(inputValue('runtime-public-domain-input')).toBe('https://typed.example.com');
    expect(isDisabled('runtime-excluded-build-root-input')).toBe(false);

    gateway.rejectPutWith = null;
    await user.click(screen.getByTestId('save-runtime-settings-btn'));
    await screen.findByTestId('runtime-settings-saved-notice');
    expect(gateway.putPayloads.at(-1)).toEqual({
      ...EMPTY,
      public_domain: 'https://typed.example.com',
    });
  });
});
