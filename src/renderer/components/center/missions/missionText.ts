import type { TFunction } from 'i18next';
import type {
  HoldReason,
  MissionDisposition,
  OrganizationMissionSummary,
  PerformanceState,
} from '../../../api/organizationMissionTypes';
import type { ParticipantNamer } from './missionPeople';

/** One-line outcome of a mission in the history list. */
export function missionOutcomeLine(t: TFunction, summary: OrganizationMissionSummary): string {
  if (summary.state === 'OPEN') return t('organizationMission.history.outcomeOpen');
  if (summary.closeReason === 'ABANDONED_BEFORE_START') return t('organizationMission.history.outcomeAbandoned');
  if (summary.closeReason === 'TEAM_RETIRED') return t('organizationMission.history.outcomeTeamRetired');
  if (summary.closeReason === 'PLAN_REPLANNED') return t('organizationMission.history.outcomeReplanned');
  if (summary.meritOutcome === 'SELECTED') return t('organizationMission.history.outcomeSelected');
  if (summary.meritOutcome === 'LEADERLESS') return t('organizationMission.history.outcomeLeaderless');
  return t('organizationMission.history.outcomePerformance');
}

/** One-line summary of a recorded decision, for the ordered list under the performance table. */
export function dispositionSummary(t: TFunction, disposition: MissionDisposition, nameOf: ParticipantNamer): string {
  if (disposition.kind === 'PENDING_REVIEW') return t('organizationMission.ledger.summaryPending');
  if (disposition.kind === 'HOLD') return t('organizationMission.ledger.summaryHold');
  if (disposition.kind === 'REPLAN') return t('organizationMission.ledger.summaryReplan');
  if (disposition.selectedParticipationId !== null) {
    return t('organizationMission.ledger.summarySelected', { name: nameOf(disposition.selectedParticipationId) });
  }
  if (disposition.leaderlessReason === 'EXACT_TIE') return t('organizationMission.ledger.summaryTie');
  if (disposition.leaderlessReason === 'NO_ELIGIBLE_CANDIDATE') return t('organizationMission.ledger.summaryNoEligible');
  return t('organizationMission.ledger.summaryPerformance');
}

const HOLD_KEYS = {
  REVALIDATION_REQUIRED: ['organizationMission.decision.holdRevalidation', 'organizationMission.decision.holdRevalidationNext'],
  MISSING_SUBSTANTIVE_WORK_EVIDENCE: ['organizationMission.decision.holdSubstantive', 'organizationMission.decision.holdSubstantiveNext'],
  MISSING_QUALIFICATION_EVIDENCE: ['organizationMission.decision.holdQualification', 'organizationMission.decision.holdQualificationNext'],
  MISSING_PERFORMANCE_EVALUATION: ['organizationMission.decision.holdMissingPerformance', 'organizationMission.decision.holdMissingPerformanceNext'],
  PERFORMANCE_NOT_FINAL: ['organizationMission.decision.holdNotFinal', 'organizationMission.decision.holdNotFinalNext'],
  TOP_CANDIDATE_UNAVAILABLE: ['organizationMission.decision.holdUnavailable', 'organizationMission.decision.holdUnavailableNext'],
  TOP_CANDIDATE_NO_RESPONSE: ['organizationMission.decision.holdNoResponse', 'organizationMission.decision.holdNoResponseNext'],
} as const satisfies Record<HoldReason, readonly [string, string]>;

/** Why a decision is on hold, about whom, and what to do next — in plain language. */
export function holdExplanation(
  t: TFunction,
  reason: HoldReason,
  candidateId: string | null,
  nameOf: ParticipantNamer,
): { readonly problem: string; readonly next: string } {
  const name = candidateId === null ? t('organizationMission.decision.holdSomeone') : nameOf(candidateId);
  const [problemKey, nextKey] = HOLD_KEYS[reason];
  return { problem: t(problemKey, { name }), next: t(nextKey, { name }) };
}

export const PERFORMANCE_STATE_KEYS = {
  NOT_EVALUABLE: 'organizationMission.ledger.stateNotEvaluable',
  PENDING: 'organizationMission.ledger.statePending',
  FINAL: 'organizationMission.ledger.stateFinal',
} as const satisfies Record<PerformanceState, string>;
