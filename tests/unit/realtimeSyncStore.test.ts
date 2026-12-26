import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseSseEpoch,
  parseSseSequence,
  parseWorkspaceId,
} from '../../src/shared/ids';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import {
  RealtimeSyncStore,
  ResyncLockActiveError,
} from '../../src/renderer/stores/realtimeSyncStore';

const WS_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const RESOURCE_ID = '22222222-2222-4222-8222-222222222222';

function flushMicrotasks(): Promise<void> {
  return Promise.resolve().then(() => Promise.resolve());
}

describe('RealtimeSyncStore', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('tracks SSE (epoch, sequence) monotonically and deduplicates older sequences', () => {
    const store = new RealtimeSyncStore();
    const receivedKinds: string[] = [];

    const first = store.applySseMessage(
      {
        type: 'state_changed',
        id: '1:10',
        event: {
          epoch: parseSseEpoch(1),
          sequence: parseSseSequence(10),
          kind: 'dag_run_changed',
          resourceId: RESOURCE_ID,
          resourceRevision: 2,
          workspaceId: WS_ID,
          occurredAtMs: 1700000100,
        },
      },
      (ev) => {
        receivedKinds.push(ev.kind);
      },
    );
    expect(first).toBe('accepted');
    expect(store.getSnapshot().lastCursor).toEqual({ epoch: 1, sequence: 10 });

    const duplicate = store.applySseMessage(
      {
        type: 'state_changed',
        id: '1:10',
        event: {
          epoch: parseSseEpoch(1),
          sequence: parseSseSequence(10),
          kind: 'dag_run_changed',
          resourceId: RESOURCE_ID,
          resourceRevision: 2,
          workspaceId: WS_ID,
          occurredAtMs: 1700000100,
        },
      },
      (ev) => {
        receivedKinds.push(ev.kind);
      },
    );
    expect(duplicate).toBe('duplicate');
    expect(receivedKinds).toEqual(['dag_run_changed']);

    // Epoch shift triggers resync_required mutation lock rather than accepting out-of-epoch gap.
    const epochJump = store.applySseMessage({
      type: 'state_changed',
      id: '2:1',
      event: {
        epoch: parseSseEpoch(2),
        sequence: parseSseSequence(1),
        kind: 'dag_run_changed',
        resourceId: RESOURCE_ID,
        resourceRevision: 3,
        workspaceId: WS_ID,
        occurredAtMs: 1700000200,
      },
    });
    expect(epochJump).toBe('resync_required');
    expect(store.getSnapshot().resyncNotice?.lastDeliveredSequence).toBe(1);
    expect(store.getSnapshot().mutationsLocked).toBe(true);
    expect(() => store.assertMutationsUnlocked()).toThrow(ResyncLockActiveError);
  });

  it('locks mutations on SSE resync_required and unlocks only after canonical refetch completes', async () => {
    const store = new RealtimeSyncStore();
    const encoder = new TextEncoder();
    const streamControllers: ReadableStreamDefaultController<Uint8Array>[] = [];
    const resyncResolvers: (() => void)[] = [];
    let resyncCalls = 0;

    const client = new GatewayClient({
      fetchImpl: () => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            streamControllers.push(controller);
          },
        });
        return Promise.resolve(
          new Response(body, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
        );
      },
    });

    const dispose = store.connect(WS_ID, client, {
      onResyncRequired: async () => {
        resyncCalls += 1;
        await new Promise<void>((resolve) => {
          resyncResolvers.push(resolve);
        });
      },
    });

    await flushMicrotasks();
    const activeStreamController = streamControllers[0];
    if (activeStreamController === undefined) {
      throw new Error('Expected ReadableStream controller to be initialized');
    }

    activeStreamController.enqueue(
      encoder.encode(
        `event: resync_required\nretry: 2000\ndata: ${JSON.stringify({
          reason: { lag: { missedEvents: 5 } },
          currentEpoch: 4,
          lastDeliveredSequence: 21,
        })}\n\n`,
      ),
    );
    activeStreamController.close();

    // Wait for stream reader & resync handler start
    for (let i = 0; i < 6; i += 1) {
      await flushMicrotasks();
    }

    expect(resyncCalls).toBe(1);
    expect(store.getSnapshot().status).toBe('resync_required');
    expect(store.getSnapshot().mutationsLocked).toBe(true);
    expect(() => store.assertMutationsUnlocked()).toThrow(ResyncLockActiveError);

    const resolveResync = resyncResolvers[0];
    if (resolveResync === undefined) {
      throw new Error('Expected resync callback resolver to be initialized');
    }
    resolveResync();
    for (let i = 0; i < 6; i += 1) {
      await flushMicrotasks();
    }

    expect(store.getSnapshot().mutationsLocked).toBe(false);
    expect(store.getSnapshot().status).toBe('live');
    expect(store.getSnapshot().lastCursor).toEqual({ epoch: 4, sequence: 21 });
    expect(store.getSnapshot().resyncGeneration).toBe(1);

    dispose();
    expect(store.getSnapshot().status).toBe('aborted');
  });

  it('restarts the SSE stream loop after resync_required completes and processes subsequent events with updated Last-Event-ID', async () => {
    const store = new RealtimeSyncStore();
    const encoder = new TextEncoder();
    const streamControllers: ReadableStreamDefaultController<Uint8Array>[] = [];
    const seenLastEventIds: (string | null)[] = [];
    const deliveredEvents: string[] = [];

    const client = new GatewayClient({
      fetchImpl: (_input, init) => {
        seenLastEventIds.push(new Headers(init?.headers).get('Last-Event-ID'));
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            streamControllers.push(controller);
          },
        });
        return Promise.resolve(
          new Response(body, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
        );
      },
    });

    const dispose = store.connect(WS_ID, client, {
      onStateChanged: (event) => {
        deliveredEvents.push(`${String(event.epoch)}:${String(event.sequence)}:${event.kind}`);
      },
      onResyncRequired: () => Promise.resolve(),
    });

    await flushMicrotasks();
    const firstStream = streamControllers[0];
    if (firstStream === undefined) {
      throw new Error('Expected initial SSE stream controller');
    }

    firstStream.enqueue(
      encoder.encode(
        `event: resync_required\nretry: 2000\ndata: ${JSON.stringify({
          reason: { lag: { missedEvents: 5 } },
          currentEpoch: 4,
          lastDeliveredSequence: 21,
        })}\n\n`,
      ),
    );
    firstStream.close();

    for (let i = 0; i < 10; i += 1) {
      await flushMicrotasks();
    }

    expect(streamControllers).toHaveLength(2);
    expect(seenLastEventIds).toEqual([null, '4:21']);
    expect(store.getSnapshot().mutationsLocked).toBe(false);
    expect(store.getSnapshot().status).toBe('live');
    expect(store.getSnapshot().resyncGeneration).toBe(1);

    const resumedStream = streamControllers[1];
    if (resumedStream === undefined) {
      throw new Error('Expected resumed SSE stream controller after resync_required');
    }

    resumedStream.enqueue(
      encoder.encode(
        `event: state_changed\nid: 4:22\ndata: ${JSON.stringify({
          epoch: 4,
          sequence: 22,
          kind: 'dag_run_event_posted',
          resourceId: RESOURCE_ID,
          resourceRevision: 8,
          workspaceId: WS_ID,
          occurredAtMs: 1700000300,
        })}\n\n`,
      ),
    );

    for (let i = 0; i < 6; i += 1) {
      await flushMicrotasks();
    }

    expect(deliveredEvents).toEqual(['4:22:dag_run_event_posted']);
    expect(store.getSnapshot().lastCursor).toEqual({ epoch: 4, sequence: 22 });

    dispose();
    expect(store.getSnapshot().status).toBe('aborted');
  });

  it('keeps mutations locked without restarting stream when onResyncRequired fails, then resumes on triggerCanonicalResync', async () => {
    const store = new RealtimeSyncStore();
    const encoder = new TextEncoder();
    const streamControllers: ReadableStreamDefaultController<Uint8Array>[] = [];
    const seenLastEventIds: (string | null)[] = [];
    let attempt = 0;

    const client = new GatewayClient({
      fetchImpl: (_input, init) => {
        seenLastEventIds.push(new Headers(init?.headers).get('Last-Event-ID'));
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            streamControllers.push(controller);
          },
        });
        return Promise.resolve(
          new Response(body, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
        );
      },
    });

    const dispose = store.connect(WS_ID, client, {
      onResyncRequired: () => {
        attempt += 1;
        if (attempt === 1) {
          return Promise.reject(new Error('canonical reload failed'));
        }
        return Promise.resolve();
      },
    });

    await flushMicrotasks();
    const firstStream = streamControllers[0];
    if (firstStream === undefined) {
      throw new Error('Expected initial SSE stream controller');
    }

    firstStream.enqueue(
      encoder.encode(
        `event: resync_required\ndata: ${JSON.stringify({
          reason: 'authority_unavailable',
          currentEpoch: 7,
          lastDeliveredSequence: 9,
        })}\n\n`,
      ),
    );
    firstStream.close();

    for (let i = 0; i < 8; i += 1) {
      await flushMicrotasks();
    }

    expect(streamControllers).toHaveLength(1);
    expect(store.getSnapshot().status).toBe('resync_required');
    expect(store.getSnapshot().mutationsLocked).toBe(true);
    expect(store.getSnapshot().errorMessage).toBe('canonical reload failed');

    await store.triggerCanonicalResync();
    for (let i = 0; i < 6; i += 1) {
      await flushMicrotasks();
    }

    expect(streamControllers).toHaveLength(2);
    expect(seenLastEventIds).toEqual([null, '7:9']);
    expect(store.getSnapshot().mutationsLocked).toBe(false);
    expect(store.getSnapshot().status).toBe('live');
    expect(store.getSnapshot().resyncGeneration).toBe(1);

    dispose();
  });

  it('reconnects with exponential backoff on offline errors, resets backoff after accepted events, and cancels timers on dispose', async () => {
    vi.useFakeTimers();
    const store = new RealtimeSyncStore();
    const encoder = new TextEncoder();
    const streamControllers: ReadableStreamDefaultController<Uint8Array>[] = [];
    const seenLastEventIds: (string | null)[] = [];
    let fetchAttempt = 0;

    const client = new GatewayClient({
      fetchImpl: (_input, init) => {
        fetchAttempt += 1;
        seenLastEventIds.push(new Headers(init?.headers).get('Last-Event-ID'));
        if (fetchAttempt <= 3) {
          return Promise.reject(new TypeError('network offline'));
        }
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            streamControllers.push(controller);
          },
        });
        return Promise.resolve(
          new Response(body, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
        );
      },
    });

    const dispose = store.connect(WS_ID, client, {
      onResyncRequired: () => Promise.resolve(),
    });

    await flushMicrotasks();
    expect(fetchAttempt).toBe(1);
    expect(store.getSnapshot().status).toBe('offline');

    // Attempt 1 backoff: 500ms
    await vi.advanceTimersByTimeAsync(499);
    expect(fetchAttempt).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await flushMicrotasks();
    expect(fetchAttempt).toBe(2);
    expect(store.getSnapshot().status).toBe('offline');

    // Attempt 2 backoff: 1000ms
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchAttempt).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    await flushMicrotasks();
    expect(fetchAttempt).toBe(3);
    expect(store.getSnapshot().status).toBe('offline');

    // Attempt 3 backoff: 2000ms -> succeeds
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchAttempt).toBe(3);
    await vi.advanceTimersByTimeAsync(1);
    await flushMicrotasks();
    expect(fetchAttempt).toBe(4);

    const liveStream = streamControllers[0];
    if (liveStream === undefined) {
      throw new Error('Expected recovered SSE stream controller');
    }
    // A kind this Page does not know is skipped; the known event after it is still accepted.
    liveStream.enqueue(
      encoder.encode(
        `event: state_changed\nid: 1:4\ndata: ${JSON.stringify({ epoch: 1, sequence: 4, kind: 'kind_from_another_version' })}\n\n`,
      ),
    );
    liveStream.enqueue(
      encoder.encode(
        `event: state_changed\nid: 1:5\ndata: ${JSON.stringify({
          epoch: 1,
          sequence: 5,
          kind: 'dag_run_changed',
          resourceId: RESOURCE_ID,
          resourceRevision: 1,
          workspaceId: WS_ID,
          occurredAtMs: 1700000400,
        })}\n\n`,
      ),
    );
    for (let i = 0; i < 6; i += 1) {
      await flushMicrotasks();
    }
    expect(store.getSnapshot().status).toBe('live');
    expect(store.getSnapshot().lastCursor).toEqual({ epoch: 1, sequence: 5 });

    // Unexpected EOF after healthy event resets backoff back to initial 500ms and sends Last-Event-ID
    liveStream.close();
    for (let i = 0; i < 6; i += 1) {
      await flushMicrotasks();
    }
    await vi.advanceTimersByTimeAsync(499);
    expect(fetchAttempt).toBe(4);
    await vi.advanceTimersByTimeAsync(1);
    await flushMicrotasks();
    expect(fetchAttempt).toBe(5);
    expect(seenLastEventIds[4]).toBe('1:5');

    // Drop again and dispose mid-backoff: timer must cancel without further fetches
    const fifthStream = streamControllers[1];
    if (fifthStream === undefined) {
      throw new Error('Expected 5th stream controller');
    }
    fifthStream.error(new TypeError('stream reset'));
    for (let i = 0; i < 6; i += 1) {
      await flushMicrotasks();
    }
    expect(store.getSnapshot().status).toBe('error');

    dispose();
    expect(store.getSnapshot().status).toBe('aborted');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchAttempt).toBe(5);
  });

  it('stops retrying on non-retryable 4xx HTTP errors', async () => {
    vi.useFakeTimers();
    const store = new RealtimeSyncStore();
    let fetchAttempt = 0;

    const client = new GatewayClient({
      fetchImpl: () => {
        fetchAttempt += 1;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: { code: 'FORBIDDEN', message: 'Access denied', retryable: false },
            }),
            { status: 403, headers: { 'content-type': 'application/json' } },
          ),
        );
      },
    });

    const dispose = store.connect(WS_ID, client, {
      onResyncRequired: () => Promise.resolve(),
    });

    for (let i = 0; i < 6; i += 1) {
      await flushMicrotasks();
    }
    expect(fetchAttempt).toBe(1);
    expect(store.getSnapshot().status).toBe('error');
    expect(store.getSnapshot().errorMessage).toBe('Access denied');

    await vi.advanceTimersByTimeAsync(5_000);
    expect(fetchAttempt).toBe(1);

    dispose();
  });

  it('aborts post-resync SSE stream cleanly when connect() disposer runs after triggerCanonicalResync', async () => {
    const store = new RealtimeSyncStore();
    const encoder = new TextEncoder();
    const streamControllers: ReadableStreamDefaultController<Uint8Array>[] = [];
    const fetchSignals: (AbortSignal | null | undefined)[] = [];
    let attempt = 0;

    const client = new GatewayClient({
      fetchImpl: (_input, init) => {
        fetchSignals.push(init?.signal);
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            streamControllers.push(controller);
          },
        });
        return Promise.resolve(
          new Response(body, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
        );
      },
    });

    const dispose = store.connect(WS_ID, client, {
      onResyncRequired: () => {
        attempt += 1;
        return attempt === 1 ? Promise.reject(new Error('first resync failed')) : Promise.resolve();
      },
    });

    await flushMicrotasks();
    const firstStream = streamControllers[0];
    if (firstStream === undefined) {
      throw new Error('Expected initial stream');
    }
    firstStream.enqueue(
      encoder.encode(
        `event: resync_required\ndata: ${JSON.stringify({
          reason: 'observation_gap',
          currentEpoch: 9,
          lastDeliveredSequence: 3,
        })}\n\n`,
      ),
    );
    firstStream.close();
    for (let i = 0; i < 8; i += 1) {
      await flushMicrotasks();
    }

    await store.triggerCanonicalResync();
    for (let i = 0; i < 6; i += 1) {
      await flushMicrotasks();
    }
    expect(fetchSignals).toHaveLength(2);
    expect(fetchSignals[1]?.aborted).toBe(false);

    // Original dispose() returned from connect() MUST still abort the stream started by triggerCanonicalResync().
    dispose();
    expect(fetchSignals[1]?.aborted).toBe(true);
    expect(store.getSnapshot().status).toBe('aborted');
  });

  it('ignores state_changed events belonging to a different workspace when bound', async () => {
    const store = new RealtimeSyncStore();
    const foreignWs = parseWorkspaceId('99999999-9999-4999-8999-999999999999');
    const receivedKinds: string[] = [];
    const client = new GatewayClient({
      fetchImpl: () =>
        Promise.resolve(
          new Response(new ReadableStream<Uint8Array>({ start() {} }), {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
        ),
    });

    const dispose = store.connect(WS_ID, client, {
      onResyncRequired: () => Promise.resolve(),
    });
    await flushMicrotasks();

    const outcome = store.applySseMessage(
      {
        type: 'state_changed',
        id: '1:1',
        event: {
          epoch: parseSseEpoch(1),
          sequence: parseSseSequence(1),
          kind: 'dag_run_changed',
          resourceId: RESOURCE_ID,
          resourceRevision: 1,
          workspaceId: foreignWs,
          occurredAtMs: 1700000500,
        },
      },
      (ev) => {
        receivedKinds.push(ev.kind);
      },
    );

    expect(outcome).toBe('duplicate');
    expect(receivedKinds).toEqual([]);
    expect(store.getSnapshot().lastCursor).toBeNull();
    dispose();
  });
});
