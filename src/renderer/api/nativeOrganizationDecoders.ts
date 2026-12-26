import {
  WireDecodeError,
  decodeArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectNullable,
  expectOptionalField,
  expectRecord,
  expectString,
  requireField,
} from '../../shared/decode';
import { parseWorkspaceId } from '../../shared/ids';
import type {
  CreateNativeOrganizationRequest,
  CreateNativeOrganizationResponse,
  DeleteOrganizationRecordsResponse,
  DeleteOrganizationResponse,
  NativeOrganization,
  NativeOrganizationCapacity,
  NativeOrganizationLedger,
  NativeOrganizationOrchestrator,
  NativeOrganizationTeam,
  NativeTeamLeadership,
  NativeTeamLeadershipBasis,
  NativeTeamLeadershipState,
  NativeTeamMutationResponse,
  OrganizationActivity,
  OrganizationTeamCreatorRecord,
  OrganizationTeamMemberRecord,
  OrganizationTeamRecord,
  ProjectOrganization,
  ProjectOrganizationsResponse,
  WorkspaceOrganizationEntry,
} from './nativeOrganizationTypes';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEADERSHIP_STATES: readonly NativeTeamLeadershipState[] = ['LEADERLESS', 'ACTIVE'];
const LEADERSHIP_BASES: readonly NativeTeamLeadershipBasis[] = [
  'CREATED',
  'MERIT_SELECTED',
  'RECALLED',
  'SUCCESSOR',
  'VACATED',
];

export type FieldDecoder<T> = (value: unknown, path: string) => T;

export function field<T>(rec: Record<string, unknown>, key: string, path: string, decode: FieldDecoder<T>): T {
  return decode(requireField(rec, key, path), `${path}.${key}`);
}

export function nullableField<T>(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  decode: FieldDecoder<T>,
): T | null {
  return expectNullable(requireField(rec, key, path), `${path}.${key}`, decode);
}

export function expectUuid(value: unknown, path: string): string {
  const raw = expectString(value, path);
  if (!UUID_PATTERN.test(raw)) {
    throw new WireDecodeError(path, 'expected canonical UUID');
  }
  return raw.toLowerCase();
}

const nonNegativeInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 0 });
const revisionInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 1 });

function decodeTeamCreator(value: unknown, path: string): OrganizationTeamCreatorRecord {
  const rec = expectRecord(value, path);
  return {
    key: field(rec, 'key', path, expectNonEmptyString),
    displayName: field(rec, 'displayName', path, expectString),
    participationId: nullableField(rec, 'participationId', path, expectNonEmptyString),
    profileId: nullableField(rec, 'profileId', path, expectNonEmptyString),
    participantId: nullableField(rec, 'participantId', path, expectNonEmptyString),
    sessionId: nullableField(rec, 'sessionId', path, expectNonEmptyString),
  };
}

// The nested TeamWire / TeamMemberWire keep their lowercase serialization (contract v1.1).
const TEAM_STATES = ['active', 'retired'] as const;
const JOINED_MEMBER_STATES = ['joined'] as const;

/** Decodes the Orchestration `TeamWire` (team record with creator provenance). */
export function decodeOrganizationTeamWire(value: unknown, path: string): OrganizationTeamRecord {
  const rec = expectRecord(value, path);
  return {
    teamId: field(rec, 'teamId', path, expectNonEmptyString),
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    name: field(rec, 'name', path, expectString),
    purpose: field(rec, 'purpose', path, expectString),
    state: field(rec, 'state', path, (v, p) => expectEnum(v, p, TEAM_STATES)),
    revision: field(rec, 'revision', path, nonNegativeInt),
    createdBy: field(rec, 'createdBy', path, decodeTeamCreator),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
    formedAtMs: nullableField(rec, 'formedAtMs', path, nonNegativeInt),
  };
}

