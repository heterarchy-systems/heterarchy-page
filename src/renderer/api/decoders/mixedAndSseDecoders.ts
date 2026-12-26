import { enumOf, expectEnum, expectInteger, expectNonEmptyString, expectRecord, expectString, field, nonNegativeInt, nullableField, parseJsonText, positiveInt, WireDecodeError } from '../../../shared/decode';
import { parsePositiveSseSequence, parseSnapshotId, parseSseCursorString, parseSseEpoch, parseSseSequence, parseWorkspaceId } from '../../../shared/ids';
import { LAUNCH_LEDGER_STATUSES, REALTIME_EVENT_KINDS, REALTIME_RESYNC_REASONS } from './enumVocab';
import type { RawSseFrame } from '../sseParser';
import type { OrchestrationRealtimeEvent, OrchestrationResyncNotice, OrchestrationSseMessage, OutputStreamFrame, RealtimeResyncReason } from '../types';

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
    const kind = field(expectRecord(parsed, 'sse.state_changed'), 'kind', 'sse.state_changed', expectString);
    // Throwing on a kind from another Orchestration version would end the stream again on every replay.
    if (!REALTIME_EVENT_KINDS.some((known) => known === kind)) return { type: 'unknown_kind' };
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
