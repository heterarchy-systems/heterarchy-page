import { canonicalizeBenchmarkModelId } from '../config/modelCatalog';
import type { GatewayClient } from './gatewayClient';
import type {
  AddSwarmMemberRequest,
  AgentProfile,
  CliEngine,
  ExecutionPreference,
  ForgePrincipalKind,
  ForgeWorkspaceScope,
  SwarmChannel,
  SwarmRun,
} from './types';
import {
  parseSwarmMessageId,
  type SwarmMemberId,
} from '../../shared/ids';

export interface RosterIdentitySlot {
  readonly memberId: SwarmMemberId;
  readonly rosterName: string;
  readonly role: AddSwarmMemberRequest['roleKind'];
  readonly objective: string;
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
}

export interface ResolvedSlotProfileEntry {
  readonly profile: AgentProfile;
  readonly preference: ExecutionPreference;
}

export async function resolveRosterProfilesByMemberId(
  client: GatewayClient,
  roster: readonly RosterIdentitySlot[],
  signal: AbortSignal,
  existingUsedProfileIds?: ReadonlySet<string>,
): Promise<ReadonlyMap<SwarmMemberId, ResolvedSlotProfileEntry>> {
  const profiles = await client.listProfiles(64, signal);
  const sharedByModelKey = new Map<string, ResolvedSlotProfileEntry>();
  const usedProfileIds = new Set<string>(existingUsedProfileIds);
  const usedByVerifierIds = new Set<string>();
  const resolvedByMember = new Map<SwarmMemberId, ResolvedSlotProfileEntry>();

  const createDistinctProfile = async (
    slot: RosterIdentitySlot,
    executionPreference: ExecutionPreference,
  ): Promise<AgentProfile> =>
    (
      await client.createProfile(
        {
          stableName: `composer-${slot.provider}-${globalThis.crypto.randomUUID()}`,
          displayName: `${slot.modelId} · ${slot.effect}`,
          preferredModel: slot.modelId,
          preferredReasoning: slot.effect,
          baseCapabilities: [],
          executionPreference,
        },
        signal,
      )
    ).profile;

  for (const rawSlot of roster) {
    const slot: RosterIdentitySlot = {
      ...rawSlot,
      modelId: canonicalizeBenchmarkModelId(rawSlot.modelId),
    };
    const key = `${slot.provider}\0${slot.modelId}\0${slot.effect}`;
    const executionPreference: ExecutionPreference = {
      cliEngine: slot.provider,
      preferredModel: slot.modelId,
      preferredReasoning: slot.effect,
      capabilities: [],
      rolePromptDigestHex: null,
    };

    const cached = sharedByModelKey.get(key);
    const collidesForVerifier =
      cached !== undefined &&
      (slot.role === 'verifier'
        ? usedProfileIds.has(cached.profile.profileId)
        : usedByVerifierIds.has(cached.profile.profileId));

    if (cached !== undefined && !collidesForVerifier) {
      usedProfileIds.add(cached.profile.profileId);
      if (slot.role === 'verifier') {
        usedByVerifierIds.add(cached.profile.profileId);
      }
      resolvedByMember.set(slot.memberId, cached);
      continue;
    }

    const matchingExisting = profiles.find(
      (entry) =>
        entry.lifecycleState === 'active' &&
        entry.executionPreference?.cliEngine === slot.provider &&
        entry.executionPreference.preferredModel === slot.modelId &&
        entry.executionPreference.preferredReasoning === slot.effect &&
        (slot.role === 'verifier'
          ? !usedProfileIds.has(entry.profileId)
          : !usedByVerifierIds.has(entry.profileId)),
    );

    const fallbackReusable =
      cached ??
      (() => {
        const anyMatching = profiles.find(
          (entry) =>
            entry.lifecycleState === 'active' &&
            entry.executionPreference?.cliEngine === slot.provider &&
            entry.executionPreference.preferredModel === slot.modelId &&
            entry.executionPreference.preferredReasoning === slot.effect,
        );
        return anyMatching !== undefined
          ? { profile: anyMatching, preference: executionPreference }
          : undefined;
      })();

    let profile: AgentProfile;
    if (matchingExisting !== undefined) {
      profile = matchingExisting;
    } else if (fallbackReusable !== undefined) {
      try {
        profile = await createDistinctProfile(slot, executionPreference);
      } catch {
        profile = fallbackReusable.profile;
      }
    } else {
      profile = await createDistinctProfile(slot, executionPreference);
    }
    const entry: ResolvedSlotProfileEntry = { profile, preference: executionPreference };
    if (!sharedByModelKey.has(key)) {
      sharedByModelKey.set(key, entry);
    }
    usedProfileIds.add(profile.profileId);
    if (slot.role === 'verifier') {
      usedByVerifierIds.add(profile.profileId);
    }
    resolvedByMember.set(slot.memberId, entry);
  }

  return resolvedByMember;
}

