import type {
  CliQuotasResponse,
  CliSettingsResponse,
  CliToolStatus,
} from '../api/types';
import type { BenchmarkModelSpec } from './modelCatalog';

export type ModelAvailabilityStatus =
  | 'available'
  | 'low'
  | 'exhausted'
  | 'unavailable'
  | 'unknown';

export type ModelQuotaGroup = 'codex' | 'gemini' | 'claude';

export interface ModelAvailability {
  readonly modelId: string;
  readonly status: ModelAvailabilityStatus;
  readonly usable: boolean;
  readonly group: ModelQuotaGroup;
  readonly remainingPct: number | null;
  readonly resetsAtSec: number | null;
  readonly badgeLabel: string | null;
  readonly resetLabel: string | null;
  readonly reasonText: string | null;
}

export interface QuotaGroupSummary {
  readonly group: ModelQuotaGroup;
  readonly label: string;
  readonly status: ModelAvailabilityStatus;
  readonly usable: boolean;
  readonly remainingPct: number | null;
  readonly resetsAtSec: number | null;
  readonly badgeLabel: string;
  readonly resetLabel: string | null;
}

const LOW_QUOTA_THRESHOLD_PCT = 15;

const RESET_TIME_FORMAT = new Intl.DateTimeFormat('ko-KR', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const PERCENT_FORMAT = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 1,
});

function formatRemainingPct(remainingPct: number): string {
  if (remainingPct <= 0) {
    return '0%';
  }
  if (remainingPct < 0.1) {
    return '<0.1%';
  }
  return `${PERCENT_FORMAT.format(remainingPct)}%`;
}

function formatResetLabel(resetsAtSec: number | null): string | null {
  if (resetsAtSec === null) {
    return null;
  }
  return `${RESET_TIME_FORMAT.format(resetsAtSec * 1000)} 갱신`;
}

export function resolveModelQuotaGroup(model: BenchmarkModelSpec): ModelQuotaGroup {
  if (model.provider === 'codex') {
    return 'codex';
  }
  if (model.id.startsWith('claude-')) {
    return 'claude';
  }
  return 'gemini';
}

function findCliToolStatus(
  cliSettings: CliSettingsResponse | null | undefined,
  provider: 'codex' | 'agy',
): CliToolStatus | null {
  if (cliSettings === null || cliSettings === undefined) {
    return null;
  }
  return cliSettings.tools.find((item) => item.tool === provider) ?? null;
}

interface LimitingWindow {
  readonly remainingPct: number;
  readonly resetsAtSec: number | null;
}

function resolveGroupLimitingWindow(
  group: ModelQuotaGroup,
  quotas: CliQuotasResponse | null | undefined,
): {
  readonly state: 'available' | 'not_configured' | 'unavailable' | 'unknown';
  readonly limiting: LimitingWindow | null;
} {
  if (quotas === null || quotas === undefined) {
    return { state: 'unknown', limiting: null };
  }

  if (group === 'codex') {
    if (quotas.codexState === 'not_configured') {
      return { state: 'not_configured', limiting: null };
    }
    if (quotas.codexState !== 'available') {
      return { state: 'unavailable', limiting: null };
    }
    const candidates = [quotas.primary, quotas.secondary].filter((w) => w !== null);
    let limiting: LimitingWindow | null = null;
    for (const win of candidates) {
      const remainingPct = Math.max(0, Math.min(100, 100 - win.usedPercent));
      if (limiting === null || remainingPct < limiting.remainingPct) {
        limiting = { remainingPct, resetsAtSec: win.resetsAtSec };
      }
    }
    return { state: 'available', limiting };
  }

  const agy = quotas.antigravity;
  if (agy === null) {
    return { state: 'unknown', limiting: null };
  }
  if (agy.state === 'not_configured') {
    return { state: 'not_configured', limiting: null };
  }
  if (agy.state !== 'available') {
    return { state: 'unavailable', limiting: null };
  }

  const agyGroup = group === 'claude' ? 'claude_gpt_oss' : 'gemini';
  let limiting: LimitingWindow | null = null;
  for (const win of agy.windows) {
    if (win.group !== agyGroup || win.remainingFraction === null) {
      continue;
    }
    const remainingPct = Math.max(0, Math.min(100, win.remainingFraction * 100));
    if (limiting === null || remainingPct < limiting.remainingPct) {
      limiting = { remainingPct, resetsAtSec: win.resetsAtSec };
    }
  }
  return { state: 'available', limiting };
}

function groupDisplayName(group: ModelQuotaGroup): string {
  switch (group) {
    case 'codex':
      return 'Codex';
    case 'gemini':
      return 'Gemini';
    case 'claude':
      return 'Claude';
  }
}

