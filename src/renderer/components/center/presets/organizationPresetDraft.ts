import { deriveOrganizationPresetId } from '../../../api/organizationPresetClient';
import type {
  OrganizationPresetTeamSpec,
  UpsertOrganizationPresetInput,
} from '../../../api/organizationPresetTypes';
import { inferCliEngineFromModel } from '../../../api/teamPresetClient';
import type {
  TeamPresetCliEngine,
  TeamPresetItem,
  TeamPresetMemberSpec,
} from '../../../api/teamPresetTypes';
import {
  isRetiredBenchmarkModelId,
  type ModelCatalogSnapshot,
} from '../../../config/modelCatalog';
import {
  isValidPersonaSkillId,
  normalizePersonaSkillId,
} from '../personaSkillOptions';

export interface MemberDraft {
  readonly key: string;
  readonly displayName: string;
  readonly roleLabel: string;
  readonly cliEngine: TeamPresetCliEngine;
  readonly modelId: string;
  readonly reasoningEffort: string;
  readonly personaSkillId: string;
  readonly capabilitiesText: string;
}

export interface TeamDraft {
  readonly key: string;
  readonly teamName: string;
  readonly purpose: string;
  readonly members: readonly MemberDraft[];
}

export interface InitialPresetFields {
  readonly fallbackModel: string;
  readonly fallbackEffort: string;
  readonly displayName: string;
  readonly presetId: string;
  readonly idEdited: boolean;
  readonly purpose: string;
  readonly description: string;
  readonly orchestrator: MemberDraft;
  readonly teams: readonly TeamDraft[];
  readonly importPresetId: string;
}

type BuildResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

export const MAX_TEAMS = 4;
export const MAX_TEAM_SEATS = 8;

export function isTeamPresetCliEngine(value: string): value is TeamPresetCliEngine {
  return value === 'claude' || value === 'agy' || value === 'codex';
}

export function makeMemberDraft(
  key: string,
  modelId: string,
  effort: string,
  defaults?: Partial<
    Pick<MemberDraft, 'displayName' | 'roleLabel' | 'personaSkillId' | 'capabilitiesText'>
  >,
): MemberDraft {
  return {
    key,
    displayName: defaults?.displayName ?? '',
    roleLabel: defaults?.roleLabel ?? '',
    cliEngine: inferCliEngineFromModel(null, modelId),
    modelId,
    reasoningEffort: effort,
    personaSkillId: defaults?.personaSkillId ?? '',
    capabilitiesText: defaults?.capabilitiesText ?? '',
  };
}

export function toMemberDraft(key: string, spec: TeamPresetMemberSpec): MemberDraft {
  return {
    key,
    displayName: spec.displayName,
    roleLabel: spec.roleLabel,
    cliEngine: spec.cliEngine,
    modelId: spec.modelId,
    reasoningEffort: spec.reasoningEffort,
    personaSkillId: spec.personaSkillId ?? '',
    capabilitiesText: spec.baseCapabilities.join(', '),
  };
}

export function makeEmptyTeam(key: string, defaultModel: string, defaultEffort: string): TeamDraft {
  return {
    key,
    teamName: '',
    purpose: '',
    members: [
      makeMemberDraft(`${key}-m0`, defaultModel, defaultEffort),
      makeMemberDraft(`${key}-m1`, defaultModel, defaultEffort),
    ],
  };
}

export function isBlankStarterTeam(team: TeamDraft): boolean {
  return (
    team.teamName.trim().length === 0 &&
    team.purpose.trim().length === 0 &&
    team.members.every(
      (m) => m.displayName.trim().length === 0 && m.roleLabel.trim().length === 0,
    )
  );
}

export function resolveInitialOrchestrator(
  initialPreset: UpsertOrganizationPresetInput | undefined,
  fallbackModel: string,
  fallbackEffort: string,
  hasCeoSkill: boolean,
): MemberDraft {
  if (initialPreset !== undefined) {
    return toMemberDraft('orch', initialPreset.orchestrator);
  }
  return makeMemberDraft('orch', fallbackModel, fallbackEffort, {
    displayName: 'CEO 오케스트레이터',
    roleLabel: 'CEO · 조직 총괄',
    personaSkillId: hasCeoSkill ? 'persona-quant-ceo' : '',
    capabilitiesText: 'orchestrate',
  });
}

export function resolveInitialTeams(
  initialPreset: UpsertOrganizationPresetInput | undefined,
  fallbackModel: string,
  fallbackEffort: string,
): readonly TeamDraft[] {
  if (initialPreset !== undefined && initialPreset.teams.length > 0) {
    return initialPreset.teams.map((team, idx) => ({
      key: `team-${String(idx)}`,
      teamName: team.team_name,
      purpose: team.purpose,
      members: team.members.map((m, mIdx) =>
        toMemberDraft(`team-${String(idx)}-m${String(mIdx)}`, m),
      ),
    }));
  }
  return [makeEmptyTeam('team-0', fallbackModel, fallbackEffort)];
}

export function importTeamIntoList(
  prev: readonly TeamDraft[],
  chosen: TeamPresetItem,
  seq: number,
): readonly TeamDraft[] {
  const imported: TeamDraft = {
    key: `team-import-${String(seq)}`,
    teamName: chosen.displayName,
    purpose: chosen.description,
    members: chosen.members.map((m, idx) =>
      toMemberDraft(`team-import-${String(seq)}-m${String(idx)}`, m),
    ),
  };
  if (prev.length === 1 && prev[0] !== undefined && isBlankStarterTeam(prev[0])) {
    return [imported];
  }
  return prev.length >= MAX_TEAMS ? prev : [...prev, imported];
}

