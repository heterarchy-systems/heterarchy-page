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
import { resolveObservableMemberSnapshotId } from '../../api/swarmSnapshot';
import {
  buildIsolatedSlotObjectivesMap,
  resolveLinkedSwarmForDagStudio,
} from '../../api/swarmWorkerBriefIsolation';

export { resolveLinkedSwarmForDagStudio };
import {
  isSingleCoordinatorAwaitingDownstream,
  resolveProjectedDagCompletionStates,
} from './dagNodeSubagentSlots';
import { extractDirectBriefsFromBoardMessages } from './nodeDispatchedPrompt';
import { parseSubagentStream } from './subagentStreamParser';
import type {
  ComposerAgentSlotSpec,
  ComposerSlotRole,
  ExecutionSnapshotFilterParams,
  ForgeDashboardDagNode,
  ForgeDashboardDagNodeStatus,
  ForgeDagProgressResponse,
} from '../../api/types';
import {
  BENCHMARK_MODELS,
  canonicalizeBenchmarkModelId,
} from '../../config/modelCatalog';
import type {
  ActiveThreadView,
  AgentProfileView,
  ChatOrchestrationCardView,
  ChatTurnMessageView,
  DagEdgeView,
  DagNodeView,
  DagRunHistoryItem,
  DagStateView,
  SwarmBoardMessageView,
  SwarmMemberView,
  SwarmRunView,
  ThreadSummary,
} from '../types/uiModels';

/** Board-body marker emitted by 3-Wave standalone DAG runs. */
export const DAG_WAVE_BOARD_MARKER =
  'Decompose task waves/slices, enforce disjoint write_files';

const DAG_HARNESS_CONTRACT_MARKER = '[HETERARCHY DAG HARNESS CONTRACT]';

export type WaveRoleKind = 'COORDINATOR' | 'WORKER' | 'VERIFIER';
export type WaveMemberStatus = 'WAITING' | 'ACTIVE' | 'DONE' | 'FAILED' | 'UNKNOWN';

export interface WaveProjectedMemberMeta {
  readonly memberId: string;
  readonly handle: string;
  readonly roleKind: WaveRoleKind;
  readonly waveIndex: number;
  readonly snapshotId: string | null;
  readonly snapshotFilter?: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | undefined;
  readonly output?: string | undefined;
  readonly detail?: string | undefined;
}

export interface ProjectedWaveDagResult {
  readonly dagState: Extract<DagStateView, { readonly kind: 'found' }>;
  readonly dagProgress: ForgeDagProgressResponse;
  readonly dagRunItem: DagRunHistoryItem;
  readonly swarmRunId: string;
  readonly matchedSwarm: SwarmRunView | null;
  readonly memberByNodeId: ReadonlyMap<string, WaveProjectedMemberMeta>;
}

