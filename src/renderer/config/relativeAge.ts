import type { TFunction } from 'i18next';

/** Compact relative age ("방금" / "5분" / "3시간" / "2일") of `updatedAtMs` as seen from `nowMs`. */
export function formatRelativeAge(t: TFunction, nowMs: number, updatedAtMs: number): string {
  const diffSeconds = Math.max(0, Math.floor((nowMs - updatedAtMs) / 1000));
  if (diffSeconds < 60) {
    return t('time.now');
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return t('time.minutes', { count: diffMinutes });
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return t('time.hours', { count: diffHours });
  }
  return t('time.days', { count: Math.floor(diffHours / 24) });
}
