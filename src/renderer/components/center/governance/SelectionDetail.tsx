import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { SuccessorPolicy, SuccessorSelection, SuccessorSelectionMember } from '../../../api/organizationSuccessionTypes';
import { TW_BTN_SECONDARY, TW_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import type { ParticipantNamer } from '../missions/missionPeople';
import { judgingStage, type SelectionView } from './governanceView';
import { SelectionStatements } from './SelectionStatements';
import { SelectionTurns } from './SelectionTurns';
import { densityText, memberVerdict, ratePercent, selectedBy, selectionResult } from './successionRules';
import { SELECTED_BY_KEYS, SELECTION_OUTCOME_KEYS, memberVerdictKey } from './successionText';

type SelectionTimes = Pick<SuccessorSelection, 'openedAtMs' | 'statementsDeadlineMs' | 'verificationStartedAtMs' | 'verificationDeadlineMs' | 'closedAtMs'>;

/** When a selection opened, its two deadlines, when verification began and when it closed. */
export function SelectionTiming({ selection }: { readonly selection: SelectionTimes }): ReactElement {
  const { t } = useTranslation();
  const parts = [
    t('organizationGovernance.selection.openedAt', { time: formatDateTime(selection.openedAtMs) }),
    t('organizationGovernance.selection.statementsDeadline', { time: formatDateTime(selection.statementsDeadlineMs) }),
  ];
  if (selection.verificationStartedAtMs !== null) {
    parts.push(t('organizationGovernance.selection.verificationStarted', { time: formatDateTime(selection.verificationStartedAtMs) }));
  }
  parts.push(t('organizationGovernance.selection.verificationDeadline', { time: formatDateTime(selection.verificationDeadlineMs) }));
  if (selection.closedAtMs !== null) parts.push(t('organizationGovernance.selection.closedAt', { time: formatDateTime(selection.closedAtMs) }));
  return <p className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">{parts.join(' · ')}</p>;
}

function SelectionOutcome({ view }: { readonly view: SelectionView }): ReactElement | null {
  const { t } = useTranslation();
  const { selection } = view;
  const result = selectionResult(selection);
  if (result === null) return null;
  const name = selection.selected === null ? '' : view.nameOf(selection.selected.participationId, selection.selected.profileId);
  return (
    <p data-testid="selection-outcome" className="px-3.5 py-3 rounded-xl bg-[var(--secondary)] text-xs font-semibold text-[var(--foreground)] leading-relaxed">
      {result === 'SELECTED' ? t(SELECTED_BY_KEYS[selectedBy(selection)], { name }) : t(SELECTION_OUTCOME_KEYS[result])}
    </p>
  );
}

function MemberRow(props: {
  readonly member: SuccessorSelectionMember;
  readonly nameOf: ParticipantNamer;
  readonly policy: SuccessorPolicy | null;
}): ReactElement {
  const { member, nameOf } = props;
  const { t } = useTranslation();
  const percent = ratePercent(member);
  const density = densityText(member);
  const verdict = memberVerdict(member);
  const verdictText =
    props.policy !== null
      ? t(memberVerdictKey(verdict), { ...props.policy })
      : verdict.kind === 'disqualified' && verdict.reason !== 'EXCLUDED_INCUMBENT' && verdict.reason !== 'NOT_EVALUABLE'
        ? t('organizationGovernance.members.verdict.NOT_QUALIFIED')
        : t(memberVerdictKey(verdict));
  return (
    <tr data-testid={`selection-member-${member.participationId}`} className="border-t border-[var(--card-border)] align-top">
      <th scope="row" className="py-2 pr-3 text-left font-medium text-[var(--foreground)]">{nameOf(member.participationId, member.profileId)}</th>
      <td className="py-2 pr-3 font-mono tabular-nums text-[var(--muted-foreground)]">
        {t('organizationGovernance.members.workValue', { accepted: member.acceptedCount, high: member.highDifficultyAcceptedCount })}
      </td>
      <td className="py-2 pr-3 font-mono tabular-nums text-[var(--muted-foreground)]">
        {percent === null
          ? t('organizationGovernance.members.rateNone')
          : t('organizationGovernance.members.rateValue', { accepted: member.acceptedWeight, assigned: member.assignedWeight, percent })}
      </td>
      <td className="py-2 pr-3 font-mono tabular-nums text-[var(--muted-foreground)]">
        {density === null ? t('organizationGovernance.members.densityNone') : t('organizationGovernance.members.densityValue', { value: density })}
      </td>
      <td className="py-2 text-[var(--foreground)]">{verdictText}</td>
    </tr>
  );
}

function SelectionMembers({ view }: { readonly view: SelectionView }): ReactElement {
  const { t } = useTranslation();
  return (
    <section aria-label={t('organizationGovernance.members.title')} className={`${TW_CARD} p-5 space-y-3`}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationGovernance.members.title')}</h3>
        {view.policy !== null ? (
          <p data-testid="qualification-rule" className="text-xs text-[var(--foreground)] leading-relaxed">
            {t('organizationGovernance.members.rule', { ...view.policy })}
          </p>
        ) : null}
        <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t('organizationGovernance.members.hint')}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[11px] text-[var(--muted-foreground)]">
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.members.member')}</th>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.members.work')}</th>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.members.rate')}</th>
              <th scope="col" className="pb-1.5 pr-3 font-medium">{t('organizationGovernance.members.density')}</th>
              <th scope="col" className="pb-1.5 font-medium">{t('organizationGovernance.members.result')}</th>
            </tr>
          </thead>
          <tbody>
            {view.selection.members.map((member) => <MemberRow key={member.participationId} member={member} nameOf={view.nameOf} policy={view.policy} />)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** One successor selection: timing, verifier, outcome, who could stand, the statements and judgments, and the agent tasks. */
export function SelectionDetail({ view, onBack }: { readonly view: SelectionView; readonly onBack: (() => void) | null }): ReactElement {
  const { t } = useTranslation();
  const { selection, nameOf } = view;
  const title = t('organizationGovernance.selection.title', { round: selection.round });
  return (
    <div className="space-y-4">
      <section aria-label={title} className={`${TW_CARD} p-5 space-y-3`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">{title}</h3>
            <SelectionTiming selection={selection} />
          </div>
          <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)]">
            {t(selection.state === 'OPEN' ? 'organizationGovernance.selection.stateOpen' : 'organizationGovernance.selection.stateClosed')}
          </span>
        </div>
        <p className="text-xs text-[var(--foreground)]">
          {t('organizationGovernance.selection.verifier', { name: nameOf(selection.verifier.participationId, selection.verifier.profileId) })}
        </p>
        {selection.excluded !== null ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">
            {t('organizationGovernance.selection.excluded', { name: nameOf(selection.excluded.participationId, selection.excluded.profileId) })}
          </p>
        ) : null}
        <SelectionOutcome view={view} />
      </section>
      <SelectionMembers view={view} />
      <SelectionStatements statements={selection.statements} stage={judgingStage(selection)} nameOf={nameOf} />
      <SelectionTurns turns={selection.turns} statements={selection.statements} nameOf={nameOf} />
      {onBack !== null ? (
        <button type="button" onClick={onBack} className={TW_BTN_SECONDARY}>{t('organizationGovernance.view.back')}</button>
      ) : null}
    </div>
  );
}
