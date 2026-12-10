import {
  expectNonEmptyString,
  expectNullable,
  expectRecord,
  expectString,
  requireField,
  WireDecodeError,
} from './decode';
import type { LocalModuleId, LocalModuleRestartResult, LocalModuleStatus } from './localModules';

/**
 * Typed IPC channel names and preload bridge contract shared across Electron main,
 * preload, and renderer processes.
 */
export const DEFAULT_GATEWAY_URL = 'http://127.0.0.1:7979';

export const DESKTOP_NOTIFICATION_TITLE_MAX_CHARS = 120;
export const DESKTOP_NOTIFICATION_BODY_MAX_CHARS = 400;

export const DESKTOP_IPC_CHANNELS = {
  PICK_DIRECTORY: 'heterarchy:pick-directory',
  GET_APP_INFO: 'heterarchy:get-app-info',
  GET_TERMINAL_CAPABILITY: 'heterarchy:get-terminal-capability',
  WINDOW_CLOSE: 'heterarchy:window-close',
  SEND_NOTIFICATION: 'heterarchy:send-notification',
  GET_RUNTIME_SETTINGS: 'heterarchy:get-runtime-settings',
  SAVE_RUNTIME_SETTINGS: 'heterarchy:save-runtime-settings',
} as const;

export interface DesktopRuntimeSettingsInput {
  readonly publicDomain: string | null;
  readonly excludedBuildRoot: string | null;
}

export interface DesktopRuntimeSettings {
  readonly publicDomain: string | null;
  readonly excludedBuildRoot: string | null;
  readonly effectiveGatewayUrl: string;
}

export function decodeDesktopRuntimeSettingsInput(value: unknown): DesktopRuntimeSettingsInput {
  const rec = expectRecord(value, 'ipc.saveRuntimeSettings');
  return {
    publicDomain: expectNullable(
      requireField(rec, 'publicDomain', 'ipc.saveRuntimeSettings'),
      'ipc.saveRuntimeSettings.publicDomain',
      expectString,
    ),
    excludedBuildRoot: expectNullable(
      requireField(rec, 'excludedBuildRoot', 'ipc.saveRuntimeSettings'),
      'ipc.saveRuntimeSettings.excludedBuildRoot',
      expectString,
    ),
  };
}

export function decodeDesktopRuntimeSettings(value: unknown): DesktopRuntimeSettings {
  const rec = expectRecord(value, 'ipc.runtimeSettings');
  return {
    publicDomain: expectNullable(
      requireField(rec, 'publicDomain', 'ipc.runtimeSettings'),
      'ipc.runtimeSettings.publicDomain',
      expectNonEmptyString,
    ),
    excludedBuildRoot: expectNullable(
      requireField(rec, 'excludedBuildRoot', 'ipc.runtimeSettings'),
      'ipc.runtimeSettings.excludedBuildRoot',
      expectNonEmptyString,
    ),
    effectiveGatewayUrl: expectNonEmptyString(
      requireField(rec, 'effectiveGatewayUrl', 'ipc.runtimeSettings'),
      'ipc.runtimeSettings.effectiveGatewayUrl',
    ),
  };
}

export interface DesktopNotificationRequest {
  readonly title: string;
  readonly body: string;
  readonly dedupeKey?: string | undefined;
}

export interface DesktopNotificationTransport {
  readonly isSupported: () => boolean;
  readonly show: (request: DesktopNotificationRequest, onClick: () => void) => void;
}

const DESKTOP_NOTIFICATION_DEDUPE_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_DESKTOP_NOTIFICATION_DEDUPE_KEYS = 1_024;
const deliveredDesktopNotificationKeys = new Map<string, number>();

