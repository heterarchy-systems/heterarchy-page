import { useEffect, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { canResumeSwarmRun } from '../../api/resumeComposerSwarm';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import { ApprovalModePill } from '../common/ApprovalModePill';
import {
  PauseIcon,
  PlayIcon,
  RefreshIcon,
  StopSquareIcon,
  TrashIcon,
} from '../icons/MonolineIcons';
import type { ApprovalMode, SwarmRunView } from '../types/uiModels';

export interface SwarmStudioHeaderActionsProps {
  readonly serverSwarm: SwarmRunView | null;
  readonly approvalMode: ApprovalMode | undefined;
  readonly onChangeApprovalMode: ((next: ApprovalMode) => void) | undefined;
  readonly mutationsLocked: boolean;
  readonly isRunActive: boolean;
  readonly isRunAborted: boolean;
  readonly isPaused: boolean;
  readonly isLocallyDriving: boolean;
  readonly isShutdownRequesting: boolean;
  readonly onRefreshSwarmRun: (() => void) | undefined;
  readonly onPauseSwarmRun: (() => void | Promise<void>) | undefined;
  readonly onResumeSwarmRun: ((swarmRunId: string) => void | Promise<void>) | undefined;
  readonly onTriggerShutdown: () => Promise<void>;
  readonly onDeleteSwarmRun: ((swarmRunId: string) => void) | undefined;
}

export function SwarmStudioHeaderActions({
  serverSwarm,
  approvalMode,
  onChangeApprovalMode,
  mutationsLocked,
  isRunActive,
  isRunAborted,
  isPaused,
  isLocallyDriving,
  isShutdownRequesting,
  onRefreshSwarmRun,
  onPauseSwarmRun,
  onResumeSwarmRun,
  onTriggerShutdown,
  onDeleteSwarmRun,
}: SwarmStudioHeaderActionsProps): ReactElement {
  const { t } = useTranslation();
  const showResume =
    serverSwarm !== null &&
    onResumeSwarmRun !== undefined &&
    canResumeSwarmRun({ swarm: serverSwarm, isPaused, isLocallyDriving });
  const showPause = isRunActive && !showResume && onPauseSwarmRun !== undefined;
  const canShutdown =
    serverSwarm !== null &&
    !isRunAborted &&
    (serverSwarm.state === 'ACTIVE' || serverSwarm.state === 'CONVERGING');

  useEffect(() => {
    if (
      onRefreshSwarmRun === undefined ||
      serverSwarm === null ||
      isPaused ||
      isLocallyDriving ||
      (serverSwarm.state !== 'ACTIVE' && serverSwarm.state !== 'CONVERGING')
    ) {
      return undefined;
    }
    const timer = globalThis.setInterval(() => {
      onRefreshSwarmRun();
    }, 3_000);
    return () => {
      globalThis.clearInterval(timer);
    };
  }, [onRefreshSwarmRun, serverSwarm, isPaused, isLocallyDriving]);

  return (
    <div className="flex flex-wrap items-center gap-2 shrink-0">
      <ApprovalModePill
        approvalMode={approvalMode}
        onChangeApprovalMode={onChangeApprovalMode}
        disabled={mutationsLocked}
        testId="swarm-studio-approval-mode-button"
        modalTestIdPrefix="swarm-studio-full-access"
      />
      {serverSwarm !== null ? (
        <>
          {onRefreshSwarmRun !== undefined ? (
            <button
              type="button"
              onClick={onRefreshSwarmRun}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
            >
              <RefreshIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{t('common.refresh')}</span>
            </button>
          ) : null}

          {showResume ? (
            <button
              type="button"
              data-testid="swarm-resume-button"
              disabled={mutationsLocked || isShutdownRequesting}
              onClick={() => {
                void onResumeSwarmRun(serverSwarm.swarmRunId);
              }}
              className={`${TW_BTN_PRIMARY} cursor-pointer disabled:cursor-not-allowed disabled:opacity-55`}
            >
              <PlayIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{t('swarm.header.resume')}</span>
            </button>
          ) : null}

          {showPause ? (
            <button
              type="button"
              data-testid="swarm-pause-button"
              onClick={() => {
                void onPauseSwarmRun();
              }}
              className={`${TW_BTN_SECONDARY} cursor-pointer`}
            >
              <PauseIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{t('swarm.header.pause')}</span>
            </button>
          ) : null}

          {isShutdownRequesting ? (
            <span
              data-testid="swarm-shutdown-pending-badge"
              aria-live="polite"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--warning)] whitespace-nowrap shrink-0"
            >
              <StopSquareIcon className="w-3 h-3 shrink-0" />
              <span>{t('swarm.header.shutdownPending')}</span>
            </span>
          ) : null}

          {canShutdown ? (
            <button
              type="button"
              data-testid="swarm-shutdown-button"
              disabled={isShutdownRequesting}
              onClick={() => {
                void onTriggerShutdown();
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--error-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--error)] transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap shrink-0"
            >
              <StopSquareIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{t(isShutdownRequesting ? 'swarm.header.shutdownRequesting' : 'swarm.header.shutdown')}</span>
            </button>
          ) : isRunAborted ? (
            <span
              data-testid="swarm-shutdown-status-badge"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--error-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--error)]"
            >
              <StopSquareIcon className="w-3 h-3 shrink-0" />
              <span>{t('swarm.header.shutdownDone')}</span>
            </span>
          ) : null}

          {onDeleteSwarmRun !== undefined ? (
            <button
              type="button"
              data-testid="swarm-delete-run-button"
              aria-label={t('swarm.header.deleteRunAria')}
              title={t('swarm.header.deleteRunAria')}
              onClick={() => {
                onDeleteSwarmRun(serverSwarm.swarmRunId);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--error-soft)] hover:text-[var(--error)] whitespace-nowrap shrink-0"
            >
              <TrashIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{t('swarm.header.delete')}</span>
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
