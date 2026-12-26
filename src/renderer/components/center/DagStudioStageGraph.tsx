import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { CliExecutionUsageReceipt, ComposerSlotRole } from '../../api/types';
import { CheckIcon, PlayIcon } from '../icons/MonolineIcons';
import type { DagNodeView } from '../types/uiModels';
import { DagRoleIcon } from './dag-studio/DagRoleTaxonomy';
import { normalizeWaveRoleKind } from './dag-studio/dagRoleMeta';
import type { EffectiveDagNodeStatus } from './dag-studio/dagStudioTypes';
import {
  SubagentPolicyToggle,
  SubagentStatusBadge,
} from './SubagentPolicyToggle';
import {
  computeDagStageGraphLayout,
  STAGE_COL_WIDTH_PX,
  STAGE_CONNECTOR_WIDTH_PX,
  STAGE_HEADER_HEIGHT_PX,
  STAGE_PITCH_PX,
  type DagEdgeInput,
  type DagStageSummary,
  type PositionedDagEdge,
  type PositionedDagNode,
} from './dagStageGraphLayout';

export { STAGE_COL_WIDTH_PX, STAGE_CONNECTOR_WIDTH_PX, STAGE_PITCH_PX, type EffectiveDagNodeStatus };

export interface DagNodeVerdictView {
  readonly status: EffectiveDagNodeStatus;
  readonly label: string;
  readonly shortLabel: string;
  readonly badgeClass: string;
  readonly dotClass: string;
  readonly accentVar: string;
}

export interface DagStudioStageGraphProps {
  readonly layers: readonly (readonly DagNodeView[])[];
  readonly edges?: readonly DagEdgeInput[] | undefined;
  readonly selectedNodeId: string | null;
  readonly zoomPercent: number;
  readonly ribbonSvgWidth?: number | undefined;
  readonly ribbonSvgHeight?: number | undefined;
  readonly isPaused: boolean;
  readonly isRunAborted: boolean;
  readonly isLiveActive?: boolean | undefined;
  readonly mutationsLocked?: boolean | undefined;
  readonly isDispatchingWave?: boolean | undefined;
  readonly resolveVerdict: (node: DagNodeView) => DagNodeVerdictView;
  readonly extractModelSubtitle: (node: DagNodeView) => string | null;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onRetryFromStage?: ((waveIndex: number, nodeId?: string) => void | Promise<void>) | undefined;
  readonly resolveSubagentState?:
    | ((
        node: DagNodeView,
        stageIdx: number,
        stageCount: number,
      ) => { readonly allowSubagents: boolean; readonly role: ComposerSlotRole })
    | undefined;
  readonly onToggleNodeSubagents?: ((nodeId: string) => void) | undefined;
  readonly subagentToggleDisabled?: boolean | undefined;
}

const STAGE_ROLE_KEYS = {
  design: 'dag.stageGraph.roleDesign',
  build: 'dag.stageGraph.roleBuild',
  verify: 'dag.stageGraph.roleVerify',
} as const;

function formatStageHeading(stageIdx: number, stageCount: number): {
  readonly code: string;
  readonly kind: 'design' | 'build' | 'verify';
} {
  if (stageIdx === 0) {
    return { code: 'STAGE 1', kind: 'design' };
  }
  if (stageIdx === stageCount - 1 && stageCount >= 2) {
    return { code: `STAGE ${String(stageIdx + 1)}`, kind: 'verify' };
  }
  return { code: `STAGE ${String(stageIdx + 1)}`, kind: 'build' };
}

