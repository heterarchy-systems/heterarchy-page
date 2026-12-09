import { NATIVE_ORGANIZATIONS_PATH } from './nativeOrganizationWire';
import { normalizeRecallGrounds } from './organizationGovernanceWire';
import type { OrchestratorDecision, OrchestratorDecisionResolveBody, OrchestratorRecallOpenBody } from './orchestratorGovernanceTypes';

/** Organization-level governance (slice 6): the Orchestrator's seat, the leaders' vote on it, its successor. */
export function orchestratorGovernancePath(organizationId: string): string {
  return `${NATIVE_ORGANIZATIONS_PATH}/${encodeURIComponent(organizationId)}/governance`;
}

export function orchestratorMotionPath(organizationId: string, motionId: string): string {
  return `${orchestratorGovernancePath(organizationId)}/motions/${encodeURIComponent(motionId)}`;
}

export function orchestratorSelectionPath(organizationId: string, selectionId: string): string {
  return `${orchestratorGovernancePath(organizationId)}/selections/${encodeURIComponent(selectionId)}`;
}

export function orchestratorAdvancePath(organizationId: string): string {
  return `${orchestratorGovernancePath(organizationId)}/advance`;
}

/** Path and exact body of `orchestrator-recall/open`: every key present, grounds trimmed or null. */
export function orchestratorRecallOpenRequest(organizationId: string, body: OrchestratorRecallOpenBody): { readonly path: string; readonly body: object } {
  if (!Number.isSafeInteger(body.expectedSeatRevision) || body.expectedSeatRevision < 1) {
    throw new RangeError('expectedSeatRevision must be an integer of at least 1');
  }
  return {
    path: `${orchestratorGovernancePath(organizationId)}/orchestrator-recall/open`,
    body: { requestId: body.requestId, expectedSeatRevision: body.expectedSeatRevision, grounds: normalizeRecallGrounds(body.grounds) },
  };
}

/**
 * Path and exact body of an owner answer. The answer must be one the decision lists; `participationId` is
 * sent exactly for APPOINT and must name a listed candidate.
 */
export function orchestratorDecisionResolveRequest(
  organizationId: string,
  decision: Pick<OrchestratorDecision, 'decisionId' | 'allowedResolutions' | 'appointment'>,
  body: OrchestratorDecisionResolveBody,
): { readonly path: string; readonly body: object } {
  if (!decision.allowedResolutions.includes(body.resolution)) throw new RangeError(`${body.resolution} is not offered by this decision`);
  if ((body.resolution === 'APPOINT') !== (body.participationId !== null)) {
    throw new RangeError('a participationId is sent exactly with APPOINT');
  }
  const candidates = decision.appointment?.candidates ?? [];
  if (body.participationId !== null && !candidates.some((item) => item.member.leader.participationId === body.participationId)) {
    throw new RangeError('APPOINT names a listed candidate');
  }
  return {
    path: `${orchestratorGovernancePath(organizationId)}/owner-decisions/${encodeURIComponent(decision.decisionId)}/resolve`,
    body: { requestId: body.requestId, resolution: body.resolution, participationId: body.participationId },
  };
}
