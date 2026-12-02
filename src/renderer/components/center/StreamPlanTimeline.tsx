import { useId, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ChevronRightIcon,
  EditPencilIcon,
  FolderClosedIcon,
  SearchIcon,
  SkillsLayersIcon,
  TerminalIcon,
} from '../icons/MonolineIcons';
import { describePlanBody, type IndexedEntry, type PlanVisualKind, type ToolGroupSummary } from './streamToolGroups';

interface PlanEntryView {
  readonly engine: string;
  readonly body: string;
}

const PLAN_LABEL_KEYS = {
  files: 'stream.plan.files',
  edit: 'stream.plan.edit',
  search: 'stream.plan.search',
  command: 'stream.plan.command',
  tool: 'stream.plan.tool',
} as const satisfies Record<PlanVisualKind, string>;

const TOOL_GROUP_KIND_KEYS = {
  files: 'stream.toolGroup.kind.files',
  edit: 'stream.toolGroup.kind.edit',
  search: 'stream.toolGroup.kind.search',
  command: 'stream.toolGroup.kind.command',
  tool: 'stream.toolGroup.kind.tool',
} as const satisfies Record<PlanVisualKind, string>;

const PLAN_DETAIL_COLLAPSE_CHARS = 160;

function PlanVisualIcon({ visualKind }: { readonly visualKind: PlanVisualKind }): ReactElement {
  switch (visualKind) {
    case 'files':
      return <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />;
    case 'search':
      return <SearchIcon className="size-3.5 shrink-0 text-[var(--debate-butter-accent)]" />;
    case 'edit':
      return <EditPencilIcon className="size-3.5 shrink-0 text-[var(--link)]" />;
    case 'command':
      return <TerminalIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />;
    case 'tool':
      return <SkillsLayersIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />;
  }
}

/** Tool/command row: long commands collapse to two lines with an explicit expand toggle. */
export function PlanTimelineItem({
  entry,
  showCaret,
}: {
  readonly entry: PlanEntryView;
  readonly showCaret: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const plan = describePlanBody(entry.body);
  const isLong = plan.detail.length > PLAN_DETAIL_COLLAPSE_CHARS || plan.detail.includes('\n');
  return (
    <div className="flex min-w-0 items-start gap-2 py-0.5 text-xs" data-entry-kind="plan">
      <span className="mt-0.5 shrink-0">
        <PlanVisualIcon visualKind={plan.visualKind} />
      </span>
      <span className="shrink-0 font-medium text-[var(--foreground)]/85">{t(PLAN_LABEL_KEYS[plan.visualKind])}</span>
      <span className="shrink-0 text-[11px] text-[var(--muted-foreground)]/75">{entry.engine}</span>
      <span className="min-w-0 flex-1">
        <span
          className={`font-mono text-[11px] leading-relaxed break-words text-[var(--muted-foreground)] ${
            isLong && !expanded ? 'line-clamp-2' : 'block whitespace-pre-wrap'
          }`}
        >
          {plan.detail}
          {showCaret ? <span className="stream-tail-caret" aria-hidden="true" /> : null}
        </span>
        {isLong ? (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => {
              setExpanded((prev) => !prev);
            }}
            className="mt-0.5 cursor-pointer rounded-lg text-[11px] text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
          >
            {t(expanded ? 'stream.collapse' : 'stream.showFullCommand')}
          </button>
        ) : null}
      </span>
    </div>
  );
}

/**
 * Two or more consecutive tool calls collapsed into one summary row. Expanding shows the unchanged rows.
 * While the group is the live tail of a running stream and still collapsed, its latest row stays visible
 * below the summary so progress remains observable.
 */
export function ToolGroupTimelineItem({
  members,
  summary,
  expanded,
  onToggle,
  isLiveTail,
  showCaret,
}: {
  readonly members: readonly IndexedEntry<PlanEntryView>[];
  readonly summary: ToolGroupSummary;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly isLiveTail: boolean;
  readonly showCaret: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const rowsId = useId();
  const latest = members.at(-1);
  const visibleRows = expanded ? members : isLiveTail && latest !== undefined ? [latest] : [];
  const kindText = summary.kindCounts.map(({ kind, count }) => t(TOOL_GROUP_KIND_KEYS[kind], { count })).join(' · ');
  return (
    <div className="space-y-0.5" data-entry-kind="tool-group">
      <button
        type="button"
        data-testid="stream-tool-group-toggle"
        aria-expanded={expanded}
        aria-controls={rowsId}
        onClick={onToggle}
        className="group flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-lg py-0.5 text-left text-xs text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)]"
      >
        <ChevronRightIcon
          className={`size-3.5 shrink-0 transition-transform duration-150 ${expanded ? 'rotate-90 text-[var(--foreground)]' : ''}`}
        />
        <TerminalIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
        <span className="shrink-0 font-medium text-[var(--foreground)]/85">
          {t('stream.toolGroup.summary', { count: summary.toolCount })}
        </span>
        {kindText.length > 0 ? <span className="shrink-0 text-[11px]">{`· ${kindText}`}</span> : null}
        {!expanded && !isLiveTail ? (
          <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--muted-foreground)]/75">
            {summary.lastDetail}
          </span>
        ) : null}
      </button>
      <div
        id={rowsId}
        hidden={visibleRows.length === 0}
        className="ml-1.5 space-y-0.5 border-l border-[var(--card-border)] pl-3"
      >
        {visibleRows.map((member) => (
          <PlanTimelineItem
            key={`plan-${String(member.index)}`}
            entry={member.entry}
            showCaret={showCaret && member === latest}
          />
        ))}
      </div>
    </div>
  );
}
