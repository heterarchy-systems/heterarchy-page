import type { OrganizationTeamGovernanceState } from '../../../api/organizationGovernanceTypes';
import type {
  GovernanceActor,
  GovernanceTurn,
  SelectionNotSelectedReason,
  SelectionPhase,
  SelectionVoidReason,
  SuccessorDisqualifiedReason,
  SuccessorMemberStanding,
  SuccessorSelection,
  SuccessorSelectionMember,
  SuccessorSelectionSummary,
  SuccessorStatement,
  SuccessorWaiting,
} from '../../../api/organizationSuccessionTypes';

/**
 * How the successor selection reads on screen. It only explains what the server recorded; the system
 * decides every qualification, ranking and deadline.
 */

/** Why a closed selection ended as it did: who was selected, or the reason nobody was. */
export type SelectionResult = 'SELECTED' | SelectionNotSelectedReason | SelectionVoidReason;

export function selectionResult(summary: SuccessorSelectionSummary): SelectionResult | null {
  if (summary.outcome === 'SELECTED') return 'SELECTED';
  return summary.notSelectedReason ?? summary.voidReason;
}

/** Which ranking rule chose the selected member: no rival, a higher rate, or, at an equal rate, density. */
export type SelectedBy = 'only' | 'rate' | 'density';

/** Same difficulty-weighted rate, compared exactly (a/b = c/d as a*d = c*b). */
function sameRate(left: SuccessorSelectionMember, right: SuccessorSelectionMember): boolean {
  return left.acceptedWeight * right.assignedWeight === right.acceptedWeight * left.assignedWeight;
}

export function selectedBy(selection: SuccessorSelection): SelectedBy {
  const winner = selection.members.find((member) => member.selected);
  const rivals = selection.members.filter((member) => member.standing === 'ACCEPTED' && !member.selected);
  if (winner === undefined || rivals.length === 0) return 'only';
  return rivals.some((rival) => sameRate(rival, winner)) ? 'density' : 'rate';
}

export interface PhaseClock {
  readonly phase: SelectionPhase;
  /** Null once the phase deadline has passed and the system has yet to move on. */
  readonly deadlineMs: number;
  readonly remainingMs: number | null;
}

export function phaseClock(summary: SuccessorSelectionSummary, nowMs: number): PhaseClock {
  const deadlineMs = summary.phase === 'STATEMENTS' ? summary.statementsDeadlineMs : summary.verificationDeadlineMs;
  return { phase: summary.phase, deadlineMs, remainingMs: nowMs < deadlineMs ? deadlineMs - nowMs : null };
}

/** What a paused team waits for: the owner's keep, or a reopen time (remaining is null once it has passed). */
export type WaitingStatus =
  | { readonly kind: 'kept' }
  | { readonly kind: 'timer'; readonly reopenAtMs: number; readonly remainingMs: number | null };

export function waitingStatus(waiting: SuccessorWaiting, nowMs: number): WaitingStatus {
  if (waiting.reason === 'ORCHESTRATOR_KEPT') return { kind: 'kept' };
  const { reopenAtMs } = waiting;
  return { kind: 'timer', reopenAtMs, remainingMs: nowMs < reopenAtMs ? reopenAtMs - nowMs : null };
}

export type MemberVerdict =
  | { readonly kind: 'qualified' }
  | { readonly kind: 'disqualified'; readonly reason: SuccessorDisqualifiedReason }
  | { readonly kind: 'selected' }
  /** Met every criterion but tied exactly at the top on rate and density. */
  | { readonly kind: 'tied' }
  /** Met every criterion, but someone ranked higher on rate, then density. */
  | { readonly kind: 'outranked' }
  | { readonly kind: 'standing'; readonly standing: Exclude<SuccessorMemberStanding, 'ACCEPTED'> };

/** Where one member stands: before the decision whether they qualified, after it why they were or were not chosen. */
export function memberVerdict(member: SuccessorSelectionMember): MemberVerdict {
  if (member.selected) return { kind: 'selected' };
  if (member.tied) return { kind: 'tied' };
  const { standing } = member;
  if (standing === 'ACCEPTED') return { kind: 'outranked' };
  if (member.disqualifiedReason !== null) return { kind: 'disqualified', reason: member.disqualifiedReason };
  return standing === null ? { kind: 'qualified' } : { kind: 'standing', standing };
}

/** Difficulty-weighted rate as a whole percent, rounded down so it never reads above the recorded figures. */
export function ratePercent(member: Pick<SuccessorSelectionMember, 'acceptedWeight' | 'assignedWeight'>): number | null {
  if (member.assignedWeight === 0) return null;
  return Math.floor((member.acceptedWeight * 100) / member.assignedWeight);
}

/** Stars per accepted task, to one decimal. */
export function densityText(member: Pick<SuccessorSelectionMember, 'acceptedWeight' | 'acceptedCount'>): string | null {
  if (member.acceptedCount === 0) return null;
  return (member.acceptedWeight / member.acceptedCount).toFixed(1);
}

export function statementOf(selection: SuccessorSelection, participationId: string): SuccessorStatement | null {
  return selection.statements.find((statement) => statement.candidate.participationId === participationId) ?? null;
}

/** The candidate a verdict turn judged (its subject is the statement turn), or null for a statement turn. */
export function verdictCandidate(statements: readonly SuccessorStatement[], turn: GovernanceTurn): GovernanceActor | null {
  if (turn.subjectKind !== 'SUCCESSOR_VERDICT' && turn.subjectKind !== 'ORCHESTRATOR_VERDICT') return null;
  return statements.find((statement) => statement.turnId === turn.subjectId)?.candidate ?? null;
}

/** The open selection if there is one, else the closed selection the operator is viewing (if still listed). */
export function selectionToShow(
  openSelection: SuccessorSelectionSummary | null,
  selections: readonly SuccessorSelectionSummary[],
  viewing: string | null,
): string | null {
  if (openSelection !== null) return openSelection.selectionId;
  return selections.some((summary) => summary.selectionId === viewing) ? viewing : null;
}

/** Whether the team has anything to show about its successor (a retired team may still close an open selection). */
export function successionVisible(governance: OrganizationTeamGovernanceState): boolean {
  return governance.successorStanding !== 'NOT_APPLICABLE' || governance.openSelection !== null;
}
