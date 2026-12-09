import {
  WireDecodeError,
  decodeArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectRecord,
} from '../../shared/decode';
import { decodeLeadership, expectUuid, field, nullableField, type FieldDecoder } from './nativeOrganizationDecoders';
import type {
  BallotChoice,
  ElectionOutcome,
  MotionBallot,
  MotionKind,
  MotionOutcome,
  MotionRosterEntry,
  MotionState,
  MotionTally,
  MotionVoidReason,
  OrganizationGovernanceMutationResponse,
  OrganizationMotion,
  OrganizationSuccessorAdvanceResponse,
  OrganizationMotionSummary,
  OrganizationTeamGovernance,
  OrganizationTeamGovernanceState,
  RecallOutcome,
  RosterPosition,
  VoterEligibility,
} from './organizationGovernanceTypes';
import type { SuccessorStanding } from './organizationSuccessionTypes';
import {
  decodeOwnerDecision,
  decodeSelectionSummary,
  decodeSuccessorAdvanceResult,
  decodeSuccessorPolicy,
  decodeSuccessorWaiting,
} from './organizationSuccessionDecoders';

const MOTION_KINDS: readonly MotionKind[] = ['RECALL', 'SUCCESSOR_ELECTION'];
const MOTION_STATES: readonly MotionState[] = ['OPEN', 'CLOSED'];
const RECALL_OUTCOMES: readonly RecallOutcome[] = ['RECALLED', 'RETAINED', 'INVALIDATED'];
const ELECTION_OUTCOMES: readonly ElectionOutcome[] = ['ELECTED', 'NOT_ELECTED', 'NO_QUORUM'];
const MOTION_OUTCOMES: readonly MotionOutcome[] = [...RECALL_OUTCOMES, ...ELECTION_OUTCOMES, 'VOIDED'];
const VOID_REASONS: readonly MotionVoidReason[] = ['LEADERSHIP_CHANGED', 'NOMINEE_LEFT', 'TEAM_RETIRED'];
const POSITIONS: readonly RosterPosition[] = ['INCUMBENT', 'NOMINEE', 'MEMBER'];
const ELIGIBILITIES: readonly VoterEligibility[] = ['TENURE', 'FINALIZED_PERFORMANCE', 'INELIGIBLE', 'EXCLUDED_INCUMBENT'];
const CHOICES: readonly BallotChoice[] = ['YES', 'NO', 'ABSTAIN'];
const STANDINGS: readonly SuccessorStanding[] = [
  'NOT_APPLICABLE',
  'NO_QUALIFIED_MEMBER',
  'SELECTION_DUE',
  'SELECTION_OPEN',
  'WAITING_REOPEN',
  'OWNER_DECISION_DUE',
  'OWNER_DECISION_OPEN',
];

function enumOf<T extends string>(allowed: readonly T[]): FieldDecoder<T> {
  return (value, path) => expectEnum(value, path, allowed);
}

const nonNegativeInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 0 });
const positiveInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 1 });
/** Team cap: at most 8 registered members, so at most 8 voters. */
const memberCount: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 1, max: 8 });

function listOf<T>(decode: FieldDecoder<T>): FieldDecoder<readonly T[]> {
  return (value, path) => decodeArray(value, path, decode);
}

function decodeTally(value: unknown, path: string): MotionTally {
  const rec = expectRecord(value, path);
  return {
    yesCount: field(rec, 'yesCount', path, nonNegativeInt),
    noCount: field(rec, 'noCount', path, nonNegativeInt),
    abstainCount: field(rec, 'abstainCount', path, nonNegativeInt),
    absentCount: field(rec, 'absentCount', path, nonNegativeInt),
  };
}

