import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { ApprovalModePill } from '../../common/ApprovalModePill';
import { ArrowLeftIcon, RefreshIcon } from '../../icons/MonolineIcons';
import type { ApprovalMode } from '../../types/uiModels';
import type { DagRetryAndActivityState } from '../dagStageGraphLayout';
import {
  DagStudioForgeLeaseActions,
  DagStudioLifecycleControls,
} from './DagStudioLifecycleControls';
import {
  resolveElapsedLabelKey,
  type CanonicalSettlementVerdictView,
} from './dagStudioStatusHelpers';

export interface DagStudioHeaderBarProps {
  readonly embeddedInExecutions: boolean;
  readonly title: string;
  readonly inlineRunStatus: DagRetryAndActivityState['inlineRunStatus'];
  readonly canonicalVerdict: CanonicalSettlementVerdictView;
  readonly totalNodes: number;
  readonly verifiedNodes: number;
  readonly progressRatio: number;
  readonly elapsedFormatted: string;
  readonly isShutdownRequesting: boolean;
  readonly isPaused: boolean;
  readonly isRunActive: boolean;
  readonly isRunAborted: boolean;
  readonly isFlowCompleted: boolean;
  readonly isAwaitingWaveResume: boolean;
  readonly isProjectedWaveRun: boolean;
  readonly mutationsLocked: boolean;
  readonly studioViewMode: 'canvas' | 'roles';
  readonly approvalMode: ApprovalMode | undefined;
  readonly dagProgressLoading: boolean;
  readonly isConverging: boolean;
  readonly isSettling: boolean;
  readonly retryTarget: DagRetryAndActivityState['retryTarget'];
  readonly deleteTargetId: string | null;
  readonly onBackToConversation: () => void;
  readonly onChangeStudioViewMode: (mode: 'canvas' | 'roles') => void;
  readonly onChangeApprovalMode: ((next: ApprovalMode) => void) | undefined;
  readonly onRefreshDagProgress: (() => void) | undefined;
  readonly onConvergeCandidate: (() => Promise<void>) | undefined;
  readonly onForgeSettle: (() => Promise<void>) | undefined;
  readonly onRetryFromStage:
    | ((waveIndex: number, nodeId?: string) => void | Promise<void>)
    | undefined;
  readonly onPauseDagRun: (() => void | Promise<void>) | undefined;
  readonly onTriggerShutdown: (() => Promise<void>) | undefined;
  readonly onDeleteDagRun: ((dagRunId: string) => void) | undefined;
}

function ClockElapsedIcon({
  className = 'w-3.5 h-3.5',
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      className={className}
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="5.75" />
      <path d="M8 4.75V8l2.25 1.5" />
    </svg>
  );
}

function DagStudioTitleAndMetrics(props: {
  readonly embeddedInExecutions: boolean;
  readonly title: string;
  readonly inlineRunStatus: DagRetryAndActivityState['inlineRunStatus'];
  readonly canonicalVerdict: CanonicalSettlementVerdictView;
  readonly totalNodes: number;
  readonly verifiedNodes: number;
  readonly progressRatio: number;
  readonly elapsedFormatted: string;
  readonly isShutdownRequesting: boolean;
  readonly isPaused: boolean;
  readonly isRunActive: boolean;
  readonly isRunAborted: boolean;
  readonly isFlowCompleted: boolean;
  readonly onBackToConversation: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const elapsedKey = resolveElapsedLabelKey({
    isShutdownRequesting: props.isShutdownRequesting,
    isPaused: props.isPaused,
    isRunActive: props.isRunActive,
    isRunAborted: props.isRunAborted,
    isFlowCompleted: props.isFlowCompleted,
  });

  return (
    <div className="min-w-0 flex-1 space-y-2">
      <div className="flex flex-wrap items-center gap-2.5">
        {!props.embeddedInExecutions ? (
          <>
            <button
              type="button"
              aria-label={t('dag.studio.backAria')}
              onClick={props.onBackToConversation}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] whitespace-nowrap shrink-0"
            >
              <ArrowLeftIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{t('dag.studio.back')}</span>
            </button>
            <span className="h-3.5 w-px bg-[var(--border)]" aria-hidden="true" />
          </>
        ) : null}

        <h2 className="text-base font-semibold tracking-tight text-[var(--foreground)] truncate">
          {props.title}
        </h2>

        <span
          data-testid="dag-overall-verdict-pill"
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap shrink-0 ${props.inlineRunStatus.badgeClass}`}
        >
          {t(props.inlineRunStatus.labelKey)}
        </span>

        {props.totalNodes > 0 ? (
          <span
            data-testid="dag-canonical-settlement-badge"
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${props.canonicalVerdict.badgeClass}`}
          >
            {props.canonicalVerdict.label}
          </span>
        ) : null}
      </div>

      {props.totalNodes > 0 ? (
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted-foreground)] tabular-nums">
          <span data-testid="dag-card-verified-nodes">
            {t('dag.studio.stagesDone', { done: props.verifiedNodes, total: props.totalNodes })}
          </span>
          <span aria-hidden="true">·</span>
          <span data-testid="dag-elapsed-time-badge" className="inline-flex items-center gap-1.5">
            <ClockElapsedIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{t(elapsedKey, { elapsed: props.elapsedFormatted })}</span>
          </span>
          <div className="hidden sm:flex items-center gap-2 ml-1">
            <div className="h-1.5 w-24 rounded-full bg-[var(--secondary)] overflow-hidden">
              <div
                className="h-full bg-[var(--success)] transition-all duration-200"
                style={{ width: `${String(props.progressRatio)}%` }}
              />
            </div>
            <span className="text-[11px]">{props.progressRatio}%</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DagStudioViewModeSwitch({
  studioViewMode,
  onChangeStudioViewMode,
}: {
  readonly studioViewMode: 'canvas' | 'roles';
  readonly onChangeStudioViewMode: (mode: 'canvas' | 'roles') => void;
}): ReactElement {
  const { t } = useTranslation();
  const activeClass = 'bg-[var(--card)] font-semibold text-[var(--foreground)]';
  const idleClass = 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]';

  return (
    <div
      role="group"
      aria-label={t('dag.hybrid.modeCanvas')}
      className="inline-flex items-center rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] p-0.5 text-xs"
    >
      <button
        type="button"
        data-testid="dag-studio-view-canvas"
        aria-pressed={studioViewMode === 'canvas'}
        onClick={() => {
          onChangeStudioViewMode('canvas');
        }}
        className={`cursor-pointer rounded-full px-2.5 py-1 font-medium transition-colors ${
          studioViewMode === 'canvas' ? activeClass : idleClass
        }`}
      >
        {t('dag.hybrid.modeCanvas')}
      </button>
      <button
        type="button"
        data-testid="dag-studio-view-roles"
        aria-pressed={studioViewMode === 'roles'}
        onClick={() => {
          onChangeStudioViewMode('roles');
        }}
        className={`cursor-pointer rounded-full px-2.5 py-1 font-medium transition-colors ${
          studioViewMode === 'roles' ? activeClass : idleClass
        }`}
      >
        {t('dag.hybrid.modeRoles')}
      </button>
    </div>
  );
}

