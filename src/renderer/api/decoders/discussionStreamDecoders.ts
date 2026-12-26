import { decodeStringList, enumOf, expectBoolean, expectNonEmptyString, expectRecord, expectString, field, nonNegativeInt, parseJsonText, positiveInt, WireDecodeError } from '../../../shared/decode';
import { decodeDiscussionLiveEvent, decodeDiscussionPlanHandoffResponse } from './discussionArtifactDecoders';
import { DISCUSSION_SESSION_STATUSES, decodeDiscussionHarnessRole } from './discussionHarnessDecoders';
import { decodeDiscussionSessionResponse } from './discussionSessionDecoders';
import type { RawSseFrame } from '../sseParser';
import type { DiscussionPlanHandoffErrorEvent, DiscussionPlanHandoffLiveEvent, DiscussionPlanHandoffStartedEvent, DiscussionPlanHandoffStreamFrame, DiscussionStreamDone, DiscussionStreamFrame, DiscussionStreamLiveEvent } from '../types';

function decodeDiscussionStreamLiveEventPayload(
  value: unknown,
  path: string,
): DiscussionStreamLiveEvent {
  const rec = expectRecord(value, path);
  return {
    sessionId: field(rec, 'sessionId', path, expectNonEmptyString),
    revision: field(rec, 'revision', path, positiveInt),
    stepIndex: field(rec, 'stepIndex', path, nonNegativeInt),
    role: field(rec, 'role', path, decodeDiscussionHarnessRole),
    event: field(rec, 'event', path, decodeDiscussionLiveEvent),
  };
}

function decodeDiscussionStreamDonePayload(value: unknown, path: string): DiscussionStreamDone {
  const rec = expectRecord(value, path);
  return {
    sessionId: field(rec, 'sessionId', path, expectNonEmptyString),
    revision: field(rec, 'revision', path, positiveInt),
    status: field(rec, 'status', path, enumOf(DISCUSSION_SESSION_STATUSES)),
  };
}

export function decodeDiscussionStreamFrame(frame: RawSseFrame): DiscussionStreamFrame | null {
  if (frame.event === 'snapshot') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionStream.snapshot');
    return {
      kind: 'snapshot',
      session: decodeDiscussionSessionResponse(parsed, 'diagnostics.discussionStream.snapshot'),
    };
  }
  if (frame.event === 'live_event') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionStream.live_event');
    return {
      kind: 'live_event',
      liveEvent: decodeDiscussionStreamLiveEventPayload(
        parsed,
        'diagnostics.discussionStream.live_event',
      ),
    };
  }
  if (frame.event === 'keepalive' || frame.event === '') {
    return null;
  }
  if (frame.event === 'done') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionStream.done');
    return {
      kind: 'done',
      done: decodeDiscussionStreamDonePayload(parsed, 'diagnostics.discussionStream.done'),
    };
  }
  throw new WireDecodeError(
    'diagnostics.discussionStream',
    `unexpected SSE event "${String(frame.event)}"`,
  );
}

function decodeDiscussionPlanHandoffStartedEvent(
  value: unknown,
  path: string,
): DiscussionPlanHandoffStartedEvent {
  const rec = expectRecord(value, path);
  return {
    sessionId: field(rec, 'sessionId', path, expectNonEmptyString),
    runId: field(rec, 'runId', path, expectString),
    moderatorModel: field(rec, 'moderatorModel', path, expectNonEmptyString),
    effect: field(rec, 'effect', path, expectString),
    turnCount: field(rec, 'turnCount', path, nonNegativeInt),
    citedPaths: field(rec, 'citedPaths', path, decodeStringList),
    promptChars: field(rec, 'promptChars', path, nonNegativeInt),
    startedAtMs: field(rec, 'startedAtMs', path, nonNegativeInt),
  };
}

function decodeDiscussionPlanHandoffLiveEvent(
  value: unknown,
  path: string,
): DiscussionPlanHandoffLiveEvent {
  const rec = expectRecord(value, path);
  return {
    sessionId: field(rec, 'sessionId', path, expectNonEmptyString),
    runId: field(rec, 'runId', path, expectString),
    elapsedMs: field(rec, 'elapsedMs', path, nonNegativeInt),
    event: field(rec, 'event', path, decodeDiscussionLiveEvent),
  };
}

function decodeDiscussionPlanHandoffErrorEvent(
  value: unknown,
  path: string,
): DiscussionPlanHandoffErrorEvent {
  const rec = expectRecord(value, path);
  return {
    sessionId: field(rec, 'sessionId', path, expectNonEmptyString),
    code: field(rec, 'code', path, expectNonEmptyString),
    message: field(rec, 'message', path, expectString),
    retryable: field(rec, 'retryable', path, expectBoolean),
  };
}

export function decodeDiscussionPlanHandoffStreamFrame(
  frame: RawSseFrame,
): DiscussionPlanHandoffStreamFrame | null {
  if (frame.event === 'started') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionPlanHandoffStream.started');
    return {
      kind: 'started',
      data: decodeDiscussionPlanHandoffStartedEvent(
        parsed,
        'diagnostics.discussionPlanHandoffStream.started',
      ),
    };
  }
  if (frame.event === 'live_event') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionPlanHandoffStream.live_event');
    return {
      kind: 'live_event',
      data: decodeDiscussionPlanHandoffLiveEvent(
        parsed,
        'diagnostics.discussionPlanHandoffStream.live_event',
      ),
    };
  }
  if (frame.event === 'done') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionPlanHandoffStream.done');
    return {
      kind: 'done',
      data: decodeDiscussionPlanHandoffResponse(
        parsed,
        'diagnostics.discussionPlanHandoffStream.done',
      ),
    };
  }
  if (frame.event === 'keepalive' || frame.event === '') {
    return null;
  }
  if (frame.event === 'error') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionPlanHandoffStream.error');
    return {
      kind: 'error',
      data: decodeDiscussionPlanHandoffErrorEvent(
        parsed,
        'diagnostics.discussionPlanHandoffStream.error',
      ),
    };
  }
  throw new WireDecodeError(
    'diagnostics.discussionPlanHandoffStream',
    `unexpected SSE event "${String(frame.event)}"`,
  );
}
