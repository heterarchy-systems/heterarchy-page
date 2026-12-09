import type { TFunction } from 'i18next';
import type { MotionRosterEntry, OrganizationMotion } from '../../../api/organizationGovernanceTypes';
import type { NamedActor, ProceedingsOf, RecallBallotAct, RecallOpinion, RecallOrigin, RecallSignal } from '../../../api/organizationRecallTypes';
import { formatDateTime } from '../organizationLedgerUi';
import type { ParticipantNamer } from '../missions/missionPeople';
import { VOID_KEYS } from './governanceText';
import type {
  ElectorMark,
  ElectorOpinion,
  ElectorVote,
  VoteElector,
  VoteGrounds,
  VoteOutcome,
  VoteRecordProps,
  VoteTimeline,
} from './voteRecordModel';

/**
 * How a team recall reads in the shared vote record. It only rearranges what the server recorded: the roster
 * says who was counted, the opinions and ballot acts what each said and did, the exclusions who was left out.
 */

/** A signal's facts in words: the stars, the obligations, when the result was decided, the mission. */
export function signalFactLines(t: TFunction, signal: RecallSignal): readonly string[] {
  const { facts } = signal;
  return [
    t('organizationGovernance.signal.stars', { accepted: facts.acceptedStars, total: facts.totalStars, obligations: facts.obligations }),
    t('organizationGovernance.signal.decided', { time: formatDateTime(facts.decidedAtMs) }),
  ];
}

function recallGrounds(t: TFunction, motion: OrganizationMotion): VoteGrounds {
  const { proceedings } = motion;
  if (proceedings === null) return { summary: t('organizationGovernance.recall.groundsLegacy'), facts: [] };
  if (proceedings.origin === 'SIGNAL') return { summary: t('organizationGovernance.recall.groundsSignal'), facts: signalFactLines(t, proceedings.signal) };
  const text = proceedings.ownerGrounds;
  return { summary: t('organizationGovernance.recall.groundsOwner'), facts: [text ?? t('organizationGovernance.recall.ownerGroundsNone')] };
}

/** The phases of an agent-run vote (a team recall, an Orchestrator replacement) from its proceedings. */
export function proceedingsTimeline<S extends { readonly detectedAtMs: number }>(
  proceedings: ProceedingsOf<S>,
  vote: { readonly state: 'OPEN' | 'CLOSED'; readonly openedAtMs: number; readonly closedAtMs: number | null },
): VoteTimeline {
  return {
    openedAtMs: vote.openedAtMs,
    closedAtMs: vote.closedAtMs,
    groundsAtMs: proceedings.signal?.detectedAtMs ?? null,
    opinionsDeadlineMs: proceedings.opinionsDeadlineMs,
    ballotsStartedAtMs: proceedings.ballotsStartedAtMs,
    ballotsDeadlineMs: proceedings.ballotsDeadlineMs,
    stage: vote.state === 'CLOSED' ? 'DECIDED' : proceedings.phase,
  };
}

function recallTimeline(motion: OrganizationMotion): VoteTimeline {
  const { proceedings } = motion;
  if (proceedings !== null) return proceedingsTimeline(proceedings, motion);
  const decided = motion.state === 'CLOSED';
  return {
    openedAtMs: motion.openedAtMs,
    ballotsDeadlineMs: motion.deadlineAtMs,
    closedAtMs: motion.closedAtMs,
    groundsAtMs: null,
    opinionsDeadlineMs: null,
    ballotsStartedAtMs: motion.openedAtMs,
    stage: decided ? 'DECIDED' : 'BALLOTS',
  };
}

/** The opinion an elector gave, if any. */
export function givenOpinion(opinions: readonly RecallOpinion[], participationId: string): ElectorOpinion | null {
  const given = opinions.find((item) => item.author.participationId === participationId);
  return given === undefined ? null : { kind: 'GIVEN', text: given.opinion, atMs: given.recordedAtMs };
}

/** A recorded ballot act as the record shows it: the choice with its reason, or why it is invalid. */
export function actVote(act: RecallBallotAct): ElectorVote {
  if (act.kind === 'INVALID') return { kind: 'INVALID', code: act.invalidCode, reason: act.reason, atMs: act.recordedAtMs };
  return { kind: 'CAST', choice: act.kind, reason: act.reason, atMs: act.recordedAtMs };
}

const NOT_RUN_KEYS = {
  SIGNAL: 'organizationGovernance.result.voidNotRunSignal',
  OWNER_REQUEST: 'organizationGovernance.result.voidNotRunOwner',
} as const satisfies Record<RecallOrigin, string>;

/** NOT_RUN: the system retries a recall it opened from a signal; an owner's request is asked again by the owner. */
function voidKey(motion: OrganizationMotion) {
  if (motion.voidReason === null) return 'organizationGovernance.history.outcomeVoided';
  if (motion.voidReason !== 'NOT_RUN' || motion.proceedings === null) return VOID_KEYS[motion.voidReason];
  return NOT_RUN_KEYS[motion.proceedings.origin];
}

