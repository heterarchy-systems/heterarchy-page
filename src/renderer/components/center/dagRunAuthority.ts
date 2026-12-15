import {
  isDagRunOpenState,
  resolveDagRunIsAutoStaffed,
} from '../../../shared/executionContracts';
import type { DagRunId, ProfileId, WorkspaceId } from '../../../shared/ids';
import { resolveRunApprovalMode } from '../../api/approvalModeStorage';
import { i18n } from '../../i18n';
import type { GatewayClient } from '../../api/gatewayClient';
import {
  dagRunSnapshotFilter,
  pickPreferredObservableMember,
  resolveObservableMemberAttempt,
  resolveObservableMemberSnapshotId,
} from '../../api/dagRunSnapshot';
export {
  pickPreferredObservableMember,
  resolveObservableMemberAttempt,
  resolveObservableMemberSnapshotId,
};
import type {
  AgentProfile,
  ComposerAgentSlotSpec,
  DagRun,
  DagRunEvent,
  DagRunInspection,
  DagRunMember,
} from '../../api/types';
import type {
  AgentProfileView,
  ApprovalMode,
  DagRunMemberView,
  DagRunView,
} from '../types/uiModels';
import {
  extractPromptFromDagRunEvents,
  reconstructDagAgentSlotsFromDagRun,
} from './waveDagProjection';

function trimOrNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function formatModelWithReasoning(
  preferredModel: string,
  preferredReasoning: string | null | undefined,
): string {
  const model = preferredModel.trim();
  const reasoning = trimOrNull(preferredReasoning);
  return reasoning !== null ? `${model} · ${reasoning}` : model;
}

export function mapAgentProfileToView(profile: AgentProfile): AgentProfileView {
  const cliEngine = profile.executionPreference?.cliEngine;
  return {
    profileId: profile.profileId,
    stableName: profile.stableName,
    displayName: profile.displayName,
    providerFamily: profile.providerFamily,
    ...(cliEngine === 'codex' || cliEngine === 'agy' || cliEngine === 'claude' ? { cliEngine } : {}),
    preferredModel: profile.preferredModel,
    preferredReasoning: profile.preferredReasoning,
    lifecycleState: profile.lifecycleState,
    baseCapabilities: profile.baseCapabilities,
    revision: profile.revision,
    ...(profile.executionPreference !== null ? { executionPreference: profile.executionPreference } : {}),
    personaSkillId: profile.personaSkillId ?? null,
  };
}

function resolveMemberModelPreference(
  member: DagRunMember,
  matchedProfile: AgentProfileView | undefined,
): {
  readonly cliEngine: 'codex' | 'agy' | 'claude' | undefined;
  readonly preferredModel: string | null;
  readonly preferredReasoning: string | null;
  readonly hasExplicitPref: boolean;
  readonly modelLabel: string;
} {
  const wirePref = member.executionPreference ?? null;
  const preferredModel =
    trimOrNull(wirePref?.preferredModel) ?? trimOrNull(matchedProfile?.preferredModel);
  const preferredReasoning =
    trimOrNull(wirePref?.preferredReasoning) ?? trimOrNull(matchedProfile?.preferredReasoning);
  const cliEngine = wirePref?.cliEngine ?? matchedProfile?.cliEngine;
  const modelLabel =
    preferredModel !== null
      ? formatModelWithReasoning(preferredModel, preferredReasoning)
      : (matchedProfile?.displayName ?? '미확인 모델');
  return {
    cliEngine,
    preferredModel,
    preferredReasoning,
    hasExplicitPref: wirePref !== null || matchedProfile !== undefined,
    modelLabel,
  };
}

export function mapDagRunMemberFromSqlite(
  run: DagRun,
  member: DagRunMember,
  profiles: readonly AgentProfileView[],
): DagRunMemberView {
  const matchedProfile = profiles.find((p) => p.profileId === member.identity.profileId);
  const pref = resolveMemberModelPreference(member, matchedProfile);
  const observableSnapshotId = resolveObservableMemberSnapshotId(member);
  const observableAttempt = resolveObservableMemberAttempt(member);

  return {
    memberId: member.memberId,
    rosterName: member.rosterName,
    roleKind: member.roleKind,
    workspaceMode: member.workspaceMode,
    worktreePath: member.worktreePath,
    memberState: member.memberState,
    profileId: member.identity.profileId,
    ...(pref.cliEngine !== undefined ? { cliEngine: pref.cliEngine } : {}),
    ...(pref.hasExplicitPref
      ? { preferredModel: pref.preferredModel, preferredReasoning: pref.preferredReasoning }
      : {}),
    modelLabel: pref.modelLabel,
    committedSeenSeq: member.committedSeenSeq,
    inflightTargetSeq: member.inflightTargetSeq,
    activeSnapshotId: member.activeSnapshotId,
    latestSnapshotId: member.latestSnapshotId ?? null,
    ...(observableSnapshotId !== null && observableAttempt > 0
      ? { snapshotFilter: dagRunSnapshotFilter(run, member) }
      : {}),
    ...(member.usageReceipt !== undefined ? { usageReceipt: member.usageReceipt } : {}),
    turnsUsed: member.turnsUsed,
  };
}

