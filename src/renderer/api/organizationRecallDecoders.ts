import { WireDecodeError, decodeArray, expectEnum, expectInteger, expectNonEmptyString, expectRecord } from '../../shared/decode';
import { expectUuid, field, nullableField, type FieldDecoder } from './nativeOrganizationDecoders';
import type { MotionRosterEntry, MotionVoidReason } from './organizationGovernanceTypes';
import type {
  NamedActor,
  PoorMissionResultFacts,
  RecallActKind,
  RecallBallotAct,
  RecallExclusion,
  RecallExclusionReason,
  GroundsOf,
  RecallInvalidCode,
  RecallOpinion,
  RecallOrigin,
  RecallPhase,
  ProceedingsOf,
  RecallReview,
  RecallReviewCause,
  RecallSignal,
  RecallSignalCloseReason,
  RecallSignalKind,
  RecallSignalState,
  RecallVoidCause,
} from './organizationRecallTypes';
import { decodeGovernanceTurn } from './organizationSuccessionDecoders';
import type { GovernanceTurn } from './organizationSuccessionTypes';

const SIGNAL_KINDS: readonly RecallSignalKind[] = ['POOR_MISSION_RESULT'];
const SIGNAL_STATES: readonly RecallSignalState[] = ['PENDING', 'OPENED', 'ESCALATED', 'COVERED', 'DISMISSED'];
const CLOSE_REASONS: readonly RecallSignalCloseReason[] = [
  'RECALLED',
  'RETAINED',
  'KEPT',
  'REPLACED',
  'COVERED_BY_OPEN_RECALL',
  'COVERED_BY_RETENTION',
  'LEADERSHIP_CHANGED',
  'TEAM_RETIRED',
  'ORGANIZATION_ARCHIVED',
];
const ORIGINS: readonly RecallOrigin[] = ['SIGNAL', 'OWNER_REQUEST'];
const PHASES: readonly RecallPhase[] = ['OPINIONS', 'BALLOTS'];
const VOID_CAUSES: readonly RecallVoidCause[] = ['NOT_RUN'];
const ACT_KINDS: readonly RecallActKind[] = ['YES', 'NO', 'ABSTAIN', 'INVALID'];
const INVALID_CODES: readonly RecallInvalidCode[] = ['MALFORMED_REPLY', 'NO_REPLY', 'ACTOR_SKIPPED'];
const EXCLUSION_REASONS: readonly RecallExclusionReason[] = ['UNRESPONSIVE'];
const REVIEW_CAUSES: readonly RecallReviewCause[] = ['RETAINED_BEFORE', 'TEAM_TOO_SMALL'];

function enumOf<T extends string>(allowed: readonly T[]): FieldDecoder<T> {
  return (value, path) => expectEnum(value, path, allowed);
}

function listOf<T>(decode: FieldDecoder<T>): FieldDecoder<readonly T[]> {
  return (value, path) => decodeArray(value, path, decode);
}

const nonNegativeInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 0 });
const positiveInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 1 });

/** Agent- or owner-written text (the server bounds its length): never blank. */
export const writtenText: FieldDecoder<string> = (value, path) => {
  const text = expectNonEmptyString(value, path);
  if (text.trim().length === 0) throw new WireDecodeError(path, 'must not be blank');
  return text;
};

function check(condition: boolean, path: string, message: string): void {
  if (!condition) throw new WireDecodeError(path, message);
}

export function decodeNamedActor(value: unknown, path: string): NamedActor {
  const rec = expectRecord(value, path);
  return {
    participationId: field(rec, 'participationId', path, expectUuid),
    profileId: field(rec, 'profileId', path, expectUuid),
    displayName: nullableField(rec, 'displayName', path, expectNonEmptyString),
  };
}

function decodePoorMissionResultFacts(value: unknown, path: string): PoorMissionResultFacts {
  const rec = expectRecord(value, path);
  const facts: PoorMissionResultFacts = {
    missionId: field(rec, 'missionId', path, expectUuid),
    dispositionId: field(rec, 'dispositionId', path, expectUuid),
    planId: field(rec, 'planId', path, expectUuid),
    planRevision: field(rec, 'planRevision', path, positiveInt),
    acceptedStars: field(rec, 'acceptedStars', path, nonNegativeInt),
    totalStars: field(rec, 'totalStars', path, positiveInt),
    obligations: field(rec, 'obligations', path, positiveInt),
    planStartedAtMs: field(rec, 'planStartedAtMs', path, nonNegativeInt),
    decidedAtMs: field(rec, 'decidedAtMs', path, nonNegativeInt),
  };
  check(facts.acceptedStars <= facts.totalStars, `${path}.acceptedStars`, 'exceeds the total stars');
  return facts;
}

