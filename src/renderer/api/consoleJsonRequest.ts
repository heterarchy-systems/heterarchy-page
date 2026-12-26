import { parseJsonText } from '../../shared/decode';
import {
  extractGatewayError,
  GatewayOfflineError,
  isAbortError,
  normalizeBaseUrl,
  resolveBrowserGatewayClientOptions,
  describeError,
} from './gatewayErrors';

/** Options shared by small Console diagnostics clients that call the gateway directly. */
export interface ConsoleRequestOptions {
  readonly gatewayUrl?: string | undefined;
  readonly signal?: AbortSignal | undefined;
}

export type ConsoleRequestMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export async function resolveConsoleBaseUrl(gatewayUrl: string | undefined): Promise<string> {
  if (typeof window !== 'undefined' && window.heterarchyDesktop !== undefined) {
    const info = await window.heterarchyDesktop.getAppInfo();
    return normalizeBaseUrl(
      resolveBrowserGatewayClientOptions(
        gatewayUrl ?? info.gatewayUrl,
        undefined,
        undefined,
        info.gatewayProxyUrl,
      ).baseUrl,
    );
  }
  return normalizeBaseUrl(resolveBrowserGatewayClientOptions(gatewayUrl).baseUrl);
}

/** `fetch` that reports network failures as `GatewayOfflineError` and lets aborts through. */
export async function fetchGateway(
  url: string,
  init: RequestInit,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<Response> {
  try {
    return await fetchFn(url, init);
  } catch (error: unknown) {
    if (isAbortError(error, init.signal ?? undefined)) throw error;
    throw new GatewayOfflineError(url, describeError(error, 'Network connection failed'));
  }
}

/** Sends one JSON request to an already resolved base URL and returns the parsed body. */
export async function requestJsonFrom(
  baseUrl: string,
  method: ConsoleRequestMethod,
  path: string,
  body: unknown,
  signal: AbortSignal | undefined,
): Promise<unknown> {
  const hasBody = body !== undefined;
  const response = await fetchGateway(`${baseUrl}${path}`, {
    method,
    headers: hasBody
      ? { Accept: 'application/json', 'Content-Type': 'application/json' }
      : { Accept: 'application/json' },
    ...(hasBody ? { body: JSON.stringify(body) } : {}),
    ...(signal !== undefined ? { signal } : {}),
  });
  const text = await response.text();
  if (!response.ok) {
    throw extractGatewayError(response.status, text);
  }
  return parseJsonText(text, `${method} ${path}`);
}

export async function requestConsoleJson(
  method: ConsoleRequestMethod,
  path: string,
  body: unknown,
  options: ConsoleRequestOptions = {},
): Promise<unknown> {
  const baseUrl = await resolveConsoleBaseUrl(options.gatewayUrl);
  return requestJsonFrom(baseUrl, method, path, body, options.signal);
}
