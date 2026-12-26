import { isDagRunInProgressState } from '../../../../shared/executionContracts';
import { resolveObservableMemberSnapshotId } from '../../../api/dagRunSnapshot';
import { buildIsolatedSlotObjectivesMap } from '../../../api/dagRunWorkerBriefIsolation';
import type {
  CliExecutionUsageReceipt,
  ComposerAgentSlotSpec,
  ComposerSlotRole,
  ExecutionSnapshotFilterParams,
  ForgeDashboardDagNodeStatus,
} from '../../../api/types';
import {
  canonicalizeBenchmarkModelId,
  getModelCatalogSnapshot,
} from '../../../config/modelCatalog';
import type {
  AgentProfileView,
  ChatOrchestrationCardView,
  DagEdgeView,
  DagNodeView,
  DagRunMemberView,
  DagRunView,
} from '../../types/uiModels';
import { extractDirectBriefsFromRunEvents } from '../nodeDispatchedPrompt';
import { normalizeWaveRoleKind } from './dagRoleMeta';
import type { WaveRoleKind } from './dagStudioTypes';
import {
  parseMemberOutputsFromRunEvents,
  parseObjectivesFromRunEvents,
} from './wavePromptExtractor';

export type WaveMemberStatus = 'WAITING' | 'ACTIVE' | 'DONE' | 'FAILED' | 'UNKNOWN';

export interface NormalizedWaveMember {
  readonly memberId: string;
  readonly handle: string;
  readonly roleKind: WaveRoleKind;
  readonly objective: string;
  readonly modelLabel: string | undefined;
  readonly status: WaveMemberStatus;
  readonly snapshotId: string | null;
  readonly snapshotFilter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | undefined;
  readonly usageReceipt?: CliExecutionUsageReceipt | null | undefined;
  readonly output: string | undefined;
  readonly detail: string | undefined;
}

const WAVE_ROLE_TITLE_LABELS: Readonly<Record<WaveRoleKind, string>> = {
  RESEARCHER: '탐색·조사',
  COORDINATOR: '설계·조율',
  WORKER: '구현',
  REVIEWER: '정적 감사',
  VERIFIER: '검증',
  SYNTHESIZER: '통합·인계',
};

const WAVE_ROLE_DEFAULT_OBJECTIVES: Readonly<Record<WaveRoleKind, string>> = {
  RESEARCHER: '코드베이스·문서 읽기 전용 근거 탐색 및 위험 식별',
  COORDINATOR: '목표 구조화, 작업 분해 및 전체 조율',
  WORKER: '할당된 단위 구현 및 변경 산출',
  REVIEWER: '규칙·트랜잭션 경계·계약 정적 감사 및 판정',
  VERIFIER: '구현 결과 교차 검증 및 게이트 판정',
  SYNTHESIZER: '수렴 결과·영수증 종합 및 오너 승인 브리프 패키징',
};

const RECONSTRUCT_ROLE_ORDER: Readonly<Record<DagRunMemberView['roleKind'], number>> = {
  RESEARCHER: 0,
  COORDINATOR: 1,
  WORKER: 2,
  HELPER: 3,
  REVIEWER: 4,
  VERIFIER: 5,
  MONITOR: 6,
  SYNTHESIZER: 7,
};

export function waveRoleTitleLabel(roleKind: WaveRoleKind): string {
  return WAVE_ROLE_TITLE_LABELS[roleKind];
}

export function waveRoleDefaultObjective(roleKind: WaveRoleKind): string {
  return WAVE_ROLE_DEFAULT_OBJECTIVES[roleKind];
}

function asCliEngine(value: string | undefined): 'codex' | 'agy' | 'claude' | null {
  if (value === 'codex' || value === 'agy' || value === 'claude') {
    return value;
  }
  return null;
}

function inferCliEngineForModel(
  modelId: string,
  profile: AgentProfileView | undefined,
): 'codex' | 'agy' | 'claude' {
  const fromProfile = asCliEngine(profile?.cliEngine);
  if (fromProfile !== null) {
    return fromProfile;
  }
  const fromCatalog = asCliEngine(getModelCatalogSnapshot().modelsById.get(modelId)?.provider);
  if (fromCatalog !== null) {
    return fromCatalog;
  }
  const lower = modelId.toLowerCase();
  const isAgy =
    lower.startsWith('agy/') ||
    lower.startsWith('gemini-') ||
    profile?.providerFamily.toLowerCase() === 'agy';
  if (isAgy) {
    return 'agy';
  }
  return lower.startsWith('claude-') ? 'claude' : 'codex';
}

