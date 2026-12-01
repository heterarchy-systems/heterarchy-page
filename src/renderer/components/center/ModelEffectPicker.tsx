import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import { CheckIcon, ChevronDownIcon, ChevronRightIcon } from '../icons/MonolineIcons';

/** Monoline SVG Neural Hyper-Reasoning emblem for GPT Ultra mode. */
export function UltraHyperReasoningIcon({
  className = 'w-4 h-4',
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={className}
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle
        className="ultra-neural-orbit-outer"
        cx="10"
        cy="10"
        r="7.5"
        strokeDasharray="6 3.5"
      />
      <circle
        className="ultra-neural-orbit-inner"
        cx="10"
        cy="10"
        r="4.5"
        strokeDasharray="3.5 2.5"
      />
      <circle className="ultra-neural-core" cx="10" cy="10" r="1.85" fill="currentColor" />
    </svg>
  );
}

/** Monoline SVG Quantum Resonance emblem for Gemini 4 Hydrogen & Neon 'Extra' mode. */
export function ExtraQuantumResonanceIcon({
  className = 'w-4 h-4',
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={className}
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <ellipse
        className="extra-quantum-orbit-a"
        cx="10"
        cy="10"
        rx="7.8"
        ry="3.6"
        strokeDasharray="5 2.5"
      />
      <ellipse
        className="extra-quantum-orbit-b"
        cx="10"
        cy="10"
        rx="3.6"
        ry="7.8"
        strokeDasharray="5 2.5"
      />
      <path
        className="extra-quantum-core"
        d="M10 7.6 12.4 10 10 12.4 7.6 10Z"
        fill="currentColor"
      />
    </svg>
  );
}

export interface ElectricBoltIconProps {
  readonly className?: string;
  readonly active?: boolean;
  /** Increments on every Fast Mode activation; remounts the SVG to replay the crackle. */
  readonly burstKey?: number;
}

/** Monoline lightning bolt with diagonal sky-strike impact followed by electric arc crackle. */
export function ElectricBoltIcon({
  className = 'w-4 h-4',
  active = false,
  burstKey = 0,
}: ElectricBoltIconProps): ReactElement {
  return (
    <svg
      key={burstKey}
      viewBox="0 0 20 20"
      fill="none"
      className={`electric-bolt ${className}`}
      data-active={active ? 'true' : 'false'}
      data-burst={burstKey > 0 ? 'true' : 'false'}
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle
        className="electric-impact-flash"
        data-testid="electric-impact-flash"
        cx="10"
        cy="10"
        r="6.5"
      />
      <path
        className="electric-diagonal-strike"
        data-testid="electric-diagonal-strike"
        pathLength="1"
        d="M24.5 -5.5 L16.8 1.4 L19.8 2.6 L11.2 9.4 L14.2 10.6 L5.4 17.8 L7.6 18.8 L-3.2 24.2"
      />
      <path
        className="electric-diagonal-branch"
        data-testid="electric-diagonal-branch"
        pathLength="1"
        d="M16.8 1.4 L11.2 0.4 L7.8 3.8 M11.2 9.4 L5.2 7.6 L1.8 11.4"
      />
      <path className="electric-bolt-body" d="M11 2.25L5 11h4.5L8.5 17.75 15 8.75h-4.5L11 2.25Z" />
      <path className="electric-arc electric-arc-1" pathLength="1" d="M3.25 5.5l1.5 1-1.25 1.25 1.5 1" />
      <path className="electric-arc electric-arc-2" pathLength="1" d="M16.75 11.5l-1.5 1 1.25 1.25-1.5 1" />
      <path className="electric-arc electric-arc-3" pathLength="1" d="M14.25 3.25l1.25 1.5-1.5.75 1.25 1.25" />
      <path className="electric-arc electric-arc-4" pathLength="1" d="M5.75 14.75l-1.25 1.5 1.5.5-1 1.25" />
    </svg>
  );
}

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
  readonly tone?: 'default' | 'emerald' | undefined;
  readonly popoverPlacement?: ModelEffectPopoverPlacement | undefined;
  readonly testIdPrefix?: string | undefined;
  readonly triggerAriaLabel?: string | undefined;
}

