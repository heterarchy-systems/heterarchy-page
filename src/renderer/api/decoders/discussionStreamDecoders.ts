// Domain decoders (discussionStreamDecoders) — split from src/renderer/api/decoders.ts.

import { WireDecodeError, decodeArray, expectBoolean, expectEnum, expectInteger, expectNonEmptyString, expectRecord, expectString, parseJsonText, requireField } from '../../../shared/decode';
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
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    stepIndex: expectInteger(requireField(rec, 'stepIndex', path), `${path}.stepIndex`, { min: 0 }),
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    event: decodeDiscussionLiveEvent(requireField(rec, 'event', path), `${path}.event`),
  };
}

function decodeDiscussionStreamDonePayload(value: unknown, path: string): DiscussionStreamDone {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    status: expectEnum(
      requireField(rec, 'status', path),
      `${path}.status`,
      DISCUSSION_SESSION_STATUSES,
    ),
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
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    runId: expectString(requireField(rec, 'runId', path), `${path}.runId`),
    moderatorModel: expectNonEmptyString(
      requireField(rec, 'moderatorModel', path),
      `${path}.moderatorModel`,
    ),
    effect: expectString(requireField(rec, 'effect', path), `${path}.effect`),
    turnCount: expectInteger(requireField(rec, 'turnCount', path), `${path}.turnCount`, { min: 0 }),
    citedPaths: decodeArray(
      requireField(rec, 'citedPaths', path),
      `${path}.citedPaths`,
      expectString,
    ),
    promptChars: expectInteger(requireField(rec, 'promptChars', path), `${path}.promptChars`, {
      min: 0,
    }),
    startedAtMs: expectInteger(requireField(rec, 'startedAtMs', path), `${path}.startedAtMs`, {
      min: 0,
    }),
  };
}

function decodeDiscussionPlanHandoffLiveEvent(
  value: unknown,
  path: string,
): DiscussionPlanHandoffLiveEvent {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    runId: expectString(requireField(rec, 'runId', path), `${path}.runId`),
    elapsedMs: expectInteger(requireField(rec, 'elapsedMs', path), `${path}.elapsedMs`, { min: 0 }),
    event: decodeDiscussionLiveEvent(requireField(rec, 'event', path), `${path}.event`),
  };
}

function decodeDiscussionPlanHandoffErrorEvent(
  value: unknown,
  path: string,
): DiscussionPlanHandoffErrorEvent {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    code: expectNonEmptyString(requireField(rec, 'code', path), `${path}.code`),
    message: expectString(requireField(rec, 'message', path), `${path}.message`),
    retryable: expectBoolean(requireField(rec, 'retryable', path), `${path}.retryable`),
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
