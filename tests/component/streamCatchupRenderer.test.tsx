import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  DagStudioStageGraph,
  STAGE_COL_WIDTH_PX,
  STAGE_CONNECTOR_WIDTH_PX,
  type DagNodeVerdictView,
} from '../../src/renderer/components/center/DagStudioStageGraph';
import { computeDagStageGraphLayout } from '../../src/renderer/components/center/dagStageGraphLayout';
import { StreamCatchupRenderer } from '../../src/renderer/components/center/StreamCatchupRenderer';
import { describePlanBody, groupConsecutiveToolCalls } from '../../src/renderer/components/center/streamToolGroups';
import type { DagNodeView } from '../../src/renderer/components/types/uiModels';

describe('StreamCatchupRenderer & DagStudioStageGraph live UX', () => {
  it('shows full untruncated reasoning by default and toggles individual or all reasoning blocks cleanly', async () => {
    const user = userEvent.setup();
    const longReasoningParagraphOne = `First full reasoning paragraph without truncation: ${'detailed_step '.repeat(25)}`;
    const longReasoningParagraphTwo = `Second full reasoning paragraph preserved intact: ${'verification_note '.repeat(25)}`;
    const structuredText = [
      "[PLAN:agy] read_file: '/workspace/herterarchy/heterarchy-orchestration/src/dag_harness.rs'",
      '[PLAN:agy] run_command: grep -n "fn hash_handoff_string" src/dag_harness.rs',
      `[THINKING:agy] ${longReasoningParagraphOne}`,
      '',
      longReasoningParagraphTwo,
      '[RESULT:agy] status=ERROR thinking_tokens=18572',
      '[STDERR:agy] error: interrupted',
    ].join('\n');

    render(
      <StreamCatchupRenderer
        streamKey="node-coordinator-1"
        text={structuredText}
        offset={structuredText.length}
        isCompleted={true}
        isStreaming={false}
        statusLabel="PAUSED"
      />,
    );

    const flow = screen.getByTestId('stream-catchup-flow');
    const fullCopyText = flow.textContent;

    // Full untruncated reasoning is visible immediately by default
    expect(screen.getByTestId('stream-thinking-body')).toBeInTheDocument();
    expect(fullCopyText).toContain(longReasoningParagraphOne.trim());
    expect(fullCopyText).toContain(longReasoningParagraphTwo.trim());
    expect(fullCopyText).not.toContain('…');

    // Global toggle collapses all reasoning blocks and re-expands them
    const globalToggle = screen.getByTestId('stream-thinking-all-toggle');
    expect(globalToggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(globalToggle);
    expect(globalToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('stream-thinking-body')).toBeNull();

    // Individual item toggle re-opens that reasoning block even when global was collapsed
    const itemToggle = screen.getByTestId('stream-thinking-item-toggle');
    await user.click(itemToggle);
    expect(screen.getByTestId('stream-thinking-body')).toBeInTheDocument();

    // Clean middot separators remain intact for copy-paste
    expect(fullCopyText).toContain('실행 결과 · agy · status=ERROR thinking_tokens=18572');
    expect(fullCopyText).toContain(
      '진단 로그 · agy · error: interrupted (중단 신호 수신으로 프로세스가 종료됨)',
    );
  });

  it('collapses consecutive tool calls into one summary row that expands to the original rows', async () => {
    const user = userEvent.setup();
    const commands = ['/bin/zsh -lc "cargo test -p runtime"', '/bin/zsh -lc "rg -n hash_handoff src"', 'cargo build --locked'];
    const structuredText = [
      '[RESPONSE:codex] Checking the runtime first.',
      ...commands.map((command) => `[PLAN:codex] ${command}`),
      '[RESPONSE:codex] All checks pass.',
    ].join('\n');
    const props = { streamKey: 'thread-1', text: structuredText, offset: structuredText.length, statusLabel: 'DONE' };
    const completed = render(<StreamCatchupRenderer {...props} isCompleted={true} isStreaming={false} />);
    const view = within(completed.container);

    const toggle = view.getByTestId('stream-tool-group-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('도구 3회 실행· 명령 2 · 검색 1');
    expect(view.queryAllByText('명령 실행')).toHaveLength(0);
    expect(view.getByText('All checks pass.')).toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const command of commands) {
      expect(view.getByText(command)).toBeInTheDocument();
    }
    expect(view.getAllByText('명령 실행')).toHaveLength(2);
    expect(view.getByText('코드 검색')).toBeInTheDocument();
    completed.unmount();

    // While live, a still-growing trailing group stays collapsed but keeps its latest call visible.
    const liveText = structuredText.slice(0, structuredText.lastIndexOf('\n[RESPONSE:codex]'));
    const live = within(
      render(<StreamCatchupRenderer {...props} text={liveText} offset={liveText.length} isCompleted={false} isStreaming={true} />)
        .container,
    );
    expect(live.getByTestId('stream-tool-group-toggle')).toHaveAttribute('aria-expanded', 'false');
    expect(live.getByText('cargo build --locked')).toBeInTheDocument();
    expect(live.queryByText(commands[0] ?? '')).toBeNull();
  });

  it('keeps an expanded tool group open as calls are appended and keeps step bodies under the step label', async () => {
    const user = userEvent.setup();
    const lines = ['[RESPONSE:agy] agent_response', 'Inspecting the scheduler module', '[PLAN:agy] exec_command: rg foo', '[PLAN:agy] read_file: src/a.ts'];
    const props = { streamKey: 'thread-2', isCompleted: true, isStreaming: false, statusLabel: 'DONE' };
    const firstText = lines.join('\n');
    const rendered = render(<StreamCatchupRenderer {...props} text={firstText} offset={firstText.length} />);
    const view = within(rendered.container);

    const flowText = view.getByTestId('stream-catchup-flow').textContent;
    expect(flowText).toContain('도구 호출 및 코드베이스 탐색 진행 중');
    expect(flowText).toContain('Inspecting the scheduler module');
    expect(view.getByTestId('stream-tool-group-toggle')).toHaveTextContent('검색 1');

    await user.click(view.getByTestId('stream-tool-group-toggle'));
    const grownText = [...lines, '[PLAN:agy] run_command: cargo test'].join('\n');
    rendered.rerender(<StreamCatchupRenderer {...props} text={grownText} offset={grownText.length} />);

    expect(view.getByTestId('stream-tool-group-toggle')).toHaveAttribute('aria-expanded', 'true');
    expect(view.getByText('cargo test')).toBeInTheDocument();
    rendered.unmount();
  });

  it('renders traveling solid-line animations on RUNNING DAG node cards and active stage rails, and stops them when paused', () => {
    const coordinatorNode: DagNodeView = {
      nodeId: 'n1',
      ordinal: 1,
      title: '@coordinator · 설계·조율',
      objective: 'Decompose task waves',
      status: 'active',
      lifecycle: 'active',
      lifecycleReason: null,
      revision: 1,
      evidenceCount: 0,
      snapshotId: 'snap-1',
      waitingOn: [],
      acceptance: ['모델: gemini-4-carbon'],
    };
    const workerNode: DagNodeView = {
      nodeId: 'n2',
      ordinal: 2,
      title: '@worker-1 · 구현',
      objective: 'Implement slices',
      status: 'pending',
      lifecycle: 'pending',
      lifecycleReason: null,
      revision: 1,
      evidenceCount: 0,
      snapshotId: null,
      waitingOn: ['n1'],
      acceptance: ['모델: gemini-4-neon'],
    };

    const resolveVerdict = (node: DagNodeView): DagNodeVerdictView =>
      node.nodeId === 'n1'
        ? {
            status: 'running',
            label: '실행 중',
            shortLabel: '실행 중',
            badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]',
            dotClass: 'bg-[var(--link)]',
            accentVar: 'var(--link)',
          }
        : {
            status: 'pending',
            label: '선행 대기',
            shortLabel: '대기',
            badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
            dotClass: 'bg-[var(--border)]',
            accentVar: 'var(--muted-foreground)',
          };

    const ribbonWidth = 2 * STAGE_COL_WIDTH_PX + STAGE_CONNECTOR_WIDTH_PX;
    const { rerender } = render(
      <DagStudioStageGraph
        layers={[[coordinatorNode], [workerNode]]}
        selectedNodeId="n1"
        zoomPercent={100}
        ribbonSvgWidth={ribbonWidth}
        ribbonSvgHeight={28}
        isPaused={false}
        isRunAborted={false}
        resolveVerdict={resolveVerdict}
        extractModelSubtitle={() => 'gemini-4-carbon'}
        onSelectNode={vi.fn()}
      />,
    );

    expect(screen.getByTestId('dag-node-running-outline-n1')).toBeInTheDocument();
    expect(screen.queryByTestId('dag-node-running-outline-n2')).toBeNull();
    expect(screen.getByTestId('dag-ribbon-running-line-0')).toBeInTheDocument();

    rerender(
      <DagStudioStageGraph
        layers={[[coordinatorNode], [workerNode]]}
        selectedNodeId="n1"
        zoomPercent={100}
        ribbonSvgWidth={ribbonWidth}
        ribbonSvgHeight={28}
        isPaused={true}
        isRunAborted={false}
        resolveVerdict={resolveVerdict}
        extractModelSubtitle={() => 'gemini-4-carbon'}
        onSelectNode={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('dag-node-running-outline-n1')).toBeNull();
    expect(screen.queryByTestId('dag-ribbon-running-line-0')).toBeNull();
  });

  it('vertically centers 1->2->1 diamond DAG nodes and routes 4 cubic-Bezier fan-out/fan-in edges', () => {
    const mkNode = (id: string, ordinal: number, title: string, waitingOn: readonly string[]): DagNodeView => ({
      nodeId: id,
      ordinal,
      title,
      objective: title,
      waitingOn,
      status: ordinal === 1 ? 'active' : 'pending',
      lifecycle: ordinal === 1 ? 'active' : 'pending',
      lifecycleReason: null,
      revision: 1,
      evidenceCount: 0,
      acceptance: [],
      snapshotId: null,
    });
    const coord = mkNode('c1', 1, '@coordinator · 설계·조율', []);
    const w1 = mkNode('w1', 2, '@worker-1 · 구현', ['c1']);
    const w2 = mkNode('w2', 3, '@worker-2 · 구현', ['c1']);
    const v1 = mkNode('v1', 4, '@verifier-1 · 검증', ['w1', 'w2']);

    const layout = computeDagStageGraphLayout({
      layers: [[coord], [w1, w2], [v1]],
      selectedNodeId: 'c1',
      isLiveActive: true,
      statusOf: (n) => (n.nodeId === 'c1' ? 'running' : 'pending'),
      canRetryNode: () => false,
    });

    const coordPos = layout.nodes.find((n) => n.node.nodeId === 'c1');
    const w1Pos = layout.nodes.find((n) => n.node.nodeId === 'w1');
    const w2Pos = layout.nodes.find((n) => n.node.nodeId === 'w2');
    const v1Pos = layout.nodes.find((n) => n.node.nodeId === 'v1');

    expect(coordPos).toBeDefined();
    expect(w1Pos).toBeDefined();
    expect(w2Pos).toBeDefined();
    expect(v1Pos).toBeDefined();

    // Coordinator and Verifier sit symmetrically at the exact vertical midpoint of Worker 1 & Worker 2
    const workerMidpointY = ((w1Pos?.portCenterY ?? 0) + (w2Pos?.portCenterY ?? 0)) / 2;
    expect(coordPos?.portCenterY).toBe(workerMidpointY);
    expect(v1Pos?.portCenterY).toBe(workerMidpointY);

    // 4 real cubic-Bezier edges: 2 fan-out + 2 fan-in
    expect(layout.edges.map((e) => e.key)).toEqual(['c1->w1', 'c1->w2', 'w1->v1', 'w2->v1']);
    for (const edge of layout.edges) {
      expect(edge.pathD).toContain(' C ');
    }
  });

  it('groups only runs of 2+ consecutive tool calls and classifies search commands', () => {
    const items = groupConsecutiveToolCalls([
      { kind: 'plan', body: '/bin/zsh -lc "cargo test -p runtime"' },
      { kind: 'plan', body: '/bin/zsh -lc "rg -n describePlanBody src"' },
      { kind: 'plan', body: "read_file: 'src/a.ts'" },
      { kind: 'plan', body: 'cargo build' },
      { kind: 'response', body: 'Tests pass.' },
      { kind: 'plan', body: 'git status' },
      { kind: 'stderr', body: 'error: interrupted' },
    ]);
    expect(items.map((item) => item.type)).toEqual(['toolGroup', 'entry', 'entry', 'entry']);
    const group = items[0];
    if (group?.type !== 'toolGroup') throw new Error('expected toolGroup');
    expect(group.summary.toolCount).toBe(4);
    expect(describePlanBody('run_command: grep -n "fn x" src/a.rs').visualKind).toBe('search');
    expect(describePlanBody('/bin/zsh -lc "find . -name x"').visualKind).toBe('search');
    expect(describePlanBody('custom_tool: do things').visualKind).toBe('tool');
  });
});
