// Domain decoders (mixedAndSseDecoders) — split from src/renderer/api/decoders.ts.

import { WireDecodeError, decodeArray, expectEnum, expectInteger, expectNonEmptyString, expectNullable, expectRecord, expectString, parseJsonText, requireField } from '../../../shared/decode';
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
    settlement_id: parseSettlementId(
      requireField(rec, 'settlement_id', path),
      `${path}.settlement_id`,
    ),
    dag_run_id: parseDagRunId(
      requireField(rec, 'dag_run_id', path),
      `${path}.dag_run_id`,
    ),
    state: expectEnum(
      requireField(rec, 'state', path),
      `${path}.state`,
      SETTLEMENT_JOURNAL_STATES,
    ),
    settled_at_ms: expectInteger(requireField(rec, 'settled_at_ms', path), `${path}.settled_at_ms`),
    baseline_commit_oid: expectString(
      requireField(rec, 'baseline_commit_oid', path),
      `${path}.baseline_commit_oid`,
    ),
    converged_commit_oid: expectString(
      requireField(rec, 'converged_commit_oid', path),
      `${path}.converged_commit_oid`,
    ),
    baseline_tree_blake3: expectString(
      requireField(rec, 'baseline_tree_blake3', path),
      `${path}.baseline_tree_blake3`,
    ),
    settled_tree_blake3: expectString(
      requireField(rec, 'settled_tree_blake3', path),
      `${path}.settled_tree_blake3`,
    ),
    converged_diff_digest: expectString(
      requireField(rec, 'converged_diff_digest', path),
      `${path}.converged_diff_digest`,
    ),
    settled_file_count: expectInteger(
      requireField(rec, 'settled_file_count', path),
      `${path}.settled_file_count`,
      { min: 0 },
    ),
    upserted_paths: decodeArray(
      requireField(rec, 'upserted_paths', path),
      `${path}.upserted_paths`,
      expectString,
    ),
    deleted_paths: decodeArray(
      requireField(rec, 'deleted_paths', path),
      `${path}.deleted_paths`,
      expectString,
    ),
  };
}

function decodeForgeDagRunSettledOutboxEntry(
  value: unknown,
  path: string,
): ForgeDagRunSettledOutboxEntry {
  const rec = expectRecord(value, path);
  const factRec = expectRecord(requireField(rec, 'fact', path), `${path}.fact`);
  const factKind = expectString(requireField(factRec, 'kind', `${path}.fact`), `${path}.fact.kind`);
  if (factKind !== 'dag_run_settled') {
    throw new WireDecodeError(`${path}.fact.kind`, `expected "dag_run_settled", got "${factKind}"`);
  }

  return {
    sequence: parseForgeOutboxSequence(requireField(rec, 'sequence', path), `${path}.sequence`),
    migration_id: parseMigrationId(
      requireField(rec, 'migration_id', path),
      `${path}.migration_id`,
    ),
    destination_id: expectNonEmptyString(
      requireField(rec, 'destination_id', path),
      `${path}.destination_id`,
    ),
    workspace_id: parseWorkspaceId(
      requireField(rec, 'workspace_id', path),
      `${path}.workspace_id`,
    ),
    fact: {
      kind: 'dag_run_settled',
      settlement_id: parseSettlementId(
        requireField(factRec, 'settlement_id', `${path}.fact`),
        `${path}.fact.settlement_id`,
      ),
      workspace_id: parseWorkspaceId(
        requireField(factRec, 'workspace_id', `${path}.fact`),
        `${path}.fact.workspace_id`,
      ),
      activity_id: expectNullable(
        requireField(factRec, 'activity_id', `${path}.fact`),
        `${path}.fact.activity_id`,
        (v, p) => parseActivityId(v, p),
      ),
      dag_run_id: parseDagRunId(
        requireField(factRec, 'dag_run_id', `${path}.fact`),
        `${path}.fact.dag_run_id`,
      ),
      settled_file_count: expectInteger(
        requireField(factRec, 'settled_file_count', `${path}.fact`),
        `${path}.fact.settled_file_count`,
        { min: 0 },
      ),
      settled_tree_digest: expectString(
        requireField(factRec, 'settled_tree_digest', `${path}.fact`),
        `${path}.fact.settled_tree_digest`,
      ),
      converged_diff_digest: expectString(
        requireField(factRec, 'converged_diff_digest', `${path}.fact`),
        `${path}.fact.converged_diff_digest`,
      ),
      coordinator_agent_id: expectNonEmptyString(
        requireField(factRec, 'coordinator_agent_id', `${path}.fact`),
        `${path}.fact.coordinator_agent_id`,
      ),
      coordinator_session_id: expectNullable(
        requireField(factRec, 'coordinator_session_id', `${path}.fact`),
        `${path}.fact.coordinator_session_id`,
        expectString,
      ),
      settled_at_ms: expectInteger(
        requireField(factRec, 'settled_at_ms', `${path}.fact`),
        `${path}.fact.settled_at_ms`,
      ),
    },
  };
}

