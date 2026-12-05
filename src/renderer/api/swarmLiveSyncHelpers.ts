import { parseSwarmRunId, type SnapshotId, type WorkspaceId } from '../../shared/ids';
import type {
  ChatOrchestrationCardView,
  SwarmMemberView,
  SwarmRunView,
  ThreadSummary,
} from '../components/types/uiModels';
import type { GatewayClient } from './gatewayClient';
import { i18n } from '../i18n';
import { swarmRunStateLabelKey } from '../components/common/swarmStateLabels';
import { isSwarmMemberActivelyWorking, isSwarmRunCompletedState } from './swarmLifecycleAuthority';
import type { ConsoleItemMeta, SwarmRun } from './types';

export interface SwarmLiveSyncMember {
  readonly memberId: string;
  readonly rosterName: string;
  readonly role: string;
  readonly objective: string;
  readonly modelId?: string | undefined;
  readonly effect?: string | undefined;
}

export interface SwarmRunLiveSyncController {
  readonly handleRun: (run: SwarmRun, members: readonly SwarmLiveSyncMember[]) => void;
  readonly handleSnapshot: (member: SwarmLiveSyncMember, snapshotId: SnapshotId) => void;
  readonly handleOutcome: (member: SwarmLiveSyncMember) => void;
  readonly handleFinally: (fallbackRunId: string | null) => void;
  readonly getRunId: () => string | null;
}

export interface CreateSwarmRunLiveSyncParams {
  readonly mode: 'dag' | 'swarm';
  readonly expectedDagMemberCount: number;
  readonly refreshRun: (swarmRunId: string) => void;
  readonly onAutoFocusSwarmMember: (memberId: string, snapshotId: SnapshotId) => void;
}

function shouldRefreshOnRunEvent(params: {
  readonly mode: 'dag' | 'swarm';
  readonly expectedDagMemberCount: number;
  readonly memberCount: number;
  readonly refreshedMemberCount: number;
  readonly stateChanged: boolean;
}): boolean {
  if (params.memberCount === 0) {
    return params.stateChanged;
  }
  if (params.stateChanged) {
    return true;
  }
  if (params.memberCount === params.refreshedMemberCount) {
    return false;
  }
  return !(params.mode === 'dag' && params.memberCount < params.expectedDagMemberCount);
}

/**
 * Coordinates live Swarm/DAG server readback across `onRun`, `onSnapshot`, `onOutcome`,
 * and `finally`, and auto-focuses the newly active `WORKING` member in Swarm Studio
 * when the previously viewed member is no longer working.
 */
export function createSwarmRunLiveSyncController(
  params: CreateSwarmRunLiveSyncParams,
): SwarmRunLiveSyncController {
  let swarmRunId: string | null = null;
  let refreshedMemberCount = -1;
  let lastRunState: SwarmRun['state'] | null = null;
  const seenSnapshots = new Set<string>();
  const workingMemberIds = new Set<string>();
  let focusedMemberId: string | null = null;
  let focusedSnapshotId: SnapshotId | null = null;

  const triggerRefresh = (runId: string | null): void => {
    if (runId !== null && runId.length > 0) {
      params.refreshRun(runId);
    }
  };

  return {
    handleRun: (run, members) => {
      swarmRunId = run.swarmRunId;
      const stateChanged = lastRunState !== null && run.state !== lastRunState;
      lastRunState = run.state;
      if (
        !shouldRefreshOnRunEvent({
          mode: params.mode,
          expectedDagMemberCount: params.expectedDagMemberCount,
          memberCount: members.length,
          refreshedMemberCount,
          stateChanged,
        })
      ) {
        return;
      }
      if (members.length > 0) {
        refreshedMemberCount = members.length;
      }
      triggerRefresh(run.swarmRunId);
    },
    handleSnapshot: (member, snapshotId) => {
      workingMemberIds.add(member.memberId);
      const snapshotKey = `${member.memberId}:${snapshotId}`;
      if (!seenSnapshots.has(snapshotKey)) {
        seenSnapshots.add(snapshotKey);
        triggerRefresh(swarmRunId);
      }
      if (params.mode !== 'swarm') {
        return;
      }
      const alreadyFocused =
        focusedMemberId === member.memberId && focusedSnapshotId === snapshotId;
      if (alreadyFocused) {
        return;
      }
      const previousStillWorking =
        focusedMemberId !== null && workingMemberIds.has(focusedMemberId);
      if (focusedMemberId === null || focusedMemberId === member.memberId || !previousStillWorking) {
        focusedMemberId = member.memberId;
        focusedSnapshotId = snapshotId;
        params.onAutoFocusSwarmMember(member.memberId, snapshotId);
      }
    },
    handleOutcome: (member) => {
      workingMemberIds.delete(member.memberId);
      triggerRefresh(swarmRunId);
    },
    handleFinally: (fallbackRunId) => {
      triggerRefresh(swarmRunId ?? fallbackRunId);
    },
    getRunId: () => swarmRunId,
  };
}

