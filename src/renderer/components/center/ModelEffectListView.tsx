import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModelAvailability } from '../../config/modelAvailability';
import type { BenchmarkModelSpec, ModelProviderFamilyTab } from '../../config/modelCatalog';
import { CheckIcon } from '../icons/MonolineIcons';

const MODEL_PROVIDER_TABS: readonly {
  readonly id: ModelProviderFamilyTab;
  readonly label: string;
}[] = [
  { id: 'codex', label: 'Codex' },
  { id: 'agy', label: 'AGY' },
  { id: 'claude', label: 'Claude' },
];

const PROVIDER_TAB_DISPLAY_NAMES: Readonly<Record<ModelProviderFamilyTab, string>> = {
  codex: 'Codex',
  agy: 'AGY',
  claude: 'Claude Code',
};

function resolveTabButtonClass(isTabActive: boolean, tabAllBlocked: boolean): string {
  if (isTabActive) {
    return 'px-2.5 py-0.5 rounded-lg bg-[var(--foreground)] text-[var(--background)] text-[11px] font-semibold transition-colors duration-150';
  }
  if (tabAllBlocked) {
    return 'px-2.5 py-0.5 rounded-lg text-[var(--muted-foreground)]/60 line-through hover:text-[var(--foreground)] text-[11px] font-medium transition-colors duration-150';
  }
  return 'px-2.5 py-0.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-[11px] font-medium transition-colors duration-150';
}

