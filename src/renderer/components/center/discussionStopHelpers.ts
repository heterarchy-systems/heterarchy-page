import type { DiscussionSessionResponse } from '../../api/types';
import type { DiscussionRoomClient } from './runDiscussion';

/**
 * Threshold (24 hours) beyond which an older `startedAtMs` relative to `stepStartedAtMs`
 * is treated as a stale multi-day timestamp carried over from an earlier discussion epoch.
 */
export const STALE_STARTED_AT_THRESHOLD_MS = 86_400_000;

const DEFAULT_STOP_ERROR_MESSAGE = '토론 중지 요청에 실패했어요.';
const STILL_RUNNING_STOP_ERROR_MESSAGE =
  '서버에서 토론이 아직 중지되지 않았습니다. 잠시 후 다시 시도해 주세요.';

function isValidTimestamp(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/**
 * Guards the running elapsed clock against stale multi-day `startedAtMs` values carried over
 * from an earlier epoch when `stepStartedAtMs` (or `updatedAtMs`) is much newer.
 */
export function resolveEffectiveDiscussionStartedAtMs(
  startedAtMs: number | null | undefined,
  stepStartedAtMs: number | null | undefined,
  fallbackUpdatedAtMs: number,
): number {
  const anchorMs = isValidTimestamp(stepStartedAtMs) ? stepStartedAtMs : fallbackUpdatedAtMs;
  if (!isValidTimestamp(startedAtMs) || anchorMs - startedAtMs > STALE_STARTED_AT_THRESHOLD_MS) {
    return anchorMs;
  }
  return startedAtMs;
}

function formatStopErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.trim();
  }
  return DEFAULT_STOP_ERROR_MESSAGE;
}

async function tryFetchAuthoritativeSession(
  client: Pick<DiscussionRoomClient, 'getSession'>,
  sessionId: string,
): Promise<DiscussionSessionResponse | null> {
  if (typeof client.getSession !== 'function') {
    return null;
  }
  try {
    return await client.getSession(sessionId);
  } catch {
    return null;
  }
}

export interface ExecuteDiscussionStopParams {
  readonly sessionId: string;
  readonly client: Pick<DiscussionRoomClient, 'stopSession' | 'getSession'>;
  readonly stopBusyRef: { current: boolean };
  readonly isActiveSession: (sessionId: string) => boolean;
  readonly detachViewerStream: () => void;
  readonly onBusyChange: (busy: boolean) => void;
  readonly onErrorChange: (message: string | null) => void;
  readonly onClearCopyMessage: () => void;
  readonly onApplySnapshot: (session: DiscussionSessionResponse) => void;
}

/**
 * Executes an idempotent discussion stop request:
 * - Guards against duplicate clicks via `stopBusyRef`.
 * - Detaches the viewer SSE stream before awaiting `stopSession`.
 * - Applies any non-running authoritative snapshot returned by `stopSession` or fallback `getSession`
 *   (e.g. when `stopSession` returns `409` because the session already finished on the server).
 * - Surfaces a clear error banner instead of silently swallowing network/server failures.
 */
export async function executeDiscussionStop(params: ExecuteDiscussionStopParams): Promise<void> {
  if (params.stopBusyRef.current) {
    return;
  }
  params.stopBusyRef.current = true;
  params.onBusyChange(true);
  params.onErrorChange(null);
  params.onClearCopyMessage();
  params.detachViewerStream();

  try {
    const updated = await params.client.stopSession(params.sessionId);
    if (!params.isActiveSession(params.sessionId)) {
      return;
    }
    if (updated.status !== 'running') {
      params.onApplySnapshot(updated);
      return;
    }
    const refreshed = await tryFetchAuthoritativeSession(params.client, params.sessionId);
    if (!params.isActiveSession(params.sessionId)) {
      return;
    }
    if (refreshed !== null && refreshed.status !== 'running') {
      params.onApplySnapshot(refreshed);
      return;
    }
    params.onErrorChange(STILL_RUNNING_STOP_ERROR_MESSAGE);
  } catch (error: unknown) {
    if (!params.isActiveSession(params.sessionId)) {
      return;
    }
    const refreshed = await tryFetchAuthoritativeSession(params.client, params.sessionId);
    if (!params.isActiveSession(params.sessionId)) {
      return;
    }
    if (refreshed !== null && refreshed.status !== 'running') {
      params.onApplySnapshot(refreshed);
      return;
    }
    params.onErrorChange(formatStopErrorMessage(error));
  } finally {
    params.stopBusyRef.current = false;
    params.onBusyChange(false);
  }
}
