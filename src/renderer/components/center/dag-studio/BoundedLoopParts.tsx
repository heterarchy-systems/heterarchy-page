import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConvergenceRoundRecord, DagRunCircuitTrippedKind } from '../../../api/types';
import type { WaveRoleKind } from '../waveDagProjection';
import { SIX_ROLE_ORDER } from './dagRoleMeta';
import type { HybridEdgeConnection } from './hybridStudioModel';

function circuitBreakerLabelKey(kind: DagRunCircuitTrippedKind | null | undefined):
  | 'dag.hybrid.circuitMaxRounds'
  | 'dag.hybrid.circuitOscillation'
  | 'dag.hybrid.circuitSpin'
  | 'dag.hybrid.circuitBudget'
  | null {
  switch (kind) {
    case 'MAX_ROUNDS_EXCEEDED':
      return 'dag.hybrid.circuitMaxRounds';
    case 'OSCILLATION_DETECTED':
      return 'dag.hybrid.circuitOscillation';
    case 'SPIN_DETECTED':
      return 'dag.hybrid.circuitSpin';
    case 'BUDGET_EXHAUSTED':
      return 'dag.hybrid.circuitBudget';
    default:
      return null;
  }
  }

function formatRoundStatusBadge(
  round: ConvergenceRoundRecord,
  isLatestRound: boolean,
  isEscalated: boolean,
): {
  readonly key:
    | 'dag.hybrid.roundBadgeRejected'
    | 'dag.hybrid.roundBadgePassed'
    | 'dag.hybrid.roundBadgeEscalated'
    | 'dag.hybrid.roundBadgeActive';
  readonly className: string;
} {
  if (
    (round.circuitTrippedKind !== null && round.circuitTrippedKind !== 'NONE') ||
    (isEscalated && isLatestRound)
  ) {
    return {
      key: 'dag.hybrid.roundBadgeEscalated',
      className: 'bg-[var(--error-soft)] text-[var(--error)]',
    };
  }
  if (round.verifierOutcome === 'PASSED') {
    return {
      key: 'dag.hybrid.roundBadgePassed',
      className: 'bg-[var(--success-soft)] text-[var(--success)]',
    };
  }
  if (round.reviewerVerdict === 'REJECTED' || round.verifierOutcome === 'FAILED') {
    return {
      key: 'dag.hybrid.roundBadgeRejected',
      className: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    };
  }
  return {
    key: 'dag.hybrid.roundBadgeActive',
    className: 'bg-[var(--link-soft)] text-[var(--link)]',
  };
}

