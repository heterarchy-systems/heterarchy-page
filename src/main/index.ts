/**
 * Electron main process for Heterarchy Desktop GUI.
 *
 * Security & lifecycle invariants:
 * - BrowserWindow runs with sandbox: true, contextIsolation: true, nodeIntegration: false.
 * - Strict CSP restricts network access to self + configured Gateway origin (default http://127.0.0.1:7979).
 * - Closing the window or quitting the GUI NEVER terminates external forge,
 *   orchestration, gateway, or broker daemon processes.
 */

import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Notification, session } from 'electron';
import { registerModuleControlIpc } from './moduleControlIpc';
import {
  loadDesktopRuntimeSettings,
  saveDesktopRuntimeSettings,
} from './desktopRuntimeSettings';
import {
  decodeDesktopRuntimeSettingsInput,
  DESKTOP_IPC_CHANNELS,
  handleDesktopNotificationIpc,
  type DesktopAppInfo,
  type DesktopRuntimeSettings,
  type TerminalCapabilityStatus,
} from '../shared/ipc';
import {
  discoverEffectiveGatewayOrigin,
  startLocalGatewayBridge,
  type LocalGatewayBridgeHandle,
} from './gatewayBridge';
import {
  buildRendererCsp,
  createMainWindowOptions,
  DEFAULT_GATEWAY_URL,
  isAllowedRendererNavigation,
  isTrustedIpcFrameUrl,
  resolveLoopbackDevServerOrigin,
} from './security';

const devServerOrigin = resolveLoopbackDevServerOrigin(process.env.ELECTRON_RENDERER_URL);
let gatewayOrigin = DEFAULT_GATEWAY_URL;
let gatewayBridge: LocalGatewayBridgeHandle | null = null;
let rendererCsp = buildRendererCsp(gatewayOrigin, devServerOrigin);

let mainWindow: BrowserWindow | null = null;

function createMainWindow(): BrowserWindow {
  const preloadPath = join(import.meta.dirname, '../preload/index.cjs');
  const window = new BrowserWindow(createMainWindowOptions(preloadPath));

  window.once('ready-to-show', () => {
    window.show();
  });

  window.on('closed', () => {
    // Only clear the GUI window reference; external backend daemons are independent.
    if (mainWindow === window) {
      mainWindow = null;
    }
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  window.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedRendererNavigation(targetUrl, devServerOrigin)) {
      event.preventDefault();
    }
  });

  window.webContents.on('will-redirect', (event, targetUrl) => {
    if (!isAllowedRendererNavigation(targetUrl, devServerOrigin)) {
      event.preventDefault();
    }
  });

  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (rendererUrl !== undefined && devServerOrigin !== null) {
    void window.loadURL(rendererUrl);
  } else {
    void window.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  }

  mainWindow = window;
  return window;
}

function registerSecurityHeaders(): void {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const isRendererAsset =
      details.url.startsWith('file://') ||
      (devServerOrigin !== null && details.url.startsWith(devServerOrigin));
    if (!isRendererAsset) {
      callback(
        details.responseHeaders !== undefined
          ? { responseHeaders: details.responseHeaders }
          : {},
      );
      return;
    }
    const headers: Record<string, string | string[]> = {
      ...(details.responseHeaders ?? {}),
      'Content-Security-Policy': [rendererCsp],
    };
    callback({ responseHeaders: headers });
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle(DESKTOP_IPC_CHANNELS.PICK_DIRECTORY, async (event): Promise<string | null> => {
    if (!isTrustedIpcFrameUrl(event.senderFrame?.url, devServerOrigin)) {
      throw new Error('Untrusted IPC caller rejected');
    }
    const ownerWindow = BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
    const dialogOptions: Electron.OpenDialogOptions = {
      title: 'Select Workspace Directory',
      properties: ['openDirectory'],
    };
    const result =
      ownerWindow !== null
        ? await dialog.showOpenDialog(ownerWindow, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions);

    if (result.canceled) {
      return null;
    }
    const chosen = result.filePaths[0];
    if (chosen === undefined || chosen.length === 0) {
      return null;
    }
    // Resolve symlinks to canonical physical host path without symlink distortion.
    return realpath(chosen);
  });

  ipcMain.handle(DESKTOP_IPC_CHANNELS.GET_APP_INFO, (event): DesktopAppInfo => {
    if (!isTrustedIpcFrameUrl(event.senderFrame?.url, devServerOrigin)) {
      throw new Error('Untrusted IPC caller rejected');
    }
    return {
      appName: app.getName(),
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron,
      platform: process.platform,
      gatewayUrl: gatewayOrigin,
      ...(gatewayBridge !== null ? { gatewayProxyUrl: gatewayBridge.proxyBaseUrl } : {}),
      sandboxed: true,
      contextIsolated: true,
      nodeIntegration: false,
    };
  });

  ipcMain.handle(
    DESKTOP_IPC_CHANNELS.GET_TERMINAL_CAPABILITY,
    (event): TerminalCapabilityStatus => {
      if (!isTrustedIpcFrameUrl(event.senderFrame?.url, devServerOrigin)) {
        throw new Error('Untrusted IPC caller rejected');
      }
      return {
        available: false,
        mode: 'status-only',
        defaultShell: process.env.SHELL ?? '/bin/zsh',
        reason:
          'Interactive local PTY is not bundled in sandboxed GUI mode; execution logs stream from Gateway.',
      };
    },
  );

  ipcMain.handle(DESKTOP_IPC_CHANNELS.WINDOW_CLOSE, (event): void => {
    if (!isTrustedIpcFrameUrl(event.senderFrame?.url, devServerOrigin)) {
      throw new Error('Untrusted IPC caller rejected');
    }
    const ownerWindow = BrowserWindow.fromWebContents(event.sender);
    ownerWindow?.close();
  });

  ipcMain.handle(
    DESKTOP_IPC_CHANNELS.SEND_NOTIFICATION,
    (event, rawRequest: unknown): boolean =>
      handleDesktopNotificationIpc({
        isTrustedCaller: isTrustedIpcFrameUrl(event.senderFrame?.url, devServerOrigin),
        rawRequest,
        transport: {
          isSupported: () => Notification.isSupported(),
          show: (request, onClick) => {
            const notification = new Notification({
              title: request.title,
              body: request.body,
              silent: false,
            });
            notification.on('click', onClick);
            notification.show();
          },
        },
        onClick: () => {
          if (mainWindow !== null) {
            if (mainWindow.isMinimized()) {
              mainWindow.restore();
            }
            mainWindow.show();
            mainWindow.focus();
          }
        },
      }),
  );
}

