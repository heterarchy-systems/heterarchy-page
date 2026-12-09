import { GatewayHttpError } from './gatewayErrors';
import { organizationTeamsPath } from './nativeOrganizationWire';
import type { MissionCommand, PlanObligationBody, PublishPlanBody } from './organizationMissionTypes';

/** Organization slice 2 failure codes (existing error envelope `code`). `NOT_FOUND` is slice 1's unknown team. */
export const ORGANIZATION_MISSION_FAILURE_CODES = [
  'INVALID_INPUT',
  'INVALID_PLAN',
  'ORGANIZATION_NOT_FOUND',
  'NOT_FOUND',
  'MISSION_NOT_FOUND',
  'OBLIGATION_NOT_FOUND',
  'SUBMISSION_NOT_FOUND',
  'REQUEST_ID_REUSED',
  'IDENTITY_CONFLICT',
  'ORGANIZATION_SCOPE_CONFLICT',
  'ORGANIZATION_NOT_ACTIVE',
  'TEAM_NOT_ACTIVE',
  'MISSION_ALREADY_OPEN',
  'MISSION_NOT_OPEN',
  'PLAN_CONFLICT',
  'STALE_PLAN_REVISION',
  'PLAN_ALREADY_STARTED',
  'PLAN_NOT_STARTED',
  'PLAN_TIMELINE_INVALID',
  'PLAN_START_OUTSIDE_WINDOW',
  'ASSIGNEE_NOT_JOINED',
  'NOT_A_CANDIDATE',
  'INITIAL_MERIT_NOT_APPLICABLE',
  'LATE_SUBMISSION_NOT_ACCEPTABLE',
  'VERDICT_BEFORE_CUTOFF',
  'VERIFIER_IS_ASSIGNEE',
  'VERIFIER_NOT_ELIGIBLE',
  'STALE_VERDICT_SEQUENCE',
  'DAG_RUN_REFERENCE_INVALID',
  'MISSION_RECORD_LIMIT_REACHED',
  'CHECKPOINT_NOT_REACHED',
  'STALE_FACT_REVISION',
  'STALE_LEADERSHIP_REVISION',
  'REVALIDATION_SET_MISMATCH',
  'COMMITTED_BUT_UNCONFIRMED',
] as const;

export type OrganizationMissionFailureCode = (typeof ORGANIZATION_MISSION_FAILURE_CODES)[number];

/** Returns the slice-2 failure code carried by a gateway error, or null for any other failure. */
export function organizationMissionFailureCode(error: unknown): OrganizationMissionFailureCode | null {
  if (!(error instanceof GatewayHttpError)) return null;
  return ORGANIZATION_MISSION_FAILURE_CODES.find((code) => code === error.code) ?? null;
}

/**
 * Codes meaning the mission moved on while the operator was looking at it: the screen reloads the mission
 * and says it changed.
 */
const MISSION_DRIFT_CODES: ReadonlySet<OrganizationMissionFailureCode> = new Set([
  'STALE_PLAN_REVISION',
  'STALE_VERDICT_SEQUENCE',
  'STALE_FACT_REVISION',
  'STALE_LEADERSHIP_REVISION',
  'MISSION_ALREADY_OPEN',
  'MISSION_NOT_OPEN',
  'PLAN_ALREADY_STARTED',
  'PLAN_NOT_STARTED',
  'PLAN_CONFLICT',
]);

export function isMissionDriftFailure(error: unknown): boolean {
  const code = organizationMissionFailureCode(error);
  return code !== null && MISSION_DRIFT_CODES.has(code);
}

export const MISSION_TEXT_MAX_BYTES = 1024;
export const ACCEPTANCE_CRITERIA_MAX_BYTES = 2048;
/** A published obligation's weight is its difficulty in stars. */
export const OBLIGATION_STARS_MIN = 1;
export const OBLIGATION_STARS_MAX = 5;
export const PLAN_OBLIGATIONS_MAX = 32;
export const PLAN_CANDIDATES_MAX = 8;
/** Furthest decision checkpoint (T2) after now that the server accepts. */
export const PLAN_CHECKPOINT_HORIZON_DAYS = 366;
export const PLAN_CHECKPOINT_HORIZON_MS = PLAN_CHECKPOINT_HORIZON_DAYS * 24 * 60 * 60 * 1000;

const encoder = new TextEncoder();

export function utf8ByteLength(value: string): number {
  return encoder.encode(value).length;
}

/** ASCII control characters other than tab and newline, which the server rejects. */
function hasRejectedControl(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if ((code < 0x20 && code !== 0x09 && code !== 0x0a) || code === 0x7f) return true;
  }
  return false;
}

/** Non-blank text within `maxBytes` UTF-8 bytes and free of rejected control characters (the server's bound). */
export function isBoundedText(value: string, maxBytes: number): boolean {
  return value.trim().length > 0 && utf8ByteLength(value) <= maxBytes && !hasRejectedControl(value);
}

/** Whole stars from 1 to 5, the only weights a plan can publish. */
export function isValidObligationStars(weight: number): boolean {
  return Number.isSafeInteger(weight) && weight >= OBLIGATION_STARS_MIN && weight <= OBLIGATION_STARS_MAX;
}

/** A weight stored by a plan published before difficulty stars; it is not a star count. */
export function isLegacyObligationWeight(weight: number): boolean {
  return weight > OBLIGATION_STARS_MAX;
}

