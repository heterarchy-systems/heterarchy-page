import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { FlowCompletionBanner } from '../../common/FlowCompletionBanner';
import { AlertIcon, ArrowLeftIcon } from '../../icons/MonolineIcons';
import type { DagRunView } from '../../types/uiModels';
import { extractCleanDagRunSummary } from '../executionFlowCompletion';

const BANNER_BASE_CLASS =
  'flex items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--secondary)] px-3.5 py-2 text-xs';

export function DagStudioAlertBanners({
  shutdownErrorMessage,
  gateError,
  dagProgressError,
}: {
  readonly shutdownErrorMessage: string | null;
  readonly gateError: string | null;
  readonly dagProgressError: string | null;
}): ReactElement | null {
  const { t } = useTranslation();
  const hasGateError = gateError !== null && gateError.trim().length > 0;
  if (shutdownErrorMessage === null && !hasGateError && dagProgressError === null) {
    return null;
  }

  return (
    <>
      {shutdownErrorMessage !== null ? (
        <div
          data-testid="dag-shutdown-error-banner"
          role="alert"
          className={`${BANNER_BASE_CLASS} text-[var(--error)]`}
        >
          <AlertIcon className="w-3.5 h-3.5 shrink-0" />
          <span>{shutdownErrorMessage}</span>
        </div>
      ) : null}

      {hasGateError ? (
        <div
          data-testid="dag-gate-error-banner"
          role="alert"
          className={`${BANNER_BASE_CLASS} text-[var(--error)]`}
        >
          <AlertIcon className="w-3.5 h-3.5 shrink-0" />
          <span>{gateError}</span>
        </div>
      ) : null}

      {dagProgressError !== null ? (
        <div
          data-testid="dag-progress-error-banner"
          role="alert"
          className={`${BANNER_BASE_CLASS} text-[var(--warning)]`}
        >
          <AlertIcon className="w-3.5 h-3.5 shrink-0" />
          <span>{t('dag.studio.progressError', { error: dagProgressError })}</span>
        </div>
      ) : null}
    </>
  );
}

export function DagCompletedBannerSection({
  isFlowCompleted,
  linkedDagRun,
  stageCount,
  verifiedNodes,
  totalNodes,
  elapsedFormatted,
  onOpenConversation,
}: {
  readonly isFlowCompleted: boolean;
  readonly linkedDagRun: DagRunView | null | undefined;
  readonly stageCount: number;
  readonly verifiedNodes: number;
  readonly totalNodes: number;
  readonly elapsedFormatted: string;
  readonly onOpenConversation: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!isFlowCompleted || totalNodes === 0) {
    return null;
  }
  const summary = extractCleanDagRunSummary(linkedDagRun);
  return (
    <FlowCompletionBanner
      testId="dag-flow-completed-banner"
      mode="dag"
      metricsLabel={t('dag.studio.completedMetrics', {
        stages: stageCount,
        verified: verifiedNodes,
        total: totalNodes,
        elapsed: elapsedFormatted,
      })}
      deliverableAuthor={summary?.author}
      deliverableSeq={summary?.sequence}
      deliverableSummary={summary?.summaryText}
      onOpenConversation={onOpenConversation}
    />
  );
}

export function DagStudioEmptyState({
  onBackToConversation,
}: {
  readonly onBackToConversation: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="py-6">
      <div className="rounded-2xl bg-[var(--sidebar)]/50 px-6 py-10 text-center space-y-2.5">
        <AlertIcon className="w-4 h-4 mx-auto text-[var(--muted-foreground)]" />
        <div className="text-sm font-semibold text-[var(--foreground)]">
          {t('dag.studio.emptyTitle')}
        </div>
        <p className="text-xs text-[var(--muted-foreground)] max-w-lg mx-auto leading-relaxed">
          {t('dag.studio.emptyBody')}
        </p>
        <div className="pt-1">
          <button
            type="button"
            onClick={onBackToConversation}
            className={`${TW_BTN_SECONDARY} cursor-pointer`}
          >
            <ArrowLeftIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{t('dag.studio.emptyAction')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
