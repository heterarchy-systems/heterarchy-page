import type {
  LocationId,
  LocationRevision,
  RequestId,
  ScopeRevision,
  WorkspaceId,
  WorkspaceRevision,
} from '../../shared/ids';
import type {
  CliEngine,
  ComposerApprovalMode,
  ComposerSlotRole,
  ConsoleChatApprovalMode,
  ForgeWorkspaceScope,
  SwarmChannel,
  SwarmExecutionPermissions,
  SwarmMember,
  SwarmRun,
  SwarmRunMode,
  SwarmWorkspaceQueryScope,
} from './types';

export type WorkspaceQueryScope = SwarmWorkspaceQueryScope;

export type SwarmDriverStatus = 'RUNNING' | 'PAUSED' | 'IDLE';

export type SwarmExecutionStyle = 'AUTONOMOUS' | 'STAGED_DAG_WAVES' | 'MANUAL_ROSTER';

export type SwarmTerminalDisposition =
  | 'DELIVERED'
  | 'NEEDS_USER_DECISION'
  | 'HOLD_UNRESOLVED';

export type LaunchSwarmAgentSlotRole = 'COORDINATOR' | 'WORKER' | 'VERIFIER' | 'HELPER';

export interface LaunchSwarmAgentSlot {
  readonly role: LaunchSwarmAgentSlotRole;
  readonly provider: CliEngine | 'auto';
  readonly modelId: string;
  readonly effect: string;
  readonly objective?: string | undefined;
  readonly allowSubagents?: boolean | undefined;
  readonly writeFiles?: readonly string[] | undefined;
}

export interface LaunchSwarmRunRequest {
  readonly requestId: RequestId;
  readonly title?: string | undefined;
  readonly prompt: string;
  readonly mode: SwarmRunMode;
  readonly executionStyle?: SwarmExecutionStyle | undefined;
  readonly count: number;
  readonly coordinatorProvider: CliEngine;
  readonly coordinatorModelId: string;
  readonly coordinatorEffect: string;
  readonly agentSlots?: readonly LaunchSwarmAgentSlot[] | undefined;
  readonly excludedModels?: readonly string[] | undefined;
  readonly approvalMode?: ConsoleChatApprovalMode | undefined;
  readonly permissions?: SwarmExecutionPermissions | undefined;
  readonly defaultWorktreePath: string;
  readonly scope?: WorkspaceQueryScope | undefined;
  readonly forgeSessionId?: string | undefined;
  readonly participantId?: string | undefined;
  readonly startFromWaveIndex?: number | undefined;
  readonly priorWaveContext?: string | undefined;
  readonly reusedRosterNames?: readonly string[] | undefined;
}

export interface LaunchSwarmRunResponse {
  readonly run: SwarmRun;
  readonly mainChannel: SwarmChannel;
  readonly members: readonly SwarmMember[];
  readonly driverStatus: SwarmDriverStatus;
  readonly replayed: boolean;
}

export interface PauseSwarmRunRequest {
  readonly requestId?: RequestId | undefined;
}

export interface ResumeSwarmRunRequest {
  readonly requestId: RequestId;
  readonly defaultWorktreePath: string;
  readonly approvalMode?: ConsoleChatApprovalMode | undefined;
  readonly permissions?: SwarmExecutionPermissions | undefined;
  readonly excludedModels?: readonly string[] | undefined;
  readonly forgeSessionId?: string | undefined;
}

export interface SwarmDriverControlResponse {
  readonly run: SwarmRun;
  readonly members: readonly SwarmMember[];
  readonly driverStatus: SwarmDriverStatus;
  readonly terminalDisposition?: SwarmTerminalDisposition | null | undefined;
  readonly terminalSummary?: string | null | undefined;
}

export interface ConsoleLaunchRegisteredScopeInput {
  readonly workspaceId: WorkspaceId;
  readonly revision: ScopeRevision;
  readonly locationId: LocationId;
  readonly locationRevision: LocationRevision;
  readonly workspaceRevision: WorkspaceRevision;
  readonly locator: string;
  readonly active: boolean;
}

export interface ConsoleLaunchAuthorityInput {
  readonly writerLeaseId: string;
  readonly expectedLeaseRevision: number;
  readonly participantId: string;
}

export interface ConsoleLaunchDagTargetInput {
  readonly goalId: string;
  readonly nodeId?: string | null | undefined;
  readonly declaredWriteManifestBlake3Hex?: string | null | undefined;
}

export interface ConsoleLaunchAgentSlotInput {
  readonly role: ComposerSlotRole;
  readonly rosterName?: string | null | undefined;
  readonly provider: CliEngine | 'auto';
  readonly modelId: string;
  readonly effect: string;
  readonly objective?: string | null | undefined;
  readonly allowSubagents: boolean;
  readonly writeFiles?: readonly string[] | null | undefined;
}

export interface ConsoleLaunchSwarmRequest {
  readonly requestId: RequestId;
  readonly prompt: string;
  readonly scope: ForgeWorkspaceScope;
  readonly count: number;
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
  readonly title?: string | null | undefined;
  readonly registeredScope?: ConsoleLaunchRegisteredScopeInput | null | undefined;
  readonly authority?: ConsoleLaunchAuthorityInput | null | undefined;
  readonly mode?: SwarmRunMode | null | undefined;
  readonly dagTarget?: ConsoleLaunchDagTargetInput | null | undefined;
  readonly stagedDagWaves?: boolean | undefined;
  readonly autonomousCoordinator?: boolean | undefined;
  readonly approvalMode?: ComposerApprovalMode | ConsoleChatApprovalMode | null | undefined;
  readonly agentSlots?: readonly ConsoleLaunchAgentSlotInput[] | null | undefined;
  readonly excludedModelIds?: readonly string[] | null | undefined;
  readonly workspaceHostPath?: string | null | undefined;
  readonly startFromWaveIndex?: number | null | undefined;
  readonly priorWaveContext?: string | null | undefined;
  readonly reusedRosterNames?: readonly string[] | null | undefined;
}

export interface ConsoleLaunchSwarmResponse {
  readonly run: SwarmRun;
  readonly mainChannel: SwarmChannel;
  readonly members: readonly SwarmMember[];
  readonly driverStatus: SwarmDriverStatus;
  readonly replayed: boolean;
  readonly registeredScope: WorkspaceQueryScope;
}