export function decodeDesktopNotificationRequest(value: unknown): DesktopNotificationRequest {
  const rec = expectRecord(value, 'ipc.sendNotification');
  const rawTitle = expectNonEmptyString(
    requireField(rec, 'title', 'ipc.sendNotification'),
    'ipc.sendNotification.title',
  );
  const rawBody = expectNonEmptyString(
    requireField(rec, 'body', 'ipc.sendNotification'),
    'ipc.sendNotification.body',
  );
  const title = rawTitle.trim();
  const body = rawBody.trim();
  const rawDedupeKey = rec.dedupeKey;
  const dedupeKey =
    rawDedupeKey === undefined
      ? undefined
      : expectNonEmptyString(rawDedupeKey, 'ipc.sendNotification.dedupeKey').trim();
  if (dedupeKey !== undefined && dedupeKey.length === 0) {
    throw new WireDecodeError('ipc.sendNotification.dedupeKey', 'expected a non-empty string');
  }
  if (title.length === 0 || title.length > DESKTOP_NOTIFICATION_TITLE_MAX_CHARS) {
    throw new WireDecodeError(
      'ipc.sendNotification.title',
      `expected non-empty string <= ${String(DESKTOP_NOTIFICATION_TITLE_MAX_CHARS)} chars`,
    );
  }
  if (body.length === 0 || body.length > DESKTOP_NOTIFICATION_BODY_MAX_CHARS) {
    throw new WireDecodeError(
      'ipc.sendNotification.body',
      `expected non-empty string <= ${String(DESKTOP_NOTIFICATION_BODY_MAX_CHARS)} chars`,
    );
  }
  if (title.includes('\0') || body.includes('\0')) {
    throw new WireDecodeError('ipc.sendNotification', 'NUL bytes are prohibited');
  }
  return { title, body, ...(dedupeKey !== undefined ? { dedupeKey } : {}) };
}

function pruneDeliveredDesktopNotificationKeys(nowMs: number): void {
  for (const [key, deliveredAtMs] of deliveredDesktopNotificationKeys) {
    if (nowMs - deliveredAtMs > DESKTOP_NOTIFICATION_DEDUPE_TTL_MS) {
      deliveredDesktopNotificationKeys.delete(key);
    }
  }
  while (deliveredDesktopNotificationKeys.size > MAX_DESKTOP_NOTIFICATION_DEDUPE_KEYS) {
    const oldestKey = deliveredDesktopNotificationKeys.keys().next().value;
    if (oldestKey === undefined) {
      return;
    }
    deliveredDesktopNotificationKeys.delete(oldestKey);
  }
}

export function handleDesktopNotificationIpc(options: {
  readonly isTrustedCaller: boolean;
  readonly rawRequest: unknown;
  readonly transport: DesktopNotificationTransport;
  readonly onClick: () => void;
}): boolean {
  if (!options.isTrustedCaller) {
    throw new Error('Untrusted IPC caller rejected');
  }
  const request = decodeDesktopNotificationRequest(options.rawRequest);
  if (!options.transport.isSupported()) {
    return false;
  }
  const dedupeKey = request.dedupeKey;
  if (dedupeKey !== undefined) {
    const nowMs = Date.now();
    pruneDeliveredDesktopNotificationKeys(nowMs);
    if (deliveredDesktopNotificationKeys.has(dedupeKey)) {
      return true;
    }
    deliveredDesktopNotificationKeys.set(dedupeKey, nowMs);
  }
  try {
    options.transport.show(request, options.onClick);
  } catch (error: unknown) {
    if (dedupeKey !== undefined) {
      deliveredDesktopNotificationKeys.delete(dedupeKey);
    }
    throw error;
  }
  return true;
}

export interface DesktopAppInfo {
  readonly appName: string;
  readonly appVersion: string;
  readonly electronVersion: string;
  readonly platform: string;
  readonly gatewayUrl: string;
  readonly gatewayProxyUrl?: string | undefined;
  readonly sandboxed: true;
  readonly contextIsolated: true;
  readonly nodeIntegration: false;
}

export interface TerminalCapabilityStatus {
  readonly available: false;
  readonly mode: 'status-only';
  readonly defaultShell: string;
  readonly reason: string;
}

export interface HeterarchyDesktopBridge {
  readonly getLocalModules?: (() => Promise<readonly LocalModuleStatus[]>) | undefined;
  readonly restartLocalModule?: ((module: LocalModuleId) => Promise<LocalModuleRestartResult>) | undefined;
  readonly pickDirectory: () => Promise<string | null>;
  /** Local path of a file or folder dropped onto the window (Electron `webUtils.getPathForFile`); '' when it has none. */
  readonly pathForDroppedFile?: ((file: File) => string) | undefined;
  readonly getAppInfo: () => Promise<DesktopAppInfo>;
  readonly getTerminalCapability: () => Promise<TerminalCapabilityStatus>;
  readonly closeWindow: () => Promise<void>;
  readonly sendNotification?:
    | ((request: DesktopNotificationRequest) => Promise<boolean>)
    | undefined;
  readonly getRuntimeSettings?: (() => Promise<DesktopRuntimeSettings>) | undefined;
  readonly saveRuntimeSettings?:
    | ((input: DesktopRuntimeSettingsInput) => Promise<DesktopRuntimeSettings>)
    | undefined;
}
