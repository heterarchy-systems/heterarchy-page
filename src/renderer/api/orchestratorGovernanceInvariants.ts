import { WireDecodeError } from '../../shared/decode';
import type {
  OrchestratorDecision,
  OrchestratorGovernance,
  OrchestratorMotion,
  OrchestratorSelection,
  OrchestratorSelectionMember,
} from './orchestratorGovernanceTypes';

/**
 * The invariants the slice 6 wire lists for a closed decoder (wire section 8 as amended), and only those a
 * single object and its direct siblings decide. No list order and no count across history is checked.
 */

function check(condition: boolean, path: string, message: string): void {
  if (!condition) throw new WireDecodeError(path, message);
}

function unique(ids: readonly string[]): boolean {
  return new Set(ids).size === ids.length;
}

/** Rule 3: who may appear in a vote's discussion and ballots, its thresholds and its closed shape. */
export function checkOrchestratorMotion(motion: OrchestratorMotion, path: string): void {
  const electors = new Map(motion.electorate.map((item) => [item.elector.participationId, item.standing]));
  const authors = motion.opinions.map((item) => item.author.participationId);
  const voters = motion.ballotActs.map((item) => item.voter.participationId);
  const excluded = motion.exclusions.map((item) => item.member.participationId);
  check([...authors, ...voters, ...excluded].every((id) => electors.has(id)), path, 'names someone outside the electorate');
  check(!electors.has(motion.subject.participationId), `${path}.electorate`, 'includes the Orchestrator under vote');
  check(unique(authors), `${path}.opinions`, 'has two opinions of one elector');
  check(unique(voters), `${path}.ballotActs`, 'has two ballot acts of one elector');
  check(voters.every((id) => electors.get(id) === 'COUNTED'), `${path}.ballotActs`, 'only counted electors vote');
  const unresponsive = motion.electorate.filter((item) => item.standing === 'UNRESPONSIVE').map((item) => item.elector.participationId);
  check(unique(excluded) && excluded.length === unresponsive.length && unresponsive.every((id) => excluded.includes(id)), `${path}.exclusions`, 'are exactly the unresponsive electors');
  check(motion.electorateCount === motion.electorate.length - unresponsive.length, `${path}.electorateCount`, 'is the number of counted electors');
  const closed = motion.state === 'CLOSED';
  check([motion.outcome, motion.closedAtMs].every((item) => (item !== null) === closed), path, 'has a result exactly when closed');
  check((motion.tally !== null) === (closed && motion.outcome !== 'VOIDED'), `${path}.tally`, 'is set exactly for a closed vote that was not void');
  check((motion.voidReason !== null) === (motion.outcome === 'VOIDED'), `${path}.voidReason`, 'is set exactly when the vote is void');
  check((motion.proceedings.voidCause === 'NOT_RUN') === (motion.voidReason === 'NOT_RUN'), `${path}.voidReason`, 'is NOT_RUN exactly when the proceedings say so');
}

/** Rule 4: statement turns, the verifier, the selected leader and what counts as a failed round. */
export function checkOrchestratorSelection(selection: OrchestratorSelection, path: string): void {
  const members = new Map(selection.members.map((member) => [member.leader.participationId, member]));
  const stands = [
    ...selection.turns.filter((turn) => turn.subjectKind === 'ORCHESTRATOR_STATEMENT').map((turn) => turn.actor.participationId),
    ...selection.statements.map((statement) => statement.candidate.participationId),
  ];
  check(
    stands.every((id) => {
      const member = members.get(id);
      return member !== undefined && member.eligibility === 'ELIGIBLE' && member.disqualifiedReason === null && member.fixedRole === null;
    }),
    `${path}.turns`,
    'a statement is asked only of an eligible, qualified leader without a fixed role',
  );
  if (selection.verifier !== null) {
    const verifier = members.get(selection.verifier.participationId);
    check(verifier !== undefined && verifier.candidacy !== 'STOOD' && verifier.verifierPool !== null, `${path}.verifier`, 'is a pool member who did not stand');
  }
  if (selection.selected !== null) {
    const chosen = members.get(selection.selected.participationId);
    check(chosen !== undefined && chosen.result === 'ACCEPTED' && rankedFirstAccepted(chosen, selection.members), `${path}.selected`, 'is the best ranked accepted candidate');
  }
  checkFailedRoundFlag(selection, path);
}

/** Ranks are frozen at decide, so a candidate dropped at seating may leave the seated one at rank 2 or later. */
function rankedFirstAccepted(chosen: OrchestratorSelectionMember, members: readonly OrchestratorSelectionMember[]): boolean {
  const rank = chosen.rank;
  if (rank === null) return true;
  return members.every((member) => member.result !== 'ACCEPTED' || member.rank === null || member.rank >= rank);
}

/** Rule 4: a void round, one referred to the owner or one whose candidates all dropped is not a failed round. */
function checkFailedRoundFlag(
  round: Pick<OrchestratorSelection, 'outcome' | 'notSelectedReason' | 'countsAsFailedRound'>,
  path: string,
): void {
  const notFailed = round.outcome === 'VOIDED' || round.notSelectedReason === 'REFERRED_TO_OWNER' || round.notSelectedReason === 'CANDIDATES_DROPPED';
  check(!notFailed || round.countsAsFailedRound === false, `${path}.countsAsFailedRound`, 'a void, referred or dropped round is not a failed round');
}

/** Rule 5: a keep says whether it counts as retention; a keep for too few leaders never does. */
export function checkDecisionRetention(
  decision: Pick<OrchestratorDecision, 'state' | 'resolution' | 'cause' | 'countsAsRetention'>,
  path: string,
): void {
  const kept = decision.state === 'RESOLVED' && (decision.resolution === 'KEEP' || decision.resolution === 'KEEP_CURRENT');
  check((decision.countsAsRetention !== null) === kept, `${path}.countsAsRetention`, 'is set exactly for a resolved keep');
  if (decision.countsAsRetention !== null) {
    check(!decision.countsAsRetention === (decision.cause === 'TOO_FEW_LEADERS'), `${path}.countsAsRetention`, 'is false exactly for a keep with too few leaders');
  }
}

/** Rule 2: a pending replacement, what it excludes and what implies it. */
function checkReplacement(governance: OrchestratorGovernance, path: string): void {
  const pending = governance.replacement?.state === 'PENDING';
  check((governance.orchestrator.standing === 'REPLACEMENT_PENDING') === pending, `${path}.orchestrator.standing`, 'is REPLACEMENT_PENDING exactly while the replacement is pending');
  const decisionKind = governance.ownerDecision?.kind ?? null;
  if (pending) {
    check(governance.motion === null && decisionKind !== 'ORCHESTRATOR_REVIEW', path, 'no vote or review while a replacement is pending');
  }
  const impliesPending = governance.selection !== null || decisionKind === 'ORCHESTRATOR_APPOINTMENT' || decisionKind === 'ORCHESTRATOR_SELECTION_STALLED';
  check(!impliesPending || pending, `${path}.replacement`, 'a selection, appointment or stalled decision belongs to a pending replacement');
}

/** Rules 1, 2, 4 on the organization read. */
export function checkOrchestratorGovernance(governance: OrchestratorGovernance, path: string): void {
  const open = [governance.motion, governance.selection, governance.ownerDecision].filter((item) => item !== null);
  check(open.length <= 1, path, 'shows more than one open organization-level subject');
  checkReplacement(governance, path);
  governance.history.selections.forEach((item, index) => {
    checkFailedRoundFlag(item, `${path}.history.selections[${String(index)}]`);
  });
}
