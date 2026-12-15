import type { OrganizationTeamMemberRecord } from '../../../api/nativeOrganizationTypes';
import type { AgentProfileView } from '../../types/uiModels';
import type {
  AgentEngineKind,
  ResolvedAgentModelBadge,
  TeamModelMixChip,
} from './organizationViewContracts';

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
      verifiedRuntimeModel: verifiedRuntimeModel ?? null,
    };
  }
  const pref = profile.executionPreference ?? null;
  const rawEngine = pref?.cliEngine ?? profile.cliEngine ?? profile.providerFamily;
  const engine = normalizeEngineKind(rawEngine);
  const engineLabel = formatEngineDisplay(engine, profile.providerFamily);
  const rawModel = (pref?.preferredModel ?? profile.preferredModel ?? '').trim();
  const modelId = rawModel.length > 0 ? rawModel : null;
  const rawReasoning = (pref?.preferredReasoning ?? profile.preferredReasoning ?? '').trim();
  const reasoning = rawReasoning.length > 0 ? rawReasoning : null;

  const shortModelLabel =
    modelId !== null
      ? reasoning !== null
        ? `${modelId} · ${reasoning}`
        : modelId
      : engineLabel;
  const compactLabel =
    modelId !== null ? `${engineLabel} · ${shortModelLabel}` : engineLabel;

  return {
    engine,
    engineLabel,
    modelId,
    reasoning,
    compactLabel,
    shortModelLabel,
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