function ProviderTabToggle({
  allowedModels,
  modelAvailability,
  providerTab,
  tid,
  onSelectProviderTab,
}: {
  readonly allowedModels: readonly BenchmarkModelSpec[];
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly providerTab: ModelProviderFamilyTab;
  readonly tid: (base: string) => string;
  readonly onSelectProviderTab: (tab: ModelProviderFamilyTab) => void;
}): ReactElement {
  return (
    <div
      data-testid={tid('model-provider-toggle')}
      className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)]"
    >
      {MODEL_PROVIDER_TABS.map((tab) => {
        const isTabActive = providerTab === tab.id;
        const tabModels = allowedModels.filter((m) => m.provider === tab.id);
        const tabAllBlocked =
          tabModels.length > 0 &&
          tabModels.every((m) => modelAvailability?.get(m.id)?.usable === false);
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              onSelectProviderTab(tab.id);
            }}
            className={resolveTabButtonClass(isTabActive, tabAllBlocked)}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

function UsableModelRow({
  model,
  isCurrent,
  availability,
  onSelect,
}: {
  readonly model: BenchmarkModelSpec;
  readonly isCurrent: boolean;
  readonly availability: ModelAvailability | undefined;
  readonly onSelect: (model: BenchmarkModelSpec) => void;
}): ReactElement {
  const badgeLabel = availability?.badgeLabel ?? null;
  const isLow = availability?.status === 'low';
  const badgeClass = isLow
    ? 'border-[var(--warning)]/30 bg-[var(--warning-soft)] font-semibold text-[var(--warning)]'
    : 'border-[var(--success)]/25 bg-[var(--success-soft)] font-medium text-[var(--success)]';
  const dotClass = isLow ? 'bg-[var(--warning)]' : 'bg-[var(--success)]';
  const rowClass = isCurrent
    ? 'w-full px-2.5 py-2 rounded-xl bg-[var(--secondary)] flex items-center justify-between gap-2 text-xs font-semibold text-[var(--foreground)] transition-colors duration-150'
    : 'w-full px-2.5 py-2 rounded-xl hover:bg-[var(--secondary)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--foreground)] transition-colors duration-150';

  return (
    <button
      type="button"
      title={availability?.reasonText ?? model.strengthLabel}
      onClick={() => {
        onSelect(model);
      }}
      className={rowClass}
    >
      <span className="truncate">{model.displayName}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        {availability !== undefined && badgeLabel !== null ? (
          <span
            data-availability={availability.status}
            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] tabular-nums ${badgeClass}`}
          >
            <span className={`size-1.5 rounded-full ${dotClass}`} />
            <span>{badgeLabel}</span>
          </span>
        ) : null}
        {isCurrent ? (
          <CheckIcon className="w-3.5 h-3.5 text-[var(--foreground)] shrink-0" />
        ) : null}
      </span>
    </button>
  );
}

function BlockedModelRow({
  model,
  availability,
}: {
  readonly model: BenchmarkModelSpec;
  readonly availability: ModelAvailability | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const resetLabel = availability?.resetLabel ?? null;
  const badgeLabel = availability?.badgeLabel ?? t('discussionSetup.modelEffect.unavailable');
  return (
    <button
      type="button"
      disabled={true}
      title={availability?.reasonText ?? t('discussionSetup.modelEffect.unavailableTitle')}
      className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-medium text-[var(--muted-foreground)] opacity-65 cursor-not-allowed"
    >
      <span className="min-w-0 truncate">
        <span className="block truncate">{model.displayName}</span>
        {resetLabel !== null ? (
          <span className="block truncate text-[11px] tabular-nums">{resetLabel}</span>
        ) : null}
      </span>
      <span
        data-availability={availability?.status ?? 'unavailable'}
        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--error)]/30 bg-[var(--error-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--error)]"
      >
        <span className="size-1.5 rounded-full bg-[var(--error)]" />
        <span>{badgeLabel}</span>
      </span>
    </button>
  );
}

export interface ModelEffectListViewProps {
  readonly activeModelId: string;
  readonly allowedModels: readonly BenchmarkModelSpec[];
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly providerTab: ModelProviderFamilyTab;
  readonly tid: (base: string) => string;
  readonly onSelectProviderTab: (tab: ModelProviderFamilyTab) => void;
  readonly onSelectModel: (model: BenchmarkModelSpec) => void;
}

export function ModelEffectListView({
  activeModelId,
  allowedModels,
  modelAvailability,
  providerTab,
  tid,
  onSelectProviderTab,
  onSelectModel,
}: ModelEffectListViewProps): ReactElement {
  const { t } = useTranslation();
  const providerModels = allowedModels.filter((m) => m.provider === providerTab);
  const usableProviderModels = providerModels.filter(
    (m) => modelAvailability?.get(m.id)?.usable !== false,
  );
  const blockedProviderModels = providerModels.filter(
    (m) => modelAvailability?.get(m.id)?.usable === false,
  );
  const showAvailableHeading = blockedProviderModels.length > 0 && usableProviderModels.length > 0;

  return (
    <div className="space-y-2.5" data-testid={tid('model-picker-list-view')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--muted-foreground)]">
          {t('discussionSetup.modelEffect.selectModel')}
        </span>
        <ProviderTabToggle
          allowedModels={allowedModels}
          modelAvailability={modelAvailability}
          providerTab={providerTab}
          tid={tid}
          onSelectProviderTab={onSelectProviderTab}
        />
      </div>

      <div className="space-y-0.5 pb-1 border-b border-[var(--card-border)]">
        <div className="text-xs font-semibold text-[var(--foreground)]">
          {t('discussionSetup.modelEffect.defaultSet')}
        </div>
        <div className="text-[11px] text-[var(--muted-foreground)]">
          {t('discussionSetup.modelEffect.recommendedSet', {
            provider: PROVIDER_TAB_DISPLAY_NAMES[providerTab],
          })}
        </div>
      </div>

      <div className="max-h-60 overflow-y-auto codex-scroll space-y-0.5 pr-0.5">
        {showAvailableHeading ? (
          <div className="px-2 pt-0.5 pb-1 text-[10px] font-semibold text-[var(--success)]">
            {t('discussionSetup.modelEffect.available')}
          </div>
        ) : null}

        {usableProviderModels.map((m) => (
          <UsableModelRow
            key={m.id}
            model={m}
            isCurrent={m.id === activeModelId}
            availability={modelAvailability?.get(m.id)}
            onSelect={onSelectModel}
          />
        ))}

        {blockedProviderModels.length > 0 ? (
          <div
            data-testid={tid('model-picker-unavailable-section')}
            className="mt-1.5 border-t border-[var(--card-border)] pt-1.5 space-y-0.5"
          >
            <div className="px-2 py-0.5 text-[10px] font-semibold text-[var(--error)]">
              {t('discussionSetup.modelEffect.unavailableSection')}
            </div>
            {blockedProviderModels.map((m) => (
              <BlockedModelRow
                key={m.id}
                model={m}
                availability={modelAvailability?.get(m.id)}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
