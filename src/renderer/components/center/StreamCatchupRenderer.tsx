import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkdownContent } from '../common/MarkdownContent';
import { McpConnectionProofStrip } from '../common/McpConnectionProofStrip';
import { parseMcpCallLinePayload } from '../../lib/mcpReceiptStreamParser';
import { AutoSparkIcon, CheckIcon, ChevronRightIcon, TerminalIcon } from '../icons/MonolineIcons';
import { PlanTimelineItem, ToolGroupTimelineItem } from './StreamPlanTimeline';
import { groupConsecutiveToolCalls } from './streamToolGroups';

export interface StreamCatchupRendererProps {
  readonly streamKey: string;
  readonly text: string;
  readonly offset: number;
  readonly isCompleted: boolean;
  readonly isStreaming: boolean;
  readonly statusLabel: string;
  readonly errorMessage?: string | null | undefined;
  readonly hideMcpProofStrip?: boolean | undefined;
}

interface InnerProps {
  readonly text: string;
  readonly offset: number;
  readonly isCompleted: boolean;
  readonly isStreaming: boolean;
  readonly statusLabel: string;
  readonly errorMessage?: string | null | undefined;
  readonly hideMcpProofStrip?: boolean | undefined;
}

type StructuredEntryKind =
  | 'init'
  | 'thinking'
  | 'plan'
  | 'mcp_call'
  | 'response'
  | 'result'
  | 'stderr'
  | 'step';

interface StructuredStreamEntry {
  readonly kind: StructuredEntryKind;
  readonly engine: string;
  readonly body: string;
  readonly count?: number | undefined;
}

const TAG_LINE_RE =
  /^\[(INIT|THINKING|PLAN|TOOL|MCP_MOUNT|MCP_CALL|MCP_RECEIPT|RESPONSE|RESULT|STDERR):([a-z0-9_-]+)\]\s?(.*)$/i;
const RAW_TAG_START_RE =
  /^\[(INIT|THINKING|PLAN|TOOL|MCP_MOUNT|MCP_CALL|MCP_RECEIPT|RESPONSE|RESULT|STDERR):/m;

/** A tag this version does not know, such as `[SUBAGENT_INIT:agy]` in the stored text of an older run. */
const UNKNOWN_TAG_RE = /^\[[A-Z][A-Z0-9_]*:[^\]]+\]/;

function mapRawTagToKind(rawTag: string): StructuredEntryKind {
  if (rawTag === 'INIT') return 'init';
  if (rawTag === 'THINKING') return 'thinking';
  if (rawTag === 'PLAN' || rawTag === 'TOOL') return 'plan';
  if (rawTag === 'MCP_CALL') return 'mcp_call';
  if (rawTag === 'RESULT') return 'result';
  return 'stderr';
}

function appendUntaggedLine(entries: StructuredStreamEntry[], rawLine: string): void {
  const last = entries.at(-1);
  // A tool-call row is collapsed, so an unknown tagged line after it gets its own visible text.
  if (last === undefined || (last.kind === 'plan' && UNKNOWN_TAG_RE.test(rawLine))) {
    entries.push({ kind: 'response', engine: 'cli', body: rawLine });
    return;
  }
  entries[entries.length - 1] = {
    ...last,
    body: last.body.length > 0 ? `${last.body}\n${rawLine}` : rawLine,
  };
}

