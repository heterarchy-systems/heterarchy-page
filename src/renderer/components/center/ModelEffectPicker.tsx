import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import { CheckIcon, ChevronDownIcon, ChevronRightIcon } from '../icons/MonolineIcons';
import {
  ClaudeMaxSolarIcon,
  EffectLeadingIcon,
  EffectSliderFillOverlay,
  EffectStatusBanner,
  ElectricBoltIcon,
  ExtraQuantumResonanceIcon,
  UltraHyperReasoningIcon,
  type ElectricBoltIconProps,
} from './ModelEffectVisuals';
import {
  resolveEffectChipClass,
  resolveEffectPopoverBorderClass,
  resolveMaxEffectVariant,
} from './modelEffectStyles';

export {
  ClaudeMaxSolarIcon,
  ElectricBoltIcon,
  ExtraQuantumResonanceIcon,
  UltraHyperReasoningIcon,
};
export type { ElectricBoltIconProps };

function ResetEffectIcon({ className = 'w-4 h-4' }: { readonly className?: string }): ReactElement {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      className={className}
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.25 6.5A5 5 0 1 1 4.1 11.2" />
      <path d="M3 3.5v3.25h3.25" />
    </svg>
  );
}

export type ModelEffectPickerSize = 'md' | 'lg';
export type ModelEffectPopoverPlacement = 'top-right' | 'bottom-right' | 'bottom-left';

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

export interface ModelEffectPickerProps {
  readonly activeModel: BenchmarkModelSpec;
  readonly activeEffect: string;
  readonly allowedModels: readonly BenchmarkModelSpec[];
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly allowFastMode?: boolean | undefined;
  readonly fastMode?: boolean | undefined;
  readonly sparkBurstKey?: number | undefined;
  readonly onToggleFastMode?: (() => void) | undefined;
  readonly onSelectModel: (model: BenchmarkModelSpec) => void;
  readonly onRequestEffectChange: (effect: string) => void;
  readonly onResetEffect: () => void;
  readonly onProviderTabChange?: ((tab: ModelProviderFamilyTab) => void) | undefined;
  readonly onPopoverClose?: (() => void) | undefined;
  readonly suspendOutsideDismiss?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly size?: ModelEffectPickerSize | undefined;
  readonly popoverPlacement?: ModelEffectPopoverPlacement | undefined;
  readonly testIdPrefix?: string | undefined;
  readonly triggerAriaLabel?: string | undefined;
}

/**
 * Reusable Model & Native Effect Pill + Popover (Codex / AGY tabs + continuous effect slider).
 * Supports `size="lg"` and `allowFastMode={false}` for DAG Coordinator selection.
 */
