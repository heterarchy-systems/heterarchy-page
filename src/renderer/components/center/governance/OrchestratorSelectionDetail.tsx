import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrchestratorPolicy, OrchestratorSelection, OrchestratorSelectionMember } from '../../../api/orchestratorGovernanceTypes';
import type { SuccessorPolicy } from '../../../api/organizationSuccessionTypes';
import { TW_BTN_SECONDARY, TW_CARD } from '../../../styles/twTokens';
import type { ParticipantNamer } from '../missions/missionPeople';
import { judgingStage } from './governanceView';
import { memberRole } from './orchestratorRules';
import { disqualifiedText, memberResultText, memberRoleKeys, selectionOutcomeText } from './orchestratorText';
import { SelectionTiming } from './SelectionDetail';
import { SelectionStatements } from './SelectionStatements';
import { SelectionTurns } from './SelectionTurns';
import { densityText, ratePercent } from './successionRules';

const MUTED = 'text-[var(--muted-foreground)]';

/** The merit facts of a leader, the same measures as a team's successor selection. */
export function MeritCells({ member }: { readonly member: OrchestratorSelectionMember }): ReactElement {
  const { t } = useTranslation();
  const percent = ratePercent(member);
  const density = densityText(member);
  return (
    <>
      <td className={`py-2 pr-3 font-mono tabular-nums ${MUTED}`}>
        {t('organizationGovernance.members.workValue', { accepted: member.acceptedCount, high: member.highDifficultyAcceptedCount })}
      </td>
      <td className={`py-2 pr-3 font-mono tabular-nums ${MUTED}`}>
        {percent === null
          ? t('organizationGovernance.members.rateNone')
          : t('organizationGovernance.members.rateValue', { accepted: member.acceptedWeight, assigned: member.assignedWeight, percent })}
      </td>
      <td className={`py-2 pr-3 font-mono tabular-nums ${MUTED}`}>
        {density === null ? t('organizationGovernance.members.densityNone') : t('organizationGovernance.members.densityValue', { value: density })}
      </td>
    </>
  );
}

function RoleCell(props: {
  readonly member: OrchestratorSelectionMember;
  readonly verifierId: string | null;
  readonly policy: SuccessorPolicy | null;
}): ReactElement {
  const { t } = useTranslation();
  const { member } = props;
  const lines = memberRoleKeys(memberRole(member, props.verifierId)).map((key) => t(key));
  const reason = member.candidacy === null && member.eligibility === 'ELIGIBLE' ? disqualifiedText(t, member.disqualifiedReason, props.policy) : null;
  const result = memberResultText(t, member);
  return (
    <td data-testid={`role-${member.leader.participationId}`} className="py-2 space-y-0.5">
      {lines.map((line, index) => (
        <p key={line} className={index === 0 ? 'text-[var(--foreground)]' : `text-[11px] ${MUTED}`}>{line}</p>
      ))}
      {reason !== null ? <p className={`text-[11px] ${MUTED}`}>{reason}</p> : null}
      {result !== null ? <p className="font-medium text-[var(--foreground)]">{result}</p> : null}
    </td>
  );
}

