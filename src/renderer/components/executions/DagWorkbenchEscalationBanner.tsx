import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  TW_BTN_DESTRUCTIVE_PILL,
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_FOCUS_RING,
} from '../../styles/twTokens';
import { AlertIcon, BanSlashCircleIcon, ExternalLinkIcon, PlayIcon } from '../icons/MonolineIcons';
import { settlementQualityLabelKey, shouldRenderEscalationBanner } from './workbenchModel';
import type { WorkbenchModel, WorkbenchNodeModel, WorkbenchRunLevelAlert } from './workbenchTypes';
import { describeError } from '../../api/gatewayErrors';

export interface DagWorkbenchEscalationBannerProps {
  readonly model: WorkbenchModel;
  readonly online?: boolean | undefined;
  readonly onSelectNode?: ((nodeId: string) => void) | undefined;
  readonly onResumeRun?: ((signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onAbortRun?: ((signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
}

function formatBannerTime(epochMs: number): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(
    epochMs,
  );
}

function EscalationFailedMembers({
  failedMemberIds,
  nodes,
  onSelectNode,
}: {
  readonly failedMemberIds: readonly string[];
  readonly nodes: readonly WorkbenchNodeModel[];
  readonly onSelectNode?: ((nodeId: string) => void) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (failedMemberIds.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-[var(--muted-foreground)]">
        {t('dag.workbench.escalation.failedMembersLabel')}
      </span>
      {failedMemberIds.map((memberId) => {
        const matched = nodes.find((n) => n.memberId?.toLowerCase() === memberId.toLowerCase());
        if (matched === undefined || onSelectNode === undefined) {
          return (
            <span
              key={memberId}
              className="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
            >
              {matched !== undefined ? matched.handle : memberId.slice(0, 8)}
            </span>
          );
        }
        return (
          <button
            key={memberId}
            type="button"
            data-testid={`dag-escalation-member-${memberId}`}
            onClick={() => {
              onSelectNode(matched.nodeId);
            }}
            className={`rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--link)] hover:bg-[var(--secondary)] ${TW_FOCUS_RING}`}
          >
            {matched.handle}
          </button>
        );
      })}
    </div>
  );
}

function EscalationHoldAlertList({
  alerts,
}: {
  readonly alerts: readonly WorkbenchRunLevelAlert[];
}): ReactElement | null {
  const { t } = useTranslation();
  if (alerts.length === 0) {
    return null;
  }
  return (
    <div className="border-t border-[var(--warning)]/25 pt-2.5 space-y-1.5">
      <p className="text-[11px] font-semibold text-[var(--foreground)]">
        {t('dag.workbench.escalation.alertsHeading')}
      </p>
      <ul className="space-y-1">
        {alerts.map((alert) => (
          <li
            key={alert.seq}
            data-testid={`dag-escalation-alert-${String(alert.seq)}`}
            className="flex items-baseline gap-2 text-xs text-[var(--foreground)]/90"
          >
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
              #{alert.seq}
            </span>
            <span className="min-w-0 break-words leading-relaxed">{alert.body}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SettlementBadges({
  settlementMode,
  settlementQuality,
  settlementQualityReason,
}: {
  readonly settlementMode: WorkbenchModel['settlementMode'];
  readonly settlementQuality: WorkbenchModel['settlementQuality'];
  readonly settlementQualityReason: WorkbenchModel['settlementQualityReason'];
}): ReactElement | null {
  const { t } = useTranslation();
  if (settlementMode === null && settlementQuality === null) {
    return null;
  }
  const modeLabel =
    settlementMode === 'FORGE_WORKTREE_COMMIT'
      ? t('dag.workbench.settlementModeWorktree')
      : settlementMode === 'STRUCTURED_DECISION_RECEIPT'
        ? t('dag.workbench.settlementModeReceipt')
        : null;
  const qualityTone =
    settlementQuality === 'INDETERMINATE'
      ? 'border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)]'
      : settlementQuality === 'DEGRADED_PARTIAL_ROSTER'
        ? 'border-[var(--warning)]/40 bg-[var(--warning)]/12 text-[var(--warning)]'
        : null;
  const qualityLabelKey = settlementQualityLabelKey(settlementQuality, settlementQualityReason);
  return (
    <>
      {modeLabel !== null ? (
        <span
          data-testid="dag-settlement-mode-badge"
          className="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]"
        >
          {modeLabel}
        </span>
      ) : null}
      {qualityLabelKey !== null && qualityTone !== null ? (
        <span
          data-testid="dag-settlement-quality-badge"
          className={`rounded-lg border px-2 py-0.5 font-mono text-[11px] font-semibold ${qualityTone}`}
        >
          {t(qualityLabelKey)}
        </span>
      ) : null}
    </>
  );
}

export function DagWorkbenchEscalationBanner({
  model,
  online = true,
  onSelectNode,
  onResumeRun,
  onAbortRun,
  onOpenDecisionInbox,
}: DagWorkbenchEscalationBannerProps): ReactElement | null {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<'resume' | 'abort' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  if (!shouldRenderEscalationBanner(model)) {
    return null;
  }

  const esc = model.activeEscalation;
  const heading =
    esc !== null
      ? t(`inbox.escalations.reasons.${esc.reasonCode}`)
      : model.state === 'HUMAN_REVIEW'
        ? t('dag.workbench.escalation.defaultTitle')
        : t('dag.workbench.escalation.holdAlertTitle');

  const runAction = async (
    kind: 'resume' | 'abort',
    fn: (signal?: AbortSignal) => Promise<void>,
  ): Promise<void> => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(kind);
    setActionError(null);
    try {
      await fn(controller.signal);
    } catch (error: unknown) {
      if (controller.signal.aborted) {
        return;
      }
      const detail = describeError(error);
      setActionError(`${t('dag.workbench.escalation.actionFailed')} ${detail}`);
    } finally {
      if (!controller.signal.aborted) {
        setBusy(null);
      }
    }
  };

  const controlsDisabled = busy !== null || !online;
  const showHoldControls = model.state === 'HUMAN_REVIEW' || model.activeEscalation !== null;

  return (
    <section
      role="alert"
      data-testid="dag-workbench-escalation-banner"
      className="mx-4 mt-4 sm:mx-5 rounded-2xl border border-[var(--warning)]/45 bg-[var(--warning)]/8 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <AlertIcon className="w-4 h-4 shrink-0 text-[var(--warning)]" />
            <h2 className="text-sm font-semibold text-[var(--foreground)]">{heading}</h2>
            {esc !== null ? (
              <span className="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
                {esc.reasonCode}
              </span>
            ) : null}
            {esc !== null ? (
              <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
                {formatBannerTime(esc.openedAtMs)}
              </span>
            ) : null}
            <SettlementBadges
              settlementMode={model.settlementMode}
              settlementQuality={model.settlementQuality}
              settlementQualityReason={model.settlementQualityReason}
            />
          </div>
          {esc !== null ? (
            <p className="max-w-3xl text-xs leading-relaxed text-[var(--foreground)]/90 break-words">
              {esc.summary}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showHoldControls && onResumeRun !== undefined ? (
            <button
              type="button"
              data-testid="dag-escalation-resume-btn"
              disabled={controlsDisabled}
              onClick={() => {
                void runAction('resume', onResumeRun);
              }}
              className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING}`}
            >
              <PlayIcon className="w-3.5 h-3.5 shrink-0" />
              <span>
                {busy === 'resume'
                  ? t('dag.workbench.escalation.resuming')
                  : t('dag.workbench.escalation.resumeBtn')}
              </span>
            </button>
          ) : null}
          {showHoldControls && onAbortRun !== undefined ? (
            <button
              type="button"
              data-testid="dag-escalation-abort-btn"
              disabled={controlsDisabled}
              onClick={() => {
                void runAction('abort', onAbortRun);
              }}
              className={`${TW_BTN_DESTRUCTIVE_PILL} ${TW_FOCUS_RING}`}
            >
              <BanSlashCircleIcon className="w-3.5 h-3.5 shrink-0" />
              <span>
                {busy === 'abort'
                  ? t('dag.workbench.escalation.aborting')
                  : t('dag.workbench.escalation.abortBtn')}
              </span>
            </button>
          ) : null}
          {onOpenDecisionInbox !== undefined ? (
            <button
              type="button"
              data-testid="dag-escalation-jump-inbox-btn"
              onClick={() => {
                onOpenDecisionInbox(model.runId);
              }}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}
            >
              <ExternalLinkIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{t('dag.hybrid.jumpDecisionInbox')}</span>
            </button>
          ) : null}
        </div>
      </div>

      {esc !== null ? (
        <EscalationFailedMembers
          failedMemberIds={esc.failedMemberIds}
          nodes={model.nodes}
          onSelectNode={onSelectNode}
        />
      ) : null}

      <EscalationHoldAlertList alerts={model.runLevelAlerts} />

      {actionError !== null ? (
        <p role="status" className="text-xs font-medium text-[var(--error)]">
          {actionError}
        </p>
      ) : null}
    </section>
  );
}
