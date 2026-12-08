import type {
  ClaudeQuotaBucket,
  CliQuotasResponse,
  CliSettingsResponse,
  CliToolKey,
} from '../api/types';
import type { TFunction } from 'i18next';
import { i18n, type AppLocale } from '../i18n';
import {
  isExecutionModelModeAllowed,
  type ExecutionModelMode,
} from './executionModelMode';
import type { BenchmarkModelSpec } from './modelCatalog';
import {
  findCliToolStatus,
  formatRemainingPct,
  formatResetLabel,
  resolveAntigravityPoolLimiting,
  resolveClaudeBucketsLimiting,
  resolveClaudeModelBuckets,
  resolveCodexLimitingWindow,
  type LimitingWindow,
  type QuotaWindowEvaluation,
} from './quotaWindowEvaluation';

export type ModelAvailabilityStatus =
  | 'available'
  | 'low'
  | 'exhausted'
  | 'unavailable'
  | 'unknown';

export type ModelQuotaGroup = 'codex' | 'gemini' | 'agy_claude' | 'claude';

export type QuotaSummaryGroup = 'codex' | 'antigravity' | 'claude';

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
  readonly group: QuotaSummaryGroup;
  readonly label: string;
  readonly status: ModelAvailabilityStatus;
  readonly usable: boolean;
  readonly remainingPct: number | null;
  readonly resetsAtSec: number | null;
  readonly badgeLabel: string;
  readonly resetLabel: string | null;
}

const LOW_QUOTA_THRESHOLD_PCT = 15;

/** Labels are rendered for an explicit locale so memoized results can be keyed on the UI language. */
interface AvailabilityText {
  readonly t: TFunction;
  readonly locale: AppLocale;
}

function availabilityText(locale: AppLocale): AvailabilityText {
  return { t: i18n.getFixedT(locale), locale };
}

export function resolveModelQuotaGroup(model: BenchmarkModelSpec): ModelQuotaGroup {
  if (model.provider === 'codex') {
    return 'codex';
  }
  if (model.provider === 'claude') {
    return 'claude';
  }
  const lower = model.id.trim().toLowerCase();
  if (lower.startsWith('agy/claude-') || lower.startsWith('claude-')) {
    return 'agy_claude';
  }
  return 'gemini';
}

function groupProviderKey(group: ModelQuotaGroup): CliToolKey {
  switch (group) {
    case 'codex':
      return 'codex';
    case 'claude':
      return 'claude';
    case 'gemini':
    case 'agy_claude':
      return 'agy';
  }
}

function groupDisplayName(group: ModelQuotaGroup): string {
  switch (group) {
    case 'codex':
      return 'Codex';
    case 'gemini':
      return 'Gemini';
    case 'agy_claude':
      return 'Antigravity Claude';
    case 'claude':
      return 'Claude Code';
  }
}

function providerCliDisplayName(provider: CliToolKey): string {
  switch (provider) {
    case 'codex':
      return 'Codex CLI';
    case 'agy':
      return 'Antigravity CLI';
    case 'claude':
      return 'Claude Code CLI';
  }
}

function resolveModelQuotaWindow(
  model: BenchmarkModelSpec,
  group: ModelQuotaGroup,
  quotas: CliQuotasResponse | null | undefined,
): QuotaWindowEvaluation {
  switch (group) {
    case 'codex':
      return resolveCodexLimitingWindow(quotas);
    case 'gemini':
      return resolveAntigravityPoolLimiting('gemini', quotas);
    case 'agy_claude':
      return resolveAntigravityPoolLimiting('claude_gpt_oss', quotas);
    case 'claude':
      return resolveClaudeBucketsLimiting(resolveClaudeModelBuckets(model.id), quotas);
  }
}

