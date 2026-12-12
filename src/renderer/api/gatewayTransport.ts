import axios, {
  type AxiosAdapter,
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import type { GatewayAuthConfig } from './gatewayErrors';

export type GatewayAuthMode =
  | 'none'
  | 'forge'
  | 'orchestration'
  | 'mixed'
  | 'mixed-optional-orch'
  | 'project-provision';

export function buildGatewayHeaders(
  mode: GatewayAuthMode,
  auth: GatewayAuthConfig,
  hasBody: boolean,
): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (hasBody) headers['Content-Type'] = 'application/json';
  const { forgeToken, orchestrationToken } = auth;
  if (forgeToken) {
    if (mode === 'forge') headers.Authorization = `Bearer ${forgeToken}`;
    if (mode === 'mixed' || mode === 'mixed-optional-orch' || mode === 'project-provision') {
      headers['X-Forge-Authorization'] = `Bearer ${forgeToken}`;
    }
  }
  if (orchestrationToken) {
    // Project creation provisions Forge but keeps the ordinary Orchestration bearer.
    if (mode === 'orchestration' || mode === 'project-provision') {
      headers.Authorization = `Bearer ${orchestrationToken}`;
    } else if (mode === 'mixed') {
      headers['X-Orchestration-Authorization'] = `Bearer ${orchestrationToken}`;
    }
  }
  return headers;
}

const FORWARDED_REQUEST_HEADERS: readonly string[] = [
  'Accept',
  'Content-Type',
  'Authorization',
  'X-Forge-Authorization',
  'X-Orchestration-Authorization',
];

export type PerformGatewayFetch = (
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
) => Promise<Response>;

export function createGatewayAxiosInstance(
  defaultBaseUrl: string,
  performFetch: PerformGatewayFetch,
): AxiosInstance {
  const customFetchAdapter: AxiosAdapter = async (
    config: InternalAxiosRequestConfig<unknown>,
  ): Promise<AxiosResponse<string>> => {
    const base =
      config.baseURL !== undefined ? config.baseURL.replace(/\/+$/, '') : defaultBaseUrl;
    const rel = config.url ?? '';
    const resolvedUrl =
      rel.startsWith('http://') || rel.startsWith('https://') ? rel : `${base}${rel}`;
    const rawMethod = (config.method ?? 'GET').toUpperCase();
    const rawBody = typeof config.data === 'string' ? config.data : '';
    const hasData = rawBody.length > 0;
    const plainHeaders: Record<string, string> = {};
    for (const headerName of FORWARDED_REQUEST_HEADERS) {
      const val = config.headers.get(headerName);
      if (typeof val === 'string' && val.length > 0) {
        plainHeaders[headerName] = val;
      }
    }
    if (!hasData) {
      delete plainHeaders['Content-Type'];
    }
    const init: RequestInit = hasData
      ? { method: rawMethod, headers: plainHeaders, body: rawBody }
      : { method: rawMethod, headers: plainHeaders };
    const abortSig = config.signal instanceof AbortSignal ? config.signal : undefined;
    const response = await performFetch(resolvedUrl, init, abortSig);
    const responseText = await response.text();
    return {
      data: responseText,
      status: response.status,
      statusText: response.statusText,
      headers: {},
      config,
    };
  };

  return axios.create({
    baseURL: defaultBaseUrl,
    adapter: customFetchAdapter,
    responseType: 'text',
    transformRequest: [
      (data: unknown): string | undefined => {
        if (data === undefined) {
          return undefined;
        }
        return typeof data === 'string' ? data : JSON.stringify(data);
      },
    ],
    transformResponse: [(data: unknown): unknown => data],
    validateStatus: () => true,
  });
}
