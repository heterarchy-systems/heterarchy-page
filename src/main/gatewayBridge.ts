/**
 * Production loopback Gateway proxy bridge for packaged Electron builds.
 *
 * When Heterarchy.app runs from `file://` without Vite's dev proxy, this
 * 127.0.0.1-only bridge handles CORS preflight for `Origin: null`, streams SSE
 * frames with Nagle disabled, and injects local runtime bearer tokens
 * (`forge-api.token` / `operator.token`) inside Main without exposing raw
 * secrets to the sandboxed Renderer.
 */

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
import { loadDesktopRuntimeSettings, normalizePublicDomain } from './desktopRuntimeSettings';
import { DEFAULT_GATEWAY_URL, injectGatewayAuthHeaders, resolveGatewayOrigin } from './security';

const BRIDGE_PATH_PREFIX = '/__heterarchy_gateway';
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

function readSingleTokenFile(filePath: string): string | null {
  if (!existsSync(filePath)) {
    return null;
  }
  try {
    const raw = readFileSync(filePath, 'utf-8').trim();
    if (raw.length === 0) {
      return null;
    }
    return raw.startsWith('Bearer ') ? raw : `Bearer ${raw}`;
  } catch {
    return null;
  }
}

export function readLocalRuntimeBearer(fileName: string, envAuthDir?: string): string | null {
  const explicitDir = envAuthDir?.trim();
  const baseHome = homedir();
  const candidateDirs =
    explicitDir !== undefined && explicitDir.length > 0
      ? [explicitDir]
      : [
          join(baseHome, '.heterarchy', 'runtime', 'state', 'gateway-auth'),
          join(baseHome, '.heterarchy', 'runtime', 'state', 'auth'),
        ];

  for (const dir of candidateDirs) {
    const token = readSingleTokenFile(join(dir, fileName));
    if (token !== null) {
      return token;
    }
  }
  return null;
}

function probeLoopbackGatewayHealth(origin: string, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = httpGet(`${origin}/healthz`, { timeout: timeoutMs }, (res) => {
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

function writeCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Accept, Content-Type, Authorization, X-Forge-Authorization, X-Orchestration-Authorization, Last-Event-ID, X-Orchestration-Session-Id',
  );
}

function buildUpstreamHeaders(
  incoming: IncomingHttpHeaders,
  upstreamPath: string,
  targetHost: string,
  envAuthDir?: string,
): Record<string, string> {
  const headers: Record<string, string> = { host: targetHost };
  for (const key of FORWARDED_REQUEST_HEADERS) {
    const val = incoming[key];
    if (typeof val === 'string' && val.length > 0) {
      headers[key] = val;
    } else if (Array.isArray(val) && val.length > 0) {
      headers[key] = val.join(', ');
    }
  }
  const forgeBearer = readLocalRuntimeBearer('forge-api.token', envAuthDir);
  const orchBearer = readLocalRuntimeBearer('operator.token', envAuthDir);
  injectGatewayAuthHeaders(upstreamPath, headers, forgeBearer, orchBearer);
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
  envAuthDir?: string,
): void {
  const requestFn = targetUrl.protocol === 'https:' ? httpsRequest : httpRequest;
  const defaultPort = targetUrl.protocol === 'https:' ? 443 : 80;
  const port = targetUrl.port.length > 0 ? Number(targetUrl.port) : defaultPort;
  const headers = buildUpstreamHeaders(
    clientReq.headers,
    upstreamPathAndQuery,
    targetUrl.host,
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
      writeCorsHeaders(clientRes);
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
    writeCorsHeaders(clientRes);
    clientRes.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    clientRes.end(JSON.stringify({ code: 'GATEWAY_UNREACHABLE', message: err.message }));
  });

  clientRes.on('close', () => {
    if (!clientRes.writableEnded) {
      upstreamReq.destroy();
    }
  });

  clientReq.pipe(upstreamReq);
}

function resolveUpstreamPath(rawUrl: string | undefined): string | null {
  if (rawUrl === undefined || !rawUrl.startsWith(BRIDGE_PATH_PREFIX)) {
    return null;
  }
  const stripped = rawUrl.slice(BRIDGE_PATH_PREFIX.length);
  if (stripped.length === 0) {
    return '/';
  }
  return stripped.startsWith('/') ? stripped : null;
}

export function startLocalGatewayBridge(
  targetOrigin: string,
  envAuthDir?: string,
): Promise<LocalGatewayBridgeHandle> {
  let currentTargetUrl = new URL(resolveGatewayOrigin(targetOrigin));
  const setTargetOrigin = (nextOrigin: string): void => {
    currentTargetUrl = new URL(resolveGatewayOrigin(nextOrigin));
  };

  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const upstreamPath = resolveUpstreamPath(req.url);
      if (upstreamPath === null) {
        writeCorsHeaders(res);
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ code: 'NOT_FOUND', message: 'Unknown bridge path' }));
        return;
      }
      if (req.method === 'OPTIONS') {
        writeCorsHeaders(res);
        res.writeHead(204);
        res.end();
        return;
      }
      forwardToGateway(req, res, currentTargetUrl, upstreamPath, envAuthDir);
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
        proxyBaseUrl: `${bridgeOrigin}${BRIDGE_PATH_PREFIX}`,
        setTargetOrigin,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}
