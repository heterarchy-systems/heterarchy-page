import type { RequestId, WorkspaceId } from '../../shared/ids';

/**
 * Native Organization wire shapes (Organization slice 1, Gateway BFF `/orchestrations/organizations*`).
 * An Organization lives inside one project: it is read and created through
 * `/orchestrations/projects/{projectId}/organization` (project-first P1).
 */

/** Creator provenance persisted with an Orchestration Team (`TeamCreatorWire`). */
export interface OrganizationTeamCreatorRecord {
  readonly key: string;
  readonly displayName: string;
  readonly participationId: string | null;
  readonly profileId: string | null;
  readonly participantId: string | null;
  readonly sessionId: string | null;
}

/** Orchestration `TeamWire`. For a native Organization `workspaceId` carries the organizationId. */
export interface OrganizationTeamRecord {
  readonly teamId: string;
  readonly workspaceId: WorkspaceId;
  readonly name: string;
  readonly purpose: string;
  /** Existing lowercase TeamWire serialization (contract v1.1). */
  readonly state: 'active' | 'retired';
  readonly revision: number;
  readonly createdBy: OrganizationTeamCreatorRecord;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly formedAtMs: number | null;
}

/** Orchestration `TeamMemberWire`; native ledgers carry only currently joined members. */
export interface OrganizationTeamMemberRecord {
  readonly workspaceId: WorkspaceId;
  readonly teamId: string;
  readonly participationId: string;
  readonly profileId: string | null;
  readonly displayName: string | null;
  readonly role: string | null;
  readonly personaSkillId?: string | null | undefined;
  readonly state: 'joined';
  readonly revision: number;
  readonly joinedAtMs: number;
  readonly leftAtMs: number | null;
}

export type NativeOrganizationState = 'ACTIVE' | 'ARCHIVED';

export interface NativeOrganizationOrchestrator {
  readonly profileId: string;
  readonly participationId: string;
  readonly displayName: string | null;
  readonly cliEngine?: string | null | undefined;
  readonly modelId?: string | null | undefined;
  readonly reasoningEffort?: string | null | undefined;
}

export interface NativeOrganization {
  readonly organizationId: string;
  readonly displayName: string;
  readonly purpose: string;
  readonly state: NativeOrganizationState;
  readonly revision: number;
  readonly orchestrator: NativeOrganizationOrchestrator;
  /** The project's orchestration workspace; null only for organizations created before P1. */
  readonly workspaceId: string | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

/** What still runs or waits in an organization; any count above 0 refuses archive and project delete. */
export interface OrganizationActivity {
  readonly runningRuns: number;
  readonly openMissions: number;
  readonly openGovernance: number;
  readonly dispatchedTurns: number;
}

/** `GET /orchestrations/projects/{projectId}/organization`: the project's ACTIVE organization, or none. */
export interface ProjectOrganization {
  readonly projectId: string;
  readonly workspaceId: string;
  readonly organization: NativeOrganization | null;
  readonly activity: OrganizationActivity | null;
}

/** One entry in `GET /orchestrations/projects/{projectId}/organizations`. */
export interface WorkspaceOrganizationEntry {
  readonly organization: NativeOrganization;
  readonly activity: OrganizationActivity;
  readonly latestWorkTitle: string;
  readonly hasActiveWork: boolean;
  readonly activeTeamCount: number;
  readonly totalMemberCount: number;
}

/** `GET /orchestrations/projects/{projectId}/organizations`: all ACTIVE organizations of a project. */
export interface ProjectOrganizationsResponse {
  readonly projectId: string;
  readonly workspaceId: string;
  readonly organizations: readonly WorkspaceOrganizationEntry[];
}

/** `DELETE /diagnostics/console/organizations/{organizationId}` hard-delete receipt. */
export interface DeleteOrganizationResponse {
  readonly organizationId: string;
  readonly deleted: boolean;
  readonly deletedDagRunIds: readonly string[];
  readonly deletedTeamIds: readonly string[];
  readonly deletedScheduleIds: readonly string[];
  readonly deletedCeoMessageCount: number;
}

/** `POST /diagnostics/console/organization-records/delete` bulk hard-delete receipt. */
export interface DeleteOrganizationRecordsResponse {
  readonly deletedOrganizationIds: readonly string[];
  readonly deletedDagRunIds: readonly string[];
  readonly deletedTeamIds: readonly string[];
  readonly deletedScheduleIds: readonly string[];
  readonly deletedCeoMessageCount: number;
}

export interface NativeOrganizationCapacity {
  readonly teamsUsed: number;
  readonly teamsLimit: number;
  readonly agentsUsed: number;
  readonly agentsLimit: number;
  readonly teamMembersLimit: number;
}

export type NativeTeamLeadershipState = 'LEADERLESS' | 'ACTIVE';

export type NativeTeamLeadershipBasis =
  | 'CREATED'
  | 'MERIT_SELECTED'
  | 'RECALLED'
  | 'SUCCESSOR'
  | 'VACATED';

export interface NativeTeamLeadership {
  readonly state: NativeTeamLeadershipState;
  readonly leaderParticipationId: string | null;
  readonly leaderProfileId: string | null;
  readonly revision: number;
  readonly basis: NativeTeamLeadershipBasis;
  readonly updatedAtMs: number;
}

export interface NativeOrganizationTeam {
  readonly team: OrganizationTeamRecord;
  readonly maxMembers: number;
  readonly leadership: NativeTeamLeadership;
  readonly members: readonly OrganizationTeamMemberRecord[];
}

export interface NativeOrganizationLedger {
  readonly organization: NativeOrganization;
  readonly capacity: NativeOrganizationCapacity;
  readonly teams: readonly NativeOrganizationTeam[];
}

export interface CreateNativeOrganizationRequest {
  readonly requestId: RequestId;
  readonly organizationId: string;
  readonly displayName: string;
  readonly purpose: string;
  readonly orchestratorProfileId: string;
}

export interface CreateNativeOrganizationResponse {
  readonly organization: NativeOrganization;
  readonly replayed: boolean;
}

export interface NativeTeamMemberInput {
  readonly profileId: string;
  readonly role: string | null;
  readonly personaSkillId?: string | null | undefined;
}

export interface CreateNativeTeamRequest {
  readonly requestId: RequestId;
  readonly teamId: string;
  readonly name: string;
  readonly purpose: string;
  readonly maxMembers: number;
  readonly members: readonly NativeTeamMemberInput[];
}

export interface AddNativeTeamMemberRequest {
  readonly requestId: RequestId;
  readonly expectedTeamRevision: number;
  readonly profileId: string;
  readonly role: string | null;
  readonly personaSkillId?: string | null | undefined;
}

export interface RemoveNativeTeamMemberRequest {
  readonly requestId: RequestId;
  readonly expectedTeamRevision: number;
  readonly participationId: string;
}

export interface RetireNativeTeamRequest {
  readonly requestId: RequestId;
  readonly expectedTeamRevision: number;
}

/** Shared response of team create / member add / member remove / retire. */
export interface NativeTeamMutationResponse {
  readonly team: NativeOrganizationTeam;
  readonly capacity: NativeOrganizationCapacity;
  readonly replayed: boolean;
}
