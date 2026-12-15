import type { ProfileId, ProfileRevision, RequestId } from '../../shared/ids';

export type CliEngine = 'codex' | 'agy' | 'claude';
export type ProfileLifecycleState = 'active' | 'disabled' | 'retired';
export type ProfileProviderFamily = 'unbound' | 'chatgpt';
export type ProfileCreationOrigin =
  | 'user_manual'
  | 'agent_request'
  | 'imported'
  | 'system_bootstrap';
export type ProfileMutationKind = 'create' | 'update' | 'disable' | 'retire';

export interface ExecutionPreference {
  readonly cliEngine: CliEngine;
  readonly preferredModel: string;
  readonly preferredReasoning: string | null;
  readonly capabilities: readonly string[];
  readonly rolePromptDigestHex: string | null;
}

export interface AgentProfile {
  readonly profileId: ProfileId;
  readonly requestId: RequestId;
  readonly stableName: string;
  readonly displayName: string;
  readonly providerFamily: ProfileProviderFamily;
  readonly preferredModel: string | null;
  readonly preferredReasoning: string | null;
  readonly baseCapabilities: readonly string[];
  readonly lifecycleState: ProfileLifecycleState;
  readonly creationOrigin: ProfileCreationOrigin;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly lastUsedAtMs: number | null;
  readonly revision: ProfileRevision;
  readonly executionPreference: ExecutionPreference | null;
  readonly personaSkillId?: string | null | undefined;
}

export interface UpdateProfileConfigRequest {
  readonly expectedRevision: ProfileRevision;
  readonly displayName: string;
  readonly preferredModel: string | null;
  readonly preferredReasoning: string | null;
  readonly baseCapabilities: readonly string[];
  readonly executionPreference?: ExecutionPreference | null | undefined;
  readonly personaSkillId?: string | null | undefined;
}

export interface UpdateProfileConfigResponse {
  readonly profile: AgentProfile;
}
