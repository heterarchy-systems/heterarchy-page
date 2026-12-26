import { vi } from 'vitest';
import type {
  DesktopAppInfo,
  DesktopRuntimeSettings,
  DesktopRuntimeSettingsInput,
  HeterarchyDesktopBridge,
  TerminalCapabilityStatus,
} from '../../src/shared/ipc';
import type { LocalModuleId } from '../../src/shared/localModules';

export interface StubDesktopBridgeOptions {
  readonly appInfo?: Partial<DesktopAppInfo>;
  readonly terminalCapability?: Partial<TerminalCapabilityStatus>;
  readonly pickedPath?: string | null;
  readonly initialRuntime?: DesktopRuntimeSettings;
  readonly overrides?: Partial<HeterarchyDesktopBridge>;
}

export function createStubDesktopBridge(
  options: StubDesktopBridgeOptions = {},
): HeterarchyDesktopBridge {
  const runtime: DesktopRuntimeSettings = options.initialRuntime ?? {
    publicDomain: null,
    excludedBuildRoot: null,
    effectiveGatewayUrl: options.appInfo?.gatewayUrl ?? 'http://127.0.0.1:7979',
  };
  const appInfo: DesktopAppInfo = {
    appName: 'Heterarchy',
    appVersion: '0.1.0',
    electronVersion: '45.3.4',
    platform: 'darwin',
    gatewayUrl: runtime.effectiveGatewayUrl,
    sandboxed: true,
    contextIsolated: true,
    nodeIntegration: false,
    ...options.appInfo,
  };
  const terminalCapability: TerminalCapabilityStatus = {
    available: false,
    mode: 'status-only',
    defaultShell: '/bin/zsh',
    reason: 'stub',
    ...options.terminalCapability,
  };
  return {
    getLocalModules: vi.fn(() => Promise.resolve([])),
    restartLocalModule: vi.fn((module: LocalModuleId) =>
      Promise.resolve({ module, outcome: 'restarted' as const, message: 'restarted' }),
    ),
    pickDirectory: vi.fn(() =>
      Promise.resolve(options.pickedPath !== undefined ? options.pickedPath : null),
    ),
    pathForDroppedFile: vi.fn(() => ''),
    getAppInfo: vi.fn(() => Promise.resolve(appInfo)),
    getTerminalCapability: vi.fn(() => Promise.resolve(terminalCapability)),
    closeWindow: vi.fn(() => Promise.resolve()),
    sendNotification: vi.fn(() => Promise.resolve(true)),
    getRuntimeSettings: vi.fn(() => Promise.resolve(runtime)),
    saveRuntimeSettings: vi.fn((input: DesktopRuntimeSettingsInput) =>
      Promise.resolve({
        publicDomain: input.publicDomain,
        excludedBuildRoot: input.excludedBuildRoot,
        effectiveGatewayUrl: input.publicDomain ?? 'http://127.0.0.1:7979',
      }),
    ),
    ...options.overrides,
  };
}

/** Installs the bridge where the preload script exposes it; `tests/setup/i18n.ts` removes it after each test. */
export function installDesktopBridge(bridge: HeterarchyDesktopBridge): void {
  Object.defineProperty(window, 'heterarchyDesktop', { configurable: true, value: bridge });
}