function formatSyncMemberModelLabel(member: SwarmLiveSyncMember): string | undefined {
  const modelId = member.modelId?.trim() ?? '';
  if (modelId.length === 0) {
    return undefined;
  }
  const effect = member.effect?.trim() ?? '';
  return effect.length > 0 ? `${modelId} · ${effect}` : modelId;
}

function mapSwarmRunToCardState(runState: SwarmRun['state']): ChatOrchestrationCardView['state'] {
  if (runState === 'SETTLED' || runState === 'CANDIDATE_READY') {
    return 'COMPLETED';
  }
  return runState === 'ABORTED' ? 'ABORTED' : 'ACTIVE';
}

/**
 * Preserves previously recorded `snapshotId`, `status`, and `detail` on existing card agents
 * when `onRun` re-emits an expanded roster during autonomous multi-wave recruitment.
 */
export function mergeNativeCardAgentsOnRun(params: {
  readonly previousCard: ChatOrchestrationCardView | undefined;
  readonly mode: 'dag' | 'swarm';
  readonly run: SwarmRun;
  readonly members: readonly SwarmLiveSyncMember[];
  readonly modelLabel: string;
  readonly effectLabel: string;
}): ChatOrchestrationCardView {
  const previousAgentsById = new Map(
    params.previousCard?.runId === params.run.swarmRunId
      ? params.previousCard.agents.map((agent) => [agent.agentId, agent])
      : [],
  );
  return {
    kind: 'native_run',
    mode: params.mode,
    runId: params.run.swarmRunId,
    goalId: params.run.mode.hybridTarget?.goalId,
    title: params.run.title,
    agentCount: params.members.length,
    topologyLabelKey: params.mode === 'dag' ? 'swarm.liveSync.dagTopology' : 'swarm.liveSync.swarmTopology',
    modelLabel: params.modelLabel,
    effectLabel: params.effectLabel,
    state: mapSwarmRunToCardState(params.run.state),
    agents: params.members.map((member) => {
      const existing = previousAgentsById.get(member.memberId);
      const memberModelLabel = formatSyncMemberModelLabel(member) ?? existing?.modelLabel;
      if (existing !== undefined) {
        return {
          ...existing,
          handle: member.rosterName,
          roleBadge: member.role,
          objective: member.objective,
          ...(memberModelLabel !== undefined ? { modelLabel: memberModelLabel } : {}),
        };
      }
      return {
        agentId: member.memberId,
        handle: member.rosterName,
        roleBadge: member.role,
        stageLabel: 'Swarm',
        objective: member.objective,
        status: 'WAITING',
        ...(memberModelLabel !== undefined ? { modelLabel: memberModelLabel } : {}),
      };
    }),
  };
}

