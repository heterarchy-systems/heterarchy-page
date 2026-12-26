// Domain API types (discussion) — split from src/renderer/api/types.ts.


import type { DagBlueprintHandoff } from '../dagConvergenceTypes';
import type { DiscussionAppliedPersonas, DiscussionContextPreset, DiscussionHarnessRole, DiscussionModelsSpec, DiscussionRequestedPersonas, DiscussionRole, DiscussionRound1Mode, DiscussionSystemHarness } from '../discussionAssistantTypes';
import type { DiscussionCompactionItem, DiscussionHarnessContextBudgets, DiscussionInterventionKind, DiscussionInterventionLifecycle, DiscussionMultipartySessionFields, DiscussionPauseResolutionAction, DiscussionReferenceScopeInput, ParticipantModelSwapInput } from '../discussionMultipartyTypes';
import type { ConsoleChatEvent, ConsoleChatLiveEvent } from './consoleChat';
import type { DagRunRoleKind, DiscussionAdrReceipt, DiscussionCitationKind, DiscussionHandoffRecommendedMode, DiscussionSessionStatus, DiscussionStepStatus } from './primitives';

export type { DiscussionAppliedPersona, DiscussionAppliedPersonas, DiscussionContextPreset, DiscussionDebaterRole, DiscussionExtraDebaterRole, DiscussionHarnessRole, DiscussionModelsSpec, DiscussionRequestedPersonas, DiscussionRole, DiscussionRound1Mode, DiscussionSeatAssistantSpec, DiscussionSeatProvider, DiscussionSeatSpec, DiscussionSystemHarness } from '../discussionAssistantTypes';
export type * from '../discussionMultipartyTypes';

export interface DiscussionHarnessPresetSummary {
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly defaultMaxRounds: number;
}

export interface DiscussionConvergenceGateHarness {
  readonly concludedTag: string;
  readonly continueTag: string;
  readonly gateInstructionTemplate: string;
  readonly finalSynthesisInstruction: string;
}

export interface DiscussionInjectedSteeringStep {
  readonly role: DiscussionHarnessRole;
  readonly shortLabel: string;
  readonly title: string;
  readonly instruction: string;
}

export interface DiscussionInitialStepTemplate {
  readonly stepIndex: number;
  readonly round: number;
  readonly role: DiscussionHarnessRole;
  readonly opening: boolean;
  readonly blindParallel?: boolean | undefined;
  readonly convergenceGate: boolean;
  readonly shortLabel: string;
  readonly title: string;
  readonly instruction: string;
}

export interface DiscussionAdaptiveStepTemplate {
  readonly role: DiscussionHarnessRole;
  readonly convergenceGate: boolean;
  readonly shortLabel: string;
  readonly title: string;
  readonly finalShortLabel: string | null;
  readonly finalTitle: string | null;
  readonly instruction: string;
}

export interface DiscussionFollowupStepTemplate {
  readonly role: DiscussionHarnessRole;
  readonly convergenceGate: boolean;
  readonly shortLabel: string;
  readonly title: string;
  readonly instruction: string;
}

export interface DiscussionHarnessTemplate {
  readonly schemaVersion: number;
  readonly harnessId: string;
  readonly version: string;
  readonly activePresetId: string;
  readonly presets: readonly DiscussionHarnessPresetSummary[];
  readonly defaultMaxRounds: number;
  readonly system: DiscussionSystemHarness;
  readonly convergenceGate: DiscussionConvergenceGateHarness;
  readonly initialSteps: readonly DiscussionInitialStepTemplate[];
  readonly adaptiveRoundSteps: readonly DiscussionAdaptiveStepTemplate[];
  readonly humanFollowupSteps: readonly DiscussionFollowupStepTemplate[];
  readonly injectedSteeringStep: DiscussionInjectedSteeringStep;
  readonly contextBudgets?: DiscussionHarnessContextBudgets | null | undefined;
}

export interface CreateDiscussionSessionRequest {
  readonly requestId: string | null;
  readonly goal: string;
  readonly presetId: string | null;
  readonly maxRounds: number | null;
  readonly models: DiscussionModelsSpec;
  readonly round1Mode?: DiscussionRound1Mode | null | undefined;
  readonly moderatorSystemPromptId?: string | null | undefined;
  readonly referenceScope?: DiscussionReferenceScopeInput | null | undefined;
  readonly personas?: DiscussionRequestedPersonas | null | undefined;
  readonly enableWebSearch: boolean;
  readonly enableUiMockups?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly attachedSkills: readonly string[];
  readonly imagePaths?: readonly string[] | undefined;
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspacePath: string | null;
}

