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

/**
 * Provider-separated (Codex / AGY / Claude Code) excluded-model selector shared across
 * FloatingComposer, DAG Studio, Swarm Studio, CEO Onboarding Wizard, and CEO Operations Dashboard.
 */
export function ExcludedModelsPicker({
  excludedModelIds,
  lockedExcludedModelIds,
  onToggleModel,
  chipTestIdPrefix,
  groupTestIdPrefix,
  disabled = false,
  variant = 'compact',
  surfaceTone = 'sidebar',
}: ExcludedModelsPickerProps): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const providerGroups: readonly ProviderGroupDefinition[] = useMemo(
    () =>
      PROVIDER_GROUP_META.map((meta) => ({
        ...meta,
        models: modelCatalog.models.filter((model) => model.provider === meta.provider),
      })),
    [modelCatalog.models],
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
      {providerGroups.map((group) => {
        const excludedCount = group.models.filter((model) =>
          isModelExcluded(model.id, excludedModelIds),
        ).length;
        const allowedCount = group.models.length - excludedCount;

        return (
          <div
            key={group.provider}
            data-testid={`${groupTestIdPrefix}-${group.provider}`}
            className={groupContainerClass}
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--card-border)]">
              <div className="inline-flex items-center gap-1.5 min-w-0">
                {group.provider === 'codex' ? (
                  <CodexBadgeIcon className="w-3.5 h-3.5 text-[var(--foreground)] shrink-0" />
                ) : group.provider === 'claude' ? (
                  <ClaudeBadgeIcon className="w-3.5 h-3.5 text-[var(--foreground)] shrink-0" />
                ) : (
                  <AntigravityBadgeIcon className="w-3.5 h-3.5 text-[var(--foreground)] shrink-0" />
                )}
                <span className="font-mono text-[11px] font-semibold text-[var(--foreground)]">
                  {group.label}
                </span>
              </div>

              <div className="inline-flex items-center gap-1.5 text-[11px] tabular-nums shrink-0">
                <span className="text-[var(--muted-foreground)]">
                  {t('discussionSetup.excludedModels.allowedCount', { allowed: String(allowedCount), total: String(group.models.length) })}
                </span>
                {excludedCount > 0 ? (
                  <span className="px-1.5 py-0.5 rounded-lg bg-[var(--error-soft)] text-[var(--error)] font-semibold">
                    {t('discussionSetup.excludedModels.excludedCount', { excluded: String(excludedCount) })}
                  </span>
                ) : null}
              </div>
            </div>

            {variant === 'cards' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {group.models.map((model) => {
                  const excluded = isModelExcluded(model.id, excludedModelIds);
                  return (
                    <button
                      key={model.id}
                      type="button"
                      data-testid={`${chipTestIdPrefix}${model.id}`}
                      aria-pressed={excluded}
                      aria-label={t('discussionSetup.excludedModels.excludeAria', { model: model.displayName })}
                      disabled={disabled || isModelExcluded(model.id, lockedExcludedModelIds)}
                      title={`${model.displayName} · ${model.strengthLabel}`}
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
                })}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {group.models.map((model) => {
                  const excluded = isModelExcluded(model.id, excludedModelIds);
                  if (variant === 'detailed') {
                    return (
                      <button
                        key={model.id}
                        type="button"
                        data-testid={`${chipTestIdPrefix}${model.id}`}
                        aria-pressed={excluded}
                        aria-label={t('discussionSetup.excludedModels.excludeAria', { model: model.displayName })}
                        disabled={disabled || isModelExcluded(model.id, lockedExcludedModelIds)}
                        title={`${model.displayName} · ${model.strengthLabel}`}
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
                      key={model.id}
                      type="button"
                      data-testid={`${chipTestIdPrefix}${model.id}`}
                      aria-pressed={excluded}
                      aria-label={t('discussionSetup.excludedModels.excludeAria', { model: model.displayName })}
                      disabled={disabled || isModelExcluded(model.id, lockedExcludedModelIds)}
                      title={`${model.displayName} · ${model.strengthLabel}`}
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
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
