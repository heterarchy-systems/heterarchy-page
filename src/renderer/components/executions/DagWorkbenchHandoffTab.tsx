import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, CopyIcon } from '../icons/MonolineIcons';
import { shortDigest } from './workbenchModel';
import type {
  WorkbenchHandoffItem,
  WorkbenchInspectorTab,
  WorkbenchNodeModel,
} from './workbenchTypes';

function HandoffActions({
  handoff,
  hasFullPrompt,
  promptOpen,
  onTogglePrompt,
  onSelectNode,
  onJumpToEdgePrompt,
}: {
  readonly handoff: WorkbenchHandoffItem;
  readonly hasFullPrompt: boolean;
  readonly promptOpen: boolean;
  readonly onTogglePrompt: () => void;
  readonly onSelectNode: (nodeId: string, preferredTab?: WorkbenchInspectorTab) => void;
  readonly onJumpToEdgePrompt: (targetNodeId: string, seq: number, isFeedback: boolean) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const { toNodeId, seq, kind, toHandle } = handoff;

  return (
    <div className="flex flex-wrap shrink-0 items-center gap-2">
      {hasFullPrompt ? (
        <button
          type="button"
          data-testid={`workbench-handoff-prompt-toggle-${handoff.id}`}
          aria-expanded={promptOpen}
          onClick={onTogglePrompt}
          className={`inline-flex items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary-hover)] cursor-pointer ${TW_FOCUS_RING}`}
        >
          {promptOpen ? <ChevronDownIcon className="w-3.5 h-3.5" /> : <ChevronRightIcon className="w-3.5 h-3.5" />}
          <span>{promptOpen ? '프롬프트 접기' : '전달 프롬프트 보기'}</span>
        </button>
      ) : null}
      {toNodeId !== null && seq !== null ? (
        <button
          type="button"
          onClick={() => {
            onJumpToEdgePrompt(toNodeId, seq, kind === 'feedback');
          }}
          className={`rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] cursor-pointer ${TW_FOCUS_RING}`}
        >
          {t('dag.workbench.handoffViewPrompt')}
        </button>
      ) : null}
      {toNodeId !== null ? (
        <button
          type="button"
          onClick={() => {
            onSelectNode(toNodeId, 'deliverable');
          }}
          className={`rounded-lg bg-[var(--primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--primary-foreground)] transition-opacity hover:opacity-90 cursor-pointer ${TW_FOCUS_RING}`}
        >
          {t('dag.workbench.handoffJumpTarget', { handle: toHandle })}
        </button>
      ) : null}
    </div>
  );
}

function HandoffRow({
  nodeHandle,
  handoff,
  onSelectNode,
  onJumpToEdgePrompt,
}: {
  readonly nodeHandle: string;
  readonly handoff: WorkbenchHandoffItem;
  readonly onSelectNode: (nodeId: string, preferredTab?: WorkbenchInspectorTab) => void;
  readonly onJumpToEdgePrompt: (targetNodeId: string, seq: number, isFeedback: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [promptOpen, setPromptOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const isSettle = handoff.kind === 'settle';
  const pillText =
    handoff.seq !== null
      ? t('dag.workbench.promptEventLabel', { seq: handoff.seq, round: handoff.roundOrdinal })
      : t('dag.workbench.handoffSyncLabel', { round: handoff.roundOrdinal });
  const targetLabel = isSettle
    ? t('dag.workbench.handoffSettleTarget', { state: handoff.toHandle })
    : handoff.toHandle;
  const summaryText =
    handoff.summary.length > 0
      ? handoff.summary
      : isSettle
        ? t('dag.workbench.handoffSettleSummary')
        : '';
  const hasFullPrompt = handoff.fullPromptText.trim().length > 0;

  const handleCopy = (): void => {
    if (!hasFullPrompt) return;
    if (typeof navigator !== 'undefined' && 'clipboard' in navigator) {
      void navigator.clipboard.writeText(handoff.fullPromptText).then(() => {
        setCopied(true);
        globalThis.setTimeout(() => setCopied(false), 1_500);
      });
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-md border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 font-mono font-semibold text-[var(--foreground)]">
              {pillText}
            </span>
            <span
              className={`font-semibold ${
                handoff.kind === 'feedback' ? 'text-[var(--warning)]' : 'text-[var(--foreground)]'
              }`}
            >
              {nodeHandle} → {targetLabel}
            </span>
            {handoff.sha256 !== null ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--success)]">
                {handoff.verifiedReceipt ? <CheckIcon className="w-3 h-3" /> : null}
                <span>SHA: {shortDigest(handoff.sha256, 16)}</span>
              </span>
            ) : null}
          </div>
          {summaryText.length > 0 ? (
            <p className="text-xs leading-relaxed text-[var(--foreground)]">{summaryText}</p>
          ) : null}
        </div>

        <HandoffActions
          handoff={handoff}
          hasFullPrompt={hasFullPrompt}
          promptOpen={promptOpen}
          onTogglePrompt={() => setPromptOpen((prev) => !prev)}
          onSelectNode={onSelectNode}
          onJumpToEdgePrompt={onJumpToEdgePrompt}
        />
      </div>

      {promptOpen && hasFullPrompt ? (
        <div className="space-y-1.5 border-t border-[var(--card-border)] pt-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)]">
            <span>전달된 전체 프롬프트</span>
            <button
              type="button"
              data-testid={`workbench-handoff-prompt-copy-${handoff.id}`}
              onClick={handleCopy}
              className={`inline-flex items-center gap-1 rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-medium text-[var(--foreground)] hover:bg-[var(--secondary-hover)] cursor-pointer ${TW_FOCUS_RING}`}
            >
              {copied ? <CheckIcon className="w-3 h-3 text-[var(--success)]" /> : <CopyIcon className="w-3 h-3" />}
              <span>{copied ? '복사됨' : '복사'}</span>
            </button>
          </div>
          <pre
            data-testid={`workbench-handoff-prompt-body-${handoff.id}`}
            className="codex-scroll max-h-72 overflow-y-auto rounded-lg bg-[var(--sidebar)] p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-[var(--foreground)]"
          >
            {handoff.fullPromptText}
          </pre>
        </div>
      ) : null}
    </div>
  );
}

export function DagWorkbenchHandoffTab({
  node,
  onSelectNode,
  onJumpToEdgePrompt,
}: {
  readonly node: WorkbenchNodeModel;
  readonly onSelectNode: (nodeId: string, preferredTab?: WorkbenchInspectorTab) => void;
  readonly onJumpToEdgePrompt: (targetNodeId: string, seq: number, isFeedback: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();

  if (node.outgoingHandoffs.length === 0) {
    return (
      <p className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-4 text-xs text-[var(--muted-foreground)]">
        {t('dag.workbench.handoffEmpty')}
      </p>
    );
  }

  return (
    <div data-testid="workbench-handoff-list" className="space-y-3">
      {node.outgoingHandoffs.map((handoff) => (
        <HandoffRow
          key={handoff.id}
          nodeHandle={node.handle}
          handoff={handoff}
          onSelectNode={onSelectNode}
          onJumpToEdgePrompt={onJumpToEdgePrompt}
        />
      ))}
    </div>
  );
}
