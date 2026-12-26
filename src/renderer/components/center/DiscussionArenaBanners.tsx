import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import {
  AlertIcon,
  CheckIcon,
  DiscussionIcon,
  PlayIcon,
  RefreshIcon,
  StopSquareIcon,
} from '../icons/MonolineIcons';
import { formatInterventionReceiptStatusLine } from './discussionMultipartyConfig';
import type { DiscussionInterventionReceipt, DiscussionPendingExtension } from './runDiscussion';

export function ArenaErrorAlertCard(props: {
  readonly unavailableMessage: string | null;
  readonly resultError: string | undefined;
  readonly requestId: string;
  readonly running: boolean;
  readonly canRun: boolean;
  readonly resumeBusy: boolean;
  readonly onRestartDiscussion: () => void;
  readonly onBackToSetup: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const diagnosticText = props.unavailableMessage ?? props.resultError ?? null;
  const heading = t(
    props.unavailableMessage !== null
      ? 'discussionArena.view.errorUnavailable'
      : 'discussionArena.view.errorStopped',
  );

  return (
    <div
      role="alert"
      data-testid="discussion-unavailable-error-card"
      className="w-full max-w-2xl space-y-3 rounded-2xl border border-[var(--error)]/35 bg-[var(--error-soft)] px-5 py-4 text-sm text-[var(--foreground)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-[var(--error)]">
          <AlertIcon className="size-4 shrink-0" />
          <span>{heading}</span>
        </div>
        <code className="shrink-0 rounded-lg border border-[var(--error)]/25 bg-[var(--background)]/75 px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
          {props.requestId}
        </code>
      </div>

      {diagnosticText !== null && diagnosticText.trim().length > 0 ? (
        <p className="rounded-xl border border-[var(--error)]/20 bg-[var(--background)]/80 px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words text-[var(--foreground)]">
          {diagnosticText}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          data-testid="discussion-error-restart-button"
          disabled={props.running || !props.canRun || props.resumeBusy}
          onClick={props.onRestartDiscussion}
          className={`${TW_BTN_PRIMARY} cursor-pointer px-3.5 py-1.5`}
        >
          <RefreshIcon className="size-3.5" />
          <span>{t('discussionArena.view.restartDiscussion')}</span>
        </button>
        <button
          type="button"
          data-testid="discussion-error-back-to-setup-button"
          disabled={props.running}
          onClick={props.onBackToSetup}
          className={`${TW_BTN_SECONDARY} cursor-pointer px-3.5 py-1.5`}
        >
          <span>{t('discussionArena.view.backToSetup')}</span>
        </button>
      </div>
    </div>
  );
}

function InterventionReceiptBanner({
  receipt,
}: {
  readonly receipt: DiscussionInterventionReceipt;
}): ReactElement {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="discussion-intervention-receipt-banner"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] border-l-2 border-l-[var(--link)] bg-[var(--sidebar)]/60 px-3.5 py-2 text-xs text-[var(--foreground)]"
    >
      <div className="flex min-w-0 items-center gap-2">
        <CheckIcon className="size-3.5 shrink-0 text-[var(--link)]" />
        <span className="font-medium">{receipt.summaryHeadline}</span>
      </div>
      <span
        data-testid="discussion-intervention-receipt-meta"
        className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)]"
      >
        {formatInterventionReceiptStatusLine(receipt)}
      </span>
    </div>
  );
}

