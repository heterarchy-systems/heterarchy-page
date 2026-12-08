import type {
  DagRunLaunchAcceptance,
  OrganizationLeadershipWire,
  OrganizationLedgerSnapshot,
  OrganizationTeamLedgerView,
  OrganizationTeamMemberView,
} from '../../api/types';
import {
  pickReplacementUsableModel,
  type ModelAvailability,
} from '../../config/modelAvailability';
import {
  findBenchmarkModelByIdOrName,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
} from '../../config/modelCatalog';
import type { AgentProfileView } from '../types/uiModels';
import type {
  DiscussionEffectsMap,
  DiscussionModelsMap,
} from './discussionRoundtableSeats';

export interface OrganizationTeamOption {
  readonly teamId: string;
  readonly name: string;
  readonly activeMemberCount: number;
  readonly hasConfirmedLeader: boolean;
}

export interface TeamLaunchDagRequest {
  readonly teamId: string;
  readonly teamName: string;
  readonly prompt: string;
  readonly activeMemberCount: number;
  readonly launchAcceptance?: DagRunLaunchAcceptance | undefined;
}

export interface TeamExecutionRoleMapping {
  readonly coordinatorName: string | null;
  readonly coordinatorSource: 'team' | 'workspace' | 'none';
  readonly hasConfirmedLeader: boolean;
  readonly workers: readonly OrganizationTeamMemberView[];
  readonly verifierName: string | null;
  readonly canLaunchDag: boolean;
  readonly canStartDiscussion: boolean;
}

export interface TeamDiscussionPreset {
  readonly teamId: string;
  readonly teamName: string;
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly goalPlaceholder?: string | undefined;
}

export function isConfirmedLeadership(
  leadership: OrganizationLeadershipWire | null | undefined,
): leadership is OrganizationLeadershipWire {
  if (leadership === null || leadership === undefined) {
    return false;
  }
  const state = leadership.state.toLowerCase();
  return (
    leadership.leaderParticipationId !== null &&
    (state === 'active' || state === 'stabilizing')
  );
}

function resolveEffectiveLeadership(
  entry: OrganizationTeamLedgerView,
  ledger: OrganizationLedgerSnapshot,
): {
  readonly source: 'team' | 'workspace' | 'none';
  readonly leadership: OrganizationLeadershipWire | null;
} {
  if (isConfirmedLeadership(entry.leadership)) {
    return { source: 'team', leadership: entry.leadership };
  }
  if (isConfirmedLeadership(ledger.workspaceLeadership)) {
    return { source: 'workspace', leadership: ledger.workspaceLeadership };
  }
  return { source: 'none', leadership: null };
}

function findExternalVerifierDisplayName(
  entry: OrganizationTeamLedgerView,
  leaderProfileId: string | null,
  profiles: readonly AgentProfileView[],
): string | null {
  const teamProfileIds = new Set<string>();
  for (const member of entry.activeMembers) {
    if (member.profileId !== null && member.profileId.length > 0) {
      teamProfileIds.add(member.profileId);
    }
  }
  if (leaderProfileId !== null && leaderProfileId.length > 0) {
    teamProfileIds.add(leaderProfileId);
  }
  const external = profiles.find(
    (profile) =>
      profile.lifecycleState.toLowerCase() !== 'retired' &&
      !teamProfileIds.has(profile.profileId),
  );
  return external?.displayName ?? null;
}

export function resolveTeamExecutionRoleMapping(params: {
  readonly entry: OrganizationTeamLedgerView;
  readonly ledger: OrganizationLedgerSnapshot;
  readonly profiles: readonly AgentProfileView[];
}): TeamExecutionRoleMapping {
  const { entry, ledger, profiles } = params;
  const isRetired = entry.team.state.toLowerCase() === 'retired';
  const { source: coordinatorSource, leadership } = resolveEffectiveLeadership(entry, ledger);
  const leaderPartId = leadership?.leaderParticipationId ?? null;
  const matchedLeaderMember = entry.activeMembers.find((m) => m.participationId === leaderPartId);
  const coordinatorName = leadership?.leaderDisplayName ?? matchedLeaderMember?.displayName ?? null;
  const nonLeaderMembers = entry.activeMembers.filter((m) => m.participationId !== leaderPartId);
  const workers = nonLeaderMembers.length > 0 ? nonLeaderMembers : entry.activeMembers;
  const verifierName = findExternalVerifierDisplayName(
    entry,
    leadership?.leaderProfileId ?? null,
    profiles,
  );
  const hasConfirmedLeader = coordinatorSource !== 'none';
  const hasActiveMembers = entry.activeMembers.length > 0;

  return {
    coordinatorName,
    coordinatorSource,
    hasConfirmedLeader,
    workers,
    verifierName,
    canLaunchDag: !isRetired && hasActiveMembers && hasConfirmedLeader,
    canStartDiscussion: !isRetired && hasActiveMembers,
  };
}

export function extractActiveOrganizationTeamOptions(
  ledger: OrganizationLedgerSnapshot | null | undefined,
): readonly OrganizationTeamOption[] {
  if (ledger === null || ledger === undefined || !ledger.workspaceCanonical) {
    return [];
  }
  const workspaceConfirmed = isConfirmedLeadership(ledger.workspaceLeadership);
  return ledger.teams
    .filter((entry) => entry.team.state.toLowerCase() !== 'retired')
    .map((entry) => ({
      teamId: entry.team.teamId,
      name: entry.team.name,
      activeMemberCount: entry.activeMembers.length,
      hasConfirmedLeader: isConfirmedLeadership(entry.leadership) || workspaceConfirmed,
    }));
}

