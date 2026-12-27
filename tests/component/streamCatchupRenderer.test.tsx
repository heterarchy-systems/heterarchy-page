import '@testing-library/jest-dom/vitest';
import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { StreamCatchupRenderer } from '../../src/renderer/components/center/StreamCatchupRenderer';
import { describePlanBody, groupConsecutiveToolCalls } from '../../src/renderer/components/center/streamToolGroups';

describe('StreamCatchupRenderer & DagStudioStageGraph live UX', () => {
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

    // Stored text of an older run: an unknown tagged line stays readable outside the collapsed tool calls.
    const oldRunText = [...lines, '[SUBAGENT_RESULT:agy:sub-1] status=completed :: 2 paths', '[PLAN:agy] run_command: cargo test'].join('\n');
    rendered.rerender(<StreamCatchupRenderer {...props} streamKey="thread-3" text={oldRunText} offset={oldRunText.length} />);
    expect(view.getByTestId('stream-tool-group-toggle')).toHaveAttribute('aria-expanded', 'false');
    expect(view.getByText('[SUBAGENT_RESULT:agy:sub-1] status=completed :: 2 paths')).toBeVisible();
    rendered.unmount();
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
