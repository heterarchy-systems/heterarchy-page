import { decodeStringList, enumOf, expectEnum, expectInteger, expectNonEmptyString, expectRecord, expectString, field, nonNegativeInt, nullableField, parseJsonText, positiveInt, WireDecodeError } from '../../../shared/decode';
import { parseActivityId, parseDagRunId, parseForgeOutboxSequence, parseMigrationId, parsePositiveSseSequence, parseSettlementId, parseSnapshotId, parseSseCursorString, parseSseEpoch, parseSseSequence, parseWorkspaceId } from '../../../shared/ids';
import { decodeDagRunInspection } from './dagRunControlDecoders';
import { LAUNCH_LEDGER_STATUSES, REALTIME_EVENT_KINDS, REALTIME_RESYNC_REASONS, SETTLEMENT_JOURNAL_STATES } from './enumVocab';
import { decodeForgeEnvelope } from './envelopeHelpers';
import type { RawSseFrame } from '../sseParser';
import type { ForgeDagRunSettledOutboxEntry, ForgeDagRunSettlementGetResult, ForgeDagRunSettlementReceipt, MixedDagRunOverviewResponse, OrchestrationRealtimeEvent, OrchestrationResyncNotice, OrchestrationSseMessage, OutputStreamFrame, RealtimeResyncReason } from '../types';

function decodeForgeDagRunSettlementReceipt(
  value: unknown,
  path: string,
): ForgeDagRunSettlementReceipt {
  const rec = expectRecord(value, path);
  return {
    settlement_id: field(rec, 'settlement_id', path, parseSettlementId),
    dag_run_id: field(rec, 'dag_run_id', path, parseDagRunId),
    state: field(rec, 'state', path, enumOf(SETTLEMENT_JOURNAL_STATES)),
    settled_at_ms: field(rec, 'settled_at_ms', path, expectInteger),
    baseline_commit_oid: field(rec, 'baseline_commit_oid', path, expectString),
    converged_commit_oid: field(rec, 'converged_commit_oid', path, expectString),
    baseline_tree_blake3: field(rec, 'baseline_tree_blake3', path, expectString),
    settled_tree_blake3: field(rec, 'settled_tree_blake3', path, expectString),
    converged_diff_digest: field(rec, 'converged_diff_digest', path, expectString),
    settled_file_count: field(rec, 'settled_file_count', path, nonNegativeInt),
    upserted_paths: field(rec, 'upserted_paths', path, decodeStringList),
    deleted_paths: field(rec, 'deleted_paths', path, decodeStringList),
  };
}

function decodeForgeDagRunSettledOutboxEntry(
  value: unknown,
  path: string,
): ForgeDagRunSettledOutboxEntry {
  const rec = expectRecord(value, path);
  const factRec = field(rec, 'fact', path, expectRecord);
  const factKind = field(factRec, 'kind', `${path}.fact`, expectString);
  if (factKind !== 'dag_run_settled') {
    throw new WireDecodeError(`${path}.fact.kind`, `expected "dag_run_settled", got "${factKind}"`);
  }

  return {
    sequence: field(rec, 'sequence', path, parseForgeOutboxSequence),
    migration_id: field(rec, 'migration_id', path, parseMigrationId),
    destination_id: field(rec, 'destination_id', path, expectNonEmptyString),
    workspace_id: field(rec, 'workspace_id', path, parseWorkspaceId),
    fact: {
      kind: 'dag_run_settled',
      settlement_id: field(factRec, 'settlement_id', `${path}.fact`, parseSettlementId),
      workspace_id: field(factRec, 'workspace_id', `${path}.fact`, parseWorkspaceId),
      activity_id: nullableField(factRec, 'activity_id', `${path}.fact`, parseActivityId),
      dag_run_id: field(factRec, 'dag_run_id', `${path}.fact`, parseDagRunId),
      settled_file_count: field(factRec, 'settled_file_count', `${path}.fact`, nonNegativeInt),
      settled_tree_digest: field(factRec, 'settled_tree_digest', `${path}.fact`, expectString),
      converged_diff_digest: field(factRec, 'converged_diff_digest', `${path}.fact`, expectString),
      coordinator_agent_id: field(factRec, 'coordinator_agent_id', `${path}.fact`, expectNonEmptyString),
      coordinator_session_id: nullableField(factRec, 'coordinator_session_id', `${path}.fact`, expectString),
      settled_at_ms: field(factRec, 'settled_at_ms', `${path}.fact`, expectInteger),
    },
  };
}

function decodeForgeDagRunSettlementGet(value: unknown, path: string): ForgeDagRunSettlementGetResult {
  return decodeForgeEnvelope(value, path, (res, resPath) => {
    const rec = expectRecord(res, resPath);
    return {
      workspace_id: field(rec, 'workspace_id', resPath, parseWorkspaceId),
      dag_run_id: field(rec, 'dag_run_id', resPath, parseDagRunId),
      receipt: nullableField(rec, 'receipt', resPath, decodeForgeDagRunSettlementReceipt),
      outbox_entry: nullableField(rec, 'outbox_entry', resPath, decodeForgeDagRunSettledOutboxEntry),
    };
  });
}