/**
 * Reusable Model & Native Effect Pill + Popover (Codex / AGY tabs + continuous effect slider).
 * Supports `size="lg"` and `allowFastMode={false}` for Swarm Coordinator selection.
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
  tone = 'default',
  popoverPlacement = 'top-right',
  testIdPrefix = '',
  triggerAriaLabel = '추론 수준 선택',
}: ModelEffectPickerProps): ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popoverMode, setPopoverMode] = useState<'effect' | 'models'>('effect');
  const [providerTab, setProviderTab] = useState<ModelProviderFamilyTab>(activeModel.provider);

  const tid = (base: string): string => `${testIdPrefix}${base}`;
  const isUltraActive = activeEffect === 'ultra';
  const isExtraActive = activeEffect === 'extra';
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

  const popoverBorderClass = isUltraActive
    ? 'border-[var(--full-access-purple)]/60'
    : isExtraActive
      ? 'border-[var(--link)]/60'
      : 'border-[var(--border)]';

  const triggerClass =
    size === 'lg' && tone === 'emerald'
      ? 'swarm-emerald-trigger-pill ultra-trigger-pill extra-trigger-pill inline-flex items-center gap-2 px-4 py-2 rounded-full hover:opacity-95 border text-sm font-medium text-[var(--foreground)] whitespace-nowrap shrink-0 transition-all duration-150 disabled:opacity-50'
      : size === 'lg'
        ? 'ultra-trigger-pill extra-trigger-pill inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--sidebar)] hover:bg-[var(--secondary)] border border-[var(--border)] text-sm font-medium text-[var(--foreground)] whitespace-nowrap shrink-0 shadow-[var(--shadow-composer)] transition-colors duration-150 disabled:opacity-50'
        : 'ultra-trigger-pill extra-trigger-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--sidebar)] hover:bg-[var(--secondary)] border border-[var(--card-border)] text-xs font-medium text-[var(--foreground)] whitespace-nowrap shrink-0 transition-colors duration-150 disabled:opacity-50';

  return (
    <div ref={containerRef} className="inline-flex items-center gap-2.5 relative">
      {popoverOpen ? (
        <div
          data-testid={tid('model-effect-popover')}
          data-ultra={isUltraActive ? 'true' : 'false'}
          data-extra={isExtraActive ? 'true' : 'false'}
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
                    title={effectiveFastMode ? 'Fast Mode 켜짐' : 'Fast Mode 꺼짐'}
                    onClick={() => {
                      onToggleFastMode?.();
                    }}
                    className="fast-mode-header-bolt p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors duration-150"
                    data-active={effectiveFastMode ? 'true' : 'false'}
                  >
                    <ElectricBoltIcon
                      className="w-4 h-4"
                      active={effectiveFastMode}
                      burstKey={sparkBurstKey}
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
                    className="ultra-purple-text extra-neon-text text-base font-bold tracking-tight text-[var(--foreground)] flex items-center justify-center gap-1.5"
                  >
                    {isUltraActive ? (
                      <UltraHyperReasoningIcon className="w-4 h-4 text-[var(--full-access-purple)] shrink-0" />
                    ) : isExtraActive ? (
                      <ExtraQuantumResonanceIcon className="w-4 h-4 text-[var(--link)] shrink-0" />
                    ) : null}
                    <span>{formatNativeEffectTitle(activeEffect)}</span>
                  </div>
                  <button
                    type="button"
                    data-testid={tid('open-model-picker-list')}
                    data-ultra={isUltraActive ? 'true' : 'false'}
                    data-extra={isExtraActive ? 'true' : 'false'}
                    onClick={() => {
                      setProviderTab(activeModel.provider);
                      onProviderTabChange?.(activeModel.provider);
                      setPopoverMode('models');
                    }}
                    className="ultra-purple-text extra-neon-text inline-flex items-center gap-0.5 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150"
                  >
                    <span>{activeModel.displayName}</span>
                    <ChevronRightIcon className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  data-testid={tid('reset-model-effect-button')}
                  aria-label="기본 추론 수준으로 초기화"
                  title={
                    allowFastMode
                      ? `기본값(${formatNativeEffectTitle(activeModel.defaultEffect)}) 및 Fast Mode 초기화`
                      : `기본값(${formatNativeEffectTitle(activeModel.defaultEffect)})으로 초기화`
                  }
                  onClick={onResetEffect}
                  className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors duration-150"
                >
                  <ResetEffectIcon className="w-4 h-4" />
                </button>
              </div>

              {/* Pill Track Slider with Step Dots & Creeping Purple/Neon Dye */}
              <div className="space-y-2">
                <div
                  data-testid={tid('model-effect-slider-track')}
                  data-ultra={isUltraActive ? 'true' : 'false'}
                  data-extra={isExtraActive ? 'true' : 'false'}
                  className="ultra-slider-track extra-slider-track relative h-8 px-1 rounded-full bg-[var(--secondary)] flex items-center justify-between select-none overflow-hidden"
                >
                  <div
                    data-testid={tid('effect-slider-fill')}
                    data-ultra={isUltraActive ? 'true' : 'false'}
                    data-extra={isExtraActive ? 'true' : 'false'}
                    data-fast-mode={effectiveFastMode ? 'true' : 'false'}
                    className="effect-slider-fill absolute left-0 top-0 bottom-0 rounded-full bg-[var(--foreground)] overflow-hidden"
                    style={{
                      width: sliderFillWidthExpr,
                    }}
                  >
                    {effectiveFastMode ? (
                      <svg
                        data-testid={tid('fast-mode-speed-animation')}
                        viewBox="0 0 240 32"
                        preserveAspectRatio="none"
                        className="fast-mode-speed-svg w-full h-full pointer-events-none"
                        aria-hidden="true"
                      >
                        <line
                          className="ultra-speed-streak-1"
                          x1="0"
                          y1="8"
                          x2="78"
                          y2="8"
                          stroke="#67e8f9"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                        <line
                          className="ultra-speed-streak-2"
                          x1="0"
                          y1="16"
                          x2="104"
                          y2="16"
                          stroke="#ffffff"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
                        <line
                          className="ultra-speed-streak-3"
                          x1="0"
                          y1="24"
                          x2="72"
                          y2="24"
                          stroke="#fcd34d"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        />
                      </svg>
                    ) : isExtraActive ? (
                      <svg
                        data-testid={tid('extra-quantum-wave-animation')}
                        viewBox="0 0 240 32"
                        preserveAspectRatio="none"
                        className="w-full h-full pointer-events-none"
                        aria-hidden="true"
                      >
                        <path
                          className="extra-quantum-wave-1"
                          d="M -20 16 Q 10 5, 40 16 T 100 16 T 160 16 T 220 16 T 280 16"
                          fill="none"
                          stroke="#a7f3d0"
                          strokeWidth="1.5"
                          strokeOpacity="0.65"
                        />
                        <path
                          className="extra-quantum-wave-2"
                          d="M -20 16 Q 10 27, 40 16 T 100 16 T 160 16 T 220 16 T 280 16"
                          fill="none"
                          stroke="#67e8f9"
                          strokeWidth="1.5"
                          strokeOpacity="0.65"
                        />
                      </svg>
                    ) : null}
                  </div>

                  <span
                    data-testid={tid('effect-slider-thumb')}
                    data-ultra={isUltraActive ? 'true' : 'false'}
                    data-extra={isExtraActive ? 'true' : 'false'}
                    aria-hidden="true"
                    className="effect-slider-thumb absolute top-0.5 bottom-0.5 rounded-full bg-white border border-[var(--border)] shadow-md pointer-events-none flex items-center justify-center"
                    style={{
                      left: sliderPositionExpr,
                      width: '28px',
                    }}
                  >
                    {isUltraActive ? (
                      <UltraHyperReasoningIcon className="w-3.5 h-3.5 text-[var(--full-access-purple)]" />
                    ) : isExtraActive ? (
                      <ExtraQuantumResonanceIcon className="w-3.5 h-3.5 text-[var(--link)]" />
                    ) : null}
                  </span>

                  {activeModel.effects.map((eff, idx) => {
                    const isSelectedStep = idx === activeEffectIndex;
                    const isFilledLeft = idx < activeEffectIndex;
                    return (
                      <button
                        key={eff}
                        type="button"
                        aria-label={`이펙트 ${eff} 선택`}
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
                    const isUltraChip = eff === 'ultra';
                    const isExtraChip = eff === 'extra';
                    return (
                      <button
                        key={`chip-${eff}`}
                        type="button"
                        data-ultra={active && isUltraChip ? 'true' : 'false'}
                        data-extra={active && isExtraChip ? 'true' : 'false'}
                        onClick={() => {
                          onRequestEffectChange(eff);
                        }}
                        className={
                          active && isUltraChip
                            ? 'ultra-purple-text font-mono text-[11px] font-extrabold underline'
                            : active && isExtraChip
                              ? 'extra-neon-text font-mono text-[11px] font-extrabold underline'
                              : active
                                ? 'font-mono text-[11px] font-bold text-[var(--foreground)] underline'
                                : isUltraChip
                                  ? 'font-mono text-[11px] font-semibold text-[var(--full-access-purple)] hover:opacity-85'
                                  : isExtraChip
                                    ? 'font-mono text-[11px] font-semibold text-[var(--link)] hover:opacity-85'
                                    : 'font-mono text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                        }
                      >
                        {eff === 'extra' ? 'Extra High' : eff}
                      </button>
                    );
                  })}
                </div>

                {isUltraActive ? (
                  <div
                    data-testid={tid('ultra-active-status-banner')}
                    className="flex flex-wrap items-center justify-between overflow-hidden mt-1.5 px-2.5 py-1.5 gap-x-2 gap-y-1 rounded-xl border border-[var(--full-access-purple)]/45 bg-[var(--full-access-purple-soft)]"
                  >
                    <span
                      data-ultra="true"
                      className="ultra-purple-text min-w-0 font-mono text-[11px] font-bold tracking-tight"
                    >
                      ULTRA 과추론 가동 중
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--full-access-purple)]">
                      Full Access 위임됨
                    </span>
                  </div>
                ) : isExtraActive ? (
                  <div
                    data-testid={tid('extra-active-status-banner')}
                    className="flex flex-wrap items-center justify-between overflow-hidden mt-1.5 px-2.5 py-1.5 gap-x-2 gap-y-1 rounded-xl border border-[var(--link)]/45 bg-[var(--link-soft)]"
                  >
                    <span
                      data-extra="true"
                      className="extra-neon-text min-w-0 font-mono text-[11px] font-bold tracking-tight"
                    >
                      EXTRA HIGH 심층 추론 가동 중
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--link)]">
                      Quantum Deep Synthesis
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5" data-testid={tid('model-picker-list-view')}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--muted-foreground)]">
                  모델 선택
                </span>
                <div
                  data-testid={tid('model-provider-toggle')}
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)]"
                >
                  {(
                    [
                      { id: 'codex', label: 'Codex' },
                      { id: 'agy', label: 'AGY' },
                    ] as const
                  ).map((tab) => {
                    const isTabActive = providerTab === tab.id;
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
                <div className="text-xs font-semibold text-[var(--foreground)]">기본</div>
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  추천 모델 세트 ({providerTab === 'codex' ? 'Codex' : 'AGY'})
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto codex-scroll space-y-0.5 pr-0.5">
                {blockedProviderModels.length > 0 && usableProviderModels.length > 0 ? (
                  <div className="px-2 pt-0.5 pb-1 text-[10px] font-semibold text-[var(--success)]">
                    사용 가능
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
                            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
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
                      사용 불가 · 한도 소진 / CLI 미연결
                    </div>
                    {blockedProviderModels.map((m) => {
                      const availability = modelAvailability?.get(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={true}
                          title={availability?.reasonText ?? '현재 사용할 수 없는 모델입니다.'}
                          className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-medium text-[var(--muted-foreground)] opacity-65 cursor-not-allowed"
                        >
                          <span className="min-w-0 truncate">
                            <span className="block truncate">{m.displayName}</span>
                            {availability?.resetLabel !== null &&
                            availability?.resetLabel !== undefined ? (
                              <span className="block truncate font-mono text-[10px] tabular-nums">
                                {availability.resetLabel}
                              </span>
                            ) : null}
                          </span>
                          <span
                            data-availability={availability?.status ?? 'unavailable'}
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--error)]/30 bg-[var(--error-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--error)]"
                          >
                            <span className="size-1.5 rounded-full bg-[var(--error)]" />
                            <span>{availability?.badgeLabel ?? '사용 불가'}</span>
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
          title={effectiveFastMode ? 'Fast Mode 켜짐' : 'Fast Mode 꺼짐'}
          disabled={disabled}
          onClick={() => {
            onToggleFastMode?.();
          }}
          data-active={effectiveFastMode ? 'true' : 'false'}
          className="fast-mode-pill inline-flex items-center justify-center w-7 h-7 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] shrink-0 transition-colors duration-150 disabled:opacity-50"
        >
          <ElectricBoltIcon
            className="w-4 h-4"
            active={effectiveFastMode}
            burstKey={sparkBurstKey}
          />
        </button>
      ) : null}

      <button
        type="button"
        data-testid={tid('model-effect-trigger')}
        data-ultra={isUltraActive ? 'true' : 'false'}
        data-extra={isExtraActive ? 'true' : 'false'}
        aria-label={triggerAriaLabel}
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
        {isUltraActive ? (
          <UltraHyperReasoningIcon
            className={
              size === 'lg'
                ? 'w-4 h-4 text-[var(--full-access-purple)] shrink-0'
                : 'w-3.5 h-3.5 text-[var(--full-access-purple)] shrink-0'
            }
          />
        ) : isExtraActive ? (
          <ExtraQuantumResonanceIcon
            className={
              size === 'lg'
                ? 'w-4 h-4 text-[var(--link)] shrink-0'
                : 'w-3.5 h-3.5 text-[var(--link)] shrink-0'
            }
          />
        ) : (
          <span
            className={
              size === 'lg'
                ? 'w-2.5 h-2.5 rounded-full border-2 border-[var(--muted-foreground)] shrink-0'
                : 'w-2 h-2 rounded-full border-2 border-[var(--muted-foreground)] shrink-0'
            }
          />
        )}
        <span
          data-ultra={isUltraActive ? 'true' : 'false'}
          data-extra={isExtraActive ? 'true' : 'false'}
          className="ultra-purple-text extra-neon-text font-semibold"
        >
          {activeModel.displayName} · {formatNativeEffectTitle(activeEffect)}
        </span>
        {activeModelBlocked && activeAvailability.badgeLabel !== null ? (
          <span
            data-testid={tid('model-effect-trigger-blocked-badge')}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--error)]/30 bg-[var(--error-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--error)]"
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
