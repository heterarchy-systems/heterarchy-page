import type { SuccessorPolicy, SuccessorSelection } from '../../../api/organizationSuccessionTypes';
import type { ParticipantNamer } from '../missions/missionPeople';

/** Everything a selection section needs, resolved once by the panel. */
export interface SelectionView {
  readonly selection: SuccessorSelection;
  readonly nameOf: ParticipantNamer;
  /** The server's qualification thresholds, for the words that explain a member's standing; null on 1-read Inbox expansion. */
  readonly policy: SuccessorPolicy | null;
}

/** Where a selection is, for what an unjudged statement means. */
export type JudgingStage = 'open' | 'voided' | 'closed';

export function judgingStage(selection: { readonly state: 'OPEN' | 'CLOSED'; readonly outcome: string | null }): JudgingStage {
  if (selection.state === 'OPEN') return 'open';
  return selection.outcome === 'VOIDED' ? 'voided' : 'closed';
}

/** The element id of an owner decision card, so a vote record can bring it into view. */
export function ownerDecisionElementId(decisionId: string): string {
  return `owner-decision-${decisionId}`;
}
