/**
 * Stateful Orchestration SSE synchronization store.
 *
 * Strictly owns the SSE `(epoch, sequence)` cursor space (separate from DAG-run `#seq`
 * and Forge Outbox `sequence`), enforces mutation locking on `resync_required`,
 * and guarantees deterministic `AbortController` cleanup.
 */

import {
  formatSseCursor,
  type SseCursor,
  type SseEpoch,
  type WorkspaceId,
} from '../../shared/ids';
import {
  GatewayHttpError,
  GatewayOfflineError,
  type GatewayClient,
} from '../api/gatewayClient';
import type {
  OrchestrationRealtimeEvent,
  OrchestrationResyncNotice,
  OrchestrationSseMessage,
  RealtimeEventKind,
} from '../api/types';

export type RealtimeSyncStatus =
  | 'idle'
  | 'connecting'
  | 'live'
  | 'resync_required'
  | 'offline'
  | 'error'
  | 'aborted';

export interface RealtimeSyncState {
  readonly workspaceId: WorkspaceId | null;
  readonly status: RealtimeSyncStatus;
  readonly mutationsLocked: boolean;
  readonly lastCursor: SseCursor | null;
  readonly lastEvent: OrchestrationRealtimeEvent | null;
  readonly resyncNotice: OrchestrationResyncNotice | null;
  readonly errorMessage: string | null;
  readonly resyncGeneration: number;
}

export class ResyncLockActiveError extends Error {
  public readonly notice: OrchestrationResyncNotice | null;

  public constructor(notice: OrchestrationResyncNotice | null) {
    super('Mutations are locked while SSE resync_required canonical reload is pending');
    this.name = 'ResyncLockActiveError';
    this.notice = notice;
  }
}

export interface RealtimeSyncCallbacks {
  readonly sessionId?: string;
  readonly onStateChanged?: (event: OrchestrationRealtimeEvent) => void;
  readonly onResyncRequired: (
    notice: OrchestrationResyncNotice | null,
    signal: AbortSignal,
  ) => Promise<void>;
}

export interface RealtimeSyncBackoffOptions {
  readonly initialDelayMs?: number | undefined;
  readonly maxDelayMs?: number | undefined;
  readonly multiplier?: number | undefined;
}

export interface RealtimeSyncStoreOptions {
  readonly backoff?: RealtimeSyncBackoffOptions | undefined;
}

interface ResolvedBackoffConfig {
  readonly initialDelayMs: number;
  readonly maxDelayMs: number;
  readonly multiplier: number;
}

const DEFAULT_BACKOFF_CONFIG: ResolvedBackoffConfig = {
  initialDelayMs: 500,
  maxDelayMs: 30_000,
  multiplier: 2,
};

type StreamAttemptResult =
  | { readonly kind: 'aborted' }
  | {
      readonly kind: 'resync_completed';
      readonly retryMs: number | null;
      readonly hadAcceptedEvent: boolean;
    }
  | { readonly kind: 'resync_failed' }
  | { readonly kind: 'eof'; readonly hadAcceptedEvent: boolean }
  | { readonly kind: 'retryable_failure'; readonly hadAcceptedEvent: boolean }
  | { readonly kind: 'fatal_error' };

const INITIAL_STATE: RealtimeSyncState = {
  workspaceId: null,
  status: 'idle',
  mutationsLocked: false,
  lastCursor: null,
  lastEvent: null,
  resyncNotice: null,
  errorMessage: null,
  resyncGeneration: 0,
};

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

function isAbortError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) {
    return true;
  }
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function isNonRetryableStreamError(error: unknown): boolean {
  if (!(error instanceof GatewayHttpError)) {
    return false;
  }
  if (error.retryable) {
    return false;
  }
  if (error.status === 408 || error.status === 429) {
    return false;
  }
  return error.status >= 400 && error.status < 500;
}

function computeBackoffDelayMs(attempt: number, config: ResolvedBackoffConfig): number {
  if (config.initialDelayMs <= 0) {
    return 0;
  }
  const exponent = Math.max(0, attempt);
  const rawDelay = config.initialDelayMs * config.multiplier ** exponent;
  return Math.min(config.maxDelayMs, Math.round(rawDelay));
}