function evaluateGroupAvailability(
  group: ModelQuotaGroup,
  quotas: CliQuotasResponse | null | undefined,
  cliSettings: CliSettingsResponse | null | undefined,
): Omit<ModelAvailability, 'modelId'> {
  const provider: 'codex' | 'agy' = group === 'codex' ? 'codex' : 'agy';
  const label = groupDisplayName(group);
  const cliTool = findCliToolStatus(cliSettings, provider);

  if (cliTool !== null && !cliTool.executableValid) {
    return {
      status: 'unavailable',
      usable: false,
      group,
      remainingPct: null,
      resetsAtSec: null,
      badgeLabel: 'CLI 미연결',
      resetLabel: null,
      reasonText: `${cliTool.displayName} 실행 파일이 연결되지 않았어요.`,
    };
  }

  if (cliTool !== null && cliTool.loginState === 'logged_out') {
    return {
      status: 'unavailable',
      usable: false,
      group,
      remainingPct: null,
      resetsAtSec: null,
      badgeLabel: '로그인 필요',
      resetLabel: null,
      reasonText: `${cliTool.displayName} 로그인이 필요해요.`,
    };
  }

  const { state, limiting } = resolveGroupLimitingWindow(group, quotas);
  if (state === 'not_configured') {
    return {
      status: 'unavailable',
      usable: false,
      group,
      remainingPct: null,
      resetsAtSec: null,
      badgeLabel: 'CLI 미연결',
      resetLabel: null,
      reasonText: `${provider === 'codex' ? 'Codex CLI' : 'Antigravity CLI'}가 연결되지 않았어요.`,
    };
  }

  if (state === 'available' && limiting !== null) {
    const resetLabel = formatResetLabel(limiting.resetsAtSec);
    if (limiting.remainingPct <= 0) {
      return {
        status: 'exhausted',
        usable: false,
        group,
        remainingPct: 0,
        resetsAtSec: limiting.resetsAtSec,
        badgeLabel: '한도 소진',
        resetLabel,
        reasonText: `${label} 한도가 소진되었어요${resetLabel !== null ? ` (${resetLabel})` : ''}.`,
      };
    }

    const pctText = formatRemainingPct(limiting.remainingPct);
    if (limiting.remainingPct <= LOW_QUOTA_THRESHOLD_PCT) {
      return {
        status: 'low',
        usable: true,
        group,
        remainingPct: limiting.remainingPct,
        resetsAtSec: limiting.resetsAtSec,
        badgeLabel: `잔여 ${pctText}`,
        resetLabel,
        reasonText: `${label} 잔여 한도가 낮아요 (${pctText}).`,
      };
    }

    return {
      status: 'available',
      usable: true,
      group,
      remainingPct: limiting.remainingPct,
      resetsAtSec: limiting.resetsAtSec,
      badgeLabel: `잔여 ${pctText}`,
      resetLabel,
      reasonText: null,
    };
  }

  return {
    status: 'unknown',
    usable: true,
    group,
    remainingPct: null,
    resetsAtSec: null,
    badgeLabel: null,
    resetLabel: null,
    reasonText: null,
  };
}

export function resolveModelAvailability(
  model: BenchmarkModelSpec,
  quotas: CliQuotasResponse | null | undefined,
  cliSettings: CliSettingsResponse | null | undefined,
): ModelAvailability {
  const group = resolveModelQuotaGroup(model);
  return {
    modelId: model.id,
    ...evaluateGroupAvailability(group, quotas, cliSettings),
  };
}

export function buildModelAvailabilityMap(
  models: readonly BenchmarkModelSpec[],
  quotas: CliQuotasResponse | null | undefined,
  cliSettings: CliSettingsResponse | null | undefined,
): ReadonlyMap<string, ModelAvailability> {
  const groupCache = new Map<ModelQuotaGroup, Omit<ModelAvailability, 'modelId'>>([
    ['codex', evaluateGroupAvailability('codex', quotas, cliSettings)],
    ['gemini', evaluateGroupAvailability('gemini', quotas, cliSettings)],
    ['claude', evaluateGroupAvailability('claude', quotas, cliSettings)],
  ]);

  const map = new Map<string, ModelAvailability>();
  for (const model of models) {
    const group = resolveModelQuotaGroup(model);
    const groupResult = groupCache.get(group) ?? evaluateGroupAvailability(group, quotas, cliSettings);
    map.set(model.id, { modelId: model.id, ...groupResult });
  }
  return map;
}

export function buildQuotaGroupSummaries(
  quotas: CliQuotasResponse | null | undefined,
  cliSettings: CliSettingsResponse | null | undefined,
): readonly QuotaGroupSummary[] {
  const groups: readonly ModelQuotaGroup[] = ['codex', 'gemini', 'claude'];
  return groups.map((group) => {
    const info = evaluateGroupAvailability(group, quotas, cliSettings);
    return {
      group,
      label: groupDisplayName(group),
      status: info.status,
      usable: info.usable,
      remainingPct: info.remainingPct,
      resetsAtSec: info.resetsAtSec,
      badgeLabel: info.badgeLabel ?? '확인 전',
      resetLabel: info.resetLabel,
    };
  });
}

export function pickReplacementUsableModel(
  models: readonly BenchmarkModelSpec[],
  availabilityMap: ReadonlyMap<string, ModelAvailability>,
  excludeIds: ReadonlySet<string>,
): BenchmarkModelSpec | null {
  const candidates = models
    .filter((model) => !excludeIds.has(model.id))
    .filter((model) => availabilityMap.get(model.id)?.usable !== false);
  if (candidates.length === 0) {
    return null;
  }
  const sorted = [...candidates].sort((left, right) => {
    const leftPct = availabilityMap.get(left.id)?.remainingPct ?? -1;
    const rightPct = availabilityMap.get(right.id)?.remainingPct ?? -1;
    return rightPct - leftPct;
  });
  return sorted[0] ?? null;
}
