import { parseJsonText } from '../../shared/decode';
import {
  extractGatewayError,
  GatewayOfflineError,
  isAbortError,
  normalizeBaseUrl,
  resolveBrowserGatewayClientOptions,
} from './gatewayErrors';

/** Options shared by small Console diagnostics clients that call the gateway directly. */
export interface ConsoleRequestOptions {
  readonly gatewayUrl?: string | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
}

export type ConsoleRequestMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

async function resolveConsoleBaseUrl(gatewayUrl: string | undefined): Promise<string> {
  if (
    gatewayUrl !== undefined &&
    gatewayUrl.trim().startsWith('https://') &&
    typeof window !== 'undefined' &&
    window.heterarchyDesktop?.getAppInfo !== undefined
  ) {
    try {
      const info = await window.heterarchyDesktop.getAppInfo();
      return normalizeBaseUrl(
        resolveBrowserGatewayClientOptions(gatewayUrl, undefined, undefined, info.gatewayProxyUrl)
          .baseUrl,
      );
    } catch {
      // Fall back to standard URL resolution when the desktop info bridge is unavailable.
    }
  }
  return normalizeBaseUrl(resolveBrowserGatewayClientOptions(gatewayUrl).baseUrl);
}

/** Send one JSON request to a Console diagnostics route and return the parsed body. */
export async function requestConsoleJson(
  method: ConsoleRequestMethod,
  path: string,
  body: unknown,
  options: ConsoleRequestOptions = {},
): Promise<unknown> {
  const url = `${await resolveConsoleBaseUrl(options.gatewayUrl)}${path}`;
  const fetchFn =
    options.fetchImpl ?? ((input: string, init: RequestInit) => globalThis.fetch(input, init));
  const hasBody = body !== undefined;
  const init: RequestInit = {
    method,
    headers: hasBody
      ? { Accept: 'application/json', 'Content-Type': 'application/json' }
      : { Accept: 'application/json' },
    ...(hasBody ? { body: JSON.stringify(body) } : {}),
    ...(options.signal !== undefined ? { signal: options.signal } : {}),
  };
  let response: Response;
  try {
    response = await fetchFn(url, init);
  } catch (error: unknown) {
    if (isAbortError(error, options.signal)) throw error;
    const detail = error instanceof Error ? error.message : 'Network connection failed';
    throw new GatewayOfflineError(url, detail);
  }
  const text = await response.text();
  if (!response.ok) {
    throw extractGatewayError(response.status, text);
  }
  return parseJsonText(text, `${method} ${path}`);
}
