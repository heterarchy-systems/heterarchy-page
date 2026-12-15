import type { OrganizationTeamMemberRecord } from '../../api/nativeOrganizationTypes';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';

/** Wire-safe persona skill ID pattern matching Orchestration and Gateway validation. */
export const PERSONA_SKILL_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** Sentinel option value revealing the fallback custom skill-ID text input when no skills are loaded. */
export const CUSTOM_PERSONA_SKILL_OPTION = '__custom_persona_skill__';

const MAX_OPTION_DESC_CHARS = 64;

export interface PersonaSkillOption {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly isPersona: boolean;
}

export interface PersonaSkillOptionGroups {
  readonly personaSkills: readonly PersonaSkillOption[];
  readonly otherSkills: readonly PersonaSkillOption[];
  readonly allIds: ReadonlySet<string>;
}

export function normalizePersonaSkillId(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isValidPersonaSkillId(value: string): boolean {
  return PERSONA_SKILL_ID_PATTERN.test(value.trim());
}

/**
 * Deduplicates and partitions dynamically discovered installed skills into
 * Mission Persona skills (`persona-*`) and other valid installed skills.
 */
export function buildPersonaSkillOptionGroups(
  availableSkills: readonly WorkspaceSkillView[],
): PersonaSkillOptionGroups {
  const byId = new Map<string, PersonaSkillOption>();
  for (const skill of availableSkills) {
    const id = skill.id.trim();
    if (!PERSONA_SKILL_ID_PATTERN.test(id) || byId.has(id)) continue;
    byId.set(id, {
      id,
      name: skill.name.trim() || id,
      description: skill.description.trim(),
      isPersona: id.startsWith('persona-'),
    });
  }

  const personaSkills: PersonaSkillOption[] = [];
  const otherSkills: PersonaSkillOption[] = [];
  for (const option of byId.values()) {
    if (option.isPersona) personaSkills.push(option);
    else otherSkills.push(option);
  }
  personaSkills.sort((a, b) => a.id.localeCompare(b.id));
  otherSkills.sort((a, b) => a.id.localeCompare(b.id));
  return { personaSkills, otherSkills, allIds: new Set(byId.keys()) };
}

export function formatPersonaSkillOptionLabel(option: PersonaSkillOption): string {
  const desc = option.description.replace(/\s+/g, ' ').trim();
  if (desc.length === 0) return option.id;
  const shortDesc =
    desc.length > MAX_OPTION_DESC_CHARS
      ? `${desc.slice(0, MAX_OPTION_DESC_CHARS - 1).trimEnd()}…`
      : desc;
  return `${option.id} — ${shortDesc}`;
}

export function resolveMemberPersonaSkillId(
  member: OrganizationTeamMemberRecord,
  profiles: readonly AgentProfileView[],
): string | null {
  const explicit = normalizePersonaSkillId(member.personaSkillId);
  if (explicit !== null) return explicit;
  if (member.profileId === null) return null;
  const bound = profiles.find((profile) => profile.profileId === member.profileId);
  return normalizePersonaSkillId(bound?.personaSkillId);
}