export interface WaveDraftTurnInput {
  readonly title: string;
  readonly messages?: readonly ChatTurnMessageView[] | undefined;
  readonly executionMode?: 'dag' | 'swarm' | undefined;
  readonly swarmRunId?: string | null | undefined;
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

export function normalizeWaveRoleKind(rawRole: string): WaveRoleKind {
  const upper = rawRole.trim().toUpperCase();
  if (upper === 'COORDINATOR') {
    return 'COORDINATOR';
  }
  if (upper === 'VERIFIER') {
    return 'VERIFIER';
  }
  return 'WORKER';
}

function waveRoleTitleLabel(roleKind: WaveRoleKind): string {
  switch (roleKind) {
    case 'COORDINATOR':
      return '설계·조율';
    case 'VERIFIER':
      return '검증';
    case 'WORKER':
      return '구현';
  }
}

function waveRoleDefaultObjective(roleKind: WaveRoleKind): string {
  switch (roleKind) {
    case 'COORDINATOR':
      return '목표 구조화, 작업 분해 및 전체 조율';
    case 'VERIFIER':
      return '구현 결과 교차 검증 및 게이트 판정';
    case 'WORKER':
      return '할당된 단위 구현 및 변경 산출';
  }
}

function parseObjectivesFromBoardMessages(
  messages: readonly SwarmBoardMessageView[],
): ReadonlyMap<string, string> {
  const objectives = new Map<string, string>();
  for (const msg of messages) {
    for (const rawLine of msg.body.split(/\r?\n/)) {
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

function parseMemberOutputsFromBoardMessages(
  messages: readonly SwarmBoardMessageView[],
): ReadonlyMap<string, string> {
  const outputs = new Map<string, string>();
  const ordered = messages.slice().sort((a, b) => a.sequence - b.sequence);
  for (const msg of ordered) {
    const author = msg.authorRosterName.trim();
    const body = msg.body.trim();
    if (author.length > 0 && author !== 'operator' && body.length > 0) {
      outputs.set(author, body);
    }
  }
  return outputs;
}

const CONTEXT_CHUNK_HEADER_RE = /\[실행 계획 컨텍스트\s+\d+\/\d+\]\r?\n?/;
const WAKEUP_SENTINEL = 'Return your findings as your CLI response.';
const PRIOR_STAGE_MARKER = '\n\n[PRIOR VERIFIED STAGE CONTEXT — RESUMING FROM STAGE ';
const PRIOR_STAGE_HEADER_PREFIX = '[PRIOR VERIFIED STAGE CONTEXT — RESUMING FROM STAGE ';
const PRIOR_SWARM_MARKER = '\n\n[PRIOR CONTEXT]\n';
const AUTONOMOUS_DAG_BRIEF_SUFFIX_MARKER =
  '\n[HETERARCHY DAG HARNESS CONTRACT] Autonomous 3-Wave Pipeline:';

function stripMarkerSuffix(text: string, marker: string): string {
  const idx = text.indexOf(marker);
  return idx >= 0 ? text.slice(0, idx) : text;
}

function stripTrailingPriorStageContext(prompt: string): string {
  const withoutStage = stripMarkerSuffix(prompt, PRIOR_STAGE_MARKER);
  const withoutSwarm = stripMarkerSuffix(withoutStage, PRIOR_SWARM_MARKER);
  return stripMarkerSuffix(withoutSwarm, AUTONOMOUS_DAG_BRIEF_SUFFIX_MARKER).trim();
}

/**
 * Recovers the original user/plan execution prompt from persisted Swarm/DAG board messages
 * (handling both single-message wakeup headers and multi-chunk `[실행 계획 컨텍스트 k/N]` posts)
 * so restarting a failed DAG stage after app reload never falls back to a short header title.
 */
export function extractPromptFromDagBoardMessages(
  messages: readonly SwarmBoardMessageView[],
): string | null {
  if (messages.length === 0) {
    return null;
  }
  const initialMessages = messages.filter(
    (msg) => msg.authorRosterName === 'operator' || msg.authorRosterName.length === 0,
  );
  const candidates = (initialMessages.length > 0 ? initialMessages : messages)
    .slice()
    .sort((a, b) => a.sequence - b.sequence);

  const hasChunkMarkers = candidates.some((msg) => CONTEXT_CHUNK_HEADER_RE.test(msg.body));
  if (hasChunkMarkers) {
    const slices: string[] = [];
    for (const msg of candidates) {
      const match = CONTEXT_CHUNK_HEADER_RE.exec(msg.body);
      if (match === null) {
        continue;
      }
      const afterMarker = msg.body.slice(match.index + match[0].length);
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

  if (firstBody.startsWith('@coordinator\n')) {
    const afterCoord = stripTrailingPriorStageContext(firstBody.slice('@coordinator\n'.length));
    return afterCoord.length > 0 ? afterCoord : null;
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
  const benchmark = BENCHMARK_MODELS.find((entry) => entry.id === modelId);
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

function mapMemberRoleKindToSlotRole(roleKind: SwarmMemberView['roleKind']): ComposerSlotRole {
  if (roleKind === 'COORDINATOR') {
    return 'COORDINATOR';
  }
  return roleKind === 'VERIFIER' ? 'VERIFIER' : 'WORKER';
}

function resolveAuthoritativeEffect(
  member: SwarmMemberView,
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
    const benchmark = BENCHMARK_MODELS.find((entry) => entry.id === modelId);
    return benchmark?.defaultEffect ?? 'high';
  }
  return null;
}

function resolveAuthoritativeSlotForMember(
  member: SwarmMemberView,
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
 * `@verifier-*`) from authoritative SQLite `SwarmRunView` member preferences and resolved
 * `AgentProfileView` records. Fails closed (returns `[]`) if any member's SQLite model or
 * reasoning preference cannot be resolved so retries never fall back to global defaults.
 */
export function reconstructDagAgentSlotsFromSwarm(
  swarm: SwarmRunView,
  profiles: readonly AgentProfileView[],
): readonly ComposerAgentSlotSpec[] {
  if (swarm.members.length === 0) {
    return [];
  }
  const objectives = buildIsolatedSlotObjectivesMap({
    swarm,
    summaryObjectives: parseObjectivesFromBoardMessages(swarm.messages),
    directBriefs: extractDirectBriefsFromBoardMessages(swarm.messages),
    coordinatorProse: parseMemberOutputsFromBoardMessages(swarm.messages).get('coordinator') ?? '',
  });
  const roleOrder = (role: SwarmMemberView['roleKind']): number =>
    role === 'COORDINATOR' ? 0 : role === 'WORKER' ? 1 : 2;
  const orderedMembers = swarm.members
    .map((member, index) => ({ member, index }))
    .sort((a, b) => {
      const roleDiff = roleOrder(a.member.roleKind) - roleOrder(b.member.roleKind);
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

/**
 * Returns true when a `SwarmRunView` actually backs a 3-Wave standalone DAG execution,
 * checking explicit execution-mode metadata first and falling back to the canonical
 * 3-Wave DAG board markers so DAG runs never leak into Swarm Studio before metadata loads.
 */
export function isDagExecutionSwarmRun(
  run: SwarmRunView,
  getExecutionMode?: (runId: string) => 'dag' | 'swarm' | null,
): boolean {
  const recordedMode = getExecutionMode?.(run.swarmRunId) ?? null;
  if (recordedMode === 'dag') {
    return true;
  }
  if (recordedMode === 'swarm') {
    return false;
  }
  return run.messages.some(
    (msg) =>
      msg.body.includes(DAG_WAVE_BOARD_MARKER) ||
      msg.body.includes(DAG_HARNESS_CONTRACT_MARKER) ||
      msg.body.includes(PRIOR_STAGE_HEADER_PREFIX),
  );
}

/**
 * Strictly filters out any `SwarmRunView` belonging to a DAG execution so
 * Swarm Studio only lists and displays true Native Swarm runs.
 */
export function filterNativeSwarmRunsOnly(
  runs: readonly SwarmRunView[],
  getExecutionMode?: (runId: string) => 'dag' | 'swarm' | null,
): readonly SwarmRunView[] {
  return runs.filter((run) => !isDagExecutionSwarmRun(run, getExecutionMode));
}

function isMemberTurnCommitted(member: SwarmMemberView): boolean {
  return (
    member.committedSeenSeq > 0 &&
    member.committedSeenSeq >= member.inflightTargetSeq &&
    member.turnsUsed > 0
  );
}

function isMemberActiveInWave(member: SwarmMemberView, isRunLive: boolean): boolean {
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
  member: SwarmMemberView,
  swarm: SwarmRunView,
  verdictOutcome: string | undefined,
  isRunLive: boolean,
): boolean {
  if (
    member.memberState === 'KILLED' ||
    member.memberState === 'SUSPENDED_QUOTA' ||
    swarm.state === 'ABORTED' ||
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

function isMemberCompletedInWave(member: SwarmMemberView, swarm: SwarmRunView): boolean {
  if (swarm.state === 'SETTLED' || swarm.state === 'CANDIDATE_READY') {
    return true;
  }
  if (member.memberState !== 'WAKE_QUEUED' && member.turnsUsed > 0) {
    return true;
  }
  return member.committedSeenSeq > 0 && member.committedSeenSeq >= member.inflightTargetSeq;
}

export function deriveSwarmMemberWaveStatus(
  member: SwarmMemberView,
  swarm: SwarmRunView,
): WaveMemberStatus {
  const isRunLive = swarm.state === 'ACTIVE' || swarm.state === 'CONVERGING';
  if (isMemberActiveInWave(member, isRunLive)) {
    return 'ACTIVE';
  }
  const verdictOutcome = swarm.verdicts.find((v) => v.verifierMemberId === member.memberId)?.outcome;
  if (
    verdictOutcome === 'ACCEPTED' ||
    (verdictOutcome !== 'REJECTED' &&
      member.memberState !== 'SUSPENDED_QUOTA' &&
      isMemberTurnCommitted(member))
  ) {
    return 'DONE';
  }
  if (isMemberFailedInWave(member, swarm, verdictOutcome, isRunLive)) {
    return 'FAILED';
  }
  if (isMemberCompletedInWave(member, swarm)) {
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

/**
 * Builds a full verbatim prior-stage handoff context from completed upstream waves
 * (`< startFromWaveIndex`) so stage-level retries from Stage 2 or Stage 3 receive the
 * complete earlier stage deliverables without re-executing already completed stages.
 */
export function buildPriorWaveContext(params: {
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly DagEdgeView[];
  readonly memberByNodeId?: ReadonlyMap<string, WaveProjectedMemberMeta> | undefined;
  readonly streamTextByNodeId?: ReadonlyMap<string, string> | undefined;
  readonly startFromWaveIndex: number;
  readonly maxCharsPerNode?: number | undefined;
}): string {
  const {
    nodes,
    edges,
    memberByNodeId,
    streamTextByNodeId,
    startFromWaveIndex,
    maxCharsPerNode = 40_000,
  } = params;
  if (startFromWaveIndex <= 0 || nodes.length === 0) {
    return '';
  }

  const lines: string[] = [];
  for (const node of nodes) {
    const waveIdx =
      memberByNodeId?.get(node.nodeId)?.waveIndex ??
      resolveNodeWaveIndex(nodes, edges, node.nodeId);
    if (waveIdx >= startFromWaveIndex) {
      continue;
    }
    const meta = memberByNodeId?.get(node.nodeId);
    const streamRaw = streamTextByNodeId?.get(node.nodeId);
    const cleanedStream =
      streamRaw !== undefined ? extractCleanResponseFromStreamText(streamRaw) : '';
    const rawFallback = meta?.output ?? meta?.detail ?? '';
    const cleanedFallback =
      rawFallback.length > 0 ? extractCleanResponseFromStreamText(rawFallback) : '';
    const trimmed = cleanedStream.length > 0 ? cleanedStream : cleanedFallback;
    const snippet =
      trimmed.length > maxCharsPerNode
        ? `${trimmed.slice(0, maxCharsPerNode - 1)}…`
        : trimmed;
    const header = `[Stage ${String(waveIdx + 1)} · ${node.title}] (verified)`;
    lines.push(
      snippet.length > 0
        ? `${header}\n${snippet}`
        : `${header}\nObjective completed: ${node.objective}`,
    );
  }
  return lines.join('\n\n');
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
  readonly output: string | undefined;
  readonly detail: string | undefined;
}

function resolveAuthoritativeMemberModelLabel(
  member: SwarmMemberView | undefined,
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
  matchedMember: SwarmMemberView | undefined,
  matchedSwarm: SwarmRunView | null,
): WaveMemberStatus {
  if (matchedSwarm === null || matchedMember === undefined) {
    return agentStatus;
  }
  const liveStatus = deriveSwarmMemberWaveStatus(matchedMember, matchedSwarm);
  if (matchedSwarm.state === 'ABORTED') {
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
    if (candidate !== undefined && candidate.mode === 'dag' && candidate.agents.length > 0) {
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
  readonly matchedSwarm: SwarmRunView | null;
  readonly getSwarmExecutionMode: (runId: string) => 'dag' | 'swarm' | null;
}): boolean {
  if (
    params.dagCard !== undefined ||
    params.activeDraftTurn?.executionMode === 'dag' ||
    params.activeThreadSummary?.executionMode === 'dag'
  ) {
    return true;
  }
  return (
    params.targetRunId !== null &&
    params.matchedSwarm !== null &&
    isDagExecutionSwarmRun(params.matchedSwarm, params.getSwarmExecutionMode)
  );
}

function normalizeProjectedWaveMembers(
  dagCard: ChatOrchestrationCardView | undefined,
  matchedSwarm: SwarmRunView | null,
): readonly NormalizedWaveMember[] {
  const normalizedMembers: NormalizedWaveMember[] = [];
  const boardOutputs =
    matchedSwarm !== null
      ? parseMemberOutputsFromBoardMessages(matchedSwarm.messages)
      : new Map<string, string>();
  if (dagCard !== undefined && dagCard.agents.length > 0) {
    for (const agent of dagCard.agents) {
      const matchedMember = matchedSwarm?.members.find((m) => m.memberId === agent.agentId);
      const status = reconcileAgentCardWaveStatus(agent.status, matchedMember, matchedSwarm);
      normalizedMembers.push({
        memberId: agent.agentId,
        handle: agent.handle,
        roleKind: normalizeWaveRoleKind(agent.roleBadge),
        objective: agent.objective,
        modelLabel: resolveAuthoritativeMemberModelLabel(matchedMember, agent.modelLabel),
        status,
        snapshotId: agent.snapshotId ?? resolveObservableMemberSnapshotId(matchedMember),
        snapshotFilter: matchedMember?.snapshotFilter,
        output: agent.output ?? boardOutputs.get(agent.handle),
        detail: agent.detail,
      });
    }
    return normalizedMembers;
  }
  if (matchedSwarm !== null) {
    const boardObjectives = parseObjectivesFromBoardMessages(matchedSwarm.messages);
    for (const member of matchedSwarm.members) {
      const roleKind = normalizeWaveRoleKind(member.roleKind);
      normalizedMembers.push({
        memberId: member.memberId,
        handle: member.rosterName,
        roleKind,
        objective:
          boardObjectives.get(member.rosterName) ?? waveRoleDefaultObjective(roleKind),
        modelLabel: resolveAuthoritativeMemberModelLabel(member),
        status: deriveSwarmMemberWaveStatus(member, matchedSwarm),
        snapshotId: resolveObservableMemberSnapshotId(member),
        snapshotFilter: member.snapshotFilter,
        output: boardOutputs.get(member.rosterName),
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
  readonly swarmRun: SwarmRunView | null;
  readonly swarmHistory: readonly SwarmRunView[];
  readonly getSwarmExecutionMode: (runId: string) => 'dag' | 'swarm' | null;
  readonly activeWorkspaceId: string | null;
}): ProjectedWaveDagResult | null {
  const {
    dagState,
    activeThreadSummary,
    activeDraftTurn,
    resolvedActiveThread,
    swarmRun,
    swarmHistory,
    getSwarmExecutionMode,
    activeWorkspaceId,
  } = params;

  const messagesToInspect = resolvedActiveThread?.messages ?? activeDraftTurn?.messages;
  const dagCard = findLatestDagOrchestrationCard(messagesToInspect);

  const targetRunId =
    dagCard?.runId ?? activeDraftTurn?.swarmRunId ?? activeThreadSummary?.swarmRunId ?? null;
  const matchedSwarm =
    targetRunId !== null
      ? (swarmHistory.find((r) => r.swarmRunId === targetRunId) ??
        (swarmRun?.swarmRunId === targetRunId ? swarmRun : null))
      : activeThreadSummary === null &&
          activeDraftTurn === null &&
          swarmRun !== null &&
          isDagExecutionSwarmRun(swarmRun, getSwarmExecutionMode)
        ? swarmRun
        : null;

  if (
    dagState.kind === 'found' &&
    !hasExplicitWaveDagIntent({
      dagCard,
      activeDraftTurn,
      activeThreadSummary,
      targetRunId,
      matchedSwarm,
      getSwarmExecutionMode,
    })
  ) {
    return null;
  }

  const isDagModeSwarm =
    matchedSwarm !== null &&
    (dagCard !== undefined ||
      activeDraftTurn?.executionMode === 'dag' ||
      activeThreadSummary?.executionMode === 'dag' ||
      isDagExecutionSwarmRun(matchedSwarm, getSwarmExecutionMode));

  if (dagCard === undefined && (!isDagModeSwarm || matchedSwarm.members.length === 0)) {
    return null;
  }

  const normalizedMembers = normalizeProjectedWaveMembers(dagCard, matchedSwarm);

  if (normalizedMembers.length === 0) {
    return null;
  }

  const waves = [
    normalizedMembers.filter((m) => m.roleKind === 'COORDINATOR'),
    normalizedMembers.filter((m) => m.roleKind === 'WORKER'),
    normalizedMembers.filter((m) => m.roleKind === 'VERIFIER'),
  ].filter((wave) => wave.length > 0);

  const runId = dagCard?.runId ?? matchedSwarm?.swarmRunId ?? deterministicWaveUuid('11111111', 0);
  const resolvedGoalId =
    safeParseGoalId(dagCard?.goalId ?? '') ??
    safeParseGoalId(runId) ??
    parseGoalId(deterministicWaveUuid('22222222', 0));
  const resolvedWorkspaceId =
    safeParseWorkspaceId(matchedSwarm?.workspaceId ?? activeWorkspaceId ?? '') ??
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
        evidenceCount: member.status === 'DONE' ? 1 : 0,
        snapshotId: member.snapshotId,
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
      matchedSwarm,
    }),
    dagCardState: dagCard?.state,
    matchedSwarmState: matchedSwarm?.state,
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
    matchedSwarm?.title ??
    '3-Wave DAG 실행';

  const resolvedEndedAtMs =
    matchedSwarm?.endedAtMs ??
    (runItemState !== 'ACTIVE'
      ? (matchedSwarm?.messages.at(-1)?.submittedAtMs ??
        messagesToInspect?.at(-1)?.createdAtMs ??
        matchedSwarm?.timestampMs)
      : undefined);
  const projectedHistoryItem: DagRunHistoryItem = {
    dagRunId: `swarm-dag-${runId}`,
    goalId: resolvedGoalId,
    title: resolvedTitle,
    dagRevision: 1,
    state: runItemState,
    updatedAtLabel: runItemState === 'ACTIVE' ? 'running' : 'done',
    ...(matchedSwarm?.timestampMs !== undefined
      ? { timestampMs: matchedSwarm.timestampMs }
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
    swarmRunId: runId,
    matchedSwarm,
    memberByNodeId,
  };
}

export function buildEffectiveDagHistory(params: {
  readonly projectedWaveDag: ProjectedWaveDagResult | null;
  readonly swarmHistory: readonly SwarmRunView[];
  readonly dagHistory: readonly DagRunHistoryItem[];
  readonly getSwarmExecutionMode: (runId: string) => 'dag' | 'swarm' | null;
  readonly activeWorkspaceId: string | null;
}): readonly DagRunHistoryItem[] {
  const { projectedWaveDag, swarmHistory, dagHistory, getSwarmExecutionMode, activeWorkspaceId } =
    params;
  const merged: DagRunHistoryItem[] = [];
  const seenIds = new Set<string>();

  if (projectedWaveDag !== null) {
    merged.push(projectedWaveDag.dagRunItem);
    seenIds.add(projectedWaveDag.dagRunItem.dagRunId);
  }

  for (const run of swarmHistory) {
    const candidateId = `swarm-dag-${run.swarmRunId}`;
    if (seenIds.has(candidateId) || !isDagExecutionSwarmRun(run, getSwarmExecutionMode)) {
      continue;
    }
    const projected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: null,
      activeDraftTurn: null,
      resolvedActiveThread: null,
      swarmRun: run,
      swarmHistory,
      getSwarmExecutionMode,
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
