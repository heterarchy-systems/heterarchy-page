import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionAssistantReceipt,
  DiscussionBudgetState,
  DiscussionInputBaseline,
  DiscussionPhaseKind,
  DiscussionSpec,
} from '../../api/types';
import {
  findBenchmarkModelByIdOrName,
  formatNativeEffectTitle,
} from '../../config/modelCatalog';
import { FolderClosedIcon, SearchIcon, ShieldIcon } from '../icons/MonolineIcons';
import {
  formatPhaseKindLabel,
  summarizeSeatAssistantStatus,
  type SeatAssistantDisplayKind,
  type SeatAssistantStatusSummary,
} from './discussionMultipartyConfig';
import type { DiscussionActiveStep } from './runDiscussion';

export interface DiscussionMultipartyHeaderStripProps {
  readonly spec?: DiscussionSpec | null | undefined;
  readonly currentPhase?: DiscussionPhaseKind | null | undefined;
  readonly currentBaseline?: DiscussionInputBaseline | null | undefined;
  readonly budget?: DiscussionBudgetState | null | undefined;
  readonly assistantReceipts?: readonly DiscussionAssistantReceipt[] | undefined;
  readonly activeSteps: readonly DiscussionActiveStep[];
  readonly running: boolean;
  readonly selectedParticipantFilter: string;
  readonly onChangeParticipantFilter: (participantId: string) => void;
  readonly availablePhases: readonly string[];
  readonly selectedPhaseFilter: string;
  readonly onChangePhaseFilter: (phaseId: string) => void;
}

function assistantBadgeToneClass(kind: SeatAssistantDisplayKind): string {
  switch (kind) {
    case 'running':
      return 'border-[var(--link)]/35 bg-[var(--link-soft)] text-[var(--link)]';
    case 'completed':
      return 'border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]';
    case 'skipped':
    case 'waiting':
      return 'border-[var(--warning)]/35 bg-[var(--warning-soft)] text-[var(--warning)]';
    case 'failed':
      return 'border-[var(--error)]/35 bg-[var(--error-soft)] text-[var(--error)]';
    case 'cancelled':
      return 'border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]';
  }
}

