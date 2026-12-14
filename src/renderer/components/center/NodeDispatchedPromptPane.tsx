import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkdownContent } from '../common/MarkdownContent';
import { CheckIcon, CopyIcon, TerminalIcon } from '../icons/MonolineIcons';
import {
  AttemptComparisonDiffPanel,
  PromptSha256Bar,
  SenderVsAssembledDiffPanel,
  StructuredHandoffPacketSection,
} from './dag-studio/EdgePromptDiffTabs';
import type {
  NodeDispatchedPromptView,
  NodePromptDeliveryPhase,
  NodePromptMessageItem,
} from './nodeDispatchedPrompt';

export type PromptViewMode = 'structured' | 'raw' | 'assembly_diff' | 'attempt_diff';

const PROMPT_VIEW_TABS: readonly {
  readonly id: PromptViewMode;
  readonly labelKey:
    | 'dag.prompt.tabStructured'
    | 'dag.prompt.tabRawCli'
    | 'dag.prompt.tabAssemblyDiff'
    | 'dag.prompt.tabAttemptDiff';
  readonly withTerminalIcon?: boolean;
}[] = [
  { id: 'structured', labelKey: 'dag.prompt.tabStructured' },
  { id: 'raw', labelKey: 'dag.prompt.tabRawCli', withTerminalIcon: true },
  { id: 'assembly_diff', labelKey: 'dag.prompt.tabAssemblyDiff' },
  { id: 'attempt_diff', labelKey: 'dag.prompt.tabAttemptDiff' },
];

const LEADING_MENTION_LINE_RE = /^@[a-z0-9][a-z0-9_-]{0,23}(?:\s+\[[a-z-]+\])?\r?\n+/i;
const LEADING_CHUNK_TAG_RE = /^\[실행 계획 컨텍스트\s+(\d+\/\d+)\]\r?\n+/;
const INLINE_CHUNK_TAG_RE = /(?:^|\r?\n)\[실행 계획 컨텍스트\s+\d+\/\d+\]\r?\n/g;

function deliveryPhasePresentation(phase: NodePromptDeliveryPhase): {
  readonly labelKey: 'dag.prompt.phaseExecuting' | 'dag.prompt.phaseDelivered' | 'dag.prompt.phaseQueued';
  readonly badgeClass: string;
  readonly showLiveDot: boolean;
} {
  switch (phase) {
    case 'executing':
      return {
        labelKey: 'dag.prompt.phaseExecuting',
        badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]',
        showLiveDot: true,
      };
    case 'delivered':
      return {
        labelKey: 'dag.prompt.phaseDelivered',
        badgeClass: 'bg-[var(--secondary)] text-[var(--foreground)]',
        showLiveDot: false,
      };
    case 'queued':
      return {
        labelKey: 'dag.prompt.phaseQueued',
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
      chunkLabel: label,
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
  const { t } = useTranslation();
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
              {t('dag.prompt.chunkLabel', { label: parsed.chunkLabel })}
            </span>
          ) : null}
        </div>
        {item.isDirectMention ? (
          <span className="rounded-full bg-[var(--link-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--link)]">
            {t('dag.prompt.directMention')}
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
  const { t } = useTranslation();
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
          <span>{t(phaseBadge.labelKey)}</span>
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

      <div className="flex flex-wrap items-center gap-1.5">
        <div
          role="group"
          aria-label={t('dag.prompt.formatAria')}
          className="inline-flex flex-wrap items-center rounded-full bg-[var(--secondary)] p-0.5 text-[11px]"
        >
          {PROMPT_VIEW_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-testid={`node-prompt-mode-${tab.id}`}
              aria-pressed={viewMode === tab.id}
              onClick={() => {
                onChangeViewMode(tab.id);
              }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 font-medium transition-colors duration-150 ${
                viewMode === tab.id
                  ? 'bg-[var(--background)] font-semibold text-[var(--foreground)]'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {tab.withTerminalIcon === true ? <TerminalIcon className="size-3 shrink-0" /> : null}
              <span>{t(tab.labelKey)}</span>
            </button>
          ))}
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
          <span>{t(copied ? 'dag.prompt.copied' : 'dag.prompt.copy')}</span>
        </button>
      </div>
    </div>
  );
}

export function NodeDispatchedPromptPane({
  prompt,
  initialTab = 'structured',
}: {
  readonly prompt: NodeDispatchedPromptView;
  readonly initialTab?: PromptViewMode | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [viewMode, setViewMode] = useState<PromptViewMode>(initialTab);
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
        <div className="space-y-2.5">
          <PromptSha256Bar sha256Hex={prompt.edgeReceipt?.dispatchedPromptSha256 ?? null} />
          <section className="space-y-2 rounded-2xl border border-[var(--border)]/70 bg-[var(--sidebar)]/55 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)]">
              <span className="font-semibold text-[var(--foreground)]">
                {t('dag.prompt.rawTitle')}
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
        </div>
      ) : viewMode === 'assembly_diff' ? (
        <SenderVsAssembledDiffPanel
          senderSummary={
            prompt.edgeReceipt?.senderTurnSummary ?? cleanBriefForMarkdown(prompt.assignedBrief)
          }
          assembledPromptText={prompt.assembledPromptText}
        />
      ) : viewMode === 'attempt_diff' ? (
        <AttemptComparisonDiffPanel
          currentReceipt={prompt.edgeReceipt}
          previousReceipt={prompt.previousAttemptReceipt}
          activeRound={prompt.activeRoundRecord}
        />
      ) : (
        <div className="space-y-4">
          <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)]/50 pb-2 text-[11px] text-[var(--muted-foreground)]">
              <span className="font-semibold text-[var(--foreground)]">
                {t('dag.prompt.briefTitle')}
              </span>
              <span>{policySummary}</span>
            </div>
            <div data-testid="node-prompt-assigned-brief">
              <MarkdownContent text={cleanBriefForMarkdown(prompt.assignedBrief)} />
            </div>
          </section>

          {prompt.edgeReceipt !== null && prompt.edgeReceipt !== undefined ? (
            <StructuredHandoffPacketSection packet={prompt.edgeReceipt.structuredHandoffPacket} />
          ) : null}

          {prompt.wakeupMessages.length > 0 ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)] px-0.5">
                <span className="font-semibold text-[var(--foreground)]">
                  {t('dag.prompt.wakeupTitle', { count: prompt.wakeupMessages.length })}
                </span>
                {prompt.seqWindowLabel !== null ? <span className="font-mono">{prompt.seqWindowLabel}</span> : null}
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