function StageKindIcon({ kind }: { readonly kind: 'design' | 'build' | 'verify' }): ReactElement {
  if (kind === 'design') {
    return (
      <svg
        viewBox="0 0 14 14"
        fill="none"
        className="size-3.5 shrink-0"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="3.2" cy="3.5" r="1.5" />
        <circle cx="10.8" cy="3.5" r="1.5" />
        <circle cx="7" cy="10.5" r="1.5" />
        <path d="M4.6 4.2 6.1 9.1M9.4 4.2 7.9 9.1" />
      </svg>
    );
  }
  if (kind === 'verify') {
    return (
      <svg
        viewBox="0 0 14 14"
        fill="none"
        className="size-3.5 shrink-0"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M7 1.75 11.5 3.4v3.35c0 2.65-1.85 4.65-4.5 5.5-2.65-.85-4.5-2.85-4.5-5.5V3.4L7 1.75Z" />
        <path d="m5.15 7.05 1.3 1.3 2.55-2.65" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 14 14"
      fill="none"
      className="size-3.5 shrink-0"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4.5 4.25 1.75 7 4.5 9.75M9.5 4.25 12.25 7 9.5 9.75M7.9 2.75 6.1 11.25" />
    </svg>
  );
}

function splitNodeTitleParts(rawTitle: string): {
  readonly primary: string;
  readonly secondary: string | null;
} {
  const sepIndex = rawTitle.indexOf(' · ');
  if (sepIndex <= 0) {
    return { primary: rawTitle, secondary: null };
  }
  return {
    primary: rawTitle.slice(0, sepIndex),
    secondary: rawTitle.slice(sepIndex + 3),
  };
}

function resolveProviderTint(subtitle: string | null): string {
  const lower = (subtitle ?? '').toLowerCase();
  if (lower.includes('claude')) {
    return '#c26d3a';
  }
  if (lower.includes('gemini')) {
    return '#2563eb';
  }
  if (lower.includes('gpt') || lower.includes('codex')) {
    return '#0f766e';
  }
  return 'var(--muted-foreground)';
}

function RunningNodeSolidOutline({ nodeId }: { readonly nodeId: string }): ReactElement {
  return (
    <svg
      data-testid={`dag-node-running-outline-${nodeId}`}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
    >
      <rect
        x="0.5"
        y="0.5"
        width="calc(100% - 1px)"
        height="calc(100% - 1px)"
        rx="11.5"
        fill="none"
        stroke="color-mix(in srgb, var(--link) 32%, var(--border))"
        strokeWidth="1.25"
      />
      <rect
        x="0.5"
        y="0.5"
        width="calc(100% - 1px)"
        height="calc(100% - 1px)"
        rx="11.5"
        pathLength={100}
        fill="none"
        stroke="var(--link)"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeDasharray="28 22 28 22"
        className="dag-node-running-orbit"
      />
    </svg>
  );
}

function StageHeaderPill({
  stage,
  stageCount,
}: {
  readonly stage: DagStageSummary;
  readonly stageCount: number;
}): ReactElement {
  const { t } = useTranslation();
  const heading = formatStageHeading(stage.stageIdx, stageCount);
  const pillSurface =
    stage.status === 'verified'
      ? 'border-[color-mix(in_srgb,var(--success)_34%,var(--border))] bg-[var(--card)] text-[var(--foreground)]'
      : stage.status === 'running'
        ? 'border-[color-mix(in_srgb,var(--link)_38%,var(--border))] bg-[var(--card)] text-[var(--foreground)]'
        : stage.status === 'failed'
          ? 'border-[color-mix(in_srgb,var(--error)_38%,var(--border))] bg-[var(--card)] text-[var(--foreground)]'
          : 'border-[var(--border)]/85 bg-[var(--card)]/90 text-[var(--muted-foreground)]';

  const iconTint =
    stage.status === 'verified'
      ? 'text-[var(--success)]'
      : stage.status === 'running'
        ? 'text-[var(--link)]'
        : stage.status === 'failed'
          ? 'text-[var(--error)]'
          : 'text-[var(--muted-foreground)]';

  return (
    <div
      style={{
        left: `${String(stage.x)}px`,
        top: '0px',
        width: `${String(stage.width)}px`,
        height: `${String(STAGE_HEADER_HEIGHT_PX - 6)}px`,
      }}
      className={`absolute flex items-center justify-between rounded-lg border px-2.5 text-[11px] shadow-[0_1px_2px_rgba(20,20,23,0.03)] ${pillSurface}`}
    >
      <span className="inline-flex min-w-0 items-center gap-1.5 font-mono font-semibold tracking-tight">
        <span className={iconTint}>
          <StageKindIcon kind={heading.kind} />
        </span>
        <span>
          {heading.code} · {t(STAGE_ROLE_KEYS[heading.kind])}
        </span>
      </span>

      <span
        className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
          stage.status === 'verified'
            ? 'bg-[var(--success-soft)] text-[var(--success)]'
            : 'bg-[var(--secondary)]/85 text-[var(--muted-foreground)]'
        }`}
      >
        {stage.status === 'verified' ? (
          <CheckIcon className="size-2.5 text-[var(--success)]" />
        ) : null}
        <span>
          {stage.status === 'verified'
            ? t('dag.stageGraph.stageDone', { verified: stage.verifiedCount, total: stage.nodeCount })
            : `${String(stage.verifiedCount)}/${String(stage.nodeCount)}`}
        </span>
      </span>
    </div>
  );
}

function PortConnectorHandle({
  side,
  status,
  animateRunning,
}: {
  readonly side: 'in' | 'out';
  readonly status: EffectiveDagNodeStatus;
  readonly animateRunning: boolean;
}): ReactElement {
  const ringTone =
    status === 'verified'
      ? 'border-[var(--success)] bg-[var(--success-soft)]'
      : animateRunning
        ? 'border-[var(--link)] bg-[var(--link-soft)]'
        : status === 'failed' || status === 'cancelled'
          ? 'border-[var(--error)] bg-[var(--error-soft)]'
          : 'border-[var(--muted-foreground)]/45 bg-[var(--card)]';

  const coreTone =
    status === 'verified'
      ? 'bg-[var(--success)]'
      : animateRunning
        ? 'bg-[var(--link)]'
        : status === 'failed' || status === 'cancelled'
          ? 'bg-[var(--error)]'
          : 'bg-[var(--muted-foreground)]/45';

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute top-1/2 z-10 flex size-3 -translate-y-1/2 items-center justify-center rounded-full border ${
        side === 'in' ? '-left-[6.5px]' : '-right-[6.5px]'
      } ${ringTone}`}
    >
      <span className={`size-1 rounded-full ${coreTone}`} />
    </span>
  );
}

