import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ApprovalMode, DagNodeView, DagRunView, StreamDisplayState } from '../../types/uiModels';
import { DagNodeExecutionWorkspace } from '../DagNodeExecutionWorkspace';
import { DagStudioPipelineCanvas } from '../DagStudioPipelineCanvas';
import type { DagNodeVerdictView, EffectiveDagNodeStatus } from '../DagStudioStageGraph';
import type { ComposerAgentSlotSpec } from '../orchestrationPromptBuilders';
import { resolveDagNodeSubagentInfo } from '../dagNodeSubagentSlots';
import type { WaveRoleKind } from '../waveDagProjection';
import { BoundedConvergenceLoopView } from './BoundedConvergenceLoopView';
import { HybridEdgeSeqPillsBar } from './BoundedLoopParts';
import { DagRoleReferenceView } from './DagRoleTaxonomy';
import { EdgePromptInspectorPane } from './EdgePromptInspectorPane';
import type { HybridEdgeConnection, HybridStudioModel } from './hybridStudioModel';

export interface DagStudioHybridShellProps {
  readonly studioViewMode: 'canvas' | 'roles';
  readonly currentRunId: string;
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly { readonly upstream: string; readonly downstream: string }[];
  readonly layers: readonly (readonly DagNodeView[])[];
  readonly stageIndexByNodeId: ReadonlyMap<string, number>;
  readonly nodeTitleById: ReadonlyMap<string, string>;
  readonly selectedNode: DagNodeView | null;
  readonly selectedNodeId: string | null;
  readonly selectedEdgeSeq: number | null;
  readonly roleFilter: WaveRoleKind | 'ALL';
  readonly hybridModel: HybridStudioModel;
  readonly isPaused: boolean;
  readonly isRunAborted: boolean;
  readonly isRunActive: boolean;
  readonly isDispatchingWave: boolean | undefined;
  readonly mutationsLocked: boolean;
  readonly stream: StreamDisplayState | null;
  readonly linkedDagRun: DagRunView | null | undefined;
  readonly agentSlots: readonly ComposerAgentSlotSpec[] | undefined;
  readonly approvalMode: ApprovalMode | undefined;
  readonly nodeStatusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
  readonly humanNodeVerdict: (
    status: EffectiveDagNodeStatus,
    projected?: boolean,
  ) => DagNodeVerdictView;
  readonly extractModelSubtitle: (node: DagNodeView) => string | null;
  readonly resolveStreamHeaderBadge: (
    status: EffectiveDagNodeStatus,
    aborted: boolean,
    offset: number,
  ) => { readonly className: string; readonly label: string };
  readonly emptyStreamPlaceholderText: (status: EffectiveDagNodeStatus) => string;
  readonly resolveDagStreamStatusLabel: (
    aborted: boolean,
    paused: boolean,
    fallback: string,
  ) => string;
  readonly onChangeRoleFilter: (next: WaveRoleKind | 'ALL') => void;
  readonly onSelectRound: (roundOrdinal: number) => void;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onSelectEdgeSeq: (seq: number | null) => void;
  readonly onToggleNodeSubagents: ((nodeId: string) => void) | undefined;
  readonly onRetryFromStage:
    | ((waveIndex: number, nodeId?: string) => void | Promise<void>)
    | undefined;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
}

function DagStudioDetailAside({
  props,
  selectedEdge,
}: {
  readonly props: DagStudioHybridShellProps;
  readonly selectedEdge: HybridEdgeConnection | null;
}): ReactElement | null {
  const { t } = useTranslation();
  if (selectedEdge !== null) {
    return (
      <EdgePromptInspectorPane
        edge={selectedEdge}
        allReceipts={props.hybridModel.edges
          .map((e) => e.receipt)
          .filter((r): r is NonNullable<typeof r> => r !== null)}
        activeRound={props.hybridModel.activeRound}
        nodes={props.nodes}
        nodeRoleById={props.hybridModel.nodeRoleById}
        onSelectNode={(nodeId) => {
          props.onSelectEdgeSeq(null);
          props.onSelectNode(nodeId);
        }}
        onBackToNode={() => {
          props.onSelectEdgeSeq(null);
        }}
      />
    );
  }
  if (props.selectedNode !== null) {
    const selectedNode = props.selectedNode;
    return (
      <DagNodeExecutionWorkspace
        key={props.currentRunId}
        nodes={props.nodes}
        selectedNode={selectedNode}
        stageIndexByNodeId={props.stageIndexByNodeId}
        stageCount={props.layers.length}
        nodeTitleById={props.nodeTitleById}
        stream={props.stream}
        linkedDagRun={props.linkedDagRun}
        agentSlots={props.agentSlots}
        approvalMode={props.approvalMode}
        isPaused={props.isPaused}
        isRunAborted={props.isRunAborted}
        isLiveActive={props.isRunActive}
        isDispatchingWave={props.isDispatchingWave}
        mutationsLocked={props.mutationsLocked}
        nodeStatusOf={props.nodeStatusOf}
        humanNodeVerdict={(status) =>
          props.humanNodeVerdict(status, selectedNode.evidenceCount === null)
        }
        extractNodeModelSubtitle={props.extractModelSubtitle}
        resolveStreamHeaderBadge={(status, aborted, offset) => {
          if (status === 'verified' && selectedNode.evidenceCount === null) {
            return {
              className: 'text-xs text-[var(--muted-foreground)]',
              label: t('dag.verdict.turnDone'),
            };
          }
          return props.resolveStreamHeaderBadge(status, aborted, offset);
        }}
        emptyStreamPlaceholderText={props.emptyStreamPlaceholderText}
        resolveDagStreamStatusLabel={props.resolveDagStreamStatusLabel}
        toggleSelectedNodeSubagents={props.onToggleNodeSubagents}
        onSelectNode={props.onSelectNode}
        onRetryFromStage={props.onRetryFromStage}
      />
    );
  }
  if (props.selectedNodeId === null) {
    return null;
  }
  return (
    <section
      role="status"
      aria-live="polite"
      data-testid="dag-selected-node-missing"
      className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
    >
      <h2 className="text-sm font-semibold text-[var(--foreground)]">
        {t('dag.nodeWorkspace.selectionUnavailableTitle')}
      </h2>
      <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
        {t('dag.nodeWorkspace.selectionUnavailableBody')}
      </p>
      <code className="block break-all font-mono text-[11px] text-[var(--muted-foreground)]">
        {props.selectedNodeId}
      </code>
    </section>
  );
}