export function HybridLoopToolbar({
  rounds,
  activeRound,
  maxRounds,
  isLatestRound,
  isEscalated,
  roleFilter,
  onSelectRound,
  onChangeRoleFilter,
}: {
  readonly rounds: readonly ConvergenceRoundRecord[];
  readonly activeRound: ConvergenceRoundRecord | null;
  readonly maxRounds: number;
  readonly isLatestRound: boolean;
  readonly isEscalated: boolean;
  readonly roleFilter: WaveRoleKind | 'ALL';
  readonly onSelectRound: (roundOrdinal: number) => void;
  readonly onChangeRoleFilter: (next: WaveRoleKind | 'ALL') => void;
}): ReactElement {
  const { t } = useTranslation();
  const badge =
    activeRound !== null ? formatRoundStatusBadge(activeRound, isLatestRound, isEscalated) : null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] pb-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        {rounds.length > 0 ? (
          <div
            role="tablist"
            aria-label={t('dag.hybrid.zoneLoopTitle')}
            className="inline-flex items-center rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] p-0.5"
          >
            {rounds.map((round) => {
              const active = activeRound?.roundOrdinal === round.roundOrdinal;
              const suffix =
                round.reviewerVerdict === 'REJECTED' || round.verifierOutcome === 'FAILED'
                  ? ' · ↺'
                  : round.verifierOutcome === 'PASSED'
                    ? ' · ✓'
                    : '';
              return (
                <button
                  key={`round-${String(round.roundOrdinal)}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`dag-loop-round-tab-${String(round.roundOrdinal)}`}
                  onClick={() => {
                    onSelectRound(round.roundOrdinal);
                  }}
                  className={`cursor-pointer rounded-full px-3 py-1 font-medium transition-colors ${
                    active
                      ? 'bg-[var(--card)] font-semibold text-[var(--foreground)] shadow-2xs'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {t('dag.hybrid.roundTabLabel', { round: round.roundOrdinal })}
                  {suffix}
                </button>
              );
            })}
          </div>
        ) : null}

        {badge !== null && activeRound !== null ? (
          <span
            data-testid="dag-loop-round-status-badge"
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${badge.className}`}
          >
            {t(badge.key, { round: activeRound.roundOrdinal, max: maxRounds })}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          data-testid="dag-role-filter-ALL"
          onClick={() => {
            onChangeRoleFilter('ALL');
          }}
          className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
            roleFilter === 'ALL'
              ? 'bg-[var(--foreground)] text-[var(--background)]'
              : 'bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
          }`}
        >
          {t('dag.hybrid.roleFilterAll')}
        </button>
        {SIX_ROLE_ORDER.map((role) => (
          <button
            key={role}
            type="button"
            data-testid={`dag-role-filter-${role}`}
            onClick={() => {
              onChangeRoleFilter(role);
            }}
            className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              roleFilter === role
                ? 'bg-[var(--foreground)] text-[var(--background)]'
                : 'bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            {t(`dag.hybrid.roles.${role}.name`)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function BoundedLoopZoneHeader({
  activeRound,
  maxRounds,
  isEscalated,
  dagRunId,
  onOpenDecisionInbox,
}: {
  readonly activeRound: ConvergenceRoundRecord | null;
  readonly maxRounds: number;
  readonly isEscalated: boolean;
  readonly dagRunId: string;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const circuitKey = circuitBreakerLabelKey(activeRound?.circuitTrippedKind);
  const showFastFail =
    activeRound?.reviewerVerdict === 'REJECTED' || activeRound?.verifierSkipped === true;
  const rejectionReason = activeRound?.rejectionSummary ?? null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[var(--foreground)]">
            {t('dag.hybrid.zoneLoopTitle')}
          </span>
          <span className="text-[11px] text-[var(--muted-foreground)]">
            {t('dag.hybrid.zoneLoopSubtitle')}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {showFastFail ? (
            <span
              data-testid="dag-loop-reviewer-fast-fail-badge"
              className="rounded-full bg-[var(--warning-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--warning)]"
            >
              {t('dag.hybrid.reviewerFastFailBadge')}
            </span>
          ) : null}
          {circuitKey !== null ? (
            <span
              data-testid="dag-loop-circuit-breaker-badge"
              className="rounded-full bg-[var(--error-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--error)]"
            >
              {t(circuitKey, {
                round: activeRound?.roundOrdinal ?? maxRounds,
                max: maxRounds,
              })}
            </span>
          ) : null}
        </div>
      </div>

      {rejectionReason !== null ? (
        <p
          data-testid="dag-loop-rejection-reason"
          className="rounded-xl bg-[var(--card)] px-3 py-2 text-[11px] text-[var(--foreground)]"
        >
          {rejectionReason}
        </p>
      ) : null}

      {isEscalated ? (
        <div
          data-testid="dag-loop-escalation-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--warning)] bg-[var(--card)] px-3.5 py-2.5 text-xs"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="font-semibold text-[var(--warning)]">{t('dag.hybrid.escalationTitle')}</p>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              {t('dag.hybrid.escalationBody')}
            </p>
          </div>
          {onOpenDecisionInbox !== undefined ? (
            <button
              type="button"
              data-testid="dag-loop-jump-decision-inbox-btn"
              onClick={() => {
                onOpenDecisionInbox(dagRunId);
              }}
              className="shrink-0 cursor-pointer rounded-full bg-[var(--foreground)] px-3.5 py-1.5 text-[11px] font-medium text-[var(--background)] hover:opacity-90"
            >
              {t('dag.hybrid.jumpDecisionInbox')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function HybridEdgeSeqPillsBar({
  edges,
  selectedEdgeSeq,
  variant = 'inline',
  onSelectEdgeSeq,
}: {
  readonly edges: readonly HybridEdgeConnection[];
  readonly selectedEdgeSeq: number | null;
  readonly variant?: 'inline' | 'card' | undefined;
  readonly onSelectEdgeSeq: (seq: number) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const seqEdges = edges.filter(
    (edge): edge is HybridEdgeConnection & { readonly eventSeq: number } => edge.eventSeq !== null,
  );
  if (seqEdges.length === 0) {
    return null;
  }
  const containerClass =
    variant === 'card'
      ? 'flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 text-xs'
      : 'flex flex-wrap items-center gap-2 border-t border-[var(--card-border)] pt-2.5 text-xs';
  return (
    <div data-testid="dag-edge-seq-pills-bar" className={containerClass}>
      {seqEdges.map((edge) => {
        const selected = selectedEdgeSeq === edge.eventSeq;
        const pillClass = selected
          ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
          : edge.kind === 'feedback'
            ? 'border-[var(--warning)] bg-[var(--card)] text-[var(--warning)] hover:bg-[var(--warning-soft)]'
            : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] hover:border-[var(--foreground)]';
        return (
          <button
            key={edge.id}
            type="button"
            data-testid={`dag-edge-seq-pill-${String(edge.eventSeq)}`}
            aria-pressed={selected}
            onClick={() => {
              onSelectEdgeSeq(edge.eventSeq);
            }}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium transition-colors ${pillClass}`}
          >
            <span>
              {edge.kind === 'feedback'
                ? t('dag.hybrid.feedbackLoopLabel', { seq: edge.eventSeq })
                : `#${String(edge.eventSeq)}`}
            </span>
          </button>
        );
      })}
    </div>
  );
}