function Members({ selection, policy, nameOf }: { readonly selection: OrchestratorSelection; readonly policy: SuccessorPolicy | null; readonly nameOf: ParticipantNamer }): ReactElement {
  const { t } = useTranslation();
  const verifierId = selection.verifier?.participationId ?? null;
  return (
    <section aria-label={t('orchestratorGovernance.selection.members.title')} className={`${TW_CARD} p-5 space-y-3`}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('orchestratorGovernance.selection.members.title')}</h3>
        {policy !== null ? (
          <p className="text-xs text-[var(--foreground)] leading-relaxed">{t('organizationGovernance.members.rule', { ...policy })}</p>
        ) : null}
        <p className={`text-[11px] leading-relaxed ${MUTED}`}>{t('orchestratorGovernance.selection.members.hint')}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className={`text-left text-[11px] ${MUTED}`}>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('orchestratorGovernance.selection.members.leader')}</th>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.members.work')}</th>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.members.rate')}</th>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.members.density')}</th>
              <th scope="col" className="pb-1.5 font-medium">{t('orchestratorGovernance.selection.members.role')}</th>
            </tr>
          </thead>
          <tbody>
            {selection.members.map((member) => (
              <tr key={member.leader.participationId} className="border-t border-[var(--card-border)] align-top">
                <th scope="row" className="py-2 pr-3 text-left font-medium text-[var(--foreground)]">
                  <div>{member.leader.displayName ?? nameOf(member.leader.participationId, member.leader.profileId)}</div>
                  <div className={`text-[11px] font-normal ${MUTED}`}>
                    {member.teamName === null ? t('orchestratorGovernance.vote.affiliationUnnamed') : t('orchestratorGovernance.vote.affiliation', { team: member.teamName })}
                  </div>
                </th>
                <MeritCells member={member} />
                <RoleCell member={member} verifierId={verifierId} policy={policy} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** A round's result and whether it counts as failed (a round that did not run never looks calm). */
function Outcome({ selection, nameOf }: { readonly selection: OrchestratorSelection; readonly nameOf: ParticipantNamer }): ReactElement | null {
  const { t } = useTranslation();
  const chosen = selection.selected;
  const text = selectionOutcomeText(t, selection, chosen === null ? '' : (chosen.displayName ?? nameOf(chosen.participationId, chosen.profileId)));
  if (text === null) return null;
  const notRun = selection.voidReason === 'NOT_RUN';
  return (
    <div data-testid="orchestrator-selection-outcome" className={`px-3.5 py-3 rounded-xl text-xs leading-relaxed ${notRun ? 'border border-[var(--warning)]/30 bg-[var(--warning-soft)]' : 'bg-[var(--secondary)]'}`}>
      <p className="font-semibold text-[var(--foreground)]">{text}</p>
      {selection.countsAsFailedRound !== null ? (
        <p className={MUTED}>{selection.countsAsFailedRound ? t('orchestratorGovernance.selection.failed') : t('orchestratorGovernance.selection.notFailed')}</p>
      ) : null}
    </div>
  );
}

/**
 * One round of choosing the next Orchestrator: round, phase and deadlines, the verifier (chosen after the
 * statements), each leader's role in plain words, the statements with per-criterion judgments, the agent
 * turns, and the result.
 */
export function OrchestratorSelectionDetail(props: {
  readonly selection: OrchestratorSelection;
  readonly policy: OrchestratorPolicy | null;
  readonly failedRounds: number | null;
  readonly nameOf: ParticipantNamer;
  readonly onBack: (() => void) | null;
}): ReactElement {
  const { t } = useTranslation();
  const { selection, nameOf, policy } = props;
  const title = t('orchestratorGovernance.selection.title', { round: selection.round });
  const { verifier } = selection;
  return (
    <div className="space-y-4">
      <section aria-label={title} data-testid="orchestrator-selection" className={`${TW_CARD} p-5 space-y-3`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">{title}</h3>
            <SelectionTiming selection={selection} />
          </div>
          <span className={`px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] ${MUTED}`}>
            {selection.state === 'OPEN' ? t(`orchestratorGovernance.selection.phase.${selection.phase}`) : t('organizationGovernance.selection.stateClosed')}
          </span>
        </div>
        <p className="text-xs text-[var(--foreground)]">
          {verifier === null
            ? t('orchestratorGovernance.selection.verifierLater')
            : t('orchestratorGovernance.selection.verifier', { name: verifier.displayName ?? nameOf(verifier.participationId, verifier.profileId) })}
        </p>
        {props.failedRounds !== null && policy !== null ? (
          <p className={`text-[11px] ${MUTED}`}>
            {t('orchestratorGovernance.selection.failedRounds', { count: props.failedRounds, limit: policy.failedRoundsBeforeOwner })}
          </p>
        ) : null}
        <Outcome selection={selection} nameOf={nameOf} />
      </section>
      <Members selection={selection} policy={policy?.successorPolicy ?? null} nameOf={nameOf} />
      <SelectionStatements statements={selection.statements} stage={judgingStage(selection)} nameOf={nameOf} />
      <SelectionTurns turns={selection.turns} statements={selection.statements} nameOf={nameOf} />
      {props.onBack !== null ? (
        <button type="button" onClick={props.onBack} className={TW_BTN_SECONDARY}>{t('organizationGovernance.view.back')}</button>
      ) : null}
    </div>
  );
}
