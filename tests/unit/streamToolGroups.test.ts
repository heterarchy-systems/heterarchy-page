import { describe, expect, it } from 'vitest';
import { describePlanBody, groupConsecutiveToolCalls } from '../../src/renderer/components/center/streamToolGroups';

const plan = (body: string) => ({ kind: 'plan', body });
const prose = (body: string) => ({ kind: 'response', body });

describe('groupConsecutiveToolCalls', () => {
  it('groups only runs of 2+ consecutive tool calls, broken by prose or diagnostics, with per-kind counts', () => {
    const items = groupConsecutiveToolCalls([
      plan('/bin/zsh -lc "cargo test -p runtime"'),
      plan('/bin/zsh -lc "rg -n describePlanBody src"'),
      plan("read_file: 'src/a.ts'"),
      plan('cargo build'),
      prose('Tests pass.'),
      plan('git status'),
      prose('One more check.'),
      plan('web_search: codex jsonl schema'),
      { kind: 'stderr', body: 'error: interrupted' },
      plan('apply_patch: *** Update File: src/lib.rs'),
    ]);

    expect(items.map((item) => item.type)).toEqual(['toolGroup', 'entry', 'entry', 'entry', 'entry', 'entry', 'entry']);
    const group = items[0];
    if (group?.type !== 'toolGroup') {
      throw new Error('expected the leading tool run to be grouped');
    }
    expect(group.startIndex).toBe(0);
    expect(group.members.map((member) => member.index)).toEqual([0, 1, 2, 3]);
    expect(group.summary).toEqual({
      toolCount: 4,
      kindCounts: [
        { kind: 'command', count: 2 },
        { kind: 'search', count: 1 },
        { kind: 'files', count: 1 },
      ],
      lastDetail: 'cargo build',
    });
    // Isolated calls keep their original entry indexes as plain rows.
    expect(items.slice(1).map((item) => (item.type === 'entry' ? item.index : -1))).toEqual([4, 5, 6, 7, 8, 9]);
  });
});

describe('describePlanBody', () => {
  it('classifies search commands as search even behind a command-tool prefix or shell wrapper', () => {
    expect(describePlanBody('run_command: grep -n "fn x" src/a.rs')).toEqual({
      visualKind: 'search',
      detail: 'grep -n "fn x" src/a.rs',
    });
    expect(describePlanBody('exec_command: rg foo')).toEqual({ visualKind: 'search', detail: 'rg foo' });
    expect(describePlanBody('/bin/zsh -lc "find . -name x"').visualKind).toBe('search');
    expect(describePlanBody('run_command: cargo test')).toEqual({ visualKind: 'command', detail: 'cargo test' });
    expect(describePlanBody("read_file: 'src/a.ts'")).toEqual({ visualKind: 'files', detail: 'src/a.ts' });
    expect(describePlanBody('custom_tool: rg foo')).toEqual({ visualKind: 'search', detail: 'rg foo' });
    expect(describePlanBody('custom_tool: do things')).toEqual({ visualKind: 'tool', detail: 'custom_tool: do things' });
  });
});
