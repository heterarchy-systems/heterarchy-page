import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { CliExecutionUsageReceipt } from '../../../api/types';
import { CheckIcon, PlayIcon } from '../../icons/MonolineIcons';
import type { DagNodeView } from '../../types/uiModels';
import type { DagNodeVerdictView } from '../DagStudioStageGraph';
import type { WaveRoleKind } from '../waveDagProjection';
import { DagRoleBadgePill } from './DagRoleTaxonomy';
import { DagUsageReceiptBadge } from './DagUsageReceiptBadge';

function nodeBorderClass(
  isSelected: boolean,
  isEdgeEndpoint: boolean,
  status: DagNodeVerdictView['status'],
): string {
  if (isSelected) {
    return 'border-[1.5px] border-[var(--foreground)] bg-[var(--card)] shadow-sm';
  }
  if (isEdgeEndpoint) {
    return 'border border-[var(--link)] bg-[var(--card)]';
  }
  if (status === 'stopped') {
    return 'border border-[var(--warning)] bg-[var(--card)]';
  }
  if (status === 'failed' || status === 'cancelled') {
    return 'border border-[var(--error)] bg-[var(--card)]';
  }
  return 'border border-[var(--card-border)] bg-[var(--card)] hover:border-[var(--border)]';
}

export function BoundedLoopNodeCard({
  node,
  role,
  verdict,
  modelSubtitle,
  usageReceipt,
  isSelected,
  isEdgeEndpoint,
  dimmed,
  stageIdx,
  canRetry,
  onSelectNode,
  onRetryFromStage,
  registerNodeRef,
}: {
  readonly node: DagNodeView;
  readonly role: WaveRoleKind;
  readonly verdict: DagNodeVerdictView;
  readonly modelSubtitle: string | null;
  readonly usageReceipt: CliExecutionUsageReceipt | undefined;
  readonly isSelected: boolean;
  readonly isEdgeEndpoint: boolean;
  readonly dimmed: boolean;
  readonly stageIdx: number;
  readonly canRetry: boolean;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onRetryFromStage?: ((waveIndex: number, nodeId?: string) => void | Promise<void>) | undefined;
  readonly registerNodeRef: (nodeId: string, element: HTMLButtonElement | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-1">
      <button
        ref={(el) => {
          registerNodeRef(node.nodeId, el);
        }}
        type="button"
        data-testid={`dag-studio-node-${node.nodeId}`}
        data-node-role={role}
        data-node-status={verdict.status}
        aria-pressed={isSelected}
        onClick={() => {
          onSelectNode(node.nodeId);
        }}
        className={`w-full cursor-pointer space-y-2 rounded-2xl p-3.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--foreground)] ${nodeBorderClass(isSelected, isEdgeEndpoint, verdict.status)} ${dimmed ? 'opacity-35' : ''}`}
      >
        <div className="flex items-center justify-between gap-1.5 text-xs">
          <DagRoleBadgePill role={role} />
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${verdict.badgeClass}`}
          >
            {verdict.status === 'verified' ? <CheckIcon className="size-2.5" /> : null}
            <span>{verdict.shortLabel}</span>
          </span>
        </div>

        <div className="space-y-0.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-mono font-semibold text-[var(--foreground)]">
              {String(node.ordinal)}. {node.title}
            </span>
          </div>
          <p className="line-clamp-2 text-[11px] leading-snug text-[var(--muted-foreground)]">
            {node.objective}
          </p>
        </div>

        {modelSubtitle !== null || usageReceipt !== undefined ? (
          <div className="space-y-1.5 border-t border-[var(--card-border)] pt-2">
            {modelSubtitle !== null ? (
              <p className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
                {modelSubtitle}
              </p>
            ) : null}
            <DagUsageReceiptBadge nodeId={node.nodeId} usageReceipt={usageReceipt} variant="compact" />
          </div>
        ) : null}
      </button>

      {canRetry && onRetryFromStage !== undefined ? (
        <button
          type="button"
          data-testid={`dag-stage-retry-${node.nodeId}`}
          aria-label={t('dag.stageGraph.rerunFromNodeAria', { title: node.title })}
          onClick={() => {
            void onRetryFromStage(stageIdx, node.nodeId);
          }}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--link)] hover:bg-[var(--link-soft)]"
        >
          <PlayIcon className="size-3 shrink-0" />
          <span>{t('dag.stageGraph.rerunFromNode')}</span>
        </button>
      ) : null}
    </div>
  );
}
