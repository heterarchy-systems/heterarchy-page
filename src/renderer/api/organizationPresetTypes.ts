import type { TeamPresetMemberSpec } from './teamPresetTypes';

export interface OrganizationPresetTeamSpec {
  readonly team_name: string;
  readonly purpose: string;
  readonly members: readonly TeamPresetMemberSpec[];
}

export interface OrganizationPresetItem {
  readonly preset_id: string;
  readonly display_name: string;
  readonly description: string;
  readonly organization_purpose: string;
  readonly orchestrator: TeamPresetMemberSpec;
  readonly teams: readonly OrganizationPresetTeamSpec[];
  readonly updated_at_ms: number;
}

export interface OrganizationPresetsResponse {
  readonly presets: readonly OrganizationPresetItem[];
}

export interface UpsertOrganizationPresetInput {
  readonly preset_id: string;
  readonly display_name: string;
  readonly description: string;
  readonly organization_purpose: string;
  readonly orchestrator: TeamPresetMemberSpec;
  readonly teams: readonly OrganizationPresetTeamSpec[];
}

export interface ApplyOrganizationPresetInput {
  readonly workspace_id: string;
  readonly organization_id?: string | null | undefined;
  readonly create_new?: boolean | undefined;
  readonly organization_name?: string | undefined;
  readonly replace_existing_teams?: boolean | undefined;
  readonly reuse_idle_profiles?: boolean | undefined;
}

export interface ApplyOrganizationPresetResponse {
  readonly preset_id: string;
  readonly organization_id: string;
  readonly orchestrator_profile_id: string;
  readonly created_team_ids: readonly string[];
  readonly created_profile_ids: readonly string[];
  readonly reused_profile_ids: readonly string[];
}
