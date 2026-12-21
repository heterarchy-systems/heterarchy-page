import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DagRun } from '../../src/renderer/api/types';
import { ExecutionsSidebarList } from '../../src/renderer/components/sidebar/SidebarModeLists';
import { parseDagRunId, parseDagRunRevision, parseWorkspaceId } from '../../src/shared/ids';

const WORKSPACE = '6193e0c8-dbe4-4f8f-bccc-dd54435783c5';
const OPEN_RUN = '55555555-5555-4555-8555-555555555601';
const DONE_RUN = '55555555-5555-4555-8555-555555555602';

function makeRun(id: string, state: DagRun['state'], title: string): DagRun {
  return {
    dagRunId: parseDagRunId(id),
    workspaceId: parseWorkspaceId(WORKSPACE),
    title,
    state,
    maxMembers: 4,
    maxSpawnDepth: 2,
    maxTotalTurns: 30,
    totalTurnsUsed: 3,
    requiredVerifierQuorum: 1,
    baselineCommitOid: '0000000',
    baselineTreeBlake3Hex: '1111111',
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: parseDagRunRevision(1),
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
    replayed: false,
    organizationId: null,
    teamId: null,
  };
}

interface Call {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

function stubGateway(calls: Call[]): void {
  const deleted: string[] = [];
  vi.stubGlobal('fetch', (input: string, init: RequestInit) => {
    const url = new URL(input);
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    calls.push({ method: init.method ?? 'GET', path: url.pathname, body });
    if (url.pathname === '/diagnostics/console/dag-run-records/delete') {
      deleted.push(DONE_RUN);
    }
    const payload =
      url.pathname === '/diagnostics/console/item-folders'
        ? {
            item_kind: 'dag',
            folders: [
              {
                folder_id: 'fld-alpha',
                item_kind: 'dag',
                workspace_id: WORKSPACE,
                name: '알파 실험',
                item_count: 1,
                created_at_ms: 1,
                updated_at_ms: 1,
              },
            ],
            assignments: [{ item_id: OPEN_RUN, folder_id: 'fld-alpha' }],
            deleted_item_ids: [...deleted],
          }
        : {};
    return Promise.resolve(new Response(JSON.stringify(payload), { status: 200 }));
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('DAG run record folders', () => {
  it('files runs into user folders, stops open runs, and deletes records only after confirmation', async () => {
    const user = userEvent.setup();
    const calls: Call[] = [];
    stubGateway(calls);
    render(
      <ExecutionsSidebarList
        runs={[makeRun(OPEN_RUN, 'ACTIVE', '열린 실행'), makeRun(DONE_RUN, 'SETTLED', '끝난 실행')]}
        selectedRunId={null}
        normalizedQuery=""
        workspaceId={WORKSPACE}
        onSelectRun={vi.fn()}
        onNewDagRun={vi.fn()}
      />,
    );

    const folder = await screen.findByTestId('record-folder-fld-alpha');
    expect(within(folder).getByText('열린 실행')).toBeTruthy();
    expect(within(folder).queryByText('끝난 실행')).toBeNull();

    await user.click(screen.getByTestId(`record-stop-${OPEN_RUN}`));
    await waitFor(() => {
      expect(calls.some((c) => c.path === '/diagnostics/console/dag-run-records/stop')).toBe(true);
    });

    await user.click(screen.getByTestId(`record-delete-${DONE_RUN}`));
    expect(calls.some((c) => c.path === '/diagnostics/console/dag-run-records/delete')).toBe(false);
    await user.click(screen.getByTestId('dag-records-confirm-delete'));
    await waitFor(() => {
      expect(screen.queryByText('끝난 실행')).toBeNull();
    });
    const deleteCall = calls.find((c) => c.path === '/diagnostics/console/dag-run-records/delete');
    expect(deleteCall?.body).toEqual({ workspace_id: WORKSPACE, dag_run_ids: [DONE_RUN] });
  });
});
