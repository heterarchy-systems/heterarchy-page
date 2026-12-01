/**
 * Formats an epoch-millisecond run time as local `MM/DD HH:MM` (zero padded).
 * Returns an empty string when the timestamp is missing or invalid.
 */
export function formatRunTimestamp(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) {
    return '';
  }
  const date = new Date(ms);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Formats elapsed execution duration (`MM:SS` or `HH:MM:SS`) from `startedAtMs`
 * to `endedAtMs` (if completed/shut down) or `nowMs` (while active).
 */
export function formatElapsedDuration(
  startedAtMs: number | undefined,
  endedAtMs: number | undefined,
  nowMs: number = Date.now(),
): string {
  if (startedAtMs === undefined || !Number.isFinite(startedAtMs)) {
    return '00:00';
  }
  const targetEnd =
    endedAtMs !== undefined && Number.isFinite(endedAtMs) && endedAtMs >= startedAtMs
      ? endedAtMs
      : Math.max(startedAtMs, nowMs);
  const totalSeconds = Math.max(0, Math.floor((targetEnd - startedAtMs) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number): string => String(value).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}