function appendTaggedEntry(
  entries: StructuredStreamEntry[],
  rawTag: string,
  engine: string,
  content: string,
): void {
  if (rawTag === 'MCP_MOUNT' || rawTag === 'MCP_RECEIPT') {
    return;
  }
  const last = entries.at(-1);
  if (rawTag === 'RESPONSE' && content.trim() === 'agent_response') {
    if (last?.kind === 'step' && last.engine === engine) {
      entries[entries.length - 1] = { ...last, count: (last.count ?? 1) + 1 };
    } else {
      entries.push({ kind: 'step', engine, body: '', count: 1 });
    }
    return;
  }
  if (rawTag === 'RESPONSE') {
    if (last?.kind === 'response' && last.engine === engine) {
      entries[entries.length - 1] = { ...last, body: `${last.body}${content}` };
    } else {
      entries.push({ kind: 'response', engine, body: content });
    }
    return;
  }
  if (rawTag === 'THINKING' && last?.kind === 'thinking' && last.engine === engine) {
    const separator = last.body.length > 0 ? '\n\n' : '';
    entries[entries.length - 1] = { ...last, body: `${last.body}${separator}${content.trim()}` };
    return;
  }
  entries.push({ kind: mapRawTagToKind(rawTag), engine, body: content });
}

function parseStructuredStream(rawText: string): readonly StructuredStreamEntry[] | null {
  if (!RAW_TAG_START_RE.test(rawText)) {
    return null;
  }
  const entries: StructuredStreamEntry[] = [];
  for (const rawLine of rawText.split('\n')) {
    if (rawLine.length === 0) {
      const last = entries.at(-1);
      if (last?.kind === 'response' || last?.kind === 'thinking') {
        entries[entries.length - 1] = { ...last, body: `${last.body}\n` };
      }
      continue;
    }
    const match = TAG_LINE_RE.exec(rawLine);
    if (match === null) {
      appendUntaggedLine(entries, rawLine);
      continue;
    }
    const rawTag = (match[1] ?? '').toUpperCase();
    const engine = (match[2] ?? 'cli').toLowerCase();
    appendTaggedEntry(entries, rawTag, engine, match[3] ?? '');
  }
  return entries;
}

function formatDiagnosticBody(entry: StructuredStreamEntry, interruptedSuffix: string): string {
  const trimmed = entry.body.trim();
  if (entry.kind === 'stderr' && /^error:\s*interrupted$/i.test(trimmed)) {
    return `${trimmed} ${interruptedSuffix}`;
  }
  return trimmed;
}

/** Step rows show the localized tool-step label, followed by any untagged lines appended to the step. */
function stepEntryText(entry: StructuredStreamEntry, toolStepLabel: string, countSuffix: string): string {
  if (entry.kind !== 'step') {
    return `${entry.body}${countSuffix}`;
  }
  const body = entry.body.trim();
  return body.length > 0 ? `${toolStepLabel}${countSuffix}\n${body}` : `${toolStepLabel}${countSuffix}`;
}