export function updateTeamAt(
  prev: readonly TeamDraft[],
  teamIdx: number,
  updater: (team: TeamDraft) => TeamDraft,
): readonly TeamDraft[] {
  return prev.map((tItem, i) => (i === teamIdx ? updater(tItem) : tItem));
}

export function canImportTeamSlot(teams: readonly TeamDraft[]): boolean {
  const firstTeam = teams[0];
  return (
    teams.length < MAX_TEAMS ||
    (teams.length === 1 && firstTeam !== undefined && isBlankStarterTeam(firstTeam))
  );
}

function validateMemberDraft(
  member: MemberDraft,
  retiredMsg: (model: string) => string,
): BuildResult<TeamPresetMemberSpec> {
  const displayName = member.displayName.trim();
  const roleLabel = member.roleLabel.trim();
  const modelId = member.modelId.trim();
  const reasoningEffort = member.reasoningEffort.trim();
  if (!displayName || !roleLabel || !modelId || !reasoningEffort) {
    return { ok: false, error: '모든 구성원의 이름, 역할, 모델, 추론 강도를 입력해 주세요.' };
  }
  if (isRetiredBenchmarkModelId(modelId)) {
    return { ok: false, error: retiredMsg(modelId) };
  }
  const persona = normalizePersonaSkillId(member.personaSkillId);
  if (persona !== null && !isValidPersonaSkillId(persona)) {
    return { ok: false, error: '유효하지 않은 페르소나 스킬 ID 형식입니다.' };
  }
  return {
    ok: true,
    value: {
      displayName,
      roleLabel,
      cliEngine: member.cliEngine,
      modelId,
      reasoningEffort,
      personaSkillId: persona,
      baseCapabilities: member.capabilitiesText
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0),
    },
  };
}

function buildTeamSpec(
  team: TeamDraft,
  retiredMsg: (model: string) => string,
): BuildResult<OrganizationPresetTeamSpec> {
  const teamName = team.teamName.trim();
  if (!teamName) {
    return { ok: false, error: '모든 팀의 이름을 입력해 주세요.' };
  }
  if (team.members.length === 0) {
    return { ok: false, error: `"${teamName}" 팀에 최소 1명의 구성원이 필요합니다.` };
  }
  const members: TeamPresetMemberSpec[] = [];
  for (const member of team.members) {
    const mRes = validateMemberDraft(member, retiredMsg);
    if (!mRes.ok) return mRes;
    members.push(mRes.value);
  }
  return { ok: true, value: { team_name: teamName, purpose: team.purpose.trim(), members } };
}

export function buildOrgPresetInput(
  presetId: string,
  displayName: string,
  description: string,
  purpose: string,
  orchestrator: MemberDraft,
  teams: readonly TeamDraft[],
  retiredMsg: (model: string) => string,
):
  | { readonly ok: true; readonly input: UpsertOrganizationPresetInput }
  | { readonly ok: false; readonly error: string } {
  const orchResult = validateMemberDraft(orchestrator, retiredMsg);
  if (!orchResult.ok) return orchResult;
  if (teams.length === 0 || teams.length > MAX_TEAMS) {
    return { ok: false, error: '조직 프리셋에는 1~4개의 부서/팀이 필요합니다.' };
  }
  const builtTeams: OrganizationPresetTeamSpec[] = [];
  for (const team of teams) {
    const teamResult = buildTeamSpec(team, retiredMsg);
    if (!teamResult.ok) return teamResult;
    builtTeams.push(teamResult.value);
  }
  return {
    ok: true,
    input: {
      preset_id: presetId.trim() || deriveOrganizationPresetId(displayName),
      display_name: displayName.trim(),
      description: description.trim(),
      organization_purpose: purpose.trim() || description.trim(),
      orchestrator: orchResult.value,
      teams: builtTeams,
    },
  };
  }

function resolveCatalogFallbackDefaults(catalog: ModelCatalogSnapshot): {
  readonly fallbackModel: string;
  readonly fallbackEffort: string;
} {
  const firstModel = catalog.models[0];
  return {
    fallbackModel: firstModel?.id ?? 'claude-opus-5-5',
    fallbackEffort: firstModel?.defaultEffect ?? 'high',
  };
}

export function resolveInitialPresetFields(
  initialPreset: UpsertOrganizationPresetInput | undefined,
  savedTeamPresets: readonly TeamPresetItem[],
  catalog: ModelCatalogSnapshot,
  hasCeoSkill: boolean,
): InitialPresetFields {
  const { fallbackModel, fallbackEffort } = resolveCatalogFallbackDefaults(catalog);
  const presetId = initialPreset?.preset_id ?? '';
  return {
    fallbackModel,
    fallbackEffort,
    displayName: initialPreset?.display_name ?? '',
    presetId,
    idEdited: presetId.length > 0,
    purpose: initialPreset?.organization_purpose ?? '',
    description: initialPreset?.description ?? '',
    orchestrator: resolveInitialOrchestrator(
      initialPreset,
      fallbackModel,
      fallbackEffort,
      hasCeoSkill,
    ),
    teams: resolveInitialTeams(initialPreset, fallbackModel, fallbackEffort),
    importPresetId: savedTeamPresets[0]?.presetId ?? '',
  };
}
