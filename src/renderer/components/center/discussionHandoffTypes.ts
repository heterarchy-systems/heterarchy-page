import type {
  DagBlueprintDraftItem,
  DiscussionPlanHandoffResponse,
  SkillPackageItem,
} from '../../api/types';
import type { ExecutionModelMode } from '../../config/executionModelMode';
import type { ModelAvailability } from '../../config/modelAvailability';
import type { LoadedModelCatalogSnapshot } from '../../config/modelCatalog';
import type { AgentProfileView, ApprovalMode, WorkspaceSkillView } from '../types/uiModels';
import type {
  DiscussionPlanningProgress,
  DiscussionPlanningTrace,
} from './DiscussionLivePlanningInspector';
import type { ComposerSelection } from './FloatingComposer';
import type { ComposerAgentSlotSpec } from './orchestrationPromptBuilders';
import { launchableTeamOptions, type OrganizationTeamOption } from './organizationTeamExecution';
import type { PlanExecutionStatusIndex } from './planExecutionStatus';

export type DiscussionHandoffStage = 'planning_review' | 'execution_setup';

export interface DiscussionPlannedExecutionPayload {
  readonly sessionId: string;
  readonly planId?: string | undefined;
  readonly executionMode: 'dag';
  readonly modelMode: ExecutionModelMode;
  readonly agentCount: number;
  readonly worktreeIsolated: boolean;
  readonly excludedModelIds: readonly string[];
  readonly agentSlots: readonly ComposerAgentSlotSpec[];
  readonly equippedSkillIds: readonly string[];
  readonly selection: ComposerSelection;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly promptText: string;
  readonly planTitle?: string | undefined;
  /** The chosen native organization team; absent when the run is staffed automatically. */
  readonly team?: { readonly organizationId: string; readonly teamId: string } | undefined;
  readonly replaceExistingExecution?: boolean | undefined;
  readonly replaceRunIds?: readonly string[] | undefined;
  readonly replaceThreadIds?: readonly string[] | undefined;
}

export interface DiscussionHandoffDefaults {
  readonly dagModelMode: ExecutionModelMode;
  readonly dagAgentCount: number;
  readonly worktreeIsolated: boolean;
  readonly dagExcludedModelIds: readonly string[];
  readonly dagAgentSlots: readonly ComposerAgentSlotSpec[];
  readonly approvalMode: ApprovalMode;
  readonly selectedProfileId: string | null;
}

export interface DiscussionHandoffLocalSnapshot {
  readonly draftKey: string;
  readonly editedPrompt: string;
  readonly additionalInstructions: string;
  readonly executionMode: 'dag';
  readonly dagModelMode: ExecutionModelMode;
  readonly dagAgentCount: number;
  readonly worktreeIsolated: boolean;
  readonly approvalMode: ApprovalMode;
  readonly dagExcludedModelIds: readonly string[];
  readonly dagAgentSlots: readonly ComposerAgentSlotSpec[];
  readonly equippedSkillIds: readonly string[];
  readonly selection: ComposerSelection;
  readonly traceExpanded: boolean;
  readonly slotsExpanded: boolean;
  readonly teamId?: string | null | undefined;
  readonly planViewMode?: 'preview' | 'edit' | undefined;
}

export interface DiscussionPlanLaunchRecord {
  readonly runId: string;
  readonly executionMode: string;
  readonly title: string;
  readonly launchedAtMs: number;
}

export interface DiscussionPlanHistoryEntry {
  readonly planId: string;
  readonly planTitle: string;
  readonly planPrompt: string;
  readonly recommendedMode: 'dag';
  readonly moderatorModel: string;
  readonly generatedAtMs: number;
  readonly launches?: readonly DiscussionPlanLaunchRecord[] | undefined;
}

export interface DiscussionHandoffPanelProps {
  readonly sessionId: string;
  readonly planDraft: DiscussionPlanHandoffResponse;
  readonly stage: DiscussionHandoffStage;
  readonly regenerating: boolean;
  readonly errorMessage: string | null;
  readonly activeWorkspaceName: string | null;
  readonly attachedSkillIds: readonly string[];
  readonly skills: readonly WorkspaceSkillView[];
  readonly skillPackages: readonly SkillPackageItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly mutationsLocked?: boolean | undefined;
  readonly defaults: DiscussionHandoffDefaults;
  readonly organizationTeams?: readonly OrganizationTeamOption[] | undefined;
  readonly planningProgress?: DiscussionPlanningProgress | null | undefined;
  readonly planningTrace?: DiscussionPlanningTrace | null | undefined;
  readonly persistedState?: DiscussionHandoffLocalSnapshot | null | undefined;
  readonly onPersistedStateChange?: ((snapshot: DiscussionHandoffLocalSnapshot) => void) | undefined;
  readonly activePlanId?: string | null | undefined;
  readonly planHistory?: readonly DiscussionPlanHistoryEntry[] | undefined;
  readonly executionStatusIndex?: PlanExecutionStatusIndex | undefined;
  readonly onSelectHistoryPlan?: ((planId: string) => void) | undefined;
  readonly onCancelPlanning?: (() => void) | undefined;
  readonly onChangeStage: (stage: DiscussionHandoffStage) => void;
  readonly onRegeneratePlan: (additionalInstructions?: string) => Promise<void>;
  readonly onPreviewCitedPath?: ((relativePath: string) => void) | undefined;
  readonly onLaunchPlannedExecution: (payload: DiscussionPlannedExecutionPayload) => Promise<void>;
  readonly onOpenBlueprintInStudio?: ((draft: DagBlueprintDraftItem) => void) | undefined;
  readonly onDismiss: () => void;
}

export function buildDefaultHandoffSelection(catalog: LoadedModelCatalogSnapshot): ComposerSelection {
  return {
    modelId: catalog.defaultModel.id,
    provider: catalog.defaultModel.provider,
    effect: catalog.defaultModel.defaultEffect,
    fastMode: false,
  };
}

/**
 * Native teams the handoff may staff, and the chosen one. A remembered choice that is no longer offered
 * (another organization selected, team retired or emptied) resolves to no team.
 */
export function resolveHandoffTeams(
  teams: readonly OrganizationTeamOption[],
  selectedTeamId: string | null,
): {
  readonly launchable: readonly OrganizationTeamOption[];
  readonly selected: OrganizationTeamOption | null;
  readonly target: NonNullable<DiscussionPlannedExecutionPayload['team']> | null;
} {
  const launchable = launchableTeamOptions(teams);
  const selected = launchable.find((team) => team.teamId === selectedTeamId) ?? null;
  const target =
    selected === null ? null : { organizationId: selected.organizationId, teamId: selected.teamId };
  return { launchable, selected, target };
}

export const COMPACT_AGENT_COUNTS = [2, 3, 4, 5, 6, 7, 8] as const;

export const MODEL_MODE_PILLS = [
  { value: 'mixed', labelKey: 'discussionOutcome.handoff.modelModeMixed' },
  { value: 'gpt', labelKey: 'discussionOutcome.handoff.modelModeGpt' },
  { value: 'gemini', labelKey: 'discussionOutcome.handoff.modelModeGemini' },
  { value: 'claude', labelKey: 'discussionOutcome.handoff.modelModeClaude' },
] as const satisfies readonly { readonly value: ExecutionModelMode; readonly labelKey: string }[];
