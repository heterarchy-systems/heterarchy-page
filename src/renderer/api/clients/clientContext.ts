import type { GatewayAuthConfig } from '../gatewayErrors';
import type { GatewayAuthMode } from '../gatewayTransport';

export type GatewayRequestJsonFn = (
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  authMode: GatewayAuthMode,
  body: unknown,
  signal?: AbortSignal,
) => Promise<unknown>;

export interface GatewayClientContext {
  readonly baseUrl: string;
  readonly getAuth: () => GatewayAuthConfig;
  readonly requestJson: GatewayRequestJsonFn;
  readonly performFetch: (url: string, init: RequestInit, signal?: AbortSignal) => Promise<Response>;
}
