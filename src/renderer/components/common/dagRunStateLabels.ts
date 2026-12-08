import type { DagRunMemberView, DagRunView, ThreadInlineProgress } from '../types/uiModels';

/** Member state plus the display-only states derived for finished runs and empty graph seats. */
export type DagRunDisplayState = DagRunMemberView['memberState'] | 'COMPLETED' | 'STANDBY';

const MEMBER_STATE_LABEL_KEYS = {
  WORKING: 'dag.state.working',
  WAKE_QUEUED: 'dag.state.wakeQueued',
  WAITING: 'dag.state.waiting',
  SUSPENDED_QUOTA: 'dag.state.suspendedQuota',
  STOPPED: 'dag.state.stopped',
  KILLED: 'dag.state.killed',
  COMPLETED: 'dag.state.completed',
  STANDBY: 'dag.state.standby',
} as const satisfies Record<DagRunDisplayState, `dag.state.${string}`>;

const RUN_STATE_LABEL_KEYS = {
  ACTIVE: 'dag.state.active',
  CONVERGING: 'dag.state.converging',
  CANDIDATE_READY: 'dag.state.completed',
  REPLAN_REQUESTED: 'dag.state.replanRequested',
  HUMAN_REVIEW: 'dag.state.humanReview',
  SETTLED: 'dag.state.completed',
  ABORTED: 'dag.state.aborted',
} as const satisfies Record<DagRunView['state'], `dag.state.${string}`>;

type DagRunMemberStateLabelKey = (typeof MEMBER_STATE_LABEL_KEYS)[DagRunDisplayState];
type DagRunStateLabelKey = (typeof RUN_STATE_LABEL_KEYS)[DagRunView['state']];

/**
 * Display state for a member: once the overall DAG run is completed (`SETTLED` / `CANDIDATE_READY`),
 * idle `WAITING` members have finished their participation in the flow and display as `COMPLETED`.
 */
export function resolveDagRunMemberDisplayState(
  memberState: DagRunMemberView['memberState'],
  isRunCompleted: boolean,
): DagRunDisplayState {
  return isRunCompleted && memberState === 'WAITING' ? 'COMPLETED' : memberState;
}

/** Translation key for a member/graph-node state; the raw code stays the data value. */
export function dagRunDisplayStateLabelKey(state: DagRunDisplayState): DagRunMemberStateLabelKey {
  return MEMBER_STATE_LABEL_KEYS[state];
}

/** Translation key for a member state, treating idle `WAITING` members of a finished run as completed. */
export function dagRunMemberStateLabelKey(
  memberState: DagRunMemberView['memberState'],
  isRunCompleted: boolean,
): DagRunMemberStateLabelKey {
  return dagRunDisplayStateLabelKey(resolveDagRunMemberDisplayState(memberState, isRunCompleted));
}

/** Translation key for a DAG run state. */
export function dagRunStateLabelKey(state: DagRunView['state']): DagRunStateLabelKey {
  return RUN_STATE_LABEL_KEYS[state];
}

/** Label key for the inline thread progress state: a DAG run state, or display terminal state. */
export function dagRunProgressStateLabelKey(
  state: NonNullable<ThreadInlineProgress['runState']>,
):
  | DagRunStateLabelKey
  | 'dag.state.completed'
  | 'dag.state.needsDecision'
  | 'dag.state.hold' {
  if (state === 'COMPLETED') {
    return 'dag.state.completed';
  }
  if (state === 'NEEDS_DECISION') {
    return 'dag.state.needsDecision';
  }
  if (state === 'HOLD') {
    return 'dag.state.hold';
  }
  return RUN_STATE_LABEL_KEYS[state];
}
