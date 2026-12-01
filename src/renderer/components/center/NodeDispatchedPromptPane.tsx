import { useState, type ReactElement } from 'react';
import { MarkdownContent } from '../common/MarkdownContent';
import { CheckIcon, CopyIcon, TerminalIcon } from '../icons/MonolineIcons';
import type {
  NodeDispatchedPromptView,
  NodePromptDeliveryPhase,
  NodePromptMessageItem,
} from './nodeDispatchedPrompt';

type PromptViewMode = 'structured' | 'raw';

const LEADING_MENTION_LINE_RE = /^@[a-z0-9][a-z0-9_-]{0,23}(?:\s+\[[a-z-]+\])?\r?\n+/i;
const LEADING_CHUNK_TAG_RE = /^\[실행 계획 컨텍스트\s+(\d+\/\d+)\]\r?\n+/;
const INLINE_CHUNK_TAG_RE = /(?:^|\r?\n)\[실행 계획 컨텍스트\s+\d+\/\d+\]\r?\n/g;

function deliveryPhasePresentation(phase: NodePromptDeliveryPhase): {
  readonly label: string;
  readonly badgeClass: string;
  readonly showLiveDot: boolean;
} {
  switch (phase) {
    case 'executing':
      return {
        label: '현재 실행 중인 입력 프롬프트',
        badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]',
        showLiveDot: true,
      };
    case 'delivered':
      return {
        label: '전달 완료된 실행 프롬프트',
        badgeClass: 'bg-[var(--secondary)] text-[var(--foreground)]',
        showLiveDot: false,
      };
    case 'queued':
      return {
        label: '실행 대기 프롬프트',
        badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
        showLiveDot: false,
      };
  }
}

function cleanBriefForMarkdown(rawBrief: string): string {
  const withoutChunks = rawBrief.replace(INLINE_CHUNK_TAG_RE, '\n').trim();
  const withoutMention = withoutChunks.replace(LEADING_MENTION_LINE_RE, '').trim();
  return withoutMention.length > 0 ? withoutMention : rawBrief.trim();
}

function parseWakeupCardMarkdown(rawBody: string): {
  readonly chunkLabel: string | null;
  readonly markdownText: string;
} {
  const trimmed = rawBody.trim();
  const withoutLeadingMention = trimmed.replace(LEADING_MENTION_LINE_RE, '').trim();
  const chunkMatch = LEADING_CHUNK_TAG_RE.exec(withoutLeadingMention);
  if (chunkMatch !== null) {
    const label = chunkMatch[1] ?? null;
    const rest = withoutLeadingMention.slice(chunkMatch[0].length).trim();
    return {
      chunkLabel: label !== null ? `컨텍스트 ${label}` : null,
      markdownText: rest.length > 0 ? rest : withoutLeadingMention,
    };
  }
  return {
    chunkLabel: null,
    markdownText: withoutLeadingMention.length > 0 ? withoutLeadingMention : trimmed,
  };
}

function PromptWakeupMessageCard({
  item,
}: {
  readonly item: NodePromptMessageItem;
}): ReactElement {
  const parsed = parseWakeupCardMarkdown(item.body);
  return (
    <article
      data-testid={`node-prompt-message-seq-${String(item.sequence)}`}
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)]/50 pb-2 font-mono text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-semibold text-[var(--foreground)] tabular-nums">
            #{String(item.sequence)}
          </span>
          <span className="font-semibold text-[var(--foreground)]">
            @{item.authorRosterName}
          </span>
          <span className="text-[var(--muted-foreground)]">-&gt;</span>
          <span
            className={
              item.isDirectMention
                ? 'font-semibold text-[var(--link)]'
                : 'text-[var(--muted-foreground)]'
            }
          >
            {item.targetLabel}
          </span>
          {parsed.chunkLabel !== null ? (
            <span className="rounded-lg bg-[var(--sidebar)] px-1.5 py-0.5 text-[var(--muted-foreground)] tabular-nums">
              {parsed.chunkLabel}
            </span>
          ) : null}
        </div>
        {item.isDirectMention ? (
          <span className="rounded-full bg-[var(--link-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--link)]">
            직접 호출
          </span>
        ) : null}
      </div>
      <MarkdownContent text={parsed.markdownText} />
    </article>
  );
}

