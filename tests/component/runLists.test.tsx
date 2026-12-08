import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DagStudioCanvasView } from '../../src/renderer/components/center/DagStudioCanvasView';
import type {
  DagRunHistoryItem,
  DagStateView,
} from '../../src/renderer/components/types/uiModels';
import { PlanDagTab } from '../../src/renderer/components/workspace/PlanDagTab';
import {
  formatElapsedDuration,
  formatRunTimestamp,
} from '../../src/renderer/components/workspace/runListFormat';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const NO_DAG: DagStateView = { kind: 'none' };

const TS_ACTIVE = new Date(2026, 10, 18, 19, 31).getTime();
const TS_DONE = new Date(2026, 0, 5, 7, 4).getTime();

function dagRun(
  dagRunId: string,
  title: string,
  state: 'ACTIVE' | 'COMPLETED',
  timestampMs: number | undefined,
): DagRunHistoryItem {
  return {
    dagRunId,
    goalId: `goal-${dagRunId}`,
    title,
    dagRevision: 1,
    state,
    updatedAtLabel: 'label-fallback',
    timestampMs,
    nodes: [],
    edges: [],
    lineage: [],
  };
}

const REMOVED_BUTTON_PATTERN =
  /전용 DAG 화면 열기|히스토리 DAG 화면 열기|전용 DAG 화면$|전용 DAG 화면으로 이동/;

afterEach(() => {
  cleanup();
});

describe('formatRunTimestamp', () => {
  it('formats local MM/DD HH:MM zero padded', () => {
    expect(formatRunTimestamp(TS_ACTIVE)).toBe('11/18 19:31');
    expect(formatRunTimestamp(TS_DONE)).toBe('01/05 07:04');
  });

  it('returns an empty string for missing or invalid input', () => {
    expect(formatRunTimestamp(undefined)).toBe('');
    expect(formatRunTimestamp(Number.NaN)).toBe('');
  });

  it('formats elapsed durations in MM:SS and HH:MM:SS', () => {
    expect(formatElapsedDuration(1000, 76_000)).toBe('01:15');
    expect(formatElapsedDuration(0, 3_665_000)).toBe('01:01:05');
    expect(formatElapsedDuration(undefined, undefined)).toBe('00:00');
  });
});

describe('PlanDagTab run list', () => {
  const history: readonly DagRunHistoryItem[] = [
    dagRun('run-a', 'Alpha DAG', 'ACTIVE', TS_ACTIVE),
    dagRun('run-b', 'Beta DAG', 'COMPLETED', TS_DONE),
    dagRun('run-c', 'Gamma DAG', 'COMPLETED', undefined),
  ];

  it('renders grouped compact rows with timestamps and no legacy buttons or banners', () => {
    const { container } = render(
      <PlanDagTab
        dagState={NO_DAG}
        dagHistory={history}
        selectedNodeId={null}
        onSelectNode={vi.fn()}
        onOpenDagRun={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: '활성 (Active)' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '완료 히스토리 (History)' })).toBeTruthy();

    const alpha = screen.getByTestId('dag-run-row-run-a');
    expect(within(alpha).getByText('Alpha DAG')).toBeTruthy();
    expect(within(alpha).getByText('11/18 19:31')).toBeTruthy();
    const beta = screen.getByTestId('dag-run-row-run-b');
    expect(within(beta).getByText('01/05 07:04')).toBeTruthy();
    // Missing timestamp falls back to the label.
    expect(within(screen.getByTestId('dag-run-row-run-c')).getByText('label-fallback')).toBeTruthy();

    // List only: exactly one button per run.
    expect(screen.getAllByRole('button')).toHaveLength(history.length);
    expect(screen.queryByRole('button', { name: REMOVED_BUTTON_PATTERN })).toBeNull();
    expect(container.textContent).not.toMatch(/이 대화의 DAG 실행 목록|클릭|선택하면/);
    expect(container.textContent).not.toMatch(EMOJI_PATTERN);
  });

  it('opens the exact run via onOpenDagRun', async () => {
    const user = userEvent.setup();
    const onOpenDagRun = vi.fn();
    render(
      <PlanDagTab
        dagState={NO_DAG}
        dagHistory={history}
        selectedNodeId={null}
        onSelectNode={vi.fn()}
        onOpenDagRun={onOpenDagRun}
      />,
    );

    await user.click(screen.getByTestId('dag-run-row-run-b'));
    expect(onOpenDagRun).toHaveBeenCalledTimes(1);
    expect(onOpenDagRun).toHaveBeenCalledWith('run-b', 'goal-run-b');
  });

  it('omits empty groups', () => {
    render(
      <PlanDagTab
        dagState={NO_DAG}
        dagHistory={[dagRun('only', 'Only', 'COMPLETED', TS_DONE)]}
        selectedNodeId={null}
        onSelectNode={vi.fn()}
      />,
    );
    expect(screen.queryByRole('heading', { name: '활성 (Active)' })).toBeNull();
    expect(screen.getByRole('heading', { name: '완료 히스토리 (History)' })).toBeTruthy();
  });
});