function evaluateModelQuotaState(
  text: AvailabilityText,
  model: BenchmarkModelSpec,
  group: ModelQuotaGroup,
  quotas: CliQuotasResponse | null | undefined,
  cliSettings: CliSettingsResponse | null | undefined,
): Omit<ModelAvailability, 'modelId'> {
  const provider = groupProviderKey(group);
  const label = groupDisplayName(group);
  const cliTool = findCliToolStatus(cliSettings, provider);

  if (cliTool !== null && !cliTool.enabled) {
    return {
      status: 'unavailable',
      usable: false,
      group,
      remainingPct: null,
      resetsAtSec: null,
      badgeLabel: text.t('availability.cliDisabled'),
      resetLabel: null,
      reasonText: text.t('availability.reasonCliDisabled', { tool: cliTool.displayName }),
    };
  }

  if (cliTool !== null && !cliTool.executableValid) {
    return {
      status: 'unavailable',
      usable: false,
      group,
      remainingPct: null,
      resetsAtSec: null,
      badgeLabel: text.t('availability.cliDisconnected'),
      resetLabel: null,
      reasonText: text.t('availability.reasonExecutable', { tool: cliTool.displayName }),
    };
  }

  if (cliTool !== null && cliTool.loginState === 'logged_out') {
    return {
      status: 'unavailable',
      usable: false,
      group,
      remainingPct: null,
      resetsAtSec: null,
      badgeLabel: text.t('availability.loginRequired'),
      resetLabel: null,
      reasonText: text.t('availability.reasonLogin', { tool: cliTool.displayName }),
    };
  }

  const { state, limiting } = resolveModelQuotaWindow(model, group, quotas);
  if (state === 'not_configured') {
    return {
      status: 'unavailable',
      usable: false,
      group,
      remainingPct: null,
      resetsAtSec: null,
      badgeLabel: text.t('availability.cliDisconnected'),
      resetLabel: null,
      reasonText: text.t('availability.reasonProviderMissing', { tool: providerCliDisplayName(provider) }),
    };
  }

  if (state === 'available' && limiting !== null) {
    const resetLabel = formatResetLabel(limiting.resetsAtSec, text.locale);
    if (limiting.remainingPct <= 0) {
      return {
        status: 'exhausted',
        usable: false,
        group,
        remainingPct: 0,
        resetsAtSec: limiting.resetsAtSec,
        badgeLabel: text.t('availability.exhausted'),
        resetLabel,
        reasonText: resetLabel !== null ? text.t('availability.reasonExhaustedWithReset', { label, reset: resetLabel }) : text.t('availability.reasonExhausted', { label }),
      };
    }

    const pctText = formatRemainingPct(limiting.remainingPct, text.locale);
    const isLow = limiting.remainingPct <= LOW_QUOTA_THRESHOLD_PCT;
    return {
      status: isLow ? 'low' : 'available',
      usable: true,
      group,
      remainingPct: limiting.remainingPct,
      resetsAtSec: limiting.resetsAtSec,
      badgeLabel: text.t('availability.remaining', { pct: pctText }),
      resetLabel,
      reasonText: isLow ? text.t('availability.reasonLow', { label, pct: pctText }) : null,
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

function modelCacheKey(model: BenchmarkModelSpec, group: ModelQuotaGroup): string {
  if (group === 'claude') {
    return `claude:${resolveClaudeModelBuckets(model.id).join(',')}`;
  }
  return group;
}

export function buildModelAvailabilityMap(
  models: readonly BenchmarkModelSpec[],
  quotas: CliQuotasResponse | null | undefined,
  cliSettings: CliSettingsResponse | null | undefined,
  locale: AppLocale,
): ReadonlyMap<string, ModelAvailability> {
  const text = availabilityText(locale);
  const bucketCache = new Map<string, Omit<ModelAvailability, 'modelId'>>();
  const map = new Map<string, ModelAvailability>();

  for (const model of models) {
    const group = resolveModelQuotaGroup(model);
    const key = modelCacheKey(model, group);
    let result = bucketCache.get(key);
    if (result === undefined) {
      result = evaluateModelQuotaState(text, model, group, quotas, cliSettings);
      bucketCache.set(key, result);
    }
    map.set(model.id, { modelId: model.id, ...result });
  }
  return map;
}

interface NamedSubPool {
  readonly name: string;
  readonly pool: LimitingWindow;
}

function makeCliSummaryUnavailable(
  text: AvailabilityText,
  group: QuotaSummaryGroup,
  label: string,
  reason: 'disabled' | 'cli' | 'login',
): QuotaGroupSummary {
  const badgeKey =
    reason === 'disabled'
      ? 'availability.cliDisabled'
      : reason === 'cli'
        ? 'availability.cliDisconnected'
        : 'availability.loginRequired';
  return {
    group,
    label,
    status: 'unavailable',
    usable: false,
    remainingPct: null,
    resetsAtSec: null,
    badgeLabel: text.t(badgeKey),
    resetLabel: null,
  };
}

function makeUnknownSummary(text: AvailabilityText, group: QuotaSummaryGroup, label: string): QuotaGroupSummary {
  return {
    group,
    label,
    status: 'unknown',
    usable: true,
    remainingPct: null,
    resetsAtSec: null,
    badgeLabel: text.t('availability.unknown'),
    resetLabel: null,
  };
}

function checkCliSummaryPreconditions(
  text: AvailabilityText,
  group: QuotaSummaryGroup,
  label: string,
  toolKey: CliToolKey,
  cliSettings: CliSettingsResponse | null | undefined,
  quotaState: string | undefined,
): QuotaGroupSummary | null {
  const cliTool = findCliToolStatus(cliSettings, toolKey);
  if (cliTool !== null && !cliTool.enabled) {
    return makeCliSummaryUnavailable(text, group, label, 'disabled');
  }
  if (cliTool !== null && !cliTool.executableValid) {
    return makeCliSummaryUnavailable(text, group, label, 'cli');
  }
  if (cliTool !== null && cliTool.loginState === 'logged_out') {
    return makeCliSummaryUnavailable(text, group, label, 'login');
  }
  if (quotaState === 'not_configured') {
    return makeCliSummaryUnavailable(text, group, label, 'cli');
  }
  return null;
}

function pickMostRestrictivePool(pools: readonly NamedSubPool[]): LimitingWindow {
  let limiting = pools[0]?.pool ?? { remainingPct: 0, resetsAtSec: null };
  for (const entry of pools) {
    if (entry.pool.remainingPct < limiting.remainingPct) {
      limiting = entry.pool;
    }
  }
  return limiting;
}

function resolveExhaustedResetSec(
  exhaustedPools: readonly NamedSubPool[],
  forcePrimaryPool?: LimitingWindow | null,
): number | null {
  if (forcePrimaryPool !== undefined && forcePrimaryPool !== null && forcePrimaryPool.resetsAtSec !== null) {
    return forcePrimaryPool.resetsAtSec;
  }
  const withReset = exhaustedPools.find((entry) => entry.pool.resetsAtSec !== null);
  return withReset?.pool.resetsAtSec ?? exhaustedPools[0]?.pool.resetsAtSec ?? null;
}

function summarizeProviderSubPools(
  text: AvailabilityText,
  group: QuotaSummaryGroup,
  label: string,
  presentPools: readonly NamedSubPool[],
  forcePrimaryPool?: LimitingWindow | null,
): QuotaGroupSummary {
  const exhaustedPools = presentPools.filter((entry) => entry.pool.remainingPct <= 0);
  const usablePools = presentPools.filter((entry) => entry.pool.remainingPct > 0);
  const primaryExhausted =
    forcePrimaryPool !== undefined && forcePrimaryPool !== null && forcePrimaryPool.remainingPct <= 0;

  if (usablePools.length === 0 || primaryExhausted) {
    const resetsAtSec = resolveExhaustedResetSec(exhaustedPools, forcePrimaryPool);
    return {
      group,
      label,
      status: 'exhausted',
      usable: false,
      remainingPct: 0,
      resetsAtSec,
      badgeLabel: text.t('availability.exhausted'),
      resetLabel: formatResetLabel(resetsAtSec, text.locale),
    };
  }

  const limitingUsable = pickMostRestrictivePool(usablePools);
  if (exhaustedPools.length > 0) {
    const activePool =
      forcePrimaryPool !== undefined && forcePrimaryPool !== null && forcePrimaryPool.remainingPct > 0
        ? forcePrimaryPool
        : limitingUsable;
    const exhaustedName = exhaustedPools[0]?.name ?? text.t('availability.poolSome');
    return {
      group,
      label,
      status: 'low',
      usable: true,
      remainingPct: activePool.remainingPct,
      resetsAtSec: activePool.resetsAtSec,
      badgeLabel: text.t('availability.remainingPartial', { pct: formatRemainingPct(activePool.remainingPct, text.locale), pool: exhaustedName }),
      resetLabel: formatResetLabel(activePool.resetsAtSec, text.locale),
    };
  }

  return {
    group,
    label,
    status: limitingUsable.remainingPct <= 10 ? 'low' : 'available',
    usable: true,
    remainingPct: limitingUsable.remainingPct,
    resetsAtSec: limitingUsable.resetsAtSec,
    badgeLabel: text.t('availability.remaining', { pct: formatRemainingPct(limitingUsable.remainingPct, text.locale) }),
    resetLabel: formatResetLabel(limitingUsable.resetsAtSec, text.locale),
  };
}

function buildCodexQuotaSummary(
  text: AvailabilityText,
  quotas: CliQuotasResponse | null | undefined,
  cliSettings: CliSettingsResponse | null | undefined,
): QuotaGroupSummary {
  const blocked = checkCliSummaryPreconditions(
    text,
    'codex',
    'Codex',
    'codex',
    cliSettings,
    quotas?.codexState,
  );
  if (blocked !== null) {
    return blocked;
  }
  const evalResult = resolveCodexLimitingWindow(quotas);
  if (evalResult.state !== 'available' || evalResult.limiting === null) {
    return makeUnknownSummary(text, 'codex', 'Codex');
  }
  const { remainingPct, resetsAtSec } = evalResult.limiting;
  const resetLabel = formatResetLabel(resetsAtSec, text.locale);
  if (remainingPct <= 0) {
    return {
      group: 'codex',
      label: 'Codex',
      status: 'exhausted',
      usable: false,
      remainingPct: 0,
      resetsAtSec,
      badgeLabel: text.t('availability.exhausted'),
      resetLabel,
    };
  }
  return {
    group: 'codex',
    label: 'Codex',
    status: remainingPct <= LOW_QUOTA_THRESHOLD_PCT ? 'low' : 'available',
    usable: true,
    remainingPct,
    resetsAtSec,
    badgeLabel: text.t('availability.remaining', { pct: formatRemainingPct(remainingPct, text.locale) }),
    resetLabel,
  };
}

function buildAntigravityQuotaSummary(
  text: AvailabilityText,
  quotas: CliQuotasResponse | null | undefined,
  cliSettings: CliSettingsResponse | null | undefined,
): QuotaGroupSummary {
  const blocked = checkCliSummaryPreconditions(
    text,
    'antigravity',
    'Antigravity',
    'agy',
    cliSettings,
    quotas?.antigravity?.state,
  );
  if (blocked !== null) {
    return blocked;
  }
  const geminiInfo = resolveAntigravityPoolLimiting('gemini', quotas);
  const claudeInfo = resolveAntigravityPoolLimiting('claude_gpt_oss', quotas);
  const presentPools: NamedSubPool[] = [];
  if (geminiInfo.state === 'available' && geminiInfo.limiting !== null) {
    presentPools.push({ name: 'Gemini', pool: geminiInfo.limiting });
  }
  if (claudeInfo.state === 'available' && claudeInfo.limiting !== null) {
    presentPools.push({ name: 'Claude', pool: claudeInfo.limiting });
  }
  if (presentPools.length === 0) {
    return makeUnknownSummary(text, 'antigravity', 'Antigravity');
  }
  return summarizeProviderSubPools(text, 'antigravity', 'Antigravity', presentPools);
}

const CLAUDE_SPECIALTY_BUCKETS: readonly { readonly bucket: ClaudeQuotaBucket; readonly name: string }[] = [
  { bucket: 'fable', name: 'Fable' },
  { bucket: 'sonnet', name: 'Sonnet' },
  { bucket: 'opus', name: 'Opus' },
];

function buildClaudeQuotaSummary(
  text: AvailabilityText,
  quotas: CliQuotasResponse | null | undefined,
  cliSettings: CliSettingsResponse | null | undefined,
): QuotaGroupSummary {
  const blocked = checkCliSummaryPreconditions(
    text,
    'claude',
    'Claude',
    'claude',
    cliSettings,
    quotas?.claude?.state,
  );
  if (blocked !== null) {
    return blocked;
  }
  const allModelsInfo = resolveClaudeBucketsLimiting(['all_models'], quotas);
  const presentPools: NamedSubPool[] = [];
  const primaryPool = allModelsInfo.state === 'available' ? allModelsInfo.limiting : null;
  if (primaryPool !== null) {
    presentPools.push({ name: text.t('availability.poolAll'), pool: primaryPool });
  }
  for (const specialty of CLAUDE_SPECIALTY_BUCKETS) {
    const specInfo = resolveClaudeBucketsLimiting([specialty.bucket], quotas);
    if (specInfo.state === 'available' && specInfo.limiting !== null) {
      presentPools.push({ name: specialty.name, pool: specInfo.limiting });
    }
  }
  if (presentPools.length === 0) {
    return makeUnknownSummary(text, 'claude', 'Claude');
  }
  return summarizeProviderSubPools(text, 'claude', 'Claude', presentPools, primaryPool);
}

export function buildQuotaGroupSummaries(
  quotas: CliQuotasResponse | null | undefined,
  cliSettings: CliSettingsResponse | null | undefined,
  locale: AppLocale,
): readonly QuotaGroupSummary[] {
  const text = availabilityText(locale);
  return [
    buildCodexQuotaSummary(text, quotas, cliSettings),
    buildAntigravityQuotaSummary(text, quotas, cliSettings),
    buildClaudeQuotaSummary(text, quotas, cliSettings),
  ];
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

export function collectDisabledCliProviders(
  cliSettings: CliSettingsResponse | null | undefined,
): ReadonlySet<CliToolKey> {
  if (cliSettings === null || cliSettings === undefined) {
    return new Set();
  }
  const disabled = new Set<CliToolKey>();
  for (const tool of cliSettings.tools) {
    if (!tool.enabled) {
      disabled.add(tool.tool);
    }
  }
  return disabled;
}

export function collectUnavailableModelIds(
  models: readonly BenchmarkModelSpec[],
  availabilityMap: ReadonlyMap<string, ModelAvailability> | null | undefined,
): readonly string[] {
  if (availabilityMap === null || availabilityMap === undefined || availabilityMap.size === 0) {
    return [];
  }
  return models
    .filter((model) => availabilityMap.get(model.id)?.usable === false)
    .map((model) => model.id);
}

const ALL_EXECUTION_MODEL_MODES: readonly ExecutionModelMode[] = ['gpt', 'gemini', 'claude', 'mixed'];

export function collectUnavailableExecutionModelModes(
  models: readonly BenchmarkModelSpec[],
  availabilityMap: ReadonlyMap<string, ModelAvailability> | null | undefined,
): ReadonlySet<ExecutionModelMode> {
  if (
    models.length === 0 ||
    availabilityMap === null ||
    availabilityMap === undefined ||
    availabilityMap.size === 0
  ) {
    return new Set();
  }
  const unavailable = new Set<ExecutionModelMode>();
  for (const mode of ALL_EXECUTION_MODEL_MODES) {
    const modeModels = models.filter((model) => isExecutionModelModeAllowed(mode, model.id));
    if (
      modeModels.length > 0 &&
      modeModels.every((model) => availabilityMap.get(model.id)?.usable === false)
    ) {
      unavailable.add(mode);
    }
  }
  return unavailable;
}
