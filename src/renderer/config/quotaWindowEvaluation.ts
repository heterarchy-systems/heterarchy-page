import { i18n, type AppLocale } from '../i18n';
import type {
  ClaudeQuotaBucket,
  CliQuotasResponse,
  CliSettingsResponse,
  CliToolKey,
  CliToolStatus,
} from '../api/types';

export interface LimitingWindow {
  readonly remainingPct: number;
  readonly resetsAtSec: number | null;
}

export interface QuotaWindowEvaluation {
  readonly state: 'available' | 'not_configured' | 'unavailable' | 'unknown';
  readonly limiting: LimitingWindow | null;
}

const RESET_TIME_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
};

const INTL_LOCALES = { ko: 'ko-KR', en: 'en-US' } as const satisfies Record<AppLocale, string>;

const percentFormats = new Map<AppLocale, Intl.NumberFormat>();
const resetTimeFormats = new Map<AppLocale, Intl.DateTimeFormat>();

/** One formatter instance per UI locale, built on first use. */
function percentFormat(locale: AppLocale): Intl.NumberFormat {
  const cached = percentFormats.get(locale);
  if (cached !== undefined) return cached;
  const created = new Intl.NumberFormat(INTL_LOCALES[locale], { maximumFractionDigits: 1 });
  percentFormats.set(locale, created);
  return created;
}

function resetTimeFormat(locale: AppLocale): Intl.DateTimeFormat {
  const cached = resetTimeFormats.get(locale);
  if (cached !== undefined) return cached;
  const created = new Intl.DateTimeFormat(INTL_LOCALES[locale], RESET_TIME_FORMAT_OPTIONS);
  resetTimeFormats.set(locale, created);
  return created;
}

export function normalizeResetSec(resetsAtSec: number | null): number | null {
  return resetsAtSec !== null && resetsAtSec > 0 ? resetsAtSec : null;
}

export function formatRemainingPct(remainingPct: number, locale: AppLocale): string {
  if (remainingPct <= 0) {
    return '0%';
  }
  if (remainingPct < 0.1) {
    return '<0.1%';
  }
  return `${percentFormat(locale).format(remainingPct)}%`;
}

export function formatResetLabel(resetsAtSec: number | null, locale: AppLocale): string | null {
  const normalized = normalizeResetSec(resetsAtSec);
  if (normalized === null) {
    return null;
  }
  return i18n.t('availability.resetAt', { time: resetTimeFormat(locale).format(normalized * 1000), lng: locale });
}

export function findCliToolStatus(
  cliSettings: CliSettingsResponse | null | undefined,
  provider: CliToolKey,
): CliToolStatus | null {
  if (cliSettings === null || cliSettings === undefined) {
    return null;
  }
  return cliSettings.tools.find((item) => item.tool === provider) ?? null;
}

export function resolveClaudeModelBuckets(modelId: string): readonly ClaudeQuotaBucket[] {
  const lower = modelId.trim().toLowerCase();
  if (lower.startsWith('claude-fable-')) {
    return ['all_models', 'fable'];
  }
  if (lower.startsWith('claude-opus-')) {
    return ['all_models', 'opus'];
  }
  if (lower.startsWith('claude-sonnet-')) {
    return ['all_models', 'sonnet'];
  }
  return ['all_models'];
}

export function resolveCodexLimitingWindow(
  quotas: CliQuotasResponse | null | undefined,
): QuotaWindowEvaluation {
  if (quotas === null || quotas === undefined) {
    return { state: 'unknown', limiting: null };
  }
  if (quotas.codexState === 'not_configured') {
    return { state: 'not_configured', limiting: null };
  }
  if (quotas.codexState !== 'available') {
    return { state: 'unavailable', limiting: null };
  }
  const candidates = [quotas.primary, quotas.secondary].filter((win) => win !== null);
  let limiting: LimitingWindow | null = null;
  for (const win of candidates) {
    const remainingPct = Math.max(0, Math.min(100, 100 - win.usedPercent));
    if (limiting === null || remainingPct < limiting.remainingPct) {
      limiting = { remainingPct, resetsAtSec: normalizeResetSec(win.resetsAtSec) };
    }
  }
  return { state: 'available', limiting };
}

export function resolveAntigravityPoolLimiting(
  agyGroup: 'gemini' | 'claude_gpt_oss',
  quotas: CliQuotasResponse | null | undefined,
): QuotaWindowEvaluation {
  if (quotas === null || quotas === undefined || quotas.antigravity === null) {
    return { state: 'unknown', limiting: null };
  }
  const agy = quotas.antigravity;
  if (agy.state === 'not_configured') {
    return { state: 'not_configured', limiting: null };
  }
  if (agy.state !== 'available') {
    return { state: 'unavailable', limiting: null };
  }
  let limiting: LimitingWindow | null = null;
  for (const win of agy.windows) {
    if (win.group !== agyGroup || win.remainingFraction === null) {
      continue;
    }
    const remainingPct = Math.max(0, Math.min(100, win.remainingFraction * 100));
    if (limiting === null || remainingPct < limiting.remainingPct) {
      limiting = { remainingPct, resetsAtSec: normalizeResetSec(win.resetsAtSec) };
    }
  }
  return { state: 'available', limiting };
}

export function resolveClaudeBucketsLimiting(
  buckets: readonly ClaudeQuotaBucket[],
  quotas: CliQuotasResponse | null | undefined,
): QuotaWindowEvaluation {
  if (quotas === null || quotas === undefined || quotas.claude === null) {
    return { state: 'unknown', limiting: null };
  }
  const claude = quotas.claude;
  if (claude.state === 'not_configured') {
    return { state: 'not_configured', limiting: null };
  }
  if (claude.state !== 'available') {
    return { state: 'unavailable', limiting: null };
  }
  let limiting: LimitingWindow | null = null;
  for (const win of claude.windows) {
    if (!buckets.includes(win.bucket)) {
      continue;
    }
    const remainingPct = Math.max(0, Math.min(100, 100 - win.usedPercent));
    if (limiting === null || remainingPct < limiting.remainingPct) {
      limiting = { remainingPct, resetsAtSec: normalizeResetSec(win.resetsAtSec) };
    }
  }
  return { state: 'available', limiting };
}
