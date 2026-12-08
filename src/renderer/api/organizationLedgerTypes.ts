import type {
  LocationId,
  LocationRevision,
  RequestId,
  WorkspaceId,
  WorkspaceRevision,
} from '../../shared/ids';

/** Canonical Orchestration workspace query scope (`WorkspaceQueryScope` wire shape). */
export interface OrganizationWorkspaceScope {
  readonly workspaceId: WorkspaceId;
  readonly locationId: LocationId;
  readonly locationRevision: LocationRevision;
  readonly workspaceRevision: WorkspaceRevision;
  readonly locator: string;
}

/** One durable Team projection from `GET /orchestrations/workspaces/{workspace_id}/teams`. */
export interface OrganizationTeamRecord {
  readonly teamId: string;
  readonly workspaceId: WorkspaceId;
  readonly name: string;
  readonly purpose: string;
  readonly state: string;
  readonly revision: number;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly formedAtMs: number | null;
}

/** Bounded page returned by `GET /orchestrations/workspaces/{workspace_id}/teams`. */
export interface OrganizationTeamPageResponse {
  readonly items: readonly OrganizationTeamRecord[];
  readonly truncated: boolean;
}

/** One membership projection from `GET /orchestrations/workspaces/{workspace_id}/teams/{team_id}/members`. */
export interface OrganizationTeamMemberRecord {
  readonly participationId: string;
  readonly profileId: string | null;
  readonly role: string | null;
  readonly state: string;
  readonly revision: number;
  readonly joinedAtMs: number;
  readonly leftAtMs: number | null;
}

/** Bounded page returned by `GET /orchestrations/workspaces/{workspace_id}/teams/{team_id}/members`. */
export interface OrganizationTeamMembersPageResponse {
  readonly items: readonly OrganizationTeamMemberRecord[];
  readonly truncated: boolean;
}

/** Operator request body for `POST /orchestrations/workspaces/{workspace_id}/teams/{team_id}/retire`. */
export interface RetireOrganizationTeamRequest {
  readonly scope: OrganizationWorkspaceScope;
  readonly requestId: RequestId;
  readonly teamId: string;
  readonly expectedTeamRevision: number;
}

/** Creator provenance echoed inside a durable Team mutation receipt. */
export interface OrganizationTeamCreatorRecord {
  readonly key: string;
  readonly displayName: string;
  readonly participationId: string | null;
  readonly profileId: string | null;
  readonly participantId: string | null;
  readonly sessionId: string | null;
}

/** Authoritative Team record echoed inside `TeamMutationResponse`. */
export interface OrganizationScopedTeamWire extends OrganizationTeamRecord {
  readonly createdBy: OrganizationTeamCreatorRecord;
}

/** Authoritative Team member receipt echoed inside `TeamMutationResponse`. */
export interface OrganizationScopedTeamMemberWire extends OrganizationTeamMemberRecord {
  readonly workspaceId: WorkspaceId;
  readonly teamId: string;
  readonly displayName: string | null;
}

/** Immutable Operations mutation receipt returned by team commands. */
export interface OrganizationTeamMutationWire {
  readonly team: OrganizationScopedTeamWire;
  readonly membership: OrganizationScopedTeamMemberWire | null;
  readonly initialMembers: readonly OrganizationScopedTeamMemberWire[];
  readonly created: boolean;
  readonly replayed: boolean;
}

/** Envelope returned by `POST /orchestrations/workspaces/{workspace_id}/teams/{team_id}/retire`. */
export interface RetireOrganizationTeamResponse {
  readonly scope: OrganizationWorkspaceScope;
  readonly requestId: RequestId;
  readonly teamId: string;
  readonly mutation: OrganizationTeamMutationWire;
}

/** Closed Orchestration leadership lifecycle states (snake_case wire strings). */
export type OrganizationLeadershipState =
  | 'leaderless'
  | 'bootstrapping'
  | 'stabilizing'
  | 'active'
  | 'electing'
  | 'authority_pending'
  | 'failover_required'
  | 'vacant'
  | 'recovery_required';

/** Active or historical election projection attached to a leadership view. */
export interface OrganizationElectionWire {
  readonly electionId: string;
  readonly state: string;
  readonly ballotDeadlineMs: number;
  readonly deadlinePassed: boolean;
  readonly electorateSize: number;
  readonly castYes: number;
  readonly castNo: number;
  readonly castAbstain: number;
}

/** Scoped durable leadership projection (`LeadershipWire`). */
export interface OrganizationLeadershipWire {
  readonly workspaceId: WorkspaceId;
  readonly activityId: string | null;
  readonly teamId: string | null;
  readonly state: OrganizationLeadershipState;
  readonly leadershipRevision: number;
  readonly leaderParticipationId: string | null;
  readonly leaderProfileId: string | null;
  readonly leaderParticipantId: string | null;
  readonly leaderDisplayName: string | null;
  readonly stabilizationUntilMs: number | null;
  readonly updatedAtMs: number;
  readonly currentElection: OrganizationElectionWire | null;
}

