import type { ReactElement } from 'react';
import type {
  ApprovalMode,
  DagNodeView,
  DagRunView,
  StreamDisplayState,
} from '../types/uiModels';
import type { ComposerAgentSlotSpec } from './orchestrationPromptBuilders';
import { AgentStreamWithSubagentsPane } from './AgentStreamWithSubagentsPane';
import { DagNodeExecutionDetails } from './DagNodeExecutionDetails';
import { DagNodeStageSwitcher } from './DagNodeStageSwitcher';
import { resolveDagNodeSubagentInfo } from './dagNodeSubagentSlots';
import type { DagNodeVerdictView, EffectiveDagNodeStatus } from './DagStudioStageGraph';
import {
  normalizeStreamForPane,
  resolveDagNodeDispatchedPrompt,
} from './nodeDispatchedPrompt';

export interface DagNodeExecutionWorkspaceProps {
  readonly nodes: readonly DagNodeView[];
  readonly selectedNode: DagNodeView;
  readonly stageIndexByNodeId: ReadonlyMap<string, number>;
  readonly stageCount: number;
  readonly nodeTitleById: ReadonlyMap<string, string>;
  readonly stream: StreamDisplayState | null;
  readonly linkedDagRun?: DagRunView | null | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly isPaused: boolean;
  readonly isRunAborted: boolean;
  readonly isLiveActive?: boolean | undefined;
  readonly isDispatchingWave?: boolean | undefined;
  readonly mutationsLocked: boolean;
  readonly nodeStatusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
  readonly humanNodeVerdict: (status: EffectiveDagNodeStatus) => DagNodeVerdictView;
  readonly extractNodeModelSubtitle: (node: DagNodeView) => string | null;
  readonly resolveStreamHeaderBadge: (
    status: EffectiveDagNodeStatus,
    isRunAborted: boolean,
    offset: number,
  ) => { readonly className: string; readonly label: string };
  readonly emptyStreamPlaceholderText: (status: EffectiveDagNodeStatus) => string;
  readonly resolveDagStreamStatusLabel: (
    isRunAborted: boolean,
    isPaused: boolean,
    fallback: string,
  ) => string;
  readonly toggleSelectedNodeSubagents?: ((nodeId: string) => void) | undefined;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onRetryFromStage?:
    | ((waveIndex: number, nodeId?: string) => void | Promise<void>)
    | undefined;
}

export function DagNodeExecutionWorkspace({
  nodes,
  selectedNode,
  stageIndexByNodeId,
  stageCount,
  nodeTitleById,
  stream,
  linkedDagRun,
  agentSlots,
  approvalMode,
  isPaused,
  isRunAborted,
  isLiveActive,
  isDispatchingWave = false,
  mutationsLocked,
  nodeStatusOf,
  humanNodeVerdict,
  extractNodeModelSubtitle,
  resolveStreamHeaderBadge,
  emptyStreamPlaceholderText,
  resolveDagStreamStatusLabel,
  toggleSelectedNodeSubagents,
  onSelectNode,
  onRetryFromStage,
}: DagNodeExecutionWorkspaceProps): ReactElement {
  const selectedStatus = nodeStatusOf(selectedNode);
  const stageIdx = stageIndexByNodeId.get(selectedNode.nodeId) ?? 0;
  const matchedMember = linkedDagRun?.members.find((m) => m.memberId === selectedNode.nodeId);
  const resolvedUsageReceipt = selectedNode.usageReceipt ?? matchedMember?.usageReceipt ?? null;
  const subInfo = resolveDagNodeSubagentInfo({
    node: selectedNode,
    stageIdx,
    stageCount,
    slots: agentSlots,
  });
  const modelSubtitle = extractNodeModelSubtitle(selectedNode);
  const paneInput = normalizeStreamForPane({
    stream,
    fallbackKey: `pending-node-${selectedNode.nodeId}`,
    fallbackStatusLabel: selectedStatus.toUpperCase(),
    emptyPlaceholderText: emptyStreamPlaceholderText(selectedStatus),
    isRunAborted,
    isPaused,
  });
  const headerBadge = resolveStreamHeaderBadge(
    selectedStatus,
    isRunAborted,
    paneInput.offset,
  );
  const dispatchedPrompt = resolveDagNodeDispatchedPrompt({
    node: selectedNode,
    nodeStatus: selectedStatus,
    nodeRole: subInfo.role,
    allowSubagents: subInfo.allowSubagents,
    modelSubtitle,
    approvalMode,
    agentSlots,
    linkedDagRun,
  });
  const handleToggleSubagents =
    toggleSelectedNodeSubagents === undefined
      ? undefined
      : () => {
          toggleSelectedNodeSubagents(selectedNode.nodeId);
        };

  const effectiveIsLiveActive =
    isLiveActive !== undefined
      ? isLiveActive
      : !isRunAborted && !isPaused && nodes.some((n) => nodeStatusOf(n) === 'running');

  return (
    <section
      data-testid="dag-agent-execution-screen"
      aria-label={selectedNode.title}
      className="min-w-0 space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
    >
      <DagNodeStageSwitcher
        nodes={nodes}
        selectedNode={selectedNode}
        stageIndexByNodeId={stageIndexByNodeId}
        isLiveActive={effectiveIsLiveActive}
        isDispatchingWave={isDispatchingWave}
        mutationsLocked={mutationsLocked}
        allowSubagents={subInfo.allowSubagents}
        subagentRole={subInfo.role}
        nodeStatusOf={nodeStatusOf}
        humanNodeVerdict={humanNodeVerdict}
        toggleSelectedNodeSubagents={toggleSelectedNodeSubagents}
        onSelectNode={onSelectNode}
        onRetryFromStage={onRetryFromStage}
      />
      <DagNodeExecutionDetails
        selectedNode={selectedNode}
        selectedStatus={selectedStatus}
        modelSubtitle={modelSubtitle}
        nodeTitleById={nodeTitleById}
        usageReceipt={resolvedUsageReceipt}
      />
      <section className="flex min-w-0 flex-col gap-2.5 border-t border-[var(--border)]/60 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <h2 className="break-words font-semibold text-[var(--foreground)]">
            {selectedNode.ordinal}. {selectedNode.title}
          </h2>
          <span className={headerBadge.className}>{headerBadge.label}</span>
        </div>
        <div className="min-h-[16rem] max-h-[52vh] overflow-y-auto codex-scroll pb-3">
          <AgentStreamWithSubagentsPane
            streamKey={paneInput.streamKey}
            text={paneInput.text}
            offset={paneInput.offset}
            isCompleted={paneInput.isCompleted}
            isStreaming={paneInput.isStreaming}
            statusLabel={resolveDagStreamStatusLabel(
              isRunAborted,
              isPaused,
              paneInput.rawStatusLabel,
            )}
            errorMessage={paneInput.errorMessage}
            emptyMainPlaceholder={paneInput.emptyMainPlaceholder}
            dispatchedPrompt={dispatchedPrompt}
            nodeRole={subInfo.role}
            allowSubagents={subInfo.allowSubagents}
            toggleDisabled={mutationsLocked}
            onToggleAllowSubagents={handleToggleSubagents}
          />
        </div>
      </section>
    </section>
  );
}