function resolvePodCardSurfaceClass(
  animateRunning: boolean,
  isSelected: boolean,
  status: EffectiveDagNodeStatus,
): string {
  if (animateRunning) {
    return isSelected
      ? 'border border-transparent bg-[var(--card)] shadow-[0_8px_20px_-8px_rgba(9,105,218,0.28),0_2px_5px_rgba(20,20,23,0.06)]'
      : 'border border-transparent bg-[var(--card)] shadow-[0_6px_16px_-8px_rgba(9,105,218,0.22),0_1px_3px_rgba(20,20,23,0.05)] hover:shadow-[0_8px_20px_-8px_rgba(9,105,218,0.3)]';
  }
  if (isSelected) {
    return 'border-[1.5px] border-[var(--foreground)] bg-[var(--card)] shadow-[0_8px_18px_-8px_rgba(20,20,23,0.18),0_2px_4px_rgba(20,20,23,0.06)]';
  }
  if (status === 'verified') {
    return 'border border-[color-mix(in_srgb,var(--success)_38%,var(--border))] bg-[var(--card)] shadow-[0_2px_5px_-1px_rgba(20,20,23,0.05)] hover:border-[var(--success)]/70';
  }
  if (status === 'failed' || status === 'cancelled') {
    return 'border border-[color-mix(in_srgb,var(--error)_44%,var(--border))] bg-[var(--card)] shadow-[0_2px_5px_-1px_rgba(20,20,23,0.05)] hover:border-[var(--error)]/75';
  }
  if (status === 'stopped') {
    return 'border border-[color-mix(in_srgb,var(--warning)_42%,var(--border))] bg-[var(--card)] shadow-[0_2px_5px_-1px_rgba(20,20,23,0.05)] hover:border-[var(--warning)]/75';
  }
  return 'border border-[var(--border)] bg-[var(--card)] shadow-[0_2px_5px_-1px_rgba(20,20,23,0.04),0_1px_2px_rgba(20,20,23,0.03)] hover:border-[var(--muted-foreground)]/55';
}

