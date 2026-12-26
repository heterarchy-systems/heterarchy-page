import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { LOCAL_MODULE_CHANNELS, LOCAL_MODULE_LABELS, type LocalModuleId } from '../shared/localModules';
import { LocalModuleController } from './localModuleController';
import { localModuleHost } from './localModuleHost';
import { isLoopbackHost, isTrustedMainFrameIpcSender } from './security';

function isLocalGatewayControlEnabled(gatewayOrigin: string): boolean {
  if (process.platform !== 'darwin') return false;
  try {
    const url = new URL(gatewayOrigin);
    return url.protocol === 'http:' && isLoopbackHost(url.hostname) && url.port === '7979';
  } catch {
    return false;
  }
}

export function registerModuleControlIpc(
  getGatewayOrigin: () => string,
  devServerOrigin: string | null,
  allowedFileUrl?: string,
): void {
  const controller = new LocalModuleController(
    localModuleHost,
    () => isLocalGatewayControlEnabled(getGatewayOrigin()),
  );
  let quitting = false;
  app.on('before-quit', (event) => {
    if (!controller.isRestarting()) return;
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    void controller.whenIdle().then(() => {
      quitting = false;
      app.quit();
    });
  });
  const authorize = (event: Electron.IpcMainInvokeEvent): Electron.BrowserWindow => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window === null || !isTrustedMainFrameIpcSender(event, devServerOrigin, allowedFileUrl)) {
      throw new Error('Untrusted IPC caller rejected');
    }
    return window;
  };
  ipcMain.handle(LOCAL_MODULE_CHANNELS.STATUS, (event) => {
    authorize(event);
    return controller.statuses();
  });
  ipcMain.handle(LOCAL_MODULE_CHANNELS.RESTART, (event, rawModule: unknown) => {
    const window = authorize(event);
    return controller.restart(rawModule, async (module: LocalModuleId) => {
      const result = await dialog.showMessageBox(window, {
        type: 'question', title: '모듈 재기동',
        message: `${LOCAL_MODULE_LABELS[module]}를 재기동할까요?`,
        detail: '연결이 잠시 끊기며 진행 중인 토론이나 예약 처리가 중단될 수 있습니다. 실행 중인 에이전트 작업이 확인되면 재기동하지 않습니다.',
        buttons: ['취소', '재기동'], defaultId: 0, cancelId: 0, noLink: true,
      });
      return result.response === 1;
    });
  });
}
