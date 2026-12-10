import { WireDecodeError, decodeArray, expectBoolean, expectEnum, expectInteger, expectNonEmptyString, expectRecord } from '../../shared/decode';
import { expectUuid, field, nullableField, type FieldDecoder } from './nativeOrganizationDecoders';
import { decodeTally } from './organizationGovernanceDecoders';
import { decodeBallotAct, decodeExclusion, decodeNamedActor, decodeOpinion, decodeProceedingsWith, writtenText } from './organizationRecallDecoders';
import type { RecallSignalState } from './organizationRecallTypes';
import { DISQUALIFIED_REASONS, decodeGovernanceActor, decodeGovernanceTurn, decodeStatement, decodeSuccessorPolicy } from './organizationSuccessionDecoders';
import type { OwnerDecisionState, SelectionPhase } from './organizationSuccessionTypes';
import type {
  AppointmentCandidate,
  ElectorStanding,
  LeaderCandidateBlock,
  LeaderDisqualifiedReason,
  MemberCandidacy,
  MemberEligibility,
  MemberFixedRole,
  MemberResult,
  OrchestratorAdvanceResponse,
  OrchestratorAdvanceResult,
  OrchestratorDecided,
  OrchestratorDecision,
  OrchestratorDecisionCause,
  OrchestratorDecisionKind,
  OrchestratorDecisionResolveResponse,
  OrchestratorDecisionSummary,
  OrchestratorElector,
  OrchestratorGovernance,
  OrchestratorHistory,
  OrchestratorMotion,
  OrchestratorMotionOutcome,
  OrchestratorMotionSummary,
  OrchestratorNotSelectedReason,
  OrchestratorPolicy,
  OrchestratorRecallOpenResponse,
  OrchestratorReplacement,
  OrchestratorResolution,
  OrchestratorReviewFacts,
  OrchestratorSeat,
  OrchestratorSeatRecord,
  OrchestratorSelection,
  OrchestratorSelectionMember,
  OrchestratorSelectionOutcome,
  OrchestratorSelectionSummary,
  OrchestratorSignal,
  OrchestratorSignalCloseReason,
  OrchestratorVoidReason,
  OrganizationLeader,
  PoorDirectResultFacts,
  VerifierMistake,
  VerifierStandingLostFacts,
} from './orchestratorGovernanceTypes';
import { checkOrchestratorGovernance, checkOrchestratorMotion, checkOrchestratorSelection, checkDecisionRetention } from './orchestratorGovernanceInvariants';

