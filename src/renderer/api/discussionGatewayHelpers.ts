import type {
  CreateDiscussionSessionRequest,
  ForkDiscussionSessionRequest,
  ResumeDiscussionSessionRequest,
} from './types';
import type {
  SubmitDiscussionInterventionOptions,
  UpsertModeratorSystemPromptRequest,
} from './discussionMultipartyTypes';

export function buildCreateDiscussionWireBody(
  request: CreateDiscussionSessionRequest,
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    ...request,
    ...(request.personas !== undefined
      ? {
          personas:
            request.personas === null
              ? null
              : {
                  a: request.personas.a ?? null,
                  moderator: request.personas.moderator ?? null,
                  b: request.personas.b ?? null,
                  ...(request.personas.c !== undefined ? { c: request.personas.c } : {}),
                  ...(request.personas.d !== undefined ? { d: request.personas.d } : {}),
                  ...(request.personas.e !== undefined ? { e: request.personas.e } : {}),
                  triadPersonaId: request.personas.triadPersonaId ?? null,
                },
        }
      : {}),
  };
  return base;
}

export function buildDiscussionInterventionWireBody(
  text: string,
  requestIdOrOptions?: string | SubmitDiscussionInterventionOptions,
): Record<string, unknown> {
  const options: SubmitDiscussionInterventionOptions =
    typeof requestIdOrOptions === 'string'
      ? { requestId: requestIdOrOptions }
      : (requestIdOrOptions ?? {});
  const trimmedRequestId = options.requestId?.trim() ?? '';
  return {
    text,
    ...(trimmedRequestId.length > 0 ? { requestId: trimmedRequestId } : {}),
    ...(options.kind !== undefined ? { kind: options.kind } : {}),
    ...(options.premiseOverrideMode !== undefined
      ? { premiseOverrideMode: options.premiseOverrideMode }
      : {}),
    ...(options.imagePaths !== undefined && options.imagePaths.length > 0
      ? { imagePaths: options.imagePaths }
      : {}),
  };
}

export function buildResumeDiscussionWireBody(
  request: ResumeDiscussionSessionRequest,
): Record<string, unknown> {
  return {
    models: request.models ?? null,
    ...(request.participantModelSwaps !== undefined
      ? { participantModelSwaps: request.participantModelSwaps }
      : {}),
    ...(request.pauseResolution !== undefined
      ? { pauseResolution: request.pauseResolution }
      : {}),
    ...(request.extraCallBudget !== undefined
      ? { extraCallBudget: request.extraCallBudget }
      : {}),
  };
}

export function buildForkDiscussionWireBody(
  request: ForkDiscussionSessionRequest,
): Record<string, unknown> {
  return {
    upToTurnSeq: request.upToTurnSeq,
    branchLabel: request.branchLabel,
    steeringPrompt: request.steeringPrompt ?? null,
    models: request.models ?? null,
    ...(request.upToPhaseId !== undefined ? { upToPhaseId: request.upToPhaseId } : {}),
    ...(request.participants !== undefined ? { participants: request.participants } : {}),
    ...(request.moderatorSystemPromptId !== undefined
      ? { moderatorSystemPromptId: request.moderatorSystemPromptId }
      : {}),
    ...(request.referenceScope !== undefined ? { referenceScope: request.referenceScope } : {}),
    ...(request.applyCurrentPromptBundle !== undefined
      ? { applyCurrentPromptBundle: request.applyCurrentPromptBundle }
      : {}),
    ...(request.contextPreset !== undefined ? { contextPreset: request.contextPreset } : {}),
  };
}

export function buildUpsertModeratorSystemPromptWireBody(
  request: UpsertModeratorSystemPromptRequest,
): Record<string, unknown> {
  return {
    promptId: request.promptId ?? null,
    displayName: request.displayName,
    description: request.description ?? '',
    protocolKind: request.protocolKind ?? null,
    instructions: request.instructions,
  };
}
