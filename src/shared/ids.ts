/**
 * Branded domain identifiers and strictly separated sequence/revision types.
 *
 * All constructors validate untrusted input at runtime before establishing a brand;
 * callers must never bypass constructors with `as` casts.
 */

export class IdentityParseError extends Error {
  public readonly field: string;
  public readonly reason: string;

  public constructor(field: string, reason: string) {
    super(`Invalid ${field}: ${reason}`);
    this.name = 'IdentityParseError';
    this.field = field;
    this.reason = reason;
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const HEX_64_REGEX = /^[0-9a-f]{64}$/;
const COMMIT_OID_REGEX = /^[0-9a-f]{40,64}$/i;

function assertUuidString(value: unknown, field: string, allowNil: boolean): string {
  if (typeof value !== 'string') {
    throw new IdentityParseError(field, `expected string, got ${typeof value}`);
  }
  if (!UUID_REGEX.test(value)) {
    throw new IdentityParseError(field, `expected UUID format`);
  }
  if (!allowNil && value.toLowerCase() === NIL_UUID) {
    throw new IdentityParseError(field, 'nil UUID is prohibited');
  }
  return value.toLowerCase();
}

function assertNonNegativeSafeInt(value: unknown, field: string, min = 0): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || !Number.isSafeInteger(value)) {
    throw new IdentityParseError(field, 'expected safe integer');
  }
  if (value < min) {
    throw new IdentityParseError(field, `expected integer >= ${String(min)}, got ${String(value)}`);
  }
  return value;
}

// --- Branded Domain IDs ---

declare const WorkspaceIdBrand: unique symbol;
declare const LocationIdBrand: unique symbol;
declare const GoalIdBrand: unique symbol;
declare const NodeIdBrand: unique symbol;
declare const SwarmRunIdBrand: unique symbol;
declare const SwarmChannelIdBrand: unique symbol;
declare const SwarmMemberIdBrand: unique symbol;
declare const SwarmMessageIdBrand: unique symbol;
declare const SwarmPanelIdBrand: unique symbol;
declare const SwarmVerdictIdBrand: unique symbol;
declare const SnapshotIdBrand: unique symbol;
declare const ProfileIdBrand: unique symbol;
declare const ActivityIdBrand: unique symbol;
declare const AssignmentIdBrand: unique symbol;
declare const SettlementIdBrand: unique symbol;
declare const RequestIdBrand: unique symbol;
declare const MigrationIdBrand: unique symbol;

export type WorkspaceId = string & { readonly [WorkspaceIdBrand]: true };
export type LocationId = string & { readonly [LocationIdBrand]: true };
export type GoalId = string & { readonly [GoalIdBrand]: true };
export type NodeId = string & { readonly [NodeIdBrand]: true };
export type SwarmRunId = string & { readonly [SwarmRunIdBrand]: true };
export type SwarmChannelId = string & { readonly [SwarmChannelIdBrand]: true };
export type SwarmMemberId = string & { readonly [SwarmMemberIdBrand]: true };
export type SwarmMessageId = string & { readonly [SwarmMessageIdBrand]: true };
export type SwarmPanelId = string & { readonly [SwarmPanelIdBrand]: true };
export type SwarmVerdictId = string & { readonly [SwarmVerdictIdBrand]: true };
export type SnapshotId = string & { readonly [SnapshotIdBrand]: true };
export type ProfileId = string & { readonly [ProfileIdBrand]: true };
export type ActivityId = string & { readonly [ActivityIdBrand]: true };
export type AssignmentId = string & { readonly [AssignmentIdBrand]: true };
export type SettlementId = string & { readonly [SettlementIdBrand]: true };
export type RequestId = string & { readonly [RequestIdBrand]: true };
export type MigrationId = string & { readonly [MigrationIdBrand]: true };

