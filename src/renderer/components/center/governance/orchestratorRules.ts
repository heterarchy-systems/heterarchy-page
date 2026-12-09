import type { NamedActor } from '../../../api/organizationRecallTypes';
import type {
  OrchestratorGovernance,
  OrchestratorHistory,
  OrchestratorMotion,
  OrchestratorSelection,
  OrchestratorSelectionMember,
  OrchestratorSignal,
  VerifierPool,
} from '../../../api/orchestratorGovernanceTypes';
import type { ParticipantNamer } from '../missions/missionPeople';
import type { GovernanceCadence } from './useGovernanceClock';
import type { Focus } from './useGovernanceReads';

/**
 * What the organization-level governance read means for the screen. It only explains and disables; the
 * server still decides every rule and its answer is shown as is.
 */

/** No team has a leader (wire ruling 1): a ground stays waiting and an owner's request is refused. */
function noLeader(governance: OrchestratorGovernance): boolean {
  return governance.policy.leaderCount === 0;
}

/** Something organization-level is open; the system checks the waiting grounds after it. */
export function signalsHeld(governance: OrchestratorGovernance): boolean {
  return governance.motion !== null || governance.selection !== null || governance.ownerDecision !== null;
}

/** Grounds that are still waiting with nothing open, while no team has a leader: nothing can move them now. */
export function signalsStuck(governance: OrchestratorGovernance): boolean {
  return governance.pendingSignals.length > 0 && !signalsHeld(governance) && noLeader(governance);
}

/** The waiting grounds oldest first; the view sorts them itself, since the wire's order is not checked. */
export function pendingSignalsOldestFirst(governance: OrchestratorGovernance): readonly OrchestratorSignal[] {
  return [...governance.pendingSignals].sort((left, right) => left.detectedAtMs - right.detectedAtMs);
}

const closedOrOpened = (item: { readonly closedAtMs: number | null; readonly openedAtMs: number }): number => item.closedAtMs ?? item.openedAtMs;
const newestFirst = <T>(items: readonly T[], time: (item: T) => number): readonly T[] => [...items].sort((left, right) => time(right) - time(left));

/** The history newest first by close time (seats by end time), sorted here for the same reason. */
export function historyNewestFirst(history: OrchestratorHistory): OrchestratorHistory {
  return {
    seats: newestFirst(history.seats, (item) => item.endedAtMs),
    motions: newestFirst(history.motions, closedOrOpened),
    selections: newestFirst(history.selections, closedOrOpened),
    decisions: newestFirst(history.decisions, closedOrOpened),
  };
}

/** Grounds the server checks now: none while something is open or nobody leads a team; a retry only once due. */
function signalDue(governance: OrchestratorGovernance, nowMs: number): boolean {
  if (signalsHeld(governance) || noLeader(governance)) return false;
  return governance.pendingSignals.some((signal) => signal.retryAfterMs === null || signal.retryAfterMs <= nowMs);
}

/**
 * The same cadence as a team panel: live while a vote or a selection runs or a ground is due; idle otherwise,
 * since the system may open a vote or ask the owner by itself at any time.
 */
export function orchestratorCadence(governance: OrchestratorGovernance | null): GovernanceCadence | null {
  if (governance === null) return null;
  const waits = signalsHeld(governance) || noLeader(governance);
  const retries = waits ? [] : governance.pendingSignals.map((signal) => signal.retryAfterMs).filter((time): time is number => time !== null);
  return {
    live: (nowMs) => governance.motion !== null || governance.selection !== null || signalDue(governance, nowMs),
    idle: true,
    nextChangeMs: retries.length === 0 ? null : Math.min(...retries),
  };
}

/** The open vote and selection, else the closed ones the operator is viewing (if still listed). */
export function orchestratorToShow(governance: OrchestratorGovernance, focus: Focus): Focus {
  const { motion, selection, history } = governance;
  const listedMotion = history.motions.some((item) => item.motionId === focus.motion) ? focus.motion : null;
  const listedSelection = history.selections.some((item) => item.selectionId === focus.selection) ? focus.selection : null;
  return { motion: motion?.motionId ?? listedMotion, selection: selection?.selectionId ?? listedSelection };
}

/**
 * What the owner's request would do now (Amendment 2.3: it never looks at retention): open the leaders' vote,
 * bring the question to the owner because fewer than two leaders can vote, or nothing because no team has a
 * leader. 'open' and 'pending' mean it cannot be made while something already runs.
 */
export type RecallRequest = 'vote' | 'ownerDecision' | 'open' | 'pending' | 'noLeader';

export function recallRequest(governance: OrchestratorGovernance): RecallRequest {
  if (governance.orchestrator.standing === 'REPLACEMENT_PENDING') return 'pending';
  if (signalsHeld(governance)) return 'open';
  if (noLeader(governance)) return 'noLeader';
  return governance.policy.votePossible ? 'vote' : 'ownerDecision';
}

