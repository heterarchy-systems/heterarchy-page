import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  parseActivityId,
  parseGoalId,
  parseNodeId,
  parseWorkspaceId,
} from '../../src/shared/ids';
import type {
  DesktopAppInfo,
  HeterarchyDesktopBridge,
  TerminalCapabilityStatus,
} from '../../src/shared/ipc';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type { ForgeDagProgressResponse } from '../../src/renderer/api/types';
import { DagStudioCanvasView } from '../../src/renderer/components/center/DagStudioCanvasView';
import type { DagStateView } from '../../src/renderer/components/types/uiModels';
import { rememberSelectedProject } from '../fixtures/consoleProject';

afterEach(() => {
  cleanup();
});

const WS_ID = parseWorkspaceId('0195a000-0000-7000-8000-000000000001');
const ACT_ID = parseActivityId('0195a000-0000-7000-8000-000000000002');
const GOAL_ID = parseGoalId('0195a000-0000-7000-8000-000000000003');
const NODE_A_ID = parseNodeId('0195a000-0000-7000-8000-00000000000a');
const NODE_B_ID = parseNodeId('0195a000-0000-7000-8000-00000000000b');

function twoNodeDagState(aRev: number, aLifecycle: 'active' | 'completed', bRev: number, bLifecycle: 'pending' | 'active' | 'completed'): DagStateView {
  return {
    kind: 'found',
    goalId: GOAL_ID,
    dagRevision: 4,
    headRevision: 7,
    nodes: [
      {
        nodeId: NODE_A_ID,
        ordinal: 1,
        title: 'Node A',
        objective: 'Write alpha.txt',
        acceptance: ['Gate passes'],
        lifecycle: aLifecycle,
        lifecycleReason: null,
        status: aLifecycle === 'completed' ? 'completed' : 'ready',
        waitingOn: [],
        revision: aRev,
        evidenceCount: 1,
        snapshotId: null,
      },
      {
        nodeId: NODE_B_ID,
        ordinal: 2,
        title: 'Node B',
        objective: 'Consume alpha.txt and write beta.txt',
        acceptance: ['Gate passes'],
        lifecycle: bLifecycle,
        lifecycleReason: null,
        status: bLifecycle === 'completed' ? 'completed' : bLifecycle === 'pending' ? 'pending' : 'ready',
        waitingOn: aLifecycle === 'completed' ? [] : [NODE_A_ID],
        revision: bRev,
        evidenceCount: 0,
        snapshotId: null,
      },
    ],
    edges: [{ upstream: NODE_A_ID, downstream: NODE_B_ID }],
    lineage: [],
  };
}

function makeDagProgress(params: {
  readonly aStatus: ForgeDagProgressResponse['nodes'][number]['status'];
  readonly aRev?: number;
  readonly bStatus: ForgeDagProgressResponse['nodes'][number]['status'];
  readonly bRev?: number;
  readonly canonical: ForgeDagProgressResponse['canonical']['status'];
  readonly sourceState?: ForgeDagProgressResponse['sourceState'];
}): ForgeDagProgressResponse {
  const nodes = [
    {
      nodeId: NODE_A_ID,
      title: 'Node A',
      nodeRevision: params.aRev ?? 2,
      status: params.aStatus,
    },
    {
      nodeId: NODE_B_ID,
      title: 'Node B',
      nodeRevision: params.bRev ?? 1,
      status: params.bStatus,
    },
  ] as const;
  const countOf = (st: ForgeDagProgressResponse['nodes'][number]['status']): number =>
    nodes.filter((n) => n.status === st).length;
  return {
    workspaceId: WS_ID,
    activityId: ACT_ID,
    goalId: GOAL_ID,
    goalRevision: 3,
    dagRevision: 4,
    revisionId: '0195a000-0000-7000-8000-000000000004',
    sourceState: params.sourceState ?? 'current',
    nodes,
    counts: {
      pending: countOf('pending'),
      running: countOf('running'),
      stopped: countOf('stopped'),
      verified: countOf('verified'),
      failed: countOf('failed'),
      unknown: countOf('unknown'),
    },
    canonical: { status: params.canonical },
  };
}

