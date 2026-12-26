import {
  WireDecodeError,
  decodeArray,
  expectArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectNullable,
  expectOptionalField,
  expectRecord,
  expectString,
  hasOwnField,
} from '../../shared/decode';
import { expectUuid, field, type FieldDecoder } from './nativeOrganizationDecoders';
import type {
  DeleteOrganizationCollabResponse,
  OrganizationCollabCandidateRepository,
  OrganizationCollabCandidateScopeCapsule,
  OrganizationCollabDelegatedReceipt,
  OrganizationCollabDelegationTrigger,
  OrganizationCollabInspection,
  OrganizationCollabListResponse,
  OrganizationCollabPacket,
  OrganizationCollabPacketKind,
  OrganizationCollabSelectionMode,
  OrganizationCollabSession,
  OrganizationCollabSessionState,
  OrganizationCollabTeamRun,
  OrganizationCollabTeamRunState,
  OrganizationCollabUnitKind,
} from './organizationCollabTypes';
import {
  ORGANIZATION_COLLAB_MAX_CANDIDATE_ALLOWED_PATH_BYTES,
  ORGANIZATION_COLLAB_MAX_CANDIDATE_ALLOWED_PATHS,
  ORGANIZATION_COLLAB_MAX_CANDIDATE_REPOSITORIES,
  ORGANIZATION_COLLAB_MAX_CANDIDATE_REQUEST_BYTES,
  ORGANIZATION_COLLAB_MAX_CANDIDATE_UNTRACKED_PATHS,
} from './organizationCollabWire';

const SESSION_STATES: readonly OrganizationCollabSessionState[] = [
  'PLANNING',
  'ACTIVE',
  'HUMAN_REVIEW',
  'SETTLED',
  'FAILED',
  'ABORTED',
];

const TEAM_RUN_STATES: readonly OrganizationCollabTeamRunState[] = [
  'PLANNING',
  'ACTIVE',
  'CONVERGING',
  'CANDIDATE_READY',
  'REPLAN_REQUESTED',
  'HUMAN_REVIEW',
  'SETTLED',
  'FAILED',
  'ABORTED',
];

const SELECTION_MODES: readonly OrganizationCollabSelectionMode[] = [
  'CEO_AUTONOMOUS',
  'EXPLICIT_TEAMS',
];

const UNIT_KINDS: readonly OrganizationCollabUnitKind[] = ['ORCHESTRATOR', 'TEAM'];

const PACKET_KINDS: readonly OrganizationCollabPacketKind[] = [
  'CEO_DISPATCH',
  'EXECUTIVE_REPORT',
  'PEER_HANDOFF',
  'PEER_REJECTION',
  'CEO_ARBITRATION',
];

const DELEGATION_TRIGGERS: readonly OrganizationCollabDelegationTrigger[] = [
  'PEER_REJECTION_BUDGET_EXHAUSTED',
  'CROSS_TEAM_VETO_DEADLOCK',
  'FINAL_COLLAB_SIGN_OFF',
];

const nonNegativeInt: FieldDecoder<number> = (value, path) =>
  expectInteger(value, path, { min: 0 });
const positiveInt: FieldDecoder<number> = (value, path) =>
  expectInteger(value, path, { min: 1 });

function optionalNullable<T>(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  decode: FieldDecoder<T>,
): T | null {
  return expectOptionalField(rec, key, path, (v, p) => expectNullable(v, p, decode)) ?? null;
}

function rejectUnknownFields(
  record: Record<string, unknown>,
  path: string,
  allowed: ReadonlySet<string>,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) throw new WireDecodeError(`${path}.${key}`, 'unknown field');
  }
}

function decodeCandidateCapsulePath(value: unknown, path: string): string {
  const decoded = expectString(value, path);
  if (decoded.trim().length === 0 || decoded.length > 4096) {
    throw new WireDecodeError(path, 'expected a nonblank path no longer than 4096 characters');
  }
  return decoded;
}

