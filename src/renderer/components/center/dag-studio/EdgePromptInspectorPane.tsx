import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ConvergenceRoundRecord,
  EdgeDispatchedPromptReceipt,
} from '../../../api/types';
import { ArrowLeftIcon } from '../../icons/MonolineIcons';
import { NodeDispatchedPromptPane } from '../NodeDispatchedPromptPane';
import type { NodeDispatchedPromptView } from '../nodeDispatchedPrompt';
import type { DagNodeView } from '../../types/uiModels';
import type { WaveRoleKind } from '../waveDagProjection';
import { DagRoleBadgePill } from './DagRoleTaxonomy';
import {
  findPreviousAttemptReceipt,
  type HybridEdgeConnection,
} from './hybridStudioModel';
import { utf8ByteLength } from '../../../../shared/text';

function buildEdgePromptView(params: {
  readonly edge: HybridEdgeConnection;
  readonly allReceipts: readonly EdgeDispatchedPromptReceipt[];
  readonly activeRound: ConvergenceRoundRecord | null;
  readonly fromLabel: string;
  readonly toLabel: string;
  readonly toRoleLabel: string;
  readonly objectiveFallback: string;
}): NodeDispatchedPromptView {
  const { edge, allReceipts, activeRound, fromLabel, toLabel, toRoleLabel, objectiveFallback } =
    params;
  const receipt = edge.receipt;
  const previousReceipt =
    receipt !== null ? findPreviousAttemptReceipt(receipt, allReceipts) : null;
  const assembledPromptText =
    receipt?.assembledCliPrompt ?? edge.fallbackPromptText ?? objectiveFallback;
  const senderSummary =
    receipt?.senderTurnSummary ?? edge.fallbackSummary ?? objectiveFallback;
  const seqTag = `#${String(edge.eventSeq ?? 0)}`;
  const policyLabel =
    receipt !== null
      ? `${seqTag} · R${String(receipt.roundOrdinal)} v${String(receipt.attemptOrdinal)}`
      : seqTag;
  const wakeupMessages =
    edge.eventSeq === null
      ? []
      : [
          {
            sequence: edge.eventSeq,
            authorRosterName: fromLabel,
            targetLabel: toLabel,
            body: senderSummary,
            isDirectMention: true,
          },
        ];

  return {
    rosterLabel: fromLabel,
    roleLabel: toRoleLabel,
    modelLabel: null,
    approvalLabel: null,
    subagentPolicyLabel: policyLabel,
    deliveryPhase: 'delivered',
    seqWindowLabel: edge.eventSeq !== null ? `seq #${String(edge.eventSeq)}` : null,
    assignedBrief: senderSummary,
    wakeupMessages,
    assembledPromptText,
    byteLength: utf8ByteLength(assembledPromptText),
    edgeReceipt: receipt,
    previousAttemptReceipt: previousReceipt,
    activeRoundRecord: activeRound,
  };
}

export function EdgePromptInspectorPane({
  edge,
  allReceipts,
  activeRound,
  nodes,
  nodeRoleById,
  onSelectNode,
  onBackToNode,
}: {
  readonly edge: HybridEdgeConnection;
  readonly allReceipts: readonly EdgeDispatchedPromptReceipt[];
  readonly activeRound: ConvergenceRoundRecord | null;
  readonly nodes: readonly DagNodeView[];
  readonly nodeRoleById: ReadonlyMap<string, WaveRoleKind>;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onBackToNode: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const fromNode = nodes.find((n) => n.nodeId === edge.upstreamId);
  const toNode = nodes.find((n) => n.nodeId === edge.downstreamId);
  const fromRole = nodeRoleById.get(edge.upstreamId) ?? 'COORDINATOR';
  const toRole = nodeRoleById.get(edge.downstreamId) ?? 'WORKER';
  const fromLabel = fromNode?.title ?? edge.upstreamId;
  const toLabel = toNode?.title ?? edge.downstreamId;

  const promptView = buildEdgePromptView({
    edge,
    allReceipts,
    activeRound,
    fromLabel,
    toLabel,
    toRoleLabel: t(`dag.hybrid.roles.${toRole}.name`),
    objectiveFallback: fromNode?.objective ?? '',
  });
  const seqNumber = edge.eventSeq ?? 0;

  return (
    <section
      data-testid="dag-edge-prompt-inspector-pane"
      aria-label={t('dag.hybrid.edgeInspectorHeader', { seq: seqNumber })}
      className="min-w-0 space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-xs"
    >
      <header className="space-y-2.5 border-b border-[var(--card-border)] pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--foreground)] tabular-nums">
              #{String(seqNumber)}
            </span>
            <h2 className="font-semibold text-[var(--foreground)]">
              {t('dag.hybrid.edgeInspectorHeader', { seq: seqNumber })}
            </h2>
          </div>
          <button
            type="button"
            data-testid="dag-edge-inspector-back-btn"
            onClick={onBackToNode}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--card-border)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <ArrowLeftIcon className="size-3" />
            <span>{t('dag.hybrid.backToNodeInspector')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="dag-edge-jump-from-node"
            onClick={() => {
              onSelectNode(edge.upstreamId);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--card-border)] px-2 py-1 hover:bg-[var(--secondary)]"
          >
            <DagRoleBadgePill role={fromRole} />
            <span className="font-mono font-semibold text-[var(--foreground)]">{fromLabel}</span>
          </button>
          <span className="font-mono text-[var(--muted-foreground)]">-&gt;</span>
          <button
            type="button"
            data-testid="dag-edge-jump-to-node"
            onClick={() => {
              onSelectNode(edge.downstreamId);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--card-border)] px-2 py-1 hover:bg-[var(--secondary)]"
          >
            <DagRoleBadgePill role={toRole} />
            <span className="font-mono font-semibold text-[var(--foreground)]">{toLabel}</span>
          </button>
        </div>

        {edge.receipt !== null ? (
          <p className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {t('dag.hybrid.edgeStats', {
              bytes: promptView.byteLength,
              round: edge.receipt.roundOrdinal,
              attempt: edge.receipt.attemptOrdinal,
            })}
          </p>
        ) : (
          <p className="text-[11px] text-[var(--muted-foreground)]">
            {t('dag.hybrid.noEdgeReceiptFallback')}
          </p>
        )}
      </header>

      <NodeDispatchedPromptPane prompt={promptView} initialTab="structured" />
    </section>
  );
}