function PendingExtensionBanner({
  pendingExtension,
  busy,
  onSubmitDecision,
}: {
  readonly pendingExtension: DiscussionPendingExtension;
  readonly busy: boolean;
  readonly onSubmitDecision?:
    | ((approve: boolean, extraRounds?: number) => Promise<void> | void)
    | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const isDisabled = busy || onSubmitDecision === undefined;
  const approveLabel = busy
    ? t('discussionArena.view.applying')
    : t('discussionArena.view.extendRounds', { rounds: pendingExtension.suggestedExtraRounds });

  return (
    <div
      role="region"
      aria-label={t('discussionArena.view.extensionAria')}
      data-testid="discussion-extension-decision-banner"
      className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--sidebar)]/65 px-5 py-4 text-xs text-[var(--foreground)]"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
          <DiscussionIcon className="size-4 shrink-0 text-[var(--link)]" />
          <span>{t('discussionArena.view.extensionHeading')}</span>
          <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('discussionArena.view.epochBadge', { epoch: pendingExtension.epochNumber })}
          </span>
        </div>
        <p className="leading-relaxed text-[var(--muted-foreground)]">{pendingExtension.reason}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="discussion-extension-approve-btn"
          disabled={isDisabled}
          onClick={() => {
            void onSubmitDecision?.(true, pendingExtension.suggestedExtraRounds);
          }}
          className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-1.5`}
        >
          <PlayIcon className="size-3.5" />
          <span>{approveLabel}</span>
        </button>
        <button
          type="button"
          data-testid="discussion-extension-decline-btn"
          disabled={isDisabled}
          onClick={() => {
            void onSubmitDecision?.(false);
          }}
          className={`${TW_BTN_SECONDARY} cursor-pointer px-3.5 py-1.5`}
        >
          <CheckIcon className="size-3.5" />
          <span>{t('discussionArena.view.endAndFinalize')}</span>
        </button>
      </div>
    </div>
  );
}

function StoppedDiscussionBanner(props: {
  readonly turnCount: number;
  readonly needsModelSwap: boolean;
  readonly requestId: string;
  readonly showResumeControls: boolean;
  readonly resumeBusy: boolean;
  readonly canRun: boolean;
  readonly isRecoveryBarExpanded: boolean;
  readonly onQuickResume: () => void;
  readonly onToggleModelSwap: () => void;
  readonly onSteerStopped: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const hintKey = props.needsModelSwap
    ? 'discussionArena.view.stoppedNeedsModelSwap'
    : 'discussionArena.view.stoppedResumeHint';
  const resumeLabelKey = props.resumeBusy
    ? 'discussionArena.view.resuming'
    : 'discussionArena.view.resumeFromStop';

  return (
    <div
      role="status"
      data-testid="discussion-stopped-banner"
      className="space-y-3 rounded-2xl border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] px-4 py-3.5 text-xs text-[var(--debate-butter-ink)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 font-semibold">
            <StopSquareIcon className="size-4 shrink-0 text-[var(--debate-butter-accent)]" />
            <span>{t('discussionArena.view.stoppedHeading', { count: props.turnCount })}</span>
          </div>
          <p className="text-xs text-[var(--debate-butter-muted)]">{t(hintKey)}</p>
        </div>
        <code className="shrink-0 font-mono text-[11px] text-[var(--debate-butter-muted)]">
          {props.requestId}
        </code>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {props.showResumeControls ? (
          <>
            <button
              type="button"
              data-testid="discussion-quick-resume-button"
              disabled={props.resumeBusy || props.needsModelSwap || !props.canRun}
              onClick={props.onQuickResume}
              className={`${TW_BTN_PRIMARY} cursor-pointer px-3.5 py-1.5`}
            >
              <PlayIcon className="size-3.5" />
              <span>{t(resumeLabelKey)}</span>
            </button>
            <button
              type="button"
              data-testid="discussion-toggle-model-swap-button"
              aria-expanded={props.isRecoveryBarExpanded}
              disabled={props.resumeBusy}
              onClick={props.onToggleModelSwap}
              className={`${TW_BTN_SECONDARY} cursor-pointer px-3 py-1.5`}
            >
              <RefreshIcon className="size-3.5" />
              <span>{t('discussionArena.view.resumeWithModelSwap')}</span>
            </button>
          </>
        ) : null}
        <button
          type="button"
          data-testid="discussion-stopped-steer-button"
          disabled={props.resumeBusy}
          onClick={props.onSteerStopped}
          className={`${TW_BTN_SECONDARY} cursor-pointer px-3 py-1.5`}
        >
          <DiscussionIcon className="size-3.5" />
          <span>{t('discussionArena.view.resumeWithSteer')}</span>
        </button>
      </div>
    </div>
  );
}

export interface ArenaLifecycleBannersProps {
  readonly lastInterventionReceipt: DiscussionInterventionReceipt | null;
  readonly pendingExtension: DiscussionPendingExtension | null;
  readonly extensionDecisionBusy: boolean;
  readonly onSubmitExtensionDecision?:
    | ((approve: boolean, extraRounds?: number) => Promise<void> | void)
    | undefined;
  readonly showErrorAlert: boolean;
  readonly unavailableMessage: string | null;
  readonly resultError: string | undefined;
  readonly requestId: string;
  readonly showStoppedBanner: boolean;
  readonly turnCount: number;
  readonly needsModelSwap: boolean;
  readonly isResumable: boolean;
  readonly running: boolean;
  readonly resumeBusy: boolean;
  readonly canRun: boolean;
  readonly isRecoveryBarExpanded: boolean;
  readonly hasResumeHandler: boolean;
  readonly onQuickResume: () => void;
  readonly onToggleModelSwap: () => void;
  readonly onSteerStopped: () => void;
  readonly onRestartDiscussion: () => void;
  readonly onBackToSetup: () => void;
}

export function ArenaLifecycleBanners(props: ArenaLifecycleBannersProps): ReactElement {
  return (
    <div className="space-y-3">
      {props.lastInterventionReceipt !== null ? (
        <InterventionReceiptBanner receipt={props.lastInterventionReceipt} />
      ) : null}

      {props.pendingExtension !== null ? (
        <PendingExtensionBanner
          pendingExtension={props.pendingExtension}
          busy={props.extensionDecisionBusy}
          onSubmitDecision={props.onSubmitExtensionDecision}
        />
      ) : null}

      {props.showErrorAlert ? (
        <ArenaErrorAlertCard
          unavailableMessage={props.unavailableMessage}
          resultError={props.resultError}
          requestId={props.requestId}
          running={props.running}
          canRun={props.canRun}
          resumeBusy={props.resumeBusy}
          onRestartDiscussion={props.onRestartDiscussion}
          onBackToSetup={props.onBackToSetup}
        />
      ) : null}

      {props.showStoppedBanner ? (
        <StoppedDiscussionBanner
          turnCount={props.turnCount}
          needsModelSwap={props.needsModelSwap}
          requestId={props.requestId}
          showResumeControls={props.isResumable && props.hasResumeHandler}
          resumeBusy={props.resumeBusy}
          canRun={props.canRun}
          isRecoveryBarExpanded={props.isRecoveryBarExpanded}
          onQuickResume={props.onQuickResume}
          onToggleModelSwap={props.onToggleModelSwap}
          onSteerStopped={props.onSteerStopped}
        />
      ) : null}
    </div>
  );
}