export function DagStudioHybridShell(props: DagStudioHybridShellProps): ReactElement {
  if (props.studioViewMode === 'roles') {
    return <DagRoleReferenceView />;
  }

  const selectedEdge =
    props.selectedEdgeSeq !== null
      ? (props.hybridModel.edges.find((e) => e.eventSeq === props.selectedEdgeSeq) ?? null)
      : null;

  return (
    <div
      data-testid="dag-studio-layout"
      className="grid min-w-0 grid-cols-1 items-start gap-4 @5xl:grid-cols-[minmax(0,1.55fr)_minmax(20rem,0.9fr)]"
    >
      <div className="min-w-0 space-y-2.5">
        {props.hybridModel.hasHybridLoop ? (
          <BoundedConvergenceLoopView
            model={props.hybridModel}
            dagRunId={props.currentRunId}
            selectedNodeId={props.selectedNode?.nodeId ?? null}
            selectedEdgeSeq={props.selectedEdgeSeq}
            isLiveActive={props.isRunActive}
            isPaused={props.isPaused}
            mutationsLocked={props.mutationsLocked}
            isDispatchingWave={props.isDispatchingWave === true}
            roleFilter={props.roleFilter}
            onChangeRoleFilter={props.onChangeRoleFilter}
            onSelectRound={props.onSelectRound}
            onSelectNode={(nodeId) => {
              props.onSelectEdgeSeq(null);
              props.onSelectNode(nodeId);
            }}
            onSelectEdgeSeq={(seq) => {
              props.onSelectEdgeSeq(seq);
            }}
            onOpenDecisionInbox={props.onOpenDecisionInbox}
            resolveVerdictForStatus={(status, projected) =>
              props.humanNodeVerdict(status, projected)
            }
            baseNodeStatusOf={props.nodeStatusOf}
            stageIndexByNodeId={props.stageIndexByNodeId}
            extractModelSubtitle={props.extractModelSubtitle}
            onRetryFromStage={props.onRetryFromStage}
          />
        ) : (
          <>
            <DagStudioPipelineCanvas
              key={props.currentRunId}
              layers={props.layers}
              edges={props.edges}
              selectedNodeId={props.selectedNode?.nodeId ?? null}
              isPaused={props.isPaused}
              isRunAborted={props.isRunAborted}
              isLiveActive={props.isRunActive}
              isDispatchingWave={props.isDispatchingWave}
              mutationsLocked={props.mutationsLocked}
              resolveVerdict={(node) =>
                props.humanNodeVerdict(props.nodeStatusOf(node), node.evidenceCount === null)
              }
              extractModelSubtitle={props.extractModelSubtitle}
              resolveSubagentState={(node, stageIdx, stageCount) =>
                resolveDagNodeSubagentInfo({
                  node,
                  stageIdx,
                  stageCount,
                  slots: props.agentSlots,
                })
              }
              onToggleNodeSubagents={props.onToggleNodeSubagents}
              subagentToggleDisabled={props.mutationsLocked}
              onSelectNode={(nodeId) => {
                props.onSelectEdgeSeq(null);
                props.onSelectNode(nodeId);
              }}
              onRetryFromStage={props.onRetryFromStage}
            />
            <HybridEdgeSeqPillsBar
              edges={props.hybridModel.edges}
              selectedEdgeSeq={props.selectedEdgeSeq}
              variant="card"
              onSelectEdgeSeq={(seq) => {
                props.onSelectEdgeSeq(seq);
              }}
            />
          </>
        )}
      </div>

      <aside className="min-w-0 @5xl:sticky @5xl:top-4 @5xl:max-h-[calc(100vh-7rem)] @5xl:overflow-y-auto codex-scroll">
        <DagStudioDetailAside props={props} selectedEdge={selectedEdge} />
      </aside>
    </div>
  );
}