function waitForBackoff(delayMs: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) {
    return Promise.resolve(false);
  }
  if (delayMs <= 0) {
    return Promise.resolve(true);
  }
  return new Promise<boolean>((resolve) => {
    const onAbort = (): void => {
      globalThis.clearTimeout(timerId);
      signal.removeEventListener('abort', onAbort);
      resolve(false);
    };
    const timerId = globalThis.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(!signal.aborted);
    }, delayMs);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export class RealtimeSyncStore {
  private state: RealtimeSyncState = INITIAL_STATE;
  private readonly listeners = new Set<() => void>();
  private readonly backoff: ResolvedBackoffConfig;
  private activeAbortController: AbortController | null = null;
  private connectionToken = 0;
  private activeConnectionArgs: {
    readonly workspaceId: WorkspaceId;
    readonly client: GatewayClient;
    readonly callbacks: RealtimeSyncCallbacks;
  } | null = null;
  private activeEpoch: SseEpoch | null = null;

  public constructor(options: RealtimeSyncStoreOptions = {}) {
    const initialDelayMs = Math.max(
      0,
      options.backoff?.initialDelayMs ?? DEFAULT_BACKOFF_CONFIG.initialDelayMs,
    );
    const maxDelayMs = Math.max(
      initialDelayMs,
      options.backoff?.maxDelayMs ?? DEFAULT_BACKOFF_CONFIG.maxDelayMs,
    );
    const multiplier = Math.max(
      1,
      options.backoff?.multiplier ?? DEFAULT_BACKOFF_CONFIG.multiplier,
    );
    this.backoff = { initialDelayMs, maxDelayMs, multiplier };
  }

  public getSnapshot = (): RealtimeSyncState => {
    return this.state;
  };

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public assertMutationsUnlocked(): void {
    if (this.state.mutationsLocked) {
      throw new ResyncLockActiveError(this.state.resyncNotice);
    }
  }

  public connect(
    workspaceId: WorkspaceId,
    client: GatewayClient,
    callbacks: RealtimeSyncCallbacks,
  ): () => void {
    this.disconnect();

    const token = this.connectionToken + 1;
    this.connectionToken = token;
    const controller = new AbortController();
    this.activeAbortController = controller;
    this.activeConnectionArgs = { workspaceId, client, callbacks };

    const workspaceChanged = this.state.workspaceId !== workspaceId;
    if (workspaceChanged) {
      this.activeEpoch = null;
      this.setState({
        ...INITIAL_STATE,
        workspaceId,
        status: 'connecting',
      });
    } else {
      this.setState({
        ...this.state,
        status: 'connecting',
        errorMessage: null,
      });
    }

    void this.runStreamLoop(workspaceId, client, callbacks, controller.signal);

    return () => {
      if (this.connectionToken === token) {
        this.disconnect();
      }
    };
  }

  public async triggerCanonicalResync(): Promise<void> {
    const args = this.activeConnectionArgs;
    if (args === null) {
      return;
    }
    const notice = this.state.resyncNotice;
    const resyncController = new AbortController();
    this.activeAbortController?.abort();
    this.activeAbortController = resyncController;

    this.setState({
      ...this.state,
      status: 'resync_required',
      mutationsLocked: true,
      errorMessage: null,
    });

    try {
      await args.callbacks.onResyncRequired(notice, resyncController.signal);
      if (resyncController.signal.aborted) {
        return;
      }
      this.activeEpoch = notice !== null ? notice.currentEpoch : null;
      this.setState({
        ...this.state,
        status: 'connecting',
        mutationsLocked: false,
        resyncNotice: null,
        lastCursor:
          notice !== null
            ? { epoch: notice.currentEpoch, sequence: notice.lastDeliveredSequence }
            : null,
        resyncGeneration: this.state.resyncGeneration + 1,
      });
      void this.runStreamLoop(
        args.workspaceId,
        args.client,
        args.callbacks,
        resyncController.signal,
      );
    } catch (error: unknown) {
      if (isAbortError(error, resyncController.signal)) {
        return;
      }
      const message = error instanceof Error ? error.message : 'Canonical resync failed';
      this.setState({
        ...this.state,
        status: 'resync_required',
        mutationsLocked: true,
        errorMessage: message,
      });
    }
  }

  public disconnect(): void {
    this.connectionToken += 1;
    if (this.activeAbortController !== null) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    if (
      this.state.status === 'connecting' ||
      this.state.status === 'live' ||
      this.state.status === 'offline' ||
      this.state.status === 'error'
    ) {
      this.setState({
        ...this.state,
        status: 'aborted',
      });
    }
  }

  public reset(): void {
    this.disconnect();
    this.activeConnectionArgs = null;
    this.activeEpoch = null;
    this.setState(INITIAL_STATE);
  }

  public applySseMessage(
    message: OrchestrationSseMessage,
    onStateChanged?: (event: OrchestrationRealtimeEvent) => void,
  ): 'accepted' | 'duplicate' | 'resync_required' {
    if (message.type === 'resync_required') {
      this.setState({
        ...this.state,
        status: 'resync_required',
        mutationsLocked: true,
        resyncNotice: message.notice,
        errorMessage: null,
      });
      return 'resync_required';
    }

    const { event } = message;
    if (this.state.workspaceId !== null && event.workspaceId !== this.state.workspaceId) {
      return 'duplicate';
    }
    if (this.activeEpoch !== null && this.activeEpoch !== event.epoch) {
      // Epoch change within a single logical session requires canonical refetch, not gap replay.
      const syntheticNotice: OrchestrationResyncNotice = {
        reason: 'observation_gap',
        currentEpoch: event.epoch,
        lastDeliveredSequence: this.state.lastCursor?.sequence ?? event.sequence,
      };
      this.setState({
        ...this.state,
        status: 'resync_required',
        mutationsLocked: true,
        resyncNotice: syntheticNotice,
      });
      return 'resync_required';
    }

    const prevCursor = this.state.lastCursor;
    if (
      prevCursor !== null &&
      prevCursor.epoch === event.epoch &&
      event.sequence <= prevCursor.sequence
    ) {
      return 'duplicate';
    }

    this.activeEpoch = event.epoch;
    this.setState({
      ...this.state,
      status: this.state.mutationsLocked ? 'resync_required' : 'live',
      lastCursor: { epoch: event.epoch, sequence: event.sequence },
      lastEvent: event,
      errorMessage: null,
    });
    onStateChanged?.(event);
    return 'accepted';
  }

  private async runStreamLoop(
    workspaceId: WorkspaceId,
    client: GatewayClient,
    callbacks: RealtimeSyncCallbacks,
    signal: AbortSignal,
  ): Promise<void> {
    let reconnectAttempt = 0;
    let consecutiveResyncs = 0;

    while (!isAborted(signal)) {
      const result = await this.consumeStreamAttempt(
        workspaceId,
        client,
        callbacks,
        signal,
        reconnectAttempt,
      );

      if (
        isAborted(signal) ||
        result.kind === 'aborted' ||
        result.kind === 'resync_failed' ||
        result.kind === 'fatal_error'
      ) {
        return;
      }

      if (result.kind === 'resync_completed') {
        reconnectAttempt = 0;
        consecutiveResyncs = result.hadAcceptedEvent ? 1 : consecutiveResyncs + 1;
        if (consecutiveResyncs > 1) {
          const backoffMs = computeBackoffDelayMs(consecutiveResyncs - 2, this.backoff);
          const delayMs =
            result.retryMs !== null && result.retryMs > 0
              ? Math.min(this.backoff.maxDelayMs, Math.max(result.retryMs, backoffMs))
              : backoffMs;
          const shouldContinue = await waitForBackoff(delayMs, signal);
          if (!shouldContinue) {
            return;
          }
        }
        continue;
      }

      consecutiveResyncs = 0;
      if (result.hadAcceptedEvent) {
        reconnectAttempt = 0;
      }
      const delayMs = computeBackoffDelayMs(reconnectAttempt, this.backoff);
      reconnectAttempt += 1;
      const shouldContinue = await waitForBackoff(delayMs, signal);
      if (!shouldContinue) {
        return;
      }
    }
  }

  private async consumeStreamAttempt(
    workspaceId: WorkspaceId,
    client: GatewayClient,
    callbacks: RealtimeSyncCallbacks,
    signal: AbortSignal,
    reconnectAttempt: number,
  ): Promise<StreamAttemptResult> {
    if (isAborted(signal)) {
      return { kind: 'aborted' };
    }

    const lastEventId =
      this.state.lastCursor !== null && this.state.lastCursor.sequence > 0
        ? formatSseCursor(this.state.lastCursor)
        : undefined;
    const streamOptions: { readonly lastEventId?: string; readonly sessionId?: string } = {
      ...(lastEventId !== undefined ? { lastEventId } : {}),
      ...(callbacks.sessionId !== undefined ? { sessionId: callbacks.sessionId } : {}),
    };

    const nextStatus: RealtimeSyncStatus = this.state.mutationsLocked
      ? 'resync_required'
      : reconnectAttempt > 0
        ? 'connecting'
        : 'live';
    this.setState({
      ...this.state,
      status: nextStatus,
      errorMessage: null,
    });

    const attemptController = new AbortController();
    const onConnectionAbort = (): void => {
      attemptController.abort();
    };
    signal.addEventListener('abort', onConnectionAbort, { once: true });

    let hadAcceptedEvent = false;
    let resyncMessage: OrchestrationSseMessage | null = null;

    try {
      for await (const msg of client.streamWorkspaceEvents(
        workspaceId,
        streamOptions,
        attemptController.signal,
      )) {
        if (isAborted(signal)) {
          return { kind: 'aborted' };
        }
        const outcome = this.applySseMessage(msg, callbacks.onStateChanged);
        if (outcome === 'accepted') {
          hadAcceptedEvent = true;
        } else if (outcome === 'resync_required') {
          resyncMessage = msg;
          attemptController.abort();
          break;
        }
      }

      if (isAborted(signal)) {
        return { kind: 'aborted' };
      }
      if (resyncMessage !== null) {
        const resyncOk = await this.executeResyncCallback(callbacks, signal);
        if (isAborted(signal)) {
          return { kind: 'aborted' };
        }
        if (!resyncOk) {
          return { kind: 'resync_failed' };
        }
        return {
          kind: 'resync_completed',
          retryMs: resyncMessage.type === 'resync_required' ? resyncMessage.retryMs : null,
          hadAcceptedEvent,
        };
      }
      return { kind: 'eof', hadAcceptedEvent };
    } catch (error: unknown) {
      if (isAbortError(error, signal)) {
        return { kind: 'aborted' };
      }
      if (error instanceof GatewayOfflineError) {
        this.setState({
          ...this.state,
          status: 'offline',
          errorMessage: error.message,
        });
        return { kind: 'retryable_failure', hadAcceptedEvent };
      }
      const message = error instanceof Error ? error.message : 'SSE connection error';
      this.setState({
        ...this.state,
        status: 'error',
        errorMessage: message,
      });
      return isNonRetryableStreamError(error)
        ? { kind: 'fatal_error' }
        : { kind: 'retryable_failure', hadAcceptedEvent };
    } finally {
      attemptController.abort();
      signal.removeEventListener('abort', onConnectionAbort);
    }
  }

  private async executeResyncCallback(
    callbacks: RealtimeSyncCallbacks,
    signal: AbortSignal,
  ): Promise<boolean> {
    try {
      await callbacks.onResyncRequired(this.state.resyncNotice, signal);
      if (signal.aborted) {
        return false;
      }
      const notice = this.state.resyncNotice;
      this.activeEpoch = notice !== null ? notice.currentEpoch : null;
      this.setState({
        ...this.state,
        status: 'live',
        mutationsLocked: false,
        resyncNotice: null,
        lastCursor:
          notice !== null
            ? { epoch: notice.currentEpoch, sequence: notice.lastDeliveredSequence }
            : null,
        resyncGeneration: this.state.resyncGeneration + 1,
      });
      return true;
    } catch (error: unknown) {
      if (isAbortError(error, signal)) {
        return false;
      }
      const message = error instanceof Error ? error.message : 'Canonical resync failed';
      this.setState({
        ...this.state,
        status: 'resync_required',
        mutationsLocked: true,
        errorMessage: message,
      });
      return false;
    }
  }

  private setState(next: RealtimeSyncState): void {
    this.state = next;
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export function isDagRunRealtimeEvent(kind: RealtimeEventKind): boolean {
  return (
    kind === 'dag_run_changed' ||
    kind === 'dag_run_member_state_changed' ||
    kind === 'dag_run_event_posted' ||
    kind === 'dag_run_verdict_recorded' ||
    kind === 'settlement_projected'
  );
}

export function isOrganizationRealtimeEvent(kind: RealtimeEventKind): boolean {
  return (
    kind === 'leadership_changed' ||
    kind === 'team_changed' ||
    kind === 'membership_changed' ||
    kind === 'settlement_projected'
  );
}

export function isDagOrGovernanceRealtimeEvent(kind: RealtimeEventKind): boolean {
  return (
    kind === 'workspace_scope_changed' ||
    kind === 'reviewer_assignment_changed' ||
    kind === 'reviewer_verdict_recorded' ||
    kind === 'execution_snapshot_committed' ||
    kind === 'settlement_projected'
  );
}
