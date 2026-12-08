import { useMemo, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { resolveWorkCreditSubjectLabel } from '../../api/organizationLedgerLoader';
import type { WorkCreditScoreSnapshot } from '../../api/types';
import { TW_CARD, TW_SUB_CARD } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import { formatWorkCreditArithmeticMean } from './organizationLedgerUi';

export interface OrganizationWorkCreditSummaryProps {
  readonly snapshot: WorkCreditScoreSnapshot;
  readonly profiles: readonly AgentProfileView[];
  readonly title: string;
  readonly compact?: boolean | undefined;
  readonly testId?: string | undefined;
}

export function OrganizationWorkCreditSummary({
  snapshot,
  profiles,
  title,
  compact = false,
  testId = 'org-work-credit-summary',
}: OrganizationWorkCreditSummaryProps): ReactElement {
  const { t } = useTranslation();
  const profilesById = useMemo(
    () => new Map(profiles.map((profile) => [profile.profileId, profile])),
    [profiles],
  );
  const meanLabel = formatWorkCreditArithmeticMean(snapshot);
  const fulfillmentLabel = `${String(snapshot.fulfillmentCompleted)} / ${String(snapshot.fulfillmentEvaluated)}`;

  return (
    <section
      aria-label={title}
      data-testid={testId}
      className={compact ? `${TW_SUB_CARD} p-3.5 space-y-2.5` : `${TW_CARD} p-4 space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-[var(--foreground)]">{title}</h4>
        <span
          data-testid={`${testId}-provenance-badge`}
          className="px-2.5 py-0.5 rounded-full bg-[var(--warning-soft)] text-[var(--warning)] text-[11px] font-medium"
        >
          {t('organization.workCredit.provenanceBadge')}
        </span>
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2">
          <dt className="text-[11px] text-[var(--muted-foreground)]">
            {t('organization.workCredit.totalCredits')}
          </dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
            {snapshot.totalCredits}
          </dd>
        </div>
        <div className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2">
          <dt className="text-[11px] text-[var(--muted-foreground)]">
            {t('organization.workCredit.arithmeticMean')}
          </dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
            {meanLabel}
          </dd>
        </div>
        <div className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2">
          <dt className="text-[11px] text-[var(--muted-foreground)]">
            {t('organization.workCredit.fulfillment')}
          </dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
            {fulfillmentLabel}
          </dd>
        </div>
        <div className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2">
          <dt className="text-[11px] text-[var(--muted-foreground)]">
            {t('organization.workCredit.subjectsEvaluated')}
          </dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
            {snapshot.meanSubjectCount}
            {snapshot.unattributedCount > 0
              ? ` (${t('organization.workCredit.unattributed', { n: snapshot.unattributedCount })})`
              : ''}
          </dd>
        </div>
      </dl>

      {snapshot.perSubject.length > 0 ? (
        <ul className="space-y-1.5">
          {snapshot.perSubject.map((subject) => (
            <li
              key={`${subject.kind}:${subject.subjectId}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-1.5 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium text-[var(--foreground)] truncate">
                  {resolveWorkCreditSubjectLabel(subject, profilesById)}
                </span>
                <span className="px-1.5 py-0.5 rounded-lg bg-[var(--sidebar)] border border-[var(--card-border)] font-mono text-[11px] text-[var(--muted-foreground)]">
                  {subject.kind}
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                <span className="font-semibold text-[var(--foreground)]">
                  {t('organization.workCredit.subjectCredits', { credits: subject.totalCredits })}
                </span>
                <span>
                  {t('organization.workCredit.subjectEntries', {
                    entries: subject.entryCount,
                    participants: subject.sourceParticipantCount,
                  })}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-[var(--muted-foreground)]">
          {t('organization.workCredit.emptySubjects')}
        </p>
      )}
    </section>
  );
}
