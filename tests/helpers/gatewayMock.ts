import { vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type { OrganizationModeClient } from '../../src/renderer/components/center/OrganizationModeView';
import type { OrganizationLiveClient } from '../../src/renderer/components/center/organization/useOrganizationLiveActivity';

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

export function makeCliSettingsWire(): unknown {
  const makeTool = (tool: 'codex' | 'agy', displayName: string) => ({
    tool,
    display_name: displayName,
    configured_path: null,
    effective_path: `/usr/bin/${tool}`,
    source: 'path',
    detected_candidates: [`/usr/bin/${tool}`],
    executable_valid: true,
    version: '1.0.0',
    login_state: 'logged_in',
    login_detail: 'authenticated',
    json_stream_mode: 'jsonl',
    notes: [],
  });
  return {
    tools: [makeTool('codex', 'Codex CLI'), makeTool('agy', 'Antigravity CLI')],
    detected_at_ms: 1_795_000_000_000,
  };
}

export function parseJsonRecord(rawBody: string): Readonly<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(rawBody || '{}');
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
  return Object.fromEntries(Object.entries(parsed));
}

export interface SeenRequest {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

/** A client whose requests are recorded and answered by `respond`. */
export function makeRecordingClient(
  respond: (request: SeenRequest) => Response,
): { client: GatewayClient; seen: SeenRequest[] } {
  const seen: SeenRequest[] = [];
  const client = new GatewayClient({
    baseUrl: 'https://gateway.test',
    fetchImpl: (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const raw = init?.body;
      const request: SeenRequest = {
        method: init?.method ?? 'GET',
        path: new URL(url).pathname,
        body: typeof raw === 'string' ? JSON.parse(raw) : undefined,
      };
      seen.push(request);
      return Promise.resolve(respond(request));
    },
  });
  return { client, seen };
}