function decodeForgeDagRunSettlementGet(value: unknown, path: string): ForgeDagRunSettlementGetResult {
  return decodeForgeEnvelope(value, path, (res, resPath) => {
    const rec = expectRecord(res, resPath);
    return {
      workspace_id: parseWorkspaceId(
        requireField(rec, 'workspace_id', resPath),
        `${resPath}.workspace_id`,
      ),
      dag_run_id: parseDagRunId(
        requireField(rec, 'dag_run_id', resPath),
        `${resPath}.dag_run_id`,
      ),
      receipt: expectNullable(
        requireField(rec, 'receipt', resPath),
        `${resPath}.receipt`,
        decodeForgeDagRunSettlementReceipt,
      ),
      outbox_entry: expectNullable(
        requireField(rec, 'outbox_entry', resPath),
        `${resPath}.outbox_entry`,
        decodeForgeDagRunSettledOutboxEntry,
      ),
    };
  });
}

export function decodeMixedDagRunOverviewResponse(value: unknown): MixedDagRunOverviewResponse {
  const path = 'mixed.dagRunOverview';
  const rec = expectRecord(value, path);
  return {
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    dagRunId: parseDagRunId(requireField(rec, 'dagRunId', path), `${path}.dagRunId`),
    forgeSettlement: decodeForgeDagRunSettlementGet(
      requireField(rec, 'forge', path),
      `${path}.forge`,
    ),
    orchestration: decodeDagRunInspection(
      requireField(rec, 'orchestration', path),
      `${path}.orchestration`,
    ),
  };
}

function decodeResyncReason(value: unknown, path: string): RealtimeResyncReason {
  if (typeof value === 'string') {
    return expectEnum(value, path, REALTIME_RESYNC_REASONS);
  }
  const rec = expectRecord(value, path);
  const lagRec = expectRecord(requireField(rec, 'lag', path), `${path}.lag`);
  return {
    lag: {
      missedEvents: expectInteger(
        requireField(lagRec, 'missedEvents', `${path}.lag`),
        `${path}.lag.missedEvents`,
        { min: 0 },
      ),
    },
  };
}

export function decodeOrchestrationRealtimeEvent(
  value: unknown,
  path = 'sse.state_changed',
): OrchestrationRealtimeEvent {
  const rec = expectRecord(value, path);
  return {
    epoch: parseSseEpoch(requireField(rec, 'epoch', path), `${path}.epoch`),
    sequence: parsePositiveSseSequence(requireField(rec, 'sequence', path), `${path}.sequence`),
    kind: expectEnum(requireField(rec, 'kind', path), `${path}.kind`, REALTIME_EVENT_KINDS),
    resourceId: expectNonEmptyString(
      requireField(rec, 'resourceId', path),
      `${path}.resourceId`,
    ),
    resourceRevision: expectInteger(
      requireField(rec, 'resourceRevision', path),
      `${path}.resourceRevision`,
      { min: 0 },
    ),
    workspaceId: expectNullable(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
      (v, p) => parseWorkspaceId(v, p),
    ),
    occurredAtMs: expectInteger(requireField(rec, 'occurredAtMs', path), `${path}.occurredAtMs`, {
      min: 1,
    }),
  };
}

export function decodeOrchestrationResyncNotice(
  value: unknown,
  path = 'sse.resync_required',
): OrchestrationResyncNotice {
  const rec = expectRecord(value, path);
  return {
    reason: decodeResyncReason(requireField(rec, 'reason', path), `${path}.reason`),
    currentEpoch: parseSseEpoch(requireField(rec, 'currentEpoch', path), `${path}.currentEpoch`),
    lastDeliveredSequence: parseSseSequence(
      requireField(rec, 'lastDeliveredSequence', path),
      `${path}.lastDeliveredSequence`,
    ),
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
        snapshotId: parseSnapshotId(requireField(rec, 'snapshotId', path), `${path}.snapshotId`),
        workspaceId: parseWorkspaceId(
          requireField(rec, 'workspaceId', path),
          `${path}.workspaceId`,
        ),
        offset: expectInteger(requireField(rec, 'offset', path), `${path}.offset`, { min: 0 }),
        text: expectString(requireField(rec, 'text', path), `${path}.text`),
        status: expectEnum(
          requireField(rec, 'status', path),
          `${path}.status`,
          LAUNCH_LEDGER_STATUSES,
        ),
      },
    };
  }
  if (frame.event === 'delta') {
    const path = 'outputStream.delta';
    const rec = expectRecord(parsed, path);
    return {
      type: 'delta',
      payload: {
        snapshotId: parseSnapshotId(requireField(rec, 'snapshotId', path), `${path}.snapshotId`),
        offset: expectInteger(requireField(rec, 'offset', path), `${path}.offset`, { min: 0 }),
        chunk: expectString(requireField(rec, 'chunk', path), `${path}.chunk`),
      },
    };
  }
  if (frame.event === 'completed') {
    const path = 'outputStream.completed';
    const rec = expectRecord(parsed, path);
    return {
      type: 'completed',
      payload: {
        snapshotId: parseSnapshotId(requireField(rec, 'snapshotId', path), `${path}.snapshotId`),
        totalBytes: expectInteger(requireField(rec, 'totalBytes', path), `${path}.totalBytes`, {
          min: 0,
        }),
        status: expectEnum(
          requireField(rec, 'status', path),
          `${path}.status`,
          LAUNCH_LEDGER_STATUSES,
        ),
        exitCode: expectNullable(requireField(rec, 'exitCode', path), `${path}.exitCode`, (v, p) =>
          expectInteger(v, p),
        ),
      },
    };
  }
  throw new WireDecodeError(
    'outputStream.event',
    `unexpected output-stream SSE event "${String(frame.event)}"`,
  );
}
