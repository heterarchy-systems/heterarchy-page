import {
  WireDecodeError,
  decodeArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectRecord,
  expectString,
} from '../../shared/decode';
import {
  decodeLeadership,
  expectUuid,
  field,
  nullableField,
  type FieldDecoder,
} from './nativeOrganizationDecoders';
import type {
  CandidateEvidenceKind,
  CandidateResponse,
  DispositionKind,
  DispositionMember,
  EffectiveCandidateResponse,
  HoldReason,
  LeaderlessReason,
  MeritOutcome,
  MissionCandidate,
  MissionCandidateEvidence,
  MissionCloseReason,
  MissionDisposition,
  MissionMemberPerformance,
  MissionObligation,
  MissionPerformance,
  MissionPlan,
  MissionPlanState,
  MissionState,
  MissionSubmission,
  MissionVerdict,
  ObligationStatus,
  OrganizationMission,
  OrganizationMissionList,
  OrganizationMissionMutationResponse,
  OrganizationMissionSummary,
  PerformanceState,
  VerdictKind,
} from './organizationMissionTypes';

const MISSION_STATES: readonly MissionState[] = ['OPEN', 'CLOSED'];
const CLOSE_REASONS: readonly MissionCloseReason[] = [
  'ABANDONED_BEFORE_START',
  'TEAM_RETIRED',
  'PLAN_DECIDED',
  'PLAN_REPLANNED',
];
const PLAN_STATES: readonly MissionPlanState[] = ['DRAFT', 'STARTED', 'DECIDED', 'REPLANNED'];
const OBLIGATION_STATUSES: readonly ObligationStatus[] = ['PENDING', 'ACCEPTED', 'CONFIRMED_UNFULFILLED'];
const VERDICT_KINDS: readonly VerdictKind[] = ['ACCEPTED', 'CONFIRMED_UNFULFILLED'];
const CANDIDATE_RESPONSES: readonly CandidateResponse[] = ['ACCEPTED', 'DECLINED', 'UNAVAILABLE'];
const EFFECTIVE_RESPONSES: readonly EffectiveCandidateResponse[] = [...CANDIDATE_RESPONSES, 'NO_RESPONSE'];
const EVIDENCE_KINDS: readonly CandidateEvidenceKind[] = ['SUBSTANTIVE_WORK', 'QUALIFICATION'];
const PERFORMANCE_STATES: readonly PerformanceState[] = ['NOT_EVALUABLE', 'PENDING', 'FINAL'];
const DISPOSITION_KINDS: readonly DispositionKind[] = ['PENDING_REVIEW', 'HOLD', 'DECIDED', 'REPLAN'];
const MERIT_OUTCOMES: readonly MeritOutcome[] = ['SELECTED', 'LEADERLESS', 'HOLD'];
const HOLD_REASONS: readonly HoldReason[] = [
  'REVALIDATION_REQUIRED',
  'MISSING_SUBSTANTIVE_WORK_EVIDENCE',
  'MISSING_QUALIFICATION_EVIDENCE',
  'MISSING_PERFORMANCE_EVALUATION',
  'PERFORMANCE_NOT_FINAL',
  'TOP_CANDIDATE_UNAVAILABLE',
  'TOP_CANDIDATE_NO_RESPONSE',
];
const LEADERLESS_REASONS: readonly LeaderlessReason[] = ['NO_ELIGIBLE_CANDIDATE', 'EXACT_TIE'];

function enumOf<T extends string>(allowed: readonly T[]): FieldDecoder<T> {
  return (value, path) => expectEnum(value, path, allowed);
}

const nonNegativeInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 0 });
const positiveInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 1 });

function listOf<T>(decode: FieldDecoder<T>): FieldDecoder<readonly T[]> {
  return (value, path) => decodeArray(value, path, decode);
}

