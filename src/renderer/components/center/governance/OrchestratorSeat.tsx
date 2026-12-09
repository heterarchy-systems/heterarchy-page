import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrchestratorGovernance, OrganizationLeader } from '../../../api/orchestratorGovernanceTypes';
import { TW_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import type { ParticipantNamer } from '../missions/missionPeople';
import { disqualifiedText } from './orchestratorText';

const MUTED = 'text-[var(--muted-foreground)]';
const WARNING = 'text-[var(--warning)]';

/** Who the Orchestrator is, since when, whether a replacement is under way, its retention and verifier mistakes. */
export function OrchestratorSeatCard({ governance, nameOf }: { readonly governance: OrchestratorGovernance; readonly nameOf: ParticipantNamer }): ReactElement {
  const { t } = useTranslation();
  const { orchestrator, policy } = governance;
  const name = orchestrator.actor.displayName ?? nameOf(orchestrator.actor.participationId, orchestrator.actor.profileId);
  const pending = orchestrator.standing === 'REPLACEMENT_PENDING';
  const { retention } = orchestrator;
  return (
    <section aria-label={t('orchestratorGovernance.seat.title')} data-testid="orchestrator-seat" className={`${TW_CARD} p-5 space-y-2`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('orchestratorGovernance.seat.title')}</h3>
          <p className="text-sm text-[var(--foreground)]">{name}</p>
          <p className={`text-[11px] font-mono tabular-nums ${MUTED}`}>{t('orchestratorGovernance.seat.since', { time: formatDateTime(orchestrator.seatedAtMs) })}</p>
        </div>
        <span className={`px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] ${pending ? 'text-[var(--foreground)]' : MUTED}`}>
          {pending ? t('orchestratorGovernance.seat.standing.REPLACEMENT_PENDING') : t('orchestratorGovernance.seat.standing.SEATED')}
        </span>
      </div>
      {pending ? <p className="text-xs text-[var(--foreground)] leading-relaxed">{t('orchestratorGovernance.seat.caretaker', { name })}</p> : null}
      {retention !== null ? (
        <p className="text-xs text-[var(--foreground)] leading-relaxed">
          {t(`orchestratorGovernance.seat.retention.${retention.source}`, { time: formatDateTime(retention.atMs) })}
        </p>
      ) : null}
      <div className="space-y-0.5">
        <p className="text-xs text-[var(--foreground)]">
          {t('orchestratorGovernance.seat.mistakes', {
            count: orchestrator.verifierMistakes,
            limit: policy.verifierMistakesBeforeReplacement,
            time: formatDateTime(orchestrator.verifierBaselineMs),
          })}
        </p>
        <p className={`text-[11px] leading-relaxed ${MUTED}`}>{t('orchestratorGovernance.seat.mistakesHint', { limit: policy.verifierMistakesBeforeReplacement })}</p>
      </div>
    </section>
  );
}

function SuccessorCell({ leader, governance }: { readonly leader: OrganizationLeader; readonly governance: OrchestratorGovernance }): ReactElement {
  const { t } = useTranslation();
  if (leader.candidateBlock !== null) return <td className={`py-2 ${MUTED}`}>{t(`orchestratorGovernance.leaders.block.${leader.candidateBlock}`)}</td>;
  const reason = disqualifiedText(t, leader.disqualifiedReason, governance.policy.successorPolicy);
  return <td className={`py-2 ${reason === null ? 'text-[var(--foreground)]' : MUTED}`}>{reason ?? t('orchestratorGovernance.leaders.qualified')}</td>;
}

/** Whether the leaders can vote now, with the thresholds; if not, why, in the warning tone. */
function VotePossibility({ governance }: { readonly governance: OrchestratorGovernance }): ReactElement {
  const { t } = useTranslation();
  const { policy } = governance;
  if (policy.votePossible && policy.requiredQuorum !== null && policy.minimumYes !== null) {
    return (
      <p data-testid="vote-possibility" className="text-xs text-[var(--foreground)] leading-relaxed">
        {t('orchestratorGovernance.leaders.votePossible', { counted: policy.countedLeaderCount, quorum: policy.requiredQuorum, yes: policy.minimumYes })}
      </p>
    );
  }
  const text =
    policy.leaderCount === 0
      ? t('orchestratorGovernance.leaders.voteNoLeader')
      : t('orchestratorGovernance.leaders.voteTooFew', { counted: policy.countedLeaderCount, total: policy.leaderCount });
  return <p data-testid="vote-possibility" className={`text-xs font-medium leading-relaxed ${WARNING}`}>{text}</p>;
}

/** The team leaders: who votes, who could become the next Orchestrator, and whether a vote is possible now. */
export function OrchestratorLeaders({ governance, nameOf }: { readonly governance: OrchestratorGovernance; readonly nameOf: ParticipantNamer }): ReactElement {
  const { t } = useTranslation();
  return (
    <section aria-label={t('orchestratorGovernance.leaders.title')} className={`${TW_CARD} p-5 space-y-3`}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('orchestratorGovernance.leaders.title')}</h3>
        <p className={`text-[11px] leading-relaxed ${MUTED}`}>{t('orchestratorGovernance.leaders.hint')}</p>
      </div>
      <VotePossibility governance={governance} />
      {governance.leaders.length === 0 ? (
        <p className={`text-xs ${MUTED}`}>{t('orchestratorGovernance.leaders.none')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className={`text-left text-[11px] ${MUTED}`}>
                <th scope="col" className="pb-1.5 pr-3 font-medium">{t('orchestratorGovernance.leaders.column.leader')}</th>
                <th scope="col" className="pb-1.5 pr-3 font-medium">{t('orchestratorGovernance.leaders.column.team')}</th>
                <th scope="col" className="pb-1.5 pr-3 font-medium">{t('orchestratorGovernance.leaders.column.vote')}</th>
                <th scope="col" className="pb-1.5 font-medium">{t('orchestratorGovernance.leaders.column.successor')}</th>
              </tr>
            </thead>
            <tbody>
              {governance.leaders.map((leader) => (
                <tr key={leader.teamId} data-testid={`org-leader-${leader.leader.participationId}`} className="border-t border-[var(--card-border)] align-top">
                  <th scope="row" className="py-2 pr-3 text-left font-medium text-[var(--foreground)]">
                    {leader.leader.displayName ?? nameOf(leader.leader.participationId, leader.leader.profileId)}
                  </th>
                  <td className="py-2 pr-3 text-[var(--foreground)]">{leader.teamName ?? t('orchestratorGovernance.facts.teamUnnamed')}</td>
                  <td className={`py-2 pr-3 ${leader.standing === 'COUNTED' ? 'text-[var(--foreground)]' : MUTED}`}>
                    {t(`orchestratorGovernance.leaders.standing.${leader.standing}`)}
                  </td>
                  <SuccessorCell leader={leader} governance={governance} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
