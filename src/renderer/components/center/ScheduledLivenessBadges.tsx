import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type {
  DagSettlementMode,
  ScheduledJobItem,
  ScheduleLivenessProjection,
} from '../../api/types';
import { AlertIcon } from '../icons/MonolineIcons';

interface LivenessBadgeSpec {
  readonly key: string;
  readonly testId?: string | undefined;
  readonly icon?: boolean | undefined;
  readonly className: string;
  readonly label: string;
}

function buildLivenessBadgeSpecs(
  scheduleId: string,
  liveness: ScheduleLivenessProjection,
  t: TFunction,
): LivenessBadgeSpec[] {
  const badges: LivenessBadgeSpec[] = [];
  if (liveness.deadmanAlertedAtMs !== null) {
    badges.push({
      key: 'deadman',
      testId: `schedule-deadman-badge-${scheduleId}`,
      icon: true,
      className:
        'inline-flex items-center gap-1 rounded-lg border border-[var(--error)]/40 bg-[var(--error)]/12 px-2 py-0.5 text-[11px] font-semibold text-[var(--error)]',
      label: t('admin.scheduled.livenessDeadmanBadge'),
    });
  }
  if (liveness.circuitOpenAtMs !== null) {
    badges.push({
      key: 'circuit',
      testId: `schedule-circuit-open-badge-${scheduleId}`,
      className:
        'rounded-lg border border-[var(--error)]/35 bg-[var(--error)]/10 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--error)]',
      label: t('admin.scheduled.livenessCircuitOpenBadge', {
        count: liveness.consecutiveFailures,
        max: liveness.maxConsecutiveFailures,
      }),
    });
  }
  if (liveness.consecutiveDegradedCount > 0) {
    badges.push({
      key: 'degraded',
      testId: `schedule-degraded-badge-${scheduleId}`,
      className:
        'rounded-lg border border-[var(--warning)]/35 bg-[var(--warning)]/12 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--warning)]',
      label: t('admin.scheduled.livenessDegradedBadge', {
        count: liveness.consecutiveDegradedCount,
      }),
    });
  }
  const auditEveryK = liveness.forcedFullAuditEveryK ?? null;
  if (auditEveryK !== null) {
    badges.push({
      key: 'audit',
      className:
        'rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]',
      label: t('admin.scheduled.livenessAuditEveryK', { k: auditEveryK }),
    });
  }
  const scoutMiss = liveness.tier0ScoutMissCount ?? 0;
  if (scoutMiss > 0) {
    badges.push({
      key: 'scout-miss',
      className:
        'rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--warning)]',
      label: t('admin.scheduled.livenessScoutMiss', { count: scoutMiss }),
    });
  }
  return badges;
}

function settlementModeBadgeSpec(
  scheduleId: string,
  mode: DagSettlementMode,
  t: TFunction,
): LivenessBadgeSpec {
  const key =
    mode === 'FORGE_WORKTREE_COMMIT'
      ? 'admin.scheduled.settlementModeWorktree'
      : 'admin.scheduled.settlementModeStructured';
  return {
    key: 'settlement-mode',
    testId: `schedule-settlement-mode-${scheduleId}`,
    className:
      'rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]',
    label: t(key),
  };
}

export function ScheduledLivenessBadges({
  job,
}: {
  readonly job: ScheduledJobItem;
}): ReactElement | null {
  const { t } = useTranslation();
  const badges =
    job.liveness !== undefined && job.liveness !== null
      ? buildLivenessBadgeSpecs(job.scheduleId, job.liveness, t)
      : [];
  const mode = job.action?.kind === 'dag' ? (job.action.request.settlement_mode ?? null) : null;
  if (mode !== null) {
    badges.push(settlementModeBadgeSpec(job.scheduleId, mode, t));
  }
  if (badges.length === 0) {
    return null;
  }
  return (
    <>
      {badges.map((badge) => (
        <span key={badge.key} data-testid={badge.testId} className={badge.className}>
          {badge.icon === true ? <AlertIcon className="h-3 w-3 shrink-0" /> : null}
          <span>{badge.label}</span>
        </span>
      ))}
    </>
  );
}
