/// <reference types="vite/client" />

import type { HeterarchyDesktopBridge } from '../shared/ipc';

declare global {
  interface Window {
    readonly heterarchyDesktop?: HeterarchyDesktopBridge;
  }
}

export {};
