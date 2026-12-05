import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertIcon, ChevronDownIcon, PlayIcon } from '../icons/MonolineIcons';
import {
  PLAN_EXECUTION_BADGE_KEYS,
  planExecutionModeLabel,
  resolvePlanHistoryEntryBadge,
  type PlanExecutionLifecycleState,
  type PlanExecutionStatusIndex,
  type PlanHistoryBadgeInput,
  type PlanRerunGuardState,
} from './planExecutionStatus';

export interface PlanHistoryStripEntry extends PlanHistoryBadgeInput {
  readonly moderatorModel: string;
  readonly generatedAtMs: number;
}

function formatPlanHistoryTimestamp(ms: number): string {
  const date = new Date(ms);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${min}`;
}

function executionBadgeClassName(state: PlanExecutionLifecycleState): string {
  switch (state) {
    case 'running':
      return 'inline-flex items-center gap-1 rounded-lg bg-[var(--link-soft)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--link)]';
    case 'completed':
      return 'inline-flex items-center gap-1 rounded-lg border border-[var(--debate-sage-border)] bg-[var(--debate-sage-bg)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--debate-sage-ink)]';
    case 'needs_decision':
    case 'incomplete':
      return 'inline-flex items-center gap-1 rounded-lg border border-[var(--warning)]/35 bg-[var(--warning-soft)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--warning)]';
    case 'terminated':
      return 'inline-flex items-center gap-1 rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]';
  }
}

export interface PlanHistoryStripProps {
  readonly sessionId: string;
  readonly planHistory: readonly PlanHistoryStripEntry[];
  readonly activePlanId: string | null;
  readonly currentDraftGeneratedAtMs: number;
  readonly currentDraftTitle: string;
  readonly executionStatusIndex?: PlanExecutionStatusIndex | undefined;
  readonly disabled: boolean;
  readonly onSelectHistoryPlan?: ((planId: string) => void) | undefined;
}

export function PlanHistoryStrip({
  sessionId,
  planHistory,
  activePlanId,
  currentDraftGeneratedAtMs,
  currentDraftTitle,
  executionStatusIndex,
  disabled,
  onSelectHistoryPlan,
}: PlanHistoryStripProps): ReactElement | null {
  const { t } = useTranslation();
  const [historyExpanded, setHistoryExpanded] = useState(false);

  if (planHistory.length === 0) {
    return null;
  }

  const visibleEntries = historyExpanded ? planHistory : planHistory.slice(0, 2);

  return (
    <div
      data-testid="discussion-plan-history-strip"
      className="space-y-2 border-b border-[var(--border)]/50 pb-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[var(--muted-foreground)] tabular-nums">
          {t('dag.planHistory.count', { count: planHistory.length })}
        </span>
        {planHistory.length > 2 ? (
          <button
            type="button"
            onClick={() => {
              setHistoryExpanded((prev) => !prev);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <span>
              {historyExpanded
                ? t('dag.planHistory.collapse')
                : t('dag.planHistory.showAll', { count: planHistory.length })}
            </span>
            <ChevronDownIcon
              className={`size-3 shrink-0 transition-transform duration-150 ${
                historyExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        ) : null}
      </div>

      <div className="divide-y divide-[var(--border)]/40">
        {visibleEntries.map((entry) => {
          const isCurrentPlan =
            (activePlanId !== null && entry.planId === activePlanId) ||
            (activePlanId === null &&
              entry.generatedAtMs === currentDraftGeneratedAtMs &&
              entry.planTitle === currentDraftTitle);
          const statusBadge = resolvePlanHistoryEntryBadge({
            entry,
            isCurrentPlan,
            sessionId,
            index: executionStatusIndex,
          });

          return (
            <div
              key={entry.planId}
              data-testid={`discussion-plan-history-item-${entry.planId}`}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate font-medium text-[var(--foreground)]">
                    {entry.planTitle}
                  </span>
                  <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                    {entry.recommendedMode === 'dag' ? 'DAG' : 'Swarm'}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                    {entry.moderatorModel} · {formatPlanHistoryTimestamp(entry.generatedAtMs)}
                  </span>
                  {statusBadge !== null ? (
                    <span
                      data-testid={`discussion-plan-history-status-${entry.planId}`}
                      data-execution-state={statusBadge.state}
                      className={executionBadgeClassName(statusBadge.state)}
                      title={statusBadge.title}
                    >
                      {statusBadge.state === 'running' ? (
                        <span
                          aria-hidden="true"
                          className="size-1.5 shrink-0 rounded-full bg-[var(--link)] animate-pulse"
                        />
                      ) : null}
                      <span>
                        {t(PLAN_EXECUTION_BADGE_KEYS[statusBadge.state], {
                          mode: planExecutionModeLabel(statusBadge.executionMode),
                        })}
                      </span>
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="shrink-0">
                {isCurrentPlan ? (
                  <span className="rounded-full bg-[var(--secondary)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--foreground)]">
                    {t('dag.planHistory.currentPlan')}
                  </span>
                ) : onSelectHistoryPlan !== undefined ? (
                  <button
                    type="button"
                    data-testid={`discussion-plan-history-load-${entry.planId}`}
                    disabled={disabled}
                    onClick={() => {
                      onSelectHistoryPlan(entry.planId);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--link)] transition-colors duration-150 hover:bg-[var(--link-soft)] disabled:opacity-45"
                  >
                    <PlayIcon className="size-3 shrink-0" />
                    <span>{t('dag.planHistory.loadAndRestart')}</span>
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface PlanRerunConfirmDialogProps {
  readonly guard: PlanRerunGuardState | null;
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

export function PlanRerunConfirmDialog({
  guard,
  busy,
  onCancel,
  onConfirm,
}: PlanRerunConfirmDialogProps): ReactElement | null {
  const { t } = useTranslation();
  if (guard === null) {
    return null;
  }

  const isRunning = guard.kind === 'running';
  const title = t(isRunning ? 'dag.planHistory.rerunRunningTitle' : 'dag.planHistory.rerunPastTitle');
  const description = t(
    isRunning ? 'dag.planHistory.rerunRunningBody' : 'dag.planHistory.rerunPastBody',
  );
  const confirmLabel = t(
    isRunning ? 'dag.planHistory.rerunRunningConfirm' : 'dag.planHistory.rerunPastConfirm',
  );

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="plan-rerun-confirm-title"
      aria-describedby="plan-rerun-confirm-desc"
      data-testid="plan-rerun-confirm-dialog"
      data-rerun-kind={guard.kind}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={() => {
        if (!busy) {
          onCancel();
        }
      }}
    >
      <div
        className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xl"
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--error-soft)] text-[var(--error)]">
            <AlertIcon className="size-4" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <h4
              id="plan-rerun-confirm-title"
              className="text-sm font-bold tracking-tight text-[var(--foreground)]"
            >
              {title}
            </h4>
            <p
              id="plan-rerun-confirm-desc"
              className="text-xs leading-relaxed text-[var(--muted-foreground)]"
            >
              {description}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            data-testid="plan-rerun-cancel-button"
            disabled={busy}
            onClick={onCancel}
            className="cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            data-testid="plan-rerun-confirm-button"
            disabled={busy}
            onClick={onConfirm}
            className="cursor-pointer rounded-full bg-[var(--danger-pill-bg)] px-4 py-1.5 text-xs font-semibold text-[var(--danger-pill-fg)] transition-colors duration-150 hover:bg-[var(--danger-pill-bg-hover)] disabled:opacity-45"
          >
            {busy ? t('dag.planHistory.rerunBusy') : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