describe('DAG Studio authoritative Stopped -> Verified -> DAG Settled contract', () => {
  it('never renders raw Forge completed nodes as DONE or VERIFIED when authoritative dagProgress is absent', () => {
    render(
      <DagStudioCanvasView
        dagState={twoNodeDagState(3, 'completed', 3, 'completed')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_A_ID}
        dagProgress={null}
        stream={null}
        onSelectDagRun={vi.fn()}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    const nodeA = screen.getByTestId(`dag-studio-node-${NODE_A_ID}`);
    expect(nodeA.getAttribute('data-node-status')).toBe('unknown');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('검증 미확인');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).not.toContain('DONE');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).not.toContain('검증 완료');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).toContain('상태 미확인');
  });

  it('distinguishes Stopped (unverified) from Verified on nodes and keeps Settled strictly at DAG level', () => {
    // Stage 1: Node A Stopped (unverified), Node B Pending -> DAG canonical Pending
    const stoppedProgress = makeDagProgress({
      aStatus: 'stopped',
      aRev: 2,
      bStatus: 'pending',
      bRev: 1,
      canonical: 'pending',
    });
    const { rerender, unmount } = render(
      <DagStudioCanvasView
        dagState={twoNodeDagState(2, 'active', 1, 'pending')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_A_ID}
        dagProgress={stoppedProgress}
        stream={null}
        onSelectDagRun={vi.fn()}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`dag-studio-node-${NODE_A_ID}`).getAttribute('data-node-status')).toBe('stopped');
    expect(screen.getByTestId(`dag-studio-node-${NODE_B_ID}`).getAttribute('data-node-status')).toBe('pending');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('프로세스 종료 · 미검증');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).toContain('원본 미반영');

    // Stage 2: Both A and B Verified, BEFORE dag.settle -> nodes Verified, DAG canonical STILL Pending
    const verifiedBeforeSettle = makeDagProgress({
      aStatus: 'verified',
      aRev: 3,
      bStatus: 'verified',
      bRev: 3,
      canonical: 'pending',
    });
    rerender(
      <DagStudioCanvasView
        dagState={twoNodeDagState(3, 'completed', 3, 'completed')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_A_ID}
        dagProgress={verifiedBeforeSettle}
        stream={null}
        onSelectDagRun={vi.fn()}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`dag-studio-node-${NODE_A_ID}`).getAttribute('data-node-status')).toBe('verified');
    expect(screen.getByTestId(`dag-studio-node-${NODE_B_ID}`).getAttribute('data-node-status')).toBe('verified');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('검증 완료');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).not.toContain('원본 반영 완료');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).toContain('원본 미반영');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).not.toContain('원본 반영 완료');

    // Stage 3: After dag.settle applied -> nodes remain Verified (never Settled), DAG badge becomes SETTLED
    const settledProgress = makeDagProgress({
      aStatus: 'verified',
      aRev: 3,
      bStatus: 'verified',
      bRev: 3,
      canonical: 'settled',
    });
    rerender(
      <DagStudioCanvasView
        dagState={twoNodeDagState(3, 'completed', 3, 'completed')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_B_ID}
        dagProgress={settledProgress}
        stream={null}
        onSelectDagRun={vi.fn()}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`dag-studio-node-${NODE_A_ID}`).getAttribute('data-node-status')).toBe('verified');
    expect(screen.getByTestId(`dag-studio-node-${NODE_B_ID}`).getAttribute('data-node-status')).toBe('verified');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('검증 완료');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).not.toContain('원본 반영 완료');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).toContain('원본 반영 완료');

    // Remount / refresh preserves identical server-backed state
    unmount();
    render(
      <DagStudioCanvasView
        dagState={twoNodeDagState(3, 'completed', 3, 'completed')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_B_ID}
        dagProgress={settledProgress}
        stream={null}
        onSelectDagRun={vi.fn()}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('검증 완료');
    expect(screen.getByTestId('dag-canonical-settlement-badge').textContent).toContain('원본 반영 완료');
  });

  it('fails closed to UNKNOWN when node revision in dagProgress does not match dagState', () => {
    const driftedProgress = makeDagProgress({
      aStatus: 'verified',
      aRev: 2,
      bStatus: 'pending',
      bRev: 1,
      canonical: 'pending',
    });
    render(
      <DagStudioCanvasView
        dagState={twoNodeDagState(3, 'completed', 1, 'pending')}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId={NODE_A_ID}
        dagProgress={driftedProgress}
        stream={null}
        onSelectDagRun={vi.fn()}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(screen.getByTestId(`dag-studio-node-${NODE_A_ID}`).getAttribute('data-node-status')).toBe('unknown');
    expect(screen.getByTestId('dag-selected-node-verdict').textContent).toContain('검증 미확인');
  });
});