/** One durable leadership review-history entry (`ReviewHistoryEntryWire`). */
export interface OrganizationReviewHistoryEntry {
  readonly requestId: string;
  readonly electionId: string;
  readonly createdAtMs: number;
  readonly reasonPreview: string;
  readonly phase: string;
}

/** Bounded leadership review history page (`ReviewHistoryWire`). */
export interface OrganizationReviewHistoryPage {
  readonly entries: readonly OrganizationReviewHistoryEntry[];
  readonly nextCursor: string | null;
}

/** Query parameters for `GET /orchestrations/workspaces/{workspace_id}/leadership`. */
export interface OrganizationLeadershipQueryOptions {
  readonly activityId?: string | undefined;
  readonly teamId?: string | undefined;
  readonly reviewAfter?: string | undefined;
  readonly limit?: number | undefined;
}

/** Response returned by `GET /orchestrations/workspaces/{workspace_id}/leadership`. */
export interface OrganizationLeadershipViewResponse {
  readonly leadership: OrganizationLeadershipWire | null;
  readonly reviewHistory: OrganizationReviewHistoryPage;
}

/** Operator request body for `POST .../leadership/failover` and `POST .../leadership/vacate`. */
export interface OperatorLeadershipScopeRequest {
  readonly scope?: OrganizationWorkspaceScope | null | undefined;
  readonly activityId?: string | null | undefined;
  readonly teamId?: string | null | undefined;
  readonly expectedLeadershipRevision: number;
}

/** Exact durable receipt row returned by operator leadership mutations (`LeadershipReceiptWire`). */
export interface OrganizationLeadershipReceipt {
  readonly workspaceId: WorkspaceId;
  readonly activityId: string | null;
  readonly teamId: string | null;
  readonly state: OrganizationLeadershipState;
  readonly leaderParticipantId: string | null;
  readonly leadershipRevision: number;
  readonly stabilizationUntilMs: number | null;
  readonly updatedAtMs: number;
}

/** Response returned by `POST .../leadership/failover` and `POST .../leadership/vacate`. */
export interface OperatorLeadershipMutationResponse {
  readonly record: OrganizationLeadershipReceipt;
  readonly leadership: OrganizationLeadershipWire | null;
}

/** Per-subject WorkCredit aggregate (`SubjectWire`). */
export interface WorkCreditSubjectScore {
  readonly kind: string;
  readonly subjectId: string;
  readonly profileId: string | null;
  readonly sourceParticipantCount: number;
  readonly totalCredits: number;
  readonly entryCount: number;
}

/** Durable WorkCredit score snapshot (`SnapshotWire`). */
export interface WorkCreditScoreSnapshot {
  readonly workspaceId: WorkspaceId;
  readonly teamId: string | null;
  readonly windowMs: number;
  readonly perSubject: readonly WorkCreditSubjectScore[];
  readonly totalCredits: number;
  readonly subjectArithmeticMean: number;
  readonly subjectMeanRemainderNumerator: number;
  readonly meanSubjectCount: number;
  readonly subjectTotalCredits: number;
  readonly unattributedCount: number;
  readonly fulfillmentCompleted: number;
  readonly fulfillmentEvaluated: number;
}

/** Decorated Team member row projected for UI rendering (no fabricated metrics). */
export interface OrganizationTeamMemberView extends OrganizationTeamMemberRecord {
  readonly displayName: string;
  readonly preferredModel: string | null;
}

/** Combined durable ledger state for one Team. */
export interface OrganizationTeamLedgerView {
  readonly team: OrganizationTeamRecord;
  readonly members: readonly OrganizationTeamMemberView[];
  readonly activeMembers: readonly OrganizationTeamMemberView[];
  readonly membersTruncated: boolean;
  readonly leadership: OrganizationLeadershipWire | null;
  readonly reviewHistory: OrganizationReviewHistoryPage;
  readonly workCredits: WorkCreditScoreSnapshot | null;
}

/** Complete read projection loaded from live Orchestration organization routes. */
export interface OrganizationLedgerSnapshot {
  readonly workspaceId: string | null;
  readonly workspaceCanonical: boolean;
  readonly teams: readonly OrganizationTeamLedgerView[];
  readonly teamsTruncated: boolean;
  readonly workspaceLeadership: OrganizationLeadershipWire | null;
  readonly workspaceReviewHistory: OrganizationReviewHistoryPage;
  readonly workspaceWorkCredits: WorkCreditScoreSnapshot | null;
  readonly loadedAtMs: number;
}
