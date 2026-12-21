import type { NativeTeamMutationResponse } from './nativeOrganizationTypes';

export type TeamPresetCliEngine = 'claude' | 'agy' | 'codex';

export interface TeamPresetMemberSpec {
  readonly displayName: string;
  readonly roleLabel: string;
  readonly cliEngine: TeamPresetCliEngine;
  readonly modelId: string;
  readonly reasoningEffort: string;
  readonly personaSkillId: string | null;
  readonly baseCapabilities: readonly string[];
}

export interface TeamPresetItem {
  readonly presetId: string;
  readonly displayName: string;
  readonly description: string;
  readonly members: readonly TeamPresetMemberSpec[];
  readonly updatedAtMs: number;
}

export interface TeamPresetsResponse {
  readonly presets: readonly TeamPresetItem[];
}

export interface UpsertTeamPresetRequest {
  readonly presetId: string;
  readonly displayName: string;
  readonly description: string;
  readonly members: readonly TeamPresetMemberSpec[];
}

export interface ApplyTeamPresetRequest {
  readonly organizationId: string;
  readonly teamName?: string | null | undefined;
  readonly purpose?: string | null | undefined;
  readonly reuseIdleProfiles?: boolean | undefined;
}

export interface ApplyTeamPresetResponse {
  readonly preset: TeamPresetItem;
  readonly teamMutation: NativeTeamMutationResponse;
  readonly reusedProfileIds: readonly string[];
  readonly createdProfileIds: readonly string[];
}
