import type { NativeTeamLeadership } from '../../../api/nativeOrganizationTypes';
import type {
  MotionBallot,
  MotionRosterEntry,
  OrganizationMotion,
  OrganizationTeamGovernance,
  OrganizationTeamGovernanceState,
} from '../../../api/organizationGovernanceTypes';

/**
 * Which governance action the screen offers for the loaded state. It only explains and disables; the
 * server still decides every rule and its answer is shown as is.
 */
export type GovernanceAvailability =
  /** A motion is open: it must be closed before another can open. */
  | { readonly kind: 'motionOpen' }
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
  if (leadership.state === 'ACTIVE') {
    const until = governance.recallLockedUntilMs;
    return until !== null && nowMs < until ? { kind: 'recallLocked', untilMs: until } : { kind: 'recall' };
  }
  if (leadership.basis === 'RECALLED' || leadership.basis === 'VACATED') return { kind: 'succession' };
  if (leadership.basis === 'CREATED') return { kind: 'neverLed' };
  return { kind: 'none' };
}

export type VoterStatus =
  | { readonly kind: 'voted'; readonly ballot: MotionBallot }
  /** In the electorate, still on the team, and no ballot yet. */
  | { readonly kind: 'pending' }
  /** In the electorate but no longer on the team: cannot vote, counts as absent. */
  | { readonly kind: 'left' }
  | { readonly kind: 'ineligible' }
  /** The leader under recall in a team of more than four. */
  | { readonly kind: 'excluded' };

export function voterStatus(motion: OrganizationMotion, entry: MotionRosterEntry): VoterStatus {
  const ballot = motion.ballots.find((item) => item.voterParticipationId === entry.participationId);
  if (ballot !== undefined) return { kind: 'voted', ballot };
  if (entry.eligibility === 'INELIGIBLE') return { kind: 'ineligible' };
  if (entry.eligibility === 'EXCLUDED_INCUMBENT') return { kind: 'excluded' };
  return entry.joined ? { kind: 'pending' } : { kind: 'left' };
}

/** Roster members whose ballot can still be recorded (the deadline is checked separately). */
export function pendingVoters(motion: OrganizationMotion): readonly MotionRosterEntry[] {
  return motion.roster.filter((entry) => voterStatus(motion, entry).kind === 'pending');
}

export type CloseAvailability =
  | { readonly kind: 'closed' }
  | { readonly kind: 'waiting'; readonly remainingMs: number }
  | { readonly kind: 'ready' };

/** Close is offered from the deadline; the server alone decides whether an earlier close is allowed. */
export function closeAvailability(motion: OrganizationMotion, nowMs: number): CloseAvailability {
  if (motion.state === 'CLOSED') return { kind: 'closed' };
  return nowMs < motion.deadlineAtMs ? { kind: 'waiting', remainingMs: motion.deadlineAtMs - nowMs } : { kind: 'ready' };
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

/** Something is running that the server moves on by itself: the panel then polls. */
export function governanceLive(governance: OrganizationTeamGovernanceState): boolean {
  const { successorStanding } = governance;
  const due = successorStanding === 'SELECTION_DUE' || successorStanding === 'OWNER_DECISION_DUE';
  return governance.openMotion !== null || governance.openSelection !== null || due;
}

/** When the server reopens a paused selection by itself (a reopen timer), if it waits on one. */
export function governanceNextChangeMs(governance: OrganizationTeamGovernanceState): number | null {
  return governance.successorWaiting?.reopenAtMs ?? null;
}

/** Remaining time as m:ss (the decision window is minutes long). */
export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes)}:${String(seconds).padStart(2, '0')}`;
}