export interface DiscussionPlanLaunchPatch {
  readonly planId?: string | null | undefined;
  readonly runId: string;
  readonly executionMode: string;
  readonly title: string;
  readonly launchedAtMs?: number | null | undefined;
}

export interface UpdateDiscussionSessionRequest {
  readonly title?: string | null | undefined;
  readonly favorite?: boolean | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly planLaunch?: DiscussionPlanLaunchPatch | null | undefined;
}

export interface DiscussionExtensionDecisionRequest {
  readonly approve: boolean;
  readonly extraRounds?: number | null | undefined;
}

export type DiscussionEpochTerminationReason =
  | 'converged'
  | 'max_rounds_reached'
  | 'user_stopped'
  | 'failed';

export type DiscussionConsensusOutcome =
  | 'explicit_consensus'
  | 'remaining_disagreement'
  | 'insufficient_evidence';

export interface DiscussionEpochCompletion {
  readonly epochNumber: number;
  readonly conclusionTurnSeq: number;
  readonly endedAtMs: number;
  readonly terminationReason: DiscussionEpochTerminationReason;
  readonly consensusOutcome: DiscussionConsensusOutcome;
  readonly hasConcreteDisagreement: boolean;
  readonly summaryHeadline: string;
}

export interface DiscussionPendingExtension {
  readonly epochNumber: number;
  readonly suggestedExtraRounds: number;
  readonly reason: string;
  readonly triggerKind: string;
  readonly requestedAtMs: number;
}

export type DiscussionInterventionDisposition = 'current_epoch' | 'next_epoch';

export interface DiscussionInterventionReceipt {
  readonly requestId: string;
  readonly assignedEpoch: number;
  readonly disposition: DiscussionInterventionDisposition;
  readonly committedAtMs: number;
  readonly summaryHeadline: string;
  readonly kind?: DiscussionInterventionKind | null | undefined;
  readonly lifecycle?: DiscussionInterventionLifecycle | null | undefined;
  readonly expectedBoundary?: string | null | undefined;
}

export interface DiscussionPlanLaunchRecord {
  readonly runId: string;
  readonly executionMode: string;
  readonly title: string;
  readonly launchedAtMs: number;
}

export interface DiscussionPlanHistoryItem {
  readonly planId: string;
  readonly planTitle: string;
  readonly planPrompt: string;
  readonly recommendedMode: DiscussionHandoffRecommendedMode;
  readonly moderatorModel: string;
  readonly citedPaths: readonly string[];
  readonly dagBlueprint?: DagBlueprintHandoff | null | undefined;
  readonly generatedAtMs: number;
  readonly launches: readonly DiscussionPlanLaunchRecord[];
}

export interface ResumeDiscussionSessionRequest {
  readonly models?: DiscussionModelsSpec | null | undefined;
  readonly participantModelSwaps?: readonly ParticipantModelSwapInput[] | undefined;
  readonly pauseResolution?: DiscussionPauseResolutionAction | null | undefined;
  readonly extraCallBudget?: number | null | undefined;
}

export interface ForkDiscussionSessionRequest {
  readonly upToTurnSeq: number;
  readonly upToPhaseId?: string | null | undefined;
  readonly branchLabel: string;
  readonly steeringPrompt?: string | null | undefined;
  readonly models?: DiscussionModelsSpec | null | undefined;
  readonly moderatorSystemPromptId?: string | null | undefined;
  readonly applyCurrentPromptBundle?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
}

export interface PlanDiscussionHandoffRequest {
  readonly additionalInstructions?: string | null | undefined;
}

export interface DiscussionPlanHandoffResponse {
  readonly sessionId: string;
  readonly planId?: string | null | undefined;
  readonly moderatorModel: string;
  readonly planTitle: string;
  readonly planPrompt: string;
  readonly recommendedMode: DiscussionHandoffRecommendedMode;
  readonly citedPaths: readonly string[];
  readonly dagBlueprint?: DagBlueprintHandoff | null | undefined;
  readonly generatedAtMs: number;
}

