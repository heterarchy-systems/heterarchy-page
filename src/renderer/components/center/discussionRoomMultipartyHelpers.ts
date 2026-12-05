import { useEffect, useState } from 'react';
import { GatewayHttpError } from '../../api/gatewayErrors';
import type {
  DiscussionAdrReceipt,
  DiscussionAppliedPersonas,
  DiscussionCompactionItem,
  DiscussionContextPreset,
  DiscussionEpochCompletion,
  DiscussionInterventionReceipt,
  DiscussionMultipartySessionFields,
  DiscussionPendingExtension,
  DiscussionPlanHistoryItem,
  DiscussionReferenceScopeInput,
  DiscussionSessionResponse,
  ForkDiscussionSessionRequest,
  ModeratorSystemPromptItem,
} from '../../api/types';
import type { BenchmarkModelSpec } from '../../config/modelCatalog';
import { i18n } from '../../i18n';
import type { DiscussionAssistantsMap } from './discussionAssistantConfig';
import { extractDiscussionMultipartyFields } from './discussionMultipartyConfig';
import {
  toWireDiscussionModels,
  type DiscussionParticipantRole,
  type DiscussionRoomClient,
} from './runDiscussion';

export interface DiscussionSessionV2Meta extends DiscussionMultipartySessionFields {
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly quotaExhaustedRole?: DiscussionParticipantRole | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly compactions?: readonly DiscussionCompactionItem[] | undefined;
  readonly epochCompletions?: readonly DiscussionEpochCompletion[] | undefined;
  readonly latestCompletion?: DiscussionEpochCompletion | null | undefined;
  readonly pendingExtension?: DiscussionPendingExtension | null | undefined;
  readonly lastInterventionReceipt?: DiscussionInterventionReceipt | null | undefined;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
}

export function resolveDiscussionContextPreset(
  value: DiscussionContextPreset | null | undefined,
): DiscussionContextPreset {
  return value === 'deep' ? 'deep' : 'standard';
}

export interface ActiveSessionMeta extends DiscussionMultipartySessionFields {
  readonly presetId?: string | undefined;
  readonly maxRounds?: number | undefined;
  readonly enableWebSearch?: boolean | undefined;
  readonly enableUiMockups?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly personas?: DiscussionAppliedPersonas | undefined;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly quotaExhaustedRole?: DiscussionParticipantRole | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly compactions?: readonly DiscussionCompactionItem[] | undefined;
  readonly epochCompletions?: readonly DiscussionEpochCompletion[] | undefined;
  readonly latestCompletion?: DiscussionEpochCompletion | null | undefined;
  readonly pendingExtension?: DiscussionPendingExtension | null | undefined;
  readonly lastInterventionReceipt?: DiscussionInterventionReceipt | null | undefined;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
  readonly favorite?: boolean | undefined;
  readonly startedAtMs?: number | undefined;
  readonly stepStartedAtMs?: number | undefined;
}

export function extractV2MetaFromResponse(
  session: DiscussionSessionResponse,
): DiscussionSessionV2Meta {
  return {
    ...(session.personas !== undefined ? { appliedPersonas: session.personas } : {}),
    ...(session.parentSessionId !== undefined ? { parentSessionId: session.parentSessionId } : {}),
    ...(session.forkedFromTurnSeq !== undefined
      ? { forkedFromTurnSeq: session.forkedFromTurnSeq }
      : {}),
    ...(session.branchLabel !== undefined ? { branchLabel: session.branchLabel } : {}),
    ...(session.quotaExhaustedRole !== undefined
      ? { quotaExhaustedRole: session.quotaExhaustedRole }
      : {}),
    ...(session.adrReceipt !== undefined ? { adrReceipt: session.adrReceipt } : {}),
    ...(session.compactions !== undefined ? { compactions: session.compactions } : {}),
    ...(session.epochCompletions !== undefined
      ? { epochCompletions: session.epochCompletions }
      : {}),
    ...(session.latestCompletion !== undefined
      ? { latestCompletion: session.latestCompletion }
      : {}),
    ...(session.pendingExtension !== undefined
      ? { pendingExtension: session.pendingExtension }
      : {}),
    ...(session.lastInterventionReceipt !== undefined
      ? { lastInterventionReceipt: session.lastInterventionReceipt }
      : {}),
    ...(session.planHistory !== undefined ? { planHistory: session.planHistory } : {}),
    ...extractDiscussionMultipartyFields(session),
  };
}

