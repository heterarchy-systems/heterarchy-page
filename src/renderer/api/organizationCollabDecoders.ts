import {
  decodeStringList,
  enumOf,
  expectBoolean,
  expectNonEmptyString,
  expectRecord,
  expectString,
  field,
  listOf,
  nonNegativeInt,
  optionalNullableField,
  positiveInt,
  WireDecodeError,
} from '../../shared/decode';
import { expectUuid } from './nativeOrganizationDecoders';
import type {
  DeleteOrganizationCollabResponse,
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
    state: field(rec, 'state', path, enumOf(SESSION_STATES)),
    selectionMode: field(rec, 'selectionMode', path, enumOf(SELECTION_MODES)),
    selectedTeamIds: field(rec, 'selectedTeamIds', path, decodeStringList),
    ceoFullDelegation: field(rec, 'ceoFullDelegation', path, expectBoolean),
    maxPeerRejectionRounds: field(rec, 'maxPeerRejectionRounds', path, nonNegativeInt),
    peerRejectionCount: field(rec, 'peerRejectionCount', path, nonNegativeInt),
    humanReviewReason: optionalNullableField(rec, 'humanReviewReason', path, expectString),
    ownerInboxItemId: optionalNullableField(rec, 'ownerInboxItemId', path, expectNonEmptyString),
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
    runState: optionalNullableField(rec, 'runState', path, enumOf(TEAM_RUN_STATES)),
    worktreeRef: optionalNullableField(rec, 'worktreeRef', path, expectString),
    promotedCommitOid: optionalNullableField(rec, 'promotedCommitOid', path, expectString),
    startedAtMs: field(rec, 'startedAtMs', path, nonNegativeInt),
    settledAtMs: optionalNullableField(rec, 'settledAtMs', path, nonNegativeInt),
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
    packetKind: field(rec, 'packetKind', path, enumOf(PACKET_KINDS)),
    sourceDagRunId: optionalNullableField(rec, 'sourceDagRunId', path, expectNonEmptyString),
    fromUnitKind: field(rec, 'fromUnitKind', path, enumOf(UNIT_KINDS)),
    fromTeamId: optionalNullableField(rec, 'fromTeamId', path, expectNonEmptyString),
    fromDisplayName: field(rec, 'fromDisplayName', path, expectString),
    toUnitKind: field(rec, 'toUnitKind', path, enumOf(UNIT_KINDS)),
    toTeamId: optionalNullableField(rec, 'toTeamId', path, expectNonEmptyString),
    toDisplayName: field(rec, 'toDisplayName', path, expectString),
    summary: field(rec, 'summary', path, expectString),
    bodyMarkdown: field(rec, 'bodyMarkdown', path, expectString),
    decisionRequest: optionalNullableField(rec, 'decisionRequest', path, expectString),
    riskAndStatus: optionalNullableField(rec, 'riskAndStatus', path, expectString),
    acceptanceCriteria: field(rec, 'acceptanceCriteria', path, decodeStringList),
    worktreeSnapshotOid: optionalNullableField(rec, 'worktreeSnapshotOid', path, expectString),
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
    triggerReason: field(rec, 'triggerReason', path, enumOf(DELEGATION_TRIGGERS)),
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
  const sessions = field(rec, 'sessions', path, listOf(decodeOrganizationCollabSession));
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
  const teamRuns = field(rec, 'teamRuns', path, listOf(decodeOrganizationCollabTeamRun));
  const packets = field(rec, 'packets', path, listOf(decodeOrganizationCollabPacket));
  const delegatedReceipts = field(rec, 'delegatedReceipts', path, listOf(decodeOrganizationCollabDelegatedReceipt));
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
  const deletedDagRunIds = field(rec, 'deletedDagRunIds', path, decodeStringList);
  return { organizationId, collabSessionId, deleted, deletedDagRunIds };
}
