import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { BallotChoice, MotionRosterEntry } from '../../../api/organizationGovernanceTypes';
import { BALLOT_CHOICES } from '../../../api/organizationGovernanceWire';
import { TW_BTN_SECONDARY, TW_CARD, TW_INPUT_COMPACT } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import { MissionActionFeedback } from '../missions/MissionActionFeedback';
import { useMissionAction } from '../missions/useMissionAction';
import { describeGovernanceError } from './governanceErrors';
import { voterStatus } from './governanceRules';
import { CHOICE_KEYS } from './governanceText';
import type { MotionView } from './governanceView';

function BallotForm({ entry, view }: { readonly entry: MotionRosterEntry; readonly view: MotionView }): ReactElement {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<BallotChoice | null>(null);
  const action = useMissionAction(describeGovernanceError);
  const name = view.nameOf(entry.participationId, entry.profileId);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (choice === null) return;
        action.run(() => view.actions.recordBallot({ voterParticipationId: entry.participationId, choice }));
      }}
    >
      <select
        aria-label={t('organizationGovernance.roster.choiceLabel', { name })}
        value={choice ?? ''}
        onChange={(event) => {
          setChoice(BALLOT_CHOICES.find((item) => item === event.target.value) ?? null);
        }}
        className={`${TW_INPUT_COMPACT} w-28`}
      >
        <option value="">{t('organizationGovernance.roster.choose')}</option>
        {BALLOT_CHOICES.map((item) => <option key={item} value={item}>{t(CHOICE_KEYS[item])}</option>)}
      </select>
      <button type="submit" disabled={choice === null || action.busy} className={TW_BTN_SECONDARY}>
        {t('organizationGovernance.roster.recordBallot')}
      </button>
      <div className="basis-full"><MissionActionFeedback state={action} /></div>
    </form>
  );
}

function EligibilityText({ entry }: { readonly entry: MotionRosterEntry }): ReactElement {
  const { t } = useTranslation();
  if (entry.eligibility === 'TENURE') return <>{t('organizationGovernance.roster.eligibleTenure')}</>;
  if (entry.eligibility === 'FINALIZED_PERFORMANCE') {
    return <>{t('organizationGovernance.roster.eligiblePerformance', { accepted: entry.acceptedWeight ?? 0, total: entry.obligationWeight ?? 0 })}</>;
  }
  if (entry.eligibility === 'EXCLUDED_INCUMBENT') return <>{t('organizationGovernance.roster.excluded')}</>;
  return <>{t('organizationGovernance.roster.ineligible')}</>;
}

/** The ballot cell: the recorded vote, the form while voting is open, or why there is no vote. */
function BallotCell({ entry, view }: { readonly entry: MotionRosterEntry; readonly view: MotionView }): ReactElement | null {
  const { t } = useTranslation();
  const { motion } = view;
  const status = voterStatus(motion, entry);
  if (status.kind === 'voted') return <>{t('organizationGovernance.roster.voted', { choice: t(CHOICE_KEYS[status.ballot.choice]) })}</>;
  if (status.kind === 'left') return <>{t('organizationGovernance.roster.left')}</>;
  if (status.kind !== 'pending') return null;
  const votingOpen = motion.state === 'OPEN' && view.nowMs < motion.deadlineAtMs;
  if (votingOpen && view.editable) return <BallotForm entry={entry} view={view} />;
  return <>{t(votingOpen ? 'organizationGovernance.roster.waiting' : 'organizationGovernance.roster.notVoted')}</>;
}

function RosterRow({ entry, view }: { readonly entry: MotionRosterEntry; readonly view: MotionView }): ReactElement {
  const { t } = useTranslation();
  return (
    <tr data-testid={`roster-${entry.participationId}`} className="border-t border-[var(--card-border)] align-top">
      <th scope="row" className="py-2 pr-3 text-left font-medium text-[var(--foreground)]">
        {view.nameOf(entry.participationId, entry.profileId)}
        {entry.position === 'INCUMBENT' ? (
          <span className="ml-2 px-1.5 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-normal text-[var(--muted-foreground)]">
            {t('organizationGovernance.roster.positionIncumbent')}
          </span>
        ) : null}
      </th>
      <td className="py-2 pr-3 text-[var(--muted-foreground)]"><EligibilityText entry={entry} /></td>
      <td className="py-2 text-[var(--foreground)]"><BallotCell entry={entry} view={view} /></td>
    </tr>
  );
}

/** The frozen roster with each member's eligibility and vote, then every recorded ballot in order. */
export function MotionRoster({ view }: { readonly view: MotionView }): ReactElement {
  const { t } = useTranslation();
  const { roster, ballots } = view.motion;
  return (
    <section aria-label={t('organizationGovernance.roster.title')} className={`${TW_CARD} p-5 space-y-4`}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationGovernance.roster.title')}</h3>
        <p className="text-[11px] text-[var(--muted-foreground)]">{t('organizationGovernance.roster.hint')}</p>
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-[11px] text-[var(--muted-foreground)]">
            <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.roster.member')}</th>
            <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.roster.eligibility')}</th>
            <th scope="col" className="pb-1.5 font-medium">{t('organizationGovernance.roster.ballot')}</th>
          </tr>
        </thead>
        <tbody>
          {roster.map((entry) => <RosterRow key={entry.participationId} entry={entry} view={view} />)}
        </tbody>
      </table>
      <div className="space-y-1.5">
        <h4 className="text-xs font-semibold text-[var(--foreground)]">{t('organizationGovernance.ballots.title')}</h4>
        {ballots.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">{t('organizationGovernance.ballots.empty')}</p>
        ) : (
          <ol data-testid="motion-ballots" className="space-y-1">
            {ballots.map((ballot) => (
              <li key={ballot.sequence} className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-[var(--foreground)]">
                <span>
                  {t('organizationGovernance.ballots.line', {
                    name: view.nameOf(ballot.voterParticipationId, ballot.voterProfileId),
                    choice: t(CHOICE_KEYS[ballot.choice]),
                  })}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">{formatDateTime(ballot.recordedAtMs)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
