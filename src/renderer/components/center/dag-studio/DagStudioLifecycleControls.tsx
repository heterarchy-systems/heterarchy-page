import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { PauseIcon, PlayIcon, StopSquareIcon, TrashIcon } from '../../icons/MonolineIcons';
import type { DagRetryAndActivityState } from '../dagStageGraphLayout';

function ForgeLeaseActionButton({
  disabled,
  label,
  buttonClass,
  onClick,
}: {
  readonly disabled: boolean;
  readonly label: string;
  readonly buttonClass: string;
  readonly onClick: (() => Promise<void>) | undefined;
}): ReactElement | null {
  if (onClick === undefined) return null;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        void onClick();
      }}
      className={`${buttonClass} cursor-pointer`}
    >
      <span>{label}</span>
    </button>
  );
}

export function DagStudioForgeLeaseActions({
  visible,
  mutationsLocked,
  isConverging,
  isSettling,
  onConvergeCandidate,
  onForgeSettle,
}: {
  readonly visible: boolean;
  readonly mutationsLocked: boolean;
  readonly isConverging: boolean;
  readonly isSettling: boolean;
  readonly onConvergeCandidate: (() => Promise<void>) | undefined;
  readonly onForgeSettle: (() => Promise<void>) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const hasAction = onConvergeCandidate !== undefined || onForgeSettle !== undefined;
  if (!visible || !hasAction) {
    return null;
  }

  return (
    <div className="inline-flex items-center gap-1.5">
      <ForgeLeaseActionButton
        disabled={mutationsLocked || isConverging || isSettling}
        label={t(isConverging ? 'dag.studio.converging' : 'dag.studio.converge')}
        buttonClass={TW_BTN_SECONDARY}
        onClick={onConvergeCandidate}
      />
      <ForgeLeaseActionButton
        disabled={mutationsLocked || isSettling}
        label={t(isSettling ? 'dag.studio.settling' : 'dag.studio.settle')}
        buttonClass={TW_BTN_PRIMARY}
        onClick={onForgeSettle}
      />
    </div>
  );
}

function DagStudioRetryStageButton({
  retryTarget,
  isResumeMode,
  onRetryFromStage,
}: {
  readonly retryTarget: DagRetryAndActivityState['retryTarget'];
  readonly isResumeMode: boolean;
  readonly onRetryFromStage:
    | ((waveIndex: number, nodeId?: string) => void | Promise<void>)
    | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (onRetryFromStage === undefined || retryTarget === null) {
    return null;
  }
  const labelKey = isResumeMode
    ? 'dag.studio.resumeFromStage'
    : 'dag.studio.restartFromFailedStage';
  return (
    <button
      type="button"
      data-testid="dag-retry-from-stage-button"
      onClick={() => {
        void onRetryFromStage(retryTarget.waveIndex, retryTarget.nodeId);
      }}
      className={`${TW_BTN_PRIMARY} cursor-pointer px-3.5 py-1.5`}
    >
      <PlayIcon className="w-3.5 h-3.5 shrink-0" />
      <span>{t(labelKey, { stage: retryTarget.waveIndex + 1 })}</span>
    </button>
  );
}

function DagStudioShutdownControl({
  canShutdown,
  isRunAborted,
  isShutdownRequesting,
  onTriggerShutdown,
}: {
  readonly canShutdown: boolean;
  readonly isRunAborted: boolean;
  readonly isShutdownRequesting: boolean;
  readonly onTriggerShutdown: (() => Promise<void>) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (canShutdown && !isRunAborted && onTriggerShutdown !== undefined) {
    return (
      <button
        type="button"
        data-testid="dag-shutdown-button"
        disabled={isShutdownRequesting}
        onClick={() => {
          void onTriggerShutdown();
        }}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--error-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--error)] transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap shrink-0"
      >
        <StopSquareIcon className="w-3.5 h-3.5 shrink-0" />
        <span>
          {t(
            isShutdownRequesting
              ? 'dag.studio.shutdownRequestingProgress'
              : 'dag.studio.shutdownAll',
          )}
        </span>
      </button>
    );
  }
  if (isRunAborted) {
    return (
      <span
        data-testid="dag-shutdown-status-badge"
        className="inline-flex items-center gap-1 rounded-full bg-[var(--error-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--error)]"
      >
        <StopSquareIcon className="w-3 h-3 shrink-0" />
        <span>{t('dag.studio.shutdownDone')}</span>
      </span>
    );
  }
  return null;
}

function DagStudioDeleteRunButton({
  deleteTargetId,
  onDeleteDagRun,
}: {
  readonly deleteTargetId: string | null;
  readonly onDeleteDagRun: ((dagRunId: string) => void) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (deleteTargetId === null || onDeleteDagRun === undefined) {
    return null;
  }
  return (
    <button
      type="button"
      data-testid="dag-delete-run-button"
      aria-label={t('dag.studio.deleteRunAria')}
      title={t('dag.studio.deleteRunAria')}
      onClick={() => {
        onDeleteDagRun(deleteTargetId);
      }}
      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--error-soft)] hover:text-[var(--error)] whitespace-nowrap shrink-0"
    >
      <TrashIcon className="w-3.5 h-3.5 shrink-0" />
      <span>{t('dag.studio.delete')}</span>
    </button>
  );
}

export function DagStudioLifecycleControls(props: {
  readonly retryTarget: DagRetryAndActivityState['retryTarget'];
  readonly isPaused: boolean;
  readonly isRunActive: boolean;
  readonly isRunAborted: boolean;
  readonly isAwaitingWaveResume: boolean;
  readonly isShutdownRequesting: boolean;
  readonly deleteTargetId: string | null;
  readonly onRetryFromStage:
    | ((waveIndex: number, nodeId?: string) => void | Promise<void>)
    | undefined;
  readonly onPauseDagRun: (() => void | Promise<void>) | undefined;
  readonly onTriggerShutdown: (() => Promise<void>) | undefined;
  readonly onDeleteDagRun: ((dagRunId: string) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const isResumeMode = props.isPaused || props.isAwaitingWaveResume;
  const canShutdown = props.isRunActive || isResumeMode;

  return (
    <>
      <DagStudioRetryStageButton
        retryTarget={props.retryTarget}
        isResumeMode={isResumeMode}
        onRetryFromStage={props.onRetryFromStage}
      />

      {props.isRunActive && props.onPauseDagRun !== undefined ? (
        <button
          type="button"
          data-testid="dag-pause-button"
          onClick={() => {
            void props.onPauseDagRun?.();
          }}
          className={`${TW_BTN_SECONDARY} cursor-pointer`}
        >
          <PauseIcon className="w-3.5 h-3.5 shrink-0" />
          <span>{t('dag.studio.pause')}</span>
        </button>
      ) : null}

      {props.isShutdownRequesting ? (
        <span
          data-testid="dag-shutdown-pending-badge"
          aria-live="polite"
          className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--warning)]"
        >
          <StopSquareIcon className="w-3 h-3 shrink-0" />
          <span>{t('dag.studio.shutdownRequesting')}</span>
        </span>
      ) : null}

      <DagStudioShutdownControl
        canShutdown={canShutdown}
        isRunAborted={props.isRunAborted}
        isShutdownRequesting={props.isShutdownRequesting}
        onTriggerShutdown={props.onTriggerShutdown}
      />

      <DagStudioDeleteRunButton
        deleteTargetId={props.deleteTargetId}
        onDeleteDagRun={props.onDeleteDagRun}
      />
    </>
  );
}