function resolveAllowedModelForPreferredId(params: {
  readonly preferredModelId: string | null | undefined;
  readonly catalog: ModelCatalogSnapshot;
  readonly availabilityMap: ReadonlyMap<string, ModelAvailability>;
  readonly avoidIds: ReadonlySet<string>;
}): BenchmarkModelSpec {
  const { preferredModelId, catalog, availabilityMap, avoidIds } = params;
  const trimmed = preferredModelId?.trim() ?? '';
  if (trimmed.length > 0) {
    const matched = findBenchmarkModelByIdOrName(trimmed, undefined, catalog);
    if (matched !== undefined && availabilityMap.get(matched.id)?.usable !== false) {
      return matched;
    }
  }
  return (
    pickReplacementUsableModel(catalog.models, availabilityMap, avoidIds) ??
    pickReplacementUsableModel(catalog.models, availabilityMap, new Set()) ??
    catalog.defaultModel
  );
}

function resolvePreferredModelForMember(
  member: OrganizationTeamMemberView | undefined,
  profilesById: ReadonlyMap<string, AgentProfileView>,
): string | null {
  if (member === undefined) return null;
  if (member.preferredModel !== null) return member.preferredModel;
  return member.profileId !== null
    ? (profilesById.get(member.profileId)?.preferredModel ?? null)
    : null;
}

function resolveLeaderPreferredModel(
  entry: OrganizationTeamLedgerView,
  leadership: OrganizationLeadershipWire | null,
  profilesById: ReadonlyMap<string, AgentProfileView>,
): string | null {
  if (leadership === null) return null;
  const leaderMember = entry.activeMembers.find(
    (m) => m.participationId === leadership.leaderParticipationId,
  );
  const memberModel = resolvePreferredModelForMember(leaderMember, profilesById);
  if (memberModel !== null) return memberModel;
  return leadership.leaderProfileId !== null
    ? (profilesById.get(leadership.leaderProfileId)?.preferredModel ?? null)
    : null;
}

function pickTeamDebaterModels(params: {
  readonly orderedDebaters: readonly OrganizationTeamMemberView[];
  readonly profilesById: ReadonlyMap<string, AgentProfileView>;
  readonly catalog: ModelCatalogSnapshot;
  readonly availabilityMap: ReadonlyMap<string, ModelAvailability>;
}): readonly BenchmarkModelSpec[] {
  const count = Math.min(5, Math.max(2, params.orderedDebaters.length));
  const usedIds = new Set<string>();
  const pickedList: BenchmarkModelSpec[] = [];
  for (let index = 0; index < count; index += 1) {
    const preferred = resolvePreferredModelForMember(
      params.orderedDebaters[index],
      params.profilesById,
    );
    const picked = resolveAllowedModelForPreferredId({
      preferredModelId: preferred,
      catalog: params.catalog,
      availabilityMap: params.availabilityMap,
      avoidIds: usedIds,
    });
    usedIds.add(picked.id);
    pickedList.push(picked);
  }
  return pickedList;
}

export function resolveTeamDiscussionPreset(params: {
  readonly entry: OrganizationTeamLedgerView;
  readonly ledger: OrganizationLedgerSnapshot;
  readonly profiles: readonly AgentProfileView[];
  readonly catalog: ModelCatalogSnapshot;
  readonly availabilityMap: ReadonlyMap<string, ModelAvailability>;
}): TeamDiscussionPreset {
  const { entry, ledger, profiles, catalog, availabilityMap } = params;
  const profilesById = new Map(profiles.map((p) => [p.profileId, p]));
  const { leadership } = resolveEffectiveLeadership(entry, ledger);
  const moderatorModel = resolveAllowedModelForPreferredId({
    preferredModelId: resolveLeaderPreferredModel(entry, leadership, profilesById),
    catalog,
    availabilityMap,
    avoidIds: new Set(),
  });
  const nonLeader = entry.activeMembers.filter(
    (member) => member.participationId !== leadership?.leaderParticipationId,
  );
  const orderedDebaters = nonLeader.length > 0 ? nonLeader : entry.activeMembers;
  const [mA, mB, extraC, extraD, extraE] = pickTeamDebaterModels({
    orderedDebaters,
    profilesById,
    catalog,
    availabilityMap,
  });
  const modelA = mA ?? catalog.defaultModel;
  const modelB = mB ?? catalog.defaultModel;

  const models: DiscussionModelsMap = {
    a: modelA,
    moderator: moderatorModel,
    b: modelB,
    ...(extraC !== undefined ? { c: extraC } : {}),
    ...(extraD !== undefined ? { d: extraD } : {}),
    ...(extraE !== undefined ? { e: extraE } : {}),
  };
  const effects: DiscussionEffectsMap = {
    a: modelA.defaultEffect,
    moderator: moderatorModel.defaultEffect,
    b: modelB.defaultEffect,
    ...(extraC !== undefined ? { c: extraC.defaultEffect } : {}),
    ...(extraD !== undefined ? { d: extraD.defaultEffect } : {}),
    ...(extraE !== undefined ? { e: extraE.defaultEffect } : {}),
  };
  const trimmedPurpose = entry.team.purpose.trim();

  return {
    teamId: entry.team.teamId,
    teamName: entry.team.name,
    models,
    effects,
    ...(trimmedPurpose.length > 0 ? { goalPlaceholder: trimmedPurpose } : {}),
  };
}
