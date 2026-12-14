import { resolveDagRunIsAutoStaffed } from '../../../shared/executionContracts';
import type { SnapshotId } from '../../../shared/ids';
import type {
  ComposerAgentSlotSpec,
  ComposerSlotRole,
  ForgeDagProgressResponse,
} from '../../api/types';
import { getModelCatalogSnapshot } from '../../config/modelCatalog';
import { i18n } from '../../i18n';
import type {
  ChatOrchestrationCardView,
  DagNodeView,
  DagRunHistoryItem,
  DagRunMemberView,
  DagRunView,
  DagStateView,
} from '../types/uiModels';

export type SubagentRoleKind = ComposerSlotRole | DagRunMemberView['roleKind'];

export function isReadOnlySubagentRole(role: SubagentRoleKind): boolean {
  return (
    role === 'COORDINATOR' ||
    role === 'RESEARCHER' ||
    role === 'REVIEWER' ||
    role === 'VERIFIER' ||
    role === 'SYNTHESIZER' ||
    role === 'MONITOR'
  );
}

// Display labels resolve via `i18n.t` at call time; rendering components re-render on locale change.
export function formatSubagentToggleLabel(role: SubagentRoleKind, enabled: boolean): string {
  if (!enabled || role === 'SYNTHESIZER') {
    return i18n.t('dag.subagent.toggleOff');
  }
  if (role === 'COORDINATOR' || role === 'RESEARCHER' || role === 'MONITOR') {
    return i18n.t('dag.subagent.toggleExplore');
  }
  if (role === 'VERIFIER' || role === 'REVIEWER') {
    return i18n.t('dag.subagent.toggleVerify');
  }
  return i18n.t('dag.subagent.toggleOn');
}

export function formatSubagentPolicyTooltip(role: SubagentRoleKind): string {
  if (isReadOnlySubagentRole(role)) {
    return i18n.t('dag.subagent.tooltipReadOnly');
  }
  return i18n.t('dag.subagent.tooltipWorker');
}

export function formatSubagentBoundaryNote(role?: SubagentRoleKind | null): string {
  if (role === undefined || role === null) {
    return i18n.t('dag.subagent.boundaryAll');
  }
  if (isReadOnlySubagentRole(role)) {
    return i18n.t('dag.subagent.boundaryReadOnly');
  }
  return i18n.t('dag.subagent.boundaryWorker');
}

const ROSTER_HANDLE_RE = /^@([a-z0-9_-]+)/i;

export function extractRosterNameFromNodeTitle(title: string): string | null {
  const match = ROSTER_HANDLE_RE.exec(title.trim());
  const raw = match?.[1]?.trim().toLowerCase() ?? '';
  return raw.length > 0 ? raw : null;
}

export function inferSlotRoleFromDagNode(
  node: DagNodeView,
  stageIdx: number,
  stageCount: number,
): ComposerSlotRole {
  const handle = extractRosterNameFromNodeTitle(node.title);
  if (handle === 'coordinator' || node.title.includes('설계') || node.title.includes('조율')) {
    return 'COORDINATOR';
  }
  if (handle?.startsWith('researcher') === true) {
    return 'RESEARCHER';
  }
  if (handle?.startsWith('reviewer') === true) {
    return 'REVIEWER';
  }
  if (handle?.startsWith('synthesizer') === true) {
    return 'SYNTHESIZER';
  }
  if (handle?.startsWith('verifier') === true || node.title.includes('검증')) {
    return 'VERIFIER';
  }
  if (handle?.startsWith('worker') === true || node.title.includes('구현')) {
    return 'WORKER';
  }
  if (stageIdx === 0) {
    return 'COORDINATOR';
  }
  if (stageIdx === stageCount - 1 && stageCount >= 2) {
    return 'VERIFIER';
  }
  return 'WORKER';
}

export function findMatchingSlotIndexForDagNode(
  node: DagNodeView,
  slots: readonly ComposerAgentSlotSpec[],
): number {
  const handle = extractRosterNameFromNodeTitle(node.title);
  if (handle !== null) {
    return slots.findIndex((slot) => slot.rosterName.trim().toLowerCase() === handle);
  }
  const bySlotIndex = slots.findIndex((slot) => slot.slotIndex === node.ordinal);
  if (bySlotIndex >= 0) {
    return bySlotIndex;
  }
  const zeroBased = node.ordinal - 1;
  if (zeroBased < 0 || zeroBased >= slots.length) {
    return -1;
  }
  const positionalCandidate = slots[zeroBased];
  const matchesPositionalIndex =
    positionalCandidate !== undefined &&
    (positionalCandidate.slotIndex === node.ordinal ||
      positionalCandidate.slotIndex === zeroBased);
  return matchesPositionalIndex ? zeroBased : -1;
}

