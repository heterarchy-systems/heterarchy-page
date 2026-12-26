import { useState, type ReactElement } from 'react';
import type { SnapshotStreamClient } from '../../stores/streamBufferStore';
import { DagWorkbenchEscalationBanner } from './DagWorkbenchEscalationBanner';
import { DagWorkbenchNodeInspector } from './DagWorkbenchNodeInspector';
import { DagWorkbenchStageFlow } from './DagWorkbenchStageFlow';
import { shouldRenderEscalationBanner } from './workbenchModel';
import type {
  WorkbenchEdgeModel,
  WorkbenchInspectorTab,
  WorkbenchLayoutMode,
  WorkbenchModel,
  WorkbenchNodeModel,
  WorkbenchPromptMode,
} from './workbenchTypes';

export interface DagWorkbenchBodyProps {
  readonly model: WorkbenchModel;
  readonly layoutMode: WorkbenchLayoutMode;
  readonly streamClient?: SnapshotStreamClient | undefined;
  readonly online?: boolean | undefined;
  readonly initialSelectedNodeId?: string | null | undefined;
  readonly onRequestEdgeReceipt?: ((eventSeq: number) => void) | undefined;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
  readonly onResumeRun?: ((signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onAbortRun?: ((signal?: AbortSignal) => Promise<void>) | undefined;
}

function matchNodeByIdOrHandle(
  nodes: readonly WorkbenchNodeModel[],
  rawId: string | null | undefined,
): WorkbenchNodeModel | undefined {
  if (rawId === null || rawId === undefined || rawId.trim().length === 0) {
    return undefined;
  }
  const normalized = rawId.trim().toLowerCase().replace(/^@/, '');
  return nodes.find(
    (node) =>
      node.nodeId.toLowerCase() === normalized ||
      node.memberId?.toLowerCase() === normalized ||
      node.handle.replace(/^@/, '').toLowerCase() === normalized,
  );
}

function pickDefaultNode(nodes: readonly WorkbenchNodeModel[]): WorkbenchNodeModel | undefined {
  return nodes.find((node) => node.deliverableKind === 'markdown') ?? nodes[0];
}

export function DagWorkbenchBody({
  model,
  layoutMode,
  streamClient,
  online = true,
  initialSelectedNodeId,
  onRequestEdgeReceipt,
  onOpenDecisionInbox,
  onResumeRun,
  onAbortRun,
}: DagWorkbenchBodyProps): ReactElement | null {
  const [pickedNodeId, setPickedNodeId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkbenchInspectorTab>('deliverable');
  const [selectedEdgeSeq, setSelectedEdgeSeq] = useState<number | null>(null);
  const [activeRound, setActiveRound] = useState<number>(0);
  const [markdownRawMode, setMarkdownRawMode] = useState<boolean>(false);
  const [promptMode, setPromptMode] = useState<WorkbenchPromptMode>('brief');

  if (model.nodes.length === 0) {
    if (!shouldRenderEscalationBanner(model)) {
      return null;
    }
    return (
      <DagWorkbenchEscalationBanner
        model={model}
        online={online}
        onResumeRun={onResumeRun}
        onAbortRun={onAbortRun}
        onOpenDecisionInbox={onOpenDecisionInbox}
      />
    );
  }

  const selectedNode =
    matchNodeByIdOrHandle(model.nodes, pickedNodeId) ??
    matchNodeByIdOrHandle(model.nodes, initialSelectedNodeId) ??
    pickDefaultNode(model.nodes);

  if (selectedNode === undefined) {
    return null;
  }

  const handleSelectNode = (nodeId: string, preferredTab?: WorkbenchInspectorTab): void => {
    setPickedNodeId(nodeId);
    setSelectedEdgeSeq(null);
    if (preferredTab !== undefined) {
      setActiveTab(preferredTab);
    }
  };

  const handleSelectEdge = (edge: WorkbenchEdgeModel): void => {
    setPickedNodeId(edge.toNodeId);
    setSelectedEdgeSeq(edge.seq);
    setActiveTab('prompt');
    setPromptMode(edge.kind === 'feedback' ? 'diff' : 'brief');
    if (edge.seq !== null && edge.receipt === null) {
      onRequestEdgeReceipt?.(edge.seq);
    }
  };

  const handleJumpToEdgePrompt = (targetNodeId: string, seq: number, isFeedback: boolean): void => {
    setPickedNodeId(targetNodeId);
    setSelectedEdgeSeq(seq);
    setActiveTab('prompt');
    setPromptMode(isFeedback ? 'diff' : 'brief');
    onRequestEdgeReceipt?.(seq);
  };

  const handleSelectRound = (roundOrdinal: number): void => {
    setActiveRound(roundOrdinal);
    if (roundOrdinal !== 0) {
      setSelectedEdgeSeq(null);
    }
  };

  const isSplit = layoutMode === 'split';
  const gridCls = isSplit
    ? 'grid grid-cols-1 lg:grid-cols-[minmax(360px,1.05fr)_minmax(420px,1.35fr)]'
    : 'grid grid-cols-1';
  const graphWrapCls = isSplit
    ? 'min-w-0 border-b border-[var(--card-border)] lg:border-r lg:border-b-0'
    : 'min-w-0 border-b border-[var(--card-border)]';

  const showEscalationBanner = shouldRenderEscalationBanner(model);

  return (
    <div className="min-w-0">
      {showEscalationBanner ? (
        <DagWorkbenchEscalationBanner
          model={model}
          online={online}
          onSelectNode={handleSelectNode}
          onResumeRun={onResumeRun}
          onAbortRun={onAbortRun}
          onOpenDecisionInbox={onOpenDecisionInbox}
        />
      ) : null}
      <div
        data-testid="executions-direct-studio-canvas"
        data-layout={layoutMode}
        className={`min-w-0 ${gridCls}`}
      >
        <div className={graphWrapCls}>
          <DagWorkbenchStageFlow
            model={model}
            selectedNodeId={selectedNode.nodeId}
            selectedEdgeSeq={selectedEdgeSeq}
            activeRound={activeRound}
            onSelectRound={handleSelectRound}
            onSelectNode={handleSelectNode}
            onSelectEdge={handleSelectEdge}
            onOpenDecisionInbox={onOpenDecisionInbox}
          />
        </div>

        <DagWorkbenchNodeInspector
          node={selectedNode}
          allNodes={model.nodes}
          streamClient={streamClient}
          activeTab={activeTab}
          selectedEdgeSeq={selectedEdgeSeq}
          markdownRawMode={markdownRawMode}
          promptMode={promptMode}
          onChangeTab={setActiveTab}
          onToggleMarkdownRaw={() => {
            setMarkdownRawMode((prev) => !prev);
          }}
          onChangePromptMode={setPromptMode}
          onSelectNode={handleSelectNode}
          onJumpToEdgePrompt={handleJumpToEdgePrompt}
          onRequestEdgeReceipt={onRequestEdgeReceipt}
        />
      </div>
    </div>
  );
}
