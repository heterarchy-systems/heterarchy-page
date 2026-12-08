import { createRequestId, type RequestId } from '../../shared/ids';
import type { GatewayClient } from './gatewayClient';
import { mutationFingerprint, resolveMutationAttempt, type MutationAttempt } from './mutationAttempt';
import type {
  CandidateEvidenceKind,
  CandidateResponse,
  MissionCommand,
  OrganizationMissionMutationResponse,
  VerdictKind,
} from './organizationMissionTypes';
import { organizationMissionFailureCode } from './organizationMissionWire';

export type OrganizationMissionCommandClient = Pick<GatewayClient, 'sendOrganizationMissionCommand'>;

/** The team a mission belongs to. */
export interface MissionTeamScope {
  readonly organizationId: string;
  readonly teamId: string;
}

export interface PlanObligationInput {
  readonly assigneeParticipationId: string;
  readonly weight: number;
  readonly acceptanceCriteria: string;
}

export interface PublishPlanInput {
  /** The mission's existing plan id (every publish after the first is a new version of it), else null. */
  readonly planId: string | null;
  readonly expectedPlanRevision: number;
  readonly t1SubmissionCutoffMs: number;
  readonly t2CheckpointMs: number;
  readonly candidateParticipationIds: readonly string[];
  readonly obligations: readonly PlanObligationInput[];
}

export interface RecordSubmissionInput {
  readonly obligationId: string;
  readonly summary: string;
  readonly dagRunId: string | null;
}

export interface RecordVerdictInput {
  readonly obligationId: string;
  readonly expectedVerdictSequence: number;
  readonly verdict: VerdictKind;
  readonly submissionId: string | null;
  readonly verifierParticipationId: string;
  readonly rationale: string;
}

export interface RecordEvidenceInput {
  readonly kind: CandidateEvidenceKind;
  readonly summary: string;
  readonly submissionId: string | null;
  readonly dagRunId: string | null;
}

export interface EvaluateDispositionInput {
  readonly expectedFactRevision: number;
  readonly expectedLeadershipRevision: number;
  readonly revalidatedEligibleCandidateIds: readonly string[] | null;
}

export interface ReplanInput {
  readonly expectedFactRevision: number;
  readonly reason: string;
}

interface AttemptIds {
  readonly requestId: RequestId;
  /** Client-chosen entity ids of this attempt, in the order the command uses them. */
  readonly entityIds: readonly string[];
}

function freshIds(count: number): () => AttemptIds {
  return () => ({
    requestId: createRequestId(),
    entityIds: Array.from({ length: count }, () => globalThis.crypto.randomUUID()),
  });
}

function entityId(ids: AttemptIds, index: number): string {
  const id = ids.entityIds[index];
  if (id === undefined) throw new RangeError(`attempt has no entity id at ${String(index)}`);
  return id;
}

type Signal = AbortSignal | undefined;

/**
 * Mission mutations with retry-safe identity. Each submission scope remembers its last unconfirmed attempt:
 * retrying an unchanged submission (including after `COMMITTED_BUT_UNCONFIRMED`) resends the same
 * requestId and the same client-chosen ids, so the server replays it. Success, `REQUEST_ID_REUSED` or a
 * changed input start a fresh attempt.
 */
export class OrganizationMissionCommands {
  private readonly attempts = new Map<string, MutationAttempt<AttemptIds>>();
  private readonly client: OrganizationMissionCommandClient;

  public constructor(client: OrganizationMissionCommandClient) {
    this.client = client;
  }

  public createMission(scope: MissionTeamScope, input: { readonly purpose: string }, signal?: Signal) {
    return this.run(scope, `create:${scope.teamId}`, input, 1, signal, (ids) => ({
      route: 'create',
      body: { requestId: ids.requestId, missionId: entityId(ids, 0), purpose: input.purpose },
    }));
  }

  public closeMission(scope: MissionTeamScope, missionId: string, signal?: Signal) {
    return this.run(scope, `close:${missionId}`, {}, 0, signal, (ids) => ({
      route: 'close',
      missionId,
      body: { requestId: ids.requestId },
    }));
  }

