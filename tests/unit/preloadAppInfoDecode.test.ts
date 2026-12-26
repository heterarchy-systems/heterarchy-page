import { describe, expect, it, vi } from 'vitest';
import { WireDecodeError } from '../../src/shared/decode';

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: vi.fn() },
  ipcRenderer: { invoke: vi.fn() },
  webUtils: { getPathForFile: vi.fn(() => '') },
}));

import { decodeDesktopAppInfo } from '../../src/preload/index';

const VALID_BASE = {
  appName: 'Heterarchy',
  appVersion: '0.1.0',
  electronVersion: '45.3.4',
  platform: 'darwin',
  gatewayUrl: 'http://127.0.0.1:7979',
  sandboxed: true,
  contextIsolated: true,
  nodeIntegration: false,
} as const;

describe('Preload decodeDesktopAppInfo fail-closed gatewayProxyUrl validation (P0 #6)', () => {
  it('accepts absent gatewayProxyUrl and valid loopback http:// bridge URLs', () => {
    expect(decodeDesktopAppInfo(VALID_BASE).gatewayProxyUrl).toBeUndefined();
    const withLoopback = decodeDesktopAppInfo({
      ...VALID_BASE,
      gatewayProxyUrl: 'http://127.0.0.1:49999/bridge/tok123',
    });
    expect(withLoopback.gatewayProxyUrl).toBe('http://127.0.0.1:49999/bridge/tok123');
  });

  it('rejects blank, non-string, non-http, and non-loopback gatewayProxyUrl values', () => {
    for (const invalid of ['', '   ', 12345, null, 'https://127.0.0.1:49999/bridge', 'http://evil.example/bridge', 'not-a-url']) {
      expect(() =>
        decodeDesktopAppInfo({
          ...VALID_BASE,
          gatewayProxyUrl: invalid,
        }),
      ).toThrow(WireDecodeError);
    }
  });
});