function decodeSubmission(value: unknown, path: string): MissionSubmission {
  const rec = expectRecord(value, path);
  return {
    submissionId: field(rec, 'submissionId', path, expectUuid),
    summary: field(rec, 'summary', path, expectString),
    dagRunId: nullableField(rec, 'dagRunId', path, expectUuid),
    submittedAtMs: field(rec, 'submittedAtMs', path, nonNegativeInt),
    late: field(rec, 'late', path, expectBoolean),
  };
}

function decodeVerdict(value: unknown, path: string): MissionVerdict {
  const rec = expectRecord(value, path);
  const verdict = field(rec, 'verdict', path, enumOf(VERDICT_KINDS));
  const submissionId = nullableField(rec, 'submissionId', path, expectUuid);
  if (verdict === 'ACCEPTED' && submissionId === null) {
    throw new WireDecodeError(`${path}.submissionId`, 'an accepted verdict must cite a submission');
  }
  return {
    verdictId: field(rec, 'verdictId', path, expectUuid),
    sequence: field(rec, 'sequence', path, positiveInt),
    verdict,
    submissionId,
    verifierParticipationId: field(rec, 'verifierParticipationId', path, expectUuid),
    verifierProfileId: field(rec, 'verifierProfileId', path, expectUuid),
    rationale: field(rec, 'rationale', path, expectString),
    recordedAtMs: field(rec, 'recordedAtMs', path, nonNegativeInt),
  };
}

function decodeObligation(value: unknown, path: string): MissionObligation {
  const rec = expectRecord(value, path);
  return {
    obligationId: field(rec, 'obligationId', path, expectUuid),
    assigneeParticipationId: field(rec, 'assigneeParticipationId', path, expectUuid),
    assigneeProfileId: field(rec, 'assigneeProfileId', path, expectUuid),
    weight: field(rec, 'weight', path, (v, p) => expectInteger(v, p, { min: 1, max: 1_000_000 })),
    acceptanceCriteria: field(rec, 'acceptanceCriteria', path, expectString),
    dueAtMs: field(rec, 'dueAtMs', path, nonNegativeInt),
    status: field(rec, 'status', path, enumOf(OBLIGATION_STATUSES)),
    verdictSequence: field(rec, 'verdictSequence', path, nonNegativeInt),
    submissions: field(rec, 'submissions', path, listOf(decodeSubmission)),
    verdicts: field(rec, 'verdicts', path, listOf(decodeVerdict)),
  };
}

function decodeEvidence(value: unknown, path: string): MissionCandidateEvidence {
  const rec = expectRecord(value, path);
  return {
    evidenceId: field(rec, 'evidenceId', path, expectUuid),
    kind: field(rec, 'kind', path, enumOf(EVIDENCE_KINDS)),
    summary: field(rec, 'summary', path, expectString),
    submissionId: nullableField(rec, 'submissionId', path, expectUuid),
    dagRunId: nullableField(rec, 'dagRunId', path, expectUuid),
    recordedAtMs: field(rec, 'recordedAtMs', path, nonNegativeInt),
  };
}

function decodeCandidate(value: unknown, path: string): MissionCandidate {
  const rec = expectRecord(value, path);
  return {
    participationId: field(rec, 'participationId', path, expectUuid),
    profileId: field(rec, 'profileId', path, expectUuid),
    joined: field(rec, 'joined', path, expectBoolean),
    recordedResponse: nullableField(rec, 'recordedResponse', path, enumOf(CANDIDATE_RESPONSES)),
    effectiveResponse: field(rec, 'effectiveResponse', path, enumOf(EFFECTIVE_RESPONSES)),
    evidence: field(rec, 'evidence', path, listOf(decodeEvidence)),
  };
}

function decodePerformance(value: unknown, path: string): MissionPerformance {
  const rec = expectRecord(value, path);
  const performance: MissionPerformance = {
    acceptedWeight: field(rec, 'acceptedWeight', path, nonNegativeInt),
    obligationWeight: field(rec, 'obligationWeight', path, nonNegativeInt),
    pendingWeight: field(rec, 'pendingWeight', path, nonNegativeInt),
    state: field(rec, 'state', path, enumOf(PERFORMANCE_STATES)),
  };
  if (performance.acceptedWeight + performance.pendingWeight > performance.obligationWeight) {
    throw new WireDecodeError(path, 'accepted and pending weight exceed the obligation weight');
  }
  return performance;
}