export function ModelEffectPicker({
  activeModel,
  activeEffect,
  allowedModels,
  modelAvailability,
  allowFastMode = true,
  fastMode = false,
  sparkBurstKey = 0,
  onToggleFastMode,
  onSelectModel,
  onRequestEffectChange,
  onResetEffect,
  onProviderTabChange,
  onPopoverClose,
  suspendOutsideDismiss = false,
  disabled = false,
  size = 'md',
  popoverPlacement = 'top-right',
  testIdPrefix = '',
  triggerAriaLabel,
}: ModelEffectPickerProps): ReactElement {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popoverMode, setPopoverMode] = useState<'effect' | 'models'>('effect');
  const [providerTab, setProviderTab] = useState<ModelProviderFamilyTab>(activeModel.provider);

  const tid = (base: string): string => `${testIdPrefix}${base}`;
  const isUltraActive = activeEffect === 'ultra';
  const isExtraActive = activeEffect === 'extra';
  const maxVariant = resolveMaxEffectVariant(activeEffect, activeModel.provider);
  const maxAttr = maxVariant ?? 'false';
  const showFastMode = allowFastMode && activeModel.supportsFastMode;
  const effectiveFastMode = showFastMode && fastMode;

  const activeEffectIndex = Math.max(0, activeModel.effects.indexOf(activeEffect));
  const effectStepCount = activeModel.effects.length;
  const sliderPositionExpr =
    effectStepCount > 1
      ? `calc(18px + (100% - 36px) * ${String(activeEffectIndex)} / ${String(effectStepCount - 1)})`
      : '50%';
  const sliderFillWidthExpr =
    effectStepCount > 1
      ? `calc(36px + (100% - 36px) * ${String(activeEffectIndex)} / ${String(effectStepCount - 1)})`
      : '100%';
  const providerModels = allowedModels.filter((m) => m.provider === providerTab);
  const usableProviderModels = providerModels.filter(
    (m) => modelAvailability?.get(m.id)?.usable !== false,
  );
  const blockedProviderModels = providerModels.filter(
    (m) => modelAvailability?.get(m.id)?.usable === false,
  );
  const activeAvailability = modelAvailability?.get(activeModel.id);
  const activeModelBlocked = activeAvailability !== undefined && !activeAvailability.usable;

  const activeModelProvider = activeModel.provider;
  const onPopoverCloseRef = useRef(onPopoverClose);
  const onProviderTabChangeRef = useRef(onProviderTabChange);

  useEffect(() => {
    onPopoverCloseRef.current = onPopoverClose;
    onProviderTabChangeRef.current = onProviderTabChange;
  }, [onPopoverClose, onProviderTabChange]);

  useEffect(() => {
    if (!popoverOpen || suspendOutsideDismiss) {
      return;
    }
    const handlePointerDown = (event: PointerEvent): void => {
      const container = containerRef.current;
      const target = event.target;
      if (container !== null && target instanceof Node && !container.contains(target)) {
        setPopoverOpen(false);
        setProviderTab(activeModelProvider);
        onProviderTabChangeRef.current?.(activeModelProvider);
        onPopoverCloseRef.current?.();
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setPopoverOpen(false);
        setProviderTab(activeModelProvider);
        onProviderTabChangeRef.current?.(activeModelProvider);
        onPopoverCloseRef.current?.();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [popoverOpen, activeModelProvider, suspendOutsideDismiss]);

  const placementClass =
    popoverPlacement === 'bottom-right'
      ? 'absolute right-0 top-full mt-2 z-40'
      : popoverPlacement === 'bottom-left'
        ? 'absolute left-0 top-full mt-2 z-40'
        : 'absolute right-0 bottom-full mb-2.5 z-40';

  const popoverBorderClass = resolveEffectPopoverBorderClass(
    isUltraActive,
    isExtraActive,
    maxVariant,
  );

  const triggerClass =
    size === 'lg'
      ? 'ultra-trigger-pill extra-trigger-pill max-trigger-pill inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--sidebar)] hover:bg-[var(--secondary)] border border-[var(--border)] text-sm font-medium text-[var(--foreground)] whitespace-nowrap shrink-0 shadow-[var(--shadow-composer)] transition-colors duration-150 disabled:opacity-50'
      : 'ultra-trigger-pill extra-trigger-pill max-trigger-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--sidebar)] hover:bg-[var(--secondary)] border border-[var(--card-border)] text-xs font-medium text-[var(--foreground)] whitespace-nowrap shrink-0 transition-colors duration-150 disabled:opacity-50';

  return (
    <div ref={containerRef} className="inline-flex items-center gap-2.5 relative">
      {popoverOpen ? (
        <div
          data-testid={tid('model-effect-popover')}
          data-ultra={isUltraActive ? 'true' : 'false'}
          data-extra={isExtraActive ? 'true' : 'false'}
          data-max={maxAttr}
          className={`${placementClass} w-88 max-w-[92vw] p-4 space-y-3.5 rounded-3xl border ${popoverBorderClass} bg-[var(--card)] shadow-[var(--shadow-modal)]`}
        >
          {popoverMode === 'effect' ? (
            <div className="space-y-3.5" data-testid={tid('effect-slider-view')}>
              <div className="flex items-start justify-between gap-2">
                {showFastMode ? (
                  <button
                    type="button"
                    data-testid={tid('fast-mode-toggle-popover')}
                    aria-pressed={effectiveFastMode}
                    aria-label="Fast Mode"
                    title={t(effectiveFastMode ? 'discussionSetup.modelEffect.fastModeOn' : 'discussionSetup.modelEffect.fastModeOff')}
                    onClick={() => {
                      onToggleFastMode?.();
                    }}
                    className="fast-mode-header-bolt p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors duration-150"
                    data-active={effectiveFastMode ? 'true' : 'false'}
                    data-provider={activeModel.provider}
                  >
                    <ElectricBoltIcon
                      className="w-4 h-4"
                      active={effectiveFastMode}
                      burstKey={sparkBurstKey}
                      provider={activeModel.provider}
                    />
                  </button>
                ) : (
                  <span className="w-6 h-6 shrink-0" aria-hidden="true" />
                )}

                <div className="text-center space-y-0.5">
                  <div
                    data-testid={tid('current-effect-label')}
                    data-ultra={isUltraActive ? 'true' : 'false'}
                    data-extra={isExtraActive ? 'true' : 'false'}
                    data-max={maxAttr}
                    className="ultra-purple-text extra-neon-text max-orange-text text-base font-bold tracking-tight text-[var(--foreground)] flex items-center justify-center gap-1.5"
                  >
                    <EffectLeadingIcon
                      isUltraActive={isUltraActive}
                      isExtraActive={isExtraActive}
                      maxVariant={maxVariant}
                      sizeClass="w-4 h-4"
                    />
                    <span>{formatNativeEffectTitle(activeEffect)}</span>
                  </div>
                  <button
                    type="button"
                    data-testid={tid('open-model-picker-list')}
                    data-ultra={isUltraActive ? 'true' : 'false'}
                    data-extra={isExtraActive ? 'true' : 'false'}
                    data-max={maxAttr}
                    onClick={() => {
                      setProviderTab(activeModel.provider);
                      onProviderTabChange?.(activeModel.provider);
                      setPopoverMode('models');
                    }}
                    className="ultra-purple-text extra-neon-text max-orange-text inline-flex items-center gap-0.5 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150"
                  >
                    <span>{activeModel.displayName}</span>
                    <ChevronRightIcon className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  data-testid={tid('reset-model-effect-button')}
                  aria-label={t('discussionSetup.modelEffect.resetAria')}
                  title={t(allowFastMode ? 'discussionSetup.modelEffect.resetWithFastMode' : 'discussionSetup.modelEffect.resetTitle', { effect: formatNativeEffectTitle(activeModel.defaultEffect) })}
                  onClick={onResetEffect}
                  className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors duration-150"
                >
                  <ResetEffectIcon className="w-4 h-4" />
                </button>
              </div>

              {/* Pill Track Slider with Step Dots & Provider-Tinted Creeping Dye */}
              <div className="space-y-2">
                <div
                  data-testid={tid('model-effect-slider-track')}
                  data-ultra={isUltraActive ? 'true' : 'false'}
                  data-extra={isExtraActive ? 'true' : 'false'}
                  data-max={maxAttr}
                  className="ultra-slider-track extra-slider-track max-slider-track relative h-8 px-1 rounded-full bg-[var(--secondary)] flex items-center justify-between select-none overflow-hidden"
                >
                  <div
                    data-testid={tid('effect-slider-fill')}
                    data-ultra={isUltraActive ? 'true' : 'false'}
                    data-extra={isExtraActive ? 'true' : 'false'}
                    data-max={maxAttr}
                    data-fast-mode={effectiveFastMode ? 'true' : 'false'}
                    className="effect-slider-fill absolute left-0 top-0 bottom-0 rounded-full bg-[var(--foreground)] overflow-hidden"
                    style={{
                      width: sliderFillWidthExpr,
                    }}
                  >
                    <EffectSliderFillOverlay
                      effectiveFastMode={effectiveFastMode}
                      isExtraActive={isExtraActive}
                      maxVariant={maxVariant}
                      provider={activeModel.provider}
                      tid={tid}
                    />
                  </div>

                  <span
                    data-testid={tid('effect-slider-thumb')}
                    data-ultra={isUltraActive ? 'true' : 'false'}
                    data-extra={isExtraActive ? 'true' : 'false'}
                    data-max={maxAttr}
                    aria-hidden="true"
                    className="effect-slider-thumb absolute top-0.5 bottom-0.5 rounded-full bg-white border border-[var(--border)] shadow-md pointer-events-none flex items-center justify-center"
                    style={{
                      left: sliderPositionExpr,
                      width: '28px',
                    }}
                  >
                    <EffectLeadingIcon
                      isUltraActive={isUltraActive}
                      isExtraActive={isExtraActive}
                      maxVariant={maxVariant}
                      sizeClass="w-3.5 h-3.5"
                    />
                  </span>

                  {activeModel.effects.map((eff, idx) => {
                    const isSelectedStep = idx === activeEffectIndex;
                    const isFilledLeft = idx < activeEffectIndex;
                    return (
                      <button
                        key={eff}
                        type="button"
                        aria-label={t('discussionSetup.modelEffect.effectStepAria', { effect: formatNativeEffectTitle(eff) })}
                        onClick={() => {
                          onRequestEffectChange(eff);
                        }}
                        className="relative z-10 w-7 h-7 flex items-center justify-center cursor-pointer focus:outline-none"
                      >
                        <span
                          className={
                            isSelectedStep
                              ? 'w-1.5 h-1.5 rounded-full bg-transparent block'
                              : isFilledLeft
                                ? 'w-1.5 h-1.5 rounded-full bg-white/55 block'
                                : 'w-1.5 h-1.5 rounded-full bg-[var(--muted-foreground)]/55 block'
                          }
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Native Effect Vocabulary Chips for the Selected Model */}
                <div className="flex items-center justify-between gap-1 px-1">
                  {activeModel.effects.map((eff) => {
                    const active = eff === activeEffect;
                    const chipMaxVariant =
                      active && eff === 'max' ? (maxVariant ?? 'false') : 'false';
                    return (
                      <button
                        key={`chip-${eff}`}
                        type="button"
                        data-ultra={active && eff === 'ultra' ? 'true' : 'false'}
                        data-extra={active && eff === 'extra' ? 'true' : 'false'}
                        data-max={chipMaxVariant}
                        onClick={() => {
                          onRequestEffectChange(eff);
                        }}
                        className={resolveEffectChipClass(eff, active, activeModel.provider)}
                      >
                        {eff === 'extra' ? 'Extra High' : eff}
                      </button>
                    );
                  })}
                </div>

                <EffectStatusBanner
                  isUltraActive={isUltraActive}
                  isExtraActive={isExtraActive}
                  maxVariant={maxVariant}
                  tid={tid}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5" data-testid={tid('model-picker-list-view')}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--muted-foreground)]">{t('discussionSetup.modelEffect.selectModel')}</span>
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
                          setProviderTab(tab.id);
                          onProviderTabChange?.(tab.id);
                        }}
                        className={
                          isTabActive
                            ? 'px-2.5 py-0.5 rounded-lg bg-[var(--foreground)] text-[var(--background)] text-[11px] font-semibold transition-colors duration-150'
                            : tabAllBlocked
                              ? 'px-2.5 py-0.5 rounded-lg text-[var(--muted-foreground)]/60 line-through hover:text-[var(--foreground)] text-[11px] font-medium transition-colors duration-150'
                              : 'px-2.5 py-0.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-[11px] font-medium transition-colors duration-150'
                        }
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-0.5 pb-1 border-b border-[var(--card-border)]">
                <div className="text-xs font-semibold text-[var(--foreground)]">{t('discussionSetup.modelEffect.defaultSet')}</div>
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  {t('discussionSetup.modelEffect.recommendedSet', { provider: PROVIDER_TAB_DISPLAY_NAMES[providerTab] })}
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto codex-scroll space-y-0.5 pr-0.5">
                {blockedProviderModels.length > 0 && usableProviderModels.length > 0 ? (
                  <div className="px-2 pt-0.5 pb-1 text-[10px] font-semibold text-[var(--success)]">
                    {t('discussionSetup.modelEffect.available')}
                  </div>
                ) : null}

                {usableProviderModels.map((m) => {
                  const isCurrent = m.id === activeModel.id;
                  const availability = modelAvailability?.get(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={availability?.reasonText ?? m.strengthLabel}
                      onClick={() => {
                        onSelectModel(m);
                        setPopoverMode('effect');
                      }}
                      className={
                        isCurrent
                          ? 'w-full px-2.5 py-2 rounded-xl bg-[var(--secondary)] flex items-center justify-between gap-2 text-xs font-semibold text-[var(--foreground)] transition-colors duration-150'
                          : 'w-full px-2.5 py-2 rounded-xl hover:bg-[var(--secondary)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--foreground)] transition-colors duration-150'
                      }
                    >
                      <span className="truncate">{m.displayName}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {availability !== undefined && availability.badgeLabel !== null ? (
                          <span
                            data-availability={availability.status}
                            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] tabular-nums ${
                              availability.status === 'low'
                                ? 'border-[var(--warning)]/30 bg-[var(--warning-soft)] font-semibold text-[var(--warning)]'
                                : 'border-[var(--success)]/25 bg-[var(--success-soft)] font-medium text-[var(--success)]'
                            }`}
                          >
                            <span
                              className={`size-1.5 rounded-full ${
                                availability.status === 'low'
                                  ? 'bg-[var(--warning)]'
                                  : 'bg-[var(--success)]'
                              }`}
                            />
                            <span>{availability.badgeLabel}</span>
                          </span>
                        ) : null}
                        {isCurrent ? (
                          <CheckIcon className="w-3.5 h-3.5 text-[var(--foreground)] shrink-0" />
                        ) : null}
                      </span>
                    </button>
                  );
                })}

                {blockedProviderModels.length > 0 ? (
                  <div
                    data-testid={tid('model-picker-unavailable-section')}
                    className="mt-1.5 border-t border-[var(--card-border)] pt-1.5 space-y-0.5"
                  >
                    <div className="px-2 py-0.5 text-[10px] font-semibold text-[var(--error)]">
                      {t('discussionSetup.modelEffect.unavailableSection')}
                    </div>
                    {blockedProviderModels.map((m) => {
                      const availability = modelAvailability?.get(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={true}
                          title={availability?.reasonText ?? t('discussionSetup.modelEffect.unavailableTitle')}
                          className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-medium text-[var(--muted-foreground)] opacity-65 cursor-not-allowed"
                        >
                          <span className="min-w-0 truncate">
                            <span className="block truncate">{m.displayName}</span>
                            {availability?.resetLabel !== null &&
                            availability?.resetLabel !== undefined ? (
                              <span className="block truncate text-[11px] tabular-nums">
                                {availability.resetLabel}
                              </span>
                            ) : null}
                          </span>
                          <span
                            data-availability={availability?.status ?? 'unavailable'}
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--error)]/30 bg-[var(--error-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--error)]"
                          >
                            <span className="size-1.5 rounded-full bg-[var(--error)]" />
                            <span>{availability?.badgeLabel ?? t('discussionSetup.modelEffect.unavailable')}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {showFastMode ? (
        <button
          type="button"
          data-testid={tid('fast-mode-toggle')}
          aria-pressed={effectiveFastMode}
          aria-label="Fast Mode"
          title={t(effectiveFastMode ? 'discussionSetup.modelEffect.fastModeOn' : 'discussionSetup.modelEffect.fastModeOff')}
          disabled={disabled}
          onClick={() => {
            onToggleFastMode?.();
          }}
          data-active={effectiveFastMode ? 'true' : 'false'}
          data-provider={activeModel.provider}
          className="fast-mode-pill inline-flex items-center justify-center w-7 h-7 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] shrink-0 transition-colors duration-150 disabled:opacity-50"
        >
          <ElectricBoltIcon
            className="w-4 h-4"
            active={effectiveFastMode}
            burstKey={sparkBurstKey}
            provider={activeModel.provider}
          />
        </button>
      ) : null}

      <button
        type="button"
        data-testid={tid('model-effect-trigger')}
        data-ultra={isUltraActive ? 'true' : 'false'}
        data-extra={isExtraActive ? 'true' : 'false'}
        data-max={maxAttr}
        aria-label={triggerAriaLabel ?? t('discussionSetup.modelEffect.triggerAria')}
        aria-expanded={popoverOpen}
        disabled={disabled}
        onClick={() => {
          if (popoverOpen) {
            setPopoverOpen(false);
            setProviderTab(activeModel.provider);
            onProviderTabChange?.(activeModel.provider);
            onPopoverClose?.();
            return;
          }
          setProviderTab(activeModel.provider);
          onProviderTabChange?.(activeModel.provider);
          setPopoverMode('effect');
          setPopoverOpen(true);
        }}
        className={triggerClass}
      >
        <EffectLeadingIcon
          isUltraActive={isUltraActive}
          isExtraActive={isExtraActive}
          maxVariant={maxVariant}
          sizeClass={size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'}
          fallbackDotClass={
            size === 'lg'
              ? 'w-2.5 h-2.5 rounded-full border-2 border-[var(--muted-foreground)] shrink-0'
              : 'w-2 h-2 rounded-full border-2 border-[var(--muted-foreground)] shrink-0'
          }
        />
        <span
          data-ultra={isUltraActive ? 'true' : 'false'}
          data-extra={isExtraActive ? 'true' : 'false'}
          data-max={maxAttr}
          className="ultra-purple-text extra-neon-text max-orange-text font-semibold"
        >
          {activeModel.displayName} · {formatNativeEffectTitle(activeEffect)}
        </span>
        {activeModelBlocked && activeAvailability.badgeLabel !== null ? (
          <span
            data-testid={tid('model-effect-trigger-blocked-badge')}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--error)]/30 bg-[var(--error-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--error)]"
          >
            <span className="size-1.5 rounded-full bg-[var(--error)]" />
            <span>{activeAvailability.badgeLabel}</span>
          </span>
        ) : null}
        <ChevronDownIcon
          className={
            size === 'lg'
              ? 'w-4 h-4 text-[var(--muted-foreground)] shrink-0'
              : 'w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0'
          }
        />
      </button>
    </div>
  );
}
