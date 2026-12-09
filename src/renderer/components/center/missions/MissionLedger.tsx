import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { MissionMemberPerformance } from '../../../api/organizationMissionTypes';
import { hasLegacyObligationWeights } from '../../../api/organizationMissionWire';
import { TW_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import { PERFORMANCE_STATE_KEYS, dispositionSummary } from './missionText';
import type { StartedMissionView } from './missionView';

function LedgerRow({ row, view }: { readonly row: MissionMemberPerformance; readonly view: StartedMissionView }): ReactElement {
  const { t } = useTranslation();
  const { performance } = row;
  return (
    <tr data-testid={`ledger-${row.participationId}`} className="border-t border-[var(--card-border)]">
      <th scope="row" className="py-2 pr-3 text-left font-medium text-[var(--foreground)]">
        {view.nameOf(row.participationId, row.profileId)}
        {row.candidate ? (
          <span className="ml-2 px-1.5 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-normal text-[var(--muted-foreground)]">
            {t('organizationMission.ledger.candidate')}
          </span>
        ) : null}
        {row.joined ? null : (
          <span className="ml-2 text-[11px] font-normal text-[var(--muted-foreground)]">{t('organizationMission.ledger.leftTeam')}</span>
        )}
      </th>
      <td className="py-2 pr-3 font-mono tabular-nums text-[var(--foreground)]">
        {t('organizationMission.ledger.share', { accepted: performance.acceptedWeight, total: performance.obligationWeight })}
      </td>
      <td className="py-2 pr-3 font-mono tabular-nums text-[var(--muted-foreground)]">{performance.pendingWeight}</td>
      <td className="py-2 text-[var(--foreground)]">{t(PERFORMANCE_STATE_KEYS[performance.state])}</td>
    </tr>
  );
}

/**
 * Performance per member as exact star totals (accepted / obligation, pending), never a rounded percentage,
 * followed by every recorded decision in order.
 */
export function MissionLedger({ view }: { readonly view: StartedMissionView }): ReactElement {
  const { t } = useTranslation();
  const { ledger, dispositions } = view.plan;
  return (
    <section aria-label={t('organizationMission.ledger.title')} className={`${TW_CARD} p-5 space-y-4`}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationMission.ledger.title')}</h3>
        <p className="text-[11px] text-[var(--muted-foreground)]">
          {t(hasLegacyObligationWeights(view.plan.obligations) ? 'organizationMission.ledger.hintLegacy' : 'organizationMission.ledger.hint')}
        </p>
      </div>
      {ledger.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.ledger.empty')}</p>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[11px] text-[var(--muted-foreground)]">
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationMission.ledger.member')}</th>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationMission.ledger.accepted')}</th>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationMission.ledger.pending')}</th>
              <th scope="col" className="pb-1.5 font-medium">{t('organizationMission.ledger.state')}</th>
            </tr>
          </thead>
          <tbody>
            {ledger.map((row) => <LedgerRow key={row.participationId} row={row} view={view} />)}
          </tbody>
        </table>
      )}
      <div className="space-y-1.5">
        <h4 className="text-xs font-semibold text-[var(--foreground)]">{t('organizationMission.ledger.dispositionsTitle')}</h4>
        {dispositions.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.ledger.noDispositions')}</p>
        ) : (
          <ol data-testid="mission-dispositions" className="space-y-1">
            {dispositions.map((disposition) => (
              <li key={disposition.dispositionId} className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-[var(--foreground)]">
                <span>
                  {t('organizationMission.ledger.dispositionLine', {
                    sequence: disposition.sequence,
                    summary: dispositionSummary(t, disposition, view.nameOf),
                  })}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">{formatDateTime(disposition.recordedAtMs)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
