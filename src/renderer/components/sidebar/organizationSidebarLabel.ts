import type { WorkspaceOrganizationEntry } from '../../api/nativeOrganizationTypes';
import {
  formatFriendlyModelStem,
  resolveProfileModelBadge,
} from '../center/organization/organizationModelBadges';
import type { AgentProfileView } from '../types/uiModels';

function trimNonEmpty(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Formats an organization sidebar headline as `Orchestrator Model(Effect) - 작업 이름`.
 * Prefers wire orchestrator model/effect, falling back to the matching AgentProfile or display name.
 */
export function formatOrganizationSidebarLabel(
  entry: WorkspaceOrganizationEntry,
  profiles: readonly AgentProfileView[],
): string {
  const { orchestrator, displayName } = entry.organization;
  const profile = profiles.find((item) => item.profileId === orchestrator.profileId);
  const badge = profile !== undefined ? resolveProfileModelBadge(profile) : null;

  const rawModelId = trimNonEmpty(orchestrator.modelId) ?? badge?.modelId ?? null;
  const friendlyModel = rawModelId !== null ? formatFriendlyModelStem(rawModelId) : '';
  const modelLabel =
    friendlyModel.length > 0
      ? friendlyModel
      : (trimNonEmpty(orchestrator.displayName) ?? profile?.displayName ?? 'Orchestrator');

  const effect = trimNonEmpty(orchestrator.reasoningEffort) ?? badge?.reasoning ?? null;
  const modelPrefix = effect !== null ? `${modelLabel}(${effect})` : modelLabel;
  const workTitle = trimNonEmpty(entry.latestWorkTitle) ?? displayName;
  return `${modelPrefix} - ${workTitle}`;
}
