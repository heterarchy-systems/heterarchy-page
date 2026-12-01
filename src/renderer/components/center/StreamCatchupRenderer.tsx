import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { MarkdownContent } from '../common/MarkdownContent';
import {
  AutoSparkIcon,
  CheckIcon,
  ChevronRightIcon,
  EditPencilIcon,
  FolderClosedIcon,
  SearchIcon,
  SkillsLayersIcon,
  TerminalIcon,
} from '../icons/MonolineIcons';

export interface StreamCatchupRendererProps {
  readonly streamKey: string;
  readonly text: string;
  readonly offset: number;
  readonly isCompleted: boolean;
  readonly isStreaming: boolean;
  readonly statusLabel: string;
  readonly errorMessage?: string | null | undefined;
}

interface InnerProps {
  readonly text: string;
  readonly offset: number;
  readonly isCompleted: boolean;
  readonly isStreaming: boolean;
  readonly statusLabel: string;
  readonly errorMessage?: string | null | undefined;
}

type StructuredEntryKind = 'init' | 'thinking' | 'plan' | 'response' | 'result' | 'stderr' | 'step';
type PlanVisualKind = 'files' | 'search' | 'edit' | 'command' | 'tool';

interface StructuredStreamEntry {
  readonly kind: StructuredEntryKind;
  readonly engine: string;
  readonly body: string;
  readonly count?: number | undefined;
}

interface ParsedPlanPresentation {
  readonly visualKind: PlanVisualKind;
  readonly label: string;
  readonly detail: string;
}