function deriveCardStateFromAgents(
  agents: readonly ChatOrchestrationCardView['agents'][number][],
  previousState: ChatOrchestrationCardView['state'],
  autonomousCoordinator: boolean,
): ChatOrchestrationCardView['state'] {
  if (agents.some((agent) => agent.status === 'WAITING' || agent.status === 'ACTIVE')) {
    return 'ACTIVE';
  }
  if (agents.some((agent) => agent.status === 'UNKNOWN')) {
    return 'UNKNOWN';
  }
  if (agents.some((agent) => agent.status === 'FAILED')) {
    return 'FAILED';
  }
  return autonomousCoordinator && previousState === 'ACTIVE' ? 'ACTIVE' : 'COMPLETED';
}

export function applyMemberOutcomeToNativeCard(params: {
  readonly card: ChatOrchestrationCardView;
  readonly memberId: string;
  readonly status: 'DONE' | 'FAILED' | 'UNKNOWN';
  readonly detail: string | undefined;
  readonly autonomousCoordinator: boolean;
}): ChatOrchestrationCardView {
  const agents = params.card.agents.map((agent) =>
    agent.agentId === params.memberId
      ? { ...agent, status: params.status, detail: params.detail }
      : agent,
  );
  return {
    ...params.card,
    agents,
    state: deriveCardStateFromAgents(agents, params.card.state, params.autonomousCoordinator),
  };
}

/**
 * Applies the driver's terminal disposition to the live native card. Decision/hold always
 * overrides; `DELIVERED` only promotes a still-`ACTIVE` card (never resurrects a terminal one).
 */
export function finalizeAutonomousNativeCard(
  card: ChatOrchestrationCardView | undefined,
  disposition: 'DELIVERED' | 'NEEDS_USER_DECISION' | 'HOLD_UNRESOLVED',
): ChatOrchestrationCardView | undefined {
  if (card === undefined) {
    return undefined;
  }
  if (disposition === 'NEEDS_USER_DECISION') {
    return { ...card, state: 'NEEDS_DECISION' };
  }
  if (disposition === 'HOLD_UNRESOLVED') {
    return { ...card, state: 'HOLD' };
  }
  return card.state === 'ACTIVE' ? { ...card, state: 'COMPLETED' } : undefined;
}

export function selectSwarmRunStateAfterRefresh(params: {
  readonly previous: SwarmRunView | null;
  readonly incoming: SwarmRunView;
  readonly selectAsActiveRun: boolean;
  readonly mergeMonotonic: (existing: SwarmRunView | undefined, next: SwarmRunView) => SwarmRunView;
}): SwarmRunView | null {
  const { previous, incoming, selectAsActiveRun, mergeMonotonic } = params;
  if (previous === null || previous.swarmRunId === incoming.swarmRunId || selectAsActiveRun) {
    return mergeMonotonic(previous ?? undefined, incoming);
  }
  return previous;
}

export interface SwarmFocusedSelection {
  readonly memberId: string;
  readonly syncedSelectedName: string | null;
  readonly syncedRunId: string | null;
}

export function resolveSwarmActiveMember(params: {
  readonly members: readonly SwarmMemberView[] | undefined;
  readonly focusedSelection: SwarmFocusedSelection | null;
  readonly selectedMemberName: string | null;
  readonly currentRunId: string | null;
}): SwarmMemberView | null {
  const { members, focusedSelection, selectedMemberName, currentRunId } = params;
  if (members === undefined || members.length === 0) {
    return null;
  }
  const effectiveFocusedId =
    focusedSelection !== null &&
    focusedSelection.syncedSelectedName === selectedMemberName &&
    focusedSelection.syncedRunId === currentRunId
      ? focusedSelection.memberId
      : null;
  return (
    (effectiveFocusedId !== null
      ? members.find((m) => m.memberId === effectiveFocusedId)
      : undefined) ??
    (selectedMemberName !== null
      ? members.find((m) => m.rosterName === selectedMemberName)
      : undefined) ??
    members.find((m) => m.memberState === 'WORKING' || m.memberState === 'WAKE_QUEUED') ??
    members.at(0) ??
    null
  );
}

