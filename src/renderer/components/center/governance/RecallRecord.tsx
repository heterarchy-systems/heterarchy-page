import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrganizationMotion, OrganizationTeamGovernance } from '../../../api/organizationGovernanceTypes';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import type { ParticipantNamer } from '../missions/missionPeople';
import { recallFollowUps } from './governanceRules';
import { ownerDecisionElementId } from './governanceView';
import { recallVoteModel } from './recallVoteModel';
import { VoteRecord } from './VoteRecord';
import type { VoteFollowUp } from './voteRecordModel';

export interface RecallRecordProps {
  readonly motion: OrganizationMotion;
  readonly state: OrganizationTeamGovernance;
  readonly nameOf: ParticipantNamer;
  readonly nowMs: number;
  readonly onViewSelection: (selectionId: string) => void;
  /** Leaves a closed recall the operator chose to view; null for the open one. */
  readonly onBack: (() => void) | null;
}

/** Brings the owner decision card on this screen into view and focus. */
function showDecision(decisionId: string): void {
  document.getElementById(ownerDecisionElementId(decisionId))?.focus();
}

/** One team recall shown as the shared vote record, with links to what followed it. */
export function RecallRecord(props: RecallRecordProps): ReactElement {
  const { t } = useTranslation();
  const { motion } = props;
  const followUps = recallFollowUps(motion, props.state).map((item): VoteFollowUp => {
    if (item.kind === 'selection') {
      return {
        key: item.selectionId,
        label: t('organizationGovernance.recall.followSelection', { round: item.round }),
        onOpen: () => { props.onViewSelection(item.selectionId); },
      };
    }
    return { key: item.decisionId, label: t('organizationGovernance.recall.followDecision'), onOpen: () => { showDecision(item.decisionId); } };
  });
  return (
    <div className="space-y-4">
      <VoteRecord {...recallVoteModel(t, motion, props.nameOf)} followUps={followUps} nowMs={props.nowMs} />
      {props.onBack !== null ? (
        <button type="button" onClick={props.onBack} className={TW_BTN_SECONDARY}>{t('organizationGovernance.view.back')}</button>
      ) : null}
    </div>
  );
}