function createStubBridge(): HeterarchyDesktopBridge {
  const appInfo: DesktopAppInfo = {
    appName: 'Heterarchy',
    appVersion: '0.1.0',
    electronVersion: '45.3.4',
    platform: 'darwin',
    gatewayUrl: 'http://127.0.0.1:7979',
    sandboxed: true,
    contextIsolated: true,
    nodeIntegration: false,
  };
  const terminalStatus: TerminalCapabilityStatus = {
    available: false,
    mode: 'status-only',
    defaultShell: '/bin/zsh',
    reason: 'Status-only capability in Electron sandbox',
  };
  return {
    pickDirectory: vi.fn(() => Promise.resolve(null)),
    getAppInfo: vi.fn(() => Promise.resolve(appInfo)),
    getTerminalCapability: vi.fn(() => Promise.resolve(terminalStatus)),
    closeWindow: vi.fn(() => Promise.resolve()),
  };
}

describe('App-level mock-server HTTP recovery and refresh contracts', () => {
  const LOC_ID = '0195a000-0000-7000-8000-000000000010';
  const PROFILE_ID = '0195a000-0000-7000-8000-0000000000b1';
  const REQ_ID = '0195a000-0000-7000-8000-0000000000c1';
  const NOW = 1_760_000_000_000;

  beforeEach(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      class StubResizeObserver {
        public observe(): void {}
        public unobserve(): void {}
        public disconnect(): void {}
      }
      Object.defineProperty(globalThis, 'ResizeObserver', {
        value: StubResizeObserver,
        configurable: true,
        writable: true,
      });
    }
    if (typeof Element.prototype.scrollIntoView !== 'function') {
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        value: () => undefined,
        configurable: true,
        writable: true,
      });
    }
  });

  function createMockGatewayClient(options: {
    readonly dagStageRef?: { current: 'stopped' | 'settled' };
  }): { readonly client: GatewayClient } {
    const locator = `v1:${LOC_ID}:1:demo-ws`;

    const jsonResponse = (body: unknown, status = 200): Response =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });

    const fetchImpl: typeof fetch = (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const parsed = new URL(url);
      const pathname = parsed.pathname;
      const method = init?.method ?? 'GET';

      if (pathname === '/healthz') {
        return Promise.resolve(jsonResponse({ status: 'alive', request_id: REQ_ID }));
      }
      if (pathname === '/diagnostics/console/projects') {
        const project = {
          project_id: WS_ID,
          workspace_id: WS_ID,
          display_name: 'Demo Workspace',
          host_path: '/tmp/demo-workspace',
          created_at_ms: NOW,
          updated_at_ms: NOW,
        };
        return Promise.resolve(jsonResponse({ projects: [project] }));
      }
      if (pathname === '/forges/locations/list') {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQ_ID,
            ok: true,
            result: {
              entries: [
                {
                  location_id: LOC_ID,
                  display_name: 'Local SSD',
                  revision: 1,
                  state: 'enabled',
                },
              ],
            },
          }),
        );
      }
      if (pathname === '/forges/workspaces/list') {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQ_ID,
            ok: true,
            result: {
              entries: [
                {
                  locator,
                  display_name: 'Demo Workspace',
                  workspace_id: WS_ID,
                  workspace_revision: 2,
                },
              ],
            },
          }),
        );
      }
      if (pathname === '/orchestrations/workspaces/scopes') {
        return Promise.resolve(
          jsonResponse([
            {
              workspaceId: WS_ID,
              locationId: LOC_ID,
              locationRevision: 1,
              workspaceRevision: 2,
              locator,
              active: true,
              revision: 1,
              generation: 1,
              updatedAtMs: NOW,
              replayed: false,
            },
          ]),
        );
      }
      if (pathname === '/orchestrations/profiles') {
        return Promise.resolve(
          jsonResponse({
            profiles: [
              {
                profileId: PROFILE_ID,
                stableName: 'gpt-5.4-high',
                providerKind: 'CODEX',
                preferredModel: 'gpt-5.4',
                lifecycleState: 'ACTIVE',
                revision: 1,
                createdAtMs: NOW,
                updatedAtMs: NOW,
              },
            ],
            nextCursor: null,
          }),
        );
      }
      if (pathname === `/orchestrations/workspaces/${WS_ID}/dag-runs` && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            runs: [],
          }),
        );
      }
      if (pathname === '/forges/activities/list') {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQ_ID,
            ok: true,
            result: {
              scope: { workspace_id: WS_ID, workspace_revision: 2, locator },
              activities: [
                {
                  activity_id: ACT_ID,
                  workspace_id: WS_ID,
                  state: 'open',
                  liveness: 'available',
                  revision: 1,
                  created_at_ms: NOW - 10_000,
                  updated_at_ms: NOW,
                  lease_owner_id: null,
                  lease_until_ms: null,
                  lease_revision: 1,
                },
              ],
            },
          }),
        );
      }
      if (pathname === `/orchestrations/workspaces/${WS_ID}/forge/goal-list`) {
        return Promise.resolve(
          jsonResponse({
            goals: [
              {
                goalId: GOAL_ID,
                workspaceId: WS_ID,
                revision: 3,
                status: { kind: 'active', reason: null },
                objective: 'Verify A -> B DAG Settlement',
                successCriteria: ['Both nodes verified and settled'],
                constraints: [],
                outOfScope: [],
                verificationRequirements: [
                  { kind: 'execution_succeeded', description: 'Run node gates' },
                ],
                stopConditions: [],
                createdAtMs: NOW - 8_000,
                updatedAtMs: NOW,
              },
            ],
          }),
        );
      }
      if (pathname === '/forges/dags/current') {
        const settledStage = options.dagStageRef?.current === 'settled';
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQ_ID,
            ok: true,
            result: {
              found: true,
              goal_id: GOAL_ID,
              revision_id: '0195a000-0000-7000-8000-000000000004',
              base_goal_revision: 2,
              dag_revision: 4,
              parent_revision: 3,
              created_at_ms: NOW - 5_000,
              head_revision: 7,
              head_updated_at_ms: NOW,
              node_count: 2,
              nodes: [
                {
                  node_id: NODE_A_ID,
                  ordinal: 1,
                  title: 'Node A',
                  objective: 'Produce alpha.txt',
                  acceptance: ['Gate passes'],
                  lifecycle: settledStage ? 'completed' : 'active',
                  lifecycle_reason: null,
                  status: settledStage ? 'completed' : 'ready',
                  waiting_on: [],
                  revision: settledStage ? 3 : 2,
                  evidence_count: 1,
                  created_at_ms: NOW - 4_000,
                  updated_at_ms: NOW,
                },
                {
                  node_id: NODE_B_ID,
                  ordinal: 2,
                  title: 'Node B',
                  objective: 'Consume alpha.txt',
                  acceptance: ['Gate passes'],
                  lifecycle: settledStage ? 'completed' : 'pending',
                  lifecycle_reason: null,
                  status: settledStage ? 'completed' : 'pending',
                  waiting_on: settledStage ? [] : [NODE_A_ID],
                  revision: settledStage ? 3 : 1,
                  evidence_count: settledStage ? 1 : 0,
                  created_at_ms: NOW - 4_000,
                  updated_at_ms: NOW,
                },
              ],
              edges: [{ upstream: NODE_A_ID, downstream: NODE_B_ID }],
              lineage: [],
            },
          }),
        );
      }
      if (pathname === `/orchestrations/workspaces/${WS_ID}/forge/dag-progress`) {
        const settledStage = options.dagStageRef?.current === 'settled';
        return Promise.resolve(
          jsonResponse(
            settledStage
              ? makeDagProgress({
                  aStatus: 'verified',
                  aRev: 3,
                  bStatus: 'verified',
                  bRev: 3,
                  canonical: 'settled',
                })
              : makeDagProgress({
                  aStatus: 'stopped',
                  aRev: 2,
                  bStatus: 'pending',
                  bRev: 1,
                  canonical: 'pending',
                }),
          ),
        );
      }
      if (pathname.endsWith('/events')) {
        return new Promise<Response>(() => undefined);
      }
      return Promise.resolve(jsonResponse({}));
    };

    return {
      client: new GatewayClient({
        baseUrl: 'http://127.0.0.1:7979',
        fetchImpl,
      }),
    };
  }

  it('hydrates standalone Forge DAG Stopped/Verified and DAG-level Settled states and survives refresh', async () => {
    const user = userEvent.setup();
    const dagStageRef: { current: 'stopped' | 'settled' } = { current: 'stopped' };
    const { client } = createMockGatewayClient({
      dagStageRef,
    });

    rememberSelectedProject(WS_ID);
    // A remembered project boots to 프로젝트 홈 (P2 D5); the studio toggle lives on the chat views.
    const { unmount } = render(<App desktopBridge={createStubBridge()} client={client} initialCenterView="empty" />);
    await user.click(await screen.findByTestId('header-toggle-dag-studio'));
    const studio = await screen.findByTestId('dag-studio-canvas-view');

    await waitFor(() => {
      expect(
        within(studio).getByTestId(`dag-studio-node-${NODE_A_ID}`).getAttribute('data-node-status'),
      ).toBe('stopped');
    });
    expect(
      within(studio).getByTestId(`dag-studio-node-${NODE_B_ID}`).getAttribute('data-node-status'),
    ).toBe('pending');
    expect(within(studio).getByTestId('dag-canonical-settlement-badge').textContent).toContain(
      '원본 미반영',
    );

    // Transition server state to Verified + Settled and simulate page reload (unmount + remount)
    dagStageRef.current = 'settled';
    unmount();

    render(<App desktopBridge={createStubBridge()} client={client} initialCenterView="empty" />);
    await user.click(await screen.findByTestId('header-toggle-dag-studio'));
    const reloaded = await screen.findByTestId('dag-studio-canvas-view');

    await waitFor(() => {
      expect(within(reloaded).getByTestId('dag-canonical-settlement-badge').textContent).toContain(
        '원본 반영 완료',
      );
    });
    expect(
      within(reloaded).getByTestId(`dag-studio-node-${NODE_A_ID}`).getAttribute('data-node-status'),
    ).toBe('verified');
    expect(
      within(reloaded).getByTestId(`dag-studio-node-${NODE_B_ID}`).getAttribute('data-node-status'),
    ).toBe('verified');
  });
});