export function computeRosterVerifierQuorum(
  roster: readonly RosterIdentitySlot[],
): number {
  const authorCount = roster.filter(
    (slot) => slot.role === 'worker' || slot.role === 'helper',
  ).length;
  const verifierCount = roster.filter((slot) => slot.role === 'verifier').length;
  const authorFloor = Math.max(1, Math.ceil(Math.max(1, authorCount) / 4));
  return verifierCount > 0 ? Math.max(verifierCount, authorFloor) : authorFloor;
}

export function buildSlotMemberIdentity(params: {
  readonly slot: RosterIdentitySlot;
  readonly slotIndex: number;
  readonly profileId: AgentProfile['profileId'];
  readonly baseParticipantId: string;
  readonly basePrincipal: { readonly kind: ForgePrincipalKind; readonly id: string };
}): {
  readonly profileId: AgentProfile['profileId'];
  readonly participantId: string;
  readonly principal: { readonly kind: ForgePrincipalKind; readonly id: string };
} {
  const { slot, slotIndex, profileId, baseParticipantId, basePrincipal } = params;
  if (slot.role !== 'verifier' && slotIndex === 0) {
    return {
      profileId,
      participantId: baseParticipantId,
      principal: basePrincipal,
    };
  }
  if (slot.role !== 'verifier') {
    return {
      profileId,
      participantId: baseParticipantId,
      principal: basePrincipal,
    };
  }
  const verifierParticipantId = globalThis.crypto.randomUUID();
  const verifierPrincipal =
    basePrincipal.kind === 'trusted_stdio'
      ? basePrincipal
      : { kind: basePrincipal.kind, id: globalThis.crypto.randomUUID() };
  return {
    profileId,
    participantId: verifierParticipantId,
    principal: verifierPrincipal,
  };
}

export async function bootstrapRosterAndMessagesOrAbort<TSlot extends RosterIdentitySlot>(params: {
  readonly client: GatewayClient;
  readonly workspaceId: ForgeWorkspaceScope['workspace_id'];
  readonly run: SwarmRun;
  readonly mainChannel: SwarmChannel;
  readonly roster: readonly TSlot[];
  readonly profileBySlotMemberId: ReadonlyMap<SwarmMemberId, ResolvedSlotProfileEntry>;
  readonly baseParticipantId: string;
  readonly basePrincipal: { readonly kind: ForgePrincipalKind; readonly id: string };
  readonly boardChunks: readonly string[];
  readonly onMemberAdmitted: (
    admitted: TSlot,
    resolved: ResolvedSlotProfileEntry,
    allAdmitted: readonly TSlot[],
  ) => void;
  readonly signal: AbortSignal;
}): Promise<{
  readonly members: readonly TSlot[];
  readonly woken: ReadonlySet<SwarmMemberId>;
}> {
  const {
    client,
    workspaceId,
    run,
    mainChannel,
    roster,
    profileBySlotMemberId,
    baseParticipantId,
    basePrincipal,
    boardChunks,
    onMemberAdmitted,
    signal,
  } = params;

  try {
    const members: TSlot[] = [];
    for (const [slotIndex, entry] of roster.entries()) {
      signal.throwIfAborted();
      const resolvedProfile = profileBySlotMemberId.get(entry.memberId);
      if (resolvedProfile === undefined) {
        throw new Error(`프로필을 찾을 수 없습니다: ${entry.modelId}`);
      }
      const identity = buildSlotMemberIdentity({
        slot: entry,
        slotIndex,
        profileId: resolvedProfile.profile.profileId,
        baseParticipantId,
        basePrincipal,
      });
      const member = await client.addSwarmMember(
        workspaceId,
        run.swarmRunId,
        {
          memberId: entry.memberId,
          rosterName: entry.rosterName,
          roleKind: entry.role,
          parentMemberId: null,
          workspaceMode:
            entry.role === 'worker' || entry.role === 'helper' ? 'share' : 'inherit',
          worktreePath: null,
          identity,
          initialChannels: [mainChannel.name],
        },
        signal,
      );
      const updatedSlot: TSlot = {
        ...entry,
        memberId: member.memberId,
        rosterName: member.rosterName,
      };
      members.push(updatedSlot);
      onMemberAdmitted(updatedSlot, resolvedProfile, [...members]);
    }

    const woken = new Set<SwarmMemberId>();
    for (const chunkBody of boardChunks) {
      signal.throwIfAborted();
      const posted = await client.postSwarmMessage(
        workspaceId,
        run.swarmRunId,
        {
          messageId: parseSwarmMessageId(globalThis.crypto.randomUUID()),
          channelId: mainChannel.channelId,
          authorMemberId: null,
          body: chunkBody,
        },
        signal,
      );
      for (const memberId of posted.wokenMemberIds) {
        woken.add(memberId);
      }
      for (const memberId of posted.coalescedDoorbellMemberIds) {
        woken.add(memberId);
      }
    }
    return { members, woken };
  } catch (setupError: unknown) {
    await client.abortSwarmRun(workspaceId, run.swarmRunId).catch(() => undefined);
    throw setupError;
  }
}
