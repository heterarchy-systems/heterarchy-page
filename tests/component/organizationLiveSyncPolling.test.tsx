import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeNativeOrganizationLedger } from '../../src/renderer/api/nativeOrganizationDecoders';
import { useOrganizationLiveSync } from '../../src/renderer/components/center/organization/useOrganizationLiveSync';
import { ORG_ID, ledgerWire } from '../fixtures/nativeOrganizationWire';

class FakeEventSource extends EventTarget {
  static readonly instances: FakeEventSource[] = [];

  readonly url: string;
  readonly withCredentials = false;
  readyState = 0;

  constructor(url: string) {
    super();
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  close(): void {
    this.readyState = 2;
  }

  emit(type: string): void {
    this.dispatchEvent(new Event(type));
  }
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function requestUrl(input: RequestInfo | URL): URL {
  if (input instanceof URL) return input;
  if (typeof input === 'string') return new URL(input);
  return new URL(input.url);
}

async function flushMicrotasks(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeEventSource.instances.length = 0;
});

describe('organization live sync', () => {
  it('refreshes on SSE events, cuts idle polling in half, then restores fallback after disconnect', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    const callUrls: string[] = [];
    const fetchImpl: typeof fetch = (input) => {
      const url = requestUrl(input);
      callUrls.push(url.pathname + url.search);
      if (url.pathname.endsWith('/dag-runs')) return Promise.resolve(jsonResponse({ runs: [] }));
      if (url.pathname.endsWith('/collaborations')) return Promise.resolve(jsonResponse({ sessions: [] }));
      return Promise.reject(new Error(`Unexpected live sync URL: ${url.pathname}`));
    };
    const ledger = decodeNativeOrganizationLedger(ledgerWire(), ORG_ID);

    const { result, unmount } = renderHook(() => useOrganizationLiveSync({
      ledger,
      profiles: [],
      gatewayUrl: 'http://127.0.0.1:7979',
      online: true,
      enabled: true,
      fetchImpl,
    }));
    await act(async () => { await flushMicrotasks(); });
    expect(callUrls).toHaveLength(2);
    const eventSource = FakeEventSource.instances[0];
    expect(eventSource).toBeDefined();
    await act(async () => {
      eventSource?.emit('open');
      await flushMicrotasks();
    });
    expect(result.current.sseConnected).toBe(true);
    const connectedCalls = callUrls.length;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
      await flushMicrotasks();
    });
    expect(callUrls).toHaveLength(connectedCalls);

    await act(async () => {
      eventSource?.emit('state_changed');
      await vi.advanceTimersByTimeAsync(250);
      await flushMicrotasks();
    });
    expect(callUrls).toHaveLength(connectedCalls + 2);
    const afterEventCalls = callUrls.length;

    await act(async () => {
      eventSource?.emit('error');
      await flushMicrotasks();
    });
    expect(result.current.sseConnected).toBe(false);
    const disconnectedCalls = callUrls.length;
    expect(disconnectedCalls).toBe(afterEventCalls + 2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
      await flushMicrotasks();
    });
    expect(callUrls).toHaveLength(disconnectedCalls + 2);
    unmount();
  });

  it('aborts an in-flight snapshot when the selected run target changes', async () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const listRequest: { signal: AbortSignal | null } = { signal: null };
    const fetchImpl: typeof fetch = (input, init) => {
      const url = requestUrl(input);
      if (url.pathname.endsWith('/dag-runs')) {
        listRequest.signal = init?.signal ?? null;
        return new Promise<Response>(() => undefined);
      }
      return Promise.resolve(jsonResponse({ sessions: [] }));
    };
    const ledger = decodeNativeOrganizationLedger(ledgerWire(), ORG_ID);
    const initialProps: { readonly selectedRunId: string | null } = { selectedRunId: null };
    const { rerender, unmount } = renderHook(
      ({ selectedRunId }: { readonly selectedRunId: string | null }) =>
        useOrganizationLiveSync({
          ledger,
          profiles: [],
          gatewayUrl: 'http://127.0.0.1:7979',
          online: true,
          enabled: true,
          selectedRunId,
          fetchImpl,
        }),
      { initialProps },
    );
    await act(async () => { await flushMicrotasks(); });
    const readSignal = (): AbortSignal | null => listRequest.signal;
    const signal = readSignal();
    expect(signal?.aborted).toBe(false);

    rerender({ selectedRunId: 'ffffffff-ffff-4fff-8fff-ffffffffffff' });

    expect(signal?.aborted).toBe(true);
    unmount();
  });
});
