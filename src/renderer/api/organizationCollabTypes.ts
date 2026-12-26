import type { RequestId, WorkspaceId } from '../../shared/ids';
import type { DagRunExecutionPermissions } from './types';

export type OrganizationCollabSessionState =
  | 'PLANNING'
  | 'ACTIVE'
  | 'HUMAN_REVIEW'
  | 'SETTLED'
  | 'FAILED'
  | 'ABORTED';

export type OrganizationCollabTeamRunState =
  | 'PLANNING'
  | 'ACTIVE'
  | 'CONVERGING'
  | 'CANDIDATE_READY'
  | 'REPLAN_REQUESTED'
  | 'HUMAN_REVIEW'
  | 'SETTLED'
  | 'FAILED'
  | 'ABORTED';

export type OrganizationCollabSelectionMode = 'CEO_AUTONOMOUS' | 'EXPLICIT_TEAMS';

export type OrganizationCollabUnitKind = 'ORCHESTRATOR' | 'TEAM';

export type OrganizationCollabPacketKind =
  | 'CEO_DISPATCH'
  | 'EXECUTIVE_REPORT'
  | 'PEER_HANDOFF'
  | 'PEER_REJECTION'
  | 'CEO_ARBITRATION';

export type OrganizationCollabDelegationTrigger =
  | 'PEER_REJECTION_BUDGET_EXHAUSTED'
  | 'CROSS_TEAM_VETO_DEADLOCK'
  | 'FINAL_COLLAB_SIGN_OFF';

export interface OrganizationCollabCandidateRepository {
  readonly root: string;
  readonly expectedHeadCommitOid: string;
  readonly untrackedPaths?: readonly string[] | undefined;
}

export interface OrganizationCollabCandidateSource {
  readonly repositories: readonly OrganizationCollabCandidateRepository[];
}

export interface OrganizationCollabCandidateScope {
  readonly scopedSource: OrganizationCollabCandidateSource;
  readonly allowedPaths: readonly string[];
}

export interface OrganizationCollabCandidateScopeCapsule extends OrganizationCollabCandidateScope {
  readonly agentId: string;
  readonly expectedAgentRevision: number;
}

export interface OrganizationCollabCandidateIntent extends OrganizationCollabCandidateScope {
  readonly teamId: string;
  readonly memberProfileId: string;
  readonly activityId: string;
  readonly goalId: string;
  readonly expectedGoalRevision: number;
  readonly dagRevision: number;
  readonly nodeId: string;
  readonly expectedNodeRevision: number;
  readonly writerLeaseId: string;
  readonly expectedWriterLeaseRevision: number;
  readonly expectedAgentRevision: number;
}

export interface OrganizationCollabLaunchRequest {
  readonly requestId: RequestId;
  readonly workspaceId: WorkspaceId;
  readonly title?: string | undefined;
  readonly prompt: string;
  readonly teamIds?: readonly string[] | undefined;
  readonly ceoFullDelegation?: boolean | undefined;
  readonly maxPeerRejectionRounds?: number | undefined;
  readonly permissions?: DagRunExecutionPermissions | undefined;
  readonly defaultWorktreePath?: string | undefined;
  readonly mcpServers?: readonly (string | Readonly<Record<string, unknown>>)[] | undefined;
  readonly candidateIntents?: readonly OrganizationCollabCandidateIntent[] | undefined;
}

export interface OrganizationCollabSession {
  readonly collabSessionId: string;
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly requestId: string;
  readonly title: string;
  readonly prompt: string;
  readonly state: OrganizationCollabSessionState;
  readonly selectionMode: OrganizationCollabSelectionMode;
  readonly selectedTeamIds: readonly string[];
  readonly ceoFullDelegation: boolean;
  readonly maxPeerRejectionRounds: number;
  readonly peerRejectionCount: number;
  readonly humanReviewReason: string | null;
  readonly ownerInboxItemId: string | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface OrganizationCollabTeamRun {
  readonly teamRunOrdinal: number;
  readonly teamId: string;
  readonly teamName: string;
  readonly dagRunId: string;
  readonly attemptRound: number;
  readonly runState: OrganizationCollabTeamRunState | null;
  readonly worktreeRef: string | null;
  readonly promotedCommitOid: string | null;
  readonly startedAtMs: number;
  readonly settledAtMs: number | null;
}

export interface OrganizationCollabPacket {
  readonly packetId: string;
  readonly collabSessionId: string;
  readonly seq: number;
  readonly packetKind: OrganizationCollabPacketKind;
  readonly sourceDagRunId: string | null;
  readonly fromUnitKind: OrganizationCollabUnitKind;
  readonly fromTeamId: string | null;
  readonly fromDisplayName: string;
  readonly toUnitKind: OrganizationCollabUnitKind;
  readonly toTeamId: string | null;
  readonly toDisplayName: string;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly decisionRequest: string | null;
  readonly riskAndStatus: string | null;
  readonly acceptanceCriteria: readonly string[];
  readonly worktreeSnapshotOid: string | null;
  readonly createdAtMs: number;
}

export interface OrganizationCollabDelegatedReceipt {
  readonly receiptId: string;
  readonly collabSessionId: string;
  readonly seq: number;
  readonly triggerReason: OrganizationCollabDelegationTrigger;
  readonly decisionSummary: string;
  readonly rationaleMarkdown: string;
  readonly withinWorkspaceSandbox: boolean;
  readonly recordedAtMs: number;
}

export interface OrganizationCollabInspection {
  readonly session: OrganizationCollabSession;
  readonly teamRuns: readonly OrganizationCollabTeamRun[];
  readonly packets: readonly OrganizationCollabPacket[];
  readonly delegatedReceipts: readonly OrganizationCollabDelegatedReceipt[];
}

export interface OrganizationCollabListResponse {
  readonly sessions: readonly OrganizationCollabSession[];
}

export interface DeleteOrganizationCollabResponse {
  readonly organizationId: string;
  readonly collabSessionId: string;
  readonly deleted: boolean;
  readonly deletedDagRunIds: readonly string[];
}
