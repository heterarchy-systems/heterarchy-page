import { WireDecodeError, decodeArray, expectBoolean, expectEnum, expectInteger, expectNonEmptyString, expectRecord } from '../../shared/decode';
import { expectUuid, field, nullableField, type FieldDecoder } from './nativeOrganizationDecoders';
import type {
  CriterionJudgment,
  GovernanceActor,
  GovernanceTurn,
  GovernanceTurnState,
  GovernanceTurnSubjectKind,
  OwnerDecision,
  OwnerDecisionKind,
  OwnerDecisionResolveResponse,
  OwnerDecisionState,
  OwnerResolution,
  SelectionNotSelectedReason,
  SelectionOutcome,
  SelectionPhase,
  SelectionState,
  SelectionVoidReason,
  StatementInvalidReason,
  StatementSections,
  StatementState,
  SuccessorCriterion,
  SuccessorDisqualifiedReason,
  SuccessorJudgment,
  SuccessorMemberStanding,
  SuccessorPolicy,
  SuccessorSelection,
  SuccessorSelectionMember,
  SuccessorSelectionSummary,
  SuccessorStatement,
  SuccessorWaiting,
} from './organizationSuccessionTypes';

const SELECTION_STATES: readonly SelectionState[] = ['OPEN', 'CLOSED'];
const PHASES: readonly SelectionPhase[] = ['STATEMENTS', 'VERIFICATION'];
export const SELECTION_OUTCOMES: readonly SelectionOutcome[] = ['SELECTED', 'NOT_SELECTED', 'VOIDED'];
const NOT_SELECTED_REASONS: readonly SelectionNotSelectedReason[] = ['NO_ACCEPTED_CANDIDATE', 'EXACT_TIE'];
const VOID_REASONS: readonly SelectionVoidReason[] = ['LEADERSHIP_CHANGED', 'TEAM_RETIRED', 'TEAM_TOO_SMALL'];
export const DISQUALIFIED_REASONS: readonly SuccessorDisqualifiedReason[] = [
  'EXCLUDED_INCUMBENT',
  'NOT_EVALUABLE',
  'BELOW_MINIMUM_WORK',
  'NO_HIGH_DIFFICULTY_WORK',
  'BELOW_MINIMUM_RATE',
];
const MEMBER_STANDINGS: readonly SuccessorMemberStanding[] = [
  'NOT_JOINED',
  'NOT_QUALIFIED',
  'DECLINED',
  'INVALID',
  'NO_STATEMENT',
  'NOT_ACCEPTED',
  'ACCEPTED',
];
const STATEMENT_STATES: readonly StatementState[] = ['DECLINED', 'INVALID', 'VALID'];
const INVALID_REASONS: readonly StatementInvalidReason[] = [
  'MISSING_SECTION',
  'SECTION_OUT_OF_BOUNDS',
  'BAD_CITATION',
  'DECLINE_REASON_MISSING',
  'MALFORMED_REPLY',
];
const CRITERIA: readonly SuccessorCriterion[] = ['GOAL', 'PLAN', 'RISKS', 'HANDOVER'];
const JUDGMENTS: readonly SuccessorJudgment[] = ['MET', 'UNMET', 'UNOBSERVED'];
const SUBJECT_KINDS: readonly GovernanceTurnSubjectKind[] = [
  'SUCCESSOR_STATEMENT',
  'SUCCESSOR_VERDICT',
  'RECALL_OPINION',
  'RECALL_BALLOT',
  'ORCHESTRATOR_OPINION',
  'ORCHESTRATOR_BALLOT',
  'ORCHESTRATOR_STATEMENT',
  'ORCHESTRATOR_VERDICT',
];
const TURN_STATES: readonly GovernanceTurnState[] = ['PENDING', 'DISPATCHED', 'COMPLETED', 'MALFORMED', 'FAILED', 'SKIPPED', 'LOST', 'CANCELLED'];
const DECISION_KINDS: readonly OwnerDecisionKind[] = ['SUCCESSOR_SELECTION_STALLED', 'VERIFIER_UNAVAILABLE', 'RECALL_REVIEW'];
const DECISION_STATES: readonly OwnerDecisionState[] = ['OPEN', 'RESOLVED', 'SUPERSEDED'];
const RESOLUTIONS: readonly OwnerResolution[] = ['RETRY', 'KEEP_ORCHESTRATOR', 'REINSTATE_VERIFIER', 'KEEP', 'REPLACE'];
const WAITING_REASONS: readonly SuccessorWaiting['reason'][] = ['REOPEN_TIMER', 'ORCHESTRATOR_KEPT'];
/** Turn states that end with a failure code (and only those carry one). */
const FAILED_TURN_STATES: ReadonlySet<GovernanceTurnState> = new Set(['MALFORMED', 'FAILED', 'SKIPPED']);
const UNFINISHED_TURN_STATES: ReadonlySet<GovernanceTurnState> = new Set(['PENDING', 'DISPATCHED']);

