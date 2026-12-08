import { parseDagRunId, type SnapshotId, type WorkspaceId } from '../../shared/ids';
import type {
  ChatOrchestrationCardView,
  DagRunMemberView,
  DagRunView,
  ThreadSummary,
} from '../components/types/uiModels';
import type { GatewayClient } from './gatewayClient';
import { i18n } from '../i18n';
import { dagRunStateLabelKey } from '../components/common/dagRunStateLabels';
import { isDagRunCompletedState, isDagRunMemberActivelyWorking } from './dagRunLifecycleAuthority';
import type { ConsoleItemMeta, DagRun } from './types';

export interface DagRunLiveSyncMember {
  readonly memberId: string;
  readonly rosterName: string;
  readonly role: string;
  readonly objective: string;
  readonly modelId?: string | undefined;
  readonly effect?: string | undefined;
}

export interface DagRunLiveSyncController {
  readonly handleRun: (run: DagRun, members: readonly DagRunLiveSyncMember[]) => void;
  readonly handleSnapshot: (member: DagRunLiveSyncMember, snapshotId: SnapshotId) => void;
  readonly handleOutcome: (member: DagRunLiveSyncMember) => void;
  readonly handleFinally: (fallbackRunId: string | null) => void;
  readonly getRunId: () => string | null;
}

export interface CreateDagRunLiveSyncParams {
  readonly expectedDagMemberCount: number;
  readonly refreshRun: (dagRunId: string) => void;
  readonly onAutoFocusDagMember?: ((memberId: string, snapshotId: SnapshotId) => void) | undefined;
}