export interface DagNodeSubagentInfo {
  readonly allowSubagents: boolean;
  readonly role: ComposerSlotRole;
}

export function resolveDagNodeSubagentInfo(params: {
  readonly node: DagNodeView;
  readonly stageIdx: number;
  readonly stageCount: number;
  readonly slots: readonly ComposerAgentSlotSpec[] | undefined;
}): DagNodeSubagentInfo {
  const slots = params.slots ?? [];
  const matchIdx = findMatchingSlotIndexForDagNode(params.node, slots);
  const matched = matchIdx >= 0 ? slots[matchIdx] : undefined;
  const inferredRole = inferSlotRoleFromDagNode(params.node, params.stageIdx, params.stageCount);
  const hasExplicitHandle = extractRosterNameFromNodeTitle(params.node.title) !== null;
  return {
    allowSubagents: matched?.allowSubagents === true,
    role: hasExplicitHandle ? inferredRole : (matched?.role ?? inferredRole),
  };
}

function buildSynthesizedSlotForDagNode(
  node: DagNodeView,
  stageIdx: number,
  stageCount: number,
  allowSubagents: boolean,
): ComposerAgentSlotSpec {
  const role = inferSlotRoleFromDagNode(node, stageIdx, stageCount);
  const rosterName =
    extractRosterNameFromNodeTitle(node.title) ?? `node-${String(node.ordinal)}`;
  const defaultModel = getModelCatalogSnapshot().defaultModel;
  return {
    slotIndex: node.ordinal,
    rosterName,
    role,
    provider: defaultModel.provider,
    modelId: defaultModel.id,
    effect: defaultModel.defaultEffect,
    objective: node.objective,
    allowSubagents,
  };
}

/**
 * Flips `allowSubagents` for the slot corresponding to `nodeId`.
 * When `slots` has no matching slot yet (e.g. a reloaded server DAG), appends a targeted slot entry
 * so UI toggle state persists and merges cleanly onto authoritative slots on retry.
 */
export function toggleDagNodeSubagentsInSlots(params: {
  readonly slots: readonly ComposerAgentSlotSpec[];
  readonly nodes: readonly DagNodeView[];
  readonly nodeId: string;
  readonly stageIndexByNodeId?: ReadonlyMap<string, number> | undefined;
  readonly stageCount?: number | undefined;
}): readonly ComposerAgentSlotSpec[] {
  const targetNode = params.nodes.find((node) => node.nodeId === params.nodeId);
  if (targetNode === undefined) {
    return params.slots;
  }
  const matchIdx = findMatchingSlotIndexForDagNode(targetNode, params.slots);
  if (matchIdx >= 0) {
    return params.slots.map((slot, index) =>
      index === matchIdx
        ? { ...slot, allowSubagents: !(slot.allowSubagents === true) }
        : slot,
    );
  }
  const stageIdx = params.stageIndexByNodeId?.get(targetNode.nodeId) ?? Math.max(0, targetNode.ordinal - 1);
  const stageCount = params.stageCount ?? Math.max(1, params.nodes.length);
  return [
    ...params.slots,
    buildSynthesizedSlotForDagNode(targetNode, stageIdx, stageCount, true),
  ];
}

function findPreferredSlotMatch(
  slot: ComposerAgentSlotSpec,
  slotIdx: number,
  preferredSlots: readonly ComposerAgentSlotSpec[],
): ComposerAgentSlotSpec | undefined {
  const normalizedRoster = slot.rosterName.trim().toLowerCase();
  if (normalizedRoster.length > 0) {
    return preferredSlots.find(
      (candidate) => candidate.rosterName.trim().toLowerCase() === normalizedRoster,
    );
  }
  const oneBased = slotIdx + 1;
  return preferredSlots.find(
    (candidate) =>
      candidate.role === slot.role &&
      (candidate.slotIndex === oneBased || candidate.slotIndex === slot.slotIndex),
  );
}

/**
 * Merges user-toggled `allowSubagents` flags from local UI slots onto authoritative
 * SQLite-reconstructed retry slots without altering any authoritative model or effect.
 */