export function decodeMixedDagRunOverviewResponse(value: unknown): MixedDagRunOverviewResponse {
  const path = 'mixed.dagRunOverview';
  const rec = expectRecord(value, path);
  return {
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    dagRunId: field(rec, 'dagRunId', path, parseDagRunId),
    forgeSettlement: field(rec, 'forge', path, decodeForgeDagRunSettlementGet),
    orchestration: field(rec, 'orchestration', path, decodeDagRunInspection),
  };
}

function decodeResyncReason(value: unknown, path: string): RealtimeResyncReason {
  if (typeof value === 'string') {
    return expectEnum(value, path, REALTIME_RESYNC_REASONS);
  }
  const rec = expectRecord(value, path);
  const lagRec = field(rec, 'lag', path, expectRecord);
  return {
    lag: {
      missedEvents: field(lagRec, 'missedEvents', `${path}.lag`, nonNegativeInt),
    },
  };
}

export function decodeOrchestrationRealtimeEvent(value: unknown): OrchestrationRealtimeEvent {
  const path = 'sse.state_changed';
  const rec = expectRecord(value, path);
  return {
    epoch: field(rec, 'epoch', path, parseSseEpoch),
    sequence: field(rec, 'sequence', path, parsePositiveSseSequence),
    kind: field(rec, 'kind', path, enumOf(REALTIME_EVENT_KINDS)),
    resourceId: field(rec, 'resourceId', path, expectNonEmptyString),
    resourceRevision: field(rec, 'resourceRevision', path, nonNegativeInt),
    workspaceId: nullableField(rec, 'workspaceId', path, parseWorkspaceId),
    occurredAtMs: field(rec, 'occurredAtMs', path, positiveInt),
  };
}

export function decodeOrchestrationResyncNotice(value: unknown): OrchestrationResyncNotice {
  const path = 'sse.resync_required';
  const rec = expectRecord(value, path);
  return {
    reason: field(rec, 'reason', path, decodeResyncReason),
    currentEpoch: field(rec, 'currentEpoch', path, parseSseEpoch),
    lastDeliveredSequence: field(rec, 'lastDeliveredSequence', path, parseSseSequence),
  };
}

export function decodeOrchestrationSseFrame(frame: RawSseFrame): OrchestrationSseMessage {
  const parsed = parseJsonText(frame.data, 'sse.data');
  if (frame.event === 'state_changed') {
    const event = decodeOrchestrationRealtimeEvent(parsed);
    if (frame.id === null) {
      throw new WireDecodeError('sse.id', 'state_changed frame requires id cursor');
    }
    const cursor = parseSseCursorString(frame.id, 'sse.id');
    if (cursor.epoch !== event.epoch || cursor.sequence !== event.sequence) {
      throw new WireDecodeError('sse.id', 'SSE id cursor disagrees with payload epoch/sequence');
    }
    return { type: 'state_changed', id: frame.id, event };
  }
  if (frame.event === 'resync_required') {
    const notice = decodeOrchestrationResyncNotice(parsed);
    const retryMs =
      frame.retry !== null && /^\d{1,10}$/.test(frame.retry) ? Number(frame.retry) : null;
    return { type: 'resync_required', retryMs, notice };
  }
  throw new WireDecodeError('sse.event', `unexpected SSE event name "${String(frame.event)}"`);
}

export function decodeOutputStreamFrame(frame: RawSseFrame): OutputStreamFrame {
  const parsed = parseJsonText(frame.data, 'outputStream.data');
  if (frame.event === 'snapshot_prefix') {
    const path = 'outputStream.snapshot_prefix';
    const rec = expectRecord(parsed, path);
    return {
      type: 'snapshot_prefix',
      payload: {
        snapshotId: field(rec, 'snapshotId', path, parseSnapshotId),
        workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
        offset: field(rec, 'offset', path, nonNegativeInt),
        text: field(rec, 'text', path, expectString),
        status: field(rec, 'status', path, enumOf(LAUNCH_LEDGER_STATUSES)),
      },
    };
  }
  if (frame.event === 'delta') {
    const path = 'outputStream.delta';
    const rec = expectRecord(parsed, path);
    return {
      type: 'delta',
      payload: {
        snapshotId: field(rec, 'snapshotId', path, parseSnapshotId),
        offset: field(rec, 'offset', path, nonNegativeInt),
        chunk: field(rec, 'chunk', path, expectString),
      },
    };
  }
  if (frame.event === 'completed') {
    const path = 'outputStream.completed';
    const rec = expectRecord(parsed, path);
    return {
      type: 'completed',
      payload: {
        snapshotId: field(rec, 'snapshotId', path, parseSnapshotId),
        totalBytes: field(rec, 'totalBytes', path, nonNegativeInt),
        status: field(rec, 'status', path, enumOf(LAUNCH_LEDGER_STATUSES)),
        exitCode: nullableField(rec, 'exitCode', path, expectInteger),
      },
    };
  }
  throw new WireDecodeError(
    'outputStream.event',
    `unexpected output-stream SSE event "${String(frame.event)}"`,
  );
}
