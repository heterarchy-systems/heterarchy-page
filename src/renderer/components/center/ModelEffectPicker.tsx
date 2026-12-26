import { useEffect, useRef, useState, type ReactElement, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import { ChevronDownIcon } from '../icons/MonolineIcons';
import { ModelEffectListView } from './ModelEffectListView';
import { ModelEffectSliderView } from './ModelEffectSliderView';
import {
  ClaudeMaxSolarIcon,
  EffectLeadingIcon,
  ElectricBoltIcon,
  ExtraQuantumResonanceIcon,
  HeliumSpectralIcon,
  UltraHyperReasoningIcon,
  type ElectricBoltIconProps,
} from './ModelEffectVisuals';
import {
  resolveEffectPopoverBorderClass,
  resolveExtraEffectVariant,
  resolveMaxEffectVariant,
  type ExtraEffectVariant,
  type MaxEffectVariant,
} from './modelEffectStyles';

export {
  ClaudeMaxSolarIcon,
  ElectricBoltIcon,
  ExtraQuantumResonanceIcon,
  HeliumSpectralIcon,
  UltraHyperReasoningIcon,
};
export type { ElectricBoltIconProps };

export type ModelEffectPickerSize = 'md' | 'lg';
export type ModelEffectPopoverPlacement = 'top-right' | 'bottom-right' | 'bottom-left';

export interface ModelEffectPickerProps {
  readonly activeModel: BenchmarkModelSpec | null;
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

interface PickerVisualState {
  readonly isUltraActive: boolean;
  readonly isExtraActive: boolean;
  readonly extraVariant: ExtraEffectVariant;
  readonly extraAttr: string;
  readonly maxVariant: MaxEffectVariant;
  readonly maxAttr: string;
  readonly showFastMode: boolean;
  readonly effectiveFastMode: boolean;
  readonly blockedBadgeLabel: string | null;
  readonly popoverBorderClass: string;
}

function resolvePickerVisualState(
  activeModel: BenchmarkModelSpec,
  activeEffect: string,
  allowFastMode: boolean,
  fastMode: boolean,
  modelAvailability: ReadonlyMap<string, ModelAvailability> | undefined,
): PickerVisualState {
  const isUltraActive = activeEffect === 'ultra';
  const isExtraActive = activeEffect === 'extra';
  const extraVariant = resolveExtraEffectVariant(activeEffect, activeModel.id);
  const maxVariant = resolveMaxEffectVariant(activeEffect, activeModel.provider);
  const showFastMode = allowFastMode && activeModel.supportsFastMode;
  const activeAvailability = modelAvailability?.get(activeModel.id);
  const blockedBadgeLabel =
    activeAvailability !== undefined && !activeAvailability.usable
      ? activeAvailability.badgeLabel
      : null;

  return {
    isUltraActive,
    isExtraActive,
    extraVariant,
    extraAttr: extraVariant ?? 'false',
    maxVariant,
    maxAttr: maxVariant ?? 'false',
    showFastMode,
    effectiveFastMode: showFastMode && fastMode,
    blockedBadgeLabel,
    popoverBorderClass: resolveEffectPopoverBorderClass(
      isUltraActive,
      isExtraActive,
      maxVariant,
      extraVariant,
    ),
  };
}

function resolvePlacementClass(popoverPlacement: ModelEffectPopoverPlacement): string {
  if (popoverPlacement === 'bottom-right') return 'absolute right-0 top-full mt-2 z-40';
  if (popoverPlacement === 'bottom-left') return 'absolute left-0 top-full mt-2 z-40';
  return 'absolute right-0 bottom-full mb-2.5 z-40';
}

function resolveTriggerClass(size: ModelEffectPickerSize): string {
  if (size === 'lg') {
    return 'ultra-trigger-pill extra-trigger-pill max-trigger-pill inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--sidebar)] hover:bg-[var(--secondary)] border border-[var(--border)] text-sm font-medium text-[var(--foreground)] whitespace-nowrap shrink-0 shadow-[var(--shadow-composer)] transition-colors duration-150 disabled:opacity-50';
  }
  return 'ultra-trigger-pill extra-trigger-pill max-trigger-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--sidebar)] hover:bg-[var(--secondary)] border border-[var(--card-border)] text-xs font-medium text-[var(--foreground)] whitespace-nowrap shrink-0 transition-colors duration-150 disabled:opacity-50';
}

function usePopoverOutsideDismiss({
  containerRef,
  popoverOpen,
  suspendOutsideDismiss,
  activeModelProvider,
  onPopoverClose,
  onProviderTabChange,
  onDismiss,
}: {
  readonly containerRef: RefObject<HTMLDivElement | null>;
  readonly popoverOpen: boolean;
  readonly suspendOutsideDismiss: boolean;
  readonly activeModelProvider: ModelProviderFamilyTab;
  readonly onPopoverClose: (() => void) | undefined;
  readonly onProviderTabChange: ((tab: ModelProviderFamilyTab) => void) | undefined;
  readonly onDismiss: (provider: ModelProviderFamilyTab) => void;
}): void {
  const onPopoverCloseRef = useRef(onPopoverClose);
  const onProviderTabChangeRef = useRef(onProviderTabChange);

  useEffect(() => {
    onPopoverCloseRef.current = onPopoverClose;
    onProviderTabChangeRef.current = onProviderTabChange;
  }, [onPopoverClose, onProviderTabChange]);

  useEffect(() => {
    if (!popoverOpen || suspendOutsideDismiss) return;
    const dismiss = (): void => {
      onDismiss(activeModelProvider);
      onProviderTabChangeRef.current?.(activeModelProvider);
      onPopoverCloseRef.current?.();
    };
    const handlePointerDown = (event: PointerEvent): void => {
      const container = containerRef.current;
      const target = event.target;
      if (container !== null && target instanceof Node && !container.contains(target)) {
        dismiss();
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') dismiss();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [containerRef, popoverOpen, activeModelProvider, suspendOutsideDismiss, onDismiss]);
}

function FastModePillButton({
  activeModelProvider,
  effectiveFastMode,
  sparkBurstKey,
  disabled,
  tid,
  onToggleFastMode,
}: {
  readonly activeModelProvider: ModelProviderFamilyTab;
  readonly effectiveFastMode: boolean;
  readonly sparkBurstKey: number;
  readonly disabled: boolean;
  readonly tid: (base: string) => string;
  readonly onToggleFastMode?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      data-testid={tid('fast-mode-toggle')}
      aria-pressed={effectiveFastMode}
      aria-label="Fast Mode"
      title={t(
        effectiveFastMode
          ? 'discussionSetup.modelEffect.fastModeOn'
          : 'discussionSetup.modelEffect.fastModeOff',
      )}
      disabled={disabled}
      onClick={() => { onToggleFastMode?.(); }}
      data-active={effectiveFastMode ? 'true' : 'false'}
      data-provider={activeModelProvider}
      className="fast-mode-pill inline-flex items-center justify-center w-7 h-7 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] shrink-0 transition-colors duration-150 disabled:opacity-50"
    >
      <ElectricBoltIcon
        className="w-4 h-4"
        active={effectiveFastMode}
        burstKey={sparkBurstKey}
        provider={activeModelProvider}
      />
    </button>
  );
}

function ModelEffectTriggerButton({
  activeModel,
  activeEffect,
  visual,
  popoverOpen,
  disabled,
  size,
  triggerAriaLabel,
  tid,
  onClick,
}: {
  readonly activeModel: BenchmarkModelSpec;
  readonly activeEffect: string;
  readonly visual: PickerVisualState;
  readonly popoverOpen: boolean;
  readonly disabled: boolean;
  readonly size: ModelEffectPickerSize;
  readonly triggerAriaLabel: string | undefined;
  readonly tid: (base: string) => string;
  readonly onClick: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const isLarge = size === 'lg';
  const dotSizeClass = isLarge ? 'w-2.5 h-2.5' : 'w-2 h-2';
  const iconSizeClass = isLarge ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <button
      type="button"
      data-testid={tid('model-effect-trigger')}
      data-ultra={visual.isUltraActive ? 'true' : 'false'}
      data-extra={visual.isExtraActive ? 'true' : 'false'}
      data-extra-variant={visual.extraAttr}
      data-max={visual.maxAttr}
      aria-label={triggerAriaLabel ?? t('discussionSetup.modelEffect.triggerAria')}
      aria-expanded={popoverOpen}
      disabled={disabled}
      onClick={onClick}
      className={resolveTriggerClass(size)}
    >
      <EffectLeadingIcon
        isUltraActive={visual.isUltraActive}
        isExtraActive={visual.isExtraActive}
        extraVariant={visual.extraVariant}
        maxVariant={visual.maxVariant}
        sizeClass={iconSizeClass}
        fallbackDotClass={`${dotSizeClass} rounded-full border-2 border-[var(--muted-foreground)] shrink-0`}
      />
      <span
        data-ultra={visual.isUltraActive ? 'true' : 'false'}
        data-extra={visual.isExtraActive ? 'true' : 'false'}
        data-extra-variant={visual.extraAttr}
        data-max={visual.maxAttr}
        className="ultra-purple-text extra-neon-text max-orange-text font-semibold"
      >
        {activeModel.displayName} · {formatNativeEffectTitle(activeEffect)}
      </span>
      {visual.blockedBadgeLabel !== null ? (
        <span
          data-testid={tid('model-effect-trigger-blocked-badge')}
          className="inline-flex items-center gap-1 rounded-full border border-[var(--error)]/30 bg-[var(--error-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--error)]"
        >
          <span className="size-1.5 rounded-full bg-[var(--error)]" />
          <span>{visual.blockedBadgeLabel}</span>
        </span>
      ) : null}
      <ChevronDownIcon className={`${iconSizeClass} text-[var(--muted-foreground)] shrink-0`} />
    </button>
  );
}

/**
 * Reusable Model & Native Effect Pill + Popover (Codex / AGY tabs + continuous effect slider).
 * Supports `size="lg"` and `allowFastMode={false}` for DAG Coordinator selection.
 */
type LoadedModelEffectPickerProps = Omit<ModelEffectPickerProps, 'activeModel'> & {
  readonly activeModel: BenchmarkModelSpec;
};

function LoadedModelEffectPicker({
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
}: LoadedModelEffectPickerProps): ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popoverMode, setPopoverMode] = useState<'effect' | 'models'>('effect');
  const [providerTab, setProviderTab] = useState<ModelProviderFamilyTab>(activeModel.provider);

  const tid = (base: string): string => `${testIdPrefix}${base}`;
  const visual = resolvePickerVisualState(activeModel, activeEffect, allowFastMode, fastMode, modelAvailability);

  usePopoverOutsideDismiss({
    containerRef,
    popoverOpen,
    suspendOutsideDismiss,
    activeModelProvider: activeModel.provider,
    onPopoverClose,
    onProviderTabChange,
    onDismiss: (provider) => {
      setPopoverOpen(false);
      setProviderTab(provider);
    },
  });

  const handleToggleTrigger = (): void => {
    setProviderTab(activeModel.provider);
    onProviderTabChange?.(activeModel.provider);
    if (popoverOpen) {
      setPopoverOpen(false);
      onPopoverClose?.();
      return;
    }
    setPopoverMode('effect');
    setPopoverOpen(true);
  };

  return (
    <div ref={containerRef} className="inline-flex items-center gap-2.5 relative">
      {popoverOpen ? (
        <div
          data-testid={tid('model-effect-popover')}
          data-ultra={visual.isUltraActive ? 'true' : 'false'}
          data-extra={visual.isExtraActive ? 'true' : 'false'}
          data-extra-variant={visual.extraAttr}
          data-max={visual.maxAttr}
          className={`${resolvePlacementClass(popoverPlacement)} w-88 max-w-[92vw] p-4 space-y-3.5 rounded-3xl border ${visual.popoverBorderClass} bg-[var(--card)] shadow-[var(--shadow-modal)]`}
        >
          {popoverMode === 'effect' ? (
            <ModelEffectSliderView
              activeModel={activeModel}
              activeEffect={activeEffect}
              isUltraActive={visual.isUltraActive}
              isExtraActive={visual.isExtraActive}
              extraVariant={visual.extraVariant}
              extraAttr={visual.extraAttr}
              maxVariant={visual.maxVariant}
              maxAttr={visual.maxAttr}
              showFastMode={visual.showFastMode}
              allowFastMode={allowFastMode}
              effectiveFastMode={visual.effectiveFastMode}
              sparkBurstKey={sparkBurstKey}
              tid={tid}
              onToggleFastMode={onToggleFastMode}
              onOpenModels={() => {
                setProviderTab(activeModel.provider);
                onProviderTabChange?.(activeModel.provider);
                setPopoverMode('models');
              }}
              onResetEffect={onResetEffect}
              onRequestEffectChange={onRequestEffectChange}
            />
          ) : (
            <ModelEffectListView
              activeModelId={activeModel.id}
              allowedModels={allowedModels}
              modelAvailability={modelAvailability}
              providerTab={providerTab}
              tid={tid}
              onSelectProviderTab={(tab) => {
                setProviderTab(tab);
                onProviderTabChange?.(tab);
              }}
              onSelectModel={(model) => {
                onSelectModel(model);
                setPopoverMode('effect');
              }}
            />
          )}
        </div>
      ) : null}

      {visual.showFastMode ? (
        <FastModePillButton
          activeModelProvider={activeModel.provider}
          effectiveFastMode={visual.effectiveFastMode}
          sparkBurstKey={sparkBurstKey}
          disabled={disabled}
          tid={tid}
          onToggleFastMode={onToggleFastMode}
        />
      ) : null}

      <ModelEffectTriggerButton
        activeModel={activeModel}
        activeEffect={activeEffect}
        visual={visual}
        popoverOpen={popoverOpen}
        disabled={disabled}
        size={size}
        triggerAriaLabel={triggerAriaLabel}
        tid={tid}
        onClick={handleToggleTrigger}
      />
    </div>
  );
}

/**
 * Reusable Model & Native Effect Pill + Popover (Codex / AGY tabs + continuous effect slider).
 * Renders a disabled loading pill while the model catalog is unloaded (`activeModel === null`).
 */
export function ModelEffectPicker(props: ModelEffectPickerProps): ReactElement {
  const { t } = useTranslation();
  if (props.activeModel === null) {
    const size = props.size ?? 'md';
    const isLarge = size === 'lg';
    const dotSizeClass = isLarge ? 'w-2.5 h-2.5' : 'w-2 h-2';
    const iconSizeClass = isLarge ? 'w-4 h-4' : 'w-3.5 h-3.5';
    return (
      <div className="inline-flex items-center gap-2.5 relative">
        <button
          type="button"
          data-testid={`${props.testIdPrefix ?? ''}model-effect-trigger`}
          aria-label={props.triggerAriaLabel ?? t('discussionSetup.modelEffect.triggerAria')}
          aria-expanded={false}
          disabled
          className={resolveTriggerClass(size)}
        >
          <span
            className={`${dotSizeClass} rounded-full border-2 border-[var(--muted-foreground)] shrink-0`}
          />
          <span className="font-semibold text-[var(--muted-foreground)]">
            {t('gateway.catalogLoading')}
          </span>
          <ChevronDownIcon className={`${iconSizeClass} text-[var(--muted-foreground)] shrink-0`} />
        </button>
      </div>
    );
  }
  return <LoadedModelEffectPicker {...props} activeModel={props.activeModel} />;
}