function registerRuntimeSettingsIpc(): void {
  ipcMain.handle(DESKTOP_IPC_CHANNELS.GET_RUNTIME_SETTINGS, (event): DesktopRuntimeSettings => {
    if (!isTrustedIpcFrameUrl(event.senderFrame?.url, devServerOrigin)) {
      throw new Error('Untrusted IPC caller rejected');
    }
    const persisted = loadDesktopRuntimeSettings();
    return {
      publicDomain: persisted.publicDomain,
      excludedBuildRoot: persisted.excludedBuildRoot,
      effectiveGatewayUrl: gatewayOrigin,
    };
  });

  ipcMain.handle(
    DESKTOP_IPC_CHANNELS.SAVE_RUNTIME_SETTINGS,
    async (event, rawInput: unknown): Promise<DesktopRuntimeSettings> => {
      if (!isTrustedIpcFrameUrl(event.senderFrame?.url, devServerOrigin)) {
        throw new Error('Untrusted IPC caller rejected');
      }
      const decoded = decodeDesktopRuntimeSettingsInput(rawInput);
      const saved = saveDesktopRuntimeSettings(decoded);
      const nextOrigin = await discoverEffectiveGatewayOrigin(process.env.HETERARCHY_GATEWAY_URL, {
        envAuthDir: process.env.HETERARCHY_RUNTIME_AUTH_DIR,
        configuredPublicDomain: saved.publicDomain,
      });
      gatewayOrigin = nextOrigin;
      gatewayBridge?.setTargetOrigin(nextOrigin);
      rendererCsp = buildRendererCsp(
        gatewayOrigin,
        devServerOrigin,
        gatewayBridge?.bridgeOrigin ?? null,
      );
      return {
        publicDomain: saved.publicDomain,
        excludedBuildRoot: saved.excludedBuildRoot,
        effectiveGatewayUrl: gatewayOrigin,
      };
    },
  );
}

void app.whenReady().then(async () => {
  const initialDesktopSettings = loadDesktopRuntimeSettings();
  gatewayOrigin = await discoverEffectiveGatewayOrigin(process.env.HETERARCHY_GATEWAY_URL, {
    envAuthDir: process.env.HETERARCHY_RUNTIME_AUTH_DIR,
    configuredPublicDomain: initialDesktopSettings.publicDomain,
  });
  if (devServerOrigin === null) {
    gatewayBridge = await startLocalGatewayBridge(
      gatewayOrigin,
      process.env.HETERARCHY_RUNTIME_AUTH_DIR,
    );
  }
  rendererCsp = buildRendererCsp(
    gatewayOrigin,
    devServerOrigin,
    gatewayBridge?.bridgeOrigin ?? null,
  );
  registerSecurityHeaders();
  registerIpcHandlers();
  registerRuntimeSettingsIpc();
  registerModuleControlIpc(gatewayOrigin, devServerOrigin);
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('will-quit', () => {
  if (gatewayBridge !== null) {
    const activeBridge = gatewayBridge;
    gatewayBridge = null;
    void activeBridge.close();
  }
});

app.on('window-all-closed', () => {
  // Closing GUI windows exits only the Electron UI process on non-macOS;
  // external Forge, Orchestration, Gateway, and Broker daemons remain running.
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