export interface HeaderStudioToggleVisibility {
  readonly showDagToggle: boolean;
  readonly showSwarmToggle: boolean;
}

/**
 * Ensures Native Swarm Studio / Swarm threads do not display the unrelated `DAG 전용 화면` button
 * and DAG Studio / DAG threads do not display the unrelated `Swarm 전용 화면` button, while keeping
 * both toggles available on neutral empty/chat views.
 */
export function resolveHeaderStudioToggleVisibility(params: {
  readonly centerView: string;
  readonly dagStudioOpen: boolean;
  readonly swarmStudioOpen: boolean;
  readonly activeThreadExecutionMode?: 'dag' | 'swarm' | null | undefined;
  readonly activeDraftExecutionMode?: 'dag' | 'swarm' | null | undefined;
  readonly hasActiveDagContext: boolean;
  readonly hasActiveNativeSwarmContext: boolean;
}): HeaderStudioToggleVisibility {
  if (params.centerView !== 'empty' && params.centerView !== 'thread') {
    return { showDagToggle: false, showSwarmToggle: false };
  }
  const threadMode = params.activeThreadExecutionMode ?? params.activeDraftExecutionMode ?? null;
  if (
    (params.swarmStudioOpen && params.hasActiveNativeSwarmContext) ||
    threadMode === 'swarm'
  ) {
    return { showDagToggle: false, showSwarmToggle: true };
  }
  if (
    (params.dagStudioOpen && params.hasActiveDagContext) ||
    threadMode === 'dag'
  ) {
    return { showDagToggle: true, showSwarmToggle: false };
  }
  return { showDagToggle: true, showSwarmToggle: true };
}

export function retireReplacedSwarmRun(params: {
  readonly replacedRunId: string;
  readonly workspaceId: WorkspaceId;
  readonly resolvedTitle: string;
  readonly parentThreadId: string | null | undefined;
  readonly mode: 'dag' | 'swarm';
  readonly nowMs: number;
  readonly client: GatewayClient;
  readonly consoleItemMetaByKey: Map<string, ConsoleItemMeta>;
  readonly dismissedSwarmRunIds: Set<string>;
  readonly dismissedThreadIds: Set<string>;
  readonly setThreadsByWorkspace: (
    updater: (prev: ReadonlyMap<string, readonly ThreadSummary[]>) => Map<string, readonly ThreadSummary[]>,
  ) => void;
  readonly setSwarmHistory: (updater: (prev: readonly SwarmRunView[]) => readonly SwarmRunView[]) => void;
  readonly setSwarmRun: (updater: (curr: SwarmRunView | null) => SwarmRunView | null) => void;
}): void {
  const {
    replacedRunId,
    workspaceId,
    resolvedTitle,
    parentThreadId,
    mode,
    nowMs,
    client,
    consoleItemMetaByKey,
    dismissedSwarmRunIds,
    dismissedThreadIds,
  } = params;
  const oldExecThreadId = `exec-${replacedRunId}`;
  const oldSwarmMeta = consoleItemMetaByKey.get(`swarm:${replacedRunId}`);
  const oldExecMeta = consoleItemMetaByKey.get(`thread:${oldExecThreadId}`);
  dismissedSwarmRunIds.add(replacedRunId);
  dismissedThreadIds.add(oldExecThreadId);
  consoleItemMetaByKey.set(`swarm:${replacedRunId}`, {
    itemKind: 'swarm',
    itemId: replacedRunId,
    workspaceId,
    customTitle: oldSwarmMeta?.customTitle ?? resolvedTitle,
    isFavorite: oldSwarmMeta?.isFavorite ?? false,
    isDeleted: true,
    updatedAtMs: nowMs,
    parent_item_id: oldSwarmMeta?.parent_item_id ?? parentThreadId ?? null,
    execution_mode: mode,
  });
  consoleItemMetaByKey.set(`thread:${oldExecThreadId}`, {
    itemKind: 'thread',
    itemId: oldExecThreadId,
    workspaceId,
    customTitle: oldExecMeta?.customTitle ?? resolvedTitle,
    isFavorite: oldExecMeta?.isFavorite ?? false,
    isDeleted: true,
    updatedAtMs: nowMs,
    parent_item_id: oldExecMeta?.parent_item_id ?? parentThreadId ?? null,
    execution_mode: mode,
  });
  if (typeof client.upsertConsoleItemMetadata === 'function') {
    void client
      .upsertConsoleItemMetadata({
        itemKind: 'swarm',
        itemId: replacedRunId,
        workspaceId,
        isDeleted: true,
        execution_mode: mode,
      })
      .catch(() => undefined);
    void client
      .upsertConsoleItemMetadata({
        itemKind: 'thread',
        itemId: oldExecThreadId,
        workspaceId,
        isDeleted: true,
        execution_mode: mode,
      })
      .catch(() => undefined);
  }
  try {
    const parsedReplacedRunId = parseSwarmRunId(replacedRunId);
    if (typeof client.abortSwarmRun === 'function') {
      void client.abortSwarmRun(workspaceId, parsedReplacedRunId).catch(() => undefined);
    }
  } catch {
    // Non-UUID placeholder run IDs do not require server abort
  }
  params.setThreadsByWorkspace((prev) => {
    const next = new Map(prev);
    for (const [wsId, list] of next.entries()) {
      next.set(wsId, list.filter((t) => t.id !== oldExecThreadId && t.swarmRunId !== replacedRunId));
    }
    return next;
  });
  params.setSwarmHistory((prev) => prev.filter((item) => item.swarmRunId !== replacedRunId));
  params.setSwarmRun((curr) => (curr?.swarmRunId === replacedRunId ? null : curr));
}