function decodeCandidateRepository(value: unknown, path: string): OrganizationCollabCandidateRepository {
  const record = expectRecord(value, path);
  rejectUnknownFields(record, path, new Set(['root', 'expectedHeadCommitOid', 'untrackedPaths']));
  const root = decodeCandidateCapsulePath(record.root, `${path}.root`);
  const expectedHeadCommitOid = expectString(record.expectedHeadCommitOid, `${path}.expectedHeadCommitOid`);
  if (!/^[0-9a-f]{40}$/.test(expectedHeadCommitOid)) {
    throw new WireDecodeError(`${path}.expectedHeadCommitOid`, 'expected a canonical lowercase SHA-1 OID');
  }
  if (!hasOwnField(record, 'untrackedPaths')) return { root, expectedHeadCommitOid };
  const rawPaths = expectArray(record.untrackedPaths, `${path}.untrackedPaths`);
  if (rawPaths.length > ORGANIZATION_COLLAB_MAX_CANDIDATE_UNTRACKED_PATHS) {
    throw new WireDecodeError(`${path}.untrackedPaths`, 'exceeds the 64-path bound');
  }
  const untrackedPaths = rawPaths.map((item, index) =>
    decodeCandidateCapsulePath(item, `${path}.untrackedPaths[${String(index)}]`),
  );
  return { root, expectedHeadCommitOid, untrackedPaths };
}

/** Decode only the existing typed source capsule and exact path list pasted by the operator. */
export function decodeOrganizationCollabCandidateScopeCapsule(
  source: string,
): OrganizationCollabCandidateScopeCapsule {
  if (new TextEncoder().encode(source).byteLength > ORGANIZATION_COLLAB_MAX_CANDIDATE_REQUEST_BYTES) {
    throw new WireDecodeError('organization.collab.candidateScope', 'exceeds the 128 KiB byte limit');
  }
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    throw new WireDecodeError('organization.collab.candidateScope', 'expected valid JSON');
  }
  const path = 'organization.collab.candidateScope';
  const record = expectRecord(value, path);
  rejectUnknownFields(
    record,
    path,
    new Set(['agentId', 'expectedAgentRevision', 'scopedSource', 'allowedPaths']),
  );
  if (!hasOwnField(record, 'agentId') || !hasOwnField(record, 'expectedAgentRevision')) {
    throw new WireDecodeError(
      `${path}.agentContext`,
      'requires agentId and expectedAgentRevision from a Forge AgentInstance context readback',
    );
  }
  const agentId = expectUuid(record.agentId, `${path}.agentId`);
  const expectedAgentRevision = positiveInt(
    record.expectedAgentRevision,
    `${path}.expectedAgentRevision`,
  );
  const scopedSourceRecord = expectRecord(record.scopedSource, `${path}.scopedSource`);
  rejectUnknownFields(scopedSourceRecord, `${path}.scopedSource`, new Set(['repositories']));
  const rawRepositories = expectArray(
    scopedSourceRecord.repositories,
    `${path}.scopedSource.repositories`,
  );
  if (
    rawRepositories.length < 1 ||
    rawRepositories.length > ORGANIZATION_COLLAB_MAX_CANDIDATE_REPOSITORIES
  ) {
    throw new WireDecodeError(`${path}.scopedSource.repositories`, 'expected between 1 and 16 roots');
  }
  const repositories = rawRepositories.map((repository, index) =>
    decodeCandidateRepository(repository, `${path}.scopedSource.repositories[${String(index)}]`),
  );
  const rawAllowedPaths = expectArray(record.allowedPaths, `${path}.allowedPaths`);
  if (
    rawAllowedPaths.length < 1 ||
    rawAllowedPaths.length > ORGANIZATION_COLLAB_MAX_CANDIDATE_ALLOWED_PATHS
  ) {
    throw new WireDecodeError(`${path}.allowedPaths`, 'expected between 1 and 64 exact paths');
  }
  const allowedPaths = rawAllowedPaths.map((item, index) =>
    decodeCandidateCapsulePath(item, `${path}.allowedPaths[${String(index)}]`),
  );
  const allowedPathBytes = allowedPaths.reduce(
    (bytes, allowedPath) => bytes + new TextEncoder().encode(allowedPath).byteLength,
    0,
  );
  if (allowedPathBytes > ORGANIZATION_COLLAB_MAX_CANDIDATE_ALLOWED_PATH_BYTES) {
    throw new WireDecodeError(`${path}.allowedPaths`, 'exceeds the 64 KiB byte limit');
  }
  return { agentId, expectedAgentRevision, scopedSource: { repositories }, allowedPaths };
}