/** Decodes the Orchestration `TeamMemberWire`. */
export function decodeOrganizationTeamMemberWire(
  value: unknown,
  path: string,
): OrganizationTeamMemberRecord {
  const rec = expectRecord(value, path);
  return {
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    teamId: field(rec, 'teamId', path, expectNonEmptyString),
    participationId: field(rec, 'participationId', path, expectNonEmptyString),
    profileId: nullableField(rec, 'profileId', path, expectNonEmptyString),
    displayName: nullableField(rec, 'displayName', path, expectString),
    role: nullableField(rec, 'role', path, expectString),
    personaSkillId:
      expectOptionalField(rec, 'personaSkillId', path, (v, p) => expectNullable(v, p, expectString)) ??
      null,
    state: field(rec, 'state', path, (v, p) => expectEnum(v, p, JOINED_MEMBER_STATES)),
    revision: field(rec, 'revision', path, nonNegativeInt),
    joinedAtMs: field(rec, 'joinedAtMs', path, nonNegativeInt),
    leftAtMs: nullableField(rec, 'leftAtMs', path, nonNegativeInt),
  };
}

function decodeOptionalNullableString(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): string | null | undefined {
  return expectOptionalField(rec, key, path, (v, p) => expectNullable(v, p, expectString));
}

function decodeOrchestrator(value: unknown, path: string): NativeOrganizationOrchestrator {
  const rec = expectRecord(value, path);
  const cliEngine = decodeOptionalNullableString(rec, 'cliEngine', path);
  const modelId = decodeOptionalNullableString(rec, 'modelId', path);
  const reasoningEffort = decodeOptionalNullableString(rec, 'reasoningEffort', path);
  return {
    profileId: field(rec, 'profileId', path, expectUuid),
    participationId: field(rec, 'participationId', path, expectUuid),
    displayName: nullableField(rec, 'displayName', path, expectString),
    ...(cliEngine !== undefined ? { cliEngine } : {}),
    ...(modelId !== undefined ? { modelId } : {}),
    ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
  };
}

export function decodeNativeOrganization(value: unknown, path: string): NativeOrganization {
  const rec = expectRecord(value, path);
  return {
    organizationId: field(rec, 'organizationId', path, expectUuid),
    displayName: field(rec, 'displayName', path, expectNonEmptyString),
    purpose: field(rec, 'purpose', path, expectString),
    state: field(rec, 'state', path, (v, p) => expectEnum(v, p, ['ACTIVE', 'ARCHIVED'] as const)),
    revision: field(rec, 'revision', path, revisionInt),
    orchestrator: field(rec, 'orchestrator', path, decodeOrchestrator),
    workspaceId: nullableField(rec, 'workspaceId', path, expectUuid),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
  };
}

function decodeActivity(value: unknown, path: string): OrganizationActivity {
  const rec = expectRecord(value, path);
  return {
    runningRuns: field(rec, 'runningRuns', path, nonNegativeInt),
    openMissions: field(rec, 'openMissions', path, nonNegativeInt),
    openGovernance: field(rec, 'openGovernance', path, nonNegativeInt),
    dispatchedTurns: field(rec, 'dispatchedTurns', path, nonNegativeInt),
  };
}

/**
 * The project's organization read. Activity is present exactly when an organization is, and that
 * organization is the ACTIVE one linked to this response's workspace.
 */
export function decodeProjectOrganization(value: unknown, expectedProjectId: string): ProjectOrganization {
  const path = 'orchestration.projectOrganization';
  const rec = expectRecord(value, path);
  const projectId = field(rec, 'projectId', path, expectUuid);
  if (projectId !== expectedProjectId.toLowerCase()) {
    throw new WireDecodeError(`${path}.projectId`, 'does not match the requested project');
  }
  const workspaceId = field(rec, 'workspaceId', path, expectUuid);
  const organization = nullableField(rec, 'organization', path, decodeNativeOrganization);
  const activity = nullableField(rec, 'activity', path, decodeActivity);
  if ((organization === null) !== (activity === null)) {
    throw new WireDecodeError(`${path}.activity`, 'is present exactly when an organization is');
  }
  if (organization !== null && (organization.workspaceId !== workspaceId || organization.state !== 'ACTIVE')) {
    throw new WireDecodeError(`${path}.organization`, 'must be the ACTIVE organization of this workspace');
  }
  return { projectId, workspaceId, organization, activity };
}

