/**
 * Pure presentation helpers for `[PLAN:<engine>]` tool-call rows in the structured stream timeline:
 * per-row tool classification and collapsing of consecutive tool-call runs into one summary group.
 */

export type PlanVisualKind = 'files' | 'search' | 'edit' | 'command' | 'tool';

interface ParsedPlanPresentation {
  readonly visualKind: PlanVisualKind;
  readonly detail: string;
}

/** Order in which per-kind counts appear in a group summary. */
const PLAN_KIND_SUMMARY_ORDER: readonly PlanVisualKind[] = ['command', 'search', 'files', 'edit', 'tool'];

const NAMED_TOOL_KINDS: Readonly<Record<string, PlanVisualKind>> = {
  read_file: 'files',
  view_file: 'files',
  list_dir: 'files',
  edit_file: 'edit',
  write_file: 'edit',
  apply_patch: 'edit',
  file_change: 'edit',
  search_web: 'search',
  web_search: 'search',
  run_command: 'command',
  exec_command: 'command',
};

const TOOL_NAME_RE = /^[a-z][a-z0-9_]*$/;
const SEARCH_COMMAND_RE = /^(grep|rg|find)\b/;
const SHELL_WRAPPER_RE = /^(?:\/(?:usr\/)?bin\/)?(?:ba|z)?sh\s+-l?c\s+/;

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/** A bare shell command (no `tool_name:` prefix), e.g. Codex `/bin/zsh -lc "rg -n foo"` or `cargo test`. */
function describeBareCommand(commandText: string): ParsedPlanPresentation {
  const shellBody = stripOuterQuotes(commandText.replace(SHELL_WRAPPER_RE, ''));
  return { visualKind: SEARCH_COMMAND_RE.test(shellBody) ? 'search' : 'command', detail: commandText };
}

export function describePlanBody(rawBody: string): ParsedPlanPresentation {
  const trimmed = rawBody.trim();
  const colonIdx = trimmed.indexOf(':');
  const toolName = colonIdx > 0 ? trimmed.slice(0, colonIdx).trim().toLowerCase() : '';
  if (!TOOL_NAME_RE.test(toolName)) {
    return describeBareCommand(trimmed);
  }
  const argText = stripOuterQuotes(trimmed.slice(colonIdx + 1));
  const namedKind = NAMED_TOOL_KINDS[toolName];
  if (namedKind === 'command') {
    // `run_command: grep …` / agy `exec_command: rg …` are searches, as for a bare shell command.
    return describeBareCommand(argText);
  }
  if (namedKind !== undefined) {
    return { visualKind: namedKind, detail: argText };
  }
  if (SEARCH_COMMAND_RE.test(argText)) {
    return { visualKind: 'search', detail: argText };
  }
  return { visualKind: 'tool', detail: trimmed };
}

export interface IndexedEntry<E> {
  readonly entry: E;
  /** Position in the parsed entry list; stable while the stream only appends. */
  readonly index: number;
}

export interface ToolGroupSummary {
  readonly toolCount: number;
  readonly kindCounts: readonly { readonly kind: PlanVisualKind; readonly count: number }[];
  /** Detail of the most recent tool call, for a short collapsed preview. */
  readonly lastDetail: string;
}

export type StreamTimelineItem<E> =
  | ({ readonly type: 'entry' } & IndexedEntry<E>)
  | {
      readonly type: 'toolGroup';
      /** Index of the first tool call; stable identity for the group's expand state. */
      readonly startIndex: number;
      readonly members: readonly IndexedEntry<E>[];
      readonly summary: ToolGroupSummary;
    };

interface TimelineEntryLike {
  readonly kind: string;
  readonly body: string;
}

function summarizeToolRun<E extends TimelineEntryLike>(members: readonly IndexedEntry<E>[]): ToolGroupSummary {
  const counts = new Map<PlanVisualKind, number>();
  let lastDetail = '';
  for (const member of members) {
    const plan = describePlanBody(member.entry.body);
    counts.set(plan.visualKind, (counts.get(plan.visualKind) ?? 0) + 1);
    lastDetail = plan.detail;
  }
  const kindCounts = PLAN_KIND_SUMMARY_ORDER.flatMap((kind) => {
    const count = counts.get(kind) ?? 0;
    return count > 0 ? [{ kind, count }] : [];
  });
  return { toolCount: members.length, kindCounts, lastDetail };
}

/**
 * Collapses every run of two or more consecutive `plan` entries into one `toolGroup` item.
 * Any other entry kind (prose, reasoning, results, diagnostics) ends the run and stays a standalone row,
 * and an isolated tool call is kept as a plain entry.
 */
export function groupConsecutiveToolCalls<E extends TimelineEntryLike>(
  entries: readonly E[],
): readonly StreamTimelineItem<E>[] {
  const items: StreamTimelineItem<E>[] = [];
  let run: IndexedEntry<E>[] = [];
  const flushRun = (): void => {
    const first = run[0];
    if (first !== undefined && run.length >= 2) {
      items.push({ type: 'toolGroup', startIndex: first.index, members: run, summary: summarizeToolRun(run) });
    } else if (first !== undefined) {
      items.push({ type: 'entry', ...first });
    }
    run = [];
  };
  entries.forEach((entry, index) => {
    if (entry.kind === 'plan') {
      run.push({ entry, index });
      return;
    }
    flushRun();
    items.push({ type: 'entry', entry, index });
  });
  flushRun();
  return items;
}
