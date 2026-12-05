import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  DesktopAppInfo,
  HeterarchyDesktopBridge,
  TerminalCapabilityStatus,
} from '../../src/shared/ipc';
import {
  useConsoleRuntimeSettings,
  type ConsoleRuntimeSettingsResponse,
  type RuntimeSettingsClientContract,
  type UpdateConsoleRuntimeSettingsRequest,
} from '../../src/renderer/api/runtimeSettingsHelpers';

afterEach(() => {
  cleanup();
});

const SAMPLE_REQUEST: UpdateConsoleRuntimeSettingsRequest = {
  publicDomain: 'https://mcp.example.com',
  excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
};

const GATEWAY_RESPONSE: ConsoleRuntimeSettingsResponse = {
  publicDomain: 'https://mcp.example.com',
  effectiveGatewayOrigin: 'http://127.0.0.1:7979',
  effectiveMcpOrigin: 'https://mcp.example.com',
  mcpDomainRegistered: true,
  excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
  effectiveExcludedBuildRoots: ['/Volumes/ExternalSSD/RustBuild'],
  updatedAtMs: 1_796_000_000_000,
};

function makeDesktopBridge(
  saveRuntimeSettings: NonNullable<HeterarchyDesktopBridge['saveRuntimeSettings']>,
): HeterarchyDesktopBridge {
  const appInfo: DesktopAppInfo = {
    appName: 'Heterarchy',
    appVersion: '0.1.0',
    electronVersion: '45.3.4',
    platform: 'darwin',
    gatewayUrl: 'http://127.0.0.1:7979',
    sandboxed: true,
    contextIsolated: true,
    nodeIntegration: false,
  };
  return {
    pickDirectory: vi.fn(() => Promise.resolve(null)),
    getAppInfo: vi.fn(() => Promise.resolve(appInfo)),
    getTerminalCapability: vi.fn((): Promise<TerminalCapabilityStatus> =>
      Promise.resolve({
        available: false,
        mode: 'status-only',
        defaultShell: '/bin/zsh',
        reason: 'stub',
      }),
    ),
    closeWindow: vi.fn(() => Promise.resolve()),
    saveRuntimeSettings,
  };
}

describe('Round 19 runtimeSettingsHelpers applyDesktopSave missing-IPC-handler fallback', () => {
  it('falls back cleanly to Gateway updateRuntimeSettings when Electron IPC reports No handler registered', async () => {
    const bridgeSave = vi.fn(() =>
      Promise.reject(
        new Error(
          "Error invoking remote method 'heterarchy:save-runtime-settings': Error: No handler registered for 'heterarchy:save-runtime-settings'",
        ),
      ),
    );
    const updateRuntimeSettings = vi.fn(() => Promise.resolve(GATEWAY_RESPONSE));
    const onAfterSave = vi.fn(() => Promise.resolve());
    const client: RuntimeSettingsClientContract = {
      baseUrl: 'http://127.0.0.1:7979',
      displayUrl: 'http://127.0.0.1:7979',
      updateRuntimeSettings,
    };

    const { result } = renderHook(() =>
      useConsoleRuntimeSettings({
        client,
        injectedClient: client,
        skipInitialFetch: true,
        desktopBridge: makeDesktopBridge(bridgeSave),
        appInfo: null,
        setAppInfo: vi.fn(),
        createGatewayClient: () => client,
        setClient: vi.fn(),
        onAfterSave,
      }),
    );

    await act(async () => {
      await result.current.save(SAMPLE_REQUEST);
    });

    expect(bridgeSave).toHaveBeenCalledWith(SAMPLE_REQUEST);
    expect(updateRuntimeSettings).toHaveBeenCalledWith(SAMPLE_REQUEST);
    expect(onAfterSave).toHaveBeenCalledWith(client);
    expect(result.current.settings).toEqual(GATEWAY_RESPONSE);
    expect(result.current.error).toBeNull();
  });

  it('rethrows non-missing-handler errors from desktop saveRuntimeSettings without calling Gateway', async () => {
    const bridgeSave = vi.fn(() =>
      Promise.reject(new Error('EACCES: cannot persist desktop runtime settings')),
    );
    const updateRuntimeSettings = vi.fn(() => Promise.resolve(GATEWAY_RESPONSE));
    const onAfterSave = vi.fn(() => Promise.resolve());
    const client: RuntimeSettingsClientContract = {
      baseUrl: 'http://127.0.0.1:7979',
      displayUrl: 'http://127.0.0.1:7979',
      updateRuntimeSettings,
    };

    const { result } = renderHook(() =>
      useConsoleRuntimeSettings({
        client,
        injectedClient: client,
        skipInitialFetch: true,
        desktopBridge: makeDesktopBridge(bridgeSave),
        appInfo: null,
        setAppInfo: vi.fn(),
        createGatewayClient: () => client,
        setClient: vi.fn(),
        onAfterSave,
      }),
    );

    let caught: unknown;
    await act(async () => {
      try {
        await result.current.save(SAMPLE_REQUEST);
      } catch (err: unknown) {
        caught = err;
      }
    });

    expect(caught).toBeInstanceOf(Error);
    expect(caught instanceof Error ? caught.message : '').toContain('EACCES');
    expect(updateRuntimeSettings).not.toHaveBeenCalled();
    expect(onAfterSave).not.toHaveBeenCalled();
    expect(result.current.error).toContain('EACCES');
  });

  it('fails closed when IPC handler is missing and Gateway updateRuntimeSettings is unavailable', async () => {
    const bridgeSave = vi.fn(() =>
      Promise.reject(
        new Error("Error: No handler registered for 'heterarchy:save-runtime-settings'"),
      ),
    );
    const onAfterSave = vi.fn(() => Promise.resolve());
    const client: RuntimeSettingsClientContract = {
      baseUrl: 'http://127.0.0.1:7979',
      displayUrl: 'http://127.0.0.1:7979',
    };

    const { result } = renderHook(() =>
      useConsoleRuntimeSettings({
        client,
        injectedClient: client,
        skipInitialFetch: true,
        desktopBridge: makeDesktopBridge(bridgeSave),
        appInfo: null,
        setAppInfo: vi.fn(),
        createGatewayClient: () => client,
        setClient: vi.fn(),
        onAfterSave,
      }),
    );

    let caught: unknown;
    await act(async () => {
      try {
        await result.current.save(SAMPLE_REQUEST);
      } catch (err: unknown) {
        caught = err;
      }
    });

    expect(caught).toBeInstanceOf(Error);
    expect(caught instanceof Error ? caught.message : '').toContain('No handler registered');
    expect(onAfterSave).not.toHaveBeenCalled();
    expect(result.current.error).toContain('No handler registered');
  });
});
