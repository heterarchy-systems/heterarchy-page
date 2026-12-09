import { GatewayHttpError } from './gatewayErrors';
import { organizationTeamsPath } from './nativeOrganizationWire';
import type { BallotChoice, GovernanceCommand } from './organizationGovernanceTypes';
import type { OwnerDecisionKind, OwnerResolution } from './organizationSuccessionTypes';

/**
 * Organization slice 3 and 4 failure codes (existing error envelope `code`). `NOT_FOUND` is slice 1's
 * unknown team.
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
  'MOTION_NOT_OPEN',
  'RECALL_NOT_APPLICABLE',
  'RECALL_LOCKED_OUT',
  'ELECTORATE_INSUFFICIENT',
  'VOTER_NOT_IN_ELECTORATE',
  'VOTER_NOT_JOINED',
  'BALLOT_ALREADY_RECORDED',
  'MOTION_DEADLINE_PASSED',
  'MOTION_DEADLINE_NOT_REACHED',
  'SELECTION_NOT_FOUND',
  'OWNER_DECISION_NOT_FOUND',
  'OWNER_DECISION_NOT_OPEN',
  'OWNER_DECISION_NOT_RESOLVABLE',
  'COMMITTED_BUT_UNCONFIRMED',
] as const;

export type OrganizationGovernanceFailureCode = (typeof ORGANIZATION_GOVERNANCE_FAILURE_CODES)[number];

/** Returns the slice-3 failure code carried by a gateway error, or null for any other failure. */
export function organizationGovernanceFailureCode(error: unknown): OrganizationGovernanceFailureCode | null {
  if (!(error instanceof GatewayHttpError)) return null;
  return ORGANIZATION_GOVERNANCE_FAILURE_CODES.find((code) => code === error.code) ?? null;
}

/**
 * Codes meaning the team's governance moved on while the operator was looking at it: the screen reloads
 * the governance state and says it changed.
 */
const GOVERNANCE_DRIFT_CODES: ReadonlySet<OrganizationGovernanceFailureCode> = new Set([
  'STALE_LEADERSHIP_REVISION',
  'MOTION_ALREADY_OPEN',
  'MOTION_NOT_OPEN',
  'RECALL_NOT_APPLICABLE',
  'RECALL_LOCKED_OUT',
  'VOTER_NOT_JOINED',
  'BALLOT_ALREADY_RECORDED',
  'MOTION_DEADLINE_PASSED',
  'OWNER_DECISION_NOT_OPEN',
]);

export function isGovernanceDriftFailure(error: unknown): boolean {
  const code = organizationGovernanceFailureCode(error);
  return code !== null && GOVERNANCE_DRIFT_CODES.has(code);
}

export const BALLOT_CHOICES: readonly BallotChoice[] = ['YES', 'NO', 'ABSTAIN'];

export function organizationGovernancePath(organizationId: string, teamId: string): string {
  return `${organizationTeamsPath(organizationId)}/${encodeURIComponent(teamId)}/governance`;
}

export function organizationMotionPath(organizationId: string, teamId: string, motionId: string): string {
  return `${organizationGovernancePath(organizationId, teamId)}/motions/${encodeURIComponent(motionId)}`;
}

export function successorSelectionPath(organizationId: string, teamId: string, selectionId: string): string {
  return `${organizationGovernancePath(organizationId, teamId)}/successor-selections/${encodeURIComponent(selectionId)}`;
}

export function successorAdvancePath(organizationId: string, teamId: string): string {
  return `${organizationGovernancePath(organizationId, teamId)}/successor-selections/advance`;
}

export function ownerDecisionResolvePath(organizationId: string, teamId: string, decisionId: string): string {
  return `${organizationGovernancePath(organizationId, teamId)}/owner-decisions/${encodeURIComponent(decisionId)}/resolve`;
}

/** The answers the server accepts for each kind of owner decision, in the order they are offered. */
export const OWNER_RESOLUTIONS = {
  SUCCESSOR_SELECTION_STALLED: ['RETRY', 'KEEP_ORCHESTRATOR'],
  VERIFIER_UNAVAILABLE: ['REINSTATE_VERIFIER', 'KEEP_ORCHESTRATOR'],
} as const satisfies Record<OwnerDecisionKind, readonly OwnerResolution[]>;

export function resolutionAllowed(kind: OwnerDecisionKind, resolution: OwnerResolution): boolean {
  const allowed: readonly OwnerResolution[] = OWNER_RESOLUTIONS[kind];
  return allowed.includes(resolution);
}

function expectedRevision(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError('expectedLeadershipRevision must be an integer of at least 1');
  }
  return value;
}

/** Exact body of a command: every key of the contract, nothing else. */
function commandBody(command: GovernanceCommand): object {
  switch (command.route) {
    case 'recalls/open': {
      const { requestId, motionId, expectedLeadershipRevision } = command.body;
      return { requestId, motionId, expectedLeadershipRevision: expectedRevision(expectedLeadershipRevision) };
    }
    case 'ballots/record': {
      const { requestId, voterParticipationId, choice } = command.body;
      return { requestId, voterParticipationId, choice };
    }
    case 'close':
      return {
        requestId: command.body.requestId,
        expectedLeadershipRevision: expectedRevision(command.body.expectedLeadershipRevision),
      };
  }
}

function commandPath(organizationId: string, teamId: string, command: GovernanceCommand): string {
  if (command.route === 'recalls/open') {
    return `${organizationGovernancePath(organizationId, teamId)}/${command.route}`;
  }
  return `${organizationMotionPath(organizationId, teamId, command.motionId)}/${command.route}`;
}

export interface GovernanceCommandRequest {
  readonly path: string;
  readonly body: object;
  /** The motion the response must describe. */
  readonly motionId: string;
}

export function governanceCommandRequest(
  organizationId: string,
  teamId: string,
  command: GovernanceCommand,
): GovernanceCommandRequest {
  const motionId = command.route === 'recalls/open' ? command.body.motionId : command.motionId;
  return { path: commandPath(organizationId, teamId, command), body: commandBody(command), motionId };
}
