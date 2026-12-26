export type GatewayRequestJsonFn = (
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body: unknown,
  signal?: AbortSignal,
) => Promise<unknown>;

export interface GatewayClientContext {
  readonly baseUrl: string;
  readonly requestJson: GatewayRequestJsonFn;
  readonly performFetch: (url: string, init: RequestInit, signal?: AbortSignal) => Promise<Response>;
}