describe('studio canvas views', () => {
  it('DagStudioCanvasView is fluid and has no switcher chips or jump button', () => {
    const { container } = render(
      <DagStudioCanvasView
        dagState={NO_DAG}
        dagHistory={[
          dagRun('run-a', 'Alpha DAG', 'ACTIVE', TS_ACTIVE),
          dagRun('run-b', 'Beta DAG', 'COMPLETED', TS_DONE),
        ]}
        activeDagRunId="run-a"
        selectedNodeId={null}
        linkedDagRun={null}
        stream={null}
        onSelectDagRun={vi.fn()}
        onSelectNode={vi.fn()}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(container.querySelector('.max-w-5xl')).toBeNull();
    expect(screen.getByTestId('dag-studio-canvas-view').firstElementChild?.className).toContain(
      'w-full',
    );
    expect(container.textContent).not.toContain('[활성]');
    expect(container.textContent).not.toContain('[완료 히스토리]');
    expect(container.textContent).not.toContain('1:N DAG 실행 목록');
  });

  it('DagStudioCanvasView supports zoom in/out/reset, live elapsed time, and 1-click Shutdown', async () => {
    const user = userEvent.setup();
    const onShutdownDagRun = vi.fn();
    const activeRunWithNodes: DagRunHistoryItem = {
      dagRunId: 'run-zoom-1',
      goalId: 'goal-zoom-1',
      title: 'Zoomable Task Pipeline',
      dagRevision: 2,
      state: 'ACTIVE',
      updatedAtLabel: 'active',
      timestampMs: Date.now() - 84_000,
      nodes: [
        {
          nodeId: 'n-1',
          ordinal: 1,
          title: 'Schema Validation',
          objective: 'Validate wire boundaries',
          acceptance: ['Pass decoders'],
          lifecycle: 'completed',
          lifecycleReason: null,
          status: 'completed',
          waitingOn: [],
          revision: 1,
          evidenceCount: 1,
          snapshotId: null,
        },
        {
          nodeId: 'n-2',
          ordinal: 2,
          title: 'Axios Client Upgrade',
          objective: 'Use AxiosInstance in GatewayClient',
          acceptance: ['Unit tests green'],
          lifecycle: 'active',
          lifecycleReason: null,
          status: 'active',
          waitingOn: ['n-1'],
          revision: 1,
          evidenceCount: 0,
          snapshotId: null,
        },
      ],
      edges: [{ upstream: 'n-1', downstream: 'n-2' }],
      lineage: [],
    };

    const { container } = render(
      <DagStudioCanvasView
        dagState={NO_DAG}
        dagHistory={[activeRunWithNodes]}
        activeDagRunId="run-zoom-1"
        selectedNodeId="n-2"
        stream={null}
        onSelectDagRun={vi.fn()}
        onSelectNode={vi.fn()}
        onShutdownDagRun={onShutdownDagRun}
        onBackToConversation={vi.fn()}
      />,
    );

    expect(container.textContent).not.toContain('COORDINATOR');

    // Elapsed time badge is rendered
    expect(screen.getByTestId('dag-elapsed-time-badge').textContent).toContain('실행 중 · 경과');

    // Zoom controls work (+15%, -15%, reset to 100%)
    const svg = screen.getByTestId('dag-studio-svg');
    expect(svg.getAttribute('data-zoom-percent')).toBe('100');
    await user.click(screen.getByTestId('dag-zoom-in-button'));
    expect(screen.getByTestId('dag-studio-svg').getAttribute('data-zoom-percent')).toBe('115');
    await user.click(screen.getByTestId('dag-zoom-out-button'));
    await user.click(screen.getByTestId('dag-zoom-out-button'));
    expect(screen.getByTestId('dag-studio-svg').getAttribute('data-zoom-percent')).toBe('85');
    await user.click(screen.getByTestId('dag-zoom-reset-button'));
    expect(screen.getByTestId('dag-studio-svg').getAttribute('data-zoom-percent')).toBe('100');

    // Shutdown button enters server-pending state first and never fabricates SHUTDOWN 완료
    const dagDeferred: { resolve: (() => void) | null } = { resolve: null };
    onShutdownDagRun.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          dagDeferred.resolve = resolve;
        }),
    );
    await user.click(screen.getByTestId('dag-shutdown-button'));
    expect(onShutdownDagRun).toHaveBeenCalledWith('run-zoom-1');
    expect(screen.getByTestId('dag-shutdown-pending-badge').textContent).toContain('종료 요청 중');
    expect(screen.queryByTestId('dag-shutdown-status-badge')).toBeNull();
    expect(screen.getByTestId('dag-elapsed-time-badge').textContent).toContain('종료 요청 중');
    dagDeferred.resolve?.();
    expect(container.textContent).not.toMatch(EMOJI_PATTERN);
  });

  it('deletes DAG run rows when delete handler is provided', async () => {
    const user = userEvent.setup();
    const onDeleteDagRun = vi.fn();

    render(
      <PlanDagTab
        dagState={NO_DAG}
        dagHistory={[
          dagRun('run-del-1', 'Deletable DAG 1', 'ACTIVE', TS_ACTIVE),
          dagRun('run-del-2', 'Deletable DAG 2', 'COMPLETED', TS_DONE),
        ]}
        selectedNodeId={null}
        onSelectNode={vi.fn()}
        onDeleteDagRun={onDeleteDagRun}
      />,
    );

    await user.click(screen.getByTestId('dag-run-row-run-del-1-delete'));
    expect(onDeleteDagRun).toHaveBeenCalledWith('run-del-1');
  });

  it('supports inline rename, favorite toggle, and sorting favorited DAG runs first', async () => {
    const user = userEvent.setup();
    const onToggleFavoriteDagRun = vi.fn();
    const onRenameDagRun = vi.fn();

    render(
      <PlanDagTab
        dagState={NO_DAG}
        dagHistory={[
          dagRun('run-1', 'First DAG', 'ACTIVE', TS_ACTIVE),
          { ...dagRun('run-2', 'Pinned DAG', 'ACTIVE', TS_DONE), favorite: true },
        ]}
        selectedNodeId={null}
        onSelectNode={vi.fn()}
        onToggleFavoriteDagRun={onToggleFavoriteDagRun}
        onRenameDagRun={onRenameDagRun}
      />,
    );

    // Pinned DAG (favorite: true) is sorted before First DAG
    const rows = screen.getAllByTestId(/^dag-run-row-run-[12]$/);
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'dag-run-row-run-2',
      'dag-run-row-run-1',
    ]);

    await user.click(screen.getByTestId('dag-run-row-run-1-favorite'));
    expect(onToggleFavoriteDagRun).toHaveBeenCalledWith('run-1');

    await user.click(screen.getByTestId('dag-run-row-run-1-rename'));
    const input = screen.getByTestId('dag-run-row-run-1-rename-input');
    await user.clear(input);
    await user.type(input, '새 DAG 이름{Enter}');
    expect(onRenameDagRun).toHaveBeenCalledWith('run-1', '새 DAG 이름');
  });
});