export function extractActiveMetaFromResponse(
  session: DiscussionSessionResponse,
): ActiveSessionMeta {
  const v2 = extractV2MetaFromResponse(session);
  return {
    presetId: session.presetId,
    maxRounds: session.maxRounds,
    enableWebSearch: session.enableWebSearch,
    enableUiMockups: session.enableUiMockups ?? false,
    contextPreset: resolveDiscussionContextPreset(session.contextPreset),
    ...(v2.appliedPersonas !== undefined ? { personas: v2.appliedPersonas } : {}),
    ...v2,
    favorite: session.favorite,
    startedAtMs: session.startedAtMs,
    ...(session.stepStartedAtMs !== null ? { stepStartedAtMs: session.stepStartedAtMs } : {}),
  };
}

export function extractV2MetaFromSnapshot(
  session: ActiveSessionMeta,
): DiscussionSessionV2Meta {
  return {
    ...(session.personas !== undefined ? { appliedPersonas: session.personas } : {}),
    ...(session.parentSessionId !== undefined ? { parentSessionId: session.parentSessionId } : {}),
    ...(session.forkedFromTurnSeq !== undefined
      ? { forkedFromTurnSeq: session.forkedFromTurnSeq }
      : {}),
    ...(session.branchLabel !== undefined ? { branchLabel: session.branchLabel } : {}),
    ...(session.quotaExhaustedRole !== undefined
      ? { quotaExhaustedRole: session.quotaExhaustedRole }
      : {}),
    ...(session.adrReceipt !== undefined ? { adrReceipt: session.adrReceipt } : {}),
    ...(session.compactions !== undefined ? { compactions: session.compactions } : {}),
    ...(session.epochCompletions !== undefined
      ? { epochCompletions: session.epochCompletions }
      : {}),
    ...(session.latestCompletion !== undefined
      ? { latestCompletion: session.latestCompletion }
      : {}),
    ...(session.pendingExtension !== undefined
      ? { pendingExtension: session.pendingExtension }
      : {}),
    ...(session.lastInterventionReceipt !== undefined
      ? { lastInterventionReceipt: session.lastInterventionReceipt }
      : {}),
    ...(session.planHistory !== undefined ? { planHistory: session.planHistory } : {}),
    ...extractDiscussionMultipartyFields(session),
  };
}

export function mergeV2MetaForSnapshot(
  stateV2: DiscussionSessionV2Meta | undefined,
  meta: ActiveSessionMeta,
): DiscussionMultipartySessionFields {
  return {
    ...extractDiscussionMultipartyFields(meta),
    ...(stateV2 !== undefined ? extractDiscussionMultipartyFields(stateV2) : {}),
  };
}

export function resolveSnapshotBooleanOptionFields(
  meta: Pick<ActiveSessionMeta, 'enableWebSearch' | 'enableUiMockups' | 'contextPreset'>,
  request: {
    readonly enableWebSearch?: boolean | undefined;
    readonly enableUiMockups?: boolean | undefined;
    readonly contextPreset?: DiscussionContextPreset | undefined;
  },
): {
  readonly enableWebSearch?: boolean | undefined;
  readonly enableUiMockups?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
} {
  const enableWebSearch = meta.enableWebSearch ?? request.enableWebSearch;
  const enableUiMockups = meta.enableUiMockups ?? request.enableUiMockups;
  const contextPreset = meta.contextPreset ?? request.contextPreset;
  return {
    ...(enableWebSearch !== undefined ? { enableWebSearch } : {}),
    ...(enableUiMockups !== undefined ? { enableUiMockups } : {}),
    ...(contextPreset !== undefined ? { contextPreset } : {}),
  };
}

export function buildCreateTriadRequestFields(input: {
  readonly moderatorSystemPromptId: string;
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspacePath: string | null;
}): {
  readonly moderatorSystemPromptId: string;
  readonly referenceScope: DiscussionReferenceScopeInput | null;
} {
  const hasWorkspace = input.workspacePath !== null && input.workspacePath.trim().length > 0;
  const referenceScope: DiscussionReferenceScopeInput | null = hasWorkspace
    ? {
        workspaceId: input.workspaceId,
        workspaceName: input.workspaceName,
        workspacePath: input.workspacePath,
        readOnly: true,
      }
    : null;
  return {
    moderatorSystemPromptId: input.moderatorSystemPromptId,
    referenceScope,
  };
}