function decodeWorkspaceOrganizationEntry(
  value: unknown,
  path: string,
): WorkspaceOrganizationEntry {
  const rec = expectRecord(value, path);
  return {
    organization: field(rec, 'organization', path, decodeNativeOrganization),
    activity: field(rec, 'activity', path, decodeActivity),
    latestWorkTitle: field(rec, 'latestWorkTitle', path, expectString),
    hasActiveWork: field(rec, 'hasActiveWork', path, expectBoolean),
    activeTeamCount: field(rec, 'activeTeamCount', path, nonNegativeInt),
    totalMemberCount: field(rec, 'totalMemberCount', path, nonNegativeInt),
  };
}

export function decodeProjectOrganizationsResponse(
  value: unknown,
  expectedProjectId: string,
): ProjectOrganizationsResponse {
  const path = 'orchestration.projectOrganizations';
  const rec = expectRecord(value, path);
  const projectId = field(rec, 'projectId', path, expectUuid);
  if (projectId !== expectedProjectId.toLowerCase()) {
    throw new WireDecodeError(`${path}.projectId`, 'does not match the requested project');
  }
  const workspaceId = field(rec, 'workspaceId', path, expectUuid);
  const organizations = field(rec, 'organizations', path, (v, p) =>
    decodeArray(v, p, decodeWorkspaceOrganizationEntry),
  );
  return { projectId, workspaceId, organizations };
}

export function decodeDeleteOrganizationResponse(value: unknown): DeleteOrganizationResponse {
  const path = 'console.deleteOrganization';
  const rec = expectRecord(value, path);
  return {
    organizationId: field(rec, 'organization_id', path, expectNonEmptyString),
    deleted: field(rec, 'deleted', path, expectBoolean),
    deletedDagRunIds: field(rec, 'deleted_dag_run_ids', path, (v, p) =>
      decodeArray(v, p, expectString),
    ),
    deletedTeamIds: field(rec, 'deleted_team_ids', path, (v, p) =>
      decodeArray(v, p, expectString),
    ),
    deletedScheduleIds: field(rec, 'deleted_schedule_ids', path, (v, p) =>
      decodeArray(v, p, expectString),
    ),
    deletedCeoMessageCount: field(rec, 'deleted_ceo_message_count', path, nonNegativeInt),
  };
}

export function decodeDeleteOrganizationRecordsResponse(
  value: unknown,
): DeleteOrganizationRecordsResponse {
  const path = 'console.deleteOrganizationRecords';
  const rec = expectRecord(value, path);
  return {
    deletedOrganizationIds: field(rec, 'deleted_organization_ids', path, (v, p) =>
      decodeArray(v, p, expectString),
    ),
    deletedDagRunIds: field(rec, 'deleted_dag_run_ids', path, (v, p) =>
      decodeArray(v, p, expectString),
    ),
    deletedTeamIds: field(rec, 'deleted_team_ids', path, (v, p) =>
      decodeArray(v, p, expectString),
    ),
    deletedScheduleIds: field(rec, 'deleted_schedule_ids', path, (v, p) =>
      decodeArray(v, p, expectString),
    ),
    deletedCeoMessageCount: field(rec, 'deleted_ceo_message_count', path, nonNegativeInt),
  };
}

function decodeCapacity(value: unknown, path: string): NativeOrganizationCapacity {
  const rec = expectRecord(value, path);
  return {
    teamsUsed: field(rec, 'teamsUsed', path, nonNegativeInt),
    teamsLimit: field(rec, 'teamsLimit', path, revisionInt),
    agentsUsed: field(rec, 'agentsUsed', path, nonNegativeInt),
    agentsLimit: field(rec, 'agentsLimit', path, revisionInt),
    teamMembersLimit: field(rec, 'teamMembersLimit', path, revisionInt),
  };
}

