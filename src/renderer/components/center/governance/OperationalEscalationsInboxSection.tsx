import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  GatewayOpenDagRunEscalationItem,
  GatewayOpenScheduleCircuitItem,
} from '../../../api/ownerDecisionInboxTypes';
import type { ScheduleOccurrenceResolution } from '../../../api/types';
import type { GatewayOnlineStatus } from '../../../app/ownerDecisionInboxState';
import { formatRelativeAge } from '../../../config/relativeAge';
import {
  TW_BTN_DESTRUCTIVE_PILL,
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_CARD,
  TW_FOCUS_RING,
} from '../../../styles/twTokens';
import {
  AlertIcon,
  BanSlashCircleIcon,
  CheckIcon,
  ExternalLinkIcon,
  PlayIcon,
  ScheduledIcon,
} from '../../icons/MonolineIcons';
import { formatDateTime } from '../organizationLedgerUi';
import { describeError } from '../../../api/gatewayErrors';

export interface OperationalEscalationsInboxSectionProps {
  readonly dagRunEscalations: readonly GatewayOpenDagRunEscalationItem[];
  readonly scheduleCircuits: readonly GatewayOpenScheduleCircuitItem[];
  readonly gatewayHealth: GatewayOnlineStatus;
  readonly nowMs: number;
  readonly canResumeProject?: ((workspaceId: string, projectId: string | null) => boolean) | undefined;
  readonly onOpenDagRun?: ((dagRunId: string, workspaceId: string) => void) | undefined;
  readonly onResumeDagRun?: ((workspaceId: string, dagRunId: string, projectId: string | null, signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onAbortDagRun?: ((workspaceId: string, dagRunId: string, signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onResolveScheduleOccurrence?: ((occurrenceId: string, resolution: ScheduleOccurrenceResolution) => Promise<void>) | undefined;
  readonly onOpenScheduled?: (() => void) | undefined;
  readonly onMutationSettled: () => void;
}

function EscalationRow({
  item,
  nowMs,
  busyKey,
  errorText,
  disabled,
  canResume,
  onOpenDagRun,
  onResume,
  onAbort,
}: {
  readonly item: GatewayOpenDagRunEscalationItem;
  readonly nowMs: number;
  readonly busyKey: string | null;
  readonly errorText: string | undefined;
  readonly disabled: boolean;
  readonly canResume: boolean;
  readonly onOpenDagRun?: ((dagRunId: string, workspaceId: string) => void) | undefined;
  readonly onResume?: (() => void) | undefined;
  readonly onAbort?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const resumeBusy = busyKey === `esc-resume-${item.escalationId}`;
  const abortBusy = busyKey === `esc-abort-${item.escalationId}`;

  return (
    <article
      data-testid={`inbox-escalation-${item.escalationId}`}
      className="p-4 space-y-2.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[var(--foreground)]">
              {t(`inbox.escalations.reasons.${item.reasonCode}`)}
            </span>
            <span className="rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
              {item.reasonCode}
            </span>
            <span className="text-[11px] text-[var(--muted-foreground)]">
              {item.projectName ?? t('inbox.item.noProject')}
            </span>
          </div>
          <p className="text-xs text-[var(--foreground)]/90 leading-relaxed break-words max-w-3xl">
            {item.summary}
          </p>
        </div>

        <span className="shrink-0 text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
          {t('inbox.item.waiting', { elapsed: formatRelativeAge(t, nowMs, item.openedAtMs) })}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--muted-foreground)]">
          <span className="font-mono tabular-nums">
            {t('inbox.escalations.runLabel', { id: item.dagRunId.slice(0, 8) })}
          </span>
          {item.failedMemberIds.length > 0 ? (
            <span className="tabular-nums">
              {t('inbox.escalations.failedMembers', { count: item.failedMemberIds.length })}
            </span>
          ) : null}
          <span className="font-mono tabular-nums">{formatDateTime(item.openedAtMs)}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenDagRun !== undefined ? (
            <button
              type="button"
              data-testid={`inbox-escalation-open-${item.escalationId}`}
              onClick={() => {
                onOpenDagRun(item.dagRunId, item.workspaceId);
              }}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}
            >
              <ExternalLinkIcon className="w-3 h-3 shrink-0" />
              <span>{t('inbox.escalations.openRun')}</span>
            </button>
          ) : null}
          {canResume && onResume !== undefined ? (
            <button
              type="button"
              data-testid={`inbox-escalation-resume-${item.escalationId}`}
              disabled={disabled || busyKey !== null}
              onClick={onResume}
              className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING}`}
            >
              <PlayIcon className="w-3 h-3 shrink-0" />
              <span>
                {resumeBusy
                  ? t('inbox.escalations.submitting')
                  : t('inbox.escalations.resumeRun')}
              </span>
            </button>
          ) : null}
          {onAbort !== undefined ? (
            <button
              type="button"
              data-testid={`inbox-escalation-abort-${item.escalationId}`}
              disabled={disabled || busyKey !== null}
              onClick={onAbort}
              className={`${TW_BTN_DESTRUCTIVE_PILL} ${TW_FOCUS_RING}`}
            >
              <BanSlashCircleIcon className="w-3 h-3 shrink-0" />
              <span>
                {abortBusy ? t('inbox.escalations.submitting') : t('inbox.escalations.abortRun')}
              </span>
            </button>
          ) : null}
        </div>
      </div>

      {errorText !== undefined ? (
        <p role="alert" className="text-xs font-medium text-[var(--error)]">
          {errorText}
        </p>
      ) : null}
    </article>
  );
}

function ScheduleCircuitRow({
  item,
  busyKey,
  errorText,
  disabled,
  onResolve,
  onOpenDagRun,
  onOpenScheduled,
}: {
  readonly item: GatewayOpenScheduleCircuitItem;
  readonly busyKey: string | null;
  readonly errorText: string | undefined;
  readonly disabled: boolean;
  readonly onResolve?: ((resolution: ScheduleOccurrenceResolution) => void) | undefined;
  readonly onOpenDagRun?: ((dagRunId: string, workspaceId: string) => void) | undefined;
  readonly onOpenScheduled?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const blockExecId = item.blockingExecutionId;
  const workspaceId = item.workspaceId;

  return (
    <article
      data-testid={`inbox-schedule-circuit-${item.scheduleId}`}
      className="p-4 space-y-2.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[var(--foreground)]">{item.title}</span>
            <span className="text-[11px] text-[var(--muted-foreground)]">
              {item.projectName ?? t('inbox.item.noProject')}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--muted-foreground)]">
            <span className="tabular-nums">
              {t('inbox.scheduleCircuits.failuresCount', {
                count: item.consecutiveFailures,
                max: item.maxConsecutiveFailures,
              })}
            </span>
            {item.consecutiveDegradedCount !== undefined && item.consecutiveDegradedCount > 0 ? (
              <span className="tabular-nums text-[var(--warning)] font-medium">
                {t('inbox.scheduleCircuits.degradedCount', {
                  count: item.consecutiveDegradedCount,
                })}
              </span>
            ) : null}
            {item.deadmanAlertedAtMs !== undefined && item.deadmanAlertedAtMs !== null ? (
              <span className="font-mono tabular-nums text-[var(--error)] font-medium">
                {t('inbox.scheduleCircuits.deadmanAlerted', {
                  time: formatDateTime(item.deadmanAlertedAtMs),
                })}
              </span>
            ) : null}
            {item.blockingOccurrenceStatus !== null ? (
              <span>
                {t('inbox.scheduleCircuits.blockingStatus', {
                  status: item.blockingOccurrenceStatus,
                })}
              </span>
            ) : null}
            <span className="font-mono tabular-nums">
              {t('inbox.scheduleCircuits.openedAt', { time: formatDateTime(item.circuitOpenAtMs) })}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {item.blockingOccurrenceId !== null && onResolve !== undefined ? (
            <>
              <button
                type="button"
                data-testid={`inbox-circuit-fail-${item.scheduleId}`}
                disabled={disabled || busyKey !== null}
                onClick={() => {
                  onResolve('mark_failed');
                }}
                className={`${TW_BTN_DESTRUCTIVE_PILL} ${TW_FOCUS_RING}`}
              >
                <BanSlashCircleIcon className="w-3 h-3 shrink-0" />
                <span>{t('inbox.scheduleCircuits.markFailedReset')}</span>
              </button>
              <button
                type="button"
                data-testid={`inbox-circuit-complete-${item.scheduleId}`}
                disabled={disabled || busyKey !== null}
                onClick={() => {
                  onResolve('mark_completed');
                }}
                className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING}`}
              >
                <CheckIcon className="w-3 h-3 shrink-0" />
                <span>{t('inbox.scheduleCircuits.markCompletedReset')}</span>
              </button>
            </>
          ) : null}
          {blockExecId !== null && workspaceId !== null && onOpenDagRun !== undefined ? (
            <button
              type="button"
              data-testid={`inbox-circuit-open-run-${item.scheduleId}`}
              onClick={() => {
                onOpenDagRun(blockExecId, workspaceId);
              }}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}
            >
              <ExternalLinkIcon className="w-3 h-3 shrink-0" />
              <span>{t('inbox.scheduleCircuits.openRun')}</span>
            </button>
          ) : null}
          {onOpenScheduled !== undefined ? (
            <button
              type="button"
              onClick={onOpenScheduled}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}
            >
              <span>{t('inbox.scheduleCircuits.openScheduled')}</span>
            </button>
          ) : null}
        </div>
      </div>

      {errorText !== undefined ? (
        <p role="alert" className="text-xs font-medium text-[var(--error)]">
          {errorText}
        </p>
      ) : null}
    </article>
  );
}

