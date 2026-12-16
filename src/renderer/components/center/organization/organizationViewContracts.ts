import type { DagRunState } from '../../../api/types';

export type AgentEngineKind = 'claude' | 'agy' | 'codex' | 'unknown';

export interface ResolvedAgentModelBadge {
  readonly engine: AgentEngineKind;
  readonly engineLabel: string;
  readonly modelId: string | null;
  readonly reasoning: string | null;
  readonly compactLabel: string;
  readonly shortModelLabel: string;
  readonly shortDisplayLabel?: string | undefined;
  readonly verifiedRuntimeModel?: string | null | undefined;
}

export interface TeamModelMixChip {
  readonly engine: AgentEngineKind;
  readonly label: string;
  readonly count: number;
}

export type TeamMemberLiveActivityStatus =
  | 'working'
  | 'queued'
  | 'completed'
  | 'failed'
  | 'idle';

export interface TeamMemberPromptEntry {
  readonly id: string;
  readonly seq: number | null;
  readonly fromUnitLabel: string;
  readonly fromTeamId: string | null;
  readonly kind: 'request' | 'feedback';
  readonly summary: string;
  readonly fullPromptText: string;
  readonly sha256: string | null;
  readonly verifiedReceipt: boolean;
  readonly timestampMs: number | null;
}

export interface TeamMemberOutgoingEntry {
  readonly id: string;
  readonly seq: number | null;
  readonly toUnitLabel: string;
  readonly toTeamId: string | null;
  readonly toProfileId: string | null;
  readonly kind: 'delivery' | 'request';
  readonly summary: string;
  readonly sha256: string | null;
  readonly timestampMs: number | null;
}

export interface TeamMemberLiveActivity {
  readonly participationId: string;
  readonly profileId: string | null;
  readonly displayName: string;
  readonly role: string | null;
  readonly personaSkillId: string | null;
  readonly isLeader: boolean;
  readonly modelBadge: ResolvedAgentModelBadge;
  readonly status: TeamMemberLiveActivityStatus;
  readonly rosterHandle: string | null;
  readonly turnsUsed: number;
  readonly liveStreamText: string | null;
  readonly deliverableMarkdown: string | null;
  readonly verdictOutcome: 'ACCEPTED' | 'REJECTED' | 'NEEDS_CHANGES' | null;
  readonly verdictRationale: string | null;
  readonly receivedPrompts: readonly TeamMemberPromptEntry[];
  readonly outgoingExchanges: readonly TeamMemberOutgoingEntry[];
  readonly updatedAtMs: number | null;
}

export interface TeamActiveTaskSummary {
  readonly dagRunId: string;
  readonly title: string;
  readonly runState: DagRunState;
  readonly isLive: boolean;
  readonly turnsUsed: number;
  readonly maxTurns: number;
  readonly workingMemberCount: number;
  readonly completedMemberCount: number;
  readonly totalParticipatingCount: number;
  readonly updatedAtMs: number;
}

export interface TeamActiveMissionBrief {
  readonly missionId: string;
  readonly purpose: string;
  readonly state: 'OPEN' | 'CLOSED';
  readonly planState: 'DRAFT' | 'STARTED' | 'DECIDED' | 'REPLANNED' | null;
  readonly createdAtMs: number;
}

export type TeamFolderLiveStatus =
  | 'working'
  | 'review'
  | 'completed'
  | 'idle'
  | 'retired';

export interface TeamInternalFlowNode {
  readonly nodeId: string;
  readonly kind: 'member' | 'external';
  readonly participationId: string | null;
  readonly profileId: string | null;
  readonly externalTeamId: string | null;
  readonly displayName: string;
  readonly roleLabel: string | null;
  readonly modelLabel: string;
  readonly status: TeamMemberLiveActivityStatus;
  readonly turnsUsed: number;
  readonly isLeader: boolean;
}

export interface TeamInternalFlowEdge {
  readonly edgeId: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly seq: number | null;
  readonly kind: CollaborationExchangeKind;
  readonly summary: string;
  readonly count: number;
  readonly inFlight: boolean;
  readonly timestampMs: number;
}

export interface TeamInternalFlowGraph {
  readonly nodes: readonly TeamInternalFlowNode[];
  readonly edges: readonly TeamInternalFlowEdge[];
}

export interface TeamFolderActivityProjection {
  readonly teamId: string;
  readonly teamName: string;
  readonly charterPurpose: string;
  readonly activeMission: TeamActiveMissionBrief | null;
  readonly status: TeamFolderLiveStatus;
  readonly workingCount: number;
  readonly modelMix: readonly TeamModelMixChip[];
  readonly currentTask: TeamActiveTaskSummary | null;
  readonly recentTasks: readonly TeamActiveTaskSummary[];
  readonly members: readonly TeamMemberLiveActivity[];
  readonly internalFlow?: TeamInternalFlowGraph | undefined;
}

export type CollaborationUnitKind = 'orchestrator' | 'team';

export interface CollaborationUnitNode {
  readonly unitId: string;
  readonly kind: CollaborationUnitKind;
  readonly teamId: string | null;
  readonly displayName: string;
  readonly subtitle: string;
  readonly modelLabel: string;
  readonly status: TeamFolderLiveStatus;
  readonly workingCount: number;
  readonly memberCount: number;
}

export type CollaborationExchangeKind = 'delivery' | 'request';

export interface CollaborationExchangeRecord {
  readonly id: string;
  readonly dagRunId: string;
  readonly runTitle: string;
  readonly seq: number | null;
  readonly kind: CollaborationExchangeKind;
  readonly fromUnitId: string;
  readonly fromUnitName: string;
  readonly fromMemberName: string;
  readonly toUnitId: string;
  readonly toUnitName: string;
  readonly toMemberName: string;
  readonly toTeamId: string | null;
  readonly toProfileId: string | null;
  readonly summary: string;
  readonly promptPreview: string;
  readonly sha256: string | null;
  readonly inFlight: boolean;
  readonly timestampMs: number;
}

export interface CollaborationDirectedEdge {
  readonly edgeId: string;
  readonly fromUnitId: string;
  readonly toUnitId: string;
  readonly deliveryCount: number;
  readonly requestCount: number;
  readonly dominantKind: CollaborationExchangeKind;
  readonly latestSummary: string;
  readonly inFlight: boolean;
  readonly latestTimestampMs: number;
  readonly exchanges: readonly CollaborationExchangeRecord[];
}

export interface OrganizationCollaborationGraph {
  readonly units: readonly CollaborationUnitNode[];
  readonly edges: readonly CollaborationDirectedEdge[];
  readonly exchanges: readonly CollaborationExchangeRecord[];
  readonly availableRuns: readonly TeamActiveTaskSummary[];
  readonly selectedRunId: string | null;
}

export interface OrganizationMultiTeamLaunchRequest {
  readonly organizationId: string;
  readonly teamIds: readonly string[];
  readonly title: string;
  readonly prompt: string;
}