export function parseWorkspaceId(value: unknown, field = 'WorkspaceId'): WorkspaceId {
  return assertUuidString(value, field, false) as WorkspaceId;
}
export function parseLocationId(value: unknown, field = 'LocationId'): LocationId {
  return assertUuidString(value, field, false) as LocationId;
}
export function parseGoalId(value: unknown, field = 'GoalId'): GoalId {
  return assertUuidString(value, field, false) as GoalId;
}
export function parseNodeId(value: unknown, field = 'NodeId'): NodeId {
  return assertUuidString(value, field, false) as NodeId;
}
export function parseSwarmRunId(value: unknown, field = 'SwarmRunId'): SwarmRunId {
  return assertUuidString(value, field, false) as SwarmRunId;
}
export function parseSwarmChannelId(value: unknown, field = 'SwarmChannelId'): SwarmChannelId {
  return assertUuidString(value, field, false) as SwarmChannelId;
}
export function parseSwarmMemberId(value: unknown, field = 'SwarmMemberId'): SwarmMemberId {
  return assertUuidString(value, field, false) as SwarmMemberId;
}
export function parseSwarmMessageId(value: unknown, field = 'SwarmMessageId'): SwarmMessageId {
  return assertUuidString(value, field, false) as SwarmMessageId;
}
export function parseSwarmPanelId(value: unknown, field = 'SwarmPanelId'): SwarmPanelId {
  return assertUuidString(value, field, false) as SwarmPanelId;
}
export function parseSwarmVerdictId(value: unknown, field = 'SwarmVerdictId'): SwarmVerdictId {
  return assertUuidString(value, field, false) as SwarmVerdictId;
}
export function parseSnapshotId(value: unknown, field = 'SnapshotId'): SnapshotId {
  return assertUuidString(value, field, false) as SnapshotId;
}
export function parseProfileId(value: unknown, field = 'ProfileId'): ProfileId {
  return assertUuidString(value, field, false) as ProfileId;
}
export function parseActivityId(value: unknown, field = 'ActivityId'): ActivityId {
  return assertUuidString(value, field, false) as ActivityId;
}
export function parseAssignmentId(value: unknown, field = 'AssignmentId'): AssignmentId {
  return assertUuidString(value, field, false) as AssignmentId;
}
export function parseSettlementId(value: unknown, field = 'SettlementId'): SettlementId {
  return assertUuidString(value, field, false) as SettlementId;
}
export function parseRequestId(value: unknown, field = 'RequestId'): RequestId {
  return assertUuidString(value, field, false) as RequestId;
}
export function parseMigrationId(value: unknown, field = 'MigrationId'): MigrationId {
  return assertUuidString(value, field, false) as MigrationId;
}

export function createRequestId(): RequestId {
  return parseRequestId(globalThis.crypto.randomUUID(), 'RequestId');
}

export function createSettlementId(): SettlementId {
  return parseSettlementId(globalThis.crypto.randomUUID(), 'SettlementId');
}

// --- Branded Cryptographic Digests & Git OIDs ---

declare const Sha256HexBrand: unique symbol;
declare const CommitOidBrand: unique symbol;

export type Sha256Hex = string & { readonly [Sha256HexBrand]: true };
export type CommitOid = string & { readonly [CommitOidBrand]: true };

export function parseSha256Hex(value: unknown, field = 'Sha256Hex'): Sha256Hex {
  if (typeof value !== 'string' || !HEX_64_REGEX.test(value)) {
    throw new IdentityParseError(field, 'expected 64 lowercase hexadecimal characters');
  }
  return value as Sha256Hex;
}

export function parseCommitOid(value: unknown, field = 'CommitOid'): CommitOid {
  if (typeof value !== 'string' || !COMMIT_OID_REGEX.test(value.trim())) {
    throw new IdentityParseError(field, 'expected 40-64 hexadecimal commit OID');
  }
  return value as CommitOid;
}

// --- 3 Strictly Separated Sequence Spaces ---

// 1. SSE Realtime Stream Sequence Space: (epoch, sequence)
declare const SseEpochBrand: unique symbol;
declare const SseSequenceBrand: unique symbol;

export type SseEpoch = number & { readonly [SseEpochBrand]: true };
export type SseSequence = number & { readonly [SseSequenceBrand]: true };

export interface SseCursor {
  readonly epoch: SseEpoch;
  readonly sequence: SseSequence;
}

export function parseSseEpoch(value: unknown, field = 'SseEpoch'): SseEpoch {
  return assertNonNegativeSafeInt(value, field, 1) as SseEpoch;
}

export function parseSseSequence(value: unknown, field = 'SseSequence'): SseSequence {
  return assertNonNegativeSafeInt(value, field, 0) as SseSequence;
}

export function parsePositiveSseSequence(value: unknown, field = 'SseSequence'): SseSequence {
  return assertNonNegativeSafeInt(value, field, 1) as SseSequence;
}