export function decodeLeadership(value: unknown, path: string): NativeTeamLeadership {
  const rec = expectRecord(value, path);
  const state = field(rec, 'state', path, (v, p) => expectEnum(v, p, LEADERSHIP_STATES));
  const leaderParticipationId = nullableField(rec, 'leaderParticipationId', path, expectUuid);
  const leaderProfileId = nullableField(rec, 'leaderProfileId', path, expectUuid);
  const leaderless = state === 'LEADERLESS';
  if ((leaderParticipationId === null) !== leaderless || (leaderProfileId === null) !== leaderless) {
    throw new WireDecodeError(path, 'leader ids must both be null exactly when LEADERLESS');
  }
  return {
    state,
    leaderParticipationId,
    leaderProfileId,
    revision: field(rec, 'revision', path, revisionInt),
    basis: field(rec, 'basis', path, (v, p) => expectEnum(v, p, LEADERSHIP_BASES)),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
  };
}

function decodeOrganizationTeam(
  value: unknown,
  path: string,
  organizationId?: string,
): NativeOrganizationTeam {
  const rec = expectRecord(value, path);
  const team = field(rec, 'team', path, decodeOrganizationTeamWire);
  if (organizationId !== undefined && team.workspaceId !== organizationId) {
    throw new WireDecodeError(`${path}.team.workspaceId`, `expected organizationId ${organizationId}`);
  }
  return {
    team,
    maxMembers: field(rec, 'maxMembers', path, (v, p) => expectInteger(v, p, { min: 2, max: 8 })),
    leadership: field(rec, 'leadership', path, decodeLeadership),
    members: field(rec, 'members', path, (v, p) => decodeArray(v, p, decodeOrganizationTeamMemberWire)),
  };
}

export function decodeNativeOrganizationLedger(
  value: unknown,
  expectedOrganizationId: string,
): NativeOrganizationLedger {
  const path = 'orchestration.organizationLedger';
  const rec = expectRecord(value, path);
  const organization = field(rec, 'organization', path, decodeNativeOrganization);
  if (organization.organizationId !== expectedOrganizationId) {
    throw new WireDecodeError(`${path}.organization.organizationId`, 'does not match the requested organization');
  }
  return {
    organization,
    capacity: field(rec, 'capacity', path, decodeCapacity),
    teams: field(rec, 'teams', path, (v, p) =>
      decodeArray(v, p, (item, itemPath) => decodeOrganizationTeam(item, itemPath, expectedOrganizationId)),
    ),
  };
}

/**
 * Organization create (project route). A fresh create is the new ACTIVE organization at revision 1 led
 * by the requested Orchestrator; a replay returns the current row, which may since have been archived.
 */
export function decodeCreateNativeOrganizationResponse(
  value: unknown,
  request: CreateNativeOrganizationRequest,
): CreateNativeOrganizationResponse {
  const path = 'orchestration.organizationCreate';
  const rec = expectRecord(value, path);
  const organization = field(rec, 'organization', path, decodeNativeOrganization);
  const replayed = field(rec, 'replayed', path, expectBoolean);
  if (organization.organizationId !== request.organizationId) {
    throw new WireDecodeError(`${path}.organization.organizationId`, 'does not match the requested organization');
  }
  if (organization.workspaceId === null) {
    throw new WireDecodeError(`${path}.organization.workspaceId`, 'a created organization belongs to a workspace');
  }
  const fresh =
    organization.state === 'ACTIVE' &&
    organization.revision === 1 &&
    organization.orchestrator.profileId === request.orchestratorProfileId.toLowerCase();
  if (!replayed && !fresh) {
    throw new WireDecodeError(`${path}.organization`, 'a new organization is ACTIVE at revision 1 with the requested Orchestrator');
  }
  return { organization, replayed };
}

export function decodeNativeTeamMutationResponse(
  value: unknown,
  expectedOrganizationId: string,
  expectedTeamId: string,
): NativeTeamMutationResponse {
  const path = 'orchestration.organizationTeamMutation';
  const rec = expectRecord(value, path);
  const team = field(rec, 'team', path, (v, p) => decodeOrganizationTeam(v, p, expectedOrganizationId));
  if (team.team.teamId !== expectedTeamId) {
    throw new WireDecodeError(`${path}.team.team.teamId`, 'does not match the requested team');
  }
  return {
    team,
    capacity: field(rec, 'capacity', path, decodeCapacity),
    replayed: field(rec, 'replayed', path, expectBoolean),
  };
}
