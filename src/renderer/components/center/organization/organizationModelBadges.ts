import type { OrganizationTeamMemberRecord } from '../../../api/nativeOrganizationTypes';
import type { AgentProfileView } from '../../types/uiModels';
import type {
  AgentEngineKind,
  ResolvedAgentModelBadge,
  TeamModelMixChip,
} from './organizationViewContracts';

const VENDOR_SLASH_PREFIX_RE = /^(?:agy|claude)\//i;
const GEMINI_CODENAME_RE = /^gemini-(?:4-)?(neon|hydrogen|carbon|helium|argon)$/i;
const CLAUDE_FAMILY_RE = /^claude-(fable|opus|sonnet|haiku)(?:-(\d+)(?:[.-](\d+))?)?(?:-\d{8})?$/i;
const REDUNDANT_VENDOR_PREFIX_RE = /^(?:claude|gemini)-/i;

function normalizeEngineKind(raw: string | null | undefined): AgentEngineKind {
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower === 'claude' || lower.includes('anthropic')) return 'claude';
  if (lower === 'agy' || lower.includes('antigravity') || lower.includes('gemini')) return 'agy';
  if (lower === 'codex' || lower.includes('openai')) return 'codex';
  return 'unknown';
}

function formatEngineDisplay(engine: AgentEngineKind, fallbackFamily?: string): string {
  if (engine === 'claude') return 'Claude';
  if (engine === 'agy') return 'AGY';
  if (engine === 'codex') return 'Codex';
  const trimmed = (fallbackFamily ?? '').trim();
  return trimmed.length > 0 ? trimmed : 'CLI';
}

function capitalizeWord(word: string): string {
  return word.length > 0 ? `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}` : '';
}

function formatClaudeFamilyStem(stripped: string): string | null {
  const match = CLAUDE_FAMILY_RE.exec(stripped);
  const rawFamily = match?.[1];
  if (rawFamily === undefined) return null;
  const family = capitalizeWord(rawFamily);
  const major = match?.[2];
  if (major === undefined) return family;
  const minor = match?.[3];
  return minor !== undefined ? `${family} ${major}.${minor}` : `${family} ${major}`;
}

export function formatFriendlyModelStem(rawModelId: string): string {
  const trimmed = rawModelId.trim();
  if (trimmed.length === 0) return '';
  const stripped = trimmed.replace(VENDOR_SLASH_PREFIX_RE, '');
  const geminiCodename = GEMINI_CODENAME_RE.exec(stripped)?.[1];
  if (geminiCodename !== undefined) return capitalizeWord(geminiCodename);
  const claudeStem = formatClaudeFamilyStem(stripped);
  if (claudeStem !== null) return claudeStem;
  const withoutVendor = stripped.replace(REDUNDANT_VENDOR_PREFIX_RE, '').trim();
  return withoutVendor.length > 0 ? withoutVendor : trimmed;
}

function trimNonEmpty(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function formatBadgeLabels(
  engineLabel: string,
  modelId: string | null,
  reasoning: string | null,
): {
  readonly compactLabel: string;
  readonly shortModelLabel: string;
  readonly shortDisplayLabel: string;
} {
  if (modelId === null) {
    return { compactLabel: engineLabel, shortModelLabel: engineLabel, shortDisplayLabel: engineLabel };
  }
  const suffix = reasoning !== null ? ` · ${reasoning}` : '';
  const shortModelLabel = `${modelId}${suffix}`;
  const friendlyStem = formatFriendlyModelStem(modelId);
  return {
    compactLabel: `${engineLabel} · ${shortModelLabel}`,
    shortModelLabel,
    shortDisplayLabel: `${friendlyStem}${suffix}`,
  };
}

export function resolveProfileModelBadge(
  profile: AgentProfileView | undefined,
  verifiedRuntimeModel?: string | null,
): ResolvedAgentModelBadge {
  if (profile === undefined) {
    return {
      engine: 'unknown',
      engineLabel: 'CLI',
      modelId: null,
      reasoning: null,
      compactLabel: '—',
      shortModelLabel: '—',
      shortDisplayLabel: '—',
      verifiedRuntimeModel: verifiedRuntimeModel ?? null,
    };
  }
  const pref = profile.executionPreference ?? null;
  const rawEngine = pref?.cliEngine ?? profile.cliEngine ?? profile.providerFamily;
  const engine = normalizeEngineKind(rawEngine);
  const engineLabel = formatEngineDisplay(engine, profile.providerFamily);
  const modelId = trimNonEmpty(pref?.preferredModel ?? profile.preferredModel);
  const reasoning = trimNonEmpty(pref?.preferredReasoning ?? profile.preferredReasoning);
  const labels = formatBadgeLabels(engineLabel, modelId, reasoning);

  return {
    engine,
    engineLabel,
    modelId,
    reasoning,
    ...labels,
    verifiedRuntimeModel: verifiedRuntimeModel ?? null,
  };
}

export function resolveMemberModelBadge(
  member: Pick<OrganizationTeamMemberRecord, 'profileId'>,
  profiles: readonly AgentProfileView[],
  verifiedRuntimeModel?: string | null,
): ResolvedAgentModelBadge {
  const profile =
    member.profileId !== null
      ? profiles.find((item) => item.profileId === member.profileId)
      : undefined;
  return resolveProfileModelBadge(profile, verifiedRuntimeModel);
}

export function summarizeTeamModelMix(
  members: readonly Pick<OrganizationTeamMemberRecord, 'profileId'>[],
  profiles: readonly AgentProfileView[],
): readonly TeamModelMixChip[] {
  const counts = new Map<AgentEngineKind, { readonly label: string; count: number }>();
  for (const member of members) {
    const badge = resolveMemberModelBadge(member, profiles);
    const existing = counts.get(badge.engine);
    if (existing !== undefined) {
      existing.count += 1;
    } else {
      counts.set(badge.engine, { label: badge.engineLabel, count: 1 });
    }
  }
  const order: readonly AgentEngineKind[] = ['claude', 'agy', 'codex', 'unknown'];
  const result: TeamModelMixChip[] = [];
  for (const engine of order) {
    const entry = counts.get(engine);
    if (entry !== undefined && entry.count > 0) {
      result.push({
        engine,
        label: `${entry.label} ×${String(entry.count)}`,
        count: entry.count,
      });
    }
  }
  return result;
}