  public publishPlan(scope: MissionTeamScope, missionId: string, input: PublishPlanInput, signal?: Signal) {
    const count = 1 + input.obligations.length;
    return this.run(scope, `publish:${missionId}`, input, count, signal, (ids) => ({
      route: 'plan/publish',
      missionId,
      body: {
        requestId: ids.requestId,
        planId: input.planId ?? entityId(ids, 0),
        expectedPlanRevision: input.expectedPlanRevision,
        t1SubmissionCutoffMs: input.t1SubmissionCutoffMs,
        t2CheckpointMs: input.t2CheckpointMs,
        candidateParticipationIds: input.candidateParticipationIds,
        obligations: input.obligations.map((obligation, index) => ({
          obligationId: entityId(ids, index + 1),
          assigneeParticipationId: obligation.assigneeParticipationId,
          weight: obligation.weight,
          acceptanceCriteria: obligation.acceptanceCriteria,
        })),
      },
    }));
  }

  public startPlan(scope: MissionTeamScope, missionId: string, expectedPlanRevision: number, signal?: Signal) {
    return this.run(scope, `start:${missionId}`, { expectedPlanRevision }, 0, signal, (ids) => ({
      route: 'plan/start',
      missionId,
      body: { requestId: ids.requestId, expectedPlanRevision },
    }));
  }

  public recordSubmission(scope: MissionTeamScope, missionId: string, input: RecordSubmissionInput, signal?: Signal) {
    return this.run(scope, `submission:${missionId}:${input.obligationId}`, input, 1, signal, (ids) => ({
      route: 'submissions/record',
      missionId,
      body: { requestId: ids.requestId, submissionId: entityId(ids, 0), ...input },
    }));
  }

  public recordVerdict(scope: MissionTeamScope, missionId: string, input: RecordVerdictInput, signal?: Signal) {
    return this.run(scope, `verdict:${missionId}:${input.obligationId}`, input, 1, signal, (ids) => ({
      route: 'verdicts/record',
      missionId,
      body: { requestId: ids.requestId, verdictId: entityId(ids, 0), ...input },
    }));
  }

  public recordCandidateResponse(
    scope: MissionTeamScope,
    missionId: string,
    participationId: string,
    response: CandidateResponse,
    signal?: Signal,
  ) {
    return this.run(scope, `response:${missionId}:${participationId}`, { response }, 0, signal, (ids) => ({
      route: 'candidates/responses/record',
      missionId,
      participationId,
      body: { requestId: ids.requestId, response },
    }));
  }

  public recordCandidateEvidence(
    scope: MissionTeamScope,
    missionId: string,
    participationId: string,
    input: RecordEvidenceInput,
    signal?: Signal,
  ) {
    return this.run(scope, `evidence:${missionId}:${participationId}`, input, 1, signal, (ids) => ({
      route: 'candidates/evidence/record',
      missionId,
      participationId,
      body: { requestId: ids.requestId, evidenceId: entityId(ids, 0), ...input },
    }));
  }

  public evaluateDisposition(
    scope: MissionTeamScope,
    missionId: string,
    input: EvaluateDispositionInput,
    signal?: Signal,
  ) {
    return this.run(scope, `evaluate:${missionId}`, input, 1, signal, (ids) => ({
      route: 'dispositions/evaluate',
      missionId,
      body: { requestId: ids.requestId, dispositionId: entityId(ids, 0), ...input },
    }));
  }

  public replan(scope: MissionTeamScope, missionId: string, input: ReplanInput, signal?: Signal) {
    return this.run(scope, `replan:${missionId}`, input, 1, signal, (ids) => ({
      route: 'dispositions/replan',
      missionId,
      body: { requestId: ids.requestId, dispositionId: entityId(ids, 0), ...input },
    }));
  }

  private async run(
    scope: MissionTeamScope,
    attemptScope: string,
    payload: unknown,
    entityCount: number,
    signal: Signal,
    build: (ids: AttemptIds) => MissionCommand,
  ): Promise<OrganizationMissionMutationResponse> {
    const key = `${scope.organizationId}:${attemptScope}`;
    const attempt = resolveMutationAttempt(
      this.attempts.get(key) ?? null,
      mutationFingerprint(key, payload),
      freshIds(entityCount),
    );
    this.attempts.set(key, attempt);
    try {
      const result = await this.client.sendOrganizationMissionCommand(
        scope.organizationId,
        scope.teamId,
        build(attempt.ids),
        signal,
      );
      this.attempts.delete(key);
      return result;
    } catch (error: unknown) {
      if (organizationMissionFailureCode(error) === 'REQUEST_ID_REUSED') this.attempts.delete(key);
      throw error;
    }
  }
}
