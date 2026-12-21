import { Fragment, type ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { ConvergenceLoopBanner, WorkbenchEdgePill } from './DagWorkbenchLoopBanner';
import { formatDurationCompact } from './workbenchModel';
import type {
  WorkbenchEdgeModel,
  WorkbenchModel,
  WorkbenchNodeModel,
  WorkbenchNodeStatusTone,
  WorkbenchRoleBucket,
  WorkbenchStageColumn,
  WorkbenchStageKind,
} from './workbenchTypes';

export interface DagWorkbenchStageFlowProps {
  readonly model: WorkbenchModel;
  readonly selectedNodeId: string | null;
  readonly selectedEdgeSeq: number | null;
  readonly activeRound: number;
  readonly onSelectRound: (roundOrdinal: number) => void;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onSelectEdge: (edge: WorkbenchEdgeModel) => void;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
}

const ROLE_LABEL_KEYS = {
  COORDINATOR: 'dag.workbench.roleCoordinator',
  RESEARCHER: 'dag.workbench.roleResearcher',
  WORKER: 'dag.workbench.roleWorker',
  REVIEWER: 'dag.workbench.roleReviewer',
  VERIFIER: 'dag.workbench.roleVerifier',
  SYNTHESIZER: 'dag.workbench.roleSynthesizer',
} as const satisfies Readonly<Record<WorkbenchRoleBucket, string>>;

const STAGE_TITLE_KEYS = {
  prep: 'dag.workbench.stagePrep',
  execute: 'dag.workbench.stageExecute',
  verify: 'dag.workbench.stageVerify',
  synthesize: 'dag.workbench.stageSynthesize',
} as const satisfies Readonly<Record<WorkbenchStageKind, string>>;

const NODE_DOT_TONE: Readonly<Record<WorkbenchNodeStatusTone, string>> = {
  success: 'bg-[var(--success)]',
  active: 'bg-[var(--link)]',
  warning: 'bg-[var(--warning)]',
  error: 'bg-[var(--error)]',
  muted: 'bg-[var(--muted-foreground)]',
};

function StageNodeCard({
  node,
  isSelected,
  onSelectNode,
}: {
  readonly node: WorkbenchNodeModel;
  readonly isSelected: boolean;
  readonly onSelectNode: (nodeId: string) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const duration = formatDurationCompact(node.durationMs, i18n.language);
  const borderCls = isSelected
    ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/20 bg-[var(--card)]'
    : 'border-[var(--card-border)] bg-[var(--card)] hover:border-[var(--muted-foreground)]/50';
  const turnsText =
    node.turnsUsed > 0
      ? `${t('dag.workbench.turnsInline', { count: node.turnsUsed })}${duration !== null ? ` · ${duration}` : ''}`
      : (duration ?? '—');

  return (
    <button
      type="button"
      data-testid={`dag-studio-node-${node.nodeId}`}
      aria-pressed={isSelected}
      onClick={() => { onSelectNode(node.nodeId); }}
      className={`w-full rounded-xl border p-3 text-left transition-all ${TW_FOCUS_RING} ${borderCls}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-xs font-medium text-[var(--muted-foreground)]">
            {t(ROLE_LABEL_KEYS[node.roleBucket])}
          </span>
          <span className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
            {node.handle}
          </span>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--foreground)]">
          <span className={`size-1.5 rounded-full ${NODE_DOT_TONE[node.statusTone]}`} />
          <span>{t(node.statusKey)}</span>
        </span>
      </div>

      {node.subtitle.length > 0 ? (
        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--muted-foreground)]">
          {node.subtitle}
        </p>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-[var(--card-border)] pt-2 font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
        <span className="min-w-0 break-all sm:break-normal">{node.modelLabel}</span>
        <span className="shrink-0">{turnsText}</span>
      </div>
    </button>
  );
}

function StageConnectorColumn({
  edges,
  selectedEdgeSeq,
  activeRound,
  onSelectEdge,
}: {
  readonly edges: readonly WorkbenchEdgeModel[];
  readonly selectedEdgeSeq: number | null;
  readonly activeRound: number;
  readonly onSelectEdge: (edge: WorkbenchEdgeModel) => void;
}): ReactElement {
  return (
    <div className="flex min-w-[5.25rem] max-w-[8.5rem] shrink-0 sm:flex-[0.24] flex-col items-center justify-center gap-3 px-1">
      {edges.length === 0 ? (
        <svg
          className="h-4 w-full max-w-[6.5rem] text-[var(--muted-foreground)]"
          viewBox="0 0 88 16"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden="true"
        >
          <path d="M2 8 H82" />
          <path d="M76 4 L83 8 L76 12" />
        </svg>
      ) : (
        edges.map((edge) => {
          const isSelected = selectedEdgeSeq !== null && edge.seq === selectedEdgeSeq;
          const dimmed = activeRound !== 0 && edge.roundOrdinal !== activeRound;
          const dashed = edge.kind === 'sync';
          return (
            <div key={edge.id} className="flex w-full flex-col items-center gap-1">
              <WorkbenchEdgePill
                edge={edge}
                isSelected={isSelected}
                dimmed={dimmed}
                onSelectEdge={onSelectEdge}
              />
              <svg
                className={`h-3.5 w-full max-w-[6.5rem] text-[var(--muted-foreground)] ${dimmed ? 'opacity-35' : ''}`}
                viewBox="0 0 88 14"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                strokeDasharray={dashed ? '3 3' : undefined}
                aria-hidden="true"
              >
                <path d="M2 7 H82" />
                <path d="M76 3 L83 7 L76 11" />
              </svg>
            </div>
          );
        })
      )}
    </div>
  );
}

function resolveStageMetaLabel(
  stage: WorkbenchStageColumn,
  t: TFunction,
): string {
  if (stage.stageKind === 'verify' && stage.quorumRequired > 0) {
    return t('dag.workbench.stageQuorum', { met: stage.quorumMet, required: stage.quorumRequired });
  }
  return stage.nodes.length > 1
    ? t('dag.workbench.stageCountParallel', { count: stage.nodes.length })
    : t('dag.workbench.stageCountSingle', { count: stage.nodes.length });
}

function collectForwardEdgesIntoStage(
  edges: readonly WorkbenchEdgeModel[],
  stageIndexByNode: ReadonlyMap<string, number>,
  rightStageIdx: number,
): readonly WorkbenchEdgeModel[] {
  return edges.filter((edge) => {
    if (edge.kind === 'feedback') return false;
    const fromIdx = stageIndexByNode.get(edge.fromNodeId);
    const toIdx = stageIndexByNode.get(edge.toNodeId);
    return fromIdx !== undefined && toIdx !== undefined && fromIdx < toIdx && toIdx === rightStageIdx;
  });
}

function buildStageIndexMap(stages: readonly WorkbenchStageColumn[]): ReadonlyMap<string, number> {
  const map = new Map<string, number>();
  stages.forEach((stage, idx) => {
    for (const node of stage.nodes) map.set(node.nodeId, idx);
  });
  return map;
}

export function DagWorkbenchStageFlow({
  model,
  selectedNodeId,
  selectedEdgeSeq,
  activeRound,
  onSelectRound,
  onSelectNode,
  onSelectEdge,
  onOpenDecisionInbox,
}: DagWorkbenchStageFlowProps): ReactElement {
  const { t } = useTranslation();
  const stageIndexByNode = buildStageIndexMap(model.stages);
  const feedbackEdges = model.edges.filter((edge) => edge.kind === 'feedback');
  const caption = model.hasLoopChrome
    ? t('dag.workbench.stageFlowCaptionLoop', {
        stages: model.stages.length,
        nodes: model.totalNodes,
        rounds: Math.max(1, model.rounds.length),
      })
    : t('dag.workbench.stageFlowCaptionSingle', {
        stages: model.stages.length,
        nodes: model.totalNodes,
      });

  return (
    <section
      aria-label={t('dag.workbench.stageFlowHeading')}
      className="min-w-0 bg-[var(--background)] p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[var(--foreground)]">
            {t('dag.workbench.stageFlowHeading')}
          </span>
          <span className="text-[var(--muted-foreground)]">— {caption}</span>
        </div>
        {selectedEdgeSeq !== null ? (
          <span className="font-mono text-[var(--link)]">
            {t('dag.workbench.selectedEdgeIndicator', { seq: selectedEdgeSeq })}
          </span>
        ) : null}
      </div>

      {model.hasLoopChrome ? (
        <ConvergenceLoopBanner
          model={model}
          activeRound={activeRound}
          selectedEdgeSeq={selectedEdgeSeq}
          feedbackEdges={feedbackEdges}
          onSelectRound={onSelectRound}
          onSelectEdge={onSelectEdge}
          onOpenDecisionInbox={onOpenDecisionInbox}
        />
      ) : null}

      <div className="w-full overflow-x-auto pb-1">
        <div
          className={`flex w-full items-stretch gap-2 lg:gap-3 ${
            model.stages.length >= 3 ? 'min-w-[44rem]' : 'min-w-0'
          }`}
        >
          {model.stages.map((stage, idx) => (
            <Fragment key={stage.stageKind}>
              {idx > 0 ? (
                <StageConnectorColumn
                  edges={collectForwardEdgesIntoStage(model.edges, stageIndexByNode, idx)}
                  selectedEdgeSeq={selectedEdgeSeq}
                  activeRound={activeRound}
                  onSelectEdge={onSelectEdge}
                />
              ) : null}
              <div
                data-testid={`workbench-stage-${stage.stageKind}`}
                className="min-w-[14.5rem] flex-1 basis-0 flex flex-col rounded-2xl bg-[var(--secondary)]/35 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between px-0.5 text-xs text-[var(--muted-foreground)]">
                  <span className="font-medium text-[var(--foreground)]">
                    {t(STAGE_TITLE_KEYS[stage.stageKind], { num: stage.stageNumber })}
                  </span>
                  <span className="font-mono tabular-nums">{resolveStageMetaLabel(stage, t)}</span>
                </div>
                <div className="flex flex-1 flex-col justify-center space-y-2.5">
                  {stage.nodes.map((node) => (
                    <StageNodeCard
                      key={node.nodeId}
                      node={node}
                      isSelected={selectedNodeId === node.nodeId}
                      onSelectNode={onSelectNode}
                    />
                  ))}
                </div>
              </div>
            </Fragment>
          ))}
        </div>
      </div>

      <p className="mt-2.5 text-xs text-[var(--muted-foreground)]">
        {t('dag.workbench.stageFlowHint')}
      </p>
    </section>
  );
}
