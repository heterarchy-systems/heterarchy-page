import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { StructuredHandoffPacket } from '../../api/types';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { shortDigest } from './workbenchModel';
import type {
  WorkbenchNodeModel,
  WorkbenchPromptItem,
  WorkbenchPromptMode,
} from './workbenchTypes';

export interface DagWorkbenchPromptTabProps {
  readonly node: WorkbenchNodeModel;
  readonly selectedEdgeSeq: number | null;
  readonly mode: WorkbenchPromptMode;
  readonly onChangeMode: (mode: WorkbenchPromptMode) => void;
  readonly onRequestEdgeReceipt?: ((eventSeq: number) => void) | undefined;
}

function StructuredPacketChips({
  packet,
}: {
  readonly packet: StructuredHandoffPacket;
}): ReactElement | null {
  const { t } = useTranslation();
  const hasAny =
    packet.writeFiles.length > 0 ||
    packet.contextPackIds.length > 0 ||
    packet.rejectionFeedback.length > 0;
  if (!hasAny) return null;

  return (
    <div
      data-testid="node-prompt-structured-packet"
      className="space-y-2 rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-3 text-xs"
    >
      {packet.writeFiles.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-[var(--muted-foreground)]">
            {t('dag.workbench.promptWriteFiles')}:
          </span>
          {packet.writeFiles.map((file) => (
            <code
              key={file}
              className="rounded border border-[var(--card-border)] bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-xs text-[var(--foreground)]"
            >
              {file}
            </code>
          ))}
        </div>
      ) : null}

      {packet.contextPackIds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-[var(--muted-foreground)]">
            {t('dag.workbench.promptContextPacks')}:
          </span>
          {packet.contextPackIds.map((pack) => (
            <code
              key={pack}
              className="rounded border border-[var(--card-border)] bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-xs text-[var(--link)]"
            >
              {pack}
            </code>
          ))}
        </div>
      ) : null}

      {packet.rejectionFeedback.length > 0 ? (
        <div className="space-y-1">
          <span className="font-medium text-[var(--warning)]">
            {t('dag.workbench.promptRejectionFeedback')}
          </span>
          <ul className="list-disc space-y-0.5 pl-4 text-[var(--foreground)]">
            {packet.rejectionFeedback.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function PromptBodyView({
  prompt,
  mode,
}: {
  readonly prompt: WorkbenchPromptItem;
  readonly mode: WorkbenchPromptMode;
}): ReactElement {
  const { t } = useTranslation();

  if (mode === 'diff' && prompt.diffLines !== null) {
    return (
      <div
        data-testid="node-prompt-attempt-diff-panel"
        className="space-y-1 overflow-x-auto rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-3 font-mono text-xs"
      >
        {prompt.diffLines.map((line, idx) => {
          const lineCls =
            line.kind === 'added'
              ? 'font-medium text-[var(--success)]'
              : line.kind === 'removed'
                ? 'text-[var(--error)] line-through opacity-80'
                : 'text-[var(--muted-foreground)]';
          return (
            <div key={`${String(idx)}-${line.text.slice(0, 16)}`} className={lineCls}>
              {line.text}
            </div>
          );
        })}
      </div>
    );
  }

  if (mode === 'raw') {
    return (
      <div className="space-y-2">
        {!prompt.verifiedReceipt && prompt.needsFetch ? (
          <p className="text-xs text-[var(--muted-foreground)]">
            {t('dag.workbench.promptLoadingRaw')}
          </p>
        ) : null}
        <pre
          data-testid="node-prompt-raw-text"
          className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-3 font-mono text-xs leading-relaxed text-[var(--foreground)]"
        >
          {prompt.cliFullText}
        </pre>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {prompt.structuredPacket !== null ? (
        <StructuredPacketChips packet={prompt.structuredPacket} />
      ) : null}
      <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-3 font-mono text-xs leading-relaxed text-[var(--foreground)]">
        {prompt.briefText}
      </pre>
    </div>
  );
}

function PromptShaControls({
  sha256,
  verified,
}: {
  readonly sha256: string | null;
  readonly verified: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const badgeText =
    verified && sha256 !== null
      ? t('dag.workbench.promptShaVerified', { sha: shortDigest(sha256, 16) })
      : t('dag.workbench.promptShaLegacy');

  return (
    <div className="flex items-center gap-2">
      <span
        data-testid="node-prompt-sha256-badge"
        className={`font-mono text-xs tabular-nums ${
          verified ? 'text-[var(--success)]' : 'text-[var(--muted-foreground)]'
        }`}
      >
        {badgeText}
      </span>
      {sha256 !== null ? (
        <button
          type="button"
          data-testid="node-prompt-copy-sha256-btn"
          onClick={() => {
            void globalThis.navigator.clipboard.writeText(sha256).then(() => { setCopied(true); });
          }}
          className={`rounded-md border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] ${TW_FOCUS_RING}`}
        >
          {t(copied ? 'dag.workbench.promptCopiedSha' : 'dag.workbench.promptCopySha')}
        </button>
      ) : null}
    </div>
  );
}

function PromptCard({
  prompt,
  nodeHandle,
  isHighlighted,
  mode,
}: {
  readonly prompt: WorkbenchPromptItem;
  readonly nodeHandle: string;
  readonly isHighlighted: boolean;
  readonly mode: WorkbenchPromptMode;
}): ReactElement {
  const { t } = useTranslation();
  const borderCls = isHighlighted
    ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/20'
    : 'border-[var(--card-border)]';
  const fromDisplay =
    prompt.fromNodeId === null ? t('dag.workbench.promptSystemSource') : prompt.fromLabel;

  return (
    <article
      data-testid={prompt.seq !== null ? `workbench-prompt-card-${String(prompt.seq)}` : undefined}
      className={`space-y-2.5 rounded-xl border bg-[var(--background)] p-4 ${borderCls}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {prompt.seq !== null ? (
            <span className="rounded-md border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 font-mono font-semibold text-[var(--foreground)]">
              {t('dag.workbench.promptEventLabel', {
                seq: prompt.seq,
                round: prompt.roundOrdinal,
              })}
            </span>
          ) : null}
          <span className="font-semibold text-[var(--foreground)]">
            {fromDisplay} → {nodeHandle}
          </span>
        </div>
        <PromptShaControls sha256={prompt.sha256} verified={prompt.verifiedReceipt} />
      </div>

      {prompt.summary.length > 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{prompt.summary}</p>
      ) : null}

      <PromptBodyView prompt={prompt} mode={mode} />
    </article>
  );
}

export function DagWorkbenchPromptTab({
  node,
  selectedEdgeSeq,
  mode,
  onChangeMode,
  onRequestEdgeReceipt,
}: DagWorkbenchPromptTabProps): ReactElement {
  const { t } = useTranslation();
  const hasDiff = node.receivedPrompts.some((p) => p.diffLines !== null);
  const effectiveMode: WorkbenchPromptMode = !hasDiff && mode === 'diff' ? 'brief' : mode;
  const activeCls = 'bg-[var(--secondary)] text-[var(--foreground)]';
  const idleCls = 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]';

  const handleSelectRaw = (): void => {
    onChangeMode('raw');
    if (onRequestEdgeReceipt === undefined) return;
    const targets =
      selectedEdgeSeq !== null
        ? node.receivedPrompts.filter((p) => p.seq === selectedEdgeSeq)
        : node.receivedPrompts;
    for (const item of targets) {
      if (item.needsFetch && item.seq !== null) onRequestEdgeReceipt(item.seq);
    }
  };

  return (
    <div data-testid="dag-edge-prompt-inspector-pane" className="space-y-3">
      <div className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--background)] p-0.5 text-xs">
        <button
          type="button"
          data-testid="node-prompt-mode-brief"
          onClick={() => { onChangeMode('brief'); }}
          className={`rounded-md px-2.5 py-1 font-medium transition-colors ${TW_FOCUS_RING} ${
            effectiveMode === 'brief' ? activeCls : idleCls
          }`}
        >
          {t('dag.workbench.promptModeBrief')}
        </button>
        {hasDiff ? (
          <button
            type="button"
            data-testid="node-prompt-mode-diff"
            onClick={() => { onChangeMode('diff'); }}
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${TW_FOCUS_RING} ${
              effectiveMode === 'diff' ? activeCls : idleCls
            }`}
          >
            {t('dag.workbench.promptModeDiff')}
          </button>
        ) : null}
        <button
          type="button"
          data-testid="node-prompt-mode-raw"
          onClick={handleSelectRaw}
          className={`rounded-md px-2.5 py-1 font-medium transition-colors ${TW_FOCUS_RING} ${
            effectiveMode === 'raw' ? activeCls : idleCls
          }`}
        >
          {t('dag.workbench.promptModeRaw')}
        </button>
      </div>

      {node.receivedPrompts.length === 0 ? (
        <p className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-4 text-xs text-[var(--muted-foreground)]">
          {t('dag.workbench.promptEmpty')}
        </p>
      ) : (
        <div className="space-y-3">
          {node.receivedPrompts.map((prompt) => (
            <PromptCard
              key={prompt.id}
              prompt={prompt}
              nodeHandle={node.handle}
              isHighlighted={selectedEdgeSeq !== null && prompt.seq === selectedEdgeSeq}
              mode={effectiveMode}
            />
          ))}
        </div>
      )}
    </div>
  );
}