function collectUnresolvedProfileIds(
  members: readonly DagRunMember[],
  knownById: ReadonlyMap<string, AgentProfileView>,
): readonly ProfileId[] {
  const missing: ProfileId[] = [];
  const seen = new Set<string>();
  for (const member of members) {
    if (member.executionPreference !== undefined && member.executionPreference !== null) {
      continue;
    }
    const id = member.identity.profileId;
    if (!knownById.has(id) && !seen.has(id)) {
      seen.add(id);
      missing.push(id);
    }
  }
  return missing;
}

export async function resolveAuthoritativeProfilesForMembers(params: {
  readonly client: GatewayClient;
  readonly members: readonly DagRunMember[];
  readonly knownProfiles: readonly AgentProfileView[];
  readonly refreshProfiles?: ((signal?: AbortSignal) => Promise<readonly AgentProfileView[]>) | undefined;
  readonly signal?: AbortSignal | undefined;
}): Promise<readonly AgentProfileView[]> {
  const { client, members, knownProfiles, refreshProfiles, signal } = params;
  const merged = new Map<string, AgentProfileView>(
    knownProfiles.map((profile) => [profile.profileId, profile]),
  );
  const missingIds = collectUnresolvedProfileIds(members, merged);
  if (missingIds.length === 0) {
    return knownProfiles;
  }

  if (typeof client.getProfile === 'function') {
    const lookups = await Promise.allSettled(
      missingIds.map((profileId) => client.getProfile(profileId, signal)),
    );
    for (const outcome of lookups) {
      if (outcome.status === 'fulfilled') {
        const mapped = mapAgentProfileToView(outcome.value);
        merged.set(mapped.profileId, mapped);
      }
    }
  }

  const stillMissing = missingIds.some((id) => !merged.has(id));
  if (
    stillMissing &&
    refreshProfiles !== undefined &&
    typeof client.listProfiles === 'function' &&
    signal?.aborted !== true
  ) {
    const refreshed = await refreshProfiles(signal);
    for (const profile of refreshed) {
      if (!merged.has(profile.profileId)) {
        merged.set(profile.profileId, profile);
      }
    }
  }

  return Array.from(merged.values());
}

export function mergeDagRunMonotonic(
  existing: DagRunView | undefined,
  incoming: DagRunView,
): DagRunView {
  if (existing === undefined || existing.dagRunId !== incoming.dagRunId) {
    return incoming;
  }
  const existingTerminal = existing.state === 'ABORTED' || existing.state === 'SETTLED';
  const incomingLive = isDagRunOpenState(incoming.state);
  if (existingTerminal && incomingLive) {
    return existing;
  }
  return incoming;
}

export type AuthoritativeDagRetryResult =
  | {
      readonly kind: 'ok';
      readonly dagRun: DagRunView;
      readonly resolvedProfiles: readonly AgentProfileView[];
      readonly slots: readonly ComposerAgentSlotSpec[];
      readonly eventsPrompt: string | null;
    }
  | {
      readonly kind: 'error';
      readonly message: string;
      readonly dagRun?: DagRunView | undefined;
    };

export async function loadAuthoritativeDagRetryContext(params: {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId;
  readonly dagRunId: DagRunId;
  readonly knownProfiles: readonly AgentProfileView[];
  readonly refreshProfiles: () => Promise<readonly AgentProfileView[]>;
  readonly mapInspection: (
    inspection: DagRunInspection,
    events: readonly DagRunEvent[],
    profiles: readonly AgentProfileView[],
  ) => DagRunView;
}): Promise<AuthoritativeDagRetryResult> {
  const { client, workspaceId, dagRunId, knownProfiles, refreshProfiles, mapInspection } = params;

  let inspection: DagRunInspection;
  let runEvents: readonly DagRunEvent[];
  try {
    const [inspResult, eventsResult] = await Promise.all([
      client.inspectDagRun(workspaceId, dagRunId),
      client.listDagRunEvents(workspaceId, dagRunId, { limit: 128 }),
    ]);
    inspection = inspResult;
    runEvents = eventsResult.events;
  } catch (error: unknown) {
    const detail =
      error instanceof Error && error.message.trim().length > 0
        ? error.message
        : i18n.t('dag.authority.serverReadFailed');
    return { kind: 'error', message: i18n.t('dag.authority.runLoadFailed', { detail }) };
  }

  const resolvedProfiles = await resolveAuthoritativeProfilesForMembers({
    client,
    members: inspection.members,
    knownProfiles,
    refreshProfiles,
  });
  const mappedDagRun = mapInspection(inspection, runEvents, resolvedProfiles);
  const slots = reconstructDagAgentSlotsFromDagRun(mappedDagRun, resolvedProfiles);
  if (slots.length === 0 || slots.length !== inspection.members.length) {
    return {
      kind: 'error',
      message: i18n.t('dag.authority.profilesUnresolved'),
      dagRun: mappedDagRun,
    };
  }

  return {
    kind: 'ok',
    dagRun: mappedDagRun,
    resolvedProfiles,
    slots,
    eventsPrompt: extractPromptFromDagRunEvents(mappedDagRun.events),
  };
}