export function mergeDagSlotSubagentPreferences(
  authoritativeSlots: readonly ComposerAgentSlotSpec[],
  preferredSlots: readonly ComposerAgentSlotSpec[],
): readonly ComposerAgentSlotSpec[] {
  if (preferredSlots.length === 0) {
    return authoritativeSlots;
  }
  return authoritativeSlots.map((slot, idx) => {
    const preferred = findPreferredSlotMatch(slot, idx, preferredSlots);
    return {
      ...slot,
      allowSubagents: preferred?.allowSubagents === true,
    };
  });
}

export function toggleSlotSubagentsByIndex(
  slots: readonly ComposerAgentSlotSpec[],
  slotIndex: number,
): readonly ComposerAgentSlotSpec[] {
  return slots.map((slot) =>
    slot.slotIndex === slotIndex
      ? { ...slot, allowSubagents: !(slot.allowSubagents === true) }
      : slot,
  );
}

export function resolveCoordinatorSlotAllowSubagents(
  slots: readonly ComposerAgentSlotSpec[],
): boolean {
  const coordinator = slots.find((slot) => slot.role === 'COORDINATOR') ?? slots[0];
  return coordinator?.allowSubagents === true;
}

export function toggleCoordinatorSlotSubagents(
  slots: readonly ComposerAgentSlotSpec[],
): readonly ComposerAgentSlotSpec[] {
  const coordinator = slots.find((slot) => slot.role === 'COORDINATOR') ?? slots[0];
  if (coordinator === undefined) {
    return slots;
  }
  return toggleSlotSubagentsByIndex(slots, coordinator.slotIndex);
}

export function extractDagStateNodes(dagState: DagStateView): readonly DagNodeView[] {
  return dagState.kind === 'found' ? dagState.nodes : [];
}

export function resolveSubmissionAgentSlots(
  overrideSlots: readonly ComposerAgentSlotSpec[] | undefined,
  dagSlots: readonly ComposerAgentSlotSpec[],
): readonly ComposerAgentSlotSpec[] {
  return overrideSlots ?? dagSlots;
}

export function isDagCoordinatorAutonomousSlots(
  slots: readonly ComposerAgentSlotSpec[] | undefined,
): boolean {
  if (slots === undefined || slots.length === 0) {
    return true;
  }
  if (slots.length === 1) {
    return slots[0]?.selectionMode === 'auto';
  }
  return slots.slice(1).every((slot) => slot.selectionMode === 'auto');
}

export function resolveNativeRunAutonomousFlags(params: {
  readonly hasExplicitDagTarget: boolean;
  readonly startFromWaveIndex: number | undefined;
  readonly effectiveRunSlots: readonly ComposerAgentSlotSpec[];
  readonly count: number;
  readonly forceAutonomousCoordinator?: boolean | undefined;
}): {
  readonly autonomousCoordinator: boolean;
  readonly expectedDagMemberCount: number;
} {
  const canRunAutonomousStage1 =
    !params.hasExplicitDagTarget && (params.startFromWaveIndex ?? 0) <= 0;
  const autonomousCoordinator =
    canRunAutonomousStage1 &&
    (params.forceAutonomousCoordinator === true ||
      isDagCoordinatorAutonomousSlots(params.effectiveRunSlots));
  const fallbackCount =
    params.effectiveRunSlots.length > 0 ? params.effectiveRunSlots.length : params.count;
  return {
    autonomousCoordinator,
    expectedDagMemberCount: autonomousCoordinator ? 1 : fallbackCount,
  };
}

function isAutonomousDagRunAwaitingRecruitment(matchedDagRun: DagRunView | null): boolean {
  if (
    matchedDagRun === null ||
    (matchedDagRun.state !== 'ACTIVE' && matchedDagRun.state !== 'REPLAN_REQUESTED')
  ) {
    return false;
  }
  const isAutoStaffed = resolveDagRunIsAutoStaffed({
    staffingPolicy: matchedDagRun.staffingPolicy,
    fallbackIsAuto: (matchedDagRun.maxSpawnDepth ?? 0) > 0,
  });
  if (!isAutoStaffed) {
    return false;
  }
  return !matchedDagRun.events.some((m) => m.body.trimStart().startsWith('[done]'));
}

export function isSingleCoordinatorAwaitingDownstream(params: {
  readonly normalizedMembers: readonly { readonly roleKind: string }[];
  readonly awaitingReply: boolean | undefined;
  readonly dagCardState: ChatOrchestrationCardView['state'] | undefined;
  readonly matchedDagRun: DagRunView | null;
}): boolean {
  if (
    params.normalizedMembers.length !== 1 ||
    params.normalizedMembers[0]?.roleKind !== 'COORDINATOR'
  ) {
    return false;
  }
  return (
    params.awaitingReply === true ||
    params.dagCardState === 'ACTIVE' ||
    isAutonomousDagRunAwaitingRecruitment(params.matchedDagRun)
  );
}