function formatInlineUsagePill(usage: CliExecutionUsageReceipt): string | null {
  const parts: string[] = [];
  if (usage.observedModelId !== null) {
    parts.push(usage.observedModelId);
  }
  if (usage.inputTokens !== null || usage.outputTokens !== null) {
    parts.push(`${String(usage.inputTokens ?? 0)}/${String(usage.outputTokens ?? 0)}t`);
  }
  if (usage.toolCallCount > 0) {
    parts.push(`${String(usage.toolCallCount)}T`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

function PodCardBottomTelemetry({
  nodeId,
  revision,
  subtitle,
  providerColor,
  usageReceipt,
  subagentState,
  hasOverlayToggle,
}: {
  readonly nodeId: string;
  readonly revision: number;
  readonly subtitle: string;
  readonly providerColor: string;
  readonly usageReceipt?: CliExecutionUsageReceipt | null | undefined;
  readonly subagentState: { readonly allowSubagents: boolean; readonly role: ComposerSlotRole } | undefined;
  readonly hasOverlayToggle: boolean;
}): ReactElement {
  const usageLabel =
    usageReceipt !== null && usageReceipt !== undefined ? formatInlineUsagePill(usageReceipt) : null;
  const effectiveSubtitle = usageLabel !== null ? usageLabel : subtitle;
  return (
    <div
      className={`relative flex items-center justify-between gap-2 border-t border-[var(--card-border)] pt-1.5 font-mono text-[11px] text-[var(--muted-foreground)] ${
        hasOverlayToggle ? 'pr-24' : ''
      }`}
    >
      <span
        data-testid={usageLabel !== null ? `dag-usage-receipt-${nodeId}` : undefined}
        className="flex min-w-0 items-center gap-1.5 truncate"
      >
        <span
          aria-hidden="true"
          style={{ backgroundColor: providerColor }}
          className="size-1.5 shrink-0 rounded-full opacity-85"
        />
        <span className="truncate">{effectiveSubtitle}</span>
      </span>
      {subagentState !== undefined && !hasOverlayToggle ? (
        <SubagentStatusBadge
          role={subagentState.role}
          enabled={subagentState.allowSubagents}
          testId={`dag-node-subagents-badge-${nodeId}`}
        />
      ) : (
        <span className="shrink-0 rounded bg-[var(--secondary)]/80 px-1.5 py-px text-[10px] font-medium text-[var(--muted-foreground)] tabular-nums">
          r{revision}
        </span>
      )}
    </div>
  );
}

function PodCardSubagentToggle({
  nodeId,
  subagentState,
  disabled,
  onToggle,
}: {
  readonly nodeId: string;
  readonly subagentState: { readonly allowSubagents: boolean; readonly role: ComposerSlotRole } | undefined;
  readonly disabled: boolean;
  readonly onToggle: ((nodeId: string) => void) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (subagentState === undefined || onToggle === undefined) {
    return null;
  }
  return (
    <div className="absolute right-2.5 bottom-2 z-20">
      <SubagentPolicyToggle
        role={subagentState.role}
        enabled={subagentState.allowSubagents}
        disabled={disabled}
        size="xs"
        testId={`dag-node-subagents-toggle-${nodeId}`}
        ariaLabel={t('dag.stageGraph.subagentToggleAria', { nodeId })}
        onToggle={() => {
          onToggle(nodeId);
        }}
      />
    </div>
  );
}

function PositionedAgentPodCard({
  item,
  isSelected,
  hasIncoming,
  hasOutgoing,
  verdict,
  modelSubtitle,
  animateRunning,
  subagentState,
  subagentToggleDisabled,
  onSelectNode,
  onRetryFromStage,
  onToggleNodeSubagents,
}: {
  readonly item: PositionedDagNode;
  readonly isSelected: boolean;
  readonly hasIncoming: boolean;
  readonly hasOutgoing: boolean;
  readonly verdict: DagNodeVerdictView;
  readonly modelSubtitle: string | null;
  readonly animateRunning: boolean;
  readonly subagentState?:
    | { readonly allowSubagents: boolean; readonly role: ComposerSlotRole }
    | undefined;
  readonly subagentToggleDisabled?: boolean | undefined;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onRetryFromStage?: ((waveIndex: number, nodeId?: string) => void | Promise<void>) | undefined;
  readonly onToggleNodeSubagents?: ((nodeId: string) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { node, stageIdx, x, y, width, cardHeight, showInlineRetry } = item;
  const titleParts = splitNodeTitleParts(node.title);
  const subtitle = modelSubtitle ?? node.objective;
  const providerColor = resolveProviderTint(modelSubtitle);
  const hasOverlayToggle = subagentState !== undefined && onToggleNodeSubagents !== undefined;

  const surfaceClass = resolvePodCardSurfaceClass(animateRunning, isSelected, verdict.status);

  return (
    <div
      style={{
        left: `${String(x)}px`,
        top: `${String(y)}px`,
        width: `${String(width)}px`,
      }}
      className="absolute space-y-1"
    >
      <div className="relative" style={{ height: `${String(cardHeight)}px` }}>
        <button
          type="button"
          data-testid={`dag-studio-node-${node.nodeId}`}
          data-node-status={verdict.status}
          data-node-running-animated={animateRunning ? 'true' : 'false'}
          aria-pressed={isSelected}
          style={{ height: `${String(cardHeight)}px` }}
          onClick={() => {
            onSelectNode(node.nodeId);
          }}
          className={`group relative flex w-full cursor-pointer flex-col justify-between rounded-xl px-3 py-2.5 text-left transition-[border-color,box-shadow,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--link)] ${surfaceClass}`}
        >
          {animateRunning ? <RunningNodeSolidOutline nodeId={node.nodeId} /> : null}
          {hasIncoming ? (
            <PortConnectorHandle
              side="in"
              status={verdict.status}
              animateRunning={animateRunning}
            />
          ) : null}
          {hasOutgoing ? (
            <PortConnectorHandle
              side="out"
              status={verdict.status}
              animateRunning={animateRunning}
            />
          ) : null}

          {/* Top Row: Ordinal + Role Icon + Agent Handle + Verdict Pill */}
          <div className="relative flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="relative inline-flex size-2 shrink-0 items-center justify-center">
                {animateRunning ? (
                  <span
                    aria-hidden="true"
                    className="dag-running-dot-ring absolute inset-0 rounded-full bg-[var(--link)]"
                  />
                ) : null}
                <span
                  className={`relative size-2 rounded-full ${verdict.dotClass}`}
                  aria-hidden="true"
                />
              </span>
              {subagentState !== undefined || node.roleKind !== undefined ? (
                <span className="shrink-0 text-[var(--muted-foreground)]">
                  <DagRoleIcon
                    role={normalizeWaveRoleKind(node.roleKind ?? subagentState?.role ?? 'WORKER')}
                    className="size-3"
                  />
                </span>
              ) : null}
              <span className="truncate font-mono text-xs">
                <span className="font-semibold text-[var(--foreground)]">
                  {String(node.ordinal)}. {titleParts.primary}
                </span>
                {titleParts.secondary !== null ? (
                  <span className="font-sans text-[11px] font-medium text-[var(--muted-foreground)]">
                    {' · '}
                    {titleParts.secondary}
                  </span>
                ) : null}
              </span>
            </span>

            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-semibold tracking-tight ${verdict.badgeClass}`}
            >
              {verdict.status === 'verified' ? <CheckIcon className="size-2.5" /> : null}
              <span>{verdict.shortLabel}</span>
            </span>
          </div>

          {/* Bottom Telemetry Row: Provider Accent + Model/Reasoning + Revision / Subagent Status */}
          <PodCardBottomTelemetry
            nodeId={node.nodeId}
            revision={node.revision}
            subtitle={subtitle}
            providerColor={providerColor}
            usageReceipt={node.usageReceipt}
            subagentState={subagentState}
            hasOverlayToggle={hasOverlayToggle}
          />
        </button>

        <PodCardSubagentToggle
          nodeId={node.nodeId}
          subagentState={subagentState}
          disabled={subagentToggleDisabled === true}
          onToggle={onToggleNodeSubagents}
        />
      </div>

      {showInlineRetry && onRetryFromStage !== undefined ? (
        <button
          type="button"
          data-testid={`dag-stage-retry-${node.nodeId}`}
          aria-label={t('dag.stageGraph.rerunFromNodeAria', { title: node.title })}
          onClick={() => {
            void onRetryFromStage(stageIdx, node.nodeId);
          }}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--card)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--link)] border border-[color-mix(in_srgb,var(--link)_30%,var(--border))] shadow-2xs transition-colors duration-150 hover:bg-[var(--link-soft)]"
        >
          <PlayIcon className="w-3 h-3 shrink-0" />
          <span>{t('dag.stageGraph.rerunFromNode')}</span>
        </button>
      ) : null}
    </div>
  );
}

function renderDirectedEdge(
  edge: PositionedDagEdge,
  hasSelection: boolean,
): ReactElement {
  const mutedOpacity = hasSelection && !edge.isHighlighted ? 0.42 : 1;

  if (edge.visualState === 'flowing') {
    return (
      <g key={edge.key} opacity={mutedOpacity}>
        <path
          d={edge.pathD}
          fill="none"
          stroke="color-mix(in srgb, var(--link) 24%, var(--border))"
          strokeWidth={edge.isHighlighted ? 2.1 : 1.65}
          markerEnd="url(#dag-studio-arrow-flowing)"
        />
        <path
          data-testid={
            edge.isPrimaryRunningForStage
              ? `dag-ribbon-running-line-${String(edge.upstreamStageIdx)}`
              : undefined
          }
          d={edge.pathD}
          pathLength={100}
          fill="none"
          stroke="var(--link)"
          strokeWidth={edge.isHighlighted ? 2.35 : 2}
          strokeLinecap="round"
          strokeDasharray="24 76"
          className="dag-ribbon-running-flow"
        />
      </g>
    );
  }

  const strokeColor =
    edge.visualState === 'verified'
      ? 'var(--success)'
      : edge.visualState === 'failed'
        ? 'var(--error)'
        : edge.isHighlighted
          ? 'color-mix(in srgb, var(--foreground) 48%, var(--border))'
          : 'color-mix(in srgb, var(--foreground) 26%, var(--border))';

  const markerId =
    edge.visualState === 'verified'
      ? 'dag-studio-arrow-verified'
      : edge.visualState === 'failed'
        ? 'dag-studio-arrow-failed'
        : edge.isHighlighted
          ? 'dag-studio-arrow-selected'
          : 'dag-studio-arrow-pending';

  return (
    <path
      key={edge.key}
      d={edge.pathD}
      fill="none"
      stroke={strokeColor}
      strokeWidth={edge.isHighlighted ? 2.15 : 1.65}
      strokeDasharray={edge.visualState === 'pending' ? '5 4' : undefined}
      markerEnd={`url(#${markerId})`}
      opacity={mutedOpacity}
    />
  );
}

export function DagStudioStageGraph({
  layers,
  edges,
  selectedNodeId,
  zoomPercent,
  isPaused,
  isRunAborted,
  isLiveActive: isLiveActiveProp,
  mutationsLocked = false,
  isDispatchingWave = false,
  resolveVerdict,
  extractModelSubtitle,
  onSelectNode,
  onRetryFromStage,
  resolveSubagentState,
  onToggleNodeSubagents,
  subagentToggleDisabled = false,
}: DagStudioStageGraphProps): ReactElement {
  const { t } = useTranslation();
  const verdictCache = new Map<string, DagNodeVerdictView>();

  const verdictFor = (node: DagNodeView): DagNodeVerdictView => {
    const existing = verdictCache.get(node.nodeId);
    if (existing !== undefined) {
      return existing;
    }
    const computed = resolveVerdict(node);
    verdictCache.set(node.nodeId, computed);
    return computed;
  };

  const hasRunningNode = layers.some((stageNodes) =>
    stageNodes.some((node) => verdictFor(node).status === 'running'),
  );
  const isLiveActive =
    isLiveActiveProp !== undefined
      ? isLiveActiveProp
      : !isRunAborted && !isPaused && hasRunningNode;
  const canOfferNodeRetry =
    onRetryFromStage !== undefined && !isLiveActive && !mutationsLocked && !isDispatchingWave;

  const layout = computeDagStageGraphLayout({
    layers,
    edges,
    selectedNodeId,
    isLiveActive,
    statusOf: (node) => verdictFor(node).status,
    canRetryNode: (node, status) =>
      canOfferNodeRetry &&
      (status === 'failed' ||
        status === 'cancelled' ||
        status === 'stopped' ||
        node.nodeId === selectedNodeId ||
        (isPaused && status !== 'verified')),
  });

  const hasSelection =
    selectedNodeId !== null && layout.nodes.some((item) => item.node.nodeId === selectedNodeId);

  return (
    <div
      style={{
        width: `${String(layout.totalWidth)}px`,
        height: `${String(layout.totalHeight)}px`,
      }}
      className="relative select-none"
    >
      {/* Unified Coordinate SVG Layer: Stage Connectors + Fan-Out / Fan-In Bezier Edges */}
      <svg
        data-testid="dag-studio-svg"
        data-zoom-percent={String(zoomPercent)}
        viewBox={`0 0 ${String(layout.totalWidth)} ${String(layout.totalHeight)}`}
        style={{
          width: `${String(layout.totalWidth)}px`,
          height: `${String(layout.totalHeight)}px`,
        }}
        className="pointer-events-none absolute inset-0 block overflow-visible"
        role="img"
        aria-label={t('dag.stageGraph.graphAria')}
      >
        <defs>
          <marker
            id="dag-studio-arrow-verified"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M1.2 1.4 6.8 4 1.2 6.6Z" fill="var(--success)" />
          </marker>
          <marker
            id="dag-studio-arrow-flowing"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M1.2 1.4 6.8 4 1.2 6.6Z" fill="var(--link)" />
          </marker>
          <marker
            id="dag-studio-arrow-failed"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M1.2 1.4 6.8 4 1.2 6.6Z" fill="var(--error)" />
          </marker>
          <marker
            id="dag-studio-arrow-selected"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path
              d="M1.2 1.4 6.8 4 1.2 6.6Z"
              fill="color-mix(in srgb, var(--foreground) 55%, var(--border))"
            />
          </marker>
          <marker
            id="dag-studio-arrow-pending"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="5"
            markerHeight="5"
            orient="auto"
          >
            <path
              d="M1.2 1.4 6.8 4 1.2 6.6Z"
              fill="color-mix(in srgb, var(--foreground) 32%, var(--border))"
            />
          </marker>
        </defs>

        {/* Subtle Top Header Stage Connectors + Anchor Dots */}
        {layout.stages.map((stage, idx) => {
          const nextStage = layout.stages[idx + 1];
          const headerY = (STAGE_HEADER_HEIGHT_PX - 6) / 2;
          const dotColor =
            stage.status === 'verified'
              ? 'var(--success)'
              : stage.status === 'running'
                ? 'var(--link)'
                : stage.status === 'failed'
                  ? 'var(--error)'
                  : 'var(--border)';
          return (
            <g key={`stage-anchor-${String(stage.stageIdx)}`}>
              {nextStage !== undefined ? (
                <line
                  x1={stage.x + stage.width + 6}
                  y1={headerY}
                  x2={nextStage.x - 6}
                  y2={headerY}
                  stroke="color-mix(in srgb, var(--foreground) 14%, var(--border))"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
              ) : null}
              <circle
                data-testid={`dag-ribbon-dot-${String(stage.stageIdx)}`}
                cx={stage.centerX}
                cy={headerY}
                r={2}
                fill={dotColor}
                opacity={0.01}
              />
            </g>
          );
        })}

        {/* Directed Fan-Out & Fan-In Cubic Bezier Edges */}
        {layout.edges.map((edge) => renderDirectedEdge(edge, hasSelection))}
      </svg>

      {/* Stage Header Pills */}
      {layout.stages.map((stage) => (
        <StageHeaderPill
          key={`stage-header-${String(stage.stageIdx)}`}
          stage={stage}
          stageCount={layout.stages.length}
        />
      ))}

      {/* Symmetrically Centered Agent Pod Cards */}
      {layout.nodes.map((item) => {
        const verdict = verdictFor(item.node);
        const subagentState = resolveSubagentState?.(
          item.node,
          item.stageIdx,
          layout.stages.length,
        );
        return (
          <PositionedAgentPodCard
            key={item.node.nodeId}
            item={item}
            isSelected={selectedNodeId === item.node.nodeId}
            hasIncoming={layout.hasIncomingByNodeId.has(item.node.nodeId)}
            hasOutgoing={layout.hasOutgoingByNodeId.has(item.node.nodeId)}
            verdict={verdict}
            modelSubtitle={extractModelSubtitle(item.node)}
            animateRunning={verdict.status === 'running' && isLiveActive}
            subagentState={subagentState}
            subagentToggleDisabled={subagentToggleDisabled}
            onSelectNode={onSelectNode}
            onRetryFromStage={onRetryFromStage}
            onToggleNodeSubagents={onToggleNodeSubagents}
          />
        );
      })}
    </div>
  );
}