export function applyDagRunConsoleMeta(
  base: DagRunView,
  meta: { readonly customTitle: string | null; readonly isFavorite: boolean } | undefined,
): DagRunView {
  if (meta === undefined) {
    return base;
  }
  return {
    ...base,
    ...(meta.customTitle !== null ? { title: meta.customTitle } : {}),
    ...(meta.isFavorite ? { favorite: true } : {}),
  };
}

export function upsertDagRunInHistory(
  history: readonly DagRunView[],
  incoming: DagRunView,
  monotonic = false,
): readonly DagRunView[] {
  const exists = history.some((item) => item.dagRunId === incoming.dagRunId);
  if (!exists) {
    return [incoming, ...history];
  }
  return history.map((item) =>
    item.dagRunId === incoming.dagRunId
      ? monotonic
        ? mergeDagRunMonotonic(item, incoming)
        : incoming
      : item,
  );
}

export interface DagRetryMetadataHint {
  readonly customTitle: string | null;
  readonly isFavorite: boolean;
  readonly parent_item_id?: string | null | undefined;
}

export interface DagRetryDiscussionPlanHint {
  readonly planId: string;
  readonly planTitle: string;
  readonly planPrompt: string;
  readonly launches: readonly { readonly runId: string }[];
}

export interface DagRetryDiscussionHint {
  readonly sessionId: string;
  readonly planHistory?: readonly DagRetryDiscussionPlanHint[] | undefined;
}

export type DagRetryLaunchPlanResult =
  | {
      readonly kind: 'ok';
      readonly prompt: string;
      readonly count: number;
      readonly autonomousCoordinator?: boolean | undefined;
      readonly selection: {
        readonly modelId: string;
        readonly provider: 'codex' | 'agy' | 'claude';
        readonly effect: string;
        readonly fastMode: false;
      };
      readonly preferredTitle: string;
      readonly inheritedFavorite: boolean;
      readonly excludedModelIds: readonly string[];
      readonly approvalMode: ApprovalMode;
      readonly parentThreadId?: string | undefined;
      readonly planId?: string | undefined;
    }
  | { readonly kind: 'error'; readonly message: string };

function firstNonEmptyString(values: readonly (string | null | undefined)[]): string | undefined {
  for (const value of values) {
    if (value !== undefined && value !== null && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
}

export function resolveActiveLinkedDagRunId(params: {
  readonly projectedWaveDag: { readonly dagRunId: string } | null | undefined;
  readonly effectiveActiveDagRunId: string | null | undefined;
  readonly activeDraftTurn: { readonly dagRunId?: string | null | undefined } | null | undefined;
  readonly activeThreadSummary: { readonly dagRunId: string | null } | null | undefined;
}): string | null {
  const activeId = params.effectiveActiveDagRunId;
  const fromActiveDag =
    activeId !== undefined && activeId !== null && activeId.startsWith('dag-run-')
      ? activeId.slice('dag-run-'.length)
      : null;
  return (
    firstNonEmptyString([
      params.projectedWaveDag?.dagRunId,
      fromActiveDag,
      params.activeDraftTurn?.dagRunId,
      params.activeThreadSummary?.dagRunId,
    ]) ?? null
  );
}

export function collectStreamTextByNodeId(params: {
  readonly nodes: readonly { readonly nodeId: string; readonly snapshotId: string | null }[];
  readonly readBySnapshotId: (snapshotId: string) => string | undefined;
  readonly readByNodeId: (nodeId: string) => string | undefined;
}): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const node of params.nodes) {
    const directText =
      node.snapshotId !== null ? params.readBySnapshotId(node.snapshotId) : undefined;
    const text = directText ?? params.readByNodeId(node.nodeId);
    if (text !== undefined && text.trim().length > 0) {
      out.set(node.nodeId, text);
    }
  }
  return out;
}