function ThinkingTimelineItem({
  entry,
  expanded,
  onToggle,
  showCaret,
}: {
  readonly entry: StructuredStreamEntry;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly showCaret: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const lineCount = entry.body.split('\n').filter((line) => line.trim().length > 0).length;
  return (
    <div className="space-y-1 py-1" data-entry-kind="thinking">
      <button
        type="button"
        data-testid="stream-thinking-item-toggle"
        aria-expanded={expanded}
        onClick={onToggle}
        className="group inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)]"
      >
        <ChevronRightIcon
          className={`size-3.5 shrink-0 transition-transform duration-150 ${
            expanded ? 'rotate-90 text-[var(--foreground)]' : ''
          }`}
        />
        <AutoSparkIcon className="size-3.5 shrink-0 text-[var(--debate-lavender-accent)]" />
        <span className="font-medium text-[var(--foreground)]/85">{t('stream.thinking')}</span>
        <span className="font-mono text-[11px] opacity-75">{` · ${entry.engine}`}</span>
        <span className="text-[11px] font-medium text-[var(--link)] opacity-85 group-hover:opacity-100">
          {expanded ? t('stream.collapse') : t('stream.expandParagraphs', { count: Math.max(1, lineCount) })}
        </span>
      </button>

      {expanded ? (
        <p
          data-testid="stream-thinking-body"
          className="pl-5 whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--muted-foreground)]"
        >
          {entry.body.trim()}
          {showCaret ? <span className="stream-tail-caret" aria-hidden="true" /> : null}
        </p>
      ) : null}
    </div>
  );
}

function McpCallTimelineItem({
  entry,
  showCaret,
}: {
  readonly entry: StructuredStreamEntry;
  readonly showCaret: boolean;
}): ReactElement {
  const parsed = parseMcpCallLinePayload(entry.body);
  const statusLower = parsed?.status?.toLowerCase() ?? '';
  const isErr =
    statusLower.includes('fail') || statusLower.includes('error') || statusLower.includes('denied');
  const title = parsed?.itemType ?? parsed?.actionLabel ?? entry.body.trim();
  const detail = parsed?.detail;
  const statusTag =
    parsed?.status !== null && parsed?.status !== undefined ? ` [${parsed.status}]` : '';
  const detailSuffix =
    detail !== null && detail !== undefined ? ` — ${detail}` : '';
  return (
    <div
      className={`flex min-w-0 items-start gap-2 py-0.5 text-xs font-mono ${
        isErr ? 'text-[var(--error)]' : 'text-[var(--muted-foreground)]'
      }`}
      data-entry-kind="mcp_call"
    >
      <span
        className={`mt-1.5 size-1.5 shrink-0 rounded-full ${
          isErr ? 'bg-[var(--error)]' : 'bg-[var(--success)]'
        }`}
        aria-hidden="true"
      />
      <span className="shrink-0 font-sans font-medium text-[var(--foreground)]/85">MCP</span>
      <span className="shrink-0 opacity-75">{` · ${entry.engine} · `}</span>
      <span className="min-w-0 flex-1 whitespace-pre-wrap break-words leading-relaxed">
        <span className="font-semibold text-[var(--foreground)]">{title}</span>
        {statusTag}
        {detailSuffix}
        {showCaret ? <span className="stream-tail-caret" aria-hidden="true" /> : null}
      </span>
    </div>
  );
}

function NonThinkingTimelineItem({
  entry,
  showCaret,
}: {
  readonly entry: StructuredStreamEntry;
  readonly showCaret: boolean;
}): ReactElement {
  const { t } = useTranslation();
  if (entry.kind === 'response') {
    return (
      <div className="py-1.5 break-words" data-entry-kind="response">
        <MarkdownContent text={entry.body.trimStart()} showTailCaret={showCaret} />
      </div>
    );
  }

  if (entry.kind === 'plan') {
    return <PlanTimelineItem entry={entry} showCaret={showCaret} />;
  }

  if (entry.kind === 'mcp_call') {
    return <McpCallTimelineItem entry={entry} showCaret={showCaret} />;
  }

  if (entry.kind === 'result' || entry.kind === 'stderr') {
    const isErr = entry.kind === 'stderr' || /status=(ERROR|FAILED)/i.test(entry.body);
    const label = t(entry.kind === 'result' ? 'stream.result' : 'stream.diagnostics');
    const textColor = isErr ? 'text-[var(--error)]' : 'text-[var(--muted-foreground)]';
    return (
      <div
        className={`flex min-w-0 items-start gap-2 py-0.5 text-xs font-mono ${textColor}`}
        data-entry-kind={entry.kind}
      >
        {isErr ? (
          <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--error)]" aria-hidden="true" />
        ) : (
          <span className="mt-0.5 shrink-0 text-[var(--success)]">
            <CheckIcon className="size-3.5" />
          </span>
        )}
        <span className="shrink-0 font-sans font-medium">{label}</span>
        <span className="shrink-0 opacity-75">{` · ${entry.engine} · `}</span>
        <span className="min-w-0 flex-1 whitespace-pre-wrap break-words leading-relaxed">
          {formatDiagnosticBody(entry, t('stream.interrupted'))}
          {showCaret ? <span className="stream-tail-caret" aria-hidden="true" /> : null}
        </span>
      </div>
    );
  }

  const stepLabel = t(entry.kind === 'init' ? 'stream.sessionInit' : 'stream.analysisStep');
  const countSuffix = entry.count !== undefined && entry.count > 1 ? t('stream.countSuffix', { count: entry.count }) : '';
  return (
    <div
      className="flex min-w-0 items-start gap-2 py-0.5 text-xs text-[var(--muted-foreground)]"
      data-entry-kind={entry.kind}
    >
      <span className="mt-0.5 shrink-0">
        <TerminalIcon className="size-3.5 text-[var(--muted-foreground)]" />
      </span>
      <span className="shrink-0 font-medium text-[var(--foreground)]/80">{stepLabel}</span>
      <span className="shrink-0 font-mono text-[11px] opacity-75">{` · ${entry.engine} · `}</span>
      <span className="min-w-0 flex-1 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words">
        {stepEntryText(entry, t('stream.toolStep'), countSuffix)}
        {showCaret ? <span className="stream-tail-caret" aria-hidden="true" /> : null}
      </span>
    </div>
  );
}

