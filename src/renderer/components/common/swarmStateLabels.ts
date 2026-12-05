import type { SwarmMemberView, SwarmRunView, ThreadInlineProgress } from '../types/uiModels';

/** Member state plus the display-only states derived for finished runs and empty graph seats. */
export type SwarmDisplayState = SwarmMemberView['memberState'] | 'COMPLETED' | 'STANDBY';

const MEMBER_STATE_LABEL_KEYS = {
  WORKING: 'swarm.state.working',
  WAKE_QUEUED: 'swarm.state.wakeQueued',
  WAITING: 'swarm.state.waiting',
  SUSPENDED_QUOTA: 'swarm.state.suspendedQuota',
  STOPPED: 'swarm.state.stopped',
  KILLED: 'swarm.state.killed',
  COMPLETED: 'swarm.state.completed',
  STANDBY: 'swarm.state.standby',
} as const satisfies Record<SwarmDisplayState, `swarm.state.${string}`>;

const RUN_STATE_LABEL_KEYS = {
  ACTIVE: 'swarm.state.active',
  CONVERGING: 'swarm.state.converging',
  CANDIDATE_READY: 'swarm.state.completed',
  SETTLED: 'swarm.state.completed',
  ABORTED: 'swarm.state.aborted',
} as const satisfies Record<SwarmRunView['state'], `swarm.state.${string}`>;

type SwarmStateLabelKey = (typeof MEMBER_STATE_LABEL_KEYS)[SwarmDisplayState];
type SwarmRunStateLabelKey = (typeof RUN_STATE_LABEL_KEYS)[SwarmRunView['state']];

/**
 * Display state for a member: once the overall Swarm run is completed (`SETTLED` / `CANDIDATE_READY`),
 * idle `WAITING` members have finished their participation in the flow and display as `COMPLETED`.
 */
export function resolveSwarmMemberDisplayState(
  memberState: SwarmMemberView['memberState'],
  isRunCompleted: boolean,
): SwarmDisplayState {
  return isRunCompleted && memberState === 'WAITING' ? 'COMPLETED' : memberState;
}

/** Translation key for a member/graph-node state; the raw code stays the data value. */
export function swarmStateLabelKey(state: SwarmDisplayState): SwarmStateLabelKey {
  return MEMBER_STATE_LABEL_KEYS[state];
}

/** Translation key for a member state, treating idle `WAITING` members of a finished run as completed. */
export function swarmMemberStateLabelKey(
  memberState: SwarmMemberView['memberState'],
  isRunCompleted: boolean,
): SwarmStateLabelKey {
  return swarmStateLabelKey(resolveSwarmMemberDisplayState(memberState, isRunCompleted));
}

/** Translation key for a Swarm run state. */
export function swarmRunStateLabelKey(state: SwarmRunView['state']): SwarmRunStateLabelKey {
  return RUN_STATE_LABEL_KEYS[state];
}

/** Label key for the inline thread progress state: a Swarm run state, or display terminal state. */
export function swarmProgressStateLabelKey(
  state: NonNullable<ThreadInlineProgress['swarmState']>,
):
  | SwarmRunStateLabelKey
  | 'swarm.state.completed'
  | 'swarm.state.needsDecision'
  | 'swarm.state.hold' {
  if (state === 'COMPLETED') {
    return 'swarm.state.completed';
  }
  if (state === 'NEEDS_DECISION') {
    return 'swarm.state.needsDecision';
  }
  if (state === 'HOLD') {
    return 'swarm.state.hold';
  }
  return RUN_STATE_LABEL_KEYS[state];
}
