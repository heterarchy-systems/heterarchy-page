import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSkipInitialFetch } from '../config/bootstrapPolicy';
import {
  getModelCatalogSnapshot,
  hydrateModelCatalog,
  type ModelCatalogConfig,
  type ModelCatalogSnapshot,
} from '../config/modelCatalog';

export interface ModelCatalogFetcher {
  readonly getModelCatalog: (signal?: AbortSignal) => Promise<ModelCatalogConfig>;
}

export interface ModelCatalogBannerState {
  readonly syncing: boolean;
  readonly errorMessage: string | null;
  readonly onRetry: () => void;
}

export interface UseModelCatalogAutoSyncOptions {
  readonly client: ModelCatalogFetcher;
  readonly gatewayHealth: 'checking' | 'online' | 'offline';
  readonly loaded: boolean;
  readonly backoffScheduleMs?: readonly number[] | undefined;
}

export interface UseModelCatalogAutoSyncResult {
  readonly syncing: boolean;
  readonly lastError: string | null;
  readonly retryCatalogNow: () => void;
  readonly banner: ModelCatalogBannerState | null;
}

interface CatalogSyncAttemptOutcome {
  readonly snapshot: ModelCatalogSnapshot | null;
  readonly errorMessage: string | null;
  readonly aborted: boolean;
}

interface InFlightCatalogSync {
  readonly client: ModelCatalogFetcher;
  readonly signal: AbortSignal | undefined;
  readonly promise: Promise<CatalogSyncAttemptOutcome>;
}

interface RecentCatalogFailure {
  readonly client: ModelCatalogFetcher;
  readonly errorMessage: string;
  readonly failedAtMs: number;
}

const DEFAULT_BACKOFF_SCHEDULE_MS: readonly number[] = [500, 1000, 2000, 4000];

let inFlightSync: InFlightCatalogSync | null = null;
let recentFailure: RecentCatalogFailure | null = null;

function resolveBackoffDelayMs(schedule: readonly number[], attemptIndex: number): number {
  const safeIdx = Math.min(Math.max(0, attemptIndex), Math.max(0, schedule.length - 1));
  return schedule[safeIdx] ?? 4000;
}

function isSignalAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function formatCatalogSyncError(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return 'Model catalog request failed';
}

async function runModelCatalogAttempt(
  client: ModelCatalogFetcher,
  signal?: AbortSignal,
): Promise<CatalogSyncAttemptOutcome> {
  try {
    const config = await client.getModelCatalog(signal);
    if (signal?.aborted === true) {
      return { snapshot: null, errorMessage: null, aborted: true };
    }
    recentFailure = null;
    return { snapshot: hydrateModelCatalog(config), errorMessage: null, aborted: false };
  } catch (error: unknown) {
    if (signal?.aborted === true) {
      return { snapshot: null, errorMessage: null, aborted: true };
    }
    const errorMessage = formatCatalogSyncError(error);
    recentFailure = { client, errorMessage, failedAtMs: Date.now() };
    console.warn(
      '[modelCatalog] Failed to fetch model catalog; keeping last-known-good snapshot:',
      error,
    );
    return { snapshot: null, errorMessage, aborted: false };
  }
}

async function syncModelCatalogSingleFlight(
  client: ModelCatalogFetcher,
  signal?: AbortSignal,
): Promise<CatalogSyncAttemptOutcome> {
  if (
    inFlightSync !== null &&
    inFlightSync.client === client &&
    inFlightSync.signal?.aborted !== true
  ) {
    const joined = await inFlightSync.promise;
    if (!joined.aborted || signal?.aborted === true) {
      return joined;
    }
  }
  const promise = runModelCatalogAttempt(client, signal);
  const entry: InFlightCatalogSync = { client, signal, promise };
  inFlightSync = entry;
  try {
    return await promise;
  } finally {
    if (inFlightSync === entry) {
      inFlightSync = null;
    }
  }
}

function consumeRecentFailureForClient(
  client: ModelCatalogFetcher,
  maxAgeMs: number,
): string | null {
  if (
    recentFailure !== null &&
    recentFailure.client === client &&
    Date.now() - recentFailure.failedAtMs < maxAgeMs
  ) {
    const message = recentFailure.errorMessage;
    recentFailure = null;
    return message;
  }
  return null;
}

