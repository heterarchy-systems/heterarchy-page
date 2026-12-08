import { createRequestId, type RequestId } from '../../shared/ids';
import type { GatewayClient } from './gatewayClient';
import { mutationFingerprint, resolveMutationAttempt, type MutationAttempt } from './mutationAttempt';
import type {
  BallotChoice,
  GovernanceCommand,
  OrganizationGovernanceMutationResponse,
} from './organizationGovernanceTypes';
import { organizationGovernanceFailureCode } from './organizationGovernanceWire';

export type OrganizationGovernanceCommandClient = Pick<GatewayClient, 'sendOrganizationGovernanceCommand'>;

/** The team a motion belongs to. */
export interface GovernanceTeamScope {
  readonly organizationId: string;
  readonly teamId: string;
}

export interface OpenSuccessorElectionInput {
  readonly expectedLeadershipRevision: number;
  readonly nomineeParticipationId: string;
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

  public openRecall(scope: GovernanceTeamScope, expectedLeadershipRevision: number, signal?: Signal) {
    return this.run(scope, `recall:${scope.teamId}`, { expectedLeadershipRevision }, signal, (ids) => ({
      route: 'recalls/open',
      body: { requestId: ids.requestId, motionId: ids.motionId, expectedLeadershipRevision },
    }));
  }

  public openSuccessorElection(scope: GovernanceTeamScope, input: OpenSuccessorElectionInput, signal?: Signal) {
    return this.run(scope, `election:${scope.teamId}`, input, signal, (ids) => ({
      route: 'successor-elections/open',
      body: {
        requestId: ids.requestId,
        motionId: ids.motionId,
        expectedLeadershipRevision: input.expectedLeadershipRevision,
        nomineeParticipationId: input.nomineeParticipationId,
      },
    }));
  }

  public recordBallot(scope: GovernanceTeamScope, motionId: string, input: RecordBallotInput, signal?: Signal) {
    return this.run(scope, `ballot:${motionId}:${input.voterParticipationId}`, input, signal, (ids) => ({
      route: 'ballots/record',
      motionId,
      body: { requestId: ids.requestId, voterParticipationId: input.voterParticipationId, choice: input.choice },
    }));
  }

  public closeMotion(scope: GovernanceTeamScope, motionId: string, expectedLeadershipRevision: number, signal?: Signal) {
    return this.run(scope, `close:${motionId}`, { expectedLeadershipRevision }, signal, (ids) => ({
      route: 'close',
      motionId,
      body: { requestId: ids.requestId, expectedLeadershipRevision },
    }));
  }

  private async run(
    scope: GovernanceTeamScope,
    attemptScope: string,
    payload: unknown,
    signal: Signal,
    build: (ids: AttemptIds) => GovernanceCommand,
  ): Promise<OrganizationGovernanceMutationResponse> {
    const key = `${scope.organizationId}:${attemptScope}`;
    const attempt = resolveMutationAttempt(this.attempts.get(key) ?? null, mutationFingerprint(key, payload), freshIds);
    this.attempts.set(key, attempt);
    try {
      const result = await this.client.sendOrganizationGovernanceCommand(
        scope.organizationId,
        scope.teamId,
        build(attempt.ids),
        signal,
      );
      this.attempts.delete(key);
      return result;
    } catch (error: unknown) {
      if (organizationGovernanceFailureCode(error) === 'REQUEST_ID_REUSED') this.attempts.delete(key);
      throw error;
    }
  }
}
