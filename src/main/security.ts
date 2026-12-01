/**
 * Pure Electron security helpers: HTTPS + loopback-override Gateway URL parsing,
 * strict CSP, hardened BrowserWindow webPreferences, and navigation containment.
 */

import type { BrowserWindowConstructorOptions } from 'electron';
import { DEFAULT_GATEWAY_URL } from '../shared/ipc';

export { DEFAULT_GATEWAY_URL };

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function resolveGatewayOrigin(rawValue: string | undefined): string {
  const candidate = rawValue?.trim();
  const effective = candidate !== undefined && candidate.length > 0 ? candidate : DEFAULT_GATEWAY_URL;
  let parsed: URL;
  try {
    parsed = new URL(effective);
  } catch {
    throw new Error('Invalid HETERARCHY_GATEWAY_URL: expected valid HTTPS or loopback HTTP URL');
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    throw new Error('Unsafe HETERARCHY_GATEWAY_URL: embedded credentials are prohibited');
  }
  if (parsed.protocol === 'https:') {
    return parsed.origin;
  }
  if (parsed.protocol === 'http:') {
    if (!LOOPBACK_HOSTS.has(parsed.hostname)) {
      throw new Error(
        `Non-loopback HTTP HETERARCHY_GATEWAY_URL host "${parsed.hostname}" is prohibited`,
      );
    }
    return parsed.origin;
  }
  throw new Error(
    `Unsafe HETERARCHY_GATEWAY_URL protocol "${parsed.protocol}": only https: or loopback http: is allowed`,
  );
}

export function resolveLoopbackDevServerOrigin(rawValue: string | undefined): string | null {
  const candidate = rawValue?.trim();
  if (candidate === undefined || candidate.length === 0) {
    return null;
  }
  const parsed = new URL(candidate);
  if (parsed.protocol !== 'http:' || !LOOPBACK_HOSTS.has(parsed.hostname)) {
    throw new Error(`Unsafe dev renderer URL "${candidate}": only loopback http: is allowed`);
  }
  return parsed.origin;
}

export function buildRendererCsp(
  gatewayOrigin: string,
  devServerOrigin: string | null = null,
  localBridgeOrigin: string | null = null,
): string {
  const validatedGatewayOrigin = resolveGatewayOrigin(gatewayOrigin);
  const connectSources = ["'self'", validatedGatewayOrigin];
  const scriptSources = ["'self'"];

  if (localBridgeOrigin !== null) {
    const bridgeUrl = new URL(resolveLoopbackDevServerOrigin(localBridgeOrigin) ?? '');
    if (!connectSources.includes(bridgeUrl.origin)) {
      connectSources.push(bridgeUrl.origin);
    }
  }

  if (devServerOrigin !== null) {
    const devUrl = new URL(resolveLoopbackDevServerOrigin(devServerOrigin) ?? '');
    connectSources.push(devUrl.origin);
    connectSources.push(`ws://${devUrl.host}`);
    scriptSources.push("'unsafe-inline'");
  }

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(' ')}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

function setHeaderIfAbsent(
  headers: Record<string, string>,
  headerName: string,
  value: string | null,
): void {
  if (value === null) {
    return;
  }
  const lowerTarget = headerName.toLowerCase();
  const alreadyPresent = Object.keys(headers).some((key) => key.toLowerCase() === lowerTarget);
  if (!alreadyPresent) {
    headers[headerName] = value;
  }
}

export function injectGatewayAuthHeaders(
  reqPath: string,
  headers: Record<string, string>,
  forgeBearer: string | null,
  orchBearer: string | null,
): void {
  if (reqPath.startsWith('/mixed/')) {
    setHeaderIfAbsent(headers, 'X-Forge-Authorization', forgeBearer);
    setHeaderIfAbsent(headers, 'X-Orchestration-Authorization', orchBearer);
    return;
  }
  if (reqPath.startsWith('/forges/')) {
    setHeaderIfAbsent(headers, 'Authorization', forgeBearer);
    return;
  }
  if (reqPath.startsWith('/orchestrations/')) {
    setHeaderIfAbsent(headers, 'Authorization', orchBearer);
  }
}

export function createMainWindowOptions(preloadPath: string): BrowserWindowConstructorOptions {
  return {
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    title: 'Heterarchy',
    backgroundColor: '#ffffff',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    show: false,
    webPreferences: {
      preload: preloadPath,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
    },
  };
}

export function isAllowedRendererNavigation(
  targetUrl: string,
  devServerOrigin: string | null,
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return false;
  }
  if (devServerOrigin !== null) {
    return parsed.origin === devServerOrigin;
  }
  return parsed.protocol === 'file:';
}

export function isTrustedIpcFrameUrl(
  frameUrl: string | undefined,
  devServerOrigin: string | null,
): boolean {
  if (frameUrl === undefined || frameUrl.length === 0) {
    return false;
  }
  return isAllowedRendererNavigation(frameUrl, devServerOrigin);
}
