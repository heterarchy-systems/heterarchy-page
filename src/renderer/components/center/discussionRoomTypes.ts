import type { Ref } from 'react';
import type { ScheduledModelSelection } from '../../api/scheduledActionBuilder';
import type {
  CliSettingsResponse,
  CreateScheduleRequest,
  DiscussionCompactionItem,
  DiscussionPersonaItem,
  ForgeWorkspaceScope,
  ModeratorSystemPromptItem,
  ScheduledJobItem,
  SkillPackageItem,
  UpsertDiscussionPersonaRequest,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
} from '../../api/types';
import type { CliQuotaUsage } from '../../api/useCliQuotaUsage';
import type { ModelAvailability } from '../../config/modelAvailability';
import type { DagBlueprintDraftItem } from '../../api/types';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import type { DiscussionDebaterRole } from './discussionAssistantConfig';
import type {
  DiscussionHandoffDefaults,
  DiscussionPlannedExecutionPayload,
} from './DiscussionHandoffPanel';
import type { DiscussionSessionV2Meta } from './discussionRoomMultipartyHelpers';
import type { DiscussionSeatProfileIdsMap } from './discussionRoundtableSeats';
import type {
  DiscussionCitationPreviewParams,
  DiscussionRightTabId,
  DiscussionSessionSnapshot,
} from './discussionSessionTypes';
import type { OrganizationTeamOption } from './organizationTeamExecution';
import type { PlanExecutionStatusIndex } from './planExecutionStatus';
import type {
  ConsoleChatLiveEvent,
  DiscussionActiveStep,
  DiscussionRequest,
  DiscussionResult,
  DiscussionRoomClient,
  DiscussionStepSpec,
  DiscussionTurn,
} from './runDiscussion';

export const DEFAULT_HANDOFF_DEFAULTS: DiscussionHandoffDefaults = {
  dagModelMode: 'mixed',
  dagAgentCount: 3,
  worktreeIsolated: true,
  dagExcludedModelIds: [],
  dagAgentSlots: [],
  approvalMode: 'approve_for_me',
  selectedProfileId: null,
};

export const DEFAULT_SEAT_PROFILE_IDS: DiscussionSeatProfileIdsMap = {
  a: null,
  moderator: null,
  b: null,
};

export const EMPTY_DEBATER_SKILLS: Readonly<Record<DiscussionDebaterRole, readonly string[]>> = {
  a: [],
  b: [],
  c: [],
  d: [],
  e: [],
};

export type DiscussionState =
  | { readonly kind: 'idle'; readonly notice?: string | undefined }
  | {
      readonly kind: 'running';
      readonly sessionId: string | null;
      readonly request: DiscussionRequest;
      readonly steps: readonly DiscussionStepSpec[];
      readonly turns: readonly DiscussionTurn[];
      readonly liveEvents: readonly ConsoleChatLiveEvent[];
      readonly liveEventsByStep: Readonly<Record<number, readonly ConsoleChatLiveEvent[]>>;
      readonly startedAtMs: number;
      readonly stepStartedAtMs: number;
      readonly activeStep: DiscussionActiveStep;
      readonly activeSteps: readonly DiscussionActiveStep[];
      readonly roundCounter: number;
      readonly v2?: DiscussionSessionV2Meta | undefined;
    }
  | {
      readonly kind: 'result';
      readonly sessionId: string;
      readonly request: DiscussionRequest;
      readonly steps: readonly DiscussionStepSpec[];
      readonly result: DiscussionResult;
      readonly roundCounter: number;
      readonly v2?: DiscussionSessionV2Meta | undefined;
    }
  | {
      readonly kind: 'unavailable';
      readonly sessionId: string | null;
      readonly request: DiscussionRequest;
      readonly steps: readonly DiscussionStepSpec[];
      readonly message: string;
      readonly stoppedByUser?: boolean | undefined;
      readonly roundCounter: number;
      readonly v2?: DiscussionSessionV2Meta | undefined;
    };

