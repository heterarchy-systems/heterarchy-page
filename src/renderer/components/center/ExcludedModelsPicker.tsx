import { useMemo, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useModelCatalog,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import {
  AntigravityBadgeIcon,
  CheckIcon,
  ClaudeBadgeIcon,
  CloseIcon,
  CodexBadgeIcon,
} from '../icons/MonolineIcons';
import { isModelExcluded } from './orchestrationPromptBuilders';

export type ExcludedModelsPickerVariant = 'compact' | 'detailed' | 'cards';

export interface ExcludedModelsPickerProps {
  readonly excludedModelIds: readonly string[];
  readonly lockedExcludedModelIds?: readonly string[] | undefined;
  readonly onToggleModel: (model: BenchmarkModelSpec) => void;
  readonly onToggleProvider?:
    | ((
        provider: ModelProviderFamilyTab,
        nextExclude: boolean,
        models: readonly BenchmarkModelSpec[],
      ) => void)
    | undefined;
  readonly chipTestIdPrefix: string;
  readonly groupTestIdPrefix: string;
  readonly disabled?: boolean | undefined;
  readonly variant?: ExcludedModelsPickerVariant | undefined;
  readonly surfaceTone?: 'card' | 'sidebar' | undefined;
}

interface ProviderGroupDefinition {
  readonly provider: ModelProviderFamilyTab;
  readonly label: string;
  readonly models: readonly BenchmarkModelSpec[];
}

const PROVIDER_GROUP_META: readonly {
  readonly provider: ModelProviderFamilyTab;
  readonly label: string;
}[] = [
  { provider: 'codex', label: 'Codex' },
  { provider: 'agy', label: 'AGY' },
  { provider: 'claude', label: 'Claude Code' },
];

function ProviderBadge({ provider }: { readonly provider: ModelProviderFamilyTab }): ReactElement {
  if (provider === 'codex') {
    return <CodexBadgeIcon className="w-3.5 h-3.5 text-[var(--foreground)] shrink-0" />;
  }
  if (provider === 'claude') {
    return <ClaudeBadgeIcon className="w-3.5 h-3.5 text-[var(--foreground)] shrink-0" />;
  }
  return <AntigravityBadgeIcon className="w-3.5 h-3.5 text-[var(--foreground)] shrink-0" />;
}

function ExcludedModelItemButton({
  model,
  excluded,
  locked,
  disabled,
  variant,
  idleChipSurface,
  chipTestIdPrefix,
  onToggleModel,
}: {
  readonly model: BenchmarkModelSpec;
  readonly excluded: boolean;
  readonly locked: boolean;
  readonly disabled: boolean;
  readonly variant: ExcludedModelsPickerVariant;
  readonly idleChipSurface: string;
  readonly chipTestIdPrefix: string;
  readonly onToggleModel: (model: BenchmarkModelSpec) => void;
}): ReactElement {
  const { t } = useTranslation();
  const isDisabled = disabled || locked;
  const ariaLabel = t('discussionSetup.excludedModels.excludeAria', { model: model.displayName });
  const title = `${model.displayName} · ${model.strengthLabel}`;

  if (variant === 'cards') {
    return (
      <button
        type="button"
        data-testid={`${chipTestIdPrefix}${model.id}`}
        aria-pressed={excluded}
        aria-label={ariaLabel}
        disabled={isDisabled}
        title={title}
        onClick={() => {
          onToggleModel(model);
        }}
        className={
          excluded
            ? 'flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border border-[var(--error)]/40 bg-[var(--error-soft)] text-left transition-colors duration-150 disabled:opacity-50'
            : `flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border border-[var(--card-border)] ${idleChipSurface} text-left transition-colors duration-150 disabled:opacity-50`
        }
      >
        <div className="min-w-0">
          <div
            className={
              excluded
                ? 'text-xs font-semibold text-[var(--error)] line-through truncate'
                : 'text-xs font-semibold text-[var(--foreground)] truncate'
            }
          >
            {model.displayName}
          </div>
          <div className="font-mono text-[11px] text-[var(--muted-foreground)] truncate">
            {model.strengthLabel}
          </div>
        </div>
        <span
          className={
            excluded
              ? 'px-2 py-0.5 rounded-full bg-[var(--error)] text-[var(--background)] text-[11px] font-semibold shrink-0'
              : 'px-2 py-0.5 rounded-full bg-[var(--success-soft)] text-[var(--success)] text-[11px] font-medium shrink-0'
          }
        >
          {t(excluded ? 'discussionSetup.excludedModels.excluded' : 'discussionSetup.excludedModels.allowed')}
        </span>
      </button>
    );
  }

  if (variant === 'detailed') {
    return (
      <button
        type="button"
        data-testid={`${chipTestIdPrefix}${model.id}`}
        aria-pressed={excluded}
        aria-label={ariaLabel}
        disabled={isDisabled}
        title={title}
        onClick={() => {
          onToggleModel(model);
        }}
        className={
          excluded
            ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-[var(--error)]/40 bg-[var(--error-soft)] text-[var(--error)] font-mono text-[11px] font-semibold line-through transition-colors duration-150 disabled:opacity-50'
            : `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-[var(--card-border)] ${idleChipSurface} text-[var(--foreground)] font-mono text-[11px] font-medium transition-colors duration-150 disabled:opacity-50`
        }
      >
        {excluded ? (
          <CloseIcon className="w-3 h-3 shrink-0" />
        ) : (
          <CheckIcon className="w-3 h-3 text-[var(--success)] shrink-0" />
        )}
        <span>{model.displayName}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid={`${chipTestIdPrefix}${model.id}`}
      aria-pressed={excluded}
      aria-label={ariaLabel}
      disabled={isDisabled}
      title={title}
      onClick={() => {
        onToggleModel(model);
      }}
      className={
        excluded
          ? 'px-2 py-0.5 rounded-lg border border-[var(--error)]/40 bg-[var(--error-soft)] font-mono text-[11px] font-semibold text-[var(--error)] line-through transition-colors duration-150 disabled:opacity-50'
          : `px-2 py-0.5 rounded-lg border border-[var(--card-border)] ${idleChipSurface} font-mono text-[11px] text-[var(--foreground)] transition-colors duration-150 disabled:opacity-50`
      }
    >
      {model.displayName}
    </button>
  );
}

function ProviderExclusionGroupCard({
  group,
  excludedModelIds,
  lockedExcludedModelIds,
  totalAllowedCount,
  disabled,
  variant,
  groupContainerClass,
  idleChipSurface,
  chipTestIdPrefix,
  groupTestIdPrefix,
  onToggleModel,
  onToggleProvider,
}: {
  readonly group: ProviderGroupDefinition;
  readonly excludedModelIds: readonly string[];
  readonly lockedExcludedModelIds: readonly string[] | undefined;
  readonly totalAllowedCount: number;
  readonly disabled: boolean;
  readonly variant: ExcludedModelsPickerVariant;
  readonly groupContainerClass: string;
  readonly idleChipSurface: string;
  readonly chipTestIdPrefix: string;
  readonly groupTestIdPrefix: string;
  readonly onToggleModel: (model: BenchmarkModelSpec) => void;
  readonly onToggleProvider: ExcludedModelsPickerProps['onToggleProvider'];
}): ReactElement {
  const { t } = useTranslation();
  const unlockedModels = group.models.filter(
    (model) => !isModelExcluded(model.id, lockedExcludedModelIds),
  );
  const allLocked = group.models.length > 0 && unlockedModels.length === 0;
  const excludedCount = group.models.filter((model) =>
    isModelExcluded(model.id, excludedModelIds),
  ).length;
  const allowedCount = group.models.length - excludedCount;
  const unlockedAllowedCount = unlockedModels.filter(
    (model) => !isModelExcluded(model.id, excludedModelIds),
  ).length;
  const checked = !allLocked && unlockedAllowedCount > 0;
  const indeterminate =
    !allLocked && unlockedAllowedCount > 0 && unlockedAllowedCount < unlockedModels.length;
  const wouldLeaveZeroAllowed =
    unlockedAllowedCount > 0 && totalAllowedCount - unlockedAllowedCount <= 0;
  const checkboxDisabled = disabled || allLocked || (checked && wouldLeaveZeroAllowed);
  const checkboxTitle = allLocked
    ? t('discussionSetup.excludedModels.providerDisabledTitle', { provider: group.label })
    : checked && wouldLeaveZeroAllowed
      ? t('discussionSetup.excludedModels.minOneProviderGuard')
      : t(
          checked
            ? 'discussionSetup.excludedModels.excludeProviderTitle'
            : 'discussionSetup.excludedModels.includeProviderTitle',
          { provider: group.label },
        );

  const handleProviderCheckboxToggle = (): void => {
    if (checkboxDisabled) return;
    const nextExclude = checked;
    if (onToggleProvider !== undefined) {
      onToggleProvider(group.provider, nextExclude, unlockedModels);
      return;
    }
    for (const model of unlockedModels) {
      const currentlyExcluded = isModelExcluded(model.id, excludedModelIds);
      if (nextExclude !== currentlyExcluded) {
        onToggleModel(model);
      }
    }
  };

  return (
    <div
      data-testid={`${groupTestIdPrefix}-${group.provider}`}
      className={allLocked ? `${groupContainerClass} opacity-70` : groupContainerClass}
    >
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--card-border)]">
        <label
          title={checkboxTitle}
          className={`inline-flex items-center gap-1.5 min-w-0 select-none ${
            checkboxDisabled ? 'cursor-not-allowed' : 'cursor-pointer'
          }`}
        >
          <input
            ref={(element) => {
              if (element !== null) {
                element.indeterminate = indeterminate;
              }
            }}
            type="checkbox"
            data-testid={`${groupTestIdPrefix}-provider-checkbox-${group.provider}`}
            checked={checked}
            aria-checked={indeterminate ? 'mixed' : checked}
            aria-label={t('discussionSetup.excludedModels.providerCheckboxAria', {
              provider: group.label,
            })}
            disabled={checkboxDisabled}
            title={checkboxTitle}
            onChange={handleProviderCheckboxToggle}
            className="accent-[var(--foreground)] shrink-0 cursor-pointer disabled:cursor-not-allowed"
          />
          <ProviderBadge provider={group.provider} />
          <span className="font-mono text-[11px] font-semibold text-[var(--foreground)] truncate">
            {group.label}
          </span>
        </label>

        <div className="inline-flex items-center gap-1.5 text-[11px] tabular-nums shrink-0">
          {allLocked ? (
            <span
              data-testid={`${groupTestIdPrefix}-provider-disabled-${group.provider}`}
              className="px-1.5 py-0.5 rounded-lg bg-[var(--secondary)] text-[var(--muted-foreground)] font-semibold"
            >
              {t('discussionSetup.excludedModels.providerDisabledBadge')}
            </span>
          ) : (
            <>
              <span className="text-[var(--muted-foreground)]">
                {t('discussionSetup.excludedModels.allowedCount', {
                  allowed: String(allowedCount),
                  total: String(group.models.length),
                })}
              </span>
              {excludedCount > 0 ? (
                <span className="px-1.5 py-0.5 rounded-lg bg-[var(--error-soft)] text-[var(--error)] font-semibold">
                  {t('discussionSetup.excludedModels.excludedCount', {
                    excluded: String(excludedCount),
                  })}
                </span>
              ) : null}
            </>
          )}
        </div>
      </div>

      <div className={variant === 'cards' ? 'grid grid-cols-1 sm:grid-cols-2 gap-1.5' : 'flex flex-wrap gap-1.5'}>
        {group.models.map((model) => (
          <ExcludedModelItemButton
            key={model.id}
            model={model}
            excluded={isModelExcluded(model.id, excludedModelIds)}
            locked={isModelExcluded(model.id, lockedExcludedModelIds)}
            disabled={disabled}
            variant={variant}
            idleChipSurface={idleChipSurface}
            chipTestIdPrefix={chipTestIdPrefix}
            onToggleModel={onToggleModel}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Provider-separated (Codex / AGY / Claude Code) excluded-model selector shared across
 * FloatingComposer, DAG Studio, CEO Onboarding Wizard, and CEO Operations Dashboard.
 */
export function ExcludedModelsPicker({
  excludedModelIds,
  lockedExcludedModelIds,
  onToggleModel,
  onToggleProvider,
  chipTestIdPrefix,
  groupTestIdPrefix,
  disabled = false,
  variant = 'compact',
  surfaceTone = 'sidebar',
}: ExcludedModelsPickerProps): ReactElement {
  const modelCatalog = useModelCatalog();
  const providerGroups: readonly ProviderGroupDefinition[] = useMemo(
    () =>
      PROVIDER_GROUP_META.map((meta) => ({
        ...meta,
        models: modelCatalog.models.filter((model) => model.provider === meta.provider),
      })),
    [modelCatalog.models],
  );
  const totalAllowedCount = useMemo(
    () =>
      modelCatalog.models.filter((model) => !isModelExcluded(model.id, excludedModelIds)).length,
    [modelCatalog.models, excludedModelIds],
  );
  const groupContainerClass =
    surfaceTone === 'card'
      ? 'rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-2.5 space-y-2'
      : 'rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-2.5 space-y-2';

  const idleChipSurface =
    surfaceTone === 'card'
      ? 'bg-[var(--sidebar)] hover:bg-[var(--secondary)]'
      : 'bg-[var(--card)] hover:bg-[var(--secondary)]';

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
      {providerGroups.map((group) => (
        <ProviderExclusionGroupCard
          key={group.provider}
          group={group}
          excludedModelIds={excludedModelIds}
          lockedExcludedModelIds={lockedExcludedModelIds}
          totalAllowedCount={totalAllowedCount}
          disabled={disabled}
          variant={variant}
          groupContainerClass={groupContainerClass}
          idleChipSurface={idleChipSurface}
          chipTestIdPrefix={chipTestIdPrefix}
          groupTestIdPrefix={groupTestIdPrefix}
          onToggleModel={onToggleModel}
          onToggleProvider={onToggleProvider}
        />
      ))}
    </div>
  );
}
