import type { TFunction } from 'i18next';
import {
  organizationMissionFailureCode,
  type OrganizationMissionFailureCode,
} from '../../../api/organizationMissionWire';
import { describeOrganizationError } from '../organizationLedgerUi';

const MISSION_FAILURE_KEYS = {
  INVALID_INPUT: 'organizationMission.errors.INVALID_INPUT',
  INVALID_PLAN: 'organizationMission.errors.INVALID_PLAN',
  ORGANIZATION_NOT_FOUND: 'organizationMission.errors.ORGANIZATION_NOT_FOUND',
  NOT_FOUND: 'organizationMission.errors.NOT_FOUND',
  MISSION_NOT_FOUND: 'organizationMission.errors.MISSION_NOT_FOUND',
  OBLIGATION_NOT_FOUND: 'organizationMission.errors.OBLIGATION_NOT_FOUND',
  SUBMISSION_NOT_FOUND: 'organizationMission.errors.SUBMISSION_NOT_FOUND',
  REQUEST_ID_REUSED: 'organizationMission.errors.REQUEST_ID_REUSED',
  IDENTITY_CONFLICT: 'organizationMission.errors.IDENTITY_CONFLICT',
  ORGANIZATION_SCOPE_CONFLICT: 'organizationMission.errors.ORGANIZATION_SCOPE_CONFLICT',
  ORGANIZATION_NOT_ACTIVE: 'organizationMission.errors.ORGANIZATION_NOT_ACTIVE',
  TEAM_NOT_ACTIVE: 'organizationMission.errors.TEAM_NOT_ACTIVE',
  MISSION_ALREADY_OPEN: 'organizationMission.errors.MISSION_ALREADY_OPEN',
  MISSION_NOT_OPEN: 'organizationMission.errors.MISSION_NOT_OPEN',
  PLAN_CONFLICT: 'organizationMission.errors.PLAN_CONFLICT',
  STALE_PLAN_REVISION: 'organizationMission.errors.STALE_PLAN_REVISION',
  PLAN_ALREADY_STARTED: 'organizationMission.errors.PLAN_ALREADY_STARTED',
  PLAN_NOT_STARTED: 'organizationMission.errors.PLAN_NOT_STARTED',
  PLAN_TIMELINE_INVALID: 'organizationMission.errors.PLAN_TIMELINE_INVALID',
  PLAN_START_OUTSIDE_WINDOW: 'organizationMission.errors.PLAN_START_OUTSIDE_WINDOW',
  ASSIGNEE_NOT_JOINED: 'organizationMission.errors.ASSIGNEE_NOT_JOINED',
  NOT_A_CANDIDATE: 'organizationMission.errors.NOT_A_CANDIDATE',
  INITIAL_MERIT_NOT_APPLICABLE: 'organizationMission.errors.INITIAL_MERIT_NOT_APPLICABLE',
  LATE_SUBMISSION_NOT_ACCEPTABLE: 'organizationMission.errors.LATE_SUBMISSION_NOT_ACCEPTABLE',
  VERDICT_BEFORE_CUTOFF: 'organizationMission.errors.VERDICT_BEFORE_CUTOFF',
  VERIFIER_IS_ASSIGNEE: 'organizationMission.errors.VERIFIER_IS_ASSIGNEE',
  VERIFIER_NOT_ELIGIBLE: 'organizationMission.errors.VERIFIER_NOT_ELIGIBLE',
  STALE_VERDICT_SEQUENCE: 'organizationMission.errors.STALE_VERDICT_SEQUENCE',
  DAG_RUN_REFERENCE_INVALID: 'organizationMission.errors.DAG_RUN_REFERENCE_INVALID',
  MISSION_RECORD_LIMIT_REACHED: 'organizationMission.errors.MISSION_RECORD_LIMIT_REACHED',
  CHECKPOINT_NOT_REACHED: 'organizationMission.errors.CHECKPOINT_NOT_REACHED',
  STALE_FACT_REVISION: 'organizationMission.errors.STALE_FACT_REVISION',
  STALE_LEADERSHIP_REVISION: 'organizationMission.errors.STALE_LEADERSHIP_REVISION',
  REVALIDATION_SET_MISMATCH: 'organizationMission.errors.REVALIDATION_SET_MISMATCH',
  COMMITTED_BUT_UNCONFIRMED: 'organizationMission.errors.COMMITTED_BUT_UNCONFIRMED',
} as const satisfies Record<OrganizationMissionFailureCode, string>;

/** User-facing message for a mission failure: specific per contract code, else the organization fallback. */
export function describeMissionError(t: TFunction, error: unknown): string {
  const code = organizationMissionFailureCode(error);
  if (code !== null) return t(MISSION_FAILURE_KEYS[code]);
  return describeOrganizationError(t, error);
}

export function isCommittedButUnconfirmed(error: unknown): boolean {
  return organizationMissionFailureCode(error) === 'COMMITTED_BUT_UNCONFIRMED';
}
