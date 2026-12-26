import type { DagRunView, ThreadInlineProgress } from '../types/uiModels';

const RUN_STATE_LABEL_KEYS = {
  ACTIVE: 'dag.state.active',
  CONVERGING: 'dag.state.converging',
  CANDIDATE_READY: 'dag.state.completed',
  REPLAN_REQUESTED: 'dag.state.replanRequested',
  HUMAN_REVIEW: 'dag.state.humanReview',
  SETTLED: 'dag.state.completed',
  ABORTED: 'dag.state.aborted',
} as const satisfies Record<DagRunView['state'], `dag.state.${string}`>;

type DagRunStateLabelKey = (typeof RUN_STATE_LABEL_KEYS)[DagRunView['state']];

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