function mapMemberRoleKindToSlotRole(roleKind: DagRunMemberView['roleKind']): ComposerSlotRole {
  switch (roleKind) {
    case 'COORDINATOR':
      return 'COORDINATOR';
    case 'RESEARCHER':
      return 'RESEARCHER';
    case 'REVIEWER':
      return 'REVIEWER';
    case 'VERIFIER':
      return 'VERIFIER';
    case 'SYNTHESIZER':
      return 'SYNTHESIZER';
    case 'WORKER':
    case 'HELPER':
    case 'MONITOR':
      return 'WORKER';
  }
}

function trimmedOrEmpty(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveAuthoritativeEffect(
  member: DagRunMemberView,
  matchedProfile: AgentProfileView | undefined,
  modelId: string,
): string | null {
  const memberReasoning = trimmedOrEmpty(member.preferredReasoning);
  if (memberReasoning.length > 0) {
    return memberReasoning;
  }
  const profileReasoning = trimmedOrEmpty(matchedProfile?.preferredReasoning);
  if (profileReasoning.length > 0) {
    return profileReasoning;
  }
  if (member.preferredReasoning === null || matchedProfile?.preferredReasoning === null) {
    return getModelCatalogSnapshot().modelsById.get(modelId)?.defaultEffect ?? 'high';
  }
  return null;
}

function resolveAuthoritativeSlotForMember(
  member: DagRunMemberView,
  profiles: readonly AgentProfileView[],
  objectives: ReadonlyMap<string, string>,
  slotIndex: number,
): ComposerAgentSlotSpec | null {
  const matchedProfile = profiles.find((p) => p.profileId === member.profileId);
  const candidateModel = trimmedOrEmpty(member.preferredModel) || trimmedOrEmpty(matchedProfile?.preferredModel);
  const modelId = canonicalizeBenchmarkModelId(candidateModel);
  if (modelId.length === 0) {
    return null;
  }
  const effect = resolveAuthoritativeEffect(member, matchedProfile, modelId);
  if (effect === null) {
    return null;
  }
  const objective = objectives.get(member.rosterName);
  return {
    slotIndex,
    rosterName: member.rosterName,
    role: mapMemberRoleKindToSlotRole(member.roleKind),
    provider: member.cliEngine ?? inferCliEngineForModel(modelId, matchedProfile),
    modelId,
    effect,
    selectionMode: 'manual',
    ...(objective !== undefined ? { objective } : {}),
  };
}

/**
 * Reconstructs the exact per-node `ComposerAgentSlotSpec` array (`@coordinator`, `@worker-*`,
 * `@verifier-*`) from authoritative SQLite `DagRunView` member preferences and resolved
 * `AgentProfileView` records. Fails closed (returns `[]`) if any member's SQLite model or
 * reasoning preference cannot be resolved so retries never fall back to global defaults.
 */
export function reconstructDagAgentSlotsFromDagRun(
  dagRun: DagRunView,
  profiles: readonly AgentProfileView[],
): readonly ComposerAgentSlotSpec[] {
  if (dagRun.members.length === 0) {
    return [];
  }
  const objectives = buildIsolatedSlotObjectivesMap({
    dagRun,
    summaryObjectives: parseObjectivesFromRunEvents(dagRun.events),
    directBriefs: extractDirectBriefsFromRunEvents(dagRun.events),
    coordinatorProse: parseMemberOutputsFromRunEvents(dagRun.events).get('coordinator') ?? '',
  });
  const orderedMembers = dagRun.members
    .map((member, index) => ({ member, index }))
    .sort((a, b) => {
      const roleDiff =
        RECONSTRUCT_ROLE_ORDER[a.member.roleKind] - RECONSTRUCT_ROLE_ORDER[b.member.roleKind];
      return roleDiff !== 0 ? roleDiff : a.index - b.index;
    })
    .map((entry) => entry.member);

  const slots: ComposerAgentSlotSpec[] = [];
  for (const [slotIndex, member] of orderedMembers.entries()) {
    const slot = resolveAuthoritativeSlotForMember(member, profiles, objectives, slotIndex);
    if (slot === null) {
      return [];
    }
    slots.push(slot);
  }
  return slots;
}

function isMemberTurnCommitted(member: DagRunMemberView): boolean {
  return (
    member.committedSeenSeq > 0 &&
    member.committedSeenSeq >= member.inflightTargetSeq &&
    member.turnsUsed > 0
  );
}

function isMemberActiveInWave(member: DagRunMemberView, isRunLive: boolean): boolean {
  if (member.memberState === 'WORKING') {
    return true;
  }
  return (
    isRunLive &&
    member.memberState === 'WAKE_QUEUED' &&
    member.turnsUsed > 0 &&
    member.committedSeenSeq === 0
  );
}

function isMemberFailedInWave(
  member: DagRunMemberView,
  dagRun: DagRunView,
  verdictOutcome: string | undefined,
  isRunLive: boolean,
): boolean {
  if (
    member.memberState === 'KILLED' ||
    member.memberState === 'SUSPENDED_QUOTA' ||
    dagRun.state === 'ABORTED' ||
    verdictOutcome === 'REJECTED'
  ) {
    return true;
  }
  return (
    !isRunLive &&
    member.memberState === 'WAKE_QUEUED' &&
    member.turnsUsed > 0 &&
    member.committedSeenSeq === 0
  );
}

function isMemberCompletedInWave(member: DagRunMemberView, dagRun: DagRunView): boolean {
  if (dagRun.state === 'SETTLED' || dagRun.state === 'CANDIDATE_READY') {
    return true;
  }
  if (member.memberState !== 'WAKE_QUEUED' && member.turnsUsed > 0) {
    return true;
  }
  return member.committedSeenSeq > 0 && member.committedSeenSeq >= member.inflightTargetSeq;
}

export function deriveDagRunMemberWaveStatus(
  member: DagRunMemberView,
  dagRun: DagRunView,
): WaveMemberStatus {
  const isRunLive = isDagRunInProgressState(dagRun.state);
  if (isMemberActiveInWave(member, isRunLive)) {
    return 'ACTIVE';
  }
  const verdictOutcome = dagRun.verdicts.find((v) => v.verifierMemberId === member.memberId)?.outcome;
  const hasCommittedTurn =
    verdictOutcome !== 'REJECTED' &&
    member.memberState !== 'SUSPENDED_QUOTA' &&
    isMemberTurnCommitted(member);
  if (verdictOutcome === 'ACCEPTED' || hasCommittedTurn) {
    return 'DONE';
  }
  if (isMemberFailedInWave(member, dagRun, verdictOutcome, isRunLive)) {
    return 'FAILED';
  }
  if (isMemberCompletedInWave(member, dagRun)) {
    return 'DONE';
  }
  return member.memberState === 'STOPPED' ? 'UNKNOWN' : 'WAITING';
}

export function mapWaveStatusToDashboardNodeStatus(
  status: WaveMemberStatus,
): ForgeDashboardDagNodeStatus {
  switch (status) {
    case 'ACTIVE':
      return 'running';
    case 'DONE':
      return 'verified';
    case 'FAILED':
      return 'failed';
    case 'UNKNOWN':
      return 'unknown';
    case 'WAITING':
      return 'pending';
  }
}

export function mapWaveLifecycle(status: WaveMemberStatus): DagNodeView['lifecycle'] {
  switch (status) {
    case 'ACTIVE':
      return 'active';
    case 'DONE':
      return 'completed';
    case 'FAILED':
      return 'failed';
    case 'UNKNOWN':
      return 'blocked';
    case 'WAITING':
      return 'pending';
  }
}

export function resolveAuthoritativeMemberModelLabel(
  member: DagRunMemberView | undefined,
  fallbackLabel?: string,
): string | undefined {
  if (member !== undefined) {
    const trimmed = member.modelLabel.trim();
    if (trimmed.length > 0 && trimmed !== '미확인 모델') {
      return trimmed;
    }
  }
  const fallback = fallbackLabel?.trim() ?? '';
  return fallback.length > 0 ? fallback : undefined;
}

export function reconcileAgentCardWaveStatus(
  agentStatus: WaveMemberStatus,
  matchedMember: DagRunMemberView | undefined,
  matchedDagRun: DagRunView | null,
): WaveMemberStatus {
  if (matchedDagRun === null || matchedMember === undefined) {
    return agentStatus;
  }
  const liveStatus = deriveDagRunMemberWaveStatus(matchedMember, matchedDagRun);
  if (matchedDagRun.state === 'ABORTED') {
    return agentStatus === 'DONE' ? 'DONE' : liveStatus;
  }
  if (liveStatus === 'ACTIVE' || liveStatus === 'DONE' || liveStatus === 'FAILED') {
    return liveStatus;
  }
  return agentStatus;
}

function normalizeFromDagCard(
  dagCard: ChatOrchestrationCardView,
  matchedDagRun: DagRunView | null,
  runOutputs: ReadonlyMap<string, string>,
): readonly NormalizedWaveMember[] {
  return dagCard.agents.map((agent) => {
    const matchedMember = matchedDagRun?.members.find((m) => m.memberId === agent.agentId);
    const cleanHandle = agent.handle.replace(/^@/, '');
    return {
      memberId: agent.agentId,
      handle: agent.handle,
      roleKind: normalizeWaveRoleKind(agent.roleBadge),
      objective: agent.objective,
      modelLabel: resolveAuthoritativeMemberModelLabel(matchedMember, agent.modelLabel),
      status: reconcileAgentCardWaveStatus(agent.status, matchedMember, matchedDagRun),
      snapshotId: agent.snapshotId ?? resolveObservableMemberSnapshotId(matchedMember),
      snapshotFilter: matchedMember?.snapshotFilter,
      usageReceipt: matchedMember?.usageReceipt,
      output: agent.output ?? runOutputs.get(agent.handle) ?? runOutputs.get(cleanHandle),
      detail: agent.detail,
    };
  });
}

function normalizeFromDagRun(
  matchedDagRun: DagRunView,
  runOutputs: ReadonlyMap<string, string>,
): readonly NormalizedWaveMember[] {
  const runObjectives = parseObjectivesFromRunEvents(matchedDagRun.events);
  return matchedDagRun.members.map((member) => {
    const roleKind = normalizeWaveRoleKind(member.roleKind);
    return {
      memberId: member.memberId,
      handle: member.rosterName,
      roleKind,
      objective: runObjectives.get(member.rosterName) ?? waveRoleDefaultObjective(roleKind),
      modelLabel: resolveAuthoritativeMemberModelLabel(member),
      status: deriveDagRunMemberWaveStatus(member, matchedDagRun),
      snapshotId: resolveObservableMemberSnapshotId(member),
      snapshotFilter: member.snapshotFilter,
      usageReceipt: member.usageReceipt,
      output: runOutputs.get(member.rosterName),
      detail: undefined,
    };
  });
}

export function normalizeProjectedWaveMembers(
  dagCard: ChatOrchestrationCardView | undefined,
  matchedDagRun: DagRunView | null,
): readonly NormalizedWaveMember[] {
  const runOutputs =
    matchedDagRun !== null
      ? parseMemberOutputsFromRunEvents(matchedDagRun.events)
      : new Map<string, string>();
  if (dagCard !== undefined && dagCard.agents.length > 0) {
    return normalizeFromDagCard(dagCard, matchedDagRun, runOutputs);
  }
  return matchedDagRun !== null ? normalizeFromDagRun(matchedDagRun, runOutputs) : [];
}

/**
 * Computes the 0-based topological wave/stage depth (`0` = Stage 1, `1` = Stage 2, ...)
 * for a node in a DAG.
 */
export function resolveNodeWaveIndex(
  nodes: readonly DagNodeView[],
  edges: readonly DagEdgeView[],
  nodeId: string,
): number {
  const upstreamByNode = new Map<string, string[]>();
  for (const node of nodes) {
    upstreamByNode.set(node.nodeId, [...node.waitingOn]);
  }
  for (const edge of edges) {
    const existing = upstreamByNode.get(edge.downstream);
    if (existing !== undefined && !existing.includes(edge.upstream)) {
      existing.push(edge.upstream);
    }
  }
  const cache = new Map<string, number>();
  const visiting = new Set<string>();
  const compute = (id: string): number => {
    const cached = cache.get(id);
    if (cached !== undefined) {
      return cached;
    }
    if (visiting.has(id)) {
      return 0;
    }
    visiting.add(id);
    let maxParent = -1;
    for (const depId of upstreamByNode.get(id) ?? []) {
      if (upstreamByNode.has(depId)) {
        maxParent = Math.max(maxParent, compute(depId));
      }
    }
    visiting.delete(id);
    const depth = maxParent + 1;
    cache.set(id, depth);
    return depth;
  };
  return compute(nodeId);
}
