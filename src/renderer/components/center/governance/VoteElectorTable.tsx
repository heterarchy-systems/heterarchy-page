import type { TFunction } from 'i18next';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../organizationLedgerUi';
import type { ElectorMark, ElectorOpinion, ElectorVote, VoteChoice, VoteElector, VoteInvalidCode } from './voteRecordModel';

const CHOICE_KEYS = {
  YES: 'organizationGovernance.choice.YES',
  NO: 'organizationGovernance.choice.NO',
  ABSTAIN: 'organizationGovernance.choice.ABSTAIN',
} as const satisfies Record<VoteChoice, string>;

const INVALID_KEYS = {
  MALFORMED_REPLY: 'organizationGovernance.vote.invalid.MALFORMED_REPLY',
  NO_REPLY: 'organizationGovernance.vote.invalid.NO_REPLY',
  ACTOR_SKIPPED: 'organizationGovernance.vote.invalid.ACTOR_SKIPPED',
} as const satisfies Record<VoteInvalidCode, string>;

const NO_BALLOT_KEYS = {
  WAITING: 'organizationGovernance.vote.noBallot.WAITING',
  NOT_STARTED: 'organizationGovernance.vote.noBallot.NOT_STARTED',
  ABSENT: 'organizationGovernance.vote.noBallot.ABSENT',
  NOT_VOTING: 'organizationGovernance.vote.noBallot.NOT_VOTING',
} as const satisfies Record<Exclude<ElectorVote['kind'], 'CAST' | 'INVALID'>, string>;

const NO_OPINION_KEYS = {
  WAITING: 'organizationGovernance.vote.noOpinion.WAITING',
  NONE: 'organizationGovernance.vote.noOpinion.NONE',
  NOT_ASKED: 'organizationGovernance.vote.noOpinion.NOT_ASKED',
} as const satisfies Record<Exclude<ElectorOpinion['kind'], 'GIVEN'>, string>;

const MARK_KEYS = {
  SUBJECT: 'organizationGovernance.vote.mark.SUBJECT',
  UNRESPONSIVE: 'organizationGovernance.vote.mark.UNRESPONSIVE',
  INELIGIBLE: 'organizationGovernance.vote.mark.INELIGIBLE',
  LEFT: 'organizationGovernance.vote.mark.LEFT',
  NO_LONGER_LEADER: 'organizationGovernance.vote.mark.NO_LONGER_LEADER',
} as const satisfies Record<ElectorMark, string>;

const MUTED = 'text-[var(--muted-foreground)]';

function NameCell({ elector }: { readonly elector: VoteElector }): ReactElement {
  const { t } = useTranslation();
  return (
    <th scope="row" className="py-2 pr-3 text-left font-medium text-[var(--foreground)]">
      <div>{elector.name}</div>
      {elector.affiliation !== null ? <div className={`text-[11px] font-normal ${MUTED}`}>{elector.affiliation}</div> : null}
      {elector.marks.length > 0 ? (
        <div className="flex flex-wrap gap-1 mt-1">
          {elector.marks.map((mark) => (
            <span key={mark} className={`px-1.5 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-normal ${MUTED}`}>{t(MARK_KEYS[mark])}</span>
          ))}
        </div>
      ) : null}
    </th>
  );
}

function OpinionCell({ opinion }: { readonly opinion: ElectorOpinion }): ReactElement {
  const { t } = useTranslation();
  if (opinion.kind !== 'GIVEN') return <td className={`py-2 pr-3 ${MUTED}`}>{t(NO_OPINION_KEYS[opinion.kind])}</td>;
  return (
    <td className="py-2 pr-3 text-[var(--foreground)]">
      <p className="leading-relaxed whitespace-pre-wrap">{opinion.text}</p>
      <p className={`text-[11px] font-mono tabular-nums ${MUTED}`}>{formatDateTime(opinion.atMs)}</p>
    </td>
  );
}

/** The vote in words (never by colour alone), its reason, and when it was recorded. */
function voteCells(t: TFunction, vote: ElectorVote): { readonly vote: string; readonly reason: string | null; readonly atMs: number | null } {
  switch (vote.kind) {
    case 'CAST':
      return { vote: t(CHOICE_KEYS[vote.choice]), reason: vote.reason, atMs: vote.atMs };
    case 'INVALID':
      return { vote: t(INVALID_KEYS[vote.code]), reason: vote.reason, atMs: vote.atMs };
    default:
      return { vote: t(NO_BALLOT_KEYS[vote.kind]), reason: null, atMs: null };
  }
}

function ElectorRow({ elector }: { readonly elector: VoteElector }): ReactElement {
  const { t } = useTranslation();
  const cells = voteCells(t, elector.vote);
  const voted = elector.vote.kind === 'CAST' || elector.vote.kind === 'INVALID';
  return (
    <tr data-testid={`elector-${elector.id}`} className="border-t border-[var(--card-border)] align-top">
      <NameCell elector={elector} />
      <OpinionCell opinion={elector.opinion} />
      <td className={`py-2 pr-3 ${voted ? 'font-medium text-[var(--foreground)]' : MUTED}`}>{cells.vote}</td>
      <td className="py-2 pr-3 text-[var(--foreground)] leading-relaxed whitespace-pre-wrap">{cells.reason ?? <span className={MUTED}>–</span>}</td>
      <td className={`py-2 font-mono tabular-nums ${MUTED}`}>{cells.atMs === null ? '–' : formatDateTime(cells.atMs)}</td>
    </tr>
  );
}

/** Every listed person on one row: what they said before the vote and how they voted. Never split by vote. */
export function VoteElectorTable({ electors }: { readonly electors: readonly VoteElector[] }): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <div className="space-y-0.5">
        <h4 className="text-xs font-semibold text-[var(--foreground)]">{t('organizationGovernance.vote.tableTitle')}</h4>
        <p className={`text-[11px] leading-relaxed ${MUTED}`}>{t('organizationGovernance.vote.tableHint')}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className={`text-left text-[11px] ${MUTED}`}>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.vote.column.name')}</th>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.vote.column.opinion')}</th>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.vote.column.vote')}</th>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.vote.column.reason')}</th>
              <th scope="col" className="pb-1.5 font-medium">{t('organizationGovernance.vote.column.time')}</th>
            </tr>
          </thead>
          <tbody>
            {electors.map((elector) => <ElectorRow key={elector.id} elector={elector} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}