export function OperationalEscalationsInboxSection(
  props: OperationalEscalationsInboxSectionProps,
): ReactElement | null {
  const { t } = useTranslation();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorByKey, setErrorByKey] = useState<ReadonlyMap<string, string>>(() => new Map());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  if (props.dagRunEscalations.length === 0 && props.scheduleCircuits.length === 0) {
    return null;
  }

  const disabled = props.gatewayHealth !== 'online';

  const runMutation = async (
    rowKey: string,
    actionKey: string,
    fallbackMsg: string,
    fn: (signal: AbortSignal) => Promise<void>,
  ): Promise<void> => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusyKey(actionKey);
    setErrorByKey((prev) => {
      const next = new Map(prev);
      next.delete(rowKey);
      return next;
    });
    try {
      await fn(controller.signal);
      if (!controller.signal.aborted) {
        props.onMutationSettled();
      }
    } catch (error: unknown) {
      if (controller.signal.aborted) {
        return;
      }
      const detail = describeError(error);
      setErrorByKey((prev) => {
        const next = new Map(prev);
        next.set(rowKey, `${fallbackMsg} ${detail}`);
        return next;
      });
    } finally {
      if (!controller.signal.aborted) {
        setBusyKey(null);
      }
    }
  };

  return (
    <div className="space-y-4">
      {props.dagRunEscalations.length > 0 ? (
        <section
          aria-label={t('inbox.escalations.heading')}
          data-testid="inbox-dag-escalations-section"
          className={`${TW_CARD} divide-y divide-[var(--card-border)]`}
        >
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <AlertIcon className="w-4 h-4 shrink-0 text-[var(--warning)]" />
              <div className="min-w-0">
                <h2 className="text-xs font-semibold text-[var(--foreground)]">
                  {t('inbox.escalations.heading')}
                </h2>
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  {t('inbox.escalations.subtitle')}
                </p>
              </div>
            </div>
            <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
              {props.dagRunEscalations.length}
            </span>
          </div>

          {props.dagRunEscalations.map((item) => {
            const canResume =
              props.onResumeDagRun !== undefined &&
              (props.canResumeProject?.(item.workspaceId, item.projectId) ??
                item.projectId !== null);
            return (
              <EscalationRow
                key={item.escalationId}
                item={item}
                nowMs={props.nowMs}
                busyKey={busyKey}
                errorText={errorByKey.get(item.escalationId)}
                disabled={disabled}
                canResume={canResume}
                onOpenDagRun={props.onOpenDagRun}
                onResume={
                  props.onResumeDagRun !== undefined
                    ? () => {
                        void runMutation(
                          item.escalationId,
                          `esc-resume-${item.escalationId}`,
                          t('inbox.escalations.actionFailed'),
                          (signal) =>
                            props.onResumeDagRun?.(
                              item.workspaceId,
                              item.dagRunId,
                              item.projectId,
                              signal,
                            ) ?? Promise.resolve(),
                        );
                      }
                    : undefined
                }
                onAbort={
                  props.onAbortDagRun !== undefined
                    ? () => {
                        void runMutation(
                          item.escalationId,
                          `esc-abort-${item.escalationId}`,
                          t('inbox.escalations.actionFailed'),
                          (signal) =>
                            props.onAbortDagRun?.(item.workspaceId, item.dagRunId, signal) ??
                            Promise.resolve(),
                        );
                      }
                    : undefined
                }
              />
            );
          })}
        </section>
      ) : null}

      {props.scheduleCircuits.length > 0 ? (
        <section
          aria-label={t('inbox.scheduleCircuits.heading')}
          data-testid="inbox-schedule-circuits-section"
          className={`${TW_CARD} divide-y divide-[var(--card-border)]`}
        >
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ScheduledIcon className="w-4 h-4 shrink-0 text-[var(--warning)]" />
              <div className="min-w-0">
                <h2 className="text-xs font-semibold text-[var(--foreground)]">
                  {t('inbox.scheduleCircuits.heading')}
                </h2>
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  {t('inbox.scheduleCircuits.subtitle')}
                </p>
              </div>
            </div>
            <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
              {props.scheduleCircuits.length}
            </span>
          </div>

          {props.scheduleCircuits.map((item) => {
            const occurrenceId = item.blockingOccurrenceId;
            return (
              <ScheduleCircuitRow
                key={item.scheduleId}
                item={item}
                busyKey={busyKey}
                errorText={errorByKey.get(item.scheduleId)}
                disabled={disabled}
                onOpenDagRun={props.onOpenDagRun}
                onOpenScheduled={props.onOpenScheduled}
                onResolve={
                  occurrenceId !== null && props.onResolveScheduleOccurrence !== undefined
                    ? (resolution) => {
                        void runMutation(
                          item.scheduleId,
                          `circuit-${item.scheduleId}`,
                          t('inbox.scheduleCircuits.actionFailed'),
                          () =>
                            props.onResolveScheduleOccurrence?.(occurrenceId, resolution) ??
                            Promise.resolve(),
                        );
                      }
                    : undefined
                }
              />
            );
          })}
        </section>
      ) : null}
    </div>
  );
}