function recallOutcome(t: TFunction, motion: OrganizationMotion, subject: string): VoteOutcome {
  switch (motion.outcome) {
    case null:
      return { kind: 'OPEN' };
    case 'RECALLED':
      return { kind: 'REPLACED', detail: t('organizationGovernance.result.recalled', { name: subject }) };
    case 'RETAINED':
      return { kind: 'KEPT', detail: t('organizationGovernance.result.retained', { name: subject }) };
    case 'VOIDED':
      return { kind: 'VOID', detail: t(voidKey(motion)) };
    // INVALIDATED: a legacy recall short of its quorum. Election outcomes never reach a recall record (`motionToShow`).
    case 'INVALIDATED':
    case 'ELECTED':
    case 'NOT_ELECTED':
    case 'NO_QUORUM':
      return { kind: 'VOID', detail: t('organizationGovernance.result.invalidated') };
  }
}

const isElector = (entry: MotionRosterEntry): boolean => entry.eligibility === 'TENURE' || entry.eligibility === 'FINALIZED_PERFORMANCE';

function electorMarks(entry: MotionRosterEntry, unresponsive: boolean): readonly ElectorMark[] {
  const marks: ElectorMark[] = [];
  if (entry.position === 'INCUMBENT') marks.push('SUBJECT');
  if (unresponsive) marks.push('UNRESPONSIVE');
  else if (entry.eligibility === 'INELIGIBLE') marks.push('INELIGIBLE');
  if (!entry.joined) marks.push('LEFT');
  return marks;
}

/** Counted electors and unresponsive members are asked for an opinion; the leader under recall is not. */
function electorOpinion(motion: OrganizationMotion, entry: MotionRosterEntry, unresponsive: boolean): ElectorOpinion {
  const given = givenOpinion(motion.opinions, entry.participationId);
  if (given !== null) return given;
  if (motion.proceedings === null || !(isElector(entry) || unresponsive)) return { kind: 'NOT_ASKED' };
  const opinionsRunning = motion.state === 'OPEN' && motion.proceedings.phase === 'OPINIONS';
  return { kind: opinionsRunning ? 'WAITING' : 'NONE' };
}

function legacyVote(motion: OrganizationMotion, entry: MotionRosterEntry): ElectorVote {
  const ballot = motion.ballots.find((item) => item.voterParticipationId === entry.participationId);
  if (ballot !== undefined) return { kind: 'CAST', choice: ballot.choice, reason: null, atMs: ballot.recordedAtMs };
  if (!isElector(entry)) return { kind: 'NOT_VOTING' };
  return { kind: motion.state === 'OPEN' ? 'WAITING' : 'ABSENT' };
}

function electorVote(motion: OrganizationMotion, entry: MotionRosterEntry): ElectorVote {
  if (motion.proceedings === null) return legacyVote(motion, entry);
  const act = motion.ballotActs.find((item) => item.voter.participationId === entry.participationId);
  if (act === undefined) {
    if (!isElector(entry)) return { kind: 'NOT_VOTING' };
    return { kind: motion.state === 'OPEN' ? 'WAITING' : 'NOT_STARTED' };
  }
  return actVote(act);
}

/** The name the record carries (it survives the member leaving), else the one the ledger knows. */
function electorName(motion: OrganizationMotion, entry: MotionRosterEntry, nameOf: ParticipantNamer): string {
  const id = entry.participationId;
  const named: readonly NamedActor[] = [
    ...motion.opinions.map((item) => item.author),
    ...motion.ballotActs.map((item) => item.voter),
    ...motion.exclusions.map((item) => item.member),
  ];
  return named.find((actor) => actor.participationId === id && actor.displayName !== null)?.displayName ?? nameOf(id, entry.profileId);
}

/** Electors first, then those listed but not counted, the leader under recall last. */
function listOrder(elector: VoteElector): number {
  if (elector.marks.includes('SUBJECT')) return 2;
  return elector.vote.kind === 'NOT_VOTING' ? 1 : 0;
}

export function recallElectors(motion: OrganizationMotion, nameOf: ParticipantNamer): readonly VoteElector[] {
  const excluded = new Set(motion.exclusions.map((item) => item.member.participationId));
  const electors = motion.roster.map((entry): VoteElector => {
    const unresponsive = excluded.has(entry.participationId);
    return {
      id: entry.participationId,
      name: electorName(motion, entry, nameOf),
      affiliation: null,
      marks: electorMarks(entry, unresponsive),
      opinion: electorOpinion(motion, entry, unresponsive),
      vote: electorVote(motion, entry),
    };
  });
  return [...electors].sort((left, right) => listOrder(left) - listOrder(right));
}

/** Everything of the vote record a team recall supplies, except what followed it and the clock. */
export function recallVoteModel(t: TFunction, motion: OrganizationMotion, nameOf: ParticipantNamer): Omit<VoteRecordProps, 'followUps' | 'nowMs'> {
  const subject = motion.incumbentParticipationId === null ? '' : nameOf(motion.incumbentParticipationId, motion.incumbentProfileId);
  return {
    title: t('organizationGovernance.motion.recallTitle', { name: subject }),
    grounds: recallGrounds(t, motion),
    timeline: recallTimeline(motion),
    thresholds: { electorate: motion.electorateCount, quorum: motion.requiredQuorum, minYes: motion.minimumYesVotes },
    outcome: recallOutcome(t, motion, subject),
    electors: recallElectors(motion, nameOf),
  };
}
