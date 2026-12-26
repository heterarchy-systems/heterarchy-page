import { vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type { OrganizationModeClient } from '../../src/renderer/components/center/OrganizationModeView';
import type { OrganizationLiveClient } from '../../src/renderer/components/center/organization/useOrganizationLiveActivity';

export interface MockFetchCall {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body: string | null;
}

export type MockFetchRouteHandler = (
  url: string,
  init: RequestInit | undefined,
  call: MockFetchCall,
) => Response | Promise<Response> | undefined;

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export function createMockGatewayClient(
  handler: MockFetchRouteHandler,
  options?: {
    readonly baseUrl?: string;
    readonly forgeToken?: string;
    readonly orchestrationToken?: string;
  },
): {
  readonly client: GatewayClient;
  readonly calls: MockFetchCall[];
  readonly fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
} {
  const calls: MockFetchCall[] = [];
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === 'string' ? init.body : null;
    const call: MockFetchCall = { url, method: init?.method ?? 'GET', headers, body };
    calls.push(call);
    const matched = await handler(url, init, call);
    return matched ?? jsonResponse({ error: 'unmatched_route', url }, 404);
  });
  const client = new GatewayClient({
    baseUrl: options?.baseUrl ?? 'http://127.0.0.1:7979',
    fetchImpl: fetchMock,
    getAuth: () => ({
      forgeToken: options?.forgeToken ?? 'forge-test-token',
      orchestrationToken: options?.orchestrationToken ?? 'orch-test-token',
    }),
  });
  return { client, calls, fetchMock };
}

export async function* emptyAsyncGenerator(): AsyncGenerator<never> {
  await Promise.resolve();
  const empty: readonly never[] = [];
  yield* empty;
}

export function createOrganizationLiveClientStub(
  overrides: Partial<OrganizationLiveClient> = {},
): OrganizationLiveClient {
  return {
    listDagRuns: vi.fn<OrganizationLiveClient['listDagRuns']>(() => Promise.resolve([])),
    inspectDagRun: vi.fn<OrganizationLiveClient['inspectDagRun']>(() =>
      Promise.reject(new Error('inspectDagRun not stubbed')),
    ),
    listDagRunEvents: vi.fn<OrganizationLiveClient['listDagRunEvents']>(() =>
      Promise.resolve({ events: [], nextAfterSeq: null, hasMore: false }),
    ),
    getDagRunConvergence: vi.fn<OrganizationLiveClient['getDagRunConvergence']>(
      (workspaceId, dagRunId) =>
        Promise.resolve({
          workspaceId,
          dagRunId,
          convergenceLoop: null,
          rounds: [],
          promptReceipts: [],
        }),
    ),
    streamSnapshotOutput: vi.fn<OrganizationLiveClient['streamSnapshotOutput']>(() =>
      emptyAsyncGenerator(),
    ),
    deleteOrganizationCollaboration: vi.fn<
      OrganizationLiveClient['deleteOrganizationCollaboration']
    >((organizationId, collabSessionId) =>
      Promise.resolve({ deleted: true, organizationId, collabSessionId, deletedDagRunIds: [] }),
    ),
    listOrganizationCollaborations: vi.fn<OrganizationLiveClient['listOrganizationCollaborations']>(
      () => Promise.resolve({ sessions: [] }),
    ),
    inspectOrganizationCollaboration: vi.fn<
      OrganizationLiveClient['inspectOrganizationCollaboration']
    >(() => Promise.reject(new Error('inspectOrganizationCollaboration not stubbed'))),
    ...overrides,
  };
}

export function createOrganizationModeClientStub(
  overrides: Partial<OrganizationModeClient> = {},
): OrganizationModeClient {
  return {
    ...createOrganizationLiveClientStub(overrides),
    launchOrganizationCollaboration: vi.fn<
      OrganizationModeClient['launchOrganizationCollaboration']
    >(() => Promise.reject(new Error('launchOrganizationCollaboration not stubbed'))),
    listWorkspaceScopes: vi.fn<OrganizationModeClient['listWorkspaceScopes']>(() =>
      Promise.resolve([]),
    ),
    listForgeActivities: vi.fn<OrganizationModeClient['listForgeActivities']>(() =>
      Promise.reject(new Error('listForgeActivities not stubbed')),
    ),
    listForgeGoals: vi.fn<OrganizationModeClient['listForgeGoals']>(() =>
      Promise.resolve({ goals: [] }),
    ),
    readCurrentDag: vi.fn<OrganizationModeClient['readCurrentDag']>(() =>
      Promise.reject(new Error('readCurrentDag not stubbed')),
    ),
    readForgeWriterLease: vi.fn<OrganizationModeClient['readForgeWriterLease']>(() =>
      Promise.resolve({ found: false }),
    ),
    ...overrides,
  };
}