const SIGNAL_STATES: readonly RecallSignalState[] = ['PENDING', 'OPENED', 'ESCALATED', 'COVERED', 'DISMISSED'];
const CLOSE_REASONS: readonly OrchestratorSignalCloseReason[] = [
  'REPLACED', 'RETAINED', 'KEPT', 'COVERED_BY_OPEN_VOTE', 'COVERED_BY_RETENTION', 'COVERED_BY_REPLACEMENT', 'SEAT_CHANGED', 'ORGANIZATION_ARCHIVED',
];
const ELECTOR_STANDINGS: readonly ElectorStanding[] = ['COUNTED', 'UNRESPONSIVE'];
const CANDIDATE_BLOCKS: readonly LeaderCandidateBlock[] = ['OPEN_RECALL', 'OPEN_RECALL_REVIEW', 'UNRESPONSIVE'];
const LEADER_DISQUALIFIED: readonly LeaderDisqualifiedReason[] = ['NOT_EVALUABLE', 'BELOW_MINIMUM_WORK', 'NO_HIGH_DIFFICULTY_WORK', 'BELOW_MINIMUM_RATE'];
const MOTION_OUTCOMES: readonly OrchestratorMotionOutcome[] = ['REPLACE', 'RETAINED', 'VOIDED'];
const VOID_REASONS: readonly OrchestratorVoidReason[] = ['NOT_RUN', 'ORGANIZATION_ARCHIVED'];
const SELECTION_OUTCOMES: readonly OrchestratorSelectionOutcome[] = ['SELECTED', 'NOT_SELECTED', 'VOIDED'];
const NOT_SELECTED_REASONS: readonly OrchestratorNotSelectedReason[] = ['NO_STANDING_CANDIDATE', 'NO_ACCEPTED_CANDIDATE', 'EXACT_TIE', 'CANDIDATES_DROPPED', 'REFERRED_TO_OWNER'];
const ELIGIBILITIES: readonly MemberEligibility[] = ['ELIGIBLE', 'OPEN_RECALL', 'OPEN_RECALL_REVIEW', 'UNRESPONSIVE'];
const FIXED_ROLES: readonly MemberFixedRole[] = ['DECLINED_EARLIER', 'VERIFIED_EARLIER'];
const CANDIDACIES: readonly MemberCandidacy[] = ['STOOD', 'DECLINED', 'INVALID', 'NOT_RUN', 'PENDING'];
const VERIFIER_POOLS = ['NOT_QUALIFIED', 'DECLINED', 'EARLIER_ROUND'] as const;
const RESULTS: readonly MemberResult[] = ['ACCEPTED', 'NOT_ACCEPTED', 'DROPPED'];
const DECISION_KINDS: readonly OrchestratorDecisionKind[] = ['ORCHESTRATOR_REVIEW', 'ORCHESTRATOR_APPOINTMENT', 'ORCHESTRATOR_SELECTION_STALLED'];
const DECISION_CAUSES: readonly OrchestratorDecisionCause[] = ['RETAINED_BEFORE', 'TOO_FEW_LEADERS', 'NO_DISINTERESTED_VERIFIER', 'FAILED_ROUNDS', 'NO_CANDIDATE'];
const DECISION_STATES: readonly OwnerDecisionState[] = ['OPEN', 'RESOLVED', 'SUPERSEDED'];
const RESOLUTIONS: readonly OrchestratorResolution[] = ['KEEP', 'REPLACE', 'APPOINT', 'KEEP_CURRENT', 'RETRY'];
const PHASES: readonly SelectionPhase[] = ['STATEMENTS', 'VERIFICATION'];
const STATES = ['OPEN', 'CLOSED'] as const;
const ORIGINS = ['SIGNAL', 'OWNER_REQUEST'] as const;

function enumOf<T extends string>(allowed: readonly T[]): FieldDecoder<T> {
  return (value, path) => expectEnum(value, path, allowed);
}

function listOf<T>(decode: FieldDecoder<T>): FieldDecoder<readonly T[]> {
  return (value, path) => decodeArray(value, path, decode);
}

const nonNegativeInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 0 });
const positiveInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 1 });

