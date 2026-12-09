import { createRequestId, type RequestId } from '../../shared/ids';
import type { GatewayClient } from './gatewayClient';
import { mutationFingerprint, resolveMutationAttempt, type MutationAttempt } from './mutationAttempt';
import type {
  BallotChoice,
  OrganizationGovernanceMutationResponse,
  OrganizationSuccessorAdvanceResponse,
} from './organizationGovernanceTypes';
import { organizationGovernanceFailureCode, resolutionAllowed } from './organizationGovernanceWire';
import type { OwnerDecision, OwnerDecisionResolveResponse, OwnerResolution } from './organizationSuccessionTypes';

export type OrganizationGovernanceCommandClient = Pick<
  GatewayClient,
  'sendOrganizationGovernanceCommand' | 'advanceOrganizationSuccession' | 'resolveOrganizationOwnerDecision'
>;

/** The team a motion belongs to. */
export interface GovernanceTeamScope {
  readonly organizationId: string;
  readonly teamId: string;
}

export interface RecordBallotInput {
  readonly voterParticipationId: string;
  readonly choice: BallotChoice;
}

interface AttemptIds {
  readonly requestId: RequestId;
  /** Client-chosen motion id of an open command; unused otherwise. */
  readonly motionId: string;
}

function freshIds(): AttemptIds {
  return { requestId: createRequestId(), motionId: globalThis.crypto.randomUUID() };
}

type Signal = AbortSignal | undefined;

/**
 * Governance mutations with retry-safe identity, the same scheme as mission commands: retrying an unchanged
 * submission (including after `COMMITTED_BUT_UNCONFIRMED`) resends the same requestId and motionId so the
 * server replays it. Success, `REQUEST_ID_REUSED` or a changed input start a fresh attempt.
 */
export class OrganizationGovernanceCommands {
  private readonly attempts = new Map<string, MutationAttempt<AttemptIds>>();
  private readonly client: OrganizationGovernanceCommandClient;

  public constructor(client: OrganizationGovernanceCommandClient) {
    this.client = client;
  }

  public openRecall(scope: GovernanceTeamScope, expectedLeadershipRevision: number, signal?: Signal): Promise<OrganizationGovernanceMutationResponse> {
    return this.run(scope, `recall:${scope.teamId}`, { expectedLeadershipRevision }, (ids) =>
      this.client.sendOrganizationGovernanceCommand(scope.organizationId, scope.teamId, {
        route: 'recalls/open',
        body: { requestId: ids.requestId, motionId: ids.motionId, expectedLeadershipRevision },
      }, signal),
    );
  }

  public recordBallot(scope: GovernanceTeamScope, motionId: string, input: RecordBallotInput, signal?: Signal): Promise<OrganizationGovernanceMutationResponse> {
    return this.run(scope, `ballot:${motionId}:${input.voterParticipationId}`, input, (ids) =>
      this.client.sendOrganizationGovernanceCommand(scope.organizationId, scope.teamId, {
        route: 'ballots/record',
        motionId,
        body: { requestId: ids.requestId, voterParticipationId: input.voterParticipationId, choice: input.choice },
      }, signal),
    );
  }

  public closeMotion(scope: GovernanceTeamScope, motionId: string, expectedLeadershipRevision: number, signal?: Signal): Promise<OrganizationGovernanceMutationResponse> {
    return this.run(scope, `close:${motionId}`, { expectedLeadershipRevision }, (ids) =>
      this.client.sendOrganizationGovernanceCommand(scope.organizationId, scope.teamId, {
        route: 'close',
        motionId,
        body: { requestId: ids.requestId, expectedLeadershipRevision },
      }, signal),
    );
  }

  /** Runs the due steps now. Not replayed by requestId: a repeat only runs what is due by then. */
  public advanceSuccession(scope: GovernanceTeamScope, signal?: Signal): Promise<OrganizationSuccessorAdvanceResponse> {
    return this.client.advanceOrganizationSuccession(scope.organizationId, scope.teamId, { requestId: createRequestId() }, signal);
  }

  /** Answers an open owner decision; a resolution its kind does not allow is refused before sending. */
  public resolveOwnerDecision(
    scope: GovernanceTeamScope,
    decision: OwnerDecision,
    resolution: OwnerResolution,
    signal?: Signal,
  ): Promise<OwnerDecisionResolveResponse> {
    if (!resolutionAllowed(decision.kind, resolution)) {
      return Promise.reject(new RangeError(`${resolution} does not answer a ${decision.kind} decision`));
    }
    return this.run(scope, `decision:${decision.decisionId}`, { resolution }, (ids) =>
      this.client.resolveOrganizationOwnerDecision(scope.organizationId, scope.teamId, decision.decisionId, {
        requestId: ids.requestId,
        resolution,
      }, signal),
    );
  }

  private async run<T>(
    scope: GovernanceTeamScope,
    attemptScope: string,
    payload: unknown,
    send: (ids: AttemptIds) => Promise<T>,
  ): Promise<T> {
    const key = `${scope.organizationId}:${attemptScope}`;
    const attempt = resolveMutationAttempt(this.attempts.get(key) ?? null, mutationFingerprint(key, payload), freshIds);
    this.attempts.set(key, attempt);
    try {
      const result = await send(attempt.ids);
      this.attempts.delete(key);
      return result;
    } catch (error: unknown) {
      if (organizationGovernanceFailureCode(error) === 'REQUEST_ID_REUSED') this.attempts.delete(key);
      throw error;
    }
  }
}
