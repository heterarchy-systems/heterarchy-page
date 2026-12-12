import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DagStudioCanvasView } from '../../src/renderer/components/center/DagStudioCanvasView';
import { DagNodeExecutionWorkspace } from '../../src/renderer/components/center/DagNodeExecutionWorkspace';
import type {
  DagNodeView,
  DagStateView,
} from '../../src/renderer/components/types/uiModels';
import { i18n } from '../../src/renderer/i18n';
import type {
  DagNodeVerdictView,
  EffectiveDagNodeStatus,
} from '../../src/renderer/components/center/DagStudioStageGraph';

afterEach(() => {
  cleanup();
});

function makeNode(nodeId: string, overrides: Partial<DagNodeView> = {}): DagNodeView {
  return {
    nodeId,
    ordinal: 1,
    title: `Node ${nodeId}`,
    objective: `Objective ${nodeId}`,
    acceptance: [],
    lifecycle: 'pending',
    lifecycleReason: null,
    status: 'pending',
    waitingOn: [],
    revision: 1,
    evidenceCount: 0,
    snapshotId: null,
    ...overrides,
  };
}

function makeDagState(nodes: readonly DagNodeView[]): DagStateView {
  return {
    kind: 'found',
    goalId: 'goal-p4',
    dagRevision: 1,
    headRevision: 1,
    nodes,
    edges: [],
    lineage: [],
  };
}

function makeVerdict(status: EffectiveDagNodeStatus): DagNodeVerdictView {
  const label = i18n.t(`dag.verdict.${status}`);
  return {
    status,
    label,
    shortLabel: label,
    badgeClass: 'bg-[var(--secondary)] text-[var(--foreground)]',
    dotClass: 'bg-[var(--link)]',
    accentVar: 'var(--link)',
  };
}

function makeCanvasProps(
  dagState: DagStateView,
  selectedNodeId: string | null,
  onSelectNode: (nodeId: string) => void,
) {
  return {
    dagState,
    dagHistory: [],
    activeDagRunId: null,
    selectedNodeId,
    stream: null,
    onSelectDagRun: vi.fn(),
    onSelectNode,
    onBackToConversation: vi.fn(),
  };
}

describe('DAG Studio P4 detail behavior', () => {
  it('keeps the selected node and keyboard focus through refresh, then reports when that node disappears', async () => {
    const user = userEvent.setup();
    const onSelectNode = vi.fn<(nodeId: string) => void>();
    const first = makeNode('node-a');
    const second = makeNode('node-b', { ordinal: 2 });
    const view = render(
      <DagStudioCanvasView
        {...makeCanvasProps(makeDagState([first, second]), first.nodeId, onSelectNode)}
      />,
    );

    const focusedCard = screen.getByTestId('dag-studio-node-node-a');
    focusedCard.focus();
    await user.keyboard('{Enter}');
    expect(onSelectNode).toHaveBeenCalledWith(first.nodeId);
    expect(focusedCard.getAttribute('aria-pressed')).toBe('true');

    const refreshed = makeNode(first.nodeId, { title: 'Node A refreshed', revision: 2 });
    view.rerender(
      <DagStudioCanvasView
        {...makeCanvasProps(makeDagState([refreshed, second]), first.nodeId, onSelectNode)}
      />,
    );
    expect(screen.getByTestId('dag-studio-node-node-a')).toBe(focusedCard);
    expect(document.activeElement).toBe(focusedCard);
    expect(screen.getByTestId('dag-node-execution-details').textContent).toContain(
      refreshed.objective,
    );

    view.rerender(
      <DagStudioCanvasView
        {...makeCanvasProps(makeDagState([second]), first.nodeId, onSelectNode)}
      />,
    );
    expect(screen.getByTestId('dag-selected-node-missing').textContent).toContain(
      i18n.t('dag.nodeWorkspace.selectionUnavailableTitle'),
    );
    expect(screen.queryByTestId('dag-node-execution-details')).toBeNull();
    expect(screen.getByTestId('dag-studio-node-node-b')).toBeTruthy();
  });

  it('shows separate observed timestamps, real waiting context, and explicitly unreported provider usage', async () => {
    const user = userEvent.setup();
    const onSelectNode = vi.fn<(nodeId: string) => void>();
    const upstream = makeNode('node-input', {
      ordinal: 1,
      lifecycle: 'completed',
      status: 'completed',
    });
    const selected = makeNode('node-work', {
      ordinal: 2,
      waitingOn: [upstream.nodeId],
      createdAtMs: 1_764_000_000_000,
      updatedAtMs: 1_764_000_060_000,
    });
    const other = makeNode('node-work-2', { ordinal: 3, waitingOn: [upstream.nodeId] });
    const nodeStatusOf = (node: DagNodeView): EffectiveDagNodeStatus =>
      node.status === 'completed' ? 'verified' : 'pending';
    const onRetryFromStage = vi.fn();

    render(
      <DagNodeExecutionWorkspace
        nodes={[upstream, selected, other]}
        selectedNode={selected}
        stageIndexByNodeId={new Map([
          [upstream.nodeId, 0],
          [selected.nodeId, 1],
          [other.nodeId, 1],
        ])}
        stageCount={2}
        nodeTitleById={new Map([[upstream.nodeId, '1. Input stage']])}
        stream={null}
        isPaused={false}
        isRunAborted={false}
        isLiveActive={false}
        isDispatchingWave={false}
        mutationsLocked={false}
        nodeStatusOf={nodeStatusOf}
        humanNodeVerdict={makeVerdict}
        extractNodeModelSubtitle={() => null}
        resolveStreamHeaderBadge={() => ({ className: '', label: '' })}
        emptyStreamPlaceholderText={() => 'No saved output'}
        resolveDagStreamStatusLabel={(_aborted, _paused, fallback) => fallback}
        onSelectNode={onSelectNode}
        onRetryFromStage={onRetryFromStage}
      />,
    );

    const details = screen.getByTestId('dag-node-execution-details');
    expect(details.textContent).toContain(i18n.t('dag.nodeWorkspace.waitingReasonUnknown'));
    expect(details.textContent).toContain('1. Input stage');
    expect(details.textContent).toContain(i18n.t('dag.nodeWorkspace.usageNotReported'));
    expect(within(details).getAllByText((_text, element) => element?.tagName === 'TIME')).toHaveLength(2);
    expect(details.querySelector('time')?.getAttribute('datetime')).toBe(
      new Date(selected.createdAtMs ?? 0).toISOString(),
    );
    expect(details.querySelectorAll('time')[1]?.getAttribute('datetime')).toBe(
      new Date(selected.updatedAtMs ?? 0).toISOString(),
    );

    const group = screen.getByTestId('dag-node-stage-group-1');
    expect(within(group).getByText(i18n.t('dag.nodeWorkspace.stageGroup', { stage: 2, count: 2 }))).toBeTruthy();
    expect(within(group).getByText(i18n.t('dag.nodeWorkspace.stageGroupCounts', {
      verified: 0,
      waiting: 2,
      running: 0,
    }))).toBeTruthy();
    const selectedSwitch = screen.getByTestId('dag-node-switch-node-work');
    selectedSwitch.focus();
    await user.keyboard('{Enter}');
    expect(onSelectNode).toHaveBeenCalledWith(selected.nodeId);
    await user.click(within(group).getByText(i18n.t('dag.nodeWorkspace.stageGroup', { stage: 2, count: 2 })));
    expect(group.hasAttribute('open')).toBe(false);
    expect(screen.getByTestId('dag-node-execution-details')).toBe(details);
    expect(onRetryFromStage).not.toHaveBeenCalled();
  });
});