function shouldRefreshOnRunEvent(params: {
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
  return params.memberCount >= params.expectedDagMemberCount;
}

/**
 * Coordinates live DAG-run server readback across `onRun`, `onSnapshot`, `onOutcome`,
 * and `finally`.
 */
export function createDagRunLiveSyncController(
  params: CreateDagRunLiveSyncParams,
): DagRunLiveSyncController {
  let dagRunId: string | null = null;
  let refreshedMemberCount = -1;
  let lastRunState: DagRun['state'] | null = null;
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
      dagRunId = run.dagRunId;
      const stateChanged = lastRunState !== null && run.state !== lastRunState;
      lastRunState = run.state;
      if (
        !shouldRefreshOnRunEvent({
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
      triggerRefresh(run.dagRunId);
    },
    handleSnapshot: (member, snapshotId) => {
      workingMemberIds.add(member.memberId);
      const snapshotKey = `${member.memberId}:${snapshotId}`;
      if (!seenSnapshots.has(snapshotKey)) {
        seenSnapshots.add(snapshotKey);
        triggerRefresh(dagRunId);
      }
      if (params.onAutoFocusDagMember === undefined) {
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
        params.onAutoFocusDagMember(member.memberId, snapshotId);
      }
    },
    handleOutcome: (member) => {
      workingMemberIds.delete(member.memberId);
      triggerRefresh(dagRunId);
    },
    handleFinally: (fallbackRunId) => {
      triggerRefresh(dagRunId ?? fallbackRunId);
    },
    getRunId: () => dagRunId,
  };
}

function formatSyncMemberModelLabel(member: DagRunLiveSyncMember): string | undefined {
  const modelId = member.modelId?.trim() ?? '';
  if (modelId.length === 0) {
    return undefined;
  }
  const effect = member.effect?.trim() ?? '';
  return effect.length > 0 ? `${modelId} · ${effect}` : modelId;
}

function mapDagRunToCardState(runState: DagRun['state']): ChatOrchestrationCardView['state'] {
  if (runState === 'SETTLED' || runState === 'CANDIDATE_READY') {
    return 'COMPLETED';
  }
  if (runState === 'HUMAN_REVIEW') {
    return 'NEEDS_DECISION';
  }
  return runState === 'ABORTED' ? 'ABORTED' : 'ACTIVE';
}

/**
 * Preserves previously recorded `snapshotId`, `status`, and `detail` on existing card agents
 * when `onRun` re-emits an expanded roster during autonomous multi-wave recruitment.
 */
export function mergeNativeCardAgentsOnRun(params: {
  readonly previousCard: ChatOrchestrationCardView | undefined;
  readonly run: DagRun;
  readonly members: readonly DagRunLiveSyncMember[];
  readonly modelLabel: string;
  readonly effectLabel: string;
  readonly goalId?: string | undefined;
}): ChatOrchestrationCardView {
  const previousAgentsById = new Map(
    params.previousCard?.runId === params.run.dagRunId
      ? params.previousCard.agents.map((agent) => [agent.agentId, agent])
      : [],
  );
  return {
    kind: 'native_run',
    mode: 'dag',
    runId: params.run.dagRunId,
    ...(params.goalId !== undefined ? { goalId: params.goalId } : {}),
    title: params.run.title,
    agentCount: params.members.length,
    topologyLabelKey: 'dag.liveSync.dagTopology',
    modelLabel: params.modelLabel,
    effectLabel: params.effectLabel,
    state: mapDagRunToCardState(params.run.state),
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
        stageLabel: 'DAG',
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

export function selectDagRunStateAfterRefresh(params: {
  readonly previous: DagRunView | null;
  readonly incoming: DagRunView;
  readonly selectAsActiveRun: boolean;
  readonly mergeMonotonic: (existing: DagRunView | undefined, next: DagRunView) => DagRunView;
}): DagRunView | null {
  const { previous, incoming, selectAsActiveRun, mergeMonotonic } = params;
  if (previous === null || previous.dagRunId === incoming.dagRunId || selectAsActiveRun) {
    return mergeMonotonic(previous ?? undefined, incoming);
  }
  return previous;
}

export interface DagRunFocusedSelection {
  readonly memberId: string;
  readonly syncedSelectedName: string | null;
  readonly syncedRunId: string | null;
}

export function resolveDagRunActiveMember(params: {
  readonly members: readonly DagRunMemberView[] | undefined;
  readonly focusedSelection: DagRunFocusedSelection | null;
  readonly selectedMemberName: string | null;
  readonly currentRunId: string | null;
}): DagRunMemberView | null {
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
}

export function resolveHeaderStudioToggleVisibility(params: {
  readonly centerView: string;
}): HeaderStudioToggleVisibility {
  return {
    showDagToggle: params.centerView === 'empty' || params.centerView === 'thread',
  };
}

export function retireReplacedDagRun(params: {
  readonly replacedRunId: string;
  readonly workspaceId: WorkspaceId;
  readonly resolvedTitle: string;
  readonly parentThreadId: string | null | undefined;
  readonly nowMs: number;
  readonly client: GatewayClient;
  readonly consoleItemMetaByKey: Map<string, ConsoleItemMeta>;
  readonly dismissedDagRunIds: Set<string>;
  readonly dismissedThreadIds: Set<string>;
  readonly setThreadsByWorkspace: (
    updater: (prev: ReadonlyMap<string, readonly ThreadSummary[]>) => Map<string, readonly ThreadSummary[]>,
  ) => void;
  readonly setDagRunHistory: (updater: (prev: readonly DagRunView[]) => readonly DagRunView[]) => void;
  readonly setDagRun: (updater: (curr: DagRunView | null) => DagRunView | null) => void;
}): void {
  const {
    replacedRunId,
    workspaceId,
    resolvedTitle,
    parentThreadId,
    nowMs,
    client,
    consoleItemMetaByKey,
    dismissedDagRunIds,
    dismissedThreadIds,
  } = params;
  const oldExecThreadId = `exec-${replacedRunId}`;
  const oldDagMeta = consoleItemMetaByKey.get(`dag:${replacedRunId}`);
  const oldExecMeta = consoleItemMetaByKey.get(`thread:${oldExecThreadId}`);
  dismissedDagRunIds.add(replacedRunId);
  dismissedThreadIds.add(oldExecThreadId);
  consoleItemMetaByKey.set(`dag:${replacedRunId}`, {
    itemKind: 'dag',
    itemId: replacedRunId,
    workspaceId,
    customTitle: oldDagMeta?.customTitle ?? resolvedTitle,
    isFavorite: oldDagMeta?.isFavorite ?? false,
    isDeleted: true,
    updatedAtMs: nowMs,
    parent_item_id: oldDagMeta?.parent_item_id ?? parentThreadId ?? null,
    execution_mode: 'dag',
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
    execution_mode: 'dag',
  });
  if (typeof client.upsertConsoleItemMetadata === 'function') {
    void client
      .upsertConsoleItemMetadata({
        itemKind: 'dag',
        itemId: replacedRunId,
        workspaceId,
        isDeleted: true,
        execution_mode: 'dag',
      })
      .catch(() => undefined);
    void client
      .upsertConsoleItemMetadata({
        itemKind: 'thread',
        itemId: oldExecThreadId,
        workspaceId,
        isDeleted: true,
        execution_mode: 'dag',
      })
      .catch(() => undefined);
  }
  try {
    const parsedReplacedRunId = parseDagRunId(replacedRunId);
    if (typeof client.abortDagRun === 'function') {
      void client.abortDagRun(workspaceId, parsedReplacedRunId).catch(() => undefined);
    }
  } catch {
    // Non-UUID placeholder run IDs do not require server abort
  }
  params.setThreadsByWorkspace((prev) => {
    const next = new Map(prev);
    for (const [wsId, list] of next.entries()) {
      next.set(wsId, list.filter((t) => t.id !== oldExecThreadId && t.dagRunId !== replacedRunId));
    }
    return next;
  });
  params.setDagRunHistory((prev) => prev.filter((item) => item.dagRunId !== replacedRunId));
  params.setDagRun((curr) => (curr?.dagRunId === replacedRunId ? null : curr));
}

export function formatDagRunStatusBadge(
  state: DagRunView['state'],
  isPaused: boolean,
): { readonly label: string; readonly cls: string } {
  if (state === 'HUMAN_REVIEW') {
    return {
      label: i18n.t(dagRunStateLabelKey(state)),
      cls: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    };
  }
  if (isPaused) {
    return { label: i18n.t('dag.state.paused'), cls: 'bg-[var(--warning-soft)] text-[var(--warning)]' };
  }
  const label = i18n.t(dagRunStateLabelKey(state));
  if (state === 'ABORTED') {
    return { label, cls: 'bg-[var(--error-soft)] text-[var(--error)]' };
  }
  if (isDagRunCompletedState(state)) {
    return { label, cls: 'bg-[var(--success-soft)] text-[var(--success)]' };
  }
  return { label, cls: 'bg-[var(--link-soft)] text-[var(--link)]' };
}

/**
 * Ensures completed (`SETTLED` / `CANDIDATE_READY`) or `ABORTED` runs never render
 * leftover unconsumed `WAKE_QUEUED` or stale `WORKING` indicators in UI rosters or graphs.
 */
export function normalizeDagRunViewForDisplay(dagRun: DagRunView): DagRunView {
  const isCompleted = isDagRunCompletedState(dagRun.state);
  const isAborted = dagRun.state === 'ABORTED';
  if (!isCompleted && !isAborted) {
    return dagRun;
  }
  const hasStaleActive = dagRun.members.some((member) =>
    isDagRunMemberActivelyWorking(member.memberState),
  );
  if (!hasStaleActive) {
    return dagRun;
  }
  const targetIdleState: DagRunMemberView['memberState'] = isAborted ? 'STOPPED' : 'WAITING';
  const members = dagRun.members.map((member) =>
    isDagRunMemberActivelyWorking(member.memberState)
      ? {
          ...member,
          memberState: targetIdleState,
          activeSnapshotId: null,
          inflightTargetSeq: member.committedSeenSeq,
        }
      : member,
  );
  return { ...dagRun, members };
}
