import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { PlayIcon } from '../icons/MonolineIcons';
import type {
  ApprovalMode,
  DagNodeView,
  StreamDisplayState,
  SwarmRunView,
} from '../types/uiModels';
import type { ComposerAgentSlotSpec } from './orchestrationPromptBuilders';
import { AgentStreamWithSubagentsPane } from './AgentStreamWithSubagentsPane';
import { resolveDagNodeSubagentInfo } from './dagNodeSubagentSlots';
import type { DagNodeVerdictView, EffectiveDagNodeStatus } from './DagStudioStageGraph';
import { SubagentPolicyToggle, type SubagentRoleKind } from './SubagentPolicyToggle';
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
  readonly linkedSwarm?: SwarmRunView | null | undefined;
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

function NodeSwitcherBar({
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
}: {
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
}): ReactElement {
  const { t } = useTranslation();
  const selectedStatus = nodeStatusOf(selectedNode);
  const selectedVerdict = humanNodeVerdict(selectedStatus);
  const canRerunFromSelectedNode =
    !isLiveActive &&
    !mutationsLocked &&
    !isDispatchingWave &&
    onRetryFromStage !== undefined;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)]/60 pb-2.5">
      <div
        role="group"
        aria-label={t('dag.nodeWorkspace.switcherAria')}
        className="flex flex-wrap items-center gap-1"
      >
        {nodes.map((n) => {
          const isCurrent = n.nodeId === selectedNode.nodeId;
          const nVerdict = humanNodeVerdict(nodeStatusOf(n));
          return (
            <button
              key={`switch-node-${n.nodeId}`}
              type="button"
              aria-pressed={isCurrent}
              data-testid={`dag-node-switch-${n.nodeId}`}
              onClick={() => {
                onSelectNode(n.nodeId);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs transition-colors duration-150 ${
                isCurrent
                  ? 'bg-[var(--secondary)] font-semibold text-[var(--foreground)]'
                  : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)]/60 hover:text-[var(--foreground)]'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${nVerdict.dotClass}`}
                aria-hidden="true"
              />
              <span>
                #{n.ordinal} {n.title}
              </span>
            </button>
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
              const stageIdx = stageIndexByNodeId.get(selectedNode.nodeId) ?? 0;
              void onRetryFromStage(stageIdx, selectedNode.nodeId);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--link-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--link)] transition-opacity duration-150 hover:opacity-90"
          >
            <PlayIcon className="w-3 h-3 shrink-0" />
            <span>{t('dag.stageGraph.rerunFromNode')}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

function NodeMetadataSidebar({
  selectedNode,
  selectedVerdictStatus,
  modelSubtitle,
  nodeTitleById,
}: {
  readonly selectedNode: DagNodeView;
  readonly selectedVerdictStatus: string;
  readonly modelSubtitle: string | null;
  readonly nodeTitleById: ReadonlyMap<string, string>;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <aside className="divide-y divide-[var(--border)]/60 text-xs">
      <div className="pb-3.5 space-y-1">
        <div className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('dag.nodeWorkspace.objective')}
        </div>
        <p className="text-xs leading-relaxed text-[var(--foreground)] break-words">
          {selectedNode.objective}
        </p>
      </div>

      <div className="py-3.5 space-y-1">
        <div className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('dag.nodeWorkspace.dependencies')}
        </div>
        <div className="text-xs text-[var(--foreground)] leading-relaxed">
          {selectedNode.waitingOn.length === 0
            ? t('dag.nodeWorkspace.noDependencies')
            : selectedNode.waitingOn
                .map((id) => nodeTitleById.get(id) ?? id.slice(0, 8))
                .join(', ')}
        </div>
      </div>

      <div className="pt-3.5 space-y-1.5">
        <div className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('dag.nodeWorkspace.verification')}
        </div>
        <div className="text-[11px] text-[var(--foreground)] leading-relaxed tabular-nums">
          {t('dag.nodeWorkspace.statusLine', {
            status: selectedVerdictStatus,
            lifecycle: selectedNode.lifecycle,
            revision: selectedNode.revision,
            evidence: selectedNode.evidenceCount,
          })}
        </div>
        {modelSubtitle !== null ? (
          <div className="text-[11px] text-[var(--muted-foreground)]">
            {t('dag.nodeWorkspace.modelPrefix')} <span className="font-mono">{modelSubtitle}</span>
          </div>
        ) : null}
        {selectedNode.lifecycleReason !== null && selectedNode.lifecycleReason.trim().length > 0 ? (
          <div className="pt-1 text-[11px] text-[var(--error)] leading-relaxed">
            {selectedNode.lifecycleReason}
          </div>
        ) : null}
      </div>
    </aside>
  );
}

export function DagNodeExecutionWorkspace({
  nodes,
  selectedNode,
  stageIndexByNodeId,
  stageCount,
  nodeTitleById,
  stream,
  linkedSwarm,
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
    linkedSwarm,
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
    <div
      data-testid="dag-agent-execution-screen"
      className="flex flex-1 min-h-[26rem] flex-col gap-4 border-t border-[var(--border)] pt-4"
    >
      <NodeSwitcherBar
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

      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)] gap-6 items-stretch">
        <NodeMetadataSidebar
          selectedNode={selectedNode}
          selectedVerdictStatus={humanNodeVerdict(selectedStatus).status}
          modelSubtitle={modelSubtitle}
          nodeTitleById={nodeTitleById}
        />

        <div className="flex flex-col min-w-0 min-h-0 lg:border-l lg:border-[var(--border)]/60 lg:pl-6 gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <span className="font-semibold text-[var(--foreground)]">
              {selectedNode.ordinal}. {selectedNode.title}
            </span>
            <span className={headerBadge.className}>{headerBadge.label}</span>
          </div>

          <div className="flex-1 min-h-[24rem] overflow-y-auto codex-scroll pb-3">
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
        </div>
      </div>
    </div>
  );
}