function enumOf<T extends string>(allowed: readonly T[]): FieldDecoder<T> {
  return (value, path) => expectEnum(value, path, allowed);
}

function listOf<T>(decode: FieldDecoder<T>): FieldDecoder<readonly T[]> {
  return (value, path) => decodeArray(value, path, decode);
}

const nonNegativeInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 0 });
const positiveInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 1 });

/** Agent-written text (the server bounds its length): never blank. */
const successorText: FieldDecoder<string> = (value, path) => {
  const text = expectNonEmptyString(value, path);
  if (text.trim().length === 0) throw new WireDecodeError(path, 'must not be blank');
  return text;
};

function check(condition: boolean, path: string, message: string): void {
  if (!condition) throw new WireDecodeError(path, message);
}

export function decodeGovernanceActor(value: unknown, path: string): GovernanceActor {
  const rec = expectRecord(value, path);
  return {
    participationId: field(rec, 'participationId', path, expectUuid),
    profileId: field(rec, 'profileId', path, expectUuid),
  };
}

interface DecidedShape {
  readonly state: SelectionState;
  readonly outcome: SelectionOutcome | null;
  readonly notSelectedReason: SelectionNotSelectedReason | null;
  readonly voidReason: SelectionVoidReason | null;
  readonly closedAtMs: number | null;
  readonly openedAtMs: number;
  readonly statementsDeadlineMs: number;
  readonly verificationDeadlineMs: number;
}

/** OPEN has no result; CLOSED has an outcome with exactly its own reason; deadlines follow the open time. */
function checkDecided(shape: DecidedShape, selectedPresent: boolean, path: string): void {
  check(shape.openedAtMs <= shape.statementsDeadlineMs && shape.statementsDeadlineMs <= shape.verificationDeadlineMs, path, 'deadlines are out of order');
  check((shape.state === 'OPEN') === (shape.outcome === null), `${path}.outcome`, 'is set exactly when the selection is closed');
  check((shape.outcome === null) === (shape.closedAtMs === null), `${path}.closedAtMs`, 'is set exactly when the selection is closed');
  check((shape.outcome === 'NOT_SELECTED') === (shape.notSelectedReason !== null), `${path}.notSelectedReason`, 'is set exactly when nobody was selected');
  check((shape.outcome === 'VOIDED') === (shape.voidReason !== null), `${path}.voidReason`, 'is set exactly when the selection was voided');
  check((shape.outcome === 'SELECTED') === selectedPresent, `${path}.selected`, 'is named exactly when a member was selected');
}