export function decodeOrganizationCollabSession(
  value: unknown,
  path: string,
): OrganizationCollabSession {
  const rec = expectRecord(value, path);
  return {
    collabSessionId: field(rec, 'collabSessionId', path, expectNonEmptyString),
    organizationId: field(rec, 'organizationId', path, expectUuid),
    workspaceId: field(rec, 'workspaceId', path, expectNonEmptyString),
    requestId: field(rec, 'requestId', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectString),
    prompt: field(rec, 'prompt', path, expectString),
    state: field(rec, 'state', path, (v, p) => expectEnum(v, p, SESSION_STATES)),
    selectionMode: field(rec, 'selectionMode', path, (v, p) => expectEnum(v, p, SELECTION_MODES)),
    selectedTeamIds: field(rec, 'selectedTeamIds', path, (v, p) => decodeArray(v, p, expectString)),
    ceoFullDelegation: field(rec, 'ceoFullDelegation', path, expectBoolean),
    maxPeerRejectionRounds: field(rec, 'maxPeerRejectionRounds', path, nonNegativeInt),
    peerRejectionCount: field(rec, 'peerRejectionCount', path, nonNegativeInt),
    humanReviewReason: optionalNullable(rec, 'humanReviewReason', path, expectString),
    ownerInboxItemId: optionalNullable(rec, 'ownerInboxItemId', path, expectNonEmptyString),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
  };
}

function decodeOrganizationCollabTeamRun(
  value: unknown,
  path: string,
): OrganizationCollabTeamRun {
  const rec = expectRecord(value, path);
  return {
    teamRunOrdinal: field(rec, 'teamRunOrdinal', path, positiveInt),
    teamId: field(rec, 'teamId', path, expectNonEmptyString),
    teamName: field(rec, 'teamName', path, expectString),
    dagRunId: field(rec, 'dagRunId', path, expectNonEmptyString),
    attemptRound: field(rec, 'attemptRound', path, positiveInt),
    runState: optionalNullable(rec, 'runState', path, (v, p) => expectEnum(v, p, TEAM_RUN_STATES)),
    worktreeRef: optionalNullable(rec, 'worktreeRef', path, expectString),
    promotedCommitOid: optionalNullable(rec, 'promotedCommitOid', path, expectString),
    startedAtMs: field(rec, 'startedAtMs', path, nonNegativeInt),
    settledAtMs: optionalNullable(rec, 'settledAtMs', path, nonNegativeInt),
  };
}

function decodeOrganizationCollabPacket(
  value: unknown,
  path: string,
): OrganizationCollabPacket {
  const rec = expectRecord(value, path);
  return {
    packetId: field(rec, 'packetId', path, expectNonEmptyString),
    collabSessionId: field(rec, 'collabSessionId', path, expectNonEmptyString),
    seq: field(rec, 'seq', path, positiveInt),
    packetKind: field(rec, 'packetKind', path, (v, p) => expectEnum(v, p, PACKET_KINDS)),
    sourceDagRunId: optionalNullable(rec, 'sourceDagRunId', path, expectNonEmptyString),
    fromUnitKind: field(rec, 'fromUnitKind', path, (v, p) => expectEnum(v, p, UNIT_KINDS)),
    fromTeamId: optionalNullable(rec, 'fromTeamId', path, expectNonEmptyString),
    fromDisplayName: field(rec, 'fromDisplayName', path, expectString),
    toUnitKind: field(rec, 'toUnitKind', path, (v, p) => expectEnum(v, p, UNIT_KINDS)),
    toTeamId: optionalNullable(rec, 'toTeamId', path, expectNonEmptyString),
    toDisplayName: field(rec, 'toDisplayName', path, expectString),
    summary: field(rec, 'summary', path, expectString),
    bodyMarkdown: field(rec, 'bodyMarkdown', path, expectString),
    decisionRequest: optionalNullable(rec, 'decisionRequest', path, expectString),
    riskAndStatus: optionalNullable(rec, 'riskAndStatus', path, expectString),
    acceptanceCriteria: field(rec, 'acceptanceCriteria', path, (v, p) =>
      decodeArray(v, p, expectString),
    ),
    worktreeSnapshotOid: optionalNullable(rec, 'worktreeSnapshotOid', path, expectString),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
  };
}

