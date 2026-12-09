import { GatewayHttpError } from './gatewayErrors';
import { organizationTeamsPath } from './nativeOrganizationWire';
import type { OpenRecallBody } from './organizationGovernanceTypes';
import type { OwnerDecisionKind, OwnerResolution } from './organizationSuccessionTypes';

/**
 * Organization governance failure codes (existing error envelope `code`), slices 3 to 6. `NOT_FOUND` is
 * slice 1's unknown team.
 */
export const ORGANIZATION_GOVERNANCE_FAILURE_CODES = [
  'INVALID_INPUT',
  'ORGANIZATION_NOT_FOUND',
  'NOT_FOUND',
  'MOTION_NOT_FOUND',
  'REQUEST_ID_REUSED',
  'IDENTITY_CONFLICT',
  'ORGANIZATION_NOT_ACTIVE',
  'TEAM_NOT_ACTIVE',
  'STALE_LEADERSHIP_REVISION',
  'MOTION_ALREADY_OPEN',
  'RECALL_NOT_APPLICABLE',
  'RECALL_LOCKED_OUT',
  'ELECTORATE_INSUFFICIENT',
  'RECALL_REVIEW_OPEN',
  'SELECTION_NOT_FOUND',
  'OWNER_DECISION_NOT_FOUND',
  'OWNER_DECISION_NOT_OPEN',
  'OWNER_DECISION_NOT_RESOLVABLE',
  'STALE_SEAT_REVISION',
  'NO_TEAM_LEADER',
  'REPLACEMENT_PENDING',
  'ORCHESTRATOR_GOVERNANCE_OPEN',
  'NOT_A_LISTED_CANDIDATE',
  'STALE_OPTION',
  'COMMITTED_BUT_UNCONFIRMED',
] as const;

export type OrganizationGovernanceFailureCode = (typeof ORGANIZATION_GOVERNANCE_FAILURE_CODES)[number];

/** Returns the governance failure code carried by a gateway error, or null for any other failure. */
export function organizationGovernanceFailureCode(error: unknown): OrganizationGovernanceFailureCode | null {
  if (!(error instanceof GatewayHttpError)) return null;
  return ORGANIZATION_GOVERNANCE_FAILURE_CODES.find((code) => code === error.code) ?? null;
}

/**
 * Codes meaning the team's or the organization's governance moved on while the operator was looking at it: the screen reloads
 * the governance state and says it changed.
 */
const GOVERNANCE_DRIFT_CODES: ReadonlySet<OrganizationGovernanceFailureCode> = new Set([
  'STALE_LEADERSHIP_REVISION',
  'MOTION_ALREADY_OPEN',
  'RECALL_NOT_APPLICABLE',
  'RECALL_LOCKED_OUT',
  'RECALL_REVIEW_OPEN',
  'OWNER_DECISION_NOT_OPEN',
  'STALE_SEAT_REVISION',
  'REPLACEMENT_PENDING',
  'ORCHESTRATOR_GOVERNANCE_OPEN',
  'NOT_A_LISTED_CANDIDATE',
  'STALE_OPTION',
]);

export function isGovernanceDriftFailure(error: unknown): boolean {
  const code = organizationGovernanceFailureCode(error);
  return code !== null && GOVERNANCE_DRIFT_CODES.has(code);
}

export function organizationGovernancePath(organizationId: string, teamId: string): string {
  return `${organizationTeamsPath(organizationId)}/${encodeURIComponent(teamId)}/governance`;
}

export function organizationMotionPath(organizationId: string, teamId: string, motionId: string): string {
  return `${organizationGovernancePath(organizationId, teamId)}/motions/${encodeURIComponent(motionId)}`;
}

export function successorSelectionPath(organizationId: string, teamId: string, selectionId: string): string {
  return `${organizationGovernancePath(organizationId, teamId)}/successor-selections/${encodeURIComponent(selectionId)}`;
}

/** Runs the team's due governance steps (release, signals, recall, selection). */
export function governanceAdvancePath(organizationId: string, teamId: string): string {
  return `${organizationGovernancePath(organizationId, teamId)}/advance`;
}

export function ownerDecisionResolvePath(organizationId: string, teamId: string, decisionId: string): string {
  return `${organizationGovernancePath(organizationId, teamId)}/owner-decisions/${encodeURIComponent(decisionId)}/resolve`;
}

/** The answers the server accepts for each kind of owner decision, in the order they are offered. */
export const OWNER_RESOLUTIONS = {
  SUCCESSOR_SELECTION_STALLED: ['RETRY', 'KEEP_ORCHESTRATOR'],
  VERIFIER_UNAVAILABLE: ['REINSTATE_VERIFIER', 'KEEP_ORCHESTRATOR'],
  RECALL_REVIEW: ['KEEP', 'REPLACE'],
} as const satisfies Record<OwnerDecisionKind, readonly OwnerResolution[]>;

export function resolutionAllowed(kind: OwnerDecisionKind, resolution: OwnerResolution): boolean {
  const allowed: readonly OwnerResolution[] = OWNER_RESOLUTIONS[kind];
  return allowed.includes(resolution);
}

/** The owner's grounds for asking a vote: trimmed, null when blank, at most 1000 characters. */
export const RECALL_GROUNDS_MAX = 1000;

export function normalizeRecallGrounds(grounds: string | null): string | null {
  const text = grounds?.trim() ?? '';
  if (text.length === 0) return null;
  if (text.length > RECALL_GROUNDS_MAX) throw new RangeError(`grounds must be at most ${String(RECALL_GROUNDS_MAX)} characters`);
  return text;
}

function expectedRevision(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError('expectedLeadershipRevision must be an integer of at least 1');
  }
  return value;
}

/** Path and exact body of `recalls/open`: every key of the contract, nothing else. */
export function openRecallRequest(organizationId: string, teamId: string, body: OpenRecallBody): { readonly path: string; readonly body: object } {
  const { requestId, motionId, expectedLeadershipRevision, grounds } = body;
  return {
    path: `${organizationGovernancePath(organizationId, teamId)}/recalls/open`,
    body: { requestId, motionId, expectedLeadershipRevision: expectedRevision(expectedLeadershipRevision), grounds: normalizeRecallGrounds(grounds) },
  };
}