function PromptToolbar({
  prompt,
  viewMode,
  copied,
  onChangeViewMode,
  onCopy,
}: {
  readonly prompt: NodeDispatchedPromptView;
  readonly viewMode: PromptViewMode;
  readonly copied: boolean;
  readonly onChangeViewMode: (next: PromptViewMode) => void;
  readonly onCopy: () => void;
}): ReactElement {
  const phaseBadge = deliveryPhasePresentation(prompt.deliveryPhase);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)]/70 bg-[var(--sidebar)]/40 px-3.5 py-2.5">
      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
        <span
          data-testid="node-prompt-delivery-badge"
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold ${phaseBadge.badgeClass}`}
        >
          {phaseBadge.showLiveDot ? (
            <span className="size-1.5 rounded-full bg-[var(--link)] animate-pulse" aria-hidden="true" />
          ) : null}
          <span>{phaseBadge.label}</span>
        </span>
        <span className="font-semibold text-[var(--foreground)]">{prompt.rosterLabel}</span>
        <span className="text-[var(--muted-foreground)]">· {prompt.roleLabel}</span>
        {prompt.modelLabel !== null ? (
          <span className="text-[var(--muted-foreground)]">· {prompt.modelLabel}</span>
        ) : null}
        {prompt.seqWindowLabel !== null ? (
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[var(--foreground)] tabular-nums">
            {prompt.seqWindowLabel}
          </span>
        ) : null}
        <span className="text-[var(--muted-foreground)] tabular-nums">
          {prompt.byteLength.toLocaleString()}B
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <div
          role="group"
          aria-label="프롬프트 표시 형식"
          className="inline-flex items-center rounded-full bg-[var(--secondary)] p-0.5 text-[11px]"
        >
          <button
            type="button"
            data-testid="node-prompt-mode-structured"
            aria-pressed={viewMode === 'structured'}
            onClick={() => {
              onChangeViewMode('structured');
            }}
            className={`cursor-pointer rounded-full px-2.5 py-0.5 font-medium transition-colors duration-150 ${
              viewMode === 'structured'
                ? 'bg-[var(--background)] font-semibold text-[var(--foreground)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            마크다운
          </button>
          <button
            type="button"
            data-testid="node-prompt-mode-raw"
            aria-pressed={viewMode === 'raw'}
            onClick={() => {
              onChangeViewMode('raw');
            }}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 font-medium transition-colors duration-150 ${
              viewMode === 'raw'
                ? 'bg-[var(--background)] font-semibold text-[var(--foreground)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <TerminalIcon className="size-3 shrink-0" />
            <span>CLI 원문</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="node-prompt-copy-button"
          onClick={onCopy}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors duration-150"
        >
          {copied ? (
            <CheckIcon className="size-3 text-[var(--success)]" />
          ) : (
            <CopyIcon className="size-3 text-[var(--muted-foreground)]" />
          )}
          <span>{copied ? '복사됨' : '복사'}</span>
        </button>
      </div>
    </div>
  );
}

export function NodeDispatchedPromptPane({
  prompt,
}: {
  readonly prompt: NodeDispatchedPromptView;
}): ReactElement {
  const [viewMode, setViewMode] = useState<PromptViewMode>('structured');
  const [copied, setCopied] = useState(false);

  const handleCopy = (): void => {
    void globalThis.navigator.clipboard
      .writeText(prompt.assembledPromptText)
      .then(() => {
        setCopied(true);
        globalThis.setTimeout(() => {
          setCopied(false);
        }, 1600);
      })
      .catch(() => undefined);
  };

  const policySummary =
    prompt.approvalLabel !== null
      ? `${prompt.subagentPolicyLabel} · ${prompt.approvalLabel}`
      : prompt.subagentPolicyLabel;

  return (
    <div data-testid="node-dispatched-prompt-pane" className="space-y-4">
      <PromptToolbar
        prompt={prompt}
        viewMode={viewMode}
        copied={copied}
        onChangeViewMode={setViewMode}
        onCopy={handleCopy}
      />

      {viewMode === 'raw' ? (
        <section className="rounded-2xl border border-[var(--border)]/70 bg-[var(--sidebar)]/55 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--muted-foreground)]">
            <span className="font-semibold text-[var(--foreground)]">
              CLI 프로세스 전달 프롬프트 원문 (Wakeup Envelope)
            </span>
            <span>{policySummary}</span>
          </div>
          <pre
            data-testid="node-prompt-raw-text"
            className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--foreground)]"
          >
            {prompt.assembledPromptText}
          </pre>
        </section>
      ) : (
        <div className="space-y-4">
          <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)]/50 pb-2 font-mono text-[11px] text-[var(--muted-foreground)]">
              <span className="font-semibold text-[var(--foreground)]">
                노드 전담 지시문 (Assigned Brief)
              </span>
              <span>{policySummary}</span>
            </div>
            <div data-testid="node-prompt-assigned-brief">
              <MarkdownContent text={cleanBriefForMarkdown(prompt.assignedBrief)} />
            </div>
          </section>

          {prompt.wakeupMessages.length > 0 ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between font-mono text-[11px] text-[var(--muted-foreground)] px-0.5">
                <span className="font-semibold text-[var(--foreground)]">
                  보드 Wakeup 전달 메시지 ({String(prompt.wakeupMessages.length)}건)
                </span>
                {prompt.seqWindowLabel !== null ? <span>{prompt.seqWindowLabel}</span> : null}
              </div>
              <div className="space-y-2.5">
                {prompt.wakeupMessages.map((item) => (
                  <PromptWakeupMessageCard key={`wakeup-msg-${String(item.sequence)}`} item={item} />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
