import type { TFunction } from 'i18next';
import type { NativeTeamLeadershipBasis } from '../../../api/nativeOrganizationTypes';
import type {
  GovernanceAdvanceDecided,
  GovernanceAdvanceOpened,
  GovernanceAdvanceResult,
  MotionKind,
  MotionOutcome,
  MotionVoidReason,
  OrganizationMotionSummary,
} from '../../../api/organizationGovernanceTypes';

export const BASIS_KEYS = {
  CREATED: 'organization.leadership.basisCreated',
  MERIT_SELECTED: 'organization.leadership.basisMeritSelected',
  RECALLED: 'organization.leadership.basisRecalled',
  SUCCESSOR: 'organization.leadership.basisSuccessor',
  VACATED: 'organization.leadership.basisVacated',
} as const satisfies Record<NativeTeamLeadershipBasis, string>;

export const KIND_KEYS = {
  RECALL: 'organizationGovernance.history.kindRecall',
  SUCCESSOR_ELECTION: 'organizationGovernance.history.kindElection',
} as const satisfies Record<MotionKind, string>;

const OUTCOME_SHORT_KEYS = {
  RECALLED: 'organizationGovernance.history.outcomeRecalled',
  RETAINED: 'organizationGovernance.history.outcomeRetained',
  INVALIDATED: 'organizationGovernance.history.outcomeInvalidated',
  ELECTED: 'organizationGovernance.history.outcomeElected',
  NOT_ELECTED: 'organizationGovernance.history.outcomeNotElected',
  NO_QUORUM: 'organizationGovernance.history.outcomeNoQuorum',
  VOIDED: 'organizationGovernance.history.outcomeVoided',
} as const satisfies Record<MotionOutcome, string>;

/** Why a motion was voided, in a sentence (NOT_RUN: nobody could be run, so it is tried again). */
export const VOID_KEYS = {
  LEADERSHIP_CHANGED: 'organizationGovernance.result.voidLeadershipChanged',
  NOMINEE_LEFT: 'organizationGovernance.result.voidNomineeLeft',
  TEAM_RETIRED: 'organizationGovernance.result.voidTeamRetired',
  NOT_RUN: 'organizationGovernance.result.voidNotRun',
} as const satisfies Record<MotionVoidReason, string>;

/** One-line outcome of a motion in the history list. */
export function motionHistoryLine(t: TFunction, summary: OrganizationMotionSummary): string {
  if (summary.outcome === null) return t('organizationGovernance.history.inProgress');
  if (summary.outcome === 'VOIDED' && summary.voidReason !== null) return t(VOID_KEYS[summary.voidReason]);
  return t(OUTCOME_SHORT_KEYS[summary.outcome]);
}

const OPENED_KEYS = {
  RECALL: 'organizationGovernance.advance.opened.RECALL',
  SUCCESSOR_SELECTION: 'organizationGovernance.advance.opened.SUCCESSOR_SELECTION',
  OWNER_DECISION: 'organizationGovernance.advance.opened.OWNER_DECISION',
} as const satisfies Record<GovernanceAdvanceOpened['kind'], string>;

const RECALL_DECIDED_KEYS = {
  RECALLED: 'organizationGovernance.advance.decided.RECALL.RECALLED',
  RETAINED: 'organizationGovernance.advance.decided.RECALL.RETAINED',
  VOIDED: 'organizationGovernance.advance.decided.RECALL.VOIDED',
  INVALIDATED: 'organizationGovernance.advance.decided.RECALL.INVALIDATED',
} as const satisfies Record<Extract<GovernanceAdvanceDecided, { kind: 'RECALL' }>['outcome'], string>;

const SELECTION_DECIDED_KEYS = {
  SELECTED: 'organizationGovernance.advance.decided.SUCCESSOR_SELECTION.SELECTED',
  NOT_SELECTED: 'organizationGovernance.advance.decided.SUCCESSOR_SELECTION.NOT_SELECTED',
  VOIDED: 'organizationGovernance.advance.decided.SUCCESSOR_SELECTION.VOIDED',
} as const;

function decidedText(t: TFunction, decided: GovernanceAdvanceDecided): string {
  switch (decided.kind) {
    case 'RECALL':
      return t(RECALL_DECIDED_KEYS[decided.outcome]);
    case 'SUCCESSOR_SELECTION':
      return t(SELECTION_DECIDED_KEYS[decided.outcome]);
  }
}

/** One line saying what an advance did; it never claims more than the server reported. */
export function advanceSummary(t: TFunction, result: GovernanceAdvanceResult): string {
  const parts: string[] = [];
  if (result.leaderReleased) parts.push(t('organizationGovernance.advance.leaderReleased'));
  if (result.opened !== null) parts.push(t(OPENED_KEYS[result.opened.kind]));
  if (result.launchedTurnIds.length > 0) parts.push(t('organizationGovernance.advance.launched', { count: result.launchedTurnIds.length }));
  if (result.skippedTurnIds.length > 0) parts.push(t('organizationGovernance.advance.skipped', { count: result.skippedTurnIds.length }));
  if (result.decided !== null) parts.push(decidedText(t, result.decided));
  return parts.length === 0 ? t('organizationGovernance.advance.nothing') : parts.join(' · ');
}