function sameId(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function decodePoorDirectResult(value: unknown, path: string): PoorDirectResultFacts {
  const rec = expectRecord(value, path);
  return {
    teamId: field(rec, 'teamId', path, expectUuid),
    teamName: nullableField(rec, 'teamName', path, expectNonEmptyString),
    leadershipRevision: field(rec, 'leadershipRevision', path, positiveInt),
    missionId: field(rec, 'missionId', path, expectUuid),
    dispositionId: field(rec, 'dispositionId', path, expectUuid),
    planId: field(rec, 'planId', path, expectUuid),
    planRevision: field(rec, 'planRevision', path, positiveInt),
    acceptedStars: field(rec, 'acceptedStars', path, nonNegativeInt),
    totalStars: field(rec, 'totalStars', path, nonNegativeInt),
    obligations: field(rec, 'obligations', path, nonNegativeInt),
    planStartedAtMs: field(rec, 'planStartedAtMs', path, nonNegativeInt),
    decidedAtMs: field(rec, 'decidedAtMs', path, nonNegativeInt),
  };
}

function decodeMistake(value: unknown, path: string): VerifierMistake {
  const rec = expectRecord(value, path);
  return {
    selectionId: field(rec, 'selectionId', path, expectUuid),
    teamId: field(rec, 'teamId', path, expectUuid),
    leader: field(rec, 'leader', path, decodeNamedActor),
    selectionOpenedAtMs: field(rec, 'selectionOpenedAtMs', path, nonNegativeInt),
    fact: field(rec, 'fact', path, enumOf(['RECALLED', 'REPLACED'] as const)),
    factId: field(rec, 'factId', path, expectUuid),
    factAtMs: field(rec, 'factAtMs', path, nonNegativeInt),
  };
}

function decodeStandingLost(value: unknown, path: string): VerifierStandingLostFacts {
  const rec = expectRecord(value, path);
  return { baselineMs: field(rec, 'baselineMs', path, nonNegativeInt), mistakes: field(rec, 'mistakes', path, listOf(decodeMistake)) };
}

/** The facts object is typed by the signal's kind. */
export function decodeOrchestratorSignal(value: unknown, path: string): OrchestratorSignal {
  const rec = expectRecord(value, path);
  const base = {
    signalId: field(rec, 'signalId', path, expectUuid),
    groundsKey: field(rec, 'groundsKey', path, expectUuid),
    seatRevision: field(rec, 'seatRevision', path, positiveInt),
    orchestratorParticipationId: field(rec, 'orchestratorParticipationId', path, expectUuid),
    detectedAtMs: field(rec, 'detectedAtMs', path, nonNegativeInt),
    state: field(rec, 'state', path, enumOf(SIGNAL_STATES)),
    motionId: nullableField(rec, 'motionId', path, expectUuid),
    decisionId: nullableField(rec, 'decisionId', path, expectUuid),
    closeReason: nullableField(rec, 'closeReason', path, enumOf(CLOSE_REASONS)),
    retryAfterMs: nullableField(rec, 'retryAfterMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
  };
  const kind = field(rec, 'kind', path, enumOf(['POOR_DIRECT_RESULT', 'VERIFIER_STANDING_LOST'] as const));
  if (kind === 'POOR_DIRECT_RESULT') return { ...base, kind, facts: field(rec, 'facts', path, decodePoorDirectResult) };
  return { ...base, kind, facts: field(rec, 'facts', path, decodeStandingLost) };
}

function decodeElector(value: unknown, path: string): OrchestratorElector {
  const rec = expectRecord(value, path);
  return {
    elector: field(rec, 'elector', path, decodeNamedActor),
    teamId: field(rec, 'teamId', path, expectUuid),
    teamName: nullableField(rec, 'teamName', path, expectNonEmptyString),
    leadershipRevisionAtOpen: field(rec, 'leadershipRevisionAtOpen', path, positiveInt),
    standing: field(rec, 'standing', path, enumOf(ELECTOR_STANDINGS)),
    stillLeader: field(rec, 'stillLeader', path, expectBoolean),
  };
}

function decodeMotion(value: unknown, path: string): OrchestratorMotion {
  const rec = expectRecord(value, path);
  const motion: OrchestratorMotion = {
    motionId: field(rec, 'motionId', path, expectUuid),
    organizationId: field(rec, 'organizationId', path, expectUuid),
    seatRevision: field(rec, 'seatRevision', path, positiveInt),
    subject: field(rec, 'subject', path, decodeNamedActor),
    state: field(rec, 'state', path, enumOf(STATES)),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
    electorateCount: field(rec, 'electorateCount', path, nonNegativeInt),
    requiredQuorum: field(rec, 'requiredQuorum', path, positiveInt),
    minimumYes: field(rec, 'minimumYes', path, positiveInt),
    outcome: nullableField(rec, 'outcome', path, enumOf(MOTION_OUTCOMES)),
    voidReason: nullableField(rec, 'voidReason', path, enumOf(VOID_REASONS)),
    tally: nullableField(rec, 'tally', path, decodeTally),
    invalidCount: field(rec, 'invalidCount', path, nonNegativeInt),
    electorate: field(rec, 'electorate', path, listOf(decodeElector)),
    proceedings: field(rec, 'proceedings', path, decodeProceedingsWith(decodeOrchestratorSignal)),
    opinions: field(rec, 'opinions', path, listOf(decodeOpinion)),
    ballotActs: field(rec, 'ballotActs', path, listOf(decodeBallotAct)),
    exclusions: field(rec, 'exclusions', path, listOf(decodeExclusion)),
    turns: field(rec, 'turns', path, listOf(decodeGovernanceTurn)),
  };
  checkOrchestratorMotion(motion, path);
  return motion;
}

function decodeMember(value: unknown, path: string): OrchestratorSelectionMember {
  const rec = expectRecord(value, path);
  return {
    leader: field(rec, 'leader', path, decodeNamedActor),
    teamId: field(rec, 'teamId', path, expectUuid),
    teamName: nullableField(rec, 'teamName', path, expectNonEmptyString),
    leadershipRevisionAtOpen: field(rec, 'leadershipRevisionAtOpen', path, positiveInt),
    joinedAtMs: field(rec, 'joinedAtMs', path, nonNegativeInt),
    acceptedCount: field(rec, 'acceptedCount', path, nonNegativeInt),
    highDifficultyAcceptedCount: field(rec, 'highDifficultyAcceptedCount', path, nonNegativeInt),
    acceptedWeight: field(rec, 'acceptedWeight', path, nonNegativeInt),
    assignedWeight: field(rec, 'assignedWeight', path, nonNegativeInt),
    disqualifiedReason: nullableField(rec, 'disqualifiedReason', path, enumOf(DISQUALIFIED_REASONS)),
    eligibility: field(rec, 'eligibility', path, enumOf(ELIGIBILITIES)),
    fixedRole: nullableField(rec, 'fixedRole', path, enumOf(FIXED_ROLES)),
    candidacy: nullableField(rec, 'candidacy', path, enumOf(CANDIDACIES)),
    verifierPool: nullableField(rec, 'verifierPool', path, enumOf(VERIFIER_POOLS)),
    mayVerify: nullableField(rec, 'mayVerify', path, expectBoolean),
    result: nullableField(rec, 'result', path, enumOf(RESULTS)),
    rank: nullableField(rec, 'rank', path, positiveInt),
    tied: field(rec, 'tied', path, expectBoolean),
    selected: field(rec, 'selected', path, expectBoolean),
  };
}

function decodeSelection(value: unknown, path: string): OrchestratorSelection {
  const rec = expectRecord(value, path);
  const selection: OrchestratorSelection = {
    selectionId: field(rec, 'selectionId', path, expectUuid),
    organizationId: field(rec, 'organizationId', path, expectUuid),
    replacementId: field(rec, 'replacementId', path, expectUuid),
    seatRevision: field(rec, 'seatRevision', path, positiveInt),
    round: field(rec, 'round', path, positiveInt),
    state: field(rec, 'state', path, enumOf(STATES)),
    phase: field(rec, 'phase', path, enumOf(PHASES)),
    verifier: nullableField(rec, 'verifier', path, decodeNamedActor),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    statementsDeadlineMs: field(rec, 'statementsDeadlineMs', path, nonNegativeInt),
    verificationDeadlineMs: field(rec, 'verificationDeadlineMs', path, nonNegativeInt),
    verificationStartedAtMs: nullableField(rec, 'verificationStartedAtMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
    outcome: nullableField(rec, 'outcome', path, enumOf(SELECTION_OUTCOMES)),
    notSelectedReason: nullableField(rec, 'notSelectedReason', path, enumOf(NOT_SELECTED_REASONS)),
    voidReason: nullableField(rec, 'voidReason', path, enumOf(VOID_REASONS)),
    selected: nullableField(rec, 'selected', path, decodeNamedActor),
    countsAsFailedRound: nullableField(rec, 'countsAsFailedRound', path, expectBoolean),
    members: field(rec, 'members', path, listOf(decodeMember)),
    statements: field(rec, 'statements', path, listOf(decodeStatement)),
    turns: field(rec, 'turns', path, listOf(decodeGovernanceTurn)),
  };
  checkOrchestratorSelection(selection, path);
  return selection;
}

function decodeReview(value: unknown, path: string): OrchestratorReviewFacts {
  const rec = expectRecord(value, path);
  return {
    signal: nullableField(rec, 'signal', path, decodeOrchestratorSignal),
    ownerGrounds: nullableField(rec, 'ownerGrounds', path, writtenText),
    priorMotion: nullableField(rec, 'priorMotion', path, decodeMotion),
    priorDecisionId: nullableField(rec, 'priorDecisionId', path, expectUuid),
  };
}

function decodeCandidate(value: unknown, path: string): AppointmentCandidate {
  const rec = expectRecord(value, path);
  return { member: field(rec, 'member', path, decodeMember), statement: field(rec, 'statement', path, decodeStatement) };
}

function decodeAppointment(value: unknown, path: string): NonNullable<OrchestratorDecision['appointment']> {
  const rec = expectRecord(value, path);
  return { selectionId: field(rec, 'selectionId', path, expectUuid), candidates: field(rec, 'candidates', path, listOf(decodeCandidate)) };
}

function decodeStalled(value: unknown, path: string): NonNullable<OrchestratorDecision['stalled']> {
  const rec = expectRecord(value, path);
  return { failedRounds: field(rec, 'failedRounds', path, nonNegativeInt), lastSelectionId: nullableField(rec, 'lastSelectionId', path, expectUuid) };
}

export function decodeDecision(value: unknown, path: string): OrchestratorDecision {
  const rec = expectRecord(value, path);
  const decision: OrchestratorDecision = {
    decisionId: field(rec, 'decisionId', path, expectUuid),
    kind: field(rec, 'kind', path, enumOf(DECISION_KINDS)),
    cause: field(rec, 'cause', path, enumOf(DECISION_CAUSES)),
    state: field(rec, 'state', path, enumOf(DECISION_STATES)),
    seatRevision: field(rec, 'seatRevision', path, positiveInt),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
    resolution: nullableField(rec, 'resolution', path, enumOf(RESOLUTIONS)),
    appointed: nullableField(rec, 'appointed', path, decodeNamedActor),
    countsAsRetention: nullableField(rec, 'countsAsRetention', path, expectBoolean),
    allowedResolutions: field(rec, 'allowedResolutions', path, listOf(enumOf(RESOLUTIONS))),
    review: nullableField(rec, 'review', path, decodeReview),
    appointment: nullableField(rec, 'appointment', path, decodeAppointment),
    stalled: nullableField(rec, 'stalled', path, decodeStalled),
  };
  checkDecisionRetention(decision, path);
  return decision;
}

function decodeSeat(value: unknown, path: string): OrchestratorSeat {
  const rec = expectRecord(value, path);
  return {
    actor: field(rec, 'actor', path, decodeNamedActor),
    seatRevision: field(rec, 'seatRevision', path, positiveInt),
    seatedAtMs: field(rec, 'seatedAtMs', path, nonNegativeInt),
    standing: field(rec, 'standing', path, enumOf(['SEATED', 'REPLACEMENT_PENDING'] as const)),
    retention: nullableField(rec, 'retention', path, (item, itemPath) => {
      const retention = expectRecord(item, itemPath);
      return {
        source: field(retention, 'source', itemPath, enumOf(['SIGNAL_VOTE', 'OWNER_KEEP', 'OWNER_KEEP_CURRENT'] as const)),
        id: field(retention, 'id', itemPath, expectUuid),
        atMs: field(retention, 'atMs', itemPath, nonNegativeInt),
      };
    }),
    verifierMistakes: field(rec, 'verifierMistakes', path, nonNegativeInt),
    verifierBaselineMs: field(rec, 'verifierBaselineMs', path, nonNegativeInt),
  };
}

function decodePolicy(value: unknown, path: string): OrchestratorPolicy {
  const rec = expectRecord(value, path);
  return {
    leaderCount: field(rec, 'leaderCount', path, nonNegativeInt),
    countedLeaderCount: field(rec, 'countedLeaderCount', path, nonNegativeInt),
    votePossible: field(rec, 'votePossible', path, expectBoolean),
    requiredQuorum: nullableField(rec, 'requiredQuorum', path, positiveInt),
    minimumYes: nullableField(rec, 'minimumYes', path, positiveInt),
    opinionsWindowMs: field(rec, 'opinionsWindowMs', path, nonNegativeInt),
    ballotsWindowMs: field(rec, 'ballotsWindowMs', path, nonNegativeInt),
    verifierMistakesBeforeReplacement: field(rec, 'verifierMistakesBeforeReplacement', path, positiveInt),
    failedRoundsBeforeOwner: field(rec, 'failedRoundsBeforeOwner', path, positiveInt),
    successorPolicy: field(rec, 'successorPolicy', path, decodeSuccessorPolicy),
  };
}

function decodeLeader(value: unknown, path: string): OrganizationLeader {
  const rec = expectRecord(value, path);
  return {
    teamId: field(rec, 'teamId', path, expectUuid),
    teamName: nullableField(rec, 'teamName', path, expectNonEmptyString),
    leader: field(rec, 'leader', path, decodeNamedActor),
    leadershipRevision: field(rec, 'leadershipRevision', path, positiveInt),
    standing: field(rec, 'standing', path, enumOf(ELECTOR_STANDINGS)),
    candidateBlock: nullableField(rec, 'candidateBlock', path, enumOf(CANDIDATE_BLOCKS)),
    disqualifiedReason: nullableField(rec, 'disqualifiedReason', path, enumOf(LEADER_DISQUALIFIED)),
  };
}

function decodeReplacement(value: unknown, path: string): OrchestratorReplacement {
  const rec = expectRecord(value, path);
  return {
    replacementId: field(rec, 'replacementId', path, expectUuid),
    seatRevision: field(rec, 'seatRevision', path, positiveInt),
    state: field(rec, 'state', path, enumOf(['PENDING', 'SEATED', 'KEPT'] as const)),
    causeKind: field(rec, 'causeKind', path, enumOf(['MOTION', 'OWNER_DECISION'] as const)),
    causeId: field(rec, 'causeId', path, expectUuid),
    failedRounds: field(rec, 'failedRounds', path, nonNegativeInt),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
    closedBy: nullableField(rec, 'closedBy', path, (item, itemPath) => {
      const closed = expectRecord(item, itemPath);
      return {
        kind: field(closed, 'kind', itemPath, enumOf(['SELECTION', 'OWNER_DECISION'] as const)),
        id: field(closed, 'id', itemPath, expectUuid),
      };
    }),
  };
}

function decodeSeatRecord(value: unknown, path: string): OrchestratorSeatRecord {
  const rec = expectRecord(value, path);
  return {
    seatRevision: field(rec, 'seatRevision', path, positiveInt),
    actor: field(rec, 'actor', path, decodeNamedActor),
    seatedAtMs: field(rec, 'seatedAtMs', path, nonNegativeInt),
    endedAtMs: field(rec, 'endedAtMs', path, nonNegativeInt),
    basis: field(rec, 'basis', path, enumOf(['CREATED', 'SELECTED', 'OWNER_APPOINTED'] as const)),
    basisRef: nullableField(rec, 'basisRef', path, expectUuid),
  };
}

function decodeMotionSummary(value: unknown, path: string): OrchestratorMotionSummary {
  const rec = expectRecord(value, path);
  return {
    motionId: field(rec, 'motionId', path, expectUuid),
    seatRevision: field(rec, 'seatRevision', path, positiveInt),
    origin: field(rec, 'origin', path, enumOf(ORIGINS)),
    outcome: nullableField(rec, 'outcome', path, enumOf(MOTION_OUTCOMES)),
    voidReason: nullableField(rec, 'voidReason', path, enumOf(VOID_REASONS)),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
  };
}

function decodeSelectionSummary(value: unknown, path: string): OrchestratorSelectionSummary {
  const rec = expectRecord(value, path);
  return {
    selectionId: field(rec, 'selectionId', path, expectUuid),
    replacementId: field(rec, 'replacementId', path, expectUuid),
    seatRevision: field(rec, 'seatRevision', path, positiveInt),
    round: field(rec, 'round', path, positiveInt),
    outcome: nullableField(rec, 'outcome', path, enumOf(SELECTION_OUTCOMES)),
    notSelectedReason: nullableField(rec, 'notSelectedReason', path, enumOf(NOT_SELECTED_REASONS)),
    voidReason: nullableField(rec, 'voidReason', path, enumOf(VOID_REASONS)),
    selectedParticipationId: nullableField(rec, 'selectedParticipationId', path, expectUuid),
    countsAsFailedRound: nullableField(rec, 'countsAsFailedRound', path, expectBoolean),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
  };
}

function decodeDecisionSummary(value: unknown, path: string): OrchestratorDecisionSummary {
  const rec = expectRecord(value, path);
  const summary: OrchestratorDecisionSummary = {
    decisionId: field(rec, 'decisionId', path, expectUuid),
    kind: field(rec, 'kind', path, enumOf(DECISION_KINDS)),
    cause: field(rec, 'cause', path, enumOf(DECISION_CAUSES)),
    state: field(rec, 'state', path, enumOf(DECISION_STATES)),
    resolution: nullableField(rec, 'resolution', path, enumOf(RESOLUTIONS)),
    countsAsRetention: nullableField(rec, 'countsAsRetention', path, expectBoolean),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
  };
  checkDecisionRetention(summary, path);
  return summary;
}

function decodeHistory(value: unknown, path: string): OrchestratorHistory {
  const rec = expectRecord(value, path);
  return {
    seats: field(rec, 'seats', path, listOf(decodeSeatRecord)),
    motions: field(rec, 'motions', path, listOf(decodeMotionSummary)),
    selections: field(rec, 'selections', path, listOf(decodeSelectionSummary)),
    decisions: field(rec, 'decisions', path, listOf(decodeDecisionSummary)),
  };
}

function decodeGovernance(value: unknown, path: string, organizationId: string): OrchestratorGovernance {
  const rec = expectRecord(value, path);
  const governance: OrchestratorGovernance = {
    organizationId: field(rec, 'organizationId', path, expectUuid),
    orchestrator: field(rec, 'orchestrator', path, decodeSeat),
    policy: field(rec, 'policy', path, decodePolicy),
    leaders: field(rec, 'leaders', path, listOf(decodeLeader)),
    pendingSignals: field(rec, 'pendingSignals', path, listOf(decodeOrchestratorSignal)),
    replacement: nullableField(rec, 'replacement', path, decodeReplacement),
    motion: nullableField(rec, 'motion', path, decodeMotion),
    selection: nullableField(rec, 'selection', path, decodeSelection),
    ownerDecision: nullableField(rec, 'ownerDecision', path, decodeDecision),
    history: field(rec, 'history', path, decodeHistory),
  };
  if (!sameId(governance.organizationId, organizationId)) throw new WireDecodeError(`${path}.organizationId`, 'does not match the requested organization');
  checkOrchestratorGovernance(governance, path);
  return governance;
}

export function decodeOrchestratorGovernance(value: unknown, organizationId: string): OrchestratorGovernance {
  return decodeGovernance(value, 'orchestration.orchestratorGovernance', organizationId);
}

function inOrganization<T extends { readonly organizationId: string }>(item: T, organizationId: string, path: string): T {
  if (!sameId(item.organizationId, organizationId)) throw new WireDecodeError(path, 'belongs to another organization');
  return item;
}

export function decodeOrchestratorMotionDetail(value: unknown, scope: { readonly organizationId: string; readonly motionId: string }): OrchestratorMotion {
  const path = 'orchestration.orchestratorMotion';
  const motion = field(expectRecord(value, path), 'motion', path, decodeMotion);
  if (!sameId(motion.motionId, scope.motionId)) throw new WireDecodeError(`${path}.motion.motionId`, 'does not match the requested vote');
  return inOrganization(motion, scope.organizationId, `${path}.motion`);
}

export function decodeOrchestratorSelectionDetail(
  value: unknown,
  scope: { readonly organizationId: string; readonly selectionId: string },
): OrchestratorSelection {
  const path = 'orchestration.orchestratorSelection';
  const selection = field(expectRecord(value, path), 'selection', path, decodeSelection);
  if (!sameId(selection.selectionId, scope.selectionId)) throw new WireDecodeError(`${path}.selection.selectionId`, 'does not match the requested selection');
  return inOrganization(selection, scope.organizationId, `${path}.selection`);
}

const OPENED_KINDS = ['MOTION', 'SELECTION', 'OWNER_DECISION'] as const;

function decodeDecided(value: unknown, path: string): OrchestratorDecided {
  const rec = expectRecord(value, path);
  const kind = field(rec, 'kind', path, enumOf(['MOTION', 'SELECTION'] as const));
  const id = field(rec, 'id', path, expectUuid);
  if (kind === 'MOTION') return { kind, id, outcome: field(rec, 'outcome', path, enumOf(MOTION_OUTCOMES)) };
  return { kind, id, outcome: field(rec, 'outcome', path, enumOf(SELECTION_OUTCOMES)) };
}

function decodeAdvance(value: unknown, path: string): OrchestratorAdvanceResult {
  const rec = expectRecord(value, path);
  return {
    requestId: field(rec, 'requestId', path, expectUuid),
    opened: nullableField(rec, 'opened', path, (item, itemPath) => {
      const opened = expectRecord(item, itemPath);
      return { kind: field(opened, 'kind', itemPath, enumOf(OPENED_KINDS)), id: field(opened, 'id', itemPath, expectUuid) };
    }),
    launchedTurnIds: field(rec, 'launchedTurnIds', path, listOf(expectUuid)),
    skippedTurnIds: field(rec, 'skippedTurnIds', path, listOf(expectUuid)),
    decided: nullableField(rec, 'decided', path, decodeDecided),
    seated: nullableField(rec, 'seated', path, (item, itemPath) => {
      const seated = expectRecord(item, itemPath);
      return { seatRevision: field(seated, 'seatRevision', itemPath, positiveInt), actor: field(seated, 'actor', itemPath, decodeGovernanceActor) };
    }),
  };
}

export function decodeOrchestratorAdvance(value: unknown, scope: { readonly organizationId: string; readonly requestId: string }): OrchestratorAdvanceResponse {
  const path = 'orchestration.orchestratorAdvance';
  const rec = expectRecord(value, path);
  const advance = field(rec, 'advance', path, decodeAdvance);
  if (!sameId(advance.requestId, scope.requestId)) throw new WireDecodeError(`${path}.advance.requestId`, 'does not match the request');
  return { advance, governance: field(rec, 'governance', path, (item, itemPath) => decodeGovernance(item, itemPath, scope.organizationId)) };
}

export function decodeOrchestratorRecallOpen(value: unknown, organizationId: string): OrchestratorRecallOpenResponse {
  const path = 'orchestration.orchestratorRecallOpen';
  const rec = expectRecord(value, path);
  return {
    opened: field(rec, 'opened', path, (item, itemPath) => {
      const opened = expectRecord(item, itemPath);
      return { kind: field(opened, 'kind', itemPath, enumOf(['MOTION', 'OWNER_DECISION'] as const)), id: field(opened, 'id', itemPath, expectUuid) };
    }),
    governance: field(rec, 'governance', path, (item, itemPath) => decodeGovernance(item, itemPath, organizationId)),
    replayed: field(rec, 'replayed', path, expectBoolean),
  };
}

export function decodeOrchestratorDecisionResolve(value: unknown, decisionId: string): OrchestratorDecisionResolveResponse {
  const path = 'orchestration.orchestratorDecisionResolve';
  const rec = expectRecord(value, path);
  const decision = field(rec, 'decision', path, decodeDecision);
  if (!sameId(decision.decisionId, decisionId)) throw new WireDecodeError(`${path}.decision.decisionId`, 'does not match the resolved decision');
  return { decision, replayed: field(rec, 'replayed', path, expectBoolean) };
}
