import type {
  ChatOrchestrationCardView,
  ChatTurnMessageView,
  SwarmMemberStateValue,
  SwarmRoleKindValue,
  SwarmRunStateValue,
  ThreadSummary,
} from '../components/types/uiModels';
import type { SwarmDriverStatus, SwarmTerminalDisposition } from './types';

/**
 * Single display authority for Swarm/DAG run lifecycle. Every surface (sidebar row,
 * plan-history badge, hydrated thread card, inline footer) derives its honest state from
 * here so an unsettled `ACTIVE` run can never render a green completion anywhere.
 */
export type SwarmLifecycleState =
  | 'running'
  | 'completed'
  | 'needs_decision'
  | 'incomplete'
  | 'terminated';

/** Structural member shape shared by the Gateway wire model and the renderer view model. */
export interface SwarmLifecycleMember {
  readonly rosterName: string;
  readonly roleKind: SwarmRoleKindValue;
  readonly memberState: SwarmMemberStateValue;
  readonly turnsUsed: number;
}

/** Structural board-message shape shared by the Gateway wire model and the renderer view model. */
export interface SwarmLifecycleBoardMessage {
  readonly sequence: number;
  readonly authorRosterName: string;
  readonly body: string;
}

export interface SwarmLifecycleInput {
  readonly state: SwarmRunStateValue;
  readonly members: readonly SwarmLifecycleMember[];
  readonly messages?: readonly SwarmLifecycleBoardMessage[] | undefined;
  /** Locally paused by the operator; reported as terminated until resumed. */
  readonly paused?: boolean | undefined;
  /** Backend Autonomous Swarm Driver status (`RUNNING` | `PAUSED` | `IDLE`). */
  readonly driverStatus?: SwarmDriverStatus | undefined;
  /** Authoritative backend terminal disposition when reported on inspection. */
  readonly terminalDisposition?: SwarmTerminalDisposition | null | undefined;
  /** A member failed irrecoverably (wave projection); reported as terminated. */
  readonly hasFailedMember?: boolean | undefined;
}

export function isSwarmRunCompletedState(state: SwarmRunStateValue): boolean {
  return state === 'SETTLED' || state === 'CANDIDATE_READY';
}

export function isSwarmMemberActivelyWorking(memberState: SwarmMemberStateValue): boolean {
  return memberState === 'WORKING' || memberState === 'WAKE_QUEUED';
}

/** Classifies a run (wire or view) into the honest display lifecycle state. */
export function classifySwarmRunLifecycle(input: SwarmLifecycleInput): SwarmLifecycleState {
  if (isSwarmRunCompletedState(input.state)) {
    return 'completed';
  }
  if (input.state === 'ABORTED' || input.paused === true || input.driverStatus === 'PAUSED') {
    return 'terminated';
  }
  const isBusy =
    input.state === 'CONVERGING' ||
    input.driverStatus === 'RUNNING' ||
    input.members.length === 0 ||
    input.members.some((m) => isSwarmMemberActivelyWorking(m.memberState));
  if (isBusy) {
    return 'running';
  }
  if (input.hasFailedMember === true) {
    return 'terminated';
  }
  if (input.terminalDisposition === 'NEEDS_USER_DECISION') {
    return 'needs_decision';
  }
  if (input.terminalDisposition === 'HOLD_UNRESOLVED') {
    return 'incomplete';
  }
  if (!input.members.some((m) => m.turnsUsed > 0) && input.terminalDisposition == null) {
    // Admitted but no member has taken a turn yet: still starting, not on hold.
    return 'running';
  }
  return 'incomplete';
}

const THREAD_STATUS_BY_LIFECYCLE = {
  running: 'running',
  completed: 'completed',
  needs_decision: 'needs_decision',
  incomplete: 'incomplete',
  terminated: 'partial',
} as const satisfies Record<SwarmLifecycleState, NonNullable<ThreadSummary['status']>>;

export function swarmLifecycleToThreadStatus(
  state: SwarmLifecycleState,
): NonNullable<ThreadSummary['status']> {
  return THREAD_STATUS_BY_LIFECYCLE[state];
}