function firstDefinedBoolean(values: readonly (boolean | undefined)[]): boolean {
  for (const value of values) {
    if (value !== undefined) {
      return value;
    }
  }
  return false;
}

function findMatchedPlanForRun(
  discussionSessions: readonly DagRetryDiscussionHint[],
  parentThreadId: string | undefined,
  targetRunId: string,
): DagRetryDiscussionPlanHint | undefined {
  if (parentThreadId === undefined) {
    return undefined;
  }
  const parentDiscussion = discussionSessions.find((s) => s.sessionId === parentThreadId);
  return parentDiscussion?.planHistory?.find((p) =>
    p.launches.some((launch) => launch.runId === targetRunId),
  );
}

function resolveRetryCountAndAutonomy(
  slots: readonly ComposerAgentSlotSpec[],
  dagRun: DagRunView,
): { readonly count: number; readonly autonomousCoordinator: boolean } {
  const isSingleCoordinator = slots.length === 1 && slots[0]?.role === 'COORDINATOR';
  const wasAutonomous = resolveDagRunIsAutoStaffed({
    staffingPolicy: dagRun.staffingPolicy,
    fallbackIsAuto: (dagRun.maxSpawnDepth ?? 0) > 0 || (dagRun.maxMembers ?? 1) > 1,
  });
  if (isSingleCoordinator && wasAutonomous) {
    return {
      count: Math.max(slots.length, dagRun.maxMembers ?? slots.length),
      autonomousCoordinator: true,
    };
  }
  return { count: slots.length, autonomousCoordinator: false };
}

export function buildDagRetryLaunchPlan(params: {
  readonly targetRunId: string;
  readonly authoritativeDagRun: DagRunView;
  readonly slots: readonly ComposerAgentSlotSpec[];
  readonly eventsPrompt: string | null;
  readonly existingDagMeta: DagRetryMetadataHint | undefined;
  readonly existingExecMeta: DagRetryMetadataHint | undefined;
  readonly discussionSessions: readonly DagRetryDiscussionHint[];
  readonly activeThreadParentId: string | undefined;
  readonly activeDraftParentId: string | undefined;
  readonly activeDraftPrompt: string | undefined;
  readonly activeThreadPrompt: string | undefined;
  readonly activeThreadTitle: string | undefined;
  readonly activeThreadFavorite: boolean | undefined;
  readonly defaultExcludedModelIds: readonly string[];
  readonly defaultApprovalMode?: ApprovalMode | undefined;
}): DagRetryLaunchPlanResult {
  const parentThreadId = firstNonEmptyString([
    params.existingDagMeta?.parent_item_id,
    params.existingExecMeta?.parent_item_id,
    params.activeThreadParentId,
    params.activeDraftParentId,
  ]);
  const matchedPlan = findMatchedPlanForRun(params.discussionSessions, parentThreadId, params.targetRunId);
  const prompt = firstNonEmptyString([
    params.eventsPrompt,
    matchedPlan?.planPrompt,
    params.activeDraftPrompt,
    params.activeThreadPrompt,
  ]);
  if (prompt === undefined) {
    return {
      kind: 'error',
      message: i18n.t('dag.authority.promptUnrecoverable'),
    };
  }
  const coordSlot = params.slots[0];
  if (coordSlot === undefined) {
    return {
      kind: 'error',
      message: i18n.t('dag.authority.coordinatorProfileMissing'),
    };
  }
  const preferredTitle =
    firstNonEmptyString([
      params.existingExecMeta?.customTitle,
      params.existingDagMeta?.customTitle,
      matchedPlan?.planTitle,
      params.activeThreadTitle,
      params.authoritativeDagRun.title,
    ]) ?? params.authoritativeDagRun.title;
  const retrySizing = resolveRetryCountAndAutonomy(params.slots, params.authoritativeDagRun);
  return {
    kind: 'ok',
    prompt,
    count: retrySizing.count,
    ...(retrySizing.autonomousCoordinator ? { autonomousCoordinator: true } : {}),
    selection: {
      modelId: coordSlot.modelId,
      provider: coordSlot.provider,
      effect: coordSlot.effect,
      fastMode: false,
    },
    preferredTitle,
    inheritedFavorite: firstDefinedBoolean([
      params.existingExecMeta?.isFavorite,
      params.existingDagMeta?.isFavorite,
      params.activeThreadFavorite,
    ]),
    excludedModelIds: params.authoritativeDagRun.excludedModelIds ?? params.defaultExcludedModelIds,
    approvalMode: resolveRunApprovalMode(
      params.targetRunId,
      params.defaultApprovalMode ?? 'approve_for_me',
    ),
    ...(parentThreadId !== undefined ? { parentThreadId } : {}),
    ...(matchedPlan?.planId !== undefined ? { planId: matchedPlan.planId } : {}),
  };
}