/**
 * Names for the organization view: the name a record carries (it survives a leader leaving its seat), else
 * the one the ledger knows.
 */
export function orchestratorNamer(base: ParticipantNamer, sources: readonly (OrchestratorGovernance | OrchestratorMotion | OrchestratorSelection | null)[]): ParticipantNamer {
  const names = new Map<string, string>();
  const add = (actor: NamedActor): void => {
    if (actor.displayName !== null) names.set(actor.participationId, actor.displayName);
  };
  for (const source of sources) {
    if (source === null) continue;
    if ('orchestrator' in source) {
      add(source.orchestrator.actor);
      source.leaders.forEach((item) => { add(item.leader); });
      source.history.seats.forEach((item) => { add(item.actor); });
    } else if ('electorate' in source) {
      add(source.subject);
      source.electorate.forEach((item) => { add(item.elector); });
    } else {
      source.members.forEach((item) => { add(item.leader); });
    }
  }
  return (participationId, profileId = null) => names.get(participationId) ?? base(participationId, profileId);
}

/** A leader's role in a selection round, as the record distinguishes it (wire section 9). */
export type MemberRole =
  | { readonly kind: 'notEligible'; readonly reason: 'OPEN_RECALL' | 'OPEN_RECALL_REVIEW' | 'UNRESPONSIVE' }
  | { readonly kind: 'verifying'; readonly because: VerifierPool }
  | { readonly kind: 'fixed'; readonly role: 'DECLINED_EARLIER' | 'VERIFIED_EARLIER' }
  | { readonly kind: 'stood' }
  | { readonly kind: 'declined' }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'notRun' }
  | { readonly kind: 'pending' }
  | { readonly kind: 'notQualified' }
  | { readonly kind: 'notAsked' };

/** Whether the member is in the verifier pool and may verify; null when it is not in the pool. */
export type PoolNote = 'mayVerify' | 'noStanding' | null;

export interface MemberRoleView {
  readonly role: MemberRole;
  readonly pool: PoolNote;
}

function candidacyRole(member: OrchestratorSelectionMember): MemberRole {
  switch (member.candidacy) {
    case 'STOOD':
      return { kind: 'stood' };
    case 'DECLINED':
      return { kind: 'declined' };
    case 'INVALID':
      return { kind: 'invalid' };
    case 'NOT_RUN':
      return { kind: 'notRun' };
    case 'PENDING':
      return { kind: 'pending' };
    case null:
      return member.disqualifiedReason !== null ? { kind: 'notQualified' } : { kind: 'notAsked' };
  }
}

/**
 * One member's role: unable to take part (and why), the verifier (and why it is in the pool), bound by an
 * earlier round, or its own answer to the statement turn. The pool note says whether a pool member may
 * still be chosen as verifier.
 */
export function memberRole(member: OrchestratorSelectionMember, verifierId: string | null): MemberRoleView {
  const pool: PoolNote = member.verifierPool === null ? null : member.mayVerify === true ? 'mayVerify' : 'noStanding';
  if (member.eligibility !== 'ELIGIBLE') return { role: { kind: 'notEligible', reason: member.eligibility }, pool: null };
  if (verifierId !== null && member.leader.participationId === verifierId && member.verifierPool !== null) {
    return { role: { kind: 'verifying', because: member.verifierPool }, pool: null };
  }
  if (member.fixedRole !== null) return { role: { kind: 'fixed', role: member.fixedRole }, pool };
  return { role: candidacyRole(member), pool };
}

/** What followed a vote: the first selection round of the replacement it caused, an open review citing it. */
export type OrchestratorFollowUp =
  | { readonly kind: 'selection'; readonly selectionId: string; readonly round: number }
  | { readonly kind: 'decision'; readonly decisionId: string };

/**
 * Links read from the record, never guessed: the replacement names the vote that caused it (its first round
 * is the round-1 selection carrying that replacement's id), and a review embeds its earlier vote.
 */
export function orchestratorFollowUps(motion: OrchestratorMotion, governance: OrchestratorGovernance): readonly OrchestratorFollowUp[] {
  const items: OrchestratorFollowUp[] = [];
  const { replacement, selection, history, ownerDecision } = governance;
  if (replacement !== null && replacement.causeKind === 'MOTION' && replacement.causeId === motion.motionId) {
    const rounds = selection === null ? history.selections : [selection, ...history.selections];
    const first = rounds.find((item) => item.round === 1 && item.replacementId === replacement.replacementId);
    if (first !== undefined) items.push({ kind: 'selection', selectionId: first.selectionId, round: 1 });
  }
  if (ownerDecision?.review?.priorMotion?.motionId === motion.motionId) items.push({ kind: 'decision', decisionId: ownerDecision.decisionId });
  return items;
}