const CARD_STATE_BY_LIFECYCLE = {
  running: 'ACTIVE',
  completed: 'COMPLETED',
  needs_decision: 'NEEDS_DECISION',
  incomplete: 'HOLD',
  terminated: 'ABORTED',
} as const satisfies Record<SwarmLifecycleState, ChatOrchestrationCardView['state']>;

export function swarmLifecycleToCardState(
  state: SwarmLifecycleState,
): ChatOrchestrationCardView['state'] {
  return CARD_STATE_BY_LIFECYCLE[state];
}

const LIFECYCLE_BY_TERMINAL_CARD_STATE = {
  COMPLETED: 'completed',
  NEEDS_DECISION: 'needs_decision',
  HOLD: 'incomplete',
  ABORTED: 'terminated',
  FAILED: 'terminated',
  UNKNOWN: 'terminated',
} as const satisfies Record<
  Exclude<ChatOrchestrationCardView['state'], 'ACTIVE'>,
  SwarmLifecycleState
>;

const LIFECYCLE_BY_THREAD_STATUS = {
  running: 'running',
  completed: 'completed',
  needs_decision: 'needs_decision',
  incomplete: 'incomplete',
  partial: 'terminated',
  unavailable: 'terminated',
} as const satisfies Record<NonNullable<ThreadSummary['status']>, SwarmLifecycleState>;

export function threadStatusToSwarmLifecycle(
  status: NonNullable<ThreadSummary['status']>,
): SwarmLifecycleState {
  return LIFECYCLE_BY_THREAD_STATUS[status];
}

/** Local execution draft facts the lifecycle authority needs (structural, view-agnostic). */
export interface SwarmDraftLifecycleHint {
  readonly awaitingReply?: boolean | undefined;
  readonly swarmRunId?: string | null | undefined;
  readonly messages?: readonly ChatTurnMessageView[] | undefined;
}

function findLatestTerminalCardLifecycle(
  messages: readonly ChatTurnMessageView[] | undefined,
): SwarmLifecycleState | undefined {
  const card = messages?.findLast((msg) => msg.orchestrationCard !== undefined)?.orchestrationCard;
  return card === undefined || card.state === 'ACTIVE'
    ? undefined
    : LIFECYCLE_BY_TERMINAL_CARD_STATE[card.state];
}

/**
 * Classifies a local execution draft. A terminal live card wins unless it claims completion
 * while the server run (`serverState`) is still unsettled/terminated; a draft whose run is
 * unknown to the server snapshot is reported `incomplete`, never `completed`.
 */
export function classifyDraftExecutionLifecycle(
  draft: SwarmDraftLifecycleHint,
  serverState: SwarmLifecycleState | undefined,
): SwarmLifecycleState {
  if (draft.awaitingReply === true) {
    return 'running';
  }
  const cardLifecycle = findLatestTerminalCardLifecycle(draft.messages);
  if (cardLifecycle !== undefined && cardLifecycle !== 'completed') {
    return cardLifecycle;
  }
  if (cardLifecycle === 'completed') {
    return serverState === undefined || serverState === 'running' ? 'completed' : serverState;
  }
  if (serverState !== undefined) {
    return serverState;
  }
  const hasFailure = draft.messages?.some(
    (msg) => msg.executionStatus === 'failed' || msg.executionStatus === 'unavailable',
  );
  return hasFailure !== true && draft.swarmRunId != null ? 'incomplete' : 'terminated';
}

/**
 * Sidebar row status for a local draft. Chat drafts only surface `running`; execution drafts
 * reconcile their live card against the server-derived workspace thread status.
 */
export function classifyDraftThreadStatus(
  draft: SwarmDraftLifecycleHint & { readonly executionMode?: 'dag' | 'swarm' | undefined },
  serverThreadStatus: ThreadSummary['status'],
): ThreadSummary['status'] {
  if (draft.awaitingReply === true) {
    return 'running';
  }
  if (draft.executionMode === undefined) {
    return undefined;
  }
  const serverState =
    serverThreadStatus === undefined ? undefined : threadStatusToSwarmLifecycle(serverThreadStatus);
  return swarmLifecycleToThreadStatus(classifyDraftExecutionLifecycle(draft, serverState));
}