export function DagStudioHeaderBar(props: DagStudioHeaderBarProps): ReactElement {
  const { t } = useTranslation();

  return (
    <header className="border-b border-[var(--border)] pb-4 flex flex-wrap items-start justify-between gap-4">
      <DagStudioTitleAndMetrics
        embeddedInExecutions={props.embeddedInExecutions}
        title={props.title}
        inlineRunStatus={props.inlineRunStatus}
        canonicalVerdict={props.canonicalVerdict}
        totalNodes={props.totalNodes}
        verifiedNodes={props.verifiedNodes}
        progressRatio={props.progressRatio}
        elapsedFormatted={props.elapsedFormatted}
        isShutdownRequesting={props.isShutdownRequesting}
        isPaused={props.isPaused}
        isRunActive={props.isRunActive}
        isRunAborted={props.isRunAborted}
        isFlowCompleted={props.isFlowCompleted}
        onBackToConversation={props.onBackToConversation}
      />

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <DagStudioViewModeSwitch
          studioViewMode={props.studioViewMode}
          onChangeStudioViewMode={props.onChangeStudioViewMode}
        />

        <ApprovalModePill
          approvalMode={props.approvalMode}
          onChangeApprovalMode={props.onChangeApprovalMode}
          disabled={props.mutationsLocked}
          testId="dag-studio-approval-mode-button"
          modalTestIdPrefix="dag-studio-full-access"
        />

        {props.onRefreshDagProgress !== undefined ? (
          <button
            type="button"
            data-testid="dag-progress-refresh-button"
            disabled={props.dagProgressLoading}
            onClick={props.onRefreshDagProgress}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
          >
            <RefreshIcon className="w-3.5 h-3.5 shrink-0" />
            <span>
              {t(props.dagProgressLoading ? 'dag.studio.progressLoading' : 'common.refresh')}
            </span>
          </button>
        ) : null}

        <DagStudioForgeLeaseActions
          visible={!props.isProjectedWaveRun && props.totalNodes > 0}
          mutationsLocked={props.mutationsLocked}
          isConverging={props.isConverging}
          isSettling={props.isSettling}
          onConvergeCandidate={props.onConvergeCandidate}
          onForgeSettle={props.onForgeSettle}
        />

        <DagStudioLifecycleControls
          retryTarget={props.retryTarget}
          isPaused={props.isPaused}
          isRunActive={props.isRunActive}
          isRunAborted={props.isRunAborted}
          isAwaitingWaveResume={props.isAwaitingWaveResume}
          isShutdownRequesting={props.isShutdownRequesting}
          deleteTargetId={props.deleteTargetId}
          onRetryFromStage={props.onRetryFromStage}
          onPauseDagRun={props.onPauseDagRun}
          onTriggerShutdown={props.onTriggerShutdown}
          onDeleteDagRun={props.onDeleteDagRun}
        />
      </div>
    </header>
  );
}
