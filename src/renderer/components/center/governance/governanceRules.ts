import type { NativeTeamLeadership } from '../../../api/nativeOrganizationTypes';
import type {
  OrganizationMotion,
  OrganizationTeamGovernance,
  OrganizationTeamGovernanceState,
} from '../../../api/organizationGovernanceTypes';

/**
 * Which governance action the screen offers for the loaded state. It only explains and disables; the
 * server still decides every rule and its answer is shown as is.
 */
export type GovernanceAvailability =
  /** A recall is running: it closes by itself. */
  | { readonly kind: 'motionOpen' }
  /** The owner is already asked to keep or replace this leader: no vote opens meanwhile. */
  | { readonly kind: 'reviewOpen' }
  /** The team has an active leader: a recall can open. */
  | { readonly kind: 'recall' }
  /** A recall failed for lack of quorum; a new one waits until `untilMs`. */
  | { readonly kind: 'recallLocked'; readonly untilMs: number }
  /** The leader was recalled or left: the system chooses a successor (shown by the succession section). */
  | { readonly kind: 'succession' }
  /** The team never had a leader: its first leader comes from a mission. */
  | { readonly kind: 'neverLed' }
  /** Any other leaderless basis: nothing to open here. */
  | { readonly kind: 'none' };

export function governanceAvailability(
  leadership: NativeTeamLeadership,
  governance: OrganizationTeamGovernanceState,
  nowMs: number,
): GovernanceAvailability {
  if (governance.openMotion !== null) return { kind: 'motionOpen' };
  if (governance.ownerReview !== null) return { kind: 'reviewOpen' };
  if (leadership.state === 'ACTIVE') {
    const until = governance.recallLockedUntilMs;
    return until !== null && nowMs < until ? { kind: 'recallLocked', untilMs: until } : { kind: 'recall' };
  }
  if (leadership.basis === 'RECALLED' || leadership.basis === 'VACATED') return { kind: 'succession' };
  if (leadership.basis === 'CREATED') return { kind: 'neverLed' };
  return { kind: 'none' };
}

/**
 * The open recall if there is one, else the closed recall the operator is viewing (if still listed). A
 * legacy successor-election motion is history only and never opened in detail.
 */
export function motionToShow(state: OrganizationTeamGovernance, viewing: string | null): string | null {
  const open = state.governance.openMotion;
  if (open !== null && open.kind === 'RECALL') return open.motionId;
  return state.motions.some((summary) => summary.kind === 'RECALL' && summary.motionId === viewing) ? viewing : null;
}

/**
 * Pending signals the server checks now: none while an owner decision is open (it waits for the answer,
 * which has no default), and a signal with a retry time only once that time passed.
 */
function signalDue(governance: OrganizationTeamGovernanceState, nowMs: number): boolean {
  if (governance.ownerDecision !== null) return false;
  return governance.pendingSignals.some((signal) => signal.retryAfterMs === null || signal.retryAfterMs <= nowMs);
}

/** Something is running or due that the server moves on by itself: the panel then polls. */
export function governanceLive(governance: OrganizationTeamGovernanceState, nowMs: number): boolean {
  const { successorStanding } = governance;
  const due = successorStanding === 'SELECTION_DUE' || successorStanding === 'OWNER_DECISION_DUE';
  return governance.openMotion !== null || governance.openSelection !== null || due || signalDue(governance, nowMs);
}

/** What followed a recall: the successor selection a recalled leader's team then ran, an owner decision it led to. */
export type RecallFollowUp =
  | { readonly kind: 'selection'; readonly selectionId: string; readonly round: number }
  | { readonly kind: 'decision'; readonly decisionId: string };

/**
 * The successor selection that followed a recalled leader. No wire field links them and a selection summary
 * carries no leadership revision, so the link is made only when unambiguous: the one round-1 selection (the
 * first round of a leadership revision) opened after the recall closed and before the next motion opened.
 * Anything else (none in that window, a capped list without round 1, two candidates) shows no link.
 */
function followingSelection(motion: OrganizationMotion, state: OrganizationTeamGovernance): RecallFollowUp | null {
  const closedAtMs = motion.closedAtMs;
  if (motion.outcome !== 'RECALLED' || closedAtMs === null) return null;
  const motions = state.governance.openMotion === null ? state.motions : [state.governance.openMotion, ...state.motions];
  const later = motions.map((item) => item.openedAtMs).filter((openedAtMs) => openedAtMs > closedAtMs);
  const boundMs = later.length === 0 ? Number.POSITIVE_INFINITY : Math.min(...later);
  const selections = state.governance.openSelection === null ? state.selections : [state.governance.openSelection, ...state.selections];
  const ids = new Set(
    selections
      .filter((item) => item.round === 1 && item.openedAtMs >= closedAtMs && item.openedAtMs < boundMs)
      .map((item) => item.selectionId),
  );
  const [only] = [...ids];
  return ids.size === 1 && only !== undefined ? { kind: 'selection', selectionId: only, round: 1 } : null;
}

/** What followed a recall: the selection it led to (when unambiguous), the open review citing it as the earlier retention. */
export function recallFollowUps(motion: OrganizationMotion, state: OrganizationTeamGovernance): readonly RecallFollowUp[] {
  const items: RecallFollowUp[] = [];
  const selection = followingSelection(motion, state);
  if (selection !== null) items.push(selection);
  const review = state.governance.ownerReview;
  if (review !== null && review.priorMotionId === motion.motionId) items.push({ kind: 'decision', decisionId: review.decisionId });
  return items;
}

/**
 * The next time the server moves on by itself without anything running: a paused selection's reopen timer,
 * or the retry time of a pending signal (unless an open owner decision holds the signals back).
 */
export function governanceNextChangeMs(governance: OrganizationTeamGovernanceState): number | null {
  const retries = governance.ownerDecision !== null ? [] : governance.pendingSignals.map((signal) => signal.retryAfterMs);
  const times = [governance.successorWaiting?.reopenAtMs ?? null, ...retries].filter((time): time is number => time !== null);
  return times.length === 0 ? null : Math.min(...times);
}

/** Remaining time as m:ss (the decision window is minutes long). */
export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes)}:${String(seconds).padStart(2, '0')}`;
}
