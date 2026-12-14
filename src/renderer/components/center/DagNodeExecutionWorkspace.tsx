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
import { DagNodeDeliverableFallback } from './dag-studio/DagNodeDeliverableFallback';
import { resolveNodeDeliverableFallback } from './dag-studio/nodeDeliverableFallback';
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

function resolveEffectiveIsLiveActive(
  isLiveActive: boolean | undefined,
  isRunAborted: boolean,
  isPaused: boolean,
  nodes: readonly DagNodeView[],
  nodeStatusOf: (node: DagNodeView) => EffectiveDagNodeStatus,
): boolean {
  if (isLiveActive !== undefined) return isLiveActive;
  if (isRunAborted || isPaused) return false;
  return nodes.some((node) => nodeStatusOf(node) === 'running');
}

function resolveWorkspaceDisplayModel(props: DagNodeExecutionWorkspaceProps) {
  const { selectedNode, linkedDagRun } = props;
  const selectedStatus = props.nodeStatusOf(selectedNode);
  const stageIdx = props.stageIndexByNodeId.get(selectedNode.nodeId) ?? 0;
  const matchedMember = linkedDagRun?.members.find((m) => m.memberId === selectedNode.nodeId);
  const resolvedUsageReceipt = selectedNode.usageReceipt ?? matchedMember?.usageReceipt ?? null;
  const subInfo = resolveDagNodeSubagentInfo({
    node: selectedNode,
    stageIdx,
    stageCount: props.stageCount,
    slots: props.agentSlots,
  });
  const modelSubtitle = props.extractNodeModelSubtitle(selectedNode);
  const paneInput = normalizeStreamForPane({
    stream: props.stream,
    fallbackKey: `pending-node-${selectedNode.nodeId}`,
    fallbackStatusLabel: selectedStatus.toUpperCase(),
    emptyPlaceholderText: props.emptyStreamPlaceholderText(selectedStatus),
    isRunAborted: props.isRunAborted,
    isPaused: props.isPaused,
  });
  const deliverableFallback = resolveNodeDeliverableFallback({
    streamText: paneInput.text,
    selectedNode,
    matchedMember,
    linkedDagRun,
  });
  const headerBadge = props.resolveStreamHeaderBadge(
    selectedStatus,
    props.isRunAborted,
    paneInput.offset,
  );
  const dispatchedPrompt = resolveDagNodeDispatchedPrompt({
    node: selectedNode,
    nodeStatus: selectedStatus,
    nodeRole: subInfo.role,
    allowSubagents: subInfo.allowSubagents,
    modelSubtitle,
    approvalMode: props.approvalMode,
    agentSlots: props.agentSlots,
    linkedDagRun,
  });
  return {
    selectedStatus,
    resolvedUsageReceipt,
    subInfo,
    modelSubtitle,
    paneInput,
    deliverableFallback,
    headerBadge,
    dispatchedPrompt,
    effectiveIsLiveActive: resolveEffectiveIsLiveActive(
      props.isLiveActive,
      props.isRunAborted,
      props.isPaused,
      props.nodes,
      props.nodeStatusOf,
    ),
    isDispatchingWave: props.isDispatchingWave === true,
  };
}

export function DagNodeExecutionWorkspace(
  props: DagNodeExecutionWorkspaceProps,
): ReactElement {
  const display = resolveWorkspaceDisplayModel(props);
  const { toggleSelectedNodeSubagents, selectedNode } = props;
  const handleToggleSubagents =
    toggleSelectedNodeSubagents === undefined
      ? undefined
      : () => {
          toggleSelectedNodeSubagents(selectedNode.nodeId);
        };

  return (
    <section
      data-testid="dag-agent-execution-screen"
      aria-label={selectedNode.title}
      className="min-w-0 space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
    >
      <DagNodeStageSwitcher
        nodes={props.nodes}
        selectedNode={selectedNode}
        stageIndexByNodeId={props.stageIndexByNodeId}
        isLiveActive={display.effectiveIsLiveActive}
        isDispatchingWave={display.isDispatchingWave}
        mutationsLocked={props.mutationsLocked}
        allowSubagents={display.subInfo.allowSubagents}
        subagentRole={display.subInfo.role}
        nodeStatusOf={props.nodeStatusOf}
        humanNodeVerdict={props.humanNodeVerdict}
        toggleSelectedNodeSubagents={toggleSelectedNodeSubagents}
        onSelectNode={props.onSelectNode}
        onRetryFromStage={props.onRetryFromStage}
      />
      <DagNodeExecutionDetails
        selectedNode={selectedNode}
        selectedStatus={display.selectedStatus}
        modelSubtitle={display.modelSubtitle}
        nodeTitleById={props.nodeTitleById}
        usageReceipt={display.resolvedUsageReceipt}
      />
      <section className="flex min-w-0 flex-col gap-2.5 border-t border-[var(--border)]/60 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <h2 className="break-words font-semibold text-[var(--foreground)]">
            {selectedNode.ordinal}. {selectedNode.title}
          </h2>
          <span className={display.headerBadge.className}>{display.headerBadge.label}</span>
        </div>
        <div className="min-h-[16rem] max-h-[52vh] overflow-y-auto codex-scroll space-y-3 pb-3">
          {display.deliverableFallback !== null ? (
            <DagNodeDeliverableFallback fallback={display.deliverableFallback} />
          ) : null}
          <AgentStreamWithSubagentsPane
            streamKey={display.paneInput.streamKey}
            text={display.paneInput.text}
            offset={display.paneInput.offset}
            isCompleted={display.paneInput.isCompleted}
            isStreaming={display.paneInput.isStreaming}
            statusLabel={props.resolveDagStreamStatusLabel(
              props.isRunAborted,
              props.isPaused,
              display.paneInput.rawStatusLabel,
            )}
            errorMessage={display.paneInput.errorMessage}
            emptyMainPlaceholder={
              display.deliverableFallback === null
                ? display.paneInput.emptyMainPlaceholder
                : undefined
            }
            dispatchedPrompt={display.dispatchedPrompt}
            nodeRole={display.subInfo.role}
            allowSubagents={display.subInfo.allowSubagents}
            toggleDisabled={props.mutationsLocked}
            onToggleAllowSubagents={handleToggleSubagents}
          />
        </div>
      </section>
    </section>
  );
}
