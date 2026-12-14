import { isDagRunInProgressState } from '../../../shared/executionContracts';
import {
  parseActivityId,
  parseGoalId,
  parseNodeId,
  parseWorkspaceId,
  type ActivityId,
  type GoalId,
  type NodeId,
  type WorkspaceId,
} from '../../../shared/ids';
import { resolveObservableMemberSnapshotId } from '../../api/dagRunSnapshot';
import {
  buildIsolatedSlotObjectivesMap,
  resolveLinkedDagRunForDagStudio,
} from '../../api/dagRunWorkerBriefIsolation';

export { resolveLinkedDagRunForDagStudio };
import {
  isSingleCoordinatorAwaitingDownstream,
  resolveProjectedDagCompletionStates,
} from './dagNodeSubagentSlots';
import { extractDirectBriefsFromRunEvents } from './nodeDispatchedPrompt';
import { parseSubagentStream } from './subagentStreamParser';
import type {
  CliExecutionUsageReceipt,
  ComposerAgentSlotSpec,
  ComposerSlotRole,
  ExecutionSnapshotFilterParams,
  ForgeDashboardDagNode,
  ForgeDashboardDagNodeStatus,
  ForgeDagProgressResponse,
} from '../../api/types';
import {
  canonicalizeBenchmarkModelId,
  getModelCatalogSnapshot,
} from '../../config/modelCatalog';
import type {
  ActiveThreadView,
  AgentProfileView,
  ChatOrchestrationCardView,
  ChatTurnMessageView,
  DagEdgeView,
  DagNodeView,
  DagRunEventView,
  DagRunHistoryItem,
  DagRunMemberView,
  DagRunView,
  DagStateView,
  ThreadSummary,
} from '../types/uiModels';

/** Event-body marker emitted by 3-Wave standalone DAG runs. */
export const DAG_WAVE_BOARD_MARKER =
  'Decompose task waves/slices, enforce disjoint write_files';

export type WaveRoleKind =
  | 'RESEARCHER'
  | 'COORDINATOR'
  | 'WORKER'
  | 'REVIEWER'
  | 'VERIFIER'
  | 'SYNTHESIZER';
export type WaveMemberStatus = 'WAITING' | 'ACTIVE' | 'DONE' | 'FAILED' | 'UNKNOWN';

export interface WaveProjectedMemberMeta {
  readonly memberId: string;
  readonly handle: string;
  readonly roleKind: WaveRoleKind;
  readonly waveIndex: number;
  readonly snapshotId: string | null;
  readonly snapshotFilter?: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | undefined;
  readonly usageReceipt?: CliExecutionUsageReceipt | null | undefined;
  readonly output?: string | undefined;
  readonly detail?: string | undefined;
}

export interface ProjectedWaveDagResult {
  readonly dagState: Extract<DagStateView, { readonly kind: 'found' }>;
  readonly dagProgress: ForgeDagProgressResponse;
  readonly dagRunItem: DagRunHistoryItem;
  readonly dagRunId: string;
  readonly matchedDagRun: DagRunView | null;
  readonly memberByNodeId: ReadonlyMap<string, WaveProjectedMemberMeta>;
}

export interface WaveDraftTurnInput {
  readonly title: string;
  readonly messages?: readonly ChatTurnMessageView[] | undefined;
  readonly executionMode?: 'dag' | undefined;
  readonly dagRunId?: string | null | undefined;
  readonly goalId?: string | null | undefined;
  readonly awaitingReply?: boolean | undefined;
}

function safeParseNodeId(raw: string): NodeId | null {
  try {
    return parseNodeId(raw);
  } catch {
    return null;
  }
}

function safeParseWorkspaceId(raw: string): WorkspaceId | null {
  try {
    return parseWorkspaceId(raw);
  } catch {
    return null;
  }
}

function safeParseGoalId(raw: string): GoalId | null {
  try {
    return parseGoalId(raw);
  } catch {
    return null;
  }
}

function safeParseActivityId(raw: string): ActivityId | null {
  try {
    return parseActivityId(raw);
  } catch {
    return null;
  }
}