export function formatSwarmRunStatusBadge(
  state: SwarmRunView['state'],
  isPaused: boolean,
): { readonly label: string; readonly cls: string } {
  if (isPaused) {
    return { label: i18n.t('swarm.state.paused'), cls: 'bg-[var(--warning-soft)] text-[var(--warning)]' };
  }
  const label = i18n.t(swarmRunStateLabelKey(state));
  if (state === 'ABORTED') {
    return { label, cls: 'bg-[var(--error-soft)] text-[var(--error)]' };
  }
  if (isSwarmRunCompletedState(state)) {
    return { label, cls: 'bg-[var(--success-soft)] text-[var(--success)]' };
  }
  return { label, cls: 'bg-[var(--link-soft)] text-[var(--link)]' };
}

/**
 * Ensures completed (`SETTLED` / `CANDIDATE_READY`) or `ABORTED` runs never render
 * leftover unconsumed `WAKE_QUEUED` or stale `WORKING` indicators in UI rosters or graphs.
 */
export function normalizeSwarmRunViewForDisplay(swarm: SwarmRunView): SwarmRunView {
  const isCompleted = isSwarmRunCompletedState(swarm.state);
  const isAborted = swarm.state === 'ABORTED';
  if (!isCompleted && !isAborted) {
    return swarm;
  }
  const hasStaleActive = swarm.members.some((member) =>
    isSwarmMemberActivelyWorking(member.memberState),
  );
  if (!hasStaleActive) {
    return swarm;
  }
  const targetIdleState: SwarmMemberView['memberState'] = isAborted ? 'STOPPED' : 'WAITING';
  const members = swarm.members.map((member) =>
    isSwarmMemberActivelyWorking(member.memberState)
      ? {
          ...member,
          memberState: targetIdleState,
          activeSnapshotId: null,
          inflightTargetSeq: member.committedSeenSeq,
        }
      : member,
  );
  return { ...swarm, members };
}