const TAG_LINE_RE = /^\[(INIT|THINKING|PLAN|RESPONSE|RESULT|STDERR):([a-z0-9_-]+)\]\s?(.*)$/i;
const RAW_TAG_START_RE = /^\[(INIT|THINKING|PLAN|RESPONSE|RESULT|STDERR):/m;

function mapRawTagToKind(rawTag: string): StructuredEntryKind {
  if (rawTag === 'INIT') return 'init';
  if (rawTag === 'THINKING') return 'thinking';
  if (rawTag === 'PLAN') return 'plan';
  if (rawTag === 'RESULT') return 'result';
  return 'stderr';
}

function appendUntaggedLine(entries: StructuredStreamEntry[], rawLine: string): void {
  const last = entries.at(-1);
  if (last === undefined) {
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
  const last = entries.at(-1);
  if (rawTag === 'RESPONSE' && content.trim() === 'agent_response') {
    if (last?.kind === 'step' && last.engine === engine) {
      entries[entries.length - 1] = { ...last, count: (last.count ?? 1) + 1 };
    } else {
      entries.push({ kind: 'step', engine, body: '도구 호출 및 코드베이스 탐색 진행 중', count: 1 });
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

function describePlanBody(rawBody: string): ParsedPlanPresentation {
  const trimmed = rawBody.trim();
  const colonIdx = trimmed.indexOf(':');
  const toolName = colonIdx > 0 ? trimmed.slice(0, colonIdx).trim().toLowerCase() : '';
  const argText = colonIdx > 0 ? stripOuterQuotes(trimmed.slice(colonIdx + 1)) : trimmed;

  if (toolName === 'read_file' || toolName === 'view_file' || toolName === 'list_dir') {
    return { visualKind: 'files', label: '파일 읽기', detail: argText };
  }
  if (toolName === 'edit_file' || toolName === 'write_file' || toolName === 'apply_patch') {
    return { visualKind: 'edit', label: '파일 수정', detail: argText };
  }
  if (toolName === 'search_web' || /^(grep|rg|find)\b/.test(argText)) {
    return { visualKind: 'search', label: '코드 검색', detail: argText };
  }
  if (toolName === 'run_command' || toolName === 'exec_command') {
    return { visualKind: 'command', label: '명령 실행', detail: argText };
  }
  return { visualKind: 'tool', label: '도구 실행', detail: trimmed };
}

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

function formatDiagnosticBody(entry: StructuredStreamEntry): string {
  const trimmed = entry.body.trim();
  if (entry.kind === 'stderr' && /^error:\s*interrupted$/i.test(trimmed)) {
    return `${trimmed} (중단 신호 수신으로 프로세스가 종료됨)`;
  }
  return trimmed;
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
        <span className="font-medium text-[var(--foreground)]/85">추론 과정</span>
        <span className="font-mono text-[11px] opacity-75">{` · ${entry.engine}`}</span>
        <span className="text-[11px] font-medium text-[var(--link)] opacity-85 group-hover:opacity-100">
          {expanded ? '접기' : `전체 펼치기 (${String(Math.max(1, lineCount))}문단)`}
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

function NonThinkingTimelineItem({
  entry,
  showCaret,
}: {
  readonly entry: StructuredStreamEntry;
  readonly showCaret: boolean;
}): ReactElement {
  if (entry.kind === 'response') {
    return (
      <div className="py-1.5 break-words" data-entry-kind="response">
        <MarkdownContent text={entry.body.trimStart()} showTailCaret={showCaret} />
      </div>
    );
  }

  if (entry.kind === 'plan') {
    const plan = describePlanBody(entry.body);
    return (
      <div className="flex min-w-0 items-start gap-2 py-0.5 text-xs" data-entry-kind="plan">
        <span className="mt-0.5 shrink-0">
          <PlanVisualIcon visualKind={plan.visualKind} />
        </span>
        <span className="shrink-0 font-medium text-[var(--foreground)]/85">{plan.label}</span>
        <span className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)]/75">
          {` · ${entry.engine} · `}
        </span>
        <span className="min-w-0 flex-1 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-[var(--muted-foreground)]">
          {plan.detail}
          {showCaret ? <span className="stream-tail-caret" aria-hidden="true" /> : null}
        </span>
      </div>
    );
  }

  if (entry.kind === 'result' || entry.kind === 'stderr') {
    const isErr = entry.kind === 'stderr' || /status=(ERROR|FAILED)/i.test(entry.body);
    const label = entry.kind === 'result' ? '실행 결과' : '진단 로그';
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
          {formatDiagnosticBody(entry)}
          {showCaret ? <span className="stream-tail-caret" aria-hidden="true" /> : null}
        </span>
      </div>
    );
  }

  const stepLabel = entry.kind === 'init' ? '세션 연결' : '분석 스텝';
  const countSuffix = entry.count !== undefined && entry.count > 1 ? ` (${String(entry.count)}회)` : '';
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
        {entry.body}
        {countSuffix}
        {showCaret ? <span className="stream-tail-caret" aria-hidden="true" /> : null}
      </span>
    </div>
  );
}

function StreamCatchupRendererInner({
  text,
  offset,
  isCompleted,
  isStreaming,
  statusLabel,
  errorMessage,
}: InnerProps): ReactElement {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef<boolean>(true);
  const [revealedCount, setRevealedCount] = useState<number>(() => text.length);
  const [allThinkingOpen, setAllThinkingOpen] = useState<boolean>(true);
  const [thinkingOverrides, setThinkingOverrides] = useState<Readonly<Record<number, boolean>>>({});

  const needsTailReveal = !isCompleted && isStreaming && revealedCount < text.length;

  useEffect(() => {
    if (!needsTailReveal) {
      return;
    }
    const targetLength = text.length;
    const timerId = window.setInterval(() => {
      setRevealedCount((current) => Math.min(targetLength, current + 32));
    }, 16);
    return () => {
      window.clearInterval(timerId);
    };
  }, [needsTailReveal, text.length]);

  const visibleText = isCompleted ? text : text.slice(0, Math.max(revealedCount, 0));
  const showCaret = !isCompleted && isStreaming;
  const structuredEntries = useMemo(() => parseStructuredStream(visibleText), [visibleText]);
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
              <span>{allThinkingOpen ? '추론 과정 전체 접기' : '추론 과정 전체 보기'}</span>
            </button>
          ) : null}
        </div>
        <span className="tabular-nums">offset {offset}</span>
      </div>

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
          {structuredEntries.map((entry, idx) => {
            const isLast = idx === structuredEntries.length - 1;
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
                  showCaret={isLast && showCaret}
                />
              );
            }
            return (
              <NonThinkingTimelineItem
                key={`${entry.kind}-${String(idx)}`}
                entry={entry}
                showCaret={isLast && showCaret}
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
              {isStreaming ? '실시간 CLI 출력 스트림을 수신 대기 중입니다...' : '기록된 실행 출력이 없습니다.'}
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
    />
  );
}
