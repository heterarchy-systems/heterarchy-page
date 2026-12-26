import { GatewayHttpError } from './gatewayErrors';
import type {
  AddNativeTeamMemberRequest,
  CreateNativeTeamRequest,
  RemoveNativeTeamMemberRequest,
  RetireNativeTeamRequest,
} from './nativeOrganizationTypes';

export const NATIVE_ORGANIZATIONS_PATH = '/orchestrations/organizations';

/** The project's organization: read with GET, created with POST `${path}/create`. */
export function projectOrganizationPath(projectId: string): string {
  return `/orchestrations/projects/${encodeURIComponent(projectId)}/organization`;
}

/** All ACTIVE organizations belonging to a project (`GET`). */
export function projectOrganizationsPath(projectId: string): string {
  return `/orchestrations/projects/${encodeURIComponent(projectId)}/organizations`;
}

/** Authoritative single-organization hard-delete endpoint (`DELETE`). */
export function consoleOrganizationDeletePath(organizationId: string): string {
  return `/diagnostics/console/organizations/${encodeURIComponent(organizationId)}`;
}

/** Authoritative bulk organization hard-delete endpoint (`POST`). */
export const CONSOLE_ORGANIZATION_RECORDS_DELETE_PATH =
  '/diagnostics/console/organization-records/delete';

/** Organization failure codes (existing error envelope `code`). */
export const NATIVE_ORGANIZATION_FAILURE_CODES = [
  'ORGANIZATION_NOT_FOUND',
  'ORGANIZATION_SCOPE_CONFLICT',
  'REQUEST_ID_REUSED',
  'PROFILE_NOT_FOUND',
  'ORG_TEAM_CAP_REACHED',
  'ORG_AGENT_CAP_REACHED',
  'TEAM_MEMBER_CAP_REACHED',
  'TEAM_MIN_MEMBERS',
  'HOME_TEAM_CONFLICT',
  'ORCHESTRATOR_TEAM_MEMBERSHIP_FORBIDDEN',
  'ORG_TEAM_MODEL_FORBIDDEN',
  'STALE_TEAM_REVISION',
  'TEAM_NOT_ACTIVE',
  'TEAM_BUSY',
  'ORGANIZATION_COORDINATOR_REQUIRED',
  'ORG_STAFFED_FORGE_SESSION_UNSUPPORTED',
  'ORG_STAFFING_BIND_INCOMPLETE',
  // Project-first P1: the organization lives inside a project.
  'PROJECT_NOT_FOUND',
  'PROJECT_SCOPE_UNAVAILABLE',
  'PROJECT_WORKSPACE_SHARED',
  'WORKSPACE_HAS_ORGANIZATION',
  'WORKSPACE_SCOPE_NOT_ACTIVE',
  'ORGANIZATION_PROJECT_MISMATCH',
] as const;

export type NativeOrganizationFailureCode = (typeof NATIVE_ORGANIZATION_FAILURE_CODES)[number];

/** Returns the organization failure code carried by a gateway error, or null for any other failure. */
export function nativeOrganizationFailureCode(error: unknown): NativeOrganizationFailureCode | null {
  if (!(error instanceof GatewayHttpError)) {
    return null;
  }
  return NATIVE_ORGANIZATION_FAILURE_CODES.find((code) => code === error.code) ?? null;
}

export const ORGANIZATION_NAME_MAX_CHARS = 128;
export const ORGANIZATION_PURPOSE_MAX_CHARS = 2048;
export const TEAM_NAME_MAX_CHARS = 128;
export const TEAM_PURPOSE_MAX_CHARS = 2048;
export const TEAM_ROLE_LABEL_MAX_CHARS = 64;
export const TEAM_SIZE_MIN = 2;
export const TEAM_SIZE_MAX = 8;

const LINE_BREAK = /[\r\n]/;

export function isSingleLine(value: string): boolean {
  return !LINE_BREAK.test(value);
}

export function organizationLedgerPath(organizationId: string): string {
  return `${NATIVE_ORGANIZATIONS_PATH}/${encodeURIComponent(organizationId)}/ledger`;
}

export function organizationTeamsPath(organizationId: string): string {
  return `${NATIVE_ORGANIZATIONS_PATH}/${encodeURIComponent(organizationId)}/teams`;
}

export type NativeTeamAction = 'members/add' | 'members/remove' | 'retire' | 'delete';

export function organizationTeamActionPath(
  organizationId: string,
  teamId: string,
  action: NativeTeamAction,
): string {
  return `${organizationTeamsPath(organizationId)}/${encodeURIComponent(teamId)}/${action}`;
}

/** Validates a team-create body against the slice-1 size bounds before it leaves the client. */
export function assertNativeTeamCreateBody(request: CreateNativeTeamRequest): void {
  if (request.name.trim().length === 0 || request.name.length > TEAM_NAME_MAX_CHARS) {
    throw new RangeError(`team name must be non-blank and at most ${String(TEAM_NAME_MAX_CHARS)} characters`);
  }
  if (request.purpose.trim().length === 0 || request.purpose.length > TEAM_PURPOSE_MAX_CHARS) {
    throw new RangeError(`team purpose must be non-blank and at most ${String(TEAM_PURPOSE_MAX_CHARS)} characters`);
  }
  if (
    !Number.isSafeInteger(request.maxMembers) ||
    request.maxMembers < TEAM_SIZE_MIN ||
    request.maxMembers > TEAM_SIZE_MAX
  ) {
    throw new RangeError(`maxMembers must be between ${String(TEAM_SIZE_MIN)} and ${String(TEAM_SIZE_MAX)}`);
  }
  if (request.members.length < TEAM_SIZE_MIN || request.members.length > request.maxMembers) {
    throw new RangeError('member count must be between 2 and maxMembers');
  }
}

export function assertExpectedTeamRevision(expectedTeamRevision: number): void {
  if (!Number.isSafeInteger(expectedTeamRevision) || expectedTeamRevision < 1) {
    throw new RangeError('expectedTeamRevision must be a positive safe integer');
  }
}

export function buildCreateNativeTeamWireBody(request: CreateNativeTeamRequest): Record<string, unknown> {
  return {
    requestId: request.requestId,
    teamId: request.teamId,
    name: request.name,
    purpose: request.purpose,
    maxMembers: request.maxMembers,
    members: request.members.map((member) => ({
      profileId: member.profileId,
      role: member.role,
      personaSkillId: member.personaSkillId ?? null,
    })),
  };
}

export function buildMutateNativeTeamWireBody(
  action: NativeTeamAction,
  request: AddNativeTeamMemberRequest | RemoveNativeTeamMemberRequest | RetireNativeTeamRequest,
): Record<string, unknown> {
  if (action === 'members/add' && 'profileId' in request) {
    return {
      requestId: request.requestId,
      expectedTeamRevision: request.expectedTeamRevision,
      profileId: request.profileId,
      role: request.role,
      personaSkillId: request.personaSkillId ?? null,
    };
  }
  return { ...request };
}
