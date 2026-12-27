import { describe, expect, it } from 'vitest';
import {
  parseAssignmentId,
  parseDagRevision,
  parseGoalId,
  parseNodeId,
  parseSnapshotId,
  parseWorkspaceId,
} from '../../src/shared/ids';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { MAX_SSE_BUFFER_BYTES } from '../../src/renderer/api/sseParser';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';

const WS_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const GOAL_ID = parseGoalId('22222222-2222-4222-8222-222222222222');
const NODE_A = parseNodeId('33333333-3333-4333-8333-333333333333');
const NODE_B = parseNodeId('33333333-3333-4333-8333-333333333334');
const ASSIGNMENT_ID = parseAssignmentId('44444444-4444-4444-8444-444444444444');
const SNAP_A = parseSnapshotId('55555555-5555-4555-8555-555555555555');
const SNAP_B = parseSnapshotId('55555555-5555-4555-8555-555555555556');

function flushMicrotasks(): Promise<void> {
  return Promise.resolve().then(() => Promise.resolve());
}

describe('StreamBufferStore', () => {
  it('renders completed outputs immediately without re-opening or re-typing', () => {
    const store = new StreamBufferStore();
    let fetchCalled = false;

    const client = new GatewayClient({
      fetchImpl: () => {
        fetchCalled = true;
        return Promise.resolve(new Response('', { status: 200 }));
      },
    });

    store.seedCompletedBuffer({
      snapshotId: SNAP_A,
      workspaceId: WS_ID,
      nodeId: NODE_A,
      text: 'Complete node output\n',
      exitCode: 0,
    });

    const dispose = store.openStream({
      client,
      workspaceId: WS_ID,
      snapshotId: SNAP_A,
      nodeId: NODE_A,
      filter: {
        goalId: GOAL_ID,
        dagRevision: parseDagRevision(2),
        nodeId: NODE_A,
        assignmentId: ASSIGNMENT_ID,
        attempt: 0,
      },
    });

    const entry = store.getBufferForNode(NODE_A);
    expect(entry?.text).toBe('Complete node output\n');
    expect(entry?.isComplete).toBe(true);
    expect(entry?.streamPhase).toBe('completed');
    expect(fetchCalled).toBe(false);
    dispose();
  });

  it('catches up to 0..offset immediately, appends UTF-8 byte-accurate deltas, and resumes with fromOffset on node switch', async () => {
    const store = new StreamBufferStore();
    const encoder = new TextEncoder();
    const requestedFromOffsets: string[] = [];
    const abortedSignals: boolean[] = [];

    const streamControllers: ReadableStreamDefaultController<Uint8Array>[] = [];

    const client = new GatewayClient({
      fetchImpl: (input, init) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
        requestedFromOffsets.push(url.searchParams.get('fromOffset') ?? 'none');

        if (init?.signal !== undefined && init.signal !== null) {
          init.signal.addEventListener('abort', () => {
            abortedSignals.push(true);
          });
        }

        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            streamControllers.push(controller);
          },
        });
        return Promise.resolve(
          new Response(stream, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
        );
      },
    });

    const filterA = {
      goalId: GOAL_ID,
      dagRevision: parseDagRevision(3),
      nodeId: NODE_A,
      assignmentId: ASSIGNMENT_ID,
      attempt: 0,
    };

    // 1. Open active node A from offset 0
    const disposeFirst = store.openStream({
      client,
      workspaceId: WS_ID,
      snapshotId: SNAP_A,
      nodeId: NODE_A,
      filter: filterA,
    });

    await flushMicrotasks();
    expect(requestedFromOffsets).toEqual(['0']);
    const controllerOne = streamControllers[0];
    if (controllerOne === undefined) {
      throw new Error('Expected first stream controller');
    }

    // Server emits UTF-8 prefix "안녕" (6 UTF-8 bytes) + delta "!" (total 7 bytes)
    controllerOne.enqueue(
      encoder.encode(
        `event: snapshot_prefix\ndata: ${JSON.stringify({
          snapshotId: SNAP_A,
          workspaceId: WS_ID,
          offset: 6,
          text: '안녕',
          status: 'SPAWNED',
        })}\n\n`,
      ),
    );
    controllerOne.enqueue(
      encoder.encode(
        `event: delta\ndata: ${JSON.stringify({
          snapshotId: SNAP_A,
          offset: 7,
          chunk: '!',
        })}\n\n`,
      ),
    );

    for (let i = 0; i < 6; i += 1) {
      await flushMicrotasks();
    }

    expect(store.getSnapshot().entries.get(SNAP_A)?.text).toBe('안녕!');
    expect(store.getSnapshot().entries.get(SNAP_A)?.offset).toBe(7);
    store.applyFrame(SNAP_A, {
      type: 'delta',
      payload: { snapshotId: SNAP_A, offset: 7, chunk: '!' },
    });
    expect(store.getSnapshot().entries.get(SNAP_A)?.text).toBe('안녕!');
    expect(() => store.applyFrame(SNAP_A, {
      type: 'delta',
      payload: { snapshotId: SNAP_A, offset: 12, chunk: '?' },
    })).toThrow('skipped or overlapped bytes');
    expect(() => store.applyFrame(SNAP_A, {
      type: 'completed',
      payload: { snapshotId: SNAP_A, totalBytes: 12, status: 'EXITED', exitCode: 0 },
    })).toThrow('before all bytes were received');
    expect(store.getSnapshot().entries.get(SNAP_A)?.offset).toBe(7);
    expect(store.getSnapshot().entries.get(SNAP_A)?.isComplete).toBe(false);

    // 2. User switches to node B -> abort active stream A cleanly without losing buffered 0..7
    disposeFirst();
    expect(abortedSignals).toEqual([true]);
    expect(store.getSnapshot().entries.get(SNAP_A)?.streamPhase).toBe('aborted');
    expect(store.getSnapshot().entries.get(SNAP_A)?.text).toBe('안녕!');

    store.seedCompletedBuffer({
      snapshotId: SNAP_B,
      workspaceId: WS_ID,
      nodeId: NODE_B,
      text: 'Node B finished',
      exitCode: 0,
    });
    expect(store.getBufferForNode(NODE_B)?.text).toBe('Node B finished');

    // 3. User switches back to node A -> resumes with ?fromOffset=7 without restarting from 0!
    const disposeSecond = store.openStream({
      client,
      workspaceId: WS_ID,
      snapshotId: SNAP_A,
      nodeId: NODE_A,
      filter: filterA,
    });

    await flushMicrotasks();
    expect(requestedFromOffsets).toEqual(['0', '7']);
    const controllerTwo = streamControllers[1];
    if (controllerTwo === undefined) {
      throw new Error('Expected second stream controller');
    }

    // Server delivers catch-up slice from offset 7..13 (" world") + live delta "!" (14) + completed
    controllerTwo.enqueue(
      encoder.encode(
        `event: snapshot_prefix\ndata: ${JSON.stringify({
          snapshotId: SNAP_A,
          workspaceId: WS_ID,
          offset: 13,
          text: ' world',
          status: 'SPAWNED',
        })}\n\n`,
      ),
    );
    controllerTwo.enqueue(
      encoder.encode(
        `event: delta\ndata: ${JSON.stringify({
          snapshotId: SNAP_A,
          offset: 14,
          chunk: '!',
        })}\n\n`,
      ),
    );
    controllerTwo.enqueue(
      encoder.encode(
        `event: completed\ndata: ${JSON.stringify({
          snapshotId: SNAP_A,
          totalBytes: 14,
          status: 'EXITED',
          exitCode: 0,
        })}\n\n`,
      ),
    );
    controllerTwo.close();

    for (let i = 0; i < 8; i += 1) {
      await flushMicrotasks();
    }

    const finalEntry = store.getBufferForNode(NODE_A);
    expect(finalEntry?.text).toBe('안녕! world!');
    expect(finalEntry?.offset).toBe(14);
    expect(finalEntry?.isComplete).toBe(true);
    expect(finalEntry?.exitCode).toBe(0);
    expect(finalEntry?.streamPhase).toBe('completed');

    disposeSecond();
  });

  it('ensureStream does not abort and restart an already active stream for the same snapshot', async () => {
    const store = new StreamBufferStore();
    let fetchCount = 0;
    const signals: (AbortSignal | null | undefined)[] = [];

    const client = new GatewayClient({
      fetchImpl: (_input, init) => {
        fetchCount += 1;
        signals.push(init?.signal);
        return Promise.resolve(
          new Response(new ReadableStream<Uint8Array>({ start() {} }), {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
        );
      },
    });

    const filter = {
      goalId: GOAL_ID,
      dagRevision: parseDagRevision(1),
      nodeId: NODE_A,
      assignmentId: ASSIGNMENT_ID,
      attempt: 1,
    };

    const dispose = store.ensureStream({
      client,
      workspaceId: WS_ID,
      snapshotId: SNAP_A,
      nodeId: NODE_A,
      filter,
    });
    await flushMicrotasks();
    expect(fetchCount).toBe(1);
    expect(signals[0]?.aborted).toBe(false);

    // Repeated polling calls (e.g. 700ms resume observer) must be idempotent while active.
    store.ensureStream({
      client,
      workspaceId: WS_ID,
      snapshotId: SNAP_A,
      nodeId: NODE_A,
      filter,
    });
    await flushMicrotasks();
    expect(fetchCount).toBe(1);
    expect(signals[0]?.aborted).toBe(false);

    dispose();
    expect(signals[0]?.aborted).toBe(true);
  });

  it('evictSnapshots aborts active streams and the 128-entry bound evicts only the oldest inactive buffer', async () => {
    const store = new StreamBufferStore();
    const snapC = parseSnapshotId('55555555-5555-4555-8555-555555555557');
    const signals: (AbortSignal | null | undefined)[] = [];
    const client = new GatewayClient({
      fetchImpl: (_input, init) => {
        signals.push(init?.signal);
        return Promise.resolve(
          new Response(new ReadableStream<Uint8Array>({ start() {} }), {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
        );
      },
    });

    // Active A is the oldest entry but stays protected; completed B is evicted once 128 entries are exceeded.
    store.openStream({
      client,
      workspaceId: WS_ID,
      snapshotId: SNAP_A,
      nodeId: NODE_A,
      filter: {
        goalId: GOAL_ID,
        dagRevision: parseDagRevision(1),
        nodeId: NODE_A,
        assignmentId: ASSIGNMENT_ID,
        attempt: 1,
      },
    });
    await flushMicrotasks();

    store.seedCompletedBuffer({
      snapshotId: SNAP_B,
      workspaceId: WS_ID,
      nodeId: NODE_B,
      text: 'completed B',
      exitCode: 0,
    });
    store.seedCompletedBuffer({
      snapshotId: snapC,
      workspaceId: WS_ID,
      text: 'completed C',
      exitCode: 0,
    });
    for (let i = 0; i < 126; i += 1) {
      store.seedCompletedBuffer({
        snapshotId: parseSnapshotId(`66666666-6666-4666-8666-${String(i).padStart(12, '0')}`),
        workspaceId: WS_ID,
        text: '',
        exitCode: 0,
      });
    }

    expect(store.getSnapshot().entries.get(SNAP_A)).toBeDefined();
    expect(store.getSnapshot().entries.get(SNAP_B)).toBeUndefined();
    expect(store.getBufferForNode(NODE_B)).toBeUndefined();
    expect(store.getSnapshot().entries.get(snapC)?.text).toBe('completed C');

    store.evictSnapshots([SNAP_A]);
    expect(signals[0]?.aborted).toBe(true);
    expect(store.getSnapshot().entries.get(SNAP_A)).toBeUndefined();
    expect(store.getBufferForNode(NODE_A)).toBeUndefined();
  });

  it('drops the oldest lines of an oversized stream, still accepts the frames after it, and keeps at most 1,048,576 units once finished', () => {
    const store = new StreamBufferStore();
    const client = new GatewayClient({ fetchImpl: () => new Promise<Response>(() => undefined) });
    const dispose = store.openStream({
      client,
      workspaceId: WS_ID,
      snapshotId: SNAP_A,
      nodeId: NODE_A,
      filter: {
        goalId: GOAL_ID,
        dagRevision: parseDagRevision(1),
        nodeId: NODE_A,
        assignmentId: ASSIGNMENT_ID,
        attempt: 1,
      },
    });
    const line = `[RESPONSE:codex] ${'x'.repeat(1_006)}\n`;
    const chunk = line.repeat(1_024);
    let offset = 0;
    while (offset <= MAX_SSE_BUFFER_BYTES) {
      offset += chunk.length;
      store.applyFrame(SNAP_A, { type: 'delta', payload: { snapshotId: SNAP_A, offset, chunk } });
    }

    const capped = store.getBufferForNode(NODE_A);
    expect(capped?.offset).toBe(offset);
    expect(capped?.text.length).toBeLessThanOrEqual(MAX_SSE_BUFFER_BYTES);
    expect(capped?.text.startsWith(`…\n${line}`)).toBe(true);

    store.applyFrame(SNAP_A, {
      type: 'delta',
      payload: { snapshotId: SNAP_A, offset: offset + 4, chunk: 'last' },
    });
    store.applyFrame(SNAP_A, {
      type: 'completed',
      payload: { snapshotId: SNAP_A, totalBytes: offset + 4, status: 'EXITED', exitCode: 0 },
    });
    const finished = store.getBufferForNode(NODE_A);
    expect(finished?.isComplete).toBe(true);
    expect(finished?.offset).toBe(offset + 4);
    expect(finished?.text.length).toBeLessThanOrEqual(1_048_576);
    expect(finished?.text.startsWith(`…\n${line}`)).toBe(true);
    expect(finished?.text.endsWith(`${line}last`)).toBe(true);
    dispose();

    const seeded = store.seedCompletedBuffer({
      snapshotId: SNAP_B,
      workspaceId: WS_ID,
      text: line.repeat(1_025),
      exitCode: 0,
    });
    expect(seeded.text.length).toBeLessThanOrEqual(1_048_576);
    expect(seeded.text.startsWith(`…\n${line}`)).toBe(true);
  });

  it('preserves explicit exitCode: null verbatim on seedCompletedBuffer without coercing to 0 (P0 #5)', () => {
    const store = new StreamBufferStore();
    store.seedCompletedBuffer({
      snapshotId: SNAP_A,
      workspaceId: WS_ID,
      nodeId: NODE_A,
      text: 'Terminated by signal\n',
      exitCode: null,
    });
    const entry = store.getSnapshot().entries.get(SNAP_A);
    expect(entry?.isComplete).toBe(true);
    expect(entry?.exitCode).toBeNull();
  });
});