function deterministicWaveUuid(prefixHex: string, index: number): string {
  return `${prefixHex}-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
}

const WAVE_ROLE_ALIASES: Readonly<Record<string, WaveRoleKind>> = {
  RESEARCHER: 'RESEARCHER',
  RSCH: 'RESEARCHER',
  탐색: 'RESEARCHER',
  조사: 'RESEARCHER',
  COORDINATOR: 'COORDINATOR',
  COORD: 'COORDINATOR',
  총괄: 'COORDINATOR',
  WORKER: 'WORKER',
  WORK: 'WORKER',
  구현: 'WORKER',
  REVIEWER: 'REVIEWER',
  REVW: 'REVIEWER',
  리뷰: 'REVIEWER',
  감사: 'REVIEWER',
  VERIFIER: 'VERIFIER',
  VERF: 'VERIFIER',
  검증: 'VERIFIER',
  SYNTHESIZER: 'SYNTHESIZER',
  SYNT: 'SYNTHESIZER',
  종합: 'SYNTHESIZER',
  통합: 'SYNTHESIZER',
};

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

export function normalizeWaveRoleKind(rawRole: string): WaveRoleKind {
  return WAVE_ROLE_ALIASES[rawRole.trim().toUpperCase()] ?? 'WORKER';
}

function waveRoleTitleLabel(roleKind: WaveRoleKind): string {
  return WAVE_ROLE_TITLE_LABELS[roleKind];
}

function waveRoleDefaultObjective(roleKind: WaveRoleKind): string {
  return WAVE_ROLE_DEFAULT_OBJECTIVES[roleKind];
}

function parseObjectivesFromRunEvents(
  events: readonly DagRunEventView[],
): ReadonlyMap<string, string> {
  const objectives = new Map<string, string>();
  for (const evt of events) {
    for (const rawLine of evt.body.split(/\r?\n/)) {
      const match = /^([a-z0-9_-]+):\s+(.+)$/i.exec(rawLine.trim());
      if (match !== null) {
        const handle = match[1];
        const objective = match[2];
        if (handle !== undefined && objective !== undefined && !objectives.has(handle)) {
          objectives.set(handle, objective.trim());
        }
      }
    }
  }
  return objectives;
}

function parseMemberOutputsFromRunEvents(
  events: readonly DagRunEventView[],
): ReadonlyMap<string, string> {
  const outputs = new Map<string, string>();
  const ordered = events.slice().sort((a, b) => a.seq - b.seq);
  for (const evt of ordered) {
    const author = evt.authorName.trim();
    const body = evt.body.trim();
    if (evt.authorKind !== 'SYSTEM' && author.length > 0 && author !== 'operator' && body.length > 0) {
      outputs.set(author, body);
    }
  }
  return outputs;
}

const CONTEXT_CHUNK_HEADER_RE = /\[실행 계획 컨텍스트\s+\d+\/\d+\]\r?\n?/;
const WAKEUP_SENTINEL = 'Return your findings as your CLI response.';
const PRIOR_STAGE_MARKER = '\n\n[PRIOR VERIFIED STAGE CONTEXT — RESUMING FROM STAGE ';
const PRIOR_CONTEXT_MARKER = '\n\n[PRIOR CONTEXT]\n';
const AUTONOMOUS_DAG_BRIEF_SUFFIX_MARKER =
  '\n[HETERARCHY DAG HARNESS CONTRACT] Autonomous 3-Wave Pipeline:';

function stripMarkerSuffix(text: string, marker: string): string {
  const idx = text.indexOf(marker);
  return idx >= 0 ? text.slice(0, idx) : text;
}

function stripTrailingPriorStageContext(prompt: string): string {
  const withoutStage = stripMarkerSuffix(prompt, PRIOR_STAGE_MARKER);
  const withoutPrior = stripMarkerSuffix(withoutStage, PRIOR_CONTEXT_MARKER);
  return stripMarkerSuffix(withoutPrior, AUTONOMOUS_DAG_BRIEF_SUFFIX_MARKER).trim();
}

/**
 * Recovers the original user/plan execution prompt from persisted DAG-run events
 * (handling both single-message wakeup headers and multi-chunk `[실행 계획 컨텍스트 k/N]` posts)
 * so restarting a failed DAG stage after app reload never falls back to a short header title.
 */
export function extractPromptFromDagRunEvents(
  events: readonly DagRunEventView[],
): string | null {
  if (events.length === 0) {
    return null;
  }
  const initialEvents = events.filter(
    (evt) => evt.authorKind === 'SYSTEM' || evt.authorName === 'operator' || evt.authorName.length === 0,
  );
  const candidates = (initialEvents.length > 0 ? initialEvents : events)
    .slice()
    .sort((a, b) => a.seq - b.seq);

  const hasChunkMarkers = candidates.some((evt) => CONTEXT_CHUNK_HEADER_RE.test(evt.body));
  if (hasChunkMarkers) {
    const slices: string[] = [];
    for (const evt of candidates) {
      const match = CONTEXT_CHUNK_HEADER_RE.exec(evt.body);
      if (match === null) {
        continue;
      }
      const afterMarker = evt.body.slice(match.index + match[0].length);
      if (afterMarker.length > 0) {
        slices.push(afterMarker);
      }
    }
    const joined = stripTrailingPriorStageContext(slices.join('\n'));
    return joined.length > 0 ? joined : null;
  }

  const firstBody = candidates[0]?.body ?? '';
  const sentinelIdx = firstBody.indexOf(WAKEUP_SENTINEL);
  if (sentinelIdx >= 0) {
    const afterSentinel = stripTrailingPriorStageContext(
      firstBody.slice(sentinelIdx + WAKEUP_SENTINEL.length),
    );
    return afterSentinel.length > 0 ? afterSentinel : null;
  }

  const mentionMatch = /^@(?:coordinator|all)\r?\n/.exec(firstBody);
  if (mentionMatch !== null) {
    const afterMention = stripTrailingPriorStageContext(firstBody.slice(mentionMatch[0].length));
    return afterMention.length > 0 ? afterMention : null;
  }

  const cleaned = stripTrailingPriorStageContext(firstBody);
  return cleaned.length > 0 ? cleaned : null;
}

function inferCliEngineForModel(
  modelId: string,
  profile: AgentProfileView | undefined,
): 'codex' | 'agy' | 'claude' {
  if (
    profile?.cliEngine === 'codex' ||
    profile?.cliEngine === 'agy' ||
    profile?.cliEngine === 'claude'
  ) {
    return profile.cliEngine;
  }
  const benchmark = getModelCatalogSnapshot().modelsById.get(modelId);
  if (
    benchmark?.provider === 'codex' ||
    benchmark?.provider === 'agy' ||
    benchmark?.provider === 'claude'
  ) {
    return benchmark.provider;
  }
  const lower = modelId.toLowerCase();
  if (
    lower.startsWith('agy/') ||
    lower.startsWith('gemini-') ||
    profile?.providerFamily.toLowerCase() === 'agy'
  ) {
    return 'agy';
  }
  if (lower.startsWith('claude-')) {
    return 'claude';
  }
  return 'codex';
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

function resolveAuthoritativeEffect(
  member: DagRunMemberView,
  matchedProfile: AgentProfileView | undefined,
  modelId: string,
): string | null {
  const memberReasoning = member.preferredReasoning?.trim() ?? '';
  if (memberReasoning.length > 0) {
    return memberReasoning;
  }
  const profileReasoning = matchedProfile?.preferredReasoning?.trim() ?? '';
  if (profileReasoning.length > 0) {
    return profileReasoning;
  }
  if (member.preferredReasoning === null || matchedProfile?.preferredReasoning === null) {
    const benchmark = getModelCatalogSnapshot().modelsById.get(modelId);
    return benchmark?.defaultEffect ?? 'high';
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
  const memberModel = member.preferredModel?.trim() ?? '';
  const profileModel = matchedProfile?.preferredModel?.trim() ?? '';
  const modelId = canonicalizeBenchmarkModelId(memberModel.length > 0 ? memberModel : profileModel);
  if (modelId.length === 0) {
    return null;
  }
  const effect = resolveAuthoritativeEffect(member, matchedProfile, modelId);
  if (effect === null) {
    return null;
  }
  const provider = member.cliEngine ?? inferCliEngineForModel(modelId, matchedProfile);
  const objective = objectives.get(member.rosterName);
  return {
    slotIndex,
    rosterName: member.rosterName,
    role: mapMemberRoleKindToSlotRole(member.roleKind),
    provider,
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
  if (
    verdictOutcome === 'ACCEPTED' ||
    (verdictOutcome !== 'REJECTED' &&
      member.memberState !== 'SUSPENDED_QUOTA' &&
      isMemberTurnCommitted(member))
  ) {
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

const STREAM_STRUCTURED_TAG_RE = /^\[(INIT|THINKING|PLAN|RESPONSE|RESULT|STDERR):/im;
const STREAM_RESPONSE_LINE_RE = /^\[RESPONSE:[a-z0-9_-]+\]\s?(.*)$/i;
const STREAM_NON_RESPONSE_TAG_RE = /^\[(INIT|THINKING|PLAN|RESULT|STDERR):/i;

/**
 * Extracts clean verbatim `[RESPONSE]` deliverable text from a captured CLI stream buffer,
 * stripping `[SUBAGENT_*]`, `[INIT]`, `[THINKING]`, `[PLAN]`, `[RESULT]`, and `[STDERR]` noise.
 * Returns plain unstructured text unchanged.
 */
export function extractCleanResponseFromStreamText(rawText: string): string {
  const withoutSubagents = parseSubagentStream(rawText).mainStreamText;
  if (!STREAM_STRUCTURED_TAG_RE.test(withoutSubagents)) {
    return withoutSubagents.trim();
  }
  const responseLines: string[] = [];
  let inResponse = false;
  for (const line of withoutSubagents.split('\n')) {
    const responseMatch = STREAM_RESPONSE_LINE_RE.exec(line);
    if (responseMatch !== null) {
      const body = responseMatch[1] ?? '';
      if (body.trim() === 'agent_response') {
        continue;
      }
      responseLines.push(body);
      inResponse = true;
      continue;
    }
    if (STREAM_NON_RESPONSE_TAG_RE.test(line)) {
      inResponse = false;
      continue;
    }
    if (inResponse) {
      responseLines.push(line);
    }
  }
  return responseLines.join('\n').trim();
}

interface NormalizedWaveMember {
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

function resolveAuthoritativeMemberModelLabel(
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

function reconcileAgentCardWaveStatus(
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

function findLatestDagOrchestrationCard(
  messages: readonly { readonly orchestrationCard?: ChatOrchestrationCardView | undefined }[] | undefined,
): ChatOrchestrationCardView | undefined {
  if (messages === undefined) {
    return undefined;
  }
  for (let idx = messages.length - 1; idx >= 0; idx -= 1) {
    const candidate = messages[idx]?.orchestrationCard;
    if (candidate !== undefined && candidate.agents.length > 0) {
      return candidate;
    }
  }
  return undefined;
}

function hasExplicitWaveDagIntent(params: {
  readonly dagCard: ChatOrchestrationCardView | undefined;
  readonly activeDraftTurn: WaveDraftTurnInput | null;
  readonly activeThreadSummary: ThreadSummary | null;
  readonly targetRunId: string | null;
  readonly matchedDagRun: DagRunView | null;
}): boolean {
  if (
    params.dagCard !== undefined ||
    params.activeDraftTurn?.executionMode === 'dag' ||
    params.activeThreadSummary?.executionMode === 'dag'
  ) {
    return true;
  }
  return params.targetRunId !== null && params.matchedDagRun !== null;
}

function normalizeProjectedWaveMembers(
  dagCard: ChatOrchestrationCardView | undefined,
  matchedDagRun: DagRunView | null,
): readonly NormalizedWaveMember[] {
  const normalizedMembers: NormalizedWaveMember[] = [];
  const runOutputs =
    matchedDagRun !== null
      ? parseMemberOutputsFromRunEvents(matchedDagRun.events)
      : new Map<string, string>();
  if (dagCard !== undefined && dagCard.agents.length > 0) {
    for (const agent of dagCard.agents) {
      const matchedMember = matchedDagRun?.members.find((m) => m.memberId === agent.agentId);
      const status = reconcileAgentCardWaveStatus(agent.status, matchedMember, matchedDagRun);
      const cleanHandle = agent.handle.replace(/^@/, '');
      normalizedMembers.push({
        memberId: agent.agentId,
        handle: agent.handle,
        roleKind: normalizeWaveRoleKind(agent.roleBadge),
        objective: agent.objective,
        modelLabel: resolveAuthoritativeMemberModelLabel(matchedMember, agent.modelLabel),
        status,
        snapshotId: agent.snapshotId ?? resolveObservableMemberSnapshotId(matchedMember),
        snapshotFilter: matchedMember?.snapshotFilter,
        usageReceipt: matchedMember?.usageReceipt,
        output: agent.output ?? runOutputs.get(agent.handle) ?? runOutputs.get(cleanHandle),
        detail: agent.detail,
      });
    }
    return normalizedMembers;
  }
  if (matchedDagRun !== null) {
    const runObjectives = parseObjectivesFromRunEvents(matchedDagRun.events);
    for (const member of matchedDagRun.members) {
      const roleKind = normalizeWaveRoleKind(member.roleKind);
      normalizedMembers.push({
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
      });
    }
  }
  return normalizedMembers;
}

export function projectOrchestrationWaveToDagState(params: {
  readonly dagState: DagStateView;
  readonly activeThreadSummary: ThreadSummary | null;
  readonly activeDraftTurn: WaveDraftTurnInput | null;
  readonly resolvedActiveThread: ActiveThreadView | null;
  readonly dagRun: DagRunView | null;
  readonly dagRunHistory: readonly DagRunView[];
  readonly activeWorkspaceId: string | null;
}): ProjectedWaveDagResult | null {
  const {
    dagState,
    activeThreadSummary,
    activeDraftTurn,
    resolvedActiveThread,
    dagRun,
    dagRunHistory,
    activeWorkspaceId,
  } = params;

  const messagesToInspect = resolvedActiveThread?.messages ?? activeDraftTurn?.messages;
  const dagCard = findLatestDagOrchestrationCard(messagesToInspect);

  const targetRunId =
    dagCard?.runId ?? activeDraftTurn?.dagRunId ?? activeThreadSummary?.dagRunId ?? null;
  const matchedDagRun =
    targetRunId !== null
      ? (dagRunHistory.find((r) => r.dagRunId === targetRunId) ??
        (dagRun?.dagRunId === targetRunId ? dagRun : null))
      : activeThreadSummary === null && activeDraftTurn === null && dagRun !== null
        ? dagRun
        : null;

  if (
    dagState.kind === 'found' &&
    !hasExplicitWaveDagIntent({
      dagCard,
      activeDraftTurn,
      activeThreadSummary,
      targetRunId,
      matchedDagRun,
    })
  ) {
    return null;
  }

  if (dagCard === undefined && (matchedDagRun === null || matchedDagRun.members.length === 0)) {
    return null;
  }

  const normalizedMembers = normalizeProjectedWaveMembers(dagCard, matchedDagRun);

  if (normalizedMembers.length === 0) {
    return null;
  }

  const waves = [
    normalizedMembers.filter((m) => m.roleKind === 'RESEARCHER'),
    normalizedMembers.filter((m) => m.roleKind === 'COORDINATOR'),
    normalizedMembers.filter((m) => m.roleKind === 'WORKER'),
    normalizedMembers.filter((m) => m.roleKind === 'REVIEWER' || m.roleKind === 'VERIFIER'),
    normalizedMembers.filter((m) => m.roleKind === 'SYNTHESIZER'),
  ].filter((wave) => wave.length > 0);

  const runId = dagCard?.runId ?? matchedDagRun?.dagRunId ?? deterministicWaveUuid('11111111', 0);
  const resolvedGoalId =
    safeParseGoalId(dagCard?.goalId ?? '') ??
    safeParseGoalId(runId) ??
    parseGoalId(deterministicWaveUuid('22222222', 0));
  const resolvedWorkspaceId =
    safeParseWorkspaceId(matchedDagRun?.workspaceId ?? activeWorkspaceId ?? '') ??
    parseWorkspaceId(deterministicWaveUuid('33333333', 0));
  const resolvedActivityId =
    safeParseActivityId(runId) ?? parseActivityId(deterministicWaveUuid('44444444', 0));

  const dagNodes: DagNodeView[] = [];
  const dagEdges: DagEdgeView[] = [];
  const progressNodes: ForgeDashboardDagNode[] = [];
  const memberByNodeId = new Map<string, WaveProjectedMemberMeta>();

  let ordinal = 0;
  for (let waveIndex = 0; waveIndex < waves.length; waveIndex += 1) {
    const wave = waves[waveIndex] ?? [];
    const upstreamWave = waveIndex > 0 ? (waves[waveIndex - 1] ?? []) : [];
    const upstreamIds = upstreamWave.map((m) => m.memberId);
    const upstreamAllDone =
      upstreamWave.length === 0 || upstreamWave.every((m) => m.status === 'DONE');

    if (waveIndex > 0) {
      for (const up of upstreamWave) {
        for (const down of wave) {
          dagEdges.push({ upstream: up.memberId, downstream: down.memberId });
        }
      }
    }

    for (const member of wave) {
      ordinal += 1;
      const title = `@${member.handle} · ${waveRoleTitleLabel(member.roleKind)}`;
      const lifecycle: DagNodeView['lifecycle'] =
        member.status === 'ACTIVE'
          ? 'active'
          : member.status === 'DONE'
            ? 'completed'
            : member.status === 'FAILED'
              ? 'failed'
              : member.status === 'UNKNOWN'
                ? 'blocked'
                : 'pending';
      const status: DagNodeView['status'] =
        member.status === 'ACTIVE'
          ? 'active'
          : member.status === 'DONE'
            ? 'completed'
            : member.status === 'FAILED'
              ? 'failed'
              : member.status === 'UNKNOWN'
                ? 'blocked'
                : upstreamAllDone
                  ? 'ready'
                  : 'pending';

      dagNodes.push({
        nodeId: member.memberId,
        ordinal,
        title,
        objective: member.objective,
        acceptance: member.modelLabel !== undefined ? [`모델: ${member.modelLabel}`] : [],
        lifecycle,
        lifecycleReason: member.detail ?? null,
        status,
        waitingOn: upstreamIds,
        revision: 1,
        // Member progress is not a Forge evidence receipt.
        evidenceCount: null,
        snapshotId: member.snapshotId,
        roleKind: member.roleKind,
        ...(member.usageReceipt !== undefined ? { usageReceipt: member.usageReceipt } : {}),
      });

      const parsedDashboardNodeId =
        safeParseNodeId(member.memberId) ??
        parseNodeId(deterministicWaveUuid('55555555', ordinal));
      progressNodes.push({
        nodeId: parsedDashboardNodeId,
        title,
        nodeRevision: 1,
        status: mapWaveStatusToDashboardNodeStatus(member.status),
      });

      memberByNodeId.set(member.memberId, {
        memberId: member.memberId,
        handle: member.handle,
        roleKind: member.roleKind,
        waveIndex,
        snapshotId: member.snapshotId,
        snapshotFilter: member.snapshotFilter,
        ...(member.usageReceipt !== undefined ? { usageReceipt: member.usageReceipt } : {}),
        output: member.output,
        detail: member.detail,
      });
    }
  }

  const countStatus = (target: ForgeDashboardDagNodeStatus): number =>
    progressNodes.filter((n) => n.status === target).length;
  const counts = {
    pending: countStatus('pending'),
    running: countStatus('running'),
    stopped: countStatus('stopped'),
    verified: countStatus('verified'),
    failed: countStatus('failed'),
    unknown: countStatus('unknown'),
  };
  const { canonicalStatus, runItemState } = resolveProjectedDagCompletionStates({
    progressNodesCount: progressNodes.length,
    counts,
    singleCoordAwaiting: isSingleCoordinatorAwaitingDownstream({
      normalizedMembers,
      awaitingReply: activeDraftTurn?.awaitingReply,
      dagCardState: dagCard?.state,
      matchedDagRun,
    }),
    dagCardState: dagCard?.state,
    matchedDagRunState: matchedDagRun?.state,
  });

  const projectedDagState: Extract<DagStateView, { readonly kind: 'found' }> = {
    kind: 'found',
    goalId: resolvedGoalId,
    dagRevision: 1,
    headRevision: 1,
    nodes: dagNodes,
    edges: dagEdges,
    lineage: [],
  };

  const projectedDagProgress: ForgeDagProgressResponse = {
    workspaceId: resolvedWorkspaceId,
    activityId: resolvedActivityId,
    goalId: resolvedGoalId,
    goalRevision: 1,
    dagRevision: 1,
    revisionId: runId,
    sourceState: 'current',
    nodes: progressNodes,
    counts,
    canonical: { status: canonicalStatus },
  };

  const firstMessageCreatedAtMs = messagesToInspect?.at(0)?.createdAtMs;
  const resolvedTitle =
    activeThreadSummary?.title ??
    activeDraftTurn?.title ??
    dagCard?.title ??
    matchedDagRun?.title ??
    '3-Wave DAG 실행';

  const resolvedEndedAtMs =
    matchedDagRun?.endedAtMs ??
    (runItemState !== 'ACTIVE'
      ? (matchedDagRun?.events.at(-1)?.createdAtMs ??
        messagesToInspect?.at(-1)?.createdAtMs ??
        matchedDagRun?.timestampMs)
      : undefined);
  const projectedHistoryItem: DagRunHistoryItem = {
    dagRunId: `dag-run-${runId}`,
    goalId: resolvedGoalId,
    title: resolvedTitle,
    dagRevision: 1,
    state: runItemState,
    updatedAtLabel: runItemState === 'ACTIVE' ? 'running' : 'done',
    ...(matchedDagRun?.timestampMs !== undefined
      ? { timestampMs: matchedDagRun.timestampMs }
      : firstMessageCreatedAtMs !== undefined
        ? { timestampMs: firstMessageCreatedAtMs }
        : {}),
    ...(resolvedEndedAtMs !== undefined ? { endedAtMs: resolvedEndedAtMs } : {}),
    nodes: dagNodes,
    edges: dagEdges,
    lineage: [],
  };

  return {
    dagState: projectedDagState,
    dagProgress: projectedDagProgress,
    dagRunItem: projectedHistoryItem,
    dagRunId: runId,
    matchedDagRun,
    memberByNodeId,
  };
}

export function buildEffectiveDagHistory(params: {
  readonly projectedWaveDag: ProjectedWaveDagResult | null;
  readonly dagRunHistory: readonly DagRunView[];
  readonly dagHistory: readonly DagRunHistoryItem[];
  readonly activeWorkspaceId: string | null;
}): readonly DagRunHistoryItem[] {
  const { projectedWaveDag, dagRunHistory, dagHistory, activeWorkspaceId } = params;
  const merged: DagRunHistoryItem[] = [];
  const seenIds = new Set<string>();

  if (projectedWaveDag !== null) {
    merged.push(projectedWaveDag.dagRunItem);
    seenIds.add(projectedWaveDag.dagRunItem.dagRunId);
  }

  for (const run of dagRunHistory) {
    const candidateId = `dag-run-${run.dagRunId}`;
    if (seenIds.has(candidateId)) {
      continue;
    }
    const projected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: null,
      activeDraftTurn: null,
      resolvedActiveThread: null,
      dagRun: run,
      dagRunHistory,
      activeWorkspaceId: run.workspaceId.length > 0 ? run.workspaceId : activeWorkspaceId,
    });
    if (projected !== null && !seenIds.has(projected.dagRunItem.dagRunId)) {
      seenIds.add(projected.dagRunItem.dagRunId);
      merged.push({
        ...projected.dagRunItem,
        ...(run.favorite === true ? { favorite: true } : {}),
      });
    }
  }

  for (const item of dagHistory) {
    if (!seenIds.has(item.dagRunId)) {
      seenIds.add(item.dagRunId);
      merged.push(item);
    }
  }

  return merged;
}
