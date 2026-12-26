import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import { ChevronRightIcon } from '../icons/MonolineIcons';
import {
  EffectLeadingIcon,
  EffectSliderFillOverlay,
  EffectStatusBanner,
  ElectricBoltIcon,
} from './ModelEffectVisuals';
import {
  resolveEffectChipClass,
  type ExtraEffectVariant,
  type MaxEffectVariant,
} from './modelEffectStyles';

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

interface SliderStateProps {
  readonly activeModel: BenchmarkModelSpec;
  readonly activeEffect: string;
  readonly isUltraActive: boolean;
  readonly isExtraActive: boolean;
  readonly extraVariant: ExtraEffectVariant;
  readonly extraAttr: string;
  readonly maxVariant: MaxEffectVariant;
  readonly maxAttr: string;
  readonly showFastMode: boolean;
  readonly allowFastMode: boolean;
  readonly effectiveFastMode: boolean;
  readonly sparkBurstKey: number;
  readonly tid: (base: string) => string;
}

function ModelEffectSliderHeader({
  state,
  onToggleFastMode,
  onOpenModels,
  onResetEffect,
}: {
  readonly state: SliderStateProps;
  readonly onToggleFastMode?: (() => void) | undefined;
  readonly onOpenModels: () => void;
  readonly onResetEffect: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const {
    activeModel,
    activeEffect,
    isUltraActive,
    isExtraActive,
    extraVariant,
    extraAttr,
    maxVariant,
    maxAttr,
    showFastMode,
    allowFastMode,
    effectiveFastMode,
    sparkBurstKey,
    tid,
  } = state;
  const resetTitleKey = allowFastMode
    ? 'discussionSetup.modelEffect.resetWithFastMode'
    : 'discussionSetup.modelEffect.resetTitle';

  return (
    <div className="flex items-start justify-between gap-2">
      {showFastMode ? (
        <button
          type="button"
          data-testid={tid('fast-mode-toggle-popover')}
          aria-pressed={effectiveFastMode}
          aria-label="Fast Mode"
          title={t(
            effectiveFastMode
              ? 'discussionSetup.modelEffect.fastModeOn'
              : 'discussionSetup.modelEffect.fastModeOff',
          )}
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
          data-extra-variant={extraAttr}
          data-max={maxAttr}
          className="ultra-purple-text extra-neon-text max-orange-text text-base font-bold tracking-tight text-[var(--foreground)] flex items-center justify-center gap-1.5"
        >
          <EffectLeadingIcon
            isUltraActive={isUltraActive}
            isExtraActive={isExtraActive}
            extraVariant={extraVariant}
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
          data-extra-variant={extraAttr}
          data-max={maxAttr}
          onClick={onOpenModels}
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
        title={t(resetTitleKey, { effect: formatNativeEffectTitle(activeModel.defaultEffect) })}
        onClick={onResetEffect}
        className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors duration-150"
      >
        <ResetEffectIcon className="w-4 h-4" />
      </button>
    </div>
  );
}

function resolveStepDotClass(isSelectedStep: boolean, isFilledLeft: boolean): string {
  if (isSelectedStep) return 'w-1.5 h-1.5 rounded-full bg-transparent block';
  if (isFilledLeft) return 'w-1.5 h-1.5 rounded-full bg-white/55 block';
  return 'w-1.5 h-1.5 rounded-full bg-[var(--muted-foreground)]/55 block';
}

function ModelEffectSliderTrack({
  state,
  onRequestEffectChange,
}: {
  readonly state: SliderStateProps;
  readonly onRequestEffectChange: (effect: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const {
    activeModel,
    activeEffect,
    isUltraActive,
    isExtraActive,
    extraVariant,
    extraAttr,
    maxVariant,
    maxAttr,
    effectiveFastMode,
    tid,
  } = state;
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

  return (
    <div
      data-testid={tid('model-effect-slider-track')}
      data-ultra={isUltraActive ? 'true' : 'false'}
      data-extra={isExtraActive ? 'true' : 'false'}
      data-extra-variant={extraAttr}
      data-max={maxAttr}
      className="ultra-slider-track extra-slider-track max-slider-track relative h-8 px-1 rounded-full bg-[var(--secondary)] flex items-center justify-between select-none overflow-hidden"
    >
      <div
        data-testid={tid('effect-slider-fill')}
        data-ultra={isUltraActive ? 'true' : 'false'}
        data-extra={isExtraActive ? 'true' : 'false'}
        data-extra-variant={extraAttr}
        data-max={maxAttr}
        data-fast-mode={effectiveFastMode ? 'true' : 'false'}
        className="effect-slider-fill absolute left-0 top-0 bottom-0 rounded-full bg-[var(--foreground)] overflow-hidden"
        style={{ width: sliderFillWidthExpr }}
      >
        <EffectSliderFillOverlay
          effectiveFastMode={effectiveFastMode}
          isExtraActive={isExtraActive}
          extraVariant={extraVariant}
          maxVariant={maxVariant}
          provider={activeModel.provider}
          tid={tid}
        />
      </div>

      <span
        data-testid={tid('effect-slider-thumb')}
        data-ultra={isUltraActive ? 'true' : 'false'}
        data-extra={isExtraActive ? 'true' : 'false'}
        data-extra-variant={extraAttr}
        data-max={maxAttr}
        aria-hidden="true"
        className="effect-slider-thumb absolute top-0.5 bottom-0.5 w-7 rounded-full bg-white border border-[var(--border)] shadow-md pointer-events-none flex items-center justify-center"
        style={{ left: sliderPositionExpr }}
      >
        <EffectLeadingIcon
          isUltraActive={isUltraActive}
          isExtraActive={isExtraActive}
          extraVariant={extraVariant}
          maxVariant={maxVariant}
          sizeClass="w-3.5 h-3.5"
        />
      </span>

      {activeModel.effects.map((eff, idx) => (
        <button
          key={eff}
          type="button"
          aria-label={t('discussionSetup.modelEffect.effectStepAria', {
            effect: formatNativeEffectTitle(eff),
          })}
          onClick={() => {
            onRequestEffectChange(eff);
          }}
          className="relative z-10 w-7 h-7 flex items-center justify-center cursor-pointer focus:outline-none"
        >
          <span className={resolveStepDotClass(idx === activeEffectIndex, idx < activeEffectIndex)} />
        </button>
      ))}
    </div>
  );
}

function ModelEffectChipRow({
  effects,
  activeEffect,
  provider,
  modelId,
  extraVariant,
  maxVariant,
  onRequestEffectChange,
}: {
  readonly effects: readonly string[];
  readonly activeEffect: string;
  readonly provider: ModelProviderFamilyTab;
  readonly modelId: string;
  readonly extraVariant: ExtraEffectVariant;
  readonly maxVariant: MaxEffectVariant;
  readonly onRequestEffectChange: (effect: string) => void;
}): ReactElement {
  return (
    <div className="flex items-center justify-between gap-1 px-1">
      {effects.map((eff) => {
        const active = eff === activeEffect;
        const chipExtraVariant = active && eff === 'extra' ? (extraVariant ?? 'false') : 'false';
        const chipMaxVariant = active && eff === 'max' ? (maxVariant ?? 'false') : 'false';
        return (
          <button
            key={`chip-${eff}`}
            type="button"
            data-ultra={active && eff === 'ultra' ? 'true' : 'false'}
            data-extra={active && eff === 'extra' ? 'true' : 'false'}
            data-extra-variant={chipExtraVariant}
            data-max={chipMaxVariant}
            onClick={() => {
              onRequestEffectChange(eff);
            }}
            className={resolveEffectChipClass(eff, active, provider, modelId)}
          >
            {eff === 'extra' ? 'Extra High' : eff}
          </button>
        );
      })}
    </div>
  );
}

export interface ModelEffectSliderViewProps extends SliderStateProps {
  readonly onToggleFastMode?: (() => void) | undefined;
  readonly onOpenModels: () => void;
  readonly onResetEffect: () => void;
  readonly onRequestEffectChange: (effect: string) => void;
}

export function ModelEffectSliderView(props: ModelEffectSliderViewProps): ReactElement {
  return (
    <div className="space-y-3.5" data-testid={props.tid('effect-slider-view')}>
      <ModelEffectSliderHeader
        state={props}
        onToggleFastMode={props.onToggleFastMode}
        onOpenModels={props.onOpenModels}
        onResetEffect={props.onResetEffect}
      />

      <div className="space-y-2">
        <ModelEffectSliderTrack
          state={props}
          onRequestEffectChange={props.onRequestEffectChange}
        />

        <ModelEffectChipRow
          effects={props.activeModel.effects}
          activeEffect={props.activeEffect}
          provider={props.activeModel.provider}
          modelId={props.activeModel.id}
          extraVariant={props.extraVariant}
          maxVariant={props.maxVariant}
          onRequestEffectChange={props.onRequestEffectChange}
        />

        <EffectStatusBanner
          isUltraActive={props.isUltraActive}
          isExtraActive={props.isExtraActive}
          extraVariant={props.extraVariant}
          maxVariant={props.maxVariant}
          tid={props.tid}
        />
      </div>
    </div>
  );
}
