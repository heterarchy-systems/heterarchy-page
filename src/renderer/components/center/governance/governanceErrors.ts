import type { TFunction } from 'i18next';
import {
  organizationGovernanceFailureCode,
  type OrganizationGovernanceFailureCode,
} from '../../../api/organizationGovernanceWire';
import { describeOrganizationError } from '../organizationLedgerUi';

const GOVERNANCE_FAILURE_KEYS = {
  INVALID_INPUT: 'organizationGovernance.errors.INVALID_INPUT',
  ORGANIZATION_NOT_FOUND: 'organizationGovernance.errors.ORGANIZATION_NOT_FOUND',
  NOT_FOUND: 'organizationGovernance.errors.NOT_FOUND',
  MOTION_NOT_FOUND: 'organizationGovernance.errors.MOTION_NOT_FOUND',
  REQUEST_ID_REUSED: 'organizationGovernance.errors.REQUEST_ID_REUSED',
  IDENTITY_CONFLICT: 'organizationGovernance.errors.IDENTITY_CONFLICT',
  ORGANIZATION_NOT_ACTIVE: 'organizationGovernance.errors.ORGANIZATION_NOT_ACTIVE',
  TEAM_NOT_ACTIVE: 'organizationGovernance.errors.TEAM_NOT_ACTIVE',
  STALE_LEADERSHIP_REVISION: 'organizationGovernance.errors.STALE_LEADERSHIP_REVISION',
  MOTION_ALREADY_OPEN: 'organizationGovernance.errors.MOTION_ALREADY_OPEN',
  MOTION_NOT_OPEN: 'organizationGovernance.errors.MOTION_NOT_OPEN',
  RECALL_NOT_APPLICABLE: 'organizationGovernance.errors.RECALL_NOT_APPLICABLE',
  RECALL_LOCKED_OUT: 'organizationGovernance.errors.RECALL_LOCKED_OUT',
  ELECTORATE_INSUFFICIENT: 'organizationGovernance.errors.ELECTORATE_INSUFFICIENT',
  VOTER_NOT_IN_ELECTORATE: 'organizationGovernance.errors.VOTER_NOT_IN_ELECTORATE',
  VOTER_NOT_JOINED: 'organizationGovernance.errors.VOTER_NOT_JOINED',
  BALLOT_ALREADY_RECORDED: 'organizationGovernance.errors.BALLOT_ALREADY_RECORDED',
  MOTION_DEADLINE_PASSED: 'organizationGovernance.errors.MOTION_DEADLINE_PASSED',
  MOTION_DEADLINE_NOT_REACHED: 'organizationGovernance.errors.MOTION_DEADLINE_NOT_REACHED',
  SELECTION_NOT_FOUND: 'organizationGovernance.errors.SELECTION_NOT_FOUND',
  OWNER_DECISION_NOT_FOUND: 'organizationGovernance.errors.OWNER_DECISION_NOT_FOUND',
  OWNER_DECISION_NOT_OPEN: 'organizationGovernance.errors.OWNER_DECISION_NOT_OPEN',
  OWNER_DECISION_NOT_RESOLVABLE: 'organizationGovernance.errors.OWNER_DECISION_NOT_RESOLVABLE',
  COMMITTED_BUT_UNCONFIRMED: 'organizationGovernance.errors.COMMITTED_BUT_UNCONFIRMED',
} as const satisfies Record<OrganizationGovernanceFailureCode, string>;

/** User-facing message for a governance failure: specific per contract code, else the organization fallback. */
export function describeGovernanceError(t: TFunction, error: unknown): string {
  const code = organizationGovernanceFailureCode(error);
  if (code !== null) return t(GOVERNANCE_FAILURE_KEYS[code]);
  return describeOrganizationError(t, error);
}

/** The same, for the successor selection and owner-decision actions, which are not votes. */
export function describeSuccessionError(t: TFunction, error: unknown): string {
  const code = organizationGovernanceFailureCode(error);
  if (code === 'ORGANIZATION_NOT_ACTIVE') return t('organizationGovernance.errors.successionOrganizationNotActive');
  if (code === 'TEAM_NOT_ACTIVE') return t('organizationGovernance.errors.successionTeamNotActive');
  return describeGovernanceError(t, error);
}