// Every tick parses the whole visible text again, so the tail grows in few, larger steps (2,000 characters/s).
// Growing text restarts the tick, so it must stay well below the store's 50 ms between delta updates.
const REVEAL_TICK_MS = 32;
const REVEAL_CHARS_PER_TICK = 64;

function StreamCatchupRendererInner({
  text,
  offset,
  isCompleted,
  isStreaming,
  statusLabel,
  errorMessage,
  hideMcpProofStrip = false,
}: InnerProps): ReactElement {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef<boolean>(true);
  const [revealedCount, setRevealedCount] = useState<number>(() => text.length);
  const [allThinkingOpen, setAllThinkingOpen] = useState<boolean>(true);
  const [thinkingOverrides, setThinkingOverrides] = useState<Readonly<Record<number, boolean>>>({});
  const [toolGroupOverrides, setToolGroupOverrides] = useState<Readonly<Record<number, boolean>>>({});

  const needsTailReveal = !isCompleted && isStreaming && revealedCount < text.length;

  useEffect(() => {
    if (!needsTailReveal) {
      return;
    }
    const targetLength = text.length;
    const timerId = window.setInterval(() => {
      setRevealedCount((current) => Math.min(targetLength, current + REVEAL_CHARS_PER_TICK));
    }, REVEAL_TICK_MS);
    return () => {
      window.clearInterval(timerId);
    };
  }, [needsTailReveal, text.length]);

  const visibleText = isCompleted ? text : text.slice(0, Math.max(revealedCount, 0));
  const showCaret = !isCompleted && isStreaming;
  const structuredEntries = useMemo(() => parseStructuredStream(visibleText), [visibleText]);
  const timelineItems = useMemo(
    () => (structuredEntries === null ? [] : groupConsecutiveToolCalls(structuredEntries)),
    [structuredEntries],
  );
  const hasThinkingEntries = useMemo(
    () => structuredEntries?.some((entry) => entry.kind === 'thinking') === true,
    [structuredEntries],
  );

  useEffect(() => {
    const scrollParent = rootRef.current?.closest('.codex-scroll');
    if (!(scrollParent instanceof HTMLElement)) {
      return undefined;
    }
    const onScroll = (): void => {
      const gap = scrollParent.scrollHeight - scrollParent.clientHeight - scrollParent.scrollTop;
      stickToBottomRef.current = gap <= 48;
    };
    scrollParent.addEventListener('scroll', onScroll, { passive: true });
    if (isStreaming && stickToBottomRef.current) {
      scrollParent.scrollTop = scrollParent.scrollHeight;
    }
    return () => {
      scrollParent.removeEventListener('scroll', onScroll);
    };
  }, [isStreaming, visibleText.length]);

  const handleToggleAllThinking = (): void => {
    const nextOpen = !allThinkingOpen;
    setAllThinkingOpen(nextOpen);
    setThinkingOverrides({});
  };

  return (
    <div
      ref={rootRef}
      className="space-y-2.5"
      data-testid="stream-catchup-renderer"
      data-offset={offset}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)] font-mono">
        <div className="flex items-center gap-2.5">
          <span>{statusLabel}</span>
          {hasThinkingEntries ? (
            <button
              type="button"
              data-testid="stream-thinking-all-toggle"
              aria-expanded={allThinkingOpen}
              onClick={handleToggleAllThinking}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--secondary)]/80 px-2 py-0.5 font-sans text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
            >
              <AutoSparkIcon className="size-3 shrink-0 text-[var(--debate-lavender-accent)]" />
              <span>{t(allThinkingOpen ? 'stream.collapseAllThinking' : 'stream.showAllThinking')}</span>
            </button>
          ) : null}
        </div>
        <span className="tabular-nums">offset {offset}</span>
      </div>

      {!hideMcpProofStrip ? <McpConnectionProofStrip streamText={visibleText} compact /> : null}

      {errorMessage !== undefined && errorMessage !== null ? (
        <div
          role="alert"
          className="px-3 py-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
        >
          {errorMessage}
        </div>
      ) : null}

      {structuredEntries !== null ? (
        <div
          data-testid="stream-catchup-flow"
          className="space-y-1.5 min-h-[4rem] select-text bg-transparent"
        >
          {timelineItems.map((item, itemIdx) => {
            const isLastItem = itemIdx === timelineItems.length - 1;
            if (item.type === 'toolGroup') {
              const isLiveTail = isLastItem && showCaret;
              const isOpen = toolGroupOverrides[item.startIndex] ?? false;
              return (
                <ToolGroupTimelineItem
                  key={`tool-group-${String(item.startIndex)}`}
                  members={item.members}
                  summary={item.summary}
                  expanded={isOpen}
                  onToggle={() => {
                    setToolGroupOverrides((prev) => ({ ...prev, [item.startIndex]: !isOpen }));
                  }}
                  isLiveTail={isLiveTail}
                  showCaret={isLiveTail}
                />
              );
            }
            const { entry, index: idx } = item;
            if (entry.kind === 'thinking') {
              const isOpen = thinkingOverrides[idx] ?? allThinkingOpen;
              return (
                <ThinkingTimelineItem
                  key={`thinking-${String(idx)}`}
                  entry={entry}
                  expanded={isOpen}
                  onToggle={() => {
                    setThinkingOverrides((prev) => ({ ...prev, [idx]: !isOpen }));
                  }}
                  showCaret={isLastItem && showCaret}
                />
              );
            }
            return (
              <NonThinkingTimelineItem
                key={`${entry.kind}-${String(idx)}`}
                entry={entry}
                showCaret={isLastItem && showCaret}
              />
            );
          })}
        </div>
      ) : (
        <div className="min-h-[4rem] break-words select-text">
          {visibleText.length > 0 ? (
            <MarkdownContent text={visibleText} showTailCaret={showCaret} />
          ) : (
            <span className="text-xs text-[var(--muted-foreground)]">
              {t(isStreaming ? 'stream.waiting' : 'stream.noOutput')}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Stateful catch-up and live character-tail renderer.
 * Keyed by `streamKey` so switching nodes preserves the store's caught-up offset immediately
 * and animates only newly arriving delta characters.
 */
export function StreamCatchupRenderer(props: StreamCatchupRendererProps): ReactElement {
  return (
    <StreamCatchupRendererInner
      key={props.streamKey}
      text={props.text}
      offset={props.offset}
      isCompleted={props.isCompleted}
      isStreaming={props.isStreaming}
      statusLabel={props.statusLabel}
      errorMessage={props.errorMessage}
      hideMcpProofStrip={props.hideMcpProofStrip}
    />
  );
}