export interface DiscussionPlanHandoffStartedEvent {
  readonly sessionId: string;
  readonly runId: string;
  readonly moderatorModel: string;
  readonly effect: string;
  readonly turnCount: number;
  readonly citedPaths: readonly string[];
  readonly promptChars: number;
  readonly startedAtMs: number;
}

export interface DiscussionPlanHandoffLiveEvent {
  readonly sessionId: string;
  readonly runId: string;
  readonly elapsedMs: number;
  readonly event: ConsoleChatLiveEvent;
}

export interface DiscussionPlanHandoffErrorEvent {
  readonly sessionId: string;
  readonly code: string;
  readonly message: string;
  readonly retryable: boolean;
}

export type DiscussionPlanHandoffStreamFrame =
  | { readonly kind: 'started'; readonly data: DiscussionPlanHandoffStartedEvent }
  | { readonly kind: 'live_event'; readonly data: DiscussionPlanHandoffLiveEvent }
  | { readonly kind: 'done'; readonly data: DiscussionPlanHandoffResponse }
  | { readonly kind: 'error'; readonly data: DiscussionPlanHandoffErrorEvent };

export interface CreateDiscussionAdrDraftRequest {
  readonly projectSlug?: string | null | undefined;
}

export interface DiscussionAdrDraftResponse {
  readonly sessionId: string;
  readonly moderatorModel: string;
  readonly title: string;
  readonly suggestedPath: string;
  readonly tags: readonly string[];
  readonly markdownBody: string;
  readonly approvalToken: string;
  readonly generatedAtMs: number;
}

export interface CommitDiscussionAdrRequest {
  readonly title: string;
  readonly path: string;
  readonly project?: string | null | undefined;
  readonly tags: readonly string[];
  readonly markdownBody: string;
  readonly approvalToken: string;
  readonly humanApproved: boolean;
}

export interface CommitDiscussionAdrResponse {
  readonly sessionId: string;
  readonly receipt: DiscussionAdrReceipt;
}

export interface VerifyDiscussionCitationsRequest {
  readonly workspacePath: string;
  readonly targets: readonly string[];
}

export interface DiscussionCitationCheckItem {
  readonly rawTarget: string;
  readonly kind: DiscussionCitationKind;
  readonly verified: boolean;
  readonly relativePath: string | null;
  readonly startLine: number | null;
  readonly endLine: number | null;
  readonly totalLines: number | null;
  readonly reason: string | null;
}

export interface VerifyDiscussionCitationsResponse {
  readonly items: readonly DiscussionCitationCheckItem[];
}

export interface ReadDiscussionSourceSnippetRequest {
  readonly workspacePath: string;
  readonly relativePath: string;
  readonly startLine?: number | null | undefined;
  readonly endLine?: number | null | undefined;
}

export interface DiscussionSourceSnippetLine {
  readonly lineNumber: number;
  readonly content: string;
}

export interface DiscussionSourceSnippetResponse {
  readonly relativePath: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly totalLines: number;
  readonly lines: readonly DiscussionSourceSnippetLine[];
}

export interface DiscussionStepRecord {
  readonly stepIndex: number;
  readonly round: number;
  readonly role: DiscussionHarnessRole;
  readonly opening: boolean;
  readonly blindParallel?: boolean | undefined;
  readonly convergenceGate: boolean;
  readonly isSteering: boolean;
  readonly shortLabel: string;
  readonly title: string;
  readonly instruction: string;
  readonly status: DiscussionStepStatus;
}

export interface DiscussionActiveStepRecord {
  readonly stepIndex: number;
  readonly role: DiscussionHarnessRole;
  readonly model: string;
  readonly label: string;
  readonly title: string;
  readonly round: number;
  readonly participantId?: string | null | undefined;
  readonly phaseId?: string | null | undefined;
}

export interface DiscussionTurnRecord {
  readonly turnSeq: number;
  readonly role: DiscussionRole;
  readonly model: string;
  readonly text: string;
  readonly reasoningSummary: string | null;
  readonly jobId: string;
  readonly roundIndex: number;
  readonly stepLabel: string | null;
  readonly isSteering: boolean;
  readonly latencyMs?: number | null | undefined;
  readonly events: readonly ConsoleChatEvent[];
  readonly createdAtMs: number;
}

