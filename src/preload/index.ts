/**
 * Sandboxed Electron preload bridge.
 *
 * Exposes only a narrow, explicitly typed `window.heterarchyDesktop` surface via
 * `contextBridge`, never raw `ipcRenderer` or Node.js primitives.
 */

import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { LOCAL_MODULE_CHANNELS, decodeLocalModuleId, decodeLocalModuleRestartResult, decodeLocalModuleStatuses } from '../shared/localModules';
import {
  expectBoolean,
  expectNonEmptyString,
  expectRecord,
  expectString,
  requireField,
  WireDecodeError,
} from '../shared/decode';
import {
  decodeDesktopNotificationRequest,
  decodeDesktopRuntimeSettings,
  decodeDesktopRuntimeSettingsInput,
  DESKTOP_IPC_CHANNELS,
  type DesktopAppInfo,
  type DesktopNotificationRequest,
  type DesktopRuntimeSettings,
  type DesktopRuntimeSettingsInput,
  type HeterarchyDesktopBridge,
  type TerminalCapabilityStatus,
} from '../shared/ipc';

const LOOPBACK_PROXY_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

function decodeOptionalGatewayProxyUrl(rec: Record<string, unknown>): string | undefined {
  if (!Object.hasOwn(rec, 'gatewayProxyUrl') || rec.gatewayProxyUrl === undefined) {
    return undefined;
  }
  const raw = expectNonEmptyString(rec.gatewayProxyUrl, 'ipc.getAppInfo.gatewayProxyUrl').trim();
  if (raw.length === 0) {
    throw new WireDecodeError('ipc.getAppInfo.gatewayProxyUrl', 'expected non-empty loopback URL');
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new WireDecodeError('ipc.getAppInfo.gatewayProxyUrl', 'invalid bridge URL');
  }
  if (parsed.protocol !== 'http:' || !LOOPBACK_PROXY_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new WireDecodeError(
      'ipc.getAppInfo.gatewayProxyUrl',
      'expected loopback http://127.0.0.1:<port>/... URL',
    );
  }
  return raw;
}

export function decodeDesktopAppInfo(value: unknown): DesktopAppInfo {
  const rec = expectRecord(value, 'ipc.getAppInfo');
  const sandboxed = expectBoolean(requireField(rec, 'sandboxed', 'ipc.getAppInfo'), 'ipc.getAppInfo.sandboxed');
  const contextIsolated = expectBoolean(
    requireField(rec, 'contextIsolated', 'ipc.getAppInfo'),
    'ipc.getAppInfo.contextIsolated',
  );
  const nodeIntegration = expectBoolean(
    requireField(rec, 'nodeIntegration', 'ipc.getAppInfo'),
    'ipc.getAppInfo.nodeIntegration',
  );
  if (!sandboxed || !contextIsolated || nodeIntegration) {
    throw new WireDecodeError('ipc.getAppInfo', 'security invariant flags must remain hardened');
  }
  const gatewayProxyUrl = decodeOptionalGatewayProxyUrl(rec);
  return {
    appName: expectNonEmptyString(requireField(rec, 'appName', 'ipc.getAppInfo'), 'ipc.getAppInfo.appName'),
    appVersion: expectNonEmptyString(
      requireField(rec, 'appVersion', 'ipc.getAppInfo'),
      'ipc.getAppInfo.appVersion',
    ),
    electronVersion: expectNonEmptyString(
      requireField(rec, 'electronVersion', 'ipc.getAppInfo'),
      'ipc.getAppInfo.electronVersion',
    ),
    platform: expectNonEmptyString(
      requireField(rec, 'platform', 'ipc.getAppInfo'),
      'ipc.getAppInfo.platform',
    ),
    gatewayUrl: expectNonEmptyString(
      requireField(rec, 'gatewayUrl', 'ipc.getAppInfo'),
      'ipc.getAppInfo.gatewayUrl',
    ),
    ...(gatewayProxyUrl !== undefined ? { gatewayProxyUrl } : {}),
    sandboxed: true,
    contextIsolated: true,
    nodeIntegration: false,
  };
}

function decodeTerminalCapabilityStatus(value: unknown): TerminalCapabilityStatus {
  const rec = expectRecord(value, 'ipc.getTerminalCapability');
  const available = expectBoolean(
    requireField(rec, 'available', 'ipc.getTerminalCapability'),
    'ipc.getTerminalCapability.available',
  );
  const mode = expectString(
    requireField(rec, 'mode', 'ipc.getTerminalCapability'),
    'ipc.getTerminalCapability.mode',
  );
  if (available || mode !== 'status-only') {
    throw new WireDecodeError('ipc.getTerminalCapability', 'unsupported capability mode');
  }
  return {
    available: false,
    mode: 'status-only',
    defaultShell: expectNonEmptyString(
      requireField(rec, 'defaultShell', 'ipc.getTerminalCapability'),
      'ipc.getTerminalCapability.defaultShell',
    ),
    reason: expectNonEmptyString(
      requireField(rec, 'reason', 'ipc.getTerminalCapability'),
      'ipc.getTerminalCapability.reason',
    ),
  };
}

const desktopBridge: HeterarchyDesktopBridge = {
  getLocalModules: async () => {
    const result: unknown = await ipcRenderer.invoke(LOCAL_MODULE_CHANNELS.STATUS);
    return decodeLocalModuleStatuses(result);
  },
  restartLocalModule: async (module) => {
    const result: unknown = await ipcRenderer.invoke(LOCAL_MODULE_CHANNELS.RESTART, decodeLocalModuleId(module));
    return decodeLocalModuleRestartResult(result);
  },
  pickDirectory: async (): Promise<string | null> => {
    const result: unknown = await ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.PICK_DIRECTORY);
    if (result === null) {
      return null;
    }
    if (typeof result === 'string' && result.length > 0) {
      return result;
    }
    throw new WireDecodeError('ipc.pickDirectory', 'expected non-empty string or null');
  },
  pathForDroppedFile: (file: File): string => webUtils.getPathForFile(file),
  getAppInfo: async (): Promise<DesktopAppInfo> => {
    const result: unknown = await ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.GET_APP_INFO);
    return decodeDesktopAppInfo(result);
  },
  getTerminalCapability: async (): Promise<TerminalCapabilityStatus> => {
    const result: unknown = await ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.GET_TERMINAL_CAPABILITY);
    return decodeTerminalCapabilityStatus(result);
  },
  closeWindow: async (): Promise<void> => {
    await ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.WINDOW_CLOSE);
  },
  sendNotification: async (request: DesktopNotificationRequest): Promise<boolean> => {
    const validated = decodeDesktopNotificationRequest(request);
    const result: unknown = await ipcRenderer.invoke(
      DESKTOP_IPC_CHANNELS.SEND_NOTIFICATION,
      validated,
    );
    return expectBoolean(result, 'ipc.sendNotification');
  },
  getRuntimeSettings: async (): Promise<DesktopRuntimeSettings> => {
    const result: unknown = await ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.GET_RUNTIME_SETTINGS);
    return decodeDesktopRuntimeSettings(result);
  },
  saveRuntimeSettings: async (
    input: DesktopRuntimeSettingsInput,
  ): Promise<DesktopRuntimeSettings> => {
    const validated = decodeDesktopRuntimeSettingsInput(input);
    const result: unknown = await ipcRenderer.invoke(
      DESKTOP_IPC_CHANNELS.SAVE_RUNTIME_SETTINGS,
      validated,
    );
    return decodeDesktopRuntimeSettings(result);
  },
};

contextBridge.exposeInMainWorld('heterarchyDesktop', desktopBridge);