function decidedFields(rec: Record<string, unknown>, path: string): DecidedShape & { readonly round: number; readonly phase: SelectionPhase } {
  return {
    round: field(rec, 'round', path, positiveInt),
    state: field(rec, 'state', path, enumOf(SELECTION_STATES)),
    phase: field(rec, 'phase', path, enumOf(PHASES)),
    outcome: nullableField(rec, 'outcome', path, enumOf(SELECTION_OUTCOMES)),
    notSelectedReason: nullableField(rec, 'notSelectedReason', path, enumOf(NOT_SELECTED_REASONS)),
    voidReason: nullableField(rec, 'voidReason', path, enumOf(VOID_REASONS)),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    statementsDeadlineMs: field(rec, 'statementsDeadlineMs', path, nonNegativeInt),
    verificationDeadlineMs: field(rec, 'verificationDeadlineMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
  };
}

export function decodeSelectionSummary(value: unknown, path: string): SuccessorSelectionSummary {
  const rec = expectRecord(value, path);
  const summary: SuccessorSelectionSummary = {
    selectionId: field(rec, 'selectionId', path, expectUuid),
    ...decidedFields(rec, path),
    selectedParticipationId: nullableField(rec, 'selectedParticipationId', path, expectUuid),
  };
  checkDecided(summary, summary.selectedParticipationId !== null, path);
  return summary;
}

export function decodeOwnerDecision(value: unknown, path: string): OwnerDecision {
  const rec = expectRecord(value, path);
  const decision: OwnerDecision = {
    decisionId: field(rec, 'decisionId', path, expectUuid),
    kind: field(rec, 'kind', path, enumOf(DECISION_KINDS)),
    state: field(rec, 'state', path, enumOf(DECISION_STATES)),
    leadershipRevisionAtOpen: field(rec, 'leadershipRevisionAtOpen', path, positiveInt),
    openingSelectionId: nullableField(rec, 'openingSelectionId', path, expectUuid),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    resolution: nullableField(rec, 'resolution', path, enumOf(RESOLUTIONS)),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
    allowedResolutions: field(rec, 'allowedResolutions', path, listOf(enumOf(RESOLUTIONS))),
  };
  check(decision.allowedResolutions.length > 0, `${path}.allowedResolutions`, 'must offer at least one resolution');
  check(new Set(decision.allowedResolutions).size === decision.allowedResolutions.length, `${path}.allowedResolutions`, 'must not repeat a resolution');
  check((decision.state === 'OPEN') === (decision.closedAtMs === null), `${path}.closedAtMs`, 'is set exactly when the decision is closed');
  check((decision.state === 'RESOLVED') === (decision.resolution !== null), `${path}.resolution`, 'is set exactly when the decision is resolved');
  check(decision.resolution === null || decision.allowedResolutions.includes(decision.resolution), `${path}.resolution`, 'is not listed in allowedResolutions');
  check((decision.kind === 'SUCCESSOR_SELECTION_STALLED') === (decision.openingSelectionId !== null), `${path}.openingSelectionId`, 'is set exactly when successor selection stalled');
  return decision;
}

/** A reopen timer always has its time; the owner's keep has none. */
export function decodeSuccessorWaiting(value: unknown, path: string): SuccessorWaiting {
  const rec = expectRecord(value, path);
  const reason = field(rec, 'reason', path, enumOf(WAITING_REASONS));
  const reopenAtMs = nullableField(rec, 'reopenAtMs', path, nonNegativeInt);
  if (reason === 'ORCHESTRATOR_KEPT') {
    check(reopenAtMs === null, `${path}.reopenAtMs`, 'must be null when the owner kept the Orchestrator');
    return { reason, reopenAtMs: null };
  }
  if (reopenAtMs === null) throw new WireDecodeError(`${path}.reopenAtMs`, 'is required for a reopen timer');
  return { reason, reopenAtMs };
}

/** Thresholds the page only quotes, never applies: bounded like the gateway schema (whole numbers, 0 or more). */
export function decodeSuccessorPolicy(value: unknown, path: string): SuccessorPolicy {
  const rec = expectRecord(value, path);
  return {
    minAccepted: field(rec, 'minAccepted', path, nonNegativeInt),
    minHighDifficultyAccepted: field(rec, 'minHighDifficultyAccepted', path, nonNegativeInt),
    highDifficultyStars: field(rec, 'highDifficultyStars', path, nonNegativeInt),
    minRatePercent: field(rec, 'minRatePercent', path, nonNegativeInt),
    maxStars: field(rec, 'maxStars', path, nonNegativeInt),
    minMembersForLeader: field(rec, 'minMembersForLeader', path, nonNegativeInt),
  };
}

function decodeMember(value: unknown, path: string): SuccessorSelectionMember {
  const rec = expectRecord(value, path);
  const member: SuccessorSelectionMember = {
    participationId: field(rec, 'participationId', path, expectUuid),
    profileId: field(rec, 'profileId', path, expectUuid),
    joinedAtMs: field(rec, 'joinedAtMs', path, nonNegativeInt),
    acceptedCount: field(rec, 'acceptedCount', path, nonNegativeInt),
    highDifficultyAcceptedCount: field(rec, 'highDifficultyAcceptedCount', path, nonNegativeInt),
    acceptedWeight: field(rec, 'acceptedWeight', path, nonNegativeInt),
    assignedWeight: field(rec, 'assignedWeight', path, nonNegativeInt),
    disqualifiedReason: nullableField(rec, 'disqualifiedReason', path, enumOf(DISQUALIFIED_REASONS)),
    standing: nullableField(rec, 'standing', path, enumOf(MEMBER_STANDINGS)),
    tied: field(rec, 'tied', path, expectBoolean),
    selected: field(rec, 'selected', path, expectBoolean),
  };
  check(member.highDifficultyAcceptedCount <= member.acceptedCount, path, 'high-difficulty work exceeds the accepted work');
  check(member.acceptedWeight <= member.assignedWeight, path, 'accepted stars exceed the assigned stars');
  check(!(member.tied && member.selected), path, 'a member cannot be both tied and selected');
  check(!(member.tied || member.selected) || member.standing === 'ACCEPTED', `${path}.standing`, 'only an accepted member can be tied or selected');
  return member;
}

function decodeSections(value: unknown, path: string): StatementSections {
  const rec = expectRecord(value, path);
  const citations = field(rec, 'citations', path, listOf(expectUuid));
  return {
    goal: field(rec, 'goal', path, successorText),
    plan: field(rec, 'plan', path, successorText),
    risks: field(rec, 'risks', path, successorText),
    handover: field(rec, 'handover', path, successorText),
    citations,
  };
}

function decodeJudgment(value: unknown, path: string): CriterionJudgment {
  const rec = expectRecord(value, path);
  return {
    criterion: field(rec, 'criterion', path, enumOf(CRITERIA)),
    judgment: field(rec, 'judgment', path, enumOf(JUDGMENTS)),
    evidence: nullableField(rec, 'evidence', path, successorText),
  };
}

/** VALID carries sections, DECLINED its reason, INVALID why; only a VALID statement is judged, once per criterion. */
export function decodeStatement(value: unknown, path: string): SuccessorStatement {
  const rec = expectRecord(value, path);
  const statement: SuccessorStatement = {
    turnId: field(rec, 'turnId', path, expectUuid),
    candidate: field(rec, 'candidate', path, decodeGovernanceActor),
    state: field(rec, 'state', path, enumOf(STATEMENT_STATES)),
    invalidReason: nullableField(rec, 'invalidReason', path, enumOf(INVALID_REASONS)),
    declineReason: nullableField(rec, 'declineReason', path, successorText),
    sections: nullableField(rec, 'sections', path, decodeSections),
    recordedAtMs: field(rec, 'recordedAtMs', path, nonNegativeInt),
    judgments: field(rec, 'judgments', path, listOf(decodeJudgment)),
  };
  check((statement.state === 'VALID') === (statement.sections !== null), `${path}.sections`, 'are present exactly for a valid statement');
  check((statement.state === 'DECLINED') === (statement.declineReason !== null), `${path}.declineReason`, 'is present exactly for a declined statement');
  check((statement.state === 'INVALID') === (statement.invalidReason !== null), `${path}.invalidReason`, 'is present exactly for an invalid statement');
  const criteria = new Set(statement.judgments.map((judgment) => judgment.criterion));
  check(criteria.size === statement.judgments.length, `${path}.judgments`, 'judge a criterion twice');
  check(statement.state === 'VALID' || statement.judgments.length === 0, `${path}.judgments`, 'only a valid statement is judged');
  return statement;
}

export function decodeGovernanceTurn(value: unknown, path: string): GovernanceTurn {
  const rec = expectRecord(value, path);
  const turn: GovernanceTurn = {
    turnId: field(rec, 'turnId', path, expectUuid),
    subjectKind: field(rec, 'subjectKind', path, enumOf(SUBJECT_KINDS)),
    subjectId: field(rec, 'subjectId', path, expectUuid),
    actor: field(rec, 'actor', path, decodeGovernanceActor),
    attempt: field(rec, 'attempt', path, positiveInt),
    state: field(rec, 'state', path, enumOf(TURN_STATES)),
    engine: nullableField(rec, 'engine', path, expectNonEmptyString),
    model: nullableField(rec, 'model', path, expectNonEmptyString),
    runId: nullableField(rec, 'runId', path, expectUuid),
    failureCode: nullableField(rec, 'failureCode', path, expectNonEmptyString),
    releaseCount: field(rec, 'releaseCount', path, nonNegativeInt),
    lastReleaseCode: nullableField(rec, 'lastReleaseCode', path, expectNonEmptyString),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
    finishedAtMs: nullableField(rec, 'finishedAtMs', path, nonNegativeInt),
  };
  check(FAILED_TURN_STATES.has(turn.state) === (turn.failureCode !== null), `${path}.failureCode`, 'is set exactly for a malformed, failed or skipped turn');
  check(UNFINISHED_TURN_STATES.has(turn.state) === (turn.finishedAtMs === null), `${path}.finishedAtMs`, 'is set exactly for a finished turn');
  check((turn.releaseCount === 0) === (turn.lastReleaseCode === null), `${path}.lastReleaseCode`, 'is set exactly when the turn was released');
  return turn;
}

/** The selected member is the one the selection names, and only a decided selection has final standings. */
function checkMembers(selection: SuccessorSelection, path: string): void {
  const flagged = selection.members.filter((member) => member.selected).map((member) => member.participationId);
  const named = selection.selected === null ? [] : [selection.selected.participationId];
  check(flagged.length === named.length && flagged.every((id, index) => id === named[index]), `${path}.members`, 'the selected member does not match the selection');
  if (selection.state === 'OPEN') {
    check(selection.members.every((member) => member.standing === null && !member.tied), `${path}.members`, 'an open selection has no final standings');
  }
}

function decodeSelection(value: unknown, path: string): SuccessorSelection {
  const rec = expectRecord(value, path);
  const selected = nullableField(rec, 'selected', path, decodeGovernanceActor);
  const selection: SuccessorSelection = {
    selectionId: field(rec, 'selectionId', path, expectUuid),
    organizationId: field(rec, 'organizationId', path, expectUuid),
    teamId: field(rec, 'teamId', path, expectUuid),
    ...decidedFields(rec, path),
    leadershipRevisionAtOpen: field(rec, 'leadershipRevisionAtOpen', path, positiveInt),
    leadershipRevisionAfter: nullableField(rec, 'leadershipRevisionAfter', path, positiveInt),
    excluded: nullableField(rec, 'excluded', path, decodeGovernanceActor),
    verifier: field(rec, 'verifier', path, decodeGovernanceActor),
    verificationStartedAtMs: nullableField(rec, 'verificationStartedAtMs', path, nonNegativeInt),
    selected,
    selectedParticipationId: selected?.participationId ?? null,
    members: field(rec, 'members', path, listOf(decodeMember)),
    statements: field(rec, 'statements', path, listOf(decodeStatement)),
    turns: field(rec, 'turns', path, listOf(decodeGovernanceTurn)),
  };
  checkDecided(selection, selected !== null, path);
  check((selected !== null) === (selection.leadershipRevisionAfter !== null), `${path}.leadershipRevisionAfter`, 'is set exactly when a member was selected');
  checkMembers(selection, path);
  return selection;
}

function sameId(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

export interface SelectionScope {
  readonly organizationId: string;
  readonly teamId: string;
  readonly selectionId: string;
}

export function decodeOrganizationSuccessorSelection(value: unknown, scope: SelectionScope): SuccessorSelection {
  const path = 'orchestration.organizationSuccessorSelection';
  const rec = expectRecord(value, path);
  const selection = field(rec, 'selection', path, decodeSelection);
  const ids: readonly [string, string][] = [
    [selection.organizationId, scope.organizationId],
    [selection.teamId, scope.teamId],
    [selection.selectionId, scope.selectionId],
  ];
  check(ids.every(([actual, expected]) => sameId(actual, expected)), `${path}.selection`, 'does not match the requested selection');
  return selection;
}

export function decodeOwnerDecisionResolve(value: unknown, decisionId: string): OwnerDecisionResolveResponse {
  const path = 'orchestration.organizationOwnerDecisionResolve';
  const rec = expectRecord(value, path);
  const decision = field(rec, 'decision', path, decodeOwnerDecision);
  check(sameId(decision.decisionId, decisionId), `${path}.decision.decisionId`, 'does not match the resolved decision');
  return { decision, replayed: field(rec, 'replayed', path, expectBoolean) };
}
