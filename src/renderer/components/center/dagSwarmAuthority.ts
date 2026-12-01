import type { ProfileId, SwarmRunId, WorkspaceId } from '../../../shared/ids';
import { resolveRunApprovalMode } from '../../api/approvalModeStorage';
import type { GatewayClient } from '../../api/gatewayClient';
import {
  pickPreferredObservableMember,
  resolveObservableMemberAttempt,
  resolveObservableMemberSnapshotId,
  swarmSnapshotFilter,
} from '../../api/swarmSnapshot';
export {
  pickPreferredObservableMember,
  resolveObservableMemberAttempt,
  resolveObservableMemberSnapshotId,
};
import type {
  AgentProfile,
  ComposerAgentSlotSpec,
  SwarmBoardMessage,
  SwarmMember,
  SwarmRun,
  SwarmRunInspection,
} from '../../api/types';
import type { AgentProfileView, ApprovalMode, SwarmMemberView, SwarmRunView } from '../types/uiModels';
import {
  extractPromptFromDagBoardMessages,
  reconstructDagAgentSlotsFromSwarm,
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
    ...(cliEngine === 'codex' || cliEngine === 'agy' ? { cliEngine } : {}),
    preferredModel: profile.preferredModel,
    preferredReasoning: profile.preferredReasoning,
    lifecycleState: profile.lifecycleState,
    baseCapabilities: profile.baseCapabilities,
    revision: profile.revision,
  };
}

export function mapSwarmMemberFromSqlite(
  run: SwarmRun,
  member: SwarmMember,
  profiles: readonly AgentProfileView[],
): SwarmMemberView {
  const matchedProfile = profiles.find((p) => p.profileId === member.identity.profileId);
  const wirePref = member.executionPreference ?? null;
  const preferredModel =
    trimOrNull(wirePref?.preferredModel) ?? trimOrNull(matchedProfile?.preferredModel);
  const preferredReasoning =
    trimOrNull(wirePref?.preferredReasoning) ?? trimOrNull(matchedProfile?.preferredReasoning);
  const cliEngine = wirePref?.cliEngine ?? matchedProfile?.cliEngine;
  const hasExplicitPref = wirePref !== null || matchedProfile !== undefined;
  const modelLabel =
    preferredModel !== null
      ? formatModelWithReasoning(preferredModel, preferredReasoning)
      : (matchedProfile?.displayName ?? '미확인 모델');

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
    ...(cliEngine !== undefined ? { cliEngine } : {}),
    ...(hasExplicitPref ? { preferredModel, preferredReasoning } : {}),
    modelLabel,
    committedSeenSeq: member.committedSeenSeq,
    inflightTargetSeq: member.inflightTargetSeq,
    activeSnapshotId: member.activeSnapshotId,
    latestSnapshotId: member.latestSnapshotId ?? null,
    ...(observableSnapshotId !== null && observableAttempt > 0
      ? { snapshotFilter: swarmSnapshotFilter(run, member) }
      : {}),
    turnsUsed: member.turnsUsed,
  };
}

