import { act, renderHook, waitFor } from '@testing-library/react';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  loadDesktopRuntimeSettings,
  normalizeExcludedBuildRoot,
  normalizePublicDomain,
  resolveDesktopRuntimeSettingsPath,
  saveDesktopRuntimeSettings,
} from '../../src/main/desktopRuntimeSettings';
import {
  decodeConsoleRuntimeSettingsResponse,
  useConsoleRuntimeSettings,
  type ConsoleRuntimeSettingsResponse,
  type RuntimeSettingsClientContract,
} from '../../src/renderer/api/runtimeSettingsHelpers';
import { WireDecodeError } from '../../src/shared/decode';
import {
  decodeDesktopRuntimeSettingsInput,
  type HeterarchyDesktopBridge,
} from '../../src/shared/ipc';
import { createStubDesktopBridge } from '../helpers/desktopBridgeStub';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'heterarchy-desktop-settings-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  delete process.env.HETERARCHY_DESKTOP_SETTINGS_PATH;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('desktopRuntimeSettings validation and persistence', () => {
  it('normalizes HTTPS publicDomain and rejects loopback, non-HTTPS, credentials, query/hash, and subpaths', () => {
    expect(normalizePublicDomain(null)).toBeNull();
    expect(normalizePublicDomain('')).toBeNull();
    expect(normalizePublicDomain('   ')).toBeNull();
    expect(normalizePublicDomain('mcp.example.com')).toBe('https://mcp.example.com');
    expect(normalizePublicDomain('https://MCP.Example.com/')).toBe('https://mcp.example.com');
    expect(normalizePublicDomain('https://gateway.example.com:8443/')).toBe(
      'https://gateway.example.com:8443',
    );

    expect(() => normalizePublicDomain('http://gateway.example.com')).toThrow(/HTTPS/i);
    expect(() => normalizePublicDomain('https://127.0.0.1:7979')).toThrow(/loopback/i);
    expect(() => normalizePublicDomain('localhost')).toThrow(/loopback/i);
    expect(() => normalizePublicDomain('https://[::1]')).toThrow(/loopback/i);
    expect(() => normalizePublicDomain('https://user:secret@gateway.example.com')).toThrow(
      /credentials/i,
    );
    expect(() => normalizePublicDomain('https://gateway.example.com?token=1')).toThrow(
      /query|hash/i,
    );
    expect(() => normalizePublicDomain('https://gateway.example.com#frag')).toThrow(
      /query|hash/i,
    );
    expect(() => normalizePublicDomain('https://gateway.example.com/v1')).toThrow(/path/i);
    expect(() => normalizePublicDomain('https://gateway.example.com\0')).toThrow(/NUL/i);
  });

  it('normalizes excludedBuildRoot without trailing slash and rejects root, relative, traversal, and NUL paths', () => {
    expect(normalizeExcludedBuildRoot(null)).toBeNull();
    expect(normalizeExcludedBuildRoot('   ')).toBeNull();
    expect(normalizeExcludedBuildRoot('/Volumes/ExternalSSD/RustBuild/')).toBe(
      '/Volumes/ExternalSSD/RustBuild',
    );

    expect(() => normalizeExcludedBuildRoot('/')).toThrow(/must not be "\/"/i);
    expect(() => normalizeExcludedBuildRoot('///')).toThrow(/must not be "\/"/i);
    expect(() => normalizeExcludedBuildRoot('Volumes/ExternalSSD')).toThrow(/absolute path/i);
    expect(() => normalizeExcludedBuildRoot('/Volumes/./RustBuild')).toThrow(/segments/i);
    expect(() => normalizeExcludedBuildRoot('/Volumes/../RustBuild')).toThrow(/segments/i);
    expect(() => normalizeExcludedBuildRoot('/Volumes//RustBuild')).toThrow(/segments/i);
    expect(() => normalizeExcludedBuildRoot('/Volumes/Rust\0Build')).toThrow(/NUL/i);
  });

  it('persists desktop-settings.json via HETERARCHY_DESKTOP_SETTINGS_PATH with 0o600/0o700 permissions and recovers safely from corrupt files', () => {
    const root = makeTempDir();
    const customSettingsPath = join(root, 'runtime', 'state', 'desktop-settings.json');
    process.env.HETERARCHY_DESKTOP_SETTINGS_PATH = customSettingsPath;

    expect(resolveDesktopRuntimeSettingsPath()).toBe(customSettingsPath);
    expect(loadDesktopRuntimeSettings()).toEqual({
      publicDomain: null,
      excludedBuildRoot: null,
    });

    const saved = saveDesktopRuntimeSettings({
      publicDomain: 'gateway.example.com/',
      excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild/',
    });
    expect(saved).toEqual({
      publicDomain: 'https://gateway.example.com',
      excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
    });
    expect(loadDesktopRuntimeSettings()).toEqual(saved);

    if (process.platform !== 'win32') {
      const fileMode = statSync(customSettingsPath).mode & 0o777;
      const dirMode = statSync(dirname(customSettingsPath)).mode & 0o777;
      expect(fileMode).toBe(0o600);
      expect(dirMode).toBe(0o700);
    }

    mkdirSync(dirname(customSettingsPath), { recursive: true });
    writeFileSync(customSettingsPath, '{not-valid-json', 'utf-8');
    expect(loadDesktopRuntimeSettings()).toEqual({
      publicDomain: null,
      excludedBuildRoot: null,
    });
  });

  it('rejects IPC input with a wrong type and a Gateway response without a required key', () => {
    expect(() =>
      decodeDesktopRuntimeSettingsInput({ publicDomain: 123, excludedBuildRoot: null }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeConsoleRuntimeSettingsResponse({
        public_domain: null,
        effective_gateway_origin: 'http://127.0.0.1:7979',
        effective_mcp_origin: 'http://127.0.0.1:7979',
        mcp_domain_registered: false,
        effective_excluded_build_roots: [],
        updated_at_ms: 1700000000000,
      }),
    ).toThrow(/excluded_build_root/);
  });

  it('falls back to Gateway only on missing IPC handler and fails closed otherwise', async () => {
    const req = { publicDomain: 'https://mcp.example.com', excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild' };
    const gwResp: ConsoleRuntimeSettingsResponse = {
      publicDomain: 'https://mcp.example.com',
      effectiveGatewayOrigin: 'http://127.0.0.1:7979',
      effectiveMcpOrigin: 'https://mcp.example.com',
      mcpDomainRegistered: true,
      excludedBuildRoot: '/Volumes/ExternalSSD/RustBuild',
      effectiveExcludedBuildRoots: ['/Volumes/ExternalSSD/RustBuild'],
      updatedAtMs: 1_796_000_000_000,
    };
    const mkBridge = (saveRuntimeSettings: HeterarchyDesktopBridge['saveRuntimeSettings']): HeterarchyDesktopBridge =>
      createStubDesktopBridge({
        appInfo: { appName: 'H', appVersion: '0.1', electronVersion: '45' },
        overrides: { saveRuntimeSettings },
      });
    const getRuntimeSettings = vi.fn(() => Promise.resolve(gwResp));
    const updateRuntimeSettings = vi.fn(() => Promise.resolve(gwResp));
    const onAfterSave = vi.fn(() => Promise.resolve());
    const client: RuntimeSettingsClientContract = {
      baseUrl: 'http://127.0.0.1:7979',
      displayUrl: 'http://127.0.0.1:7979',
      getRuntimeSettings,
      updateRuntimeSettings,
    };

    const missing = renderHook(() => useConsoleRuntimeSettings({ client, injectedClient: client, desktopBridge: mkBridge(() => Promise.reject(new Error("No handler registered for 'heterarchy:save-runtime-settings'"))), appInfo: null, setAppInfo: vi.fn(), createGatewayClient: () => client, setClient: vi.fn(), onAfterSave }));
    await act(async () => { await missing.result.current.save(req); });
    expect(updateRuntimeSettings).toHaveBeenCalledWith(req);
    expect(missing.result.current.settings).toEqual({ ...gwResp, source: 'gateway' });

    updateRuntimeSettings.mockClear();
    const denied = renderHook(() => useConsoleRuntimeSettings({ client, injectedClient: client, desktopBridge: mkBridge(() => Promise.reject(new Error('EACCES: denied'))), appInfo: null, setAppInfo: vi.fn(), createGatewayClient: () => client, setClient: vi.fn(), onAfterSave }));
    await expect(act(async () => { await denied.result.current.save(req); })).rejects.toThrow('EACCES');
    expect(updateRuntimeSettings).not.toHaveBeenCalled();

    const failingGw: RuntimeSettingsClientContract = {
      baseUrl: 'http://127.0.0.1:7979',
      displayUrl: 'http://127.0.0.1:7979',
      getRuntimeSettings: vi.fn(() => Promise.reject(new Error('Gateway unreachable'))),
      updateRuntimeSettings: vi.fn(() => Promise.reject(new Error('Gateway unreachable'))),
    };
    const closed = renderHook(() => useConsoleRuntimeSettings({ client: failingGw, injectedClient: failingGw, desktopBridge: mkBridge(() => Promise.reject(new Error("No handler registered for 'heterarchy:save-runtime-settings'"))), appInfo: null, setAppInfo: vi.fn(), createGatewayClient: () => failingGw, setClient: vi.fn(), onAfterSave }));
    await expect(act(async () => { await closed.result.current.save(req); })).rejects.toThrow('Gateway unreachable');
  });

  it('keeps the pre-save settings when a save that switched the Gateway fails, whatever the new Gateway load answers', async () => {
    const response = (publicDomain: string): ConsoleRuntimeSettingsResponse => ({
      publicDomain,
      effectiveGatewayOrigin: publicDomain,
      effectiveMcpOrigin: publicDomain,
      mcpDomainRegistered: true,
      excludedBuildRoot: null,
      effectiveExcludedBuildRoots: [],
      updatedAtMs: null,
    });
    const first: RuntimeSettingsClientContract = {
      baseUrl: 'https://first.example.com',
      displayUrl: 'https://first.example.com',
      getRuntimeSettings: () => Promise.resolve(response('https://first.example.com')),
      updateRuntimeSettings: vi.fn(),
    };
    let rejectPut: (reason: Error) => void = () => undefined;
    const second = {
      baseUrl: 'https://second.example.com',
      displayUrl: 'https://second.example.com',
      getRuntimeSettings: vi.fn(() => Promise.resolve(response('https://stored.example.com'))),
      updateRuntimeSettings: () =>
        new Promise<ConsoleRuntimeSettingsResponse>((_resolve, reject) => {
          rejectPut = reject;
        }),
    };
    const { result } = renderHook(() => {
      const [client, setClient] = useState<RuntimeSettingsClientContract>(first);
      return useConsoleRuntimeSettings({
        client,
        injectedClient: undefined,
        desktopBridge: createStubDesktopBridge(),
        appInfo: null,
        setAppInfo: vi.fn(),
        createGatewayClient: () => second,
        setClient,
        onAfterSave: () => Promise.resolve(),
      });
    });
    await waitFor(() => {
      expect(result.current.settings?.publicDomain).toBe('https://first.example.com');
    });

    let saving: Promise<void> = Promise.resolve();
    act(() => {
      saving = result.current.save({
        publicDomain: 'https://second.example.com',
        excludedBuildRoot: null,
      });
      saving.catch(() => undefined);
    });
    await waitFor(() => {
      expect(second.getRuntimeSettings).toHaveBeenCalledOnce();
    });
    await act(async () => {
      rejectPut(new Error('rejected by the new Gateway'));
      await saving.catch(() => undefined);
    });
    expect(result.current.settings?.publicDomain).toBe('https://first.example.com');
    expect(result.current.error).toBe('rejected by the new Gateway');
  });
});
