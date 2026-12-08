import type { TFunction } from 'i18next';
import type { NativeTeamLeadershipBasis } from '../../../api/nativeOrganizationTypes';
import type {
  BallotChoice,
  MotionKind,
  MotionOutcome,
  MotionVoidReason,
  OrganizationMotion,
  OrganizationMotionSummary,
  RosterPosition,
} from '../../../api/organizationGovernanceTypes';
import type { ParticipantNamer } from '../missions/missionPeople';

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

export const CHOICE_KEYS = {
  YES: 'organizationGovernance.choice.YES',
  NO: 'organizationGovernance.choice.NO',
  ABSTAIN: 'organizationGovernance.choice.ABSTAIN',
} as const satisfies Record<BallotChoice, string>;

export const POSITION_KEYS = {
  INCUMBENT: 'organizationGovernance.roster.positionIncumbent',
  NOMINEE: 'organizationGovernance.roster.positionNominee',
  MEMBER: 'organizationGovernance.roster.positionMember',
} as const satisfies Record<RosterPosition, string>;

const OUTCOME_SHORT_KEYS = {
  RECALLED: 'organizationGovernance.history.outcomeRecalled',
  RETAINED: 'organizationGovernance.history.outcomeRetained',
  INVALIDATED: 'organizationGovernance.history.outcomeInvalidated',
  ELECTED: 'organizationGovernance.history.outcomeElected',
  NOT_ELECTED: 'organizationGovernance.history.outcomeNotElected',
  NO_QUORUM: 'organizationGovernance.history.outcomeNoQuorum',
  VOIDED: 'organizationGovernance.history.outcomeVoided',
} as const satisfies Record<MotionOutcome, string>;

const VOID_KEYS = {
  LEADERSHIP_CHANGED: 'organizationGovernance.result.voidLeadershipChanged',
  NOMINEE_LEFT: 'organizationGovernance.result.voidNomineeLeft',
  TEAM_RETIRED: 'organizationGovernance.result.voidTeamRetired',
} as const satisfies Record<MotionVoidReason, string>;

const OUTCOME_KEYS = {
  RECALLED: 'organizationGovernance.result.recalled',
  RETAINED: 'organizationGovernance.result.retained',
  INVALIDATED: 'organizationGovernance.result.invalidated',
  ELECTED: 'organizationGovernance.result.elected',
  NOT_ELECTED: 'organizationGovernance.result.notElected',
  NO_QUORUM: 'organizationGovernance.result.noQuorum',
} as const satisfies Record<Exclude<MotionOutcome, 'VOIDED'>, string>;

/** The person a motion is about: the leader under recall, or the nominee. */
export function motionSubjectName(motion: OrganizationMotion, nameOf: ParticipantNamer): string {
  if (motion.kind === 'RECALL') {
    return motion.incumbentParticipationId === null ? '' : nameOf(motion.incumbentParticipationId, motion.incumbentProfileId);
  }
  return motion.nomineeParticipationId === null ? '' : nameOf(motion.nomineeParticipationId, motion.nomineeProfileId);
}

/** One sentence saying how a closed motion ended, or null while it is open. */
export function motionOutcomeSentence(t: TFunction, motion: OrganizationMotion, nameOf: ParticipantNamer): string | null {
  const { outcome } = motion;
  if (outcome === null) return null;
  if (outcome === 'VOIDED') {
    return motion.voidReason === null ? t(OUTCOME_SHORT_KEYS.VOIDED) : t(VOID_KEYS[motion.voidReason]);
  }
  return t(OUTCOME_KEYS[outcome], { name: motionSubjectName(motion, nameOf) });
}

/** One-line outcome of a motion in the history list. */
export function motionHistoryLine(t: TFunction, summary: OrganizationMotionSummary): string {
  if (summary.outcome === null) return t('organizationGovernance.history.inProgress');
  if (summary.outcome === 'VOIDED' && summary.voidReason !== null) return t(VOID_KEYS[summary.voidReason]);
  return t(OUTCOME_SHORT_KEYS[summary.outcome]);
}