function collectUnresolvedProfileIds(
  members: readonly SwarmMember[],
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
  readonly members: readonly SwarmMember[];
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

export function mergeSwarmRunMonotonic(
  existing: SwarmRunView | undefined,
  incoming: SwarmRunView,
): SwarmRunView {
  if (existing === undefined || existing.swarmRunId !== incoming.swarmRunId) {
    return incoming;
  }
  const existingTerminal = existing.state === 'ABORTED' || existing.state === 'SETTLED';
  const incomingLive = incoming.state === 'ACTIVE' || incoming.state === 'CONVERGING';
  if (existingTerminal && incomingLive) {
    return existing;
  }
  return incoming;
}

export type AuthoritativeDagRetryResult =
  | {
      readonly kind: 'ok';
      readonly swarmRun: SwarmRunView;
      readonly resolvedProfiles: readonly AgentProfileView[];
      readonly slots: readonly ComposerAgentSlotSpec[];
      readonly boardPrompt: string | null;
    }
  | {
      readonly kind: 'error';
      readonly message: string;
      readonly swarmRun?: SwarmRunView | undefined;
    };

export async function loadAuthoritativeDagRetryContext(params: {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId;
  readonly swarmRunId: SwarmRunId;
  readonly knownProfiles: readonly AgentProfileView[];
  readonly refreshProfiles: () => Promise<readonly AgentProfileView[]>;
  readonly mapInspection: (
    inspection: SwarmRunInspection,
    messages: readonly SwarmBoardMessage[],
    profiles: readonly AgentProfileView[],
  ) => SwarmRunView;
}): Promise<AuthoritativeDagRetryResult> {
  const { client, workspaceId, swarmRunId, knownProfiles, refreshProfiles, mapInspection } =
    params;

  let inspection: SwarmRunInspection;
  let boardMessages: readonly SwarmBoardMessage[];
  try {
    const [inspResult, boardResult] = await Promise.all([
      client.inspectSwarmRun(workspaceId, swarmRunId),
      client.listSwarmMessages(workspaceId, swarmRunId, { limit: 128 }),
    ]);
    inspection = inspResult;
    boardMessages = boardResult.messages;
  } catch (error: unknown) {
    const detail =
      error instanceof Error && error.message.trim().length > 0
        ? error.message
        : '서버 상태 조회 실패';
    return {
      kind: 'error',
      message: `기존 DAG 실행 정보를 서버(SQLite)에서 불러오지 못해 재실행을 중단했습니다 (${detail}). 기본 모델로 임의 대체하지 않습니다.`,
    };
  }

  const resolvedProfiles = await resolveAuthoritativeProfilesForMembers({
    client,
    members: inspection.members,
    knownProfiles,
    refreshProfiles,
  });
  const mappedSwarm = mapInspection(inspection, boardMessages, resolvedProfiles);
  const slots = reconstructDagAgentSlotsFromSwarm(mappedSwarm, resolvedProfiles);
  if (slots.length === 0 || slots.length !== inspection.members.length) {
    return {
      kind: 'error',
      message:
        '서버(SQLite)에 저장된 에이전트 모델·추론 강도 프로필을 모두 확인하지 못해 재실행을 중단했습니다. 기본 모델로 임의 대체하지 않습니다.',
      swarmRun: mappedSwarm,
    };
  }

  return {
    kind: 'ok',
    swarmRun: mappedSwarm,
    resolvedProfiles,
    slots,
    boardPrompt: extractPromptFromDagBoardMessages(mappedSwarm.messages),
  };
}

export function applySwarmConsoleMeta(
  base: SwarmRunView,
  meta: { readonly customTitle: string | null; readonly isFavorite: boolean } | undefined,
): SwarmRunView {
  if (meta === undefined) {
    return base;
  }
  return {
    ...base,
    ...(meta.customTitle !== null ? { title: meta.customTitle } : {}),
    ...(meta.isFavorite ? { favorite: true } : {}),
  };
}

export function upsertSwarmRunInHistory(
  history: readonly SwarmRunView[],
  incoming: SwarmRunView,
  monotonic = false,
): readonly SwarmRunView[] {
  const exists = history.some((item) => item.swarmRunId === incoming.swarmRunId);
  if (!exists) {
    return [incoming, ...history];
  }
  return history.map((item) =>
    item.swarmRunId === incoming.swarmRunId
      ? monotonic
        ? mergeSwarmRunMonotonic(item, incoming)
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
        readonly provider: 'codex' | 'agy';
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

export function resolveActiveDagSwarmRunId(params: {
  readonly projectedWaveDag: { readonly swarmRunId: string } | null | undefined;
  readonly effectiveActiveDagRunId: string | null | undefined;
  readonly activeDraftTurn: { readonly swarmRunId?: string | null | undefined } | null | undefined;
  readonly activeThreadSummary: { readonly swarmRunId: string | null } | null | undefined;
}): string | null {
  const activeId = params.effectiveActiveDagRunId;
  const fromActiveDag =
    activeId !== undefined && activeId !== null && activeId.startsWith('swarm-dag-')
      ? activeId.slice('swarm-dag-'.length)
      : null;
  return (
    firstNonEmptyString([
      params.projectedWaveDag?.swarmRunId,
      fromActiveDag,
      params.activeDraftTurn?.swarmRunId,
      params.activeThreadSummary?.swarmRunId,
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
  swarm: SwarmRunView,
): { readonly count: number; readonly autonomousCoordinator: boolean } {
  const isSingleCoordinator = slots.length === 1 && slots[0]?.role === 'COORDINATOR';
  const wasAutonomous = (swarm.maxSpawnDepth ?? 0) > 0 || (swarm.maxMembers ?? 1) > 1;
  if (isSingleCoordinator && wasAutonomous) {
    return {
      count: Math.max(slots.length, swarm.maxMembers ?? slots.length),
      autonomousCoordinator: true,
    };
  }
  return { count: slots.length, autonomousCoordinator: false };
}

export function buildDagRetryLaunchPlan(params: {
  readonly targetRunId: string;
  readonly authoritativeSwarm: SwarmRunView;
  readonly slots: readonly ComposerAgentSlotSpec[];
  readonly boardPrompt: string | null;
  readonly existingSwarmMeta: DagRetryMetadataHint | undefined;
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
    params.existingSwarmMeta?.parent_item_id, params.existingExecMeta?.parent_item_id,
    params.activeThreadParentId, params.activeDraftParentId,
  ]);
  const matchedPlan = findMatchedPlanForRun(params.discussionSessions, parentThreadId, params.targetRunId);
  const prompt = firstNonEmptyString([
    params.boardPrompt, matchedPlan?.planPrompt, params.activeDraftPrompt, params.activeThreadPrompt,
  ]);
  if (prompt === undefined) {
    return {
      kind: 'error',
      message:
        '기존 DAG 실행의 원본 프롬프트를 서버(SQLite) 보드에서 복구하지 못해 재실행을 중단했습니다.',
    };
  }
  const coordSlot = params.slots[0];
  if (coordSlot === undefined) {
    return {
      kind: 'error',
      message: '서버(SQLite)에서 코디네이터 모델 프로필을 확인하지 못해 재실행을 중단했습니다.',
    };
  }
  const preferredTitle =
    firstNonEmptyString([
      params.existingExecMeta?.customTitle,
      params.existingSwarmMeta?.customTitle,
      matchedPlan?.planTitle,
      params.activeThreadTitle,
      params.authoritativeSwarm.title,
    ]) ?? params.authoritativeSwarm.title;
  const retrySizing = resolveRetryCountAndAutonomy(params.slots, params.authoritativeSwarm);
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
      params.existingSwarmMeta?.isFavorite,
      params.activeThreadFavorite,
    ]),
    excludedModelIds: params.authoritativeSwarm.excludedModelIds ?? params.defaultExcludedModelIds,
    approvalMode: resolveRunApprovalMode(
      params.targetRunId,
      params.defaultApprovalMode ?? 'approve_for_me',
    ),
    ...(parentThreadId !== undefined ? { parentThreadId } : {}),
    ...(matchedPlan?.planId !== undefined ? { planId: matchedPlan.planId } : {}),
  };
}