function decodeRosterEntry(value: unknown, path: string): MotionRosterEntry {
  const rec = expectRecord(value, path);
  const entry: MotionRosterEntry = {
    participationId: field(rec, 'participationId', path, expectUuid),
    profileId: field(rec, 'profileId', path, expectUuid),
    joinedAtMs: field(rec, 'joinedAtMs', path, nonNegativeInt),
    joined: field(rec, 'joined', path, expectBoolean),
    position: field(rec, 'position', path, enumOf(POSITIONS)),
    eligibility: field(rec, 'eligibility', path, enumOf(ELIGIBILITIES)),
    performanceDispositionId: nullableField(rec, 'performanceDispositionId', path, expectUuid),
    acceptedWeight: nullableField(rec, 'acceptedWeight', path, nonNegativeInt),
    obligationWeight: nullableField(rec, 'obligationWeight', path, nonNegativeInt),
  };
  const performance = [entry.performanceDispositionId, entry.acceptedWeight, entry.obligationWeight];
  if (performance.some((item) => item === null) && performance.some((item) => item !== null)) {
    throw new WireDecodeError(path, 'performance figures must be all present or all absent');
  }
  if (entry.eligibility === 'FINALIZED_PERFORMANCE' && entry.performanceDispositionId === null) {
    throw new WireDecodeError(`${path}.performanceDispositionId`, 'eligibility by performance must cite it');
  }
  return entry;
}

function decodeBallot(value: unknown, path: string): MotionBallot {
  const rec = expectRecord(value, path);
  return {
    voterParticipationId: field(rec, 'voterParticipationId', path, expectUuid),
    voterProfileId: field(rec, 'voterProfileId', path, expectUuid),
    sequence: field(rec, 'sequence', path, positiveInt),
    choice: field(rec, 'choice', path, enumOf(CHOICES)),
    recordedAtMs: field(rec, 'recordedAtMs', path, nonNegativeInt),
  };
}

/** RECALL names an incumbent and no nominee; a successor election names a nominee and no incumbent. */
function checkKindShape(motion: OrganizationMotion, path: string): void {
  const recall = motion.kind === 'RECALL';
  if ((motion.incumbentParticipationId !== null) !== recall || (motion.nomineeParticipationId !== null) === recall) {
    throw new WireDecodeError(path, 'incumbent and nominee do not match the motion kind');
  }
  const kindOutcomes: readonly MotionOutcome[] = recall ? RECALL_OUTCOMES : ELECTION_OUTCOMES;
  if (motion.outcome !== null && motion.outcome !== 'VOIDED' && !kindOutcomes.includes(motion.outcome)) {
    throw new WireDecodeError(`${path}.outcome`, 'is not an outcome of this motion kind');
  }
}

/** A closed motion has an outcome, and a tally covering the electorate unless it was voided. */
function checkClosedShape(motion: OrganizationMotion, path: string): void {
  if (motion.outcome === null || motion.closedAtMs === null) throw new WireDecodeError(path, 'a closed motion has an outcome');
  const { tally } = motion;
  if ((tally === null) !== (motion.outcome === 'VOIDED')) {
    throw new WireDecodeError(`${path}.tally`, 'is present exactly when the motion closed by a count');
  }
  if (tally !== null && tally.yesCount + tally.noCount + tally.abstainCount + tally.absentCount !== motion.electorateCount) {
    throw new WireDecodeError(`${path}.tally`, 'does not cover the electorate');
  }
}

/** OPEN has no result; CLOSED is checked by `checkClosedShape`. */
function checkStateShape(motion: OrganizationMotion, path: string): void {
  if (motion.deadlineAtMs <= motion.openedAtMs) throw new WireDecodeError(`${path}.deadlineAtMs`, 'must follow openedAtMs');
  if ((motion.outcome === 'VOIDED') !== (motion.voidReason !== null)) {
    throw new WireDecodeError(`${path}.voidReason`, 'is set exactly when the motion is voided');
  }
  if (motion.state === 'CLOSED') {
    checkClosedShape(motion, path);
    return;
  }
  if (motion.outcome !== null || motion.closedAtMs !== null || motion.tally !== null) {
    throw new WireDecodeError(path, 'an open motion has no result');
  }
}

