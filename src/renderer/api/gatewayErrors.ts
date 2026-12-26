import { AxiosError } from 'axios';
import { isPlainRecord, parseJsonText } from '../../shared/decode';
import { DEFAULT_GATEWAY_URL } from '../../shared/ipc';

export const DEFAULT_GATEWAY_BASE_URL = DEFAULT_GATEWAY_URL;
export const GATEWAY_DEV_PROXY_PREFIX = '/__heterarchy_gateway';

export interface GatewayClientOptions {
  readonly baseUrl?: string | undefined;
  readonly displayUrl?: string | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
}

const LOOPBACK_DEV_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function normalizeBaseUrl(rawBaseUrl: string | undefined): string {
  const chosen = rawBaseUrl?.trim();
  const base = chosen !== undefined && chosen.length > 0 ? chosen : DEFAULT_GATEWAY_BASE_URL;
  return base.replace(/\/+$/, '');
}

export type BrowserGatewayTransportMode = 'direct' | 'vite-proxy';

let defaultBrowserGatewayTransportMode: BrowserGatewayTransportMode = 'direct';

export function setBrowserGatewayTransportMode(mode: BrowserGatewayTransportMode): void {
  defaultBrowserGatewayTransportMode = mode;
}

/**
 * Served from the Vite dev server, requests go through `/__heterarchy_gateway` because CORS would hide the
 * real HTTP status; `displayUrl` keeps the address shown to the user.
 */
export function resolveBrowserGatewayClientOptions(
  configuredGatewayUrl?: string,
  locationLike?: { readonly protocol: string; readonly hostname: string; readonly origin: string },
  transportMode: BrowserGatewayTransportMode = defaultBrowserGatewayTransportMode,
  explicitProxyBaseUrl?: string,
): GatewayClientOptions {
  const canonicalUrl = normalizeBaseUrl(configuredGatewayUrl);
  if (explicitProxyBaseUrl !== undefined && explicitProxyBaseUrl.trim().length > 0) {
    return {
      baseUrl: normalizeBaseUrl(explicitProxyBaseUrl),
      displayUrl: canonicalUrl,
    };
  }
  const loc =
    locationLike ?? (typeof window !== 'undefined' ? window.location : undefined);
  if (
    transportMode === 'vite-proxy' &&
    loc !== undefined &&
    loc.protocol === 'http:' &&
    LOOPBACK_DEV_HOSTS.has(loc.hostname)
  ) {
    return {
      baseUrl: `${loc.origin.replace(/\/+$/, '')}${GATEWAY_DEV_PROXY_PREFIX}`,
      displayUrl: canonicalUrl,
    };
  }
  return {
    baseUrl: canonicalUrl,
    displayUrl: canonicalUrl,
  };
}

export function resolveDesktopGatewayClientSwap(
  hasInjectedClient: boolean,
  info: { readonly gatewayUrl: string; readonly gatewayProxyUrl?: string | undefined },
  current: { readonly baseUrl: string; readonly displayUrl: string },
): GatewayClientOptions | null {
  if (hasInjectedClient) {
    return null;
  }
  const nextOptions = resolveBrowserGatewayClientOptions(
    info.gatewayUrl,
    undefined,
    undefined,
    info.gatewayProxyUrl,
  );
  const nextBase = normalizeBaseUrl(nextOptions.baseUrl);
  const nextDisplay = normalizeBaseUrl(nextOptions.displayUrl ?? nextBase);
  if (nextBase === current.baseUrl && nextDisplay === current.displayUrl) {
    return null;
  }
  return nextOptions;
}

export class GatewayOfflineError extends Error {
  public readonly url: string;

  public constructor(url: string, causeMessage: string) {
    super(`Gateway unreachable at ${url}: ${causeMessage}`);
    this.name = 'GatewayOfflineError';
    this.url = url;
  }
}

export class GatewayHttpError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly retryable: boolean;

  public constructor(status: number, code: string, message: string, retryable = false) {
    super(message);
    this.name = 'GatewayHttpError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export function isRetryableGatewayError(error: unknown): boolean {
  if (error instanceof GatewayOfflineError) {
    return true;
  }
  if (error instanceof GatewayHttpError) {
    return (
      error.retryable ||
      error.status === 429 ||
      error.status === 502 ||
      error.status === 503 ||
      error.status === 504
    );
  }
  return false;
}

export function describeError(error: unknown, fallback = String(error)): string {
  return error instanceof Error && error.message.trim().length > 0 ? error.message : fallback;
}

export function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted === true) {
    return true;
  }
  if (error instanceof AxiosError && error.code === 'ERR_CANCELED') {
    return true;
  }
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && (error.name === 'AbortError' || error.name === 'CanceledError'))
  );
}

function extractRecordError(
  status: number,
  candidate: Record<string, unknown>,
): GatewayHttpError | null {
  if (isPlainRecord(candidate.error) && typeof candidate.error.code === 'string') {
    const msg =
      typeof candidate.error.message === 'string'
        ? candidate.error.message
        : `Gateway error ${candidate.error.code}`;
    const retryable =
      typeof candidate.error.retryable === 'boolean' ? candidate.error.retryable : false;
    return new GatewayHttpError(status, candidate.error.code, msg, retryable);
  }
  if (typeof candidate.code === 'string') {
    const msg = typeof candidate.message === 'string' ? candidate.message : candidate.code;
    const retryable = typeof candidate.retryable === 'boolean' ? candidate.retryable : false;
    return new GatewayHttpError(status, candidate.code, msg, retryable);
  }
  if (typeof candidate.detail === 'string') {
    return new GatewayHttpError(status, `HTTP_${String(status)}`, candidate.detail);
  }
  if (Array.isArray(candidate.failures)) {
    const failureItems: readonly unknown[] = candidate.failures;
    for (const item of failureItems) {
      if (!isPlainRecord(item)) {
        continue;
      }
      const itemStatus = typeof item.status_code === 'number' ? item.status_code : status;
      const directFailure = extractRecordError(itemStatus, item);
      if (directFailure !== null) {
        return directFailure;
      }
      if (isPlainRecord(item.response)) {
        const nestedFailure = extractRecordError(itemStatus, item.response);
        if (nestedFailure !== null) {
          return nestedFailure;
        }
      }
    }
  }
  return null;
}

export function extractGatewayError(status: number, bodyText: string): GatewayHttpError {
  const trimmed = bodyText.trim();
  if (trimmed.length === 0) {
    return new GatewayHttpError(
      status,
      `HTTP_${String(status)}`,
      `Gateway returned HTTP ${String(status)}`,
      status >= 500,
    );
  }
  try {
    const parsed = parseJsonText(trimmed, 'gateway.error');
    if (isPlainRecord(parsed)) {
      const direct = extractRecordError(status, parsed);
      if (direct !== null) {
        return direct;
      }
      if (isPlainRecord(parsed.response)) {
        const nested = extractRecordError(status, parsed.response);
        if (nested !== null) {
          return nested;
        }
      }
    }
  } catch {
    // Non-JSON upstream error body; summarize HTML proxy pages cleanly below.
  }
  if (trimmed.startsWith('<')) {
    return new GatewayHttpError(
      status,
      `HTTP_${String(status)}`,
      `Upstream gateway returned HTTP ${String(status)}`,
      status >= 500,
    );
  }
  return new GatewayHttpError(
    status,
    `HTTP_${String(status)}`,
    trimmed.slice(0, 240),
    status >= 500,
  );
}
