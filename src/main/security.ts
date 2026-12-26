/**
 * Pure Electron security helpers: HTTPS + loopback-override Gateway URL parsing,
 * strict CSP, hardened BrowserWindow webPreferences, and navigation containment.
 */

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BrowserWindowConstructorOptions } from 'electron';
import { DEFAULT_GATEWAY_URL } from '../shared/ipc';

export { DEFAULT_GATEWAY_URL };

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

export const DEFAULT_PACKAGED_RENDERER_FILE_URL = pathToFileURL(
  join(import.meta.dirname, '../renderer/index.html'),
).href;

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase());
}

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
    const resolvedBridge = resolveLoopbackDevServerOrigin(localBridgeOrigin);
    if (resolvedBridge === null) {
      throw new Error('Invalid localBridgeOrigin: expected loopback http: origin');
    }
    const bridgeUrl = new URL(resolvedBridge);
    if (!connectSources.includes(bridgeUrl.origin)) {
      connectSources.push(bridgeUrl.origin);
    }
  }

  if (devServerOrigin !== null) {
    const resolvedDev = resolveLoopbackDevServerOrigin(devServerOrigin);
    if (resolvedDev === null) {
      throw new Error('Invalid devServerOrigin: expected loopback http: origin');
    }
    const devUrl = new URL(resolvedDev);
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
  if (reqPath.startsWith('/mixed/') || reqPath.startsWith('/diagnostics/console/')) {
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
    if (/^\/orchestrations\/projects\/[^/?]+\/organization\/create(?:\?|$)/.test(reqPath)) {
      setHeaderIfAbsent(headers, 'X-Forge-Authorization', forgeBearer);
    }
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

function parseFileUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'file:' ? parsed : null;
  } catch {
    return null;
  }
}

function getFileDirectoryPrefix(fileUrl: URL): string {
  const slashIndex = fileUrl.pathname.lastIndexOf('/');
  return slashIndex >= 0 ? fileUrl.pathname.slice(0, slashIndex + 1) : '/';
}

export function isAllowedRendererNavigation(
  targetUrl: string,
  devServerOrigin: string | null,
  allowedFileUrl: string = DEFAULT_PACKAGED_RENDERER_FILE_URL,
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
  const allowed = parseFileUrl(allowedFileUrl);
  if (allowed === null || parsed.protocol !== 'file:') {
    return false;
  }
  return parsed.host === allowed.host && parsed.pathname === allowed.pathname;
}

export function isTrustedIpcFrameUrl(
  frameUrl: string | undefined,
  devServerOrigin: string | null,
  allowedFileUrl: string = DEFAULT_PACKAGED_RENDERER_FILE_URL,
): boolean {
  if (frameUrl === undefined || frameUrl.length === 0) {
    return false;
  }
  return isAllowedRendererNavigation(frameUrl, devServerOrigin, allowedFileUrl);
}

export interface MainFrameIpcSenderLike {
  readonly senderFrame: { readonly url: string } | null;
  readonly sender: { readonly mainFrame: unknown };
}

export function isTrustedMainFrameIpcSender(
  event: MainFrameIpcSenderLike,
  devServerOrigin: string | null,
  allowedFileUrl: string = DEFAULT_PACKAGED_RENDERER_FILE_URL,
): boolean {
  if (event.senderFrame === null || event.senderFrame !== event.sender.mainFrame) {
    return false;
  }
  return isTrustedIpcFrameUrl(event.senderFrame.url, devServerOrigin, allowedFileUrl);
}

export function isRendererAssetUrl(
  requestUrl: string,
  devServerOrigin: string | null,
  allowedFileUrl: string = DEFAULT_PACKAGED_RENDERER_FILE_URL,
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return false;
  }
  if (devServerOrigin !== null) {
    return parsed.origin === devServerOrigin;
  }
  const allowed = parseFileUrl(allowedFileUrl);
  if (allowed === null || parsed.protocol !== 'file:') {
    return false;
  }
  const dirPrefix = getFileDirectoryPrefix(allowed);
  return parsed.host === allowed.host && parsed.pathname.startsWith(dirPrefix);
}

export function applyResponseCspHeader(
  responseHeaders: Record<string, string | string[]> | undefined,
  csp: string,
): Record<string, string | string[]> {
  const nextHeaders: Record<string, string | string[]> = {};
  if (responseHeaders !== undefined) {
    for (const [key, value] of Object.entries(responseHeaders)) {
      if (key.toLowerCase() !== 'content-security-policy') {
        nextHeaders[key] = value;
      }
    }
  }
  nextHeaders['Content-Security-Policy'] = [csp];
  return nextHeaders;
}
