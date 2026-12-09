import { createRequestId, type RequestId } from '../../shared/ids';
import type { GatewayClient } from './gatewayClient';
import { mutationFingerprint, resolveMutationAttempt, type MutationAttempt } from './mutationAttempt';
import type { OrganizationGovernanceAdvanceResponse, OrganizationGovernanceMutationResponse } from './organizationGovernanceTypes';
import { normalizeRecallGrounds, organizationGovernanceFailureCode, resolutionAllowed } from './organizationGovernanceWire';
import type { OwnerDecision, OwnerDecisionResolveResponse, OwnerResolution } from './organizationSuccessionTypes';
import type {
  OrchestratorAdvanceResponse,
  OrchestratorDecision,
  OrchestratorDecisionResolveResponse,
  OrchestratorRecallOpenResponse,
  OrchestratorResolution,
} from './orchestratorGovernanceTypes';

export type OrganizationGovernanceCommandClient = Pick<
  GatewayClient,
  | 'openOrganizationRecall'
  | 'advanceOrganizationGovernance'
  | 'resolveOrganizationOwnerDecision'
  | 'openOrchestratorRecall'
  | 'advanceOrchestratorGovernance'
  | 'resolveOrchestratorDecision'
>;

/** The team a motion belongs to. */
export interface GovernanceTeamScope {
  readonly organizationId: string;
  readonly teamId: string;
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

  /** The owner asks the team's agents to give their opinions and vote on the leader; `grounds` is optional. */
  public async openRecall(
    scope: GovernanceTeamScope,
    expectedLeadershipRevision: number,
    grounds: string | null,
    signal?: Signal,
  ): Promise<OrganizationGovernanceMutationResponse> {
    const text = normalizeRecallGrounds(grounds);
    return await this.run(scope, `recall:${scope.teamId}`, { expectedLeadershipRevision, grounds: text }, (ids) =>
      this.client.openOrganizationRecall(scope.organizationId, scope.teamId, {
        requestId: ids.requestId,
        motionId: ids.motionId,
        expectedLeadershipRevision,
        grounds: text,
      }, signal),
    );
  }

  /** Runs the team's due steps now. Not replayed by requestId: a repeat only runs what is due by then. */
  public advance(scope: GovernanceTeamScope, signal?: Signal): Promise<OrganizationGovernanceAdvanceResponse> {
    return this.client.advanceOrganizationGovernance(scope.organizationId, scope.teamId, { requestId: createRequestId() }, signal);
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

  /** The owner asks the team leaders to vote on the Orchestrator; `grounds` is optional. */
  public openOrchestratorRecall(
    organizationId: string,
    expectedSeatRevision: number,
    grounds: string | null,
    signal?: Signal,
  ): Promise<OrchestratorRecallOpenResponse> {
    const text = normalizeRecallGrounds(grounds);
    return this.run({ organizationId }, 'orchestrator-recall', { expectedSeatRevision, grounds: text }, (ids) =>
      this.client.openOrchestratorRecall(organizationId, { requestId: ids.requestId, expectedSeatRevision, grounds: text }, signal),
    );
  }

  /** Runs the organization's due steps now; not replayed, like the team's. */
  public advanceOrchestrator(organizationId: string, signal?: Signal): Promise<OrchestratorAdvanceResponse> {
    return this.client.advanceOrchestratorGovernance(organizationId, { requestId: createRequestId() }, signal);
  }

  /** Answers an open Orchestrator decision; `participationId` names the appointed candidate for APPOINT only. */
  public resolveOrchestratorDecision(
    organizationId: string,
    decision: OrchestratorDecision,
    resolution: OrchestratorResolution,
    participationId: string | null,
    signal?: Signal,
  ): Promise<OrchestratorDecisionResolveResponse> {
    return this.run({ organizationId }, `orchestrator-decision:${decision.decisionId}`, { resolution, participationId }, (ids) =>
      this.client.resolveOrchestratorDecision(organizationId, decision, { requestId: ids.requestId, resolution, participationId }, signal),
    );
  }

  private async run<T>(
    scope: Pick<GovernanceTeamScope, 'organizationId'>,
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
