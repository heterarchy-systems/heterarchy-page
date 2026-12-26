/**
 * Production loopback Gateway proxy bridge for packaged Electron builds.
 *
 * When Heterarchy.app runs from `file://` without Vite's dev proxy, this
 * 127.0.0.1-only bridge handles CORS preflight for `Origin: null`, streams SSE
 * frames with Nagle disabled, and injects local runtime bearer tokens
 * (`forge-api.token` / `operator.token`) inside Main without exposing raw
 * secrets to the sandboxed Renderer.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import {
  createServer,
  get as httpGet,
  request as httpRequest,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { request as httpsRequest } from 'node:https';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isPlainRecord } from '../shared/decode';
import { loadDesktopRuntimeSettings, normalizePublicDomain } from './desktopRuntimeSettings';
import {
  DEFAULT_GATEWAY_URL,
  injectGatewayAuthHeaders,
  isLoopbackHost,
  resolveGatewayOrigin,
} from './security';

const BRIDGE_PATH_PREFIX = '/__heterarchy_bridge/';
const DEFAULT_LOCAL_GATEWAY_ORIGIN = 'http://127.0.0.1:7979';
const LOCAL_GATEWAY_PROBE_TIMEOUT_MS = 800;
const LOCAL_GATEWAY_RETRY_DELAYS_MS = [350, 650] as const;
const GATEWAY_LAUNCHD_PLIST_REL = join(
  'Library',
  'LaunchAgents',
  'systems.heterarchy.gateway.plist',
);

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'content-type',
  'content-length',
  'authorization',
  'x-forge-authorization',
  'x-orchestration-authorization',
  'last-event-id',
  'x-orchestration-session-id',
] as const;

export interface LocalGatewayBridgeHandle {
  readonly bridgeOrigin: string;
  readonly proxyBaseUrl: string;
  readonly setTargetOrigin: (nextOrigin: string) => void;
  readonly close: () => Promise<void>;
}

export type TokenFileReadResult =
  | { readonly kind: 'present'; readonly bearer: string }
  | { readonly kind: 'absent' }
  | { readonly kind: 'error'; readonly code: string; readonly filePath: string };

function readErrorCode(error: unknown): string {
  if (isPlainRecord(error) && typeof error.code === 'string' && error.code.length > 0) {
    return error.code;
  }
  return 'UNKNOWN';
}

function readSingleTokenFile(filePath: string): TokenFileReadResult {
  try {
    const raw = readFileSync(filePath, 'utf-8').trim();
    if (raw.length === 0) {
      return { kind: 'absent' };
    }
    return { kind: 'present', bearer: raw.startsWith('Bearer ') ? raw : `Bearer ${raw}` };
  } catch (error: unknown) {
    const code = readErrorCode(error);
    if (code === 'ENOENT') {
      return { kind: 'absent' };
    }
    return { kind: 'error', code, filePath };
  }
}

export function readLocalRuntimeBearerStatus(
  fileName: string,
  envAuthDir?: string,
): TokenFileReadResult {
  const explicitDir = envAuthDir?.trim();
  const baseHome = homedir();
  const candidateDirs =
    explicitDir !== undefined && explicitDir.length > 0
      ? [explicitDir]
      : [
          join(baseHome, '.heterarchy', 'runtime', 'state', 'gateway-auth'),
          join(baseHome, '.heterarchy', 'runtime', 'state', 'auth'),
        ];

  let firstError: Extract<TokenFileReadResult, { readonly kind: 'error' }> | null = null;
  for (const dir of candidateDirs) {
    const result = readSingleTokenFile(join(dir, fileName));
    if (result.kind === 'present') {
      return result;
    }
    if (result.kind === 'error' && firstError === null) {
      firstError = result;
    }
  }
  return firstError ?? { kind: 'absent' };
}

export function readLocalRuntimeBearer(fileName: string, envAuthDir?: string): string | null {
  const result = readLocalRuntimeBearerStatus(fileName, envAuthDir);
  if (result.kind === 'present') {
    return result.bearer;
  }
  if (result.kind === 'error') {
    console.warn(
      `[heterarchy-bridge] Failed to read local runtime token "${result.filePath}" (${result.code})`,
    );
  }
  return null;
}

function probeLoopbackGatewayHealth(origin: string, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = httpGet(`${origin}/health/ready`, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => {
      resolve(false);
    });
  });
}

function waitDelay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function hasLocalGatewayInstallation(
  envAuthDir?: string,
  homeDirectory: string = homedir(),
): boolean {
  if (
    readLocalRuntimeBearer('forge-api.token', envAuthDir) !== null ||
    readLocalRuntimeBearer('operator.token', envAuthDir) !== null
  ) {
    return true;
  }
  return (
    existsSync(join(homeDirectory, GATEWAY_LAUNCHD_PLIST_REL)) ||
    existsSync(join(homeDirectory, '.heterarchy', 'runtime', 'state', 'gateway-auth'))
  );
}

export async function discoverEffectiveGatewayOrigin(
  rawEnvValue: string | undefined,
  options?: {
    readonly envAuthDir?: string | undefined;
    readonly homeDirectory?: string | undefined;
    readonly probeOrigin?: string | undefined;
    readonly configuredPublicDomain?: string | null | undefined;
    readonly settingsPath?: string | undefined;
  },
): Promise<string> {
  const trimmed = rawEnvValue?.trim();
  if (trimmed !== undefined && trimmed.length > 0) {
    return resolveGatewayOrigin(trimmed);
  }
  const probeOrigin = options?.probeOrigin ?? DEFAULT_LOCAL_GATEWAY_ORIGIN;
  if (await probeLoopbackGatewayHealth(probeOrigin, LOCAL_GATEWAY_PROBE_TIMEOUT_MS)) {
    return probeOrigin;
  }
  for (const delayMs of LOCAL_GATEWAY_RETRY_DELAYS_MS) {
    await waitDelay(delayMs);
    if (await probeLoopbackGatewayHealth(probeOrigin, LOCAL_GATEWAY_PROBE_TIMEOUT_MS)) {
      return probeOrigin;
    }
  }
  if (hasLocalGatewayInstallation(options?.envAuthDir, options?.homeDirectory)) {
    return probeOrigin;
  }
  const configuredDomain =
    options?.configuredPublicDomain !== undefined
      ? normalizePublicDomain(options.configuredPublicDomain)
      : loadDesktopRuntimeSettings({
          settingsPath: options?.settingsPath,
          homeDirectory: options?.homeDirectory,
        }).publicDomain;
  if (configuredDomain !== null) {
    return resolveGatewayOrigin(configuredDomain);
  }
  return DEFAULT_GATEWAY_URL;
}

interface BridgeCorsResolution {
  readonly allowed: boolean;
  readonly allowOriginHeader: string | null;
}

function resolveAllowedCorsOrigin(
  originHeader: string | string[] | undefined,
  allowedDevOrigin: string | null,
): BridgeCorsResolution {
  if (originHeader === undefined) {
    return { allowed: true, allowOriginHeader: null };
  }
  if (Array.isArray(originHeader)) {
    return { allowed: false, allowOriginHeader: null };
  }
  if (originHeader === 'null') {
    return { allowed: true, allowOriginHeader: 'null' };
  }
  if (allowedDevOrigin !== null && originHeader === allowedDevOrigin) {
    return { allowed: true, allowOriginHeader: allowedDevOrigin };
  }
  return { allowed: false, allowOriginHeader: null };
}

function writeCorsHeaders(res: ServerResponse, allowOriginHeader: string | null): void {
  if (allowOriginHeader !== null) {
    res.setHeader('Access-Control-Allow-Origin', allowOriginHeader);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Accept, Content-Type, Authorization, X-Forge-Authorization, X-Orchestration-Authorization, Last-Event-ID, X-Orchestration-Session-Id',
  );
}

function sendJsonError(
  res: ServerResponse,
  status: number,
  code: string,
  message: string,
  allowOriginHeader: string | null,
): void {
  if (allowOriginHeader !== null) {
    writeCorsHeaders(res, allowOriginHeader);
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ code, message }));
}

export function buildBridgeUpstreamHeaders(
  incoming: IncomingHttpHeaders,
  upstreamPath: string,
  targetUrl: URL,
  envAuthDir?: string,
): Record<string, string> {
  const headers: Record<string, string> = { host: targetUrl.host };
  for (const key of FORWARDED_REQUEST_HEADERS) {
    const val = incoming[key];
    if (typeof val === 'string' && val.length > 0) {
      headers[key] = val;
    } else if (Array.isArray(val) && val.length > 0) {
      headers[key] = val.join(', ');
    }
  }
  // Never leak local filesystem bearer tokens to a remote non-loopback HTTPS target.
  if (isLoopbackHost(targetUrl.hostname)) {
    const forgeBearer = readLocalRuntimeBearer('forge-api.token', envAuthDir);
    const orchBearer = readLocalRuntimeBearer('operator.token', envAuthDir);
    injectGatewayAuthHeaders(upstreamPath, headers, forgeBearer, orchBearer);
  }
  return headers;
}

function copyUpstreamResponseHeaders(upstream: IncomingMessage, clientRes: ServerResponse): void {
  const passthrough = ['content-type', 'cache-control', 'x-accel-buffering'] as const;
  for (const headerName of passthrough) {
    const val = upstream.headers[headerName];
    if (typeof val === 'string' && val.length > 0) {
      clientRes.setHeader(headerName, val);
    }
  }
}

function forwardToGateway(
  clientReq: IncomingMessage,
  clientRes: ServerResponse,
  targetUrl: URL,
  upstreamPathAndQuery: string,
  allowOriginHeader: string | null,
  envAuthDir?: string,
): void {
  const requestFn = targetUrl.protocol === 'https:' ? httpsRequest : httpRequest;
  const defaultPort = targetUrl.protocol === 'https:' ? 443 : 80;
  const port = targetUrl.port.length > 0 ? Number(targetUrl.port) : defaultPort;
  const headers = buildBridgeUpstreamHeaders(
    clientReq.headers,
    upstreamPathAndQuery,
    targetUrl,
    envAuthDir,
  );

  const upstreamReq = requestFn(
    {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port,
      method: clientReq.method ?? 'GET',
      path: upstreamPathAndQuery,
      headers,
    },
    (upstreamRes) => {
      writeCorsHeaders(clientRes, allowOriginHeader);
      copyUpstreamResponseHeaders(upstreamRes, clientRes);
      clientRes.socket?.setNoDelay(true);
      clientRes.writeHead(upstreamRes.statusCode ?? 502);
      upstreamRes.pipe(clientRes);
    },
  );

  upstreamReq.on('error', (err) => {
    if (clientRes.headersSent) {
      clientRes.destroy(err);
      return;
    }
    sendJsonError(clientRes, 502, 'GATEWAY_UNREACHABLE', err.message, allowOriginHeader);
  });

  clientRes.on('close', () => {
    if (!clientRes.writableEnded) {
      upstreamReq.destroy();
    }
  });

  clientReq.pipe(upstreamReq);
}

function hasControlChars(value: string): boolean {
  for (let idx = 0; idx < value.length; idx += 1) {
    const code = value.charCodeAt(idx);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isSafePathSegment(segment: string): boolean {
  if (segment === '.' || segment === '..' || segment.includes('\\')) {
    return false;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    return false;
  }
  if (decoded === '.' || decoded === '..') {
    return false;
  }
  return !decoded.includes('\\') && !decoded.includes('/') && !hasControlChars(decoded);
}

function isSafeUpstreamPath(upstreamPath: string): boolean {
  if (upstreamPath.includes('#') || hasControlChars(upstreamPath)) {
    return false;
  }
  const queryIdx = upstreamPath.indexOf('?');
  const pathname = queryIdx >= 0 ? upstreamPath.slice(0, queryIdx) : upstreamPath;
  if (pathname.includes('\\')) {
    return false;
  }
  return pathname.split('/').every(isSafePathSegment);
}

function isMatchingBridgeToken(candidate: string, expectedTokenBuf: Buffer): boolean {
  const candidateBuf = Buffer.from(candidate, 'utf-8');
  if (candidateBuf.length !== expectedTokenBuf.length) {
    return false;
  }
  return timingSafeEqual(candidateBuf, expectedTokenBuf);
}

function findTokenSeparatorIndex(afterPrefix: string): number {
  const slashIdx = afterPrefix.indexOf('/');
  const queryIdx = afterPrefix.indexOf('?');
  if (slashIdx === -1) {
    return queryIdx === -1 ? afterPrefix.length : queryIdx;
  }
  if (queryIdx === -1) {
    return slashIdx;
  }
  return Math.min(slashIdx, queryIdx);
}

type BridgePathResolution =
  | { readonly ok: true; readonly upstreamPath: string }
  | { readonly ok: false; readonly status: 400 | 403; readonly code: string; readonly message: string };

function resolveUpstreamPath(
  rawUrl: string | undefined,
  expectedTokenBuf: Buffer,
): BridgePathResolution {
  if (rawUrl === undefined || !rawUrl.startsWith(BRIDGE_PATH_PREFIX)) {
    return { ok: false, status: 403, code: 'FORBIDDEN', message: 'Invalid bridge token' };
  }
  const afterPrefix = rawUrl.slice(BRIDGE_PATH_PREFIX.length);
  const sepIdx = findTokenSeparatorIndex(afterPrefix);
  const candidateToken = afterPrefix.slice(0, sepIdx);
  if (!isMatchingBridgeToken(candidateToken, expectedTokenBuf)) {
    return { ok: false, status: 403, code: 'FORBIDDEN', message: 'Invalid bridge token' };
  }
  const remainder = afterPrefix.slice(sepIdx);
  const upstreamPath =
    remainder.length === 0 ? '/' : remainder.startsWith('?') ? `/${remainder}` : remainder;
  if (!upstreamPath.startsWith('/') || !isSafeUpstreamPath(upstreamPath)) {
    return { ok: false, status: 400, code: 'INVALID_PATH', message: 'Unsafe upstream path rejected' };
  }
  return { ok: true, upstreamPath };
}

export interface StartLocalGatewayBridgeOptions {
  readonly allowedDevOrigin?: string | null | undefined;
}

export function startLocalGatewayBridge(
  targetOrigin: string,
  envAuthDir?: string,
  options?: StartLocalGatewayBridgeOptions,
): Promise<LocalGatewayBridgeHandle> {
  let currentTargetUrl = new URL(resolveGatewayOrigin(targetOrigin));
  const allowedDevOrigin = options?.allowedDevOrigin ?? null;
  const bridgeToken = randomBytes(32).toString('hex');
  const expectedTokenBuf = Buffer.from(bridgeToken, 'utf-8');
  const setTargetOrigin = (nextOrigin: string): void => {
    currentTargetUrl = new URL(resolveGatewayOrigin(nextOrigin));
  };

  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const cors = resolveAllowedCorsOrigin(req.headers.origin, allowedDevOrigin);
      if (!cors.allowed) {
        sendJsonError(res, 403, 'FORBIDDEN_ORIGIN', 'Untrusted origin rejected', null);
        return;
      }
      const resolved = resolveUpstreamPath(req.url, expectedTokenBuf);
      if (!resolved.ok) {
        const corsOrigin = resolved.status === 400 ? cors.allowOriginHeader : null;
        sendJsonError(res, resolved.status, resolved.code, resolved.message, corsOrigin);
        return;
      }
      if (req.method === 'OPTIONS') {
        writeCorsHeaders(res, cors.allowOriginHeader);
        res.writeHead(204);
        res.end();
        return;
      }
      forwardToGateway(
        req,
        res,
        currentTargetUrl,
        resolved.upstreamPath,
        cors.allowOriginHeader,
        envAuthDir,
      );
    });

    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr === null || typeof addr === 'string') {
        reject(new Error('Failed to bind loopback Gateway bridge port'));
        return;
      }
      const bridgeOrigin = `http://127.0.0.1:${addr.port}`;
      resolve({
        bridgeOrigin,
        proxyBaseUrl: `${bridgeOrigin}${BRIDGE_PATH_PREFIX}${bridgeToken}`,
        setTargetOrigin,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}