export function buildForkSessionRequestPayload(input: {
  readonly upToTurnSeq: number;
  readonly branchLabel: string;
  readonly steeringPrompt: string | null;
  readonly upToPhaseId?: string | null | undefined;
  readonly moderatorSystemPromptId?: string | null | undefined;
  readonly applyCurrentPromptBundle?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly hasMultipartySpec: boolean;
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly assistants: DiscussionAssistantsMap;
}): ForkDiscussionSessionRequest {
  return {
    upToTurnSeq: input.upToTurnSeq,
    ...(input.upToPhaseId !== undefined ? { upToPhaseId: input.upToPhaseId } : {}),
    ...(input.moderatorSystemPromptId !== undefined
      ? { moderatorSystemPromptId: input.moderatorSystemPromptId }
      : {}),
    ...(input.applyCurrentPromptBundle !== undefined
      ? { applyCurrentPromptBundle: input.applyCurrentPromptBundle }
      : {}),
    ...(input.contextPreset !== undefined ? { contextPreset: input.contextPreset } : {}),
    branchLabel: input.branchLabel,
    steeringPrompt: input.steeringPrompt,
    ...(!input.hasMultipartySpec
      ? { models: toWireDiscussionModels(input.models, input.effects, input.assistants) }
      : {}),
  };
}

export type IncompatibleResumeErrorCode =
  | 'CORRUPT_PROMPT_SNAPSHOT'
  | 'UNSUPPORTED_PROMPT_BUNDLE'
  | 'UNREPRODUCIBLE_SESSION_INPUT';

export interface IncompatibleResumeErrorInfo {
  readonly code: IncompatibleResumeErrorCode;
  readonly message: string;
}

const INCOMPATIBLE_RESUME_CODES: readonly IncompatibleResumeErrorCode[] = [
  'CORRUPT_PROMPT_SNAPSHOT',
  'UNSUPPORTED_PROMPT_BUNDLE',
  'UNREPRODUCIBLE_SESSION_INPUT',
];

function matchIncompatibleResumeCode(raw: string): IncompatibleResumeErrorCode | null {
  for (const code of INCOMPATIBLE_RESUME_CODES) {
    if (raw === code || raw.includes(code)) {
      return code;
    }
  }
  return null;
}

export function extractIncompatibleResumeError(
  error: unknown,
): IncompatibleResumeErrorInfo | null {
  if (error instanceof GatewayHttpError) {
    const matched = matchIncompatibleResumeCode(error.code) ?? matchIncompatibleResumeCode(error.message);
    if (matched !== null) {
      return { code: matched, message: error.message };
    }
    return null;
  }
  if (error !== null && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    const matched = matchIncompatibleResumeCode(error.code);
    if (matched !== null) {
      const msg =
        'message' in error && typeof error.message === 'string' && error.message.trim().length > 0
          ? error.message
          : matched;
      return { code: matched, message: msg };
    }
  }
  if (error instanceof Error) {
    const matched = matchIncompatibleResumeCode(error.message);
    if (matched !== null) {
      return { code: matched, message: error.message };
    }
  }
  return null;
}

export function formatIncompatibleResumeNotice(code: IncompatibleResumeErrorCode): string {
  switch (code) {
    case 'CORRUPT_PROMPT_SNAPSHOT':
      return i18n.t('discussionRoom.incompatibleResume.corruptSnapshot');
    case 'UNSUPPORTED_PROMPT_BUNDLE':
      return i18n.t('discussionRoom.incompatibleResume.unsupportedBundle');
    case 'UNREPRODUCIBLE_SESSION_INPUT':
      return i18n.t('discussionRoom.incompatibleResume.unreproducibleInput');
  }
}

export function resolveLatestTurnSeq(
  turns: readonly { readonly turnSeq?: number | undefined }[],
): number {
  let maxSeq = 1;
  turns.forEach((turn, idx) => {
    const candidate = turn.turnSeq ?? idx + 1;
    if (candidate > maxSeq) {
      maxSeq = candidate;
    }
  });
  return maxSeq;
}

export function useModeratorSystemPromptsCatalog(
  active: boolean,
  propPrompts: readonly ModeratorSystemPromptItem[] | undefined,
  discussionClient: DiscussionRoomClient | undefined,
): readonly ModeratorSystemPromptItem[] {
  const [loaded, setLoaded] = useState<{
    readonly client: DiscussionRoomClient;
    readonly items: readonly ModeratorSystemPromptItem[];
  } | null>(null);

  useEffect(() => {
    if (!active || propPrompts !== undefined || discussionClient?.listModeratorPrompts === undefined) {
      return undefined;
    }
    const activeClient = discussionClient;
    const listFn = discussionClient.listModeratorPrompts;
    const controller = new AbortController();
    void listFn(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setLoaded({ client: activeClient, items: res.prompts });
        }
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [active, propPrompts, discussionClient]);

  if (propPrompts !== undefined) {
    return propPrompts;
  }
  return discussionClient !== undefined && loaded?.client === discussionClient ? loaded.items : [];
}