function resolveProjectedRunItemState(params: {
  readonly isAborted: boolean;
  readonly allVerified: boolean;
  readonly anyInProgress: boolean;
  readonly dagCardState: ChatOrchestrationCardView['state'] | undefined;
}): DagRunHistoryItem['state'] {
  if (params.isAborted) {
    return 'ABORTED';
  }
  if (params.allVerified || (!params.anyInProgress && params.dagCardState === 'COMPLETED')) {
    return 'COMPLETED';
  }
  return 'ACTIVE';
}

export function resolveProjectedDagCompletionStates(params: {
  readonly progressNodesCount: number;
  readonly counts: ForgeDagProgressResponse['counts'];
  readonly singleCoordAwaiting: boolean;
  readonly dagCardState: ChatOrchestrationCardView['state'] | undefined;
  readonly matchedDagRunState: DagRunView['state'] | undefined;
}): {
  readonly canonicalStatus: ForgeDagProgressResponse['canonical']['status'];
  readonly runItemState: DagRunHistoryItem['state'];
} {
  const allVerified =
    params.progressNodesCount > 0 &&
    params.counts.verified === params.progressNodesCount &&
    !params.singleCoordAwaiting;
  const anyInProgress =
    params.counts.running > 0 || params.counts.pending > 0 || params.singleCoordAwaiting;
  const canonicalStatus: ForgeDagProgressResponse['canonical']['status'] = allVerified
    ? 'settled'
    : anyInProgress
      ? 'pending'
      : 'unknown';
  const isAborted = params.dagCardState === 'ABORTED' || params.matchedDagRunState === 'ABORTED';
  return {
    canonicalStatus,
    runItemState: resolveProjectedRunItemState({
      isAborted,
      allVerified,
      anyInProgress,
      dagCardState: params.dagCardState,
    }),
  };
}

export function resolveStreamStatusLabel(
  isRunAborted: boolean,
  isPaused: boolean,
  fallback: string,
): string {
  if (isRunAborted) {
    return 'SHUTDOWN · ABORTED';
  }
  return isPaused ? 'PAUSED' : fallback;
}

export function resolveDagRunMemberAllowSubagents(
  member: DagRunMemberView,
  agentSlots: readonly ComposerAgentSlotSpec[] | undefined,
): boolean | undefined {
  if (agentSlots === undefined || agentSlots.length === 0) {
    return undefined;
  }
  const byRoster = agentSlots.find(
    (slot) => slot.rosterName.trim().toLowerCase() === member.rosterName.trim().toLowerCase(),
  );
  if (byRoster !== undefined) {
    return byRoster.allowSubagents === true;
  }
  if (member.roleKind === 'COORDINATOR') {
    const coord = agentSlots.find((slot) => slot.role === 'COORDINATOR') ?? agentSlots[0];
    return coord?.allowSubagents === true;
  }
  return undefined;
}

/**
 * Resolves the fallback stream entry for `selectedSnapshotId` ONLY when the snapshot
 * is not owned by a different DAG node (by either `DagNodeView.snapshotId` or `entry.nodeId`).
 */
export function resolveIsolatedSelectedSnapshotEntry<
  T extends { readonly nodeId: string | null },
>(params: {
  readonly selectedNodeId: string | null;
  readonly studioSelectedNodeId: string;
  readonly selectedSnapshotId: SnapshotId | null;
  readonly currentStudioNodes: readonly DagNodeView[];
  readonly streamEntries: ReadonlyMap<SnapshotId, T>;
}): T | undefined {
  if (
    params.selectedSnapshotId === null ||
    params.selectedNodeId !== params.studioSelectedNodeId
  ) {
    return undefined;
  }
  const ownedByOtherNode = params.currentStudioNodes.some(
    (node) =>
      node.nodeId !== params.studioSelectedNodeId &&
      node.snapshotId === params.selectedSnapshotId,
  );
  if (ownedByOtherNode) {
    return undefined;
  }
  const entry = params.streamEntries.get(params.selectedSnapshotId);
  if (
    entry !== undefined &&
    entry.nodeId !== null &&
    entry.nodeId !== params.studioSelectedNodeId
  ) {
    return undefined;
  }
  return entry;
}