function decodeMemberPerformance(value: unknown, path: string): MissionMemberPerformance {
  const rec = expectRecord(value, path);
  return {
    participationId: field(rec, 'participationId', path, expectUuid),
    profileId: field(rec, 'profileId', path, expectUuid),
    joined: field(rec, 'joined', path, expectBoolean),
    candidate: field(rec, 'candidate', path, expectBoolean),
    performance: field(rec, 'performance', path, decodePerformance),
  };
}

function decodeDispositionMember(value: unknown, path: string): DispositionMember {
  const rec = expectRecord(value, path);
  return {
    participationId: field(rec, 'participationId', path, expectUuid),
    candidate: field(rec, 'candidate', path, expectBoolean),
    effectiveResponse: nullableField(rec, 'effectiveResponse', path, enumOf(EFFECTIVE_RESPONSES)),
    substantiveWorkEvidenceId: nullableField(rec, 'substantiveWorkEvidenceId', path, expectUuid),
    qualificationEvidenceId: nullableField(rec, 'qualificationEvidenceId', path, expectUuid),
    tied: field(rec, 'tied', path, expectBoolean),
    performance: field(rec, 'performance', path, decodePerformance),
  };
}

function decodeDisposition(value: unknown, path: string): MissionDisposition {
  const rec = expectRecord(value, path);
  return {
    dispositionId: field(rec, 'dispositionId', path, expectUuid),
    sequence: field(rec, 'sequence', path, positiveInt),
    kind: field(rec, 'kind', path, enumOf(DISPOSITION_KINDS)),
    factRevision: field(rec, 'factRevision', path, positiveInt),
    leadershipRevisionBefore: field(rec, 'leadershipRevisionBefore', path, positiveInt),
    leadershipRevisionAfter: nullableField(rec, 'leadershipRevisionAfter', path, positiveInt),
    meritOutcome: nullableField(rec, 'meritOutcome', path, enumOf(MERIT_OUTCOMES)),
    selectedParticipationId: nullableField(rec, 'selectedParticipationId', path, expectUuid),
    holdReason: nullableField(rec, 'holdReason', path, enumOf(HOLD_REASONS)),
    holdCandidateParticipationId: nullableField(rec, 'holdCandidateParticipationId', path, expectUuid),
    leaderlessReason: nullableField(rec, 'leaderlessReason', path, enumOf(LEADERLESS_REASONS)),
    tiedCandidateParticipationIds: field(rec, 'tiedCandidateParticipationIds', path, listOf(expectUuid)),
    revalidated: field(rec, 'revalidated', path, expectBoolean),
    reason: nullableField(rec, 'reason', path, expectString),
    members: field(rec, 'members', path, listOf(decodeDispositionMember)),
    recordedAtMs: field(rec, 'recordedAtMs', path, nonNegativeInt),
  };
}

function decodePlan(value: unknown, path: string): MissionPlan {
  const rec = expectRecord(value, path);
  return {
    planId: field(rec, 'planId', path, expectUuid),
    state: field(rec, 'state', path, enumOf(PLAN_STATES)),
    revision: field(rec, 'revision', path, positiveInt),
    t0CommitAtMs: field(rec, 't0CommitAtMs', path, nonNegativeInt),
    t1SubmissionCutoffMs: field(rec, 't1SubmissionCutoffMs', path, nonNegativeInt),
    t2CheckpointMs: field(rec, 't2CheckpointMs', path, nonNegativeInt),
    startedAtMs: nullableField(rec, 'startedAtMs', path, nonNegativeInt),
    factRevision: field(rec, 'factRevision', path, nonNegativeInt),
    candidates: field(rec, 'candidates', path, listOf(decodeCandidate)),
    obligations: field(rec, 'obligations', path, listOf(decodeObligation)),
    ledger: field(rec, 'ledger', path, listOf(decodeMemberPerformance)),
    dispositions: field(rec, 'dispositions', path, listOf(decodeDisposition)),
  };
}