function decodeMotion(value: unknown, path: string): OrganizationMotion {
  const rec = expectRecord(value, path);
  const motion: OrganizationMotion = {
    motionId: field(rec, 'motionId', path, expectUuid),
    organizationId: field(rec, 'organizationId', path, expectUuid),
    teamId: field(rec, 'teamId', path, expectUuid),
    kind: field(rec, 'kind', path, enumOf(MOTION_KINDS)),
    state: field(rec, 'state', path, enumOf(MOTION_STATES)),
    revision: field(rec, 'revision', path, (v, p) => expectInteger(v, p, { min: 1, max: 2 })),
    leadershipRevisionAtOpen: field(rec, 'leadershipRevisionAtOpen', path, positiveInt),
    leadershipRevisionAfter: nullableField(rec, 'leadershipRevisionAfter', path, positiveInt),
    incumbentParticipationId: nullableField(rec, 'incumbentParticipationId', path, expectUuid),
    incumbentProfileId: nullableField(rec, 'incumbentProfileId', path, expectUuid),
    nomineeParticipationId: nullableField(rec, 'nomineeParticipationId', path, expectUuid),
    nomineeProfileId: nullableField(rec, 'nomineeProfileId', path, expectUuid),
    registeredMemberCount: field(rec, 'registeredMemberCount', path, memberCount),
    incumbentIncluded: field(rec, 'incumbentIncluded', path, expectBoolean),
    electorateCount: field(rec, 'electorateCount', path, memberCount),
    requiredQuorum: field(rec, 'requiredQuorum', path, positiveInt),
    minimumYesVotes: field(rec, 'minimumYesVotes', path, positiveInt),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    deadlineAtMs: field(rec, 'deadlineAtMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
    outcome: nullableField(rec, 'outcome', path, enumOf(MOTION_OUTCOMES)),
    voidReason: nullableField(rec, 'voidReason', path, enumOf(VOID_REASONS)),
    lockoutUntilMs: nullableField(rec, 'lockoutUntilMs', path, nonNegativeInt),
    tally: nullableField(rec, 'tally', path, decodeTally),
    roster: field(rec, 'roster', path, listOf(decodeRosterEntry)),
    ballots: field(rec, 'ballots', path, listOf(decodeBallot)),
  };
  checkKindShape(motion, path);
  checkStateShape(motion, path);
  return motion;
}

function decodeSummary(value: unknown, path: string): OrganizationMotionSummary {
  const rec = expectRecord(value, path);
  return {
    motionId: field(rec, 'motionId', path, expectUuid),
    kind: field(rec, 'kind', path, enumOf(MOTION_KINDS)),
    state: field(rec, 'state', path, enumOf(MOTION_STATES)),
    outcome: nullableField(rec, 'outcome', path, enumOf(MOTION_OUTCOMES)),
    voidReason: nullableField(rec, 'voidReason', path, enumOf(VOID_REASONS)),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    deadlineAtMs: field(rec, 'deadlineAtMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
    lockoutUntilMs: nullableField(rec, 'lockoutUntilMs', path, nonNegativeInt),
  };
}

/**
 * The open motion, selection and owner decision reported as current must all be OPEN; the owner decision
 * comes exactly with OWNER_DECISION_OPEN and the waiting reason exactly with WAITING_REOPEN (one server read).
 */
function decodeGovernanceState(value: unknown, path: string): OrganizationTeamGovernanceState {
  const rec = expectRecord(value, path);
  const state: OrganizationTeamGovernanceState = {
    openMotion: nullableField(rec, 'openMotion', path, decodeSummary),
    recallLockedUntilMs: nullableField(rec, 'recallLockedUntilMs', path, nonNegativeInt),
    openSelection: nullableField(rec, 'openSelection', path, decodeSelectionSummary),
    ownerDecision: nullableField(rec, 'ownerDecision', path, decodeOwnerDecision),
    successorStanding: field(rec, 'successorStanding', path, enumOf(STANDINGS)),
    successorWaiting: nullableField(rec, 'successorWaiting', path, decodeSuccessorWaiting),
    successorPolicy: field(rec, 'successorPolicy', path, decodeSuccessorPolicy),
  };
  const paired: readonly [string, boolean, SuccessorStanding][] = [
    ['ownerDecision', state.ownerDecision !== null, 'OWNER_DECISION_OPEN'],
    ['successorWaiting', state.successorWaiting !== null, 'WAITING_REOPEN'],
  ];
  for (const [key, present, standing] of paired) {
    if (present !== (state.successorStanding === standing)) {
      throw new WireDecodeError(`${path}.${key}`, `must be present exactly when successorStanding is ${standing}`);
    }
  }
  const current: readonly [string, string | undefined][] = [
    ['openMotion', state.openMotion?.state],
    ['openSelection', state.openSelection?.state],
    ['ownerDecision', state.ownerDecision?.state],
  ];
  for (const [key, itemState] of current) {
    if (itemState !== undefined && itemState !== 'OPEN') throw new WireDecodeError(`${path}.${key}.state`, 'must be OPEN');
  }
  return state;
}

interface MotionScope {
  readonly organizationId: string;
  readonly teamId: string;
  readonly motionId?: string | undefined;
}

function sameId(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function expectScope(motion: OrganizationMotion, scope: MotionScope, path: string): void {
  if (!sameId(motion.organizationId, scope.organizationId) || !sameId(motion.teamId, scope.teamId)) {
    throw new WireDecodeError(path, 'motion belongs to another organization or team');
  }
  if (scope.motionId !== undefined && !sameId(motion.motionId, scope.motionId)) {
    throw new WireDecodeError(`${path}.motionId`, 'does not match the requested motion');
  }
}

function decodeTeamGovernance(value: unknown, path: string, expectedTeamId: string): OrganizationTeamGovernance {
  const rec = expectRecord(value, path);
  const teamId = field(rec, 'teamId', path, expectNonEmptyString);
  if (!sameId(teamId, expectedTeamId)) {
    throw new WireDecodeError(`${path}.teamId`, 'does not match the requested team');
  }
  return {
    teamId,
    leadership: field(rec, 'leadership', path, decodeLeadership),
    governance: field(rec, 'governance', path, decodeGovernanceState),
    motions: field(rec, 'motions', path, listOf(decodeSummary)),
    selections: field(rec, 'selections', path, listOf(decodeSelectionSummary)),
  };
}

export function decodeOrganizationTeamGovernance(value: unknown, expectedTeamId: string): OrganizationTeamGovernance {
  return decodeTeamGovernance(value, 'orchestration.organizationGovernance', expectedTeamId);
}

export function decodeOrganizationSuccessorAdvance(
  value: unknown,
  scope: { readonly teamId: string; readonly requestId: string },
): OrganizationSuccessorAdvanceResponse {
  const path = 'orchestration.organizationSuccessorAdvance';
  const rec = expectRecord(value, path);
  const advance = field(rec, 'advance', path, decodeSuccessorAdvanceResult);
  if (!sameId(advance.requestId, scope.requestId)) {
    throw new WireDecodeError(`${path}.advance.requestId`, 'does not match the request');
  }
  return {
    advance,
    governance: field(rec, 'governance', path, (item, itemPath) => decodeTeamGovernance(item, itemPath, scope.teamId)),
  };
}

export function decodeOrganizationMotionDetail(value: unknown, scope: MotionScope): OrganizationMotion {
  const path = 'orchestration.organizationMotion';
  const rec = expectRecord(value, path);
  const motion = field(rec, 'motion', path, decodeMotion);
  expectScope(motion, scope, `${path}.motion`);
  return motion;
}

export function decodeOrganizationGovernanceMutation(
  value: unknown,
  scope: MotionScope,
): OrganizationGovernanceMutationResponse {
  const path = 'orchestration.organizationGovernanceMutation';
  const rec = expectRecord(value, path);
  const motion = field(rec, 'motion', path, decodeMotion);
  expectScope(motion, scope, `${path}.motion`);
  return {
    motion,
    leadership: field(rec, 'leadership', path, decodeLeadership),
    replayed: field(rec, 'replayed', path, expectBoolean),
  };
}
