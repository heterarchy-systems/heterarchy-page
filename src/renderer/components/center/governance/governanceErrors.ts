import type { TFunction } from 'i18next';
import { GatewayHttpError } from '../../../api/gatewayErrors';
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
  RECALL_NOT_APPLICABLE: 'organizationGovernance.errors.RECALL_NOT_APPLICABLE',
  RECALL_LOCKED_OUT: 'organizationGovernance.errors.RECALL_LOCKED_OUT',
  ELECTORATE_INSUFFICIENT: 'organizationGovernance.errors.ELECTORATE_INSUFFICIENT',
  RECALL_REVIEW_OPEN: 'organizationGovernance.errors.RECALL_REVIEW_OPEN',
  SELECTION_NOT_FOUND: 'organizationGovernance.errors.SELECTION_NOT_FOUND',
  OWNER_DECISION_NOT_FOUND: 'organizationGovernance.errors.OWNER_DECISION_NOT_FOUND',
  OWNER_DECISION_NOT_OPEN: 'organizationGovernance.errors.OWNER_DECISION_NOT_OPEN',
  OWNER_DECISION_NOT_RESOLVABLE: 'organizationGovernance.errors.OWNER_DECISION_NOT_RESOLVABLE',
  STALE_SEAT_REVISION: 'organizationGovernance.errors.STALE_SEAT_REVISION',
  NO_TEAM_LEADER: 'organizationGovernance.errors.NO_TEAM_LEADER',
  REPLACEMENT_PENDING: 'organizationGovernance.errors.REPLACEMENT_PENDING',
  ORCHESTRATOR_GOVERNANCE_OPEN: 'organizationGovernance.errors.ORCHESTRATOR_GOVERNANCE_OPEN',
  NOT_A_LISTED_CANDIDATE: 'organizationGovernance.errors.NOT_A_LISTED_CANDIDATE',
  STALE_OPTION: 'organizationGovernance.errors.STALE_OPTION',
  COMMITTED_BUT_UNCONFIRMED: 'organizationGovernance.errors.COMMITTED_BUT_UNCONFIRMED',
} as const satisfies Record<OrganizationGovernanceFailureCode, string>;

/** User-facing message for a governance failure: specific per contract code, else the organization fallback. */
export function describeGovernanceError(t: TFunction, error: unknown): string {
  const code = organizationGovernanceFailureCode(error);
  if (code !== null) return t(GOVERNANCE_FAILURE_KEYS[code]);
  return describeOrganizationError(t, error);
}

/** A read failure of a governance view, as the notice above it says it. */
export function describeGovernanceLoadFailure(t: TFunction, error: unknown): string {
  return t('organizationGovernance.view.loadFailed', { reason: describeGovernanceError(t, error) });
}

/**
 * The same for the Orchestrator section. A route this server does not serve answers 404 without a contract
 * code (wire slice 6, Amendment 2.5); that gets its own text, scoped to this section, so team governance reads
 * as unaffected.
 */
export function describeOrchestratorLoadFailure(t: TFunction, error: unknown): string {
  if (error instanceof GatewayHttpError && error.status === 404 && organizationGovernanceFailureCode(error) === null) {
    return t('orchestratorGovernance.section.notServed');
  }
  return describeGovernanceLoadFailure(t, error);
}

/** The same, for running due steps and answering owner decisions, which are not the owner's vote request. */
export function describeSuccessionError(t: TFunction, error: unknown): string {
  const code = organizationGovernanceFailureCode(error);
  if (code === 'ORGANIZATION_NOT_ACTIVE') return t('organizationGovernance.errors.successionOrganizationNotActive');
  if (code === 'TEAM_NOT_ACTIVE') return t('organizationGovernance.errors.successionTeamNotActive');
  return describeGovernanceError(t, error);
}
