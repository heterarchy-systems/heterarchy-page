import type {
  ChatOrchestrationCardView,
  ChatTurnMessageView,
  DagRunMemberStateValue,
  DagRunRoleKindValue,
  DagRunStateValue,
  ThreadSummary,
} from '../components/types/uiModels';
import type { DagRunDriverStatus, DagRunTerminalDisposition } from './types';

/**
 * Single display authority for DAG run lifecycle. Every surface (sidebar row,
 * plan-history badge, hydrated thread card, inline footer) derives its honest state from
 * here so an unsettled `ACTIVE` run can never render a green completion anywhere.
 */
export type DagRunLifecycleState =
  | 'running'
  | 'completed'
  | 'needs_decision'
  | 'incomplete'
  | 'terminated';

/** Structural member shape shared by the Gateway wire model and the renderer view model. */
export interface DagRunLifecycleMember {
  readonly rosterName: string;
  readonly roleKind: DagRunRoleKindValue;
  readonly memberState: DagRunMemberStateValue;
  readonly turnsUsed: number;
}

/** Structural event shape shared by the Gateway wire model and the renderer view model. */
export interface DagRunLifecycleEvent {
  readonly seq: number;
  readonly authorName: string;
  readonly body: string;
}

export interface DagRunLifecycleInput {
  readonly state: DagRunStateValue;
  readonly members: readonly DagRunLifecycleMember[];
  readonly events?: readonly DagRunLifecycleEvent[] | undefined;
  /** Locally paused by the operator; reported as terminated until resumed. */
  readonly paused?: boolean | undefined;
  /** Backend Autonomous DAG Run Driver status (`RUNNING` | `PAUSED` | `IDLE`). */
  readonly driverStatus?: DagRunDriverStatus | undefined;
  /** Authoritative backend terminal disposition when reported on inspection. */
  readonly terminalDisposition?: DagRunTerminalDisposition | null | undefined;
  /** A member failed irrecoverably (wave projection); reported as terminated. */
  readonly hasFailedMember?: boolean | undefined;
}

export function isDagRunCompletedState(state: DagRunStateValue): boolean {
  return state === 'SETTLED' || state === 'CANDIDATE_READY';
}

export function isDagRunMemberActivelyWorking(memberState: DagRunMemberStateValue): boolean {
  return memberState === 'WORKING' || memberState === 'WAKE_QUEUED';
}

/** Classifies a run (wire or view) into the honest display lifecycle state. */
export function classifyDagRunLifecycle(input: DagRunLifecycleInput): DagRunLifecycleState {
  if (isDagRunCompletedState(input.state)) {
    return 'completed';
  }
  if (input.state === 'HUMAN_REVIEW') {
    return 'needs_decision';
  }
  if (input.state === 'ABORTED' || input.paused === true || input.driverStatus === 'PAUSED') {
    return 'terminated';
  }
  const isBusy =
    input.state === 'CONVERGING' ||
    input.state === 'REPLAN_REQUESTED' ||
    input.driverStatus === 'RUNNING' ||
    input.members.length === 0 ||
    input.members.some((m) => isDagRunMemberActivelyWorking(m.memberState));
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
} as const satisfies Record<DagRunLifecycleState, NonNullable<ThreadSummary['status']>>;

export function dagRunLifecycleToThreadStatus(
  state: DagRunLifecycleState,
): NonNullable<ThreadSummary['status']> {
  return THREAD_STATUS_BY_LIFECYCLE[state];
}

const CARD_STATE_BY_LIFECYCLE = {
  running: 'ACTIVE',
  completed: 'COMPLETED',
  needs_decision: 'NEEDS_DECISION',
  incomplete: 'HOLD',
  terminated: 'ABORTED',
} as const satisfies Record<DagRunLifecycleState, ChatOrchestrationCardView['state']>;

export function dagRunLifecycleToCardState(
  state: DagRunLifecycleState,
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
  DagRunLifecycleState
>;

const LIFECYCLE_BY_THREAD_STATUS = {
  running: 'running',
  completed: 'completed',
  needs_decision: 'needs_decision',
  incomplete: 'incomplete',
  partial: 'terminated',
  unavailable: 'terminated',
} as const satisfies Record<NonNullable<ThreadSummary['status']>, DagRunLifecycleState>;

export function threadStatusToDagRunLifecycle(
  status: NonNullable<ThreadSummary['status']>,
): DagRunLifecycleState {
  return LIFECYCLE_BY_THREAD_STATUS[status];
}

/** Local execution draft facts the lifecycle authority needs (structural, view-agnostic). */
export interface DagRunDraftLifecycleHint {
  readonly awaitingReply?: boolean | undefined;
  readonly dagRunId?: string | null | undefined;
  readonly messages?: readonly ChatTurnMessageView[] | undefined;
}

function findLatestTerminalCardLifecycle(
  messages: readonly ChatTurnMessageView[] | undefined,
): DagRunLifecycleState | undefined {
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
  draft: DagRunDraftLifecycleHint,
  serverState: DagRunLifecycleState | undefined,
): DagRunLifecycleState {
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
  return hasFailure !== true && draft.dagRunId != null ? 'incomplete' : 'terminated';
}

/**
 * Sidebar row status for a local draft. Chat drafts only surface `running`; execution drafts
 * reconcile their live card against the server-derived workspace thread status.
 */
export function classifyDraftThreadStatus(
  draft: DagRunDraftLifecycleHint & { readonly executionMode?: 'dag' | undefined },
  serverThreadStatus: ThreadSummary['status'],
): ThreadSummary['status'] {
  if (draft.awaitingReply === true) {
    return 'running';
  }
  if (draft.executionMode === undefined) {
    return undefined;
  }
  const serverState =
    serverThreadStatus === undefined ? undefined : threadStatusToDagRunLifecycle(serverThreadStatus);
  return dagRunLifecycleToThreadStatus(classifyDraftExecutionLifecycle(draft, serverState));
}
