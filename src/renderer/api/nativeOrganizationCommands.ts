import { createRequestId, type RequestId } from '../../shared/ids';
import type { GatewayClient } from './gatewayClient';
import {
  mutationFingerprint,
  resolveMutationAttempt,
  type MutationAttempt,
} from './mutationAttempt';
import type {
  CreateNativeOrganizationResponse,
  NativeTeamMemberInput,
  NativeTeamMutationResponse,
} from './nativeOrganizationTypes';
import { nativeOrganizationFailureCode } from './nativeOrganizationWire';

export type NativeOrganizationCommandClient = Pick<
  GatewayClient,
  'createProjectOrganization' | 'createNativeTeam' | 'mutateNativeTeam'
>;

interface AttemptIds {
  readonly requestId: RequestId;
  readonly entityId: string;
}

export interface CreateOrganizationInput {
  readonly displayName: string;
  readonly purpose: string;
  readonly orchestratorProfileId: string;
}

export interface CreateTeamInput {
  readonly name: string;
  readonly purpose: string;
  readonly maxMembers: number;
  readonly members: readonly NativeTeamMemberInput[];
}

function freshIds(): AttemptIds {
  return { requestId: createRequestId(), entityId: globalThis.crypto.randomUUID() };
}

/**
 * Native Organization mutations with retry-safe identity: each submission scope remembers its last
 * unconfirmed attempt, so retrying the same submission replays the same requestId (and the same
 * client-chosen organizationId/teamId for creates). Success forgets the attempt.
 */
export class NativeOrganizationCommands {
  private readonly attempts = new Map<string, MutationAttempt<AttemptIds>>();
  private readonly client: NativeOrganizationCommandClient;

  public constructor(client: NativeOrganizationCommandClient) {
    this.client = client;
  }

  public createOrganization(
    projectId: string,
    input: CreateOrganizationInput,
    signal?: AbortSignal,
  ): Promise<CreateNativeOrganizationResponse> {
    return this.run(`organization:create:${projectId}`, input, (ids) =>
      this.client.createProjectOrganization(
        projectId,
        {
          requestId: ids.requestId,
          organizationId: ids.entityId,
          displayName: input.displayName,
          purpose: input.purpose,
          orchestratorProfileId: input.orchestratorProfileId,
        },
        signal,
      ),
    );
  }

  public createTeam(
    organizationId: string,
    input: CreateTeamInput,
    signal?: AbortSignal,
  ): Promise<NativeTeamMutationResponse> {
    return this.run(`team:create:${organizationId}`, input, (ids) =>
      this.client.createNativeTeam(
        organizationId,
        {
          requestId: ids.requestId,
          teamId: ids.entityId,
          name: input.name,
          purpose: input.purpose,
          maxMembers: input.maxMembers,
          members: input.members,
        },
        signal,
      ),
    );
  }

  public addMember(
    organizationId: string,
    teamId: string,
    input: {
      readonly expectedTeamRevision: number;
      readonly profileId: string;
      readonly role: string | null;
      readonly personaSkillId?: string | null | undefined;
    },
    signal?: AbortSignal,
  ): Promise<NativeTeamMutationResponse> {
    return this.run(`team:add:${teamId}`, input, (ids) =>
      this.client.mutateNativeTeam(
        organizationId,
        teamId,
        'members/add',
        {
          requestId: ids.requestId,
          expectedTeamRevision: input.expectedTeamRevision,
          profileId: input.profileId,
          role: input.role,
          personaSkillId: input.personaSkillId ?? null,
        },
        signal,
      ),
    );
  }

  public removeMember(
    organizationId: string,
    teamId: string,
    input: { readonly expectedTeamRevision: number; readonly participationId: string },
    signal?: AbortSignal,
  ): Promise<NativeTeamMutationResponse> {
    return this.run(`team:remove:${teamId}`, input, (ids) =>
      this.client.mutateNativeTeam(
        organizationId,
        teamId,
        'members/remove',
        {
          requestId: ids.requestId,
          expectedTeamRevision: input.expectedTeamRevision,
          participationId: input.participationId,
        },
        signal,
      ),
    );
  }

  public retireTeam(
    organizationId: string,
    teamId: string,
    input: { readonly expectedTeamRevision: number },
    signal?: AbortSignal,
  ): Promise<NativeTeamMutationResponse> {
    return this.run(`team:retire:${teamId}`, input, (ids) =>
      this.client.mutateNativeTeam(
        organizationId,
        teamId,
        'retire',
        { requestId: ids.requestId, expectedTeamRevision: input.expectedTeamRevision },
        signal,
      ),
    );
  }

  public deleteTeam(
    organizationId: string,
    teamId: string,
    input: { readonly expectedTeamRevision: number },
    signal?: AbortSignal,
  ): Promise<NativeTeamMutationResponse> {
    return this.run(`team:delete:${teamId}`, input, (ids) =>
      this.client.mutateNativeTeam(
        organizationId,
        teamId,
        'delete',
        { requestId: ids.requestId, expectedTeamRevision: input.expectedTeamRevision },
        signal,
      ),
    );
  }

  private async run<T>(
    scope: string,
    payload: unknown,
    send: (ids: AttemptIds) => Promise<T>,
  ): Promise<T> {
    const attempt = resolveMutationAttempt(
      this.attempts.get(scope) ?? null,
      mutationFingerprint(scope, payload),
      freshIds,
    );
    this.attempts.set(scope, attempt);
    try {
      const result = await send(attempt.ids);
      this.attempts.delete(scope);
      return result;
    } catch (error: unknown) {
      if (nativeOrganizationFailureCode(error) === 'REQUEST_ID_REUSED') {
        this.attempts.delete(scope);
      }
      throw error;
    }
  }
}