/**
 * Fetches `GET /diagnostics/console/model-catalog` and hydrates the reactive catalog store.
 * - Deduplicates concurrent calls for the same client.
 * - Never hydrates after `signal?.aborted`.
 * - On transient fetch/decode failure, logs a warning and preserves the last-known-good snapshot
 *   (never resets the catalog store to unloaded).
 */
export async function syncModelCatalogSafely(
  client: ModelCatalogFetcher,
  signal?: AbortSignal,
): Promise<ModelCatalogSnapshot | null> {
  const outcome = await syncModelCatalogSingleFlight(client, signal);
  return outcome.snapshot;
}

/**
 * Drives initial model catalog hydration and bounded-backoff retries (`500ms -> 1s -> 2s -> 4s`)
 * whenever Gateway is `'online'` and the catalog has not loaded yet, with deterministic
 * `AbortController` + timer cleanup on unmount, load completion, or Gateway disconnect.
 */
export function useModelCatalogAutoSync({
  client,
  gatewayHealth,
  loaded,
  backoffScheduleMs = DEFAULT_BACKOFF_SCHEDULE_MS,
}: UseModelCatalogAutoSyncOptions): UseModelCatalogAutoSyncResult {
  const skipInitialFetch = useSkipInitialFetch();
  const [syncState, setSyncState] = useState<{
    readonly syncing: boolean;
    readonly lastError: string | null;
  }>({ syncing: false, lastError: null });
  const [retryNonce, setRetryNonce] = useState(0);

  const shouldAutoSync = !skipInitialFetch && gatewayHealth === 'online' && !loaded;

  const retryCatalogNow = useCallback((): void => {
    recentFailure = null;
    setRetryNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!shouldAutoSync) {
      return undefined;
    }
    const controller = new AbortController();
    let timerId: ReturnType<typeof setTimeout> | undefined;
    let attemptIndex = 0;

    const scheduleNextAttempt = (): void => {
      const delayMs = resolveBackoffDelayMs(backoffScheduleMs, attemptIndex);
      attemptIndex += 1;
      timerId = setTimeout(() => {
        timerId = undefined;
        void runCycle();
      }, delayMs);
    };

    const runCycle = async (): Promise<void> => {
      if (isSignalAborted(controller.signal) || getModelCatalogSnapshot().loaded) {
        return;
      }
      setSyncState((prev) => ({ syncing: true, lastError: prev.lastError }));
      const outcome = await syncModelCatalogSingleFlight(client, controller.signal);
      if (isSignalAborted(controller.signal)) {
        return;
      }
      if (outcome.snapshot !== null || getModelCatalogSnapshot().loaded) {
        setSyncState({ syncing: false, lastError: null });
        return;
      }
      setSyncState({ syncing: false, lastError: outcome.errorMessage });
      scheduleNextAttempt();
    };

    queueMicrotask(() => {
      if (controller.signal.aborted || getModelCatalogSnapshot().loaded) {
        return;
      }
      const priorError =
        retryNonce === 0
          ? consumeRecentFailureForClient(client, resolveBackoffDelayMs(backoffScheduleMs, 0))
          : null;
      if (priorError !== null) {
        setSyncState({ syncing: false, lastError: priorError });
        scheduleNextAttempt();
        return;
      }
      void runCycle();
    });

    return () => {
      controller.abort();
      clearTimeout(timerId);
    };
  }, [shouldAutoSync, client, retryNonce, backoffScheduleMs]);

  const banner = useMemo<ModelCatalogBannerState | null>(
    () =>
      shouldAutoSync && syncState.lastError !== null
        ? {
            syncing: syncState.syncing,
            errorMessage: syncState.lastError,
            onRetry: retryCatalogNow,
          }
        : null,
    [shouldAutoSync, syncState.syncing, syncState.lastError, retryCatalogNow],
  );

  return {
    syncing: shouldAutoSync && syncState.syncing,
    lastError: shouldAutoSync ? syncState.lastError : null,
    retryCatalogNow,
    banner,
  };
}
