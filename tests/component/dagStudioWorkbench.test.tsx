import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DagNodeExecutionWorkspace } from '../../src/renderer/components/center/DagNodeExecutionWorkspace';
import { DagStudioCanvasView } from '../../src/renderer/components/center/DagStudioCanvasView';
import type {
  DagNodeVerdictView,
  EffectiveDagNodeStatus,
} from '../../src/renderer/components/center/DagStudioStageGraph';
import type {
  CodeDiffFileView,
  DagNodeView,
  DagRunHistoryItem,
  DagRunView,
  DagStateView,
} from '../../src/renderer/components/types/uiModels';
import { PlanDagTab } from '../../src/renderer/components/workspace/PlanDagTab';
import { RightWorkspacePane } from '../../src/renderer/components/workspace/RightWorkspacePane';
import { formatElapsedDuration, formatRunTimestamp } from '../../src/renderer/components/workspace/runListFormat';
import { i18n } from '../../src/renderer/i18n';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const TS_ACTIVE = new Date(2026, 10, 18, 19, 31).getTime();
const TS_DONE = new Date(2026, 0, 5, 7, 4).getTime();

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

function makeDagRunHistoryItem(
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

afterEach(() => {
  cleanup();
});

describe('DAG Studio workbench, run list, and settle gate contracts', () => {
  it('formats run timestamps and elapsed durations cleanly', () => {
    expect(formatRunTimestamp(TS_ACTIVE)).toBe('11/18 19:31');
    expect(formatRunTimestamp(undefined)).toBe('');
    expect(formatRunTimestamp(Number.NaN)).toBe('');
    expect(formatElapsedDuration(1000, 76_000)).toBe('01:15');
    expect(formatElapsedDuration(0, 3_665_000)).toBe('01:01:05');
  });

  it('groups runs, pins favorites first, and dispatches open/rename/delete actions', async () => {
    const user = userEvent.setup();
    const onOpenDagRun = vi.fn();
    const onToggleFavoriteDagRun = vi.fn();
    const onRenameDagRun = vi.fn();
    const onDeleteDagRun = vi.fn();
    const history: readonly DagRunHistoryItem[] = [
      makeDagRunHistoryItem('run-1', 'First DAG', 'ACTIVE', TS_ACTIVE),
      { ...makeDagRunHistoryItem('run-2', 'Pinned DAG', 'ACTIVE', TS_DONE), favorite: true },
      makeDagRunHistoryItem('run-3', 'Gamma DAG', 'COMPLETED', undefined),
    ];
    const { container } = render(
      <PlanDagTab
        dagState={{ kind: 'none' }}
        dagHistory={history}
        selectedNodeId={null}
        onSelectNode={vi.fn()}
        onOpenDagRun={onOpenDagRun}
        onToggleFavoriteDagRun={onToggleFavoriteDagRun}
        onRenameDagRun={onRenameDagRun}
        onDeleteDagRun={onDeleteDagRun}
      />,
    );
    const activeRows = screen.getAllByTestId(/^dag-run-row-run-[12]$/);
    expect(activeRows.map((r) => r.getAttribute('data-testid'))).toEqual(['dag-run-row-run-2', 'dag-run-row-run-1']);
    expect(within(screen.getByTestId('dag-run-row-run-3')).getByText('label-fallback')).toBeTruthy();
    await user.click(screen.getByTestId('dag-run-row-run-1'));
    expect(onOpenDagRun).toHaveBeenCalledWith('run-1', 'goal-run-1');
    await user.click(screen.getByTestId('dag-run-row-run-1-favorite'));
    expect(onToggleFavoriteDagRun).toHaveBeenCalledWith('run-1');
    await user.click(screen.getByTestId('dag-run-row-run-1-rename'));
    const input = screen.getByTestId('dag-run-row-run-1-rename-input');
    await user.clear(input);
    await user.type(input, 'Renamed DAG{Enter}');
    expect(onRenameDagRun).toHaveBeenCalledWith('run-1', 'Renamed DAG');
    await user.click(screen.getByTestId('dag-run-row-run-1-delete'));
    expect(onDeleteDagRun).toHaveBeenCalledWith('run-1');
    expect(container.textContent).not.toMatch(EMOJI_PATTERN);
  });

  it('preserves focus across refresh, reports missing selected node, and handles zoom & pending shutdown', async () => {
    const user = userEvent.setup();
    const onSelectNode = vi.fn<(nodeId: string) => void>();
    const onShutdownDagRun = vi.fn(() => new Promise<void>(() => undefined));
    const n1 = makeNode('node-a', { waitingOn: [] });
    const n2 = makeNode('node-b', { ordinal: 2, waitingOn: ['node-a'] });
    const view = render(
      <DagStudioCanvasView
        dagState={{ kind: 'found', goalId: 'goal-p4', dagRevision: 1, headRevision: 1, nodes: [n1, n2], edges: [{ upstream: 'node-a', downstream: 'node-b' }], lineage: [] }}
        dagHistory={[{ ...makeDagRunHistoryItem('run-zoom', 'Zoom Run', 'ACTIVE', Date.now() - 60_000), nodes: [n1, n2], edges: [{ upstream: 'node-a', downstream: 'node-b' }] }]}
        activeDagRunId="run-zoom"
        selectedNodeId="node-a"
        stream={null}
        onSelectDagRun={vi.fn()}
        onSelectNode={onSelectNode}
        onShutdownDagRun={onShutdownDagRun}
        onBackToConversation={vi.fn()}
      />,
    );
    const card = screen.getByTestId('dag-studio-node-node-a');
    card.focus();
    await user.keyboard('{Enter}');
    expect(onSelectNode).toHaveBeenCalledWith('node-a');
    await user.click(screen.getByTestId('dag-zoom-in-button'));
    expect(screen.getByTestId('dag-studio-svg').getAttribute('data-zoom-percent')).toBe('115');
    await user.click(screen.getByTestId('dag-zoom-reset-button'));
    expect(screen.getByTestId('dag-studio-svg').getAttribute('data-zoom-percent')).toBe('100');
    await user.click(screen.getByTestId('dag-shutdown-button'));
    expect(screen.getByTestId('dag-shutdown-pending-badge').textContent).toContain('종료 요청 중');

    view.rerender(
      <DagStudioCanvasView
        dagState={{ kind: 'found', goalId: 'goal-p4', dagRevision: 2, headRevision: 2, nodes: [n2], edges: [], lineage: [] }}
        dagHistory={[]}
        activeDagRunId={null}
        selectedNodeId="node-a"
        stream={null}
        onSelectDagRun={vi.fn()}
        onSelectNode={onSelectNode}
        onBackToConversation={vi.fn()}
      />,
    );
    expect(screen.getByTestId('dag-selected-node-missing').textContent).toContain(
      i18n.t('dag.nodeWorkspace.selectionUnavailableTitle'),
    );
  });

  it('shows observed timestamps, waiting context, and unreported usage in node workspace', () => {
    const upstream = makeNode('n-in', { ordinal: 1, lifecycle: 'completed', status: 'completed' });
    const selected = makeNode('n-work', { ordinal: 2, waitingOn: ['n-in'], createdAtMs: 1_764_000_000_000, updatedAtMs: 1_764_000_060_000 });
    render(
      <DagNodeExecutionWorkspace
        nodes={[upstream, selected]}
        selectedNode={selected}
        stageIndexByNodeId={new Map([['n-in', 0], ['n-work', 1]])}
        stageCount={2}
        nodeTitleById={new Map([['n-in', '1. Input stage']])}
        stream={null}
        isPaused={false}
        isRunAborted={false}
        isLiveActive={false}
        isDispatchingWave={false}
        mutationsLocked={false}
        nodeStatusOf={(n) => (n.status === 'completed' ? 'verified' : 'pending')}
        humanNodeVerdict={makeVerdict}
        extractNodeModelSubtitle={() => null}
        resolveStreamHeaderBadge={() => ({ className: '', label: '' })}
        emptyStreamPlaceholderText={() => 'No saved output'}
        resolveDagStreamStatusLabel={(_a, _p, f) => f}
        onSelectNode={vi.fn()}
        onRetryFromStage={vi.fn()}
      />,
    );
    const details = screen.getByTestId('dag-node-execution-details');
    expect(details.textContent).toContain('1. Input stage');
    expect(details.textContent).toContain(i18n.t('dag.nodeWorkspace.usageNotReported'));
    expect(within(details).getAllByText((_t, el) => el?.tagName === 'TIME')).toHaveLength(2);
  });

  it('renders honest found:false, lineage banner, and 2-step Forge settle button', async () => {
    const user = userEvent.setup();
    const settleSpy = vi.fn(() => Promise.resolve());
    const foundDag: DagStateView = {
      kind: 'found',
      goalId: 'goal-1',
      dagRevision: 4,
      headRevision: 4,
      nodes: [makeNode('n1', { lifecycle: 'completed', status: 'completed' }), makeNode('n2', { ordinal: 2, waitingOn: ['n1'] })],
      edges: [{ upstream: 'n1', downstream: 'n2' }],
      lineage: [{ priorNodeId: 'n0', successorNodeId: 'n2', kind: 'split' }],
    };
    const dagRun: DagRunView = {
      dagRunId: 'dag-run-1',
      workspaceId: 'ws-1',
      title: 'Parser DAG Run',
      state: 'CANDIDATE_READY',
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 3,
      maxTotalTurns: 12,
      committedSeenWatermark: 1,
      members: [],
      events: [],
      verdicts: [{ verdictId: 'v-1', verifierMemberId: 'm-coord', outcome: 'ACCEPTED', rationale: 'ok', reviewedDiffDigestHex: 'a'.repeat(64) }],
      convergedCommitOid: 'b'.repeat(40),
      convergedTreeBlake3Hex: 'c'.repeat(64),
      convergedDiffDigestHex: 'a'.repeat(64),
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
    };
    const diffs: readonly CodeDiffFileView[] = [{ filePath: 'parsers.py', changeKind: 'modified', addedLines: 1, deletedLines: 0, lines: [{ kind: 'added', text: '+x' }] }];
    const base = {
      open: true, dagRun, diffFiles: diffs, selectedDiffFilePath: 'parsers.py', branchLabel: 'wt',
      mutationsLocked: false, isConverging: false, isSettling: false, gateError: null,
      footerMeta: { forgeDagRevision: 4, governanceRevision: 3, sseEpoch: 2, sseSequence: 48 },
      onClose: () => undefined, onSelectTab: () => undefined, onSelectDagNode: () => undefined,
      onSelectDiffFile: () => undefined, onConvergeCandidate: vi.fn(() => Promise.resolve()), onForgeSettle: settleSpy,
    };
    const { rerender, container } = render(<RightWorkspacePane {...base} activeTab="dag" dagState={{ kind: 'missing', goalId: 'goal-1' }} selectedNodeId={null} />);
    expect(screen.getByTestId('dag-missing-notice').textContent).toContain('found: false');
    rerender(<RightWorkspacePane {...base} activeTab="dag" dagState={foundDag} selectedNodeId="n2" />);
    expect(screen.getByTestId('dag-lineage-banner').textContent).toContain('split');
    rerender(<RightWorkspacePane {...base} activeTab="changes" dagState={foundDag} selectedNodeId="n2" />);
    await user.click(screen.getByRole('button', { name: /2\. Forge 정산/ }));
    expect(settleSpy).toHaveBeenCalledTimes(1);
    expect(EMOJI_PATTERN.test(container.textContent)).toBe(false);
  });
});