export type DiscussionOpener =
  | {
      readonly kind: 'member';
      readonly rosterName: string;
      readonly roleKind: DagRunRoleKind;
    }
  | { readonly kind: 'operator' };

/** Who opened the discussion and why. Absent for rooms the owner, a schedule or a fork started. */
export interface DiscussionOrigin {
  /** Written by the opener, so it is shown as plain text only. */
  readonly purpose: string;
  readonly openedBy: DiscussionOpener;
}

export interface DiscussionSessionResponse extends DiscussionMultipartySessionFields {
  readonly sessionId: string;
  readonly requestId: string;
  readonly title: string;
  readonly goal: string;
  readonly presetId: string;
  readonly harnessVersion: string;
  readonly status: DiscussionSessionStatus;
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspacePath: string | null;
  readonly models: DiscussionModelsSpec;
  readonly round1Mode?: DiscussionRound1Mode | null | undefined;
  readonly personas?: DiscussionAppliedPersonas | undefined;
  readonly attachedSkills: readonly string[];
  readonly imagePaths?: readonly string[] | undefined;
  readonly enableWebSearch: boolean;
  readonly enableUiMockups?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly roundCounter: number;
  readonly maxRounds: number;
  readonly steps: readonly DiscussionStepRecord[];
  readonly activeStep: DiscussionActiveStepRecord | null;
  readonly activeSteps?: readonly DiscussionActiveStepRecord[] | undefined;
  readonly turns: readonly DiscussionTurnRecord[];
  readonly liveEvents: readonly ConsoleChatLiveEvent[];
  readonly unavailableMessage: string | null;
  readonly stoppedByUser: boolean;
  readonly pendingInterventionsCount: number;
  readonly favorite: boolean;
  readonly revision: number;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly origin?: DiscussionOrigin | null | undefined;
  readonly quotaExhaustedRole?: DiscussionHarnessRole | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly compactions?: readonly DiscussionCompactionItem[] | undefined;
  readonly epochCompletions?: readonly DiscussionEpochCompletion[] | undefined;
  readonly latestCompletion?: DiscussionEpochCompletion | null | undefined;
  readonly pendingExtension?: DiscussionPendingExtension | null | undefined;
  readonly lastInterventionReceipt?: DiscussionInterventionReceipt | null | undefined;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
  readonly startedAtMs: number;
  readonly stepStartedAtMs: number | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface DiscussionSessionSummary {
  readonly sessionId: string;
  readonly title: string;
  readonly goal: string;
  readonly presetId: string;
  readonly status: DiscussionSessionStatus;
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspacePath: string | null;
  readonly models: DiscussionModelsSpec;
  readonly round1Mode?: DiscussionRound1Mode | null | undefined;
  readonly attachedSkills: readonly string[];
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly roundCounter: number;
  readonly maxRounds: number;
  readonly turnCount: number;
  readonly unavailableMessage: string | null;
  readonly stoppedByUser: boolean;
  readonly favorite: boolean;
  readonly revision: number;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly origin?: DiscussionOrigin | null | undefined;
  readonly latestCompletion?: DiscussionEpochCompletion | null | undefined;
  readonly pendingExtension?: DiscussionPendingExtension | null | undefined;
  readonly planCount?: number | undefined;
  readonly startedAtMs: number;
  readonly stepStartedAtMs: number | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface DiscussionListResponse {
  readonly sessions: readonly DiscussionSessionSummary[];
}

export interface DiscussionDeleteResponse {
  readonly sessionId: string;
  readonly deleted: boolean;
}

export interface DiscussionStreamLiveEvent {
  readonly sessionId: string;
  readonly revision: number;
  readonly stepIndex: number;
  readonly role: DiscussionHarnessRole;
  readonly event: ConsoleChatLiveEvent;
}

export interface DiscussionStreamDone {
  readonly sessionId: string;
  readonly revision: number;
  readonly status: DiscussionSessionStatus;
}

export type DiscussionStreamFrame =
  | { readonly kind: 'snapshot'; readonly session: DiscussionSessionResponse }
  | { readonly kind: 'live_event'; readonly liveEvent: DiscussionStreamLiveEvent }
  | { readonly kind: 'done'; readonly done: DiscussionStreamDone };
