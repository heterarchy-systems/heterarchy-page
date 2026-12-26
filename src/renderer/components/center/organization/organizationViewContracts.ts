import type { SnapshotId, WorkspaceId } from '../../../../shared/ids';
import type { DagRunState, ExecutionSnapshotFilterParams } from '../../../api/types';
import type { OrganizationCollabCandidateIntent } from '../../../api/organizationCollabTypes';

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
  readonly fullPromptText: string;
  readonly verifiedReceipt: boolean;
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
  readonly workspaceId?: WorkspaceId | null | undefined;
  readonly activeSnapshotId?: SnapshotId | null | undefined;
  readonly latestSnapshotId?: SnapshotId | null | undefined;
  readonly snapshotFilter?: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | null | undefined;
  readonly liveStreamText: string | null;
  readonly deliverableMarkdown: string | null;
  readonly verdictOutcome: 'ACCEPTED' | 'REJECTED' | 'NEEDS_CHANGES' | null;
  readonly verdictRationale: string | null;
  readonly receivedPrompts: readonly TeamMemberPromptEntry[];
  readonly outgoingExchanges: readonly TeamMemberOutgoingEntry[];
  readonly updatedAtMs: number | null;
}

export interface TeamTaskWaitingReason {
  readonly kind: 'human_review' | 'paused';
  readonly detail: string | null;
}

export interface TeamActiveTaskSummary {
  readonly dagRunId: string;
  readonly entryKind?: 'collab_session' | 'dag_run' | undefined;
  readonly collabSessionId?: string | undefined;
  /** Authoritative Orchestration owner scope for stop controls. */
  readonly ownerTeamId?: string | null | undefined;
  readonly ownerOrganizationId?: string | null | undefined;
  readonly title: string;
  readonly runState: DagRunState;
  readonly isLive: boolean;
  readonly turnsUsed: number;
  readonly maxTurns: number;
  readonly workingMemberCount: number;
  readonly completedMemberCount: number;
  readonly totalParticipatingCount: number;
  readonly updatedAtMs: number;
  readonly latestMemberUpdateAtMs?: number | null | undefined;
  readonly latestEventAtMs?: number | null | undefined;
  readonly latestOutcomeAtMs?: number | null | undefined;
  readonly waitingReason?: TeamTaskWaitingReason | null | undefined;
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

export type OfficialExternalPacketKind =
  | 'CEO_DISPATCH'
  | 'EXECUTIVE_REPORT'
  | 'PEER_HANDOFF'
  | 'PEER_REJECTION'
  | 'CEO_ARBITRATION';

export type OrganizationCollabSelectionMode = 'CEO_AUTONOMOUS' | 'EXPLICIT_TEAMS';

export interface TeamOfficialExecutiveReportView {
  readonly packetId: string;
  readonly seq: number | null;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly decisionRequest: string | null;
  readonly riskAndStatus: string | null;
  readonly createdAtMs: number;
}

export interface TeamOfficialPeerPacketView {
  readonly packetId: string;
  readonly seq: number | null;
  readonly packetKind: 'PEER_HANDOFF' | 'PEER_REJECTION';
  readonly direction: 'OUTGOING' | 'INCOMING';
  readonly peerTeamId: string | null;
  readonly peerTeamName: string;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly acceptanceCriteria: readonly string[];
  readonly worktreeSnapshotOid: string | null;
  readonly createdAtMs: number;
}

export interface TeamOfficialOutboxView {
  readonly executiveReport: TeamOfficialExecutiveReportView | null;
  readonly peerPackets: readonly TeamOfficialPeerPacketView[];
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
  readonly officialOutbox?: TeamOfficialOutboxView | undefined;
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
  readonly hasActiveLeader?: boolean | undefined;
  readonly leaderName?: string | null | undefined;
  readonly leaderModelLabel?: string | null | undefined;
}

export type CollaborationExchangeKind = 'delivery' | 'request' | 'verdict';

export interface CollaborationExchangeRecord {
  readonly id: string;
  readonly dagRunId: string;
  readonly runTitle: string;
  readonly seq: number | null;
  readonly kind: CollaborationExchangeKind;
  readonly packetKind?: OfficialExternalPacketKind | undefined;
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
  readonly fullPromptText: string;
  readonly verifiedReceipt: boolean;
  readonly bodyMarkdown?: string | null | undefined;
  readonly decisionRequest?: string | null | undefined;
  readonly riskAndStatus?: string | null | undefined;
  readonly acceptanceCriteria?: readonly string[] | undefined;
  readonly worktreeSnapshotOid?: string | null | undefined;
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
  readonly packetKind?: OfficialExternalPacketKind | undefined;
  readonly latestSummary: string;
  readonly bodyMarkdown?: string | null | undefined;
  readonly decisionRequest?: string | null | undefined;
  readonly riskAndStatus?: string | null | undefined;
  readonly acceptanceCriteria?: readonly string[] | undefined;
  readonly worktreeSnapshotOid?: string | null | undefined;
  readonly inFlight: boolean;
  readonly latestTimestampMs: number;
  readonly exchanges: readonly CollaborationExchangeRecord[];
}

export interface ActiveOrganizationCollabSessionSummary {
  readonly collabSessionId: string;
  readonly title: string;
  readonly state: string;
  readonly selectionMode: OrganizationCollabSelectionMode;
  readonly ceoFullDelegation: boolean;
  readonly peerRejectionCount: number;
  readonly maxPeerRejectionRounds: number;
  readonly humanReviewReason: string | null;
  readonly delegatedReceiptsCount: number;
}

export interface OrganizationCollaborationGraph {
  readonly units: readonly CollaborationUnitNode[];
  readonly edges: readonly CollaborationDirectedEdge[];
  readonly exchanges: readonly CollaborationExchangeRecord[];
  readonly availableRuns: readonly TeamActiveTaskSummary[];
  readonly selectedRunId: string | null;
  readonly activeCollabSession?: ActiveOrganizationCollabSessionSummary | null | undefined;
}

export interface OrganizationMultiTeamLaunchRequest {
  readonly organizationId: string;
  readonly teamIds: readonly string[];
  readonly selectionMode?: OrganizationCollabSelectionMode | undefined;
  readonly ceoFullDelegation?: boolean | undefined;
  readonly maxPeerRejectionRounds?: number | undefined;
  readonly candidateIntents?: readonly OrganizationCollabCandidateIntent[] | undefined;
  readonly title: string;
  readonly prompt: string;
}