function SeatAssistantStatusBadge({
  participantId,
  summary,
}: {
  readonly participantId: string;
  readonly summary: SeatAssistantStatusSummary;
}): ReactElement {
  return (
    <span
      data-testid={`discussion-seat-assistant-status-${participantId}`}
      data-assistant-status={summary.kind}
      title={summary.tooltip}
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${assistantBadgeToneClass(summary.kind)}`}
    >
      <SearchIcon className="size-2.5 shrink-0" />
      <span>{summary.badgeText}</span>
    </span>
  );
}

export function DiscussionMultipartyHeaderStrip({
  spec,
  currentPhase,
  currentBaseline,
  budget,
  assistantReceipts = [],
  activeSteps,
  running,
  selectedParticipantFilter,
  onChangeParticipantFilter,
  availablePhases,
  selectedPhaseFilter,
  onChangePhaseFilter,
}: DiscussionMultipartyHeaderStripProps): ReactElement | null {
  const { t } = useTranslation();
  if (spec == null && currentPhase == null && budget == null && assistantReceipts.length === 0) {
    return null;
  }

  const participants = spec?.participants ?? [];
  const receiptsByParticipant = new Map<string, DiscussionAssistantReceipt[]>();
  for (const receipt of assistantReceipts) {
    const existing = receiptsByParticipant.get(receipt.participantId);
    if (existing !== undefined) {
      existing.push(receipt);
    } else {
      receiptsByParticipant.set(receipt.participantId, [receipt]);
    }
  }
  const activeParticipantIds = activeSteps
    .map((step) => step.participantId ?? step.role)
    .filter((id, idx, arr) => arr.indexOf(id) === idx);

  return (
    <div
      data-testid="discussion-multiparty-header-strip"
      className="mx-auto w-full space-y-2 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)]/65 px-4 py-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="discussion-current-phase-badge"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--link)]/35 bg-[var(--link-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--foreground)]"
          >
            <ShieldIcon className="size-3 shrink-0 text-[var(--link)]" />
            <span>{formatPhaseKindLabel(currentPhase)}</span>
          </span>

          {spec != null ? (
            <span className="text-[11px] text-[var(--muted-foreground)]">
              {t('discussionRoom.header.protocol')} <span className="font-mono">{spec.protocolId}</span>{' '}
              {t('discussionRoom.header.specRev', { rev: String(spec.specRevision) })}
            </span>
          ) : null}

          {running && activeParticipantIds.length > 0 ? (
            <span
              data-testid="discussion-active-participants-badge"
              className="rounded-full border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] px-2 py-0.5 text-[11px] text-[var(--debate-butter-ink)]"
            >
              {t('discussionRoom.header.running')} <span className="font-mono">{activeParticipantIds.join(', ')}</span>
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {budget != null ? (
            <span
              data-testid="discussion-two-pool-budget-badge"
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] tabular-nums ${
                budget.budgetExhaustedWaiting
                  ? 'border-[var(--error)]/40 bg-[var(--error-soft)] text-[var(--error)]'
                  : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)]'
              }`}
            >
              {t('discussionRoom.header.budget', {
                generalUsed: String(budget.generalCallsUsed),
                generalLimit: String(budget.generalPoolLimit),
                closingUsed: String(budget.closingCallsUsed),
                closingLimit: String(budget.closingReserveCalls),
              })}
            </span>
          ) : null}

          {currentBaseline != null ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]">
              <FolderClosedIcon className="size-3 shrink-0" />
              <span>{t(currentBaseline.isolatedCwd ? 'discussionRoom.header.isolatedCwd' : 'discussionRoom.header.readOnlyProject')}</span>
            </span>
          ) : null}
        </div>
      </div>

      {participants.length > 0 ? (
        <div
          data-testid="discussion-timeline-filter-bar"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--card-border)]/70 pt-2"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
              {t('discussionRoom.header.seatsFilter')}
            </span>
            <button
              type="button"
              data-testid="discussion-filter-participant-all"
              aria-pressed={selectedParticipantFilter === 'all'}
              onClick={() => {
                onChangeParticipantFilter('all');
              }}
              className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                selectedParticipantFilter === 'all'
                  ? 'border-[var(--foreground)]/30 bg-[var(--secondary)] text-[var(--foreground)]'
                  : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {t('discussionRoom.header.allSeats', { count: participants.length })}
            </button>
            {participants.map((seat) => {
              const active = selectedParticipantFilter === seat.participantId;
              const isSpeaking = running && activeParticipantIds.includes(seat.participantId);
              const modelLabel =
                findBenchmarkModelByIdOrName(seat.modelId)?.displayName ?? seat.modelId;
              const assistantSummary = summarizeSeatAssistantStatus(
                seat.assistantCount,
                receiptsByParticipant.get(seat.participantId) ?? [],
              );
              const dotClass = isSpeaking
                ? 'debate-spark-dot bg-[var(--warning)]'
                : seat.role === 'moderator'
                  ? 'bg-[var(--link)]'
                  : 'bg-[var(--muted-foreground)]/45';
              return (
                <button
                  key={seat.participantId}
                  type="button"
                  data-testid={`discussion-filter-participant-${seat.participantId}`}
                  aria-pressed={active}
                  title={`${seat.displayName} · ${modelLabel} (${formatNativeEffectTitle(seat.effect)})${
                    assistantSummary !== null ? ` · ${assistantSummary.tooltip}` : ''
                  }`}
                  onClick={() => {
                    onChangeParticipantFilter(seat.participantId);
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                    active
                      ? 'border-[var(--link)]/45 bg-[var(--link-soft)] font-semibold text-[var(--foreground)]'
                      : 'border-[var(--card-border)] bg-[var(--card)] font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <span className={`size-1.5 shrink-0 rounded-full ${dotClass}`} />
                  <span>{seat.displayName}</span>
                  <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                    {modelLabel}
                  </span>
                  {assistantSummary !== null ? (
                    <SeatAssistantStatusBadge
                      participantId={seat.participantId}
                      summary={assistantSummary}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          {availablePhases.length > 0 ? (
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
              <span>{t('discussionRoom.header.phase')}</span>
              <select
                aria-label={t('discussionRoom.header.phaseFilterLabel')}
                data-testid="discussion-filter-phase-select"
                value={selectedPhaseFilter}
                onChange={(event) => {
                  onChangePhaseFilter(event.target.value);
                }}
                className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-0.5 text-[11px] text-[var(--foreground)]"
              >
                <option value="all">{t('discussionRoom.header.allPhases')}</option>
                {availablePhases.map((phaseId) => (
                  <option key={phaseId} value={phaseId}>
                    {phaseId}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