export function decodeRecallSignal(value: unknown, path: string): RecallSignal {
  const rec = expectRecord(value, path);
  const signal: RecallSignal = {
    signalId: field(rec, 'signalId', path, expectUuid),
    kind: field(rec, 'kind', path, enumOf(SIGNAL_KINDS)),
    groundsKey: field(rec, 'groundsKey', path, expectUuid),
    leaderParticipationId: field(rec, 'leaderParticipationId', path, expectUuid),
    leadershipRevision: field(rec, 'leadershipRevision', path, positiveInt),
    facts: field(rec, 'facts', path, decodePoorMissionResultFacts),
    detectedAtMs: field(rec, 'detectedAtMs', path, nonNegativeInt),
    state: field(rec, 'state', path, enumOf(SIGNAL_STATES)),
    motionId: nullableField(rec, 'motionId', path, expectUuid),
    decisionId: nullableField(rec, 'decisionId', path, expectUuid),
    closeReason: nullableField(rec, 'closeReason', path, enumOf(CLOSE_REASONS)),
    retryAfterMs: nullableField(rec, 'retryAfterMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
  };
  check(signal.groundsKey === signal.facts.missionId, `${path}.facts.missionId`, 'is not the mission the signal is about');
  check(signal.state !== 'PENDING' || (signal.closedAtMs === null && signal.closeReason === null), `${path}.closedAtMs`, 'a pending signal is not closed');
  return signal;
}

/** A SIGNAL vote carries its signal and no owner grounds; an owner's request carries no signal. */
function decodeGrounds<S>(rec: Record<string, unknown>, path: string, decodeSignal: FieldDecoder<S>): GroundsOf<S> {
  const origin = field(rec, 'origin', path, enumOf(ORIGINS));
  const signal = nullableField(rec, 'signal', path, decodeSignal);
  const ownerGrounds = nullableField(rec, 'ownerGrounds', path, writtenText);
  if (origin === 'SIGNAL') {
    if (signal === null || ownerGrounds !== null) throw new WireDecodeError(`${path}.signal`, 'a signal recall carries exactly its signal');
    return { origin, signal, ownerGrounds: null };
  }
  if (signal !== null) throw new WireDecodeError(`${path}.signal`, 'an owner request carries no signal');
  return { origin, signal: null, ownerGrounds };
}

/** Proceedings of an agent-run vote (the wire reuses the shape for the Orchestrator vote with its own signal). */
export function decodeProceedingsWith<S>(decodeSignal: FieldDecoder<S>): FieldDecoder<ProceedingsOf<S>> {
  return (value, path) => decodeProceedingsOf(value, path, decodeSignal);
}

function decodeProceedingsOf<S>(value: unknown, path: string, decodeSignal: FieldDecoder<S>): ProceedingsOf<S> {
  const rec = expectRecord(value, path);
  const proceedings: ProceedingsOf<S> = {
    ...decodeGrounds(rec, path, decodeSignal),
    phase: field(rec, 'phase', path, enumOf(PHASES)),
    opinionsDeadlineMs: field(rec, 'opinionsDeadlineMs', path, nonNegativeInt),
    ballotsDeadlineMs: field(rec, 'ballotsDeadlineMs', path, nonNegativeInt),
    ballotsStartedAtMs: nullableField(rec, 'ballotsStartedAtMs', path, nonNegativeInt),
    voidCause: nullableField(rec, 'voidCause', path, enumOf(VOID_CAUSES)),
  };
  check(proceedings.opinionsDeadlineMs < proceedings.ballotsDeadlineMs, `${path}.ballotsDeadlineMs`, 'must follow the opinions deadline');
  check((proceedings.phase === 'BALLOTS') === (proceedings.ballotsStartedAtMs !== null), `${path}.ballotsStartedAtMs`, 'is set exactly once the ballots phase began');
  return proceedings;
}

export function decodeOpinion(value: unknown, path: string): RecallOpinion {
  const rec = expectRecord(value, path);
  return {
    author: field(rec, 'author', path, decodeNamedActor),
    turnId: field(rec, 'turnId', path, expectUuid),
    opinion: field(rec, 'opinion', path, writtenText),
    recordedAtMs: field(rec, 'recordedAtMs', path, nonNegativeInt),
  };
}

/** A vote names no invalid code and has a turn; NO and ABSTAIN give a reason; INVALID says why. */
export function decodeBallotAct(value: unknown, path: string): RecallBallotAct {
  const rec = expectRecord(value, path);
  const voter = field(rec, 'voter', path, decodeNamedActor);
  const recordedAtMs = field(rec, 'recordedAtMs', path, nonNegativeInt);
  const kind = field(rec, 'kind', path, enumOf(ACT_KINDS));
  const turnId = nullableField(rec, 'turnId', path, expectUuid);
  const reason = nullableField(rec, 'reason', path, writtenText);
  const invalidCode = nullableField(rec, 'invalidCode', path, enumOf(INVALID_CODES));
  if (kind === 'INVALID') {
    if (invalidCode === null) throw new WireDecodeError(`${path}.invalidCode`, 'an invalid ballot says why');
    return { voter, recordedAtMs, kind, turnId, reason, invalidCode };
  }
  if (invalidCode !== null) throw new WireDecodeError(`${path}.invalidCode`, 'only an invalid ballot has one');
  if (turnId === null) throw new WireDecodeError(`${path}.turnId`, 'a vote is cast by an agent turn');
  if (kind === 'YES') return { voter, recordedAtMs, kind, turnId, reason, invalidCode };
  if (reason === null) throw new WireDecodeError(`${path}.reason`, 'opposing or abstaining requires a reason');
  return { voter, recordedAtMs, kind, turnId, reason, invalidCode };
}

export function decodeExclusion(value: unknown, path: string): RecallExclusion {
  const rec = expectRecord(value, path);
  return {
    member: field(rec, 'member', path, decodeNamedActor),
    reason: field(rec, 'reason', path, enumOf(EXCLUSION_REASONS)),
  };
}

export function decodeRecallReview(value: unknown, path: string): RecallReview {
  const rec = expectRecord(value, path);
  const review: RecallReview = {
    decisionId: field(rec, 'decisionId', path, expectUuid),
    cause: field(rec, 'cause', path, enumOf(REVIEW_CAUSES)),
    leaderParticipationId: field(rec, 'leaderParticipationId', path, expectUuid),
    leadershipRevision: field(rec, 'leadershipRevision', path, positiveInt),
    signal: field(rec, 'signal', path, decodeRecallSignal),
    priorMotionId: nullableField(rec, 'priorMotionId', path, expectUuid),
    priorDecisionId: nullableField(rec, 'priorDecisionId', path, expectUuid),
  };
  check(review.cause === 'RETAINED_BEFORE' || (review.priorMotionId === null && review.priorDecisionId === null), `${path}.priorMotionId`, 'only a review after a retention cites one');
  return review;
}

/** The recall record of a motion read: how it runs and what each elector said and did. */
export interface RecallRecord {
  readonly proceedings: ProceedingsOf<RecallSignal> | null;
  readonly opinions: readonly RecallOpinion[];
  readonly ballotActs: readonly RecallBallotAct[];
  readonly exclusions: readonly RecallExclusion[];
  readonly turns: readonly GovernanceTurn[];
  readonly invalidCount: number;
}

export function decodeRecallRecord(rec: Record<string, unknown>, path: string): RecallRecord {
  return {
    proceedings: nullableField(rec, 'proceedings', path, decodeProceedingsWith(decodeRecallSignal)),
    opinions: field(rec, 'opinions', path, listOf(decodeOpinion)),
    ballotActs: field(rec, 'ballotActs', path, listOf(decodeBallotAct)),
    exclusions: field(rec, 'exclusions', path, listOf(decodeExclusion)),
    turns: field(rec, 'turns', path, listOf(decodeGovernanceTurn)),
    invalidCount: field(rec, 'invalidCount', path, nonNegativeInt),
  };
}

/** Each participation at most once in a list, and only from the frozen roster. */
function checkRosterMembers(roster: ReadonlySet<string>, ids: readonly string[], path: string): void {
  check(new Set(ids).size === ids.length, path, 'names a member twice');
  check(ids.every((id) => roster.has(id)), path, 'names someone outside the roster');
}

interface RecallShape extends RecallRecord {
  readonly kind: 'RECALL' | 'SUCCESSOR_ELECTION';
  readonly voidReason: MotionVoidReason | null;
  readonly roster: readonly MotionRosterEntry[];
}

/**
 * A legacy motion has no agent record at all. An agent-driven recall names only roster members, once each,
 * counts its INVALID ballots, and is NOT_RUN exactly when its proceedings say so.
 */
export function checkRecallRecord(motion: RecallShape, path: string): void {
  const { proceedings } = motion;
  if (proceedings === null) {
    const empty = motion.opinions.length + motion.ballotActs.length + motion.exclusions.length + motion.turns.length + motion.invalidCount === 0;
    check(empty && motion.voidReason !== 'NOT_RUN', path, 'a legacy motion has no agent record');
    return;
  }
  check(motion.kind === 'RECALL', `${path}.proceedings`, 'only a recall has proceedings');
  const roster = new Set(motion.roster.map((entry) => entry.participationId));
  checkRosterMembers(roster, motion.opinions.map((item) => item.author.participationId), `${path}.opinions`);
  checkRosterMembers(roster, motion.ballotActs.map((item) => item.voter.participationId), `${path}.ballotActs`);
  checkRosterMembers(roster, motion.exclusions.map((item) => item.member.participationId), `${path}.exclusions`);
  const invalid = motion.ballotActs.filter((act) => act.kind === 'INVALID').length;
  check(invalid === motion.invalidCount, `${path}.invalidCount`, 'does not count the invalid ballots');
  check((proceedings.voidCause === 'NOT_RUN') === (motion.voidReason === 'NOT_RUN'), `${path}.voidReason`, 'is NOT_RUN exactly when the proceedings say so');
}