export function parseSseCursorString(raw: unknown, field = 'Last-Event-ID'): SseCursor {
  if (typeof raw !== 'string') {
    throw new IdentityParseError(field, 'expected string epoch:sequence cursor');
  }
  const parts = raw.split(':');
  if (parts.length !== 2) {
    throw new IdentityParseError(field, 'expected single colon separating epoch:sequence');
  }
  const [rawEpoch, rawSeq] = parts;
  if (
    rawEpoch === undefined ||
    rawSeq === undefined ||
    !/^\d{1,20}$/.test(rawEpoch) ||
    !/^\d{1,20}$/.test(rawSeq)
  ) {
    throw new IdentityParseError(field, 'expected unsigned decimal components');
  }
  return {
    epoch: parseSseEpoch(Number(rawEpoch), `${field}.epoch`),
    sequence: parsePositiveSseSequence(Number(rawSeq), `${field}.sequence`),
  };
}

export function formatSseCursor(cursor: SseCursor): string {
  return `${String(cursor.epoch)}:${String(cursor.sequence)}`;
}

// 2. Swarm Board Sequence Space: #seq & 2-Phase Watermark (committedSeenSeq / inflightTargetSeq)
declare const SwarmBoardSeqBrand: unique symbol;

export type SwarmBoardSeq = number & { readonly [SwarmBoardSeqBrand]: true };

export interface SwarmMemberWatermark {
  readonly committedSeenSeq: SwarmBoardSeq;
  readonly inflightTargetSeq: SwarmBoardSeq;
}

export function parseSwarmBoardSeq(value: unknown, field = 'SwarmBoardSeq'): SwarmBoardSeq {
  return assertNonNegativeSafeInt(value, field, 0) as SwarmBoardSeq;
}

// 3. Forge Outbox Sequence Space: monotonic outbox log sequence
declare const ForgeOutboxSeqBrand: unique symbol;

export type ForgeOutboxSequence = number & { readonly [ForgeOutboxSeqBrand]: true };

export function parseForgeOutboxSequence(
  value: unknown,
  field = 'ForgeOutboxSequence',
): ForgeOutboxSequence {
  return assertNonNegativeSafeInt(value, field, 0) as ForgeOutboxSequence;
}

// --- Distinct Domain Revision Types ---

declare const DagRevisionBrand: unique symbol;
declare const LocationRevisionBrand: unique symbol;
declare const WorkspaceRevisionBrand: unique symbol;
declare const ProfileRevisionBrand: unique symbol;
declare const SwarmRevisionBrand: unique symbol;
declare const ScopeRevisionBrand: unique symbol;

export type DagRevision = number & { readonly [DagRevisionBrand]: true };
export type LocationRevision = number & { readonly [LocationRevisionBrand]: true };
export type WorkspaceRevision = number & { readonly [WorkspaceRevisionBrand]: true };
export type ProfileRevision = number & { readonly [ProfileRevisionBrand]: true };
export type SwarmRevision = number & { readonly [SwarmRevisionBrand]: true };
export type ScopeRevision = number & { readonly [ScopeRevisionBrand]: true };

export function parseDagRevision(value: unknown, field = 'DagRevision'): DagRevision {
  return assertNonNegativeSafeInt(value, field, 1) as DagRevision;
}

export function parseLocationRevision(value: unknown, field = 'LocationRevision'): LocationRevision {
  return assertNonNegativeSafeInt(value, field, 0) as LocationRevision;
}

export function parseWorkspaceRevision(
  value: unknown,
  field = 'WorkspaceRevision',
): WorkspaceRevision {
  return assertNonNegativeSafeInt(value, field, 0) as WorkspaceRevision;
}

export function parseProfileRevision(value: unknown, field = 'ProfileRevision'): ProfileRevision {
  return assertNonNegativeSafeInt(value, field, 1) as ProfileRevision;
}

export function parseSwarmRevision(value: unknown, field = 'SwarmRevision'): SwarmRevision {
  return assertNonNegativeSafeInt(value, field, 1) as SwarmRevision;
}

export function parseScopeRevision(value: unknown, field = 'ScopeRevision'): ScopeRevision {
  return assertNonNegativeSafeInt(value, field, 0) as ScopeRevision;
}