/** Whether a plan's sums are earlier weights rather than star totals (any obligation predates stars). */
export function hasLegacyObligationWeights(obligations: readonly { readonly weight: number }[]): boolean {
  return obligations.some((obligation) => isLegacyObligationWeight(obligation.weight));
}

export function organizationMissionsPath(organizationId: string, teamId: string): string {
  return `${organizationTeamsPath(organizationId)}/${encodeURIComponent(teamId)}/missions`;
}

export function organizationMissionPath(organizationId: string, teamId: string, missionId: string): string {
  return `${organizationMissionsPath(organizationId, teamId)}/${encodeURIComponent(missionId)}`;
}

function obligationWire(obligation: PlanObligationBody): PlanObligationBody {
  if (!isValidObligationStars(obligation.weight)) {
    throw new RangeError(`obligation weight must be whole stars between 1 and ${String(OBLIGATION_STARS_MAX)}`);
  }
  return {
    obligationId: obligation.obligationId,
    assigneeParticipationId: obligation.assigneeParticipationId,
    weight: obligation.weight,
    acceptanceCriteria: obligation.acceptanceCriteria,
  };
}

function publishWire(body: PublishPlanBody): PublishPlanBody {
  if (body.obligations.length < 1 || body.obligations.length > PLAN_OBLIGATIONS_MAX) {
    throw new RangeError(`a plan needs between 1 and ${String(PLAN_OBLIGATIONS_MAX)} obligations`);
  }
  if (body.candidateParticipationIds.length > PLAN_CANDIDATES_MAX) {
    throw new RangeError(`a plan has at most ${String(PLAN_CANDIDATES_MAX)} candidates`);
  }
  return {
    requestId: body.requestId,
    planId: body.planId,
    expectedPlanRevision: body.expectedPlanRevision,
    t1SubmissionCutoffMs: body.t1SubmissionCutoffMs,
    t2CheckpointMs: body.t2CheckpointMs,
    candidateParticipationIds: [...body.candidateParticipationIds],
    obligations: body.obligations.map(obligationWire),
  };
}

type PlanCommand = Extract<MissionCommand, { readonly route: 'create' | 'close' | 'plan/publish' | 'plan/start' }>;
type FactCommand = Exclude<MissionCommand, PlanCommand>;

function isPlanCommand(command: MissionCommand): command is PlanCommand {
  return command.route === 'create' || command.route === 'close' || command.route.startsWith('plan/');
}

function planCommandBody(command: PlanCommand): object {
  switch (command.route) {
    case 'create':
      return { requestId: command.body.requestId, missionId: command.body.missionId, purpose: command.body.purpose };
    case 'close':
      return { requestId: command.body.requestId };
    case 'plan/publish':
      return publishWire(command.body);
    case 'plan/start':
      return { requestId: command.body.requestId, expectedPlanRevision: command.body.expectedPlanRevision };
  }
}

/** Exact body of a command: every key of the contract, `null` explicit, nothing else. */
function commandBody(command: MissionCommand): object {
  return isPlanCommand(command) ? planCommandBody(command) : factCommandBody(command);
}

function factCommandBody(command: FactCommand): object {
  switch (command.route) {
    case 'submissions/record': {
      const { requestId, submissionId, obligationId, summary, dagRunId } = command.body;
      return { requestId, submissionId, obligationId, summary, dagRunId };
    }
    case 'verdicts/record': {
      const { requestId, verdictId, obligationId, expectedVerdictSequence, verdict, submissionId } = command.body;
      const { verifierParticipationId, rationale } = command.body;
      return { requestId, verdictId, obligationId, expectedVerdictSequence, verdict, submissionId, verifierParticipationId, rationale };
    }
    case 'candidates/responses/record':
      return { requestId: command.body.requestId, response: command.body.response };
    case 'candidates/evidence/record': {
      const { requestId, evidenceId, kind, summary, submissionId, dagRunId } = command.body;
      return { requestId, evidenceId, kind, summary, submissionId, dagRunId };
    }
    case 'dispositions/evaluate': {
      const { requestId, dispositionId, expectedFactRevision, expectedLeadershipRevision } = command.body;
      const ids = command.body.revalidatedEligibleCandidateIds;
      return {
        requestId,
        dispositionId,
        expectedFactRevision,
        expectedLeadershipRevision,
        revalidatedEligibleCandidateIds: ids === null ? null : [...ids],
      };
    }
    case 'dispositions/replan': {
      const { requestId, dispositionId, expectedFactRevision, reason } = command.body;
      return { requestId, dispositionId, expectedFactRevision, reason };
    }
  }
}

function commandPath(organizationId: string, teamId: string, command: MissionCommand): string {
  if (command.route === 'create') return `${organizationMissionsPath(organizationId, teamId)}/create`;
  const missionPath = organizationMissionPath(organizationId, teamId, command.missionId);
  if (command.route === 'candidates/responses/record' || command.route === 'candidates/evidence/record') {
    const action = command.route === 'candidates/responses/record' ? 'responses' : 'evidence';
    return `${missionPath}/candidates/${encodeURIComponent(command.participationId)}/${action}/record`;
  }
  return `${missionPath}/${command.route}`;
}

export interface MissionCommandRequest {
  readonly path: string;
  readonly body: object;
  /** The mission the response must describe. */
  readonly missionId: string;
}

export function missionCommandRequest(
  organizationId: string,
  teamId: string,
  command: MissionCommand,
): MissionCommandRequest {
  return {
    path: commandPath(organizationId, teamId, command),
    body: commandBody(command),
    missionId: command.route === 'create' ? command.body.missionId : command.missionId,
  };
}
