import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon, PlayIcon } from '../icons/MonolineIcons';
import type { DagNodeView } from '../types/uiModels';
import type { DagNodeVerdictView, EffectiveDagNodeStatus } from './DagStudioStageGraph';
import { SubagentPolicyToggle, type SubagentRoleKind } from './SubagentPolicyToggle';

interface DagNodeStageSwitcherProps {
  readonly nodes: readonly DagNodeView[];
  readonly selectedNode: DagNodeView;
  readonly stageIndexByNodeId: ReadonlyMap<string, number>;
  readonly isLiveActive: boolean;
  readonly isDispatchingWave: boolean;
  readonly mutationsLocked: boolean;
  readonly allowSubagents: boolean;
  readonly subagentRole: SubagentRoleKind;
  readonly nodeStatusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
  readonly humanNodeVerdict: (status: EffectiveDagNodeStatus) => DagNodeVerdictView;
  readonly toggleSelectedNodeSubagents: ((nodeId: string) => void) | undefined;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onRetryFromStage:
    | ((waveIndex: number, nodeId?: string) => void | Promise<void>)
    | undefined;
}

function groupNodesByStage(
  nodes: readonly DagNodeView[],
  stageIndexByNodeId: ReadonlyMap<string, number>,
): readonly { readonly stageIndex: number; readonly nodes: readonly DagNodeView[] }[] {
  const groups = new Map<number, DagNodeView[]>();
  for (const node of nodes) {
    const stageIndex = stageIndexByNodeId.get(node.nodeId) ?? 0;
    const group = groups.get(stageIndex);
    if (group === undefined) {
      groups.set(stageIndex, [node]);
    } else {
      group.push(node);
    }
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left - right)
    .map(([stageIndex, stageNodes]) => ({ stageIndex, nodes: stageNodes }));
}

export function DagNodeStageSwitcher({
  nodes,
  selectedNode,
  stageIndexByNodeId,
  isLiveActive,
  isDispatchingWave,
  mutationsLocked,
  allowSubagents,
  subagentRole,
  nodeStatusOf,
  humanNodeVerdict,
  toggleSelectedNodeSubagents,
  onSelectNode,
  onRetryFromStage,
}: DagNodeStageSwitcherProps): ReactElement {
  const { t } = useTranslation();
  const [openByStage, setOpenByStage] = useState<ReadonlyMap<number, boolean>>(() => new Map());
  const selectedStatus = nodeStatusOf(selectedNode);
  const selectedVerdict = humanNodeVerdict(selectedStatus);
  const selectedStageIndex = stageIndexByNodeId.get(selectedNode.nodeId) ?? 0;
  const canRerunFromSelectedNode =
    !isLiveActive && !mutationsLocked && !isDispatchingWave && onRetryFromStage !== undefined;
  const groups = groupNodesByStage(nodes, stageIndexByNodeId);

  return (
    <div className="flex min-w-0 flex-col gap-3 border-b border-[var(--border)]/60 pb-3">
      <div className="space-y-1.5" role="group" aria-label={t('dag.nodeWorkspace.switcherAria')}>
        {groups.map(({ stageIndex, nodes: stageNodes }) => {
          const verified = stageNodes.filter((node) => nodeStatusOf(node) === 'verified').length;
          const waiting = stageNodes.filter((node) => nodeStatusOf(node) === 'pending').length;
          const running = stageNodes.filter((node) => nodeStatusOf(node) === 'running').length;
          const isOpen = openByStage.get(stageIndex) ?? stageIndex === selectedStageIndex;
          return (
            <details
              key={stageIndex}
              data-testid={`dag-node-stage-group-${stageIndex}`}
              open={isOpen}
              onToggle={(event) => {
                const nextOpen = event.currentTarget.open;
                setOpenByStage((previous) =>
                  previous.get(stageIndex) === nextOpen
                    ? previous
                    : new Map(previous).set(stageIndex, nextOpen),
                );
              }}
              className="rounded-xl border border-[var(--border)]/70 bg-[var(--background)]/55"
            >
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--link)]">
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--foreground)]">
                  <ChevronRightIcon className={isOpen ? 'size-3 rotate-90' : 'size-3'} />
                  {t('dag.nodeWorkspace.stageGroup', {
                    stage: stageIndex + 1,
                    count: stageNodes.length,
                  })}
                </span>
                <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  {t('dag.nodeWorkspace.stageGroupCounts', { verified, waiting, running })}
                </span>
              </summary>
              <div className="flex flex-wrap gap-1.5 px-2.5 pb-2.5" role="group">
                {stageNodes.map((node) => {
                  const isCurrent = node.nodeId === selectedNode.nodeId;
                  const verdict = humanNodeVerdict(nodeStatusOf(node));
                  return (
                    <button
                      key={node.nodeId}
                      type="button"
                      aria-pressed={isCurrent}
                      data-testid={`dag-node-switch-${node.nodeId}`}
                      onClick={() => {
                        onSelectNode(node.nodeId);
                      }}
                      className={`inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-left font-mono text-xs transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--link)] ${
                        isCurrent
                          ? 'bg-[var(--secondary)] font-semibold text-[var(--foreground)]'
                          : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)]/60 hover:text-[var(--foreground)]'
                      }`}
                    >
                      <span
                        className={`size-2 shrink-0 rounded-full ${verdict.dotClass}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        #{node.ordinal} {node.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </details>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {toggleSelectedNodeSubagents !== undefined ? (
          <SubagentPolicyToggle
            role={subagentRole}
            enabled={allowSubagents}
            disabled={mutationsLocked}
            size="sm"
            testId="dag-selected-node-subagents-toggle"
            onToggle={() => {
              toggleSelectedNodeSubagents(selectedNode.nodeId);
            }}
          />
        ) : null}
        <span
          data-testid="dag-selected-node-verdict"
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${selectedVerdict.badgeClass}`}
        >
          {selectedVerdict.label}
        </span>
        {canRerunFromSelectedNode ? (
          <button
            type="button"
            data-testid="dag-rerun-from-node-button"
            aria-label={t('dag.stageGraph.rerunFromNodeAria', { title: selectedNode.title })}
            onClick={() => {
              void onRetryFromStage(selectedStageIndex, selectedNode.nodeId);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--link-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--link)] transition-opacity duration-150 hover:opacity-90"
          >
            <PlayIcon className="size-3 shrink-0" />
            <span>{t('dag.stageGraph.rerunFromNode')}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