export interface DiscussionRoomHandle {
  readonly restoreSession: (session: DiscussionSessionSnapshot) => void;
  readonly scrollToTurnSeq?: ((turnSeq: number) => void) | undefined;
  readonly updateCompactions?:
    | ((sessionId: string, compactions: readonly DiscussionCompactionItem[]) => void)
    | undefined;
  readonly triggerAdrDraft?: (() => void) | undefined;
  readonly openCitationPreview?:
    | ((params: {
        readonly targetLabel: string;
        readonly relativePath: string;
        readonly startLine: number | null;
        readonly endLine: number | null;
      }) => void)
    | undefined;
}

export interface DiscussionRoomProps {
  readonly active: boolean;
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeWorkspaceName?: string | null | undefined;
  readonly activeWorkspacePath?: string | null | undefined;
  readonly activeWorkspaceScope?: ForgeWorkspaceScope | null | undefined;
  readonly scheduleDefaultSelection?: ScheduledModelSelection | undefined;
  readonly onCreateSchedule?:
    | ((request: CreateScheduleRequest) => Promise<readonly ScheduledJobItem[] | undefined>)
    | undefined;
  readonly onOpenScheduledView?: (() => void) | undefined;
  readonly newSessionNonce?: number | undefined;
  readonly controllerRef?: Ref<DiscussionRoomHandle> | undefined;
  readonly onSessionChange?: ((snapshot: DiscussionSessionSnapshot) => void) | undefined;
  readonly onClearActiveSession?: (() => void) | undefined;
  readonly skills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly discussionPersonas?: readonly DiscussionPersonaItem[] | undefined;
  readonly moderatorSystemPrompts?: readonly ModeratorSystemPromptItem[] | undefined;
  readonly onUpsertPersona?: ((request: UpsertDiscussionPersonaRequest) => Promise<void>) | undefined;
  readonly onDeletePersona?: ((personaId: string) => Promise<void>) | undefined;
  readonly onOpenPersonaSettings?: (() => void) | undefined;
  readonly onOpenSourcesSidebar?: (() => void) | undefined;
  readonly handoffDefaults?: DiscussionHandoffDefaults | undefined;
  readonly planExecutionStatusIndex?: PlanExecutionStatusIndex | undefined;
  readonly onLaunchPlannedExecution?:
    | ((payload: DiscussionPlannedExecutionPayload) => Promise<void>)
    | undefined;
  readonly onOpenBlueprintInStudio?: ((draft: DagBlueprintDraftItem) => void) | undefined;
  readonly quotaUsage?: CliQuotaUsage | undefined;
  readonly cliSettings?: CliSettingsResponse | null | undefined;
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly organizationTeams?: readonly OrganizationTeamOption[] | undefined;
  readonly onRefreshAvailability?: (() => void) | undefined;
  readonly discussionClient?: DiscussionRoomClient | undefined;
  readonly focusTurnSeq?: number | null | undefined;
  readonly focusTurnNonce?: number | undefined;
  readonly allSessions?: readonly DiscussionSessionSnapshot[] | undefined;
  readonly compactionBusy?: boolean | undefined;
  readonly externalRightTabRequest?: { readonly tab: DiscussionRightTabId; readonly nonce: number } | null | undefined;
  readonly onSelectSession?: ((sessionId: string) => void) | undefined;
  readonly onCreateCompaction?: ((sessionId: string, focusNote?: string | null) => Promise<void>) | undefined;
  readonly onVerifyCitations?: ((request: VerifyDiscussionCitationsRequest, signal?: AbortSignal) => Promise<VerifyDiscussionCitationsResponse>) | undefined;
  readonly onOpenCitationPreview?: ((params: DiscussionCitationPreviewParams) => void) | undefined;
}

export interface SkillTriggerMatch {
  readonly prefix: '$' | '/';
  readonly query: string;
  readonly startIndex: number;
}