function decodeOrganizationCollabDelegatedReceipt(
  value: unknown,
  path: string,
): OrganizationCollabDelegatedReceipt {
  const rec = expectRecord(value, path);
  return {
    receiptId: field(rec, 'receiptId', path, expectNonEmptyString),
    collabSessionId: field(rec, 'collabSessionId', path, expectNonEmptyString),
    seq: field(rec, 'seq', path, positiveInt),
    triggerReason: field(rec, 'triggerReason', path, (v, p) =>
      expectEnum(v, p, DELEGATION_TRIGGERS),
    ),
    decisionSummary: field(rec, 'decisionSummary', path, expectString),
    rationaleMarkdown: field(rec, 'rationaleMarkdown', path, expectString),
    withinWorkspaceSandbox: field(rec, 'withinWorkspaceSandbox', path, expectBoolean),
    recordedAtMs: field(rec, 'recordedAtMs', path, nonNegativeInt),
  };
}

export function decodeOrganizationCollabListResponse(
  value: unknown,
  expectedOrganizationId?: string,
): OrganizationCollabListResponse {
  const path = 'orchestration.organizationCollabList';
  const rec = expectRecord(value, path);
  const sessions = field(rec, 'sessions', path, (v, p) =>
    decodeArray(v, p, decodeOrganizationCollabSession),
  );
  if (expectedOrganizationId !== undefined) {
    const expected = expectedOrganizationId.toLowerCase();
    for (let i = 0; i < sessions.length; i += 1) {
      const session = sessions[i];
      if (session !== undefined && session.organizationId !== expected) {
        throw new WireDecodeError(
          `${path}.sessions[${String(i)}].organizationId`,
          'does not match requested organization',
        );
      }
    }
  }
  return { sessions };
}

export function decodeOrganizationCollabInspection(
  value: unknown,
  expected?: {
    readonly organizationId?: string | undefined;
    readonly collabSessionId?: string | undefined;
  },
): OrganizationCollabInspection {
  const path = 'orchestration.organizationCollabInspection';
  const rec = expectRecord(value, path);
  const session = field(rec, 'session', path, decodeOrganizationCollabSession);
  if (
    expected?.organizationId !== undefined &&
    session.organizationId !== expected.organizationId.toLowerCase()
  ) {
    throw new WireDecodeError(`${path}.session.organizationId`, 'does not match requested organization');
  }
  if (
    expected?.collabSessionId !== undefined &&
    session.collabSessionId !== expected.collabSessionId
  ) {
    throw new WireDecodeError(`${path}.session.collabSessionId`, 'does not match requested session');
  }
  const teamRuns = field(rec, 'teamRuns', path, (v, p) =>
    decodeArray(v, p, decodeOrganizationCollabTeamRun),
  );
  const packets = field(rec, 'packets', path, (v, p) =>
    decodeArray(v, p, decodeOrganizationCollabPacket),
  );
  const delegatedReceipts = field(rec, 'delegatedReceipts', path, (v, p) =>
    decodeArray(v, p, decodeOrganizationCollabDelegatedReceipt),
  );
  return { session, teamRuns, packets, delegatedReceipts };
}

export function decodeDeleteOrganizationCollabResponse(
  value: unknown,
  expected?: {
    readonly organizationId?: string | undefined;
    readonly collabSessionId?: string | undefined;
  },
): DeleteOrganizationCollabResponse {
  const path = 'orchestration.organizationCollabDelete';
  const rec = expectRecord(value, path);
  const organizationId = field(rec, 'organizationId', path, expectNonEmptyString);
  const collabSessionId = field(rec, 'collabSessionId', path, expectNonEmptyString);
  if (
    expected?.organizationId !== undefined &&
    organizationId.toLowerCase() !== expected.organizationId.toLowerCase()
  ) {
    throw new WireDecodeError(`${path}.organizationId`, 'does not match requested organization');
  }
  if (
    expected?.collabSessionId !== undefined &&
    collabSessionId !== expected.collabSessionId
  ) {
    throw new WireDecodeError(`${path}.collabSessionId`, 'does not match requested session');
  }
  const deleted = field(rec, 'deleted', path, expectBoolean);
  const deletedDagRunIds = field(rec, 'deletedDagRunIds', path, (v, p) =>
    decodeArray(v, p, expectString),
  );
  return { organizationId, collabSessionId, deleted, deletedDagRunIds };
}