interface MissionScope {
  readonly organizationId: string;
  readonly teamId: string;
  readonly missionId?: string | undefined;
}

function sameId(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function expectScope(mission: OrganizationMission, scope: MissionScope, path: string): void {
  if (!sameId(mission.organizationId, scope.organizationId) || !sameId(mission.teamId, scope.teamId)) {
    throw new WireDecodeError(path, 'mission belongs to another organization or team');
  }
  if (scope.missionId !== undefined && !sameId(mission.missionId, scope.missionId)) {
    throw new WireDecodeError(`${path}.missionId`, 'does not match the requested mission');
  }
}

function decodeMission(value: unknown, path: string): OrganizationMission {
  const rec = expectRecord(value, path);
  return {
    missionId: field(rec, 'missionId', path, expectUuid),
    organizationId: field(rec, 'organizationId', path, expectUuid),
    teamId: field(rec, 'teamId', path, expectUuid),
    purpose: field(rec, 'purpose', path, expectString),
    state: field(rec, 'state', path, enumOf(MISSION_STATES)),
    closeReason: nullableField(rec, 'closeReason', path, enumOf(CLOSE_REASONS)),
    revision: field(rec, 'revision', path, positiveInt),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
    plan: nullableField(rec, 'plan', path, decodePlan),
  };
}

function decodeSummary(value: unknown, path: string): OrganizationMissionSummary {
  const rec = expectRecord(value, path);
  return {
    missionId: field(rec, 'missionId', path, expectUuid),
    purpose: field(rec, 'purpose', path, expectString),
    state: field(rec, 'state', path, enumOf(MISSION_STATES)),
    closeReason: nullableField(rec, 'closeReason', path, enumOf(CLOSE_REASONS)),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
    closedAtMs: nullableField(rec, 'closedAtMs', path, nonNegativeInt),
    planState: nullableField(rec, 'planState', path, enumOf(PLAN_STATES)),
    latestDispositionKind: nullableField(rec, 'latestDispositionKind', path, enumOf(DISPOSITION_KINDS)),
    meritOutcome: nullableField(rec, 'meritOutcome', path, enumOf(MERIT_OUTCOMES)),
  };
}

export function decodeOrganizationMissionList(value: unknown, expectedTeamId: string): OrganizationMissionList {
  const path = 'orchestration.organizationMissions';
  const rec = expectRecord(value, path);
  const teamId = field(rec, 'teamId', path, expectNonEmptyString);
  if (!sameId(teamId, expectedTeamId)) {
    throw new WireDecodeError(`${path}.teamId`, 'does not match the requested team');
  }
  return {
    teamId,
    leadership: field(rec, 'leadership', path, decodeLeadership),
    missions: field(rec, 'missions', path, listOf(decodeSummary)),
  };
}

export function decodeOrganizationMissionDetail(value: unknown, scope: MissionScope): OrganizationMission {
  const path = 'orchestration.organizationMission';
  const rec = expectRecord(value, path);
  const mission = field(rec, 'mission', path, decodeMission);
  expectScope(mission, scope, `${path}.mission`);
  return mission;
}

export function decodeOrganizationMissionMutation(
  value: unknown,
  scope: MissionScope,
): OrganizationMissionMutationResponse {
  const path = 'orchestration.organizationMissionMutation';
  const rec = expectRecord(value, path);
  const mission = field(rec, 'mission', path, decodeMission);
  expectScope(mission, scope, `${path}.mission`);
  return {
    mission,
    leadership: field(rec, 'leadership', path, decodeLeadership),
    replayed: field(rec, 'replayed', path, expectBoolean),
  };
}
