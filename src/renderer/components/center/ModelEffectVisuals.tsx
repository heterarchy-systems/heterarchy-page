import type { ReactElement } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { ModelProviderFamilyTab } from '../../config/modelCatalog';
import {
  resolveExtraEffectVariant,
  resolveMaxEffectVariant,
  type ExtraEffectVariant,
  type MaxEffectVariant,
} from './modelEffectStyles';

/** Monoline SVG Neural Hyper-Reasoning emblem for GPT Ultra & Codex Max modes. */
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

/** Monoline SVG 1s² Helium Spectral emblem for Gemini Helium 'Extra High' mode. */
export function HeliumSpectralIcon({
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
      <g className="helium-orbital-ring-a">
        <ellipse cx="10" cy="10" rx="7.6" ry="3.5" transform="rotate(-35 10 10)" />
        <circle cx="16.2" cy="5.6" r="1.15" fill="currentColor" stroke="none" />
      </g>
      <g className="helium-orbital-ring-b">
        <ellipse cx="10" cy="10" rx="7.6" ry="3.5" transform="rotate(35 10 10)" />
        <circle cx="3.8" cy="14.4" r="1.15" fill="currentColor" stroke="none" />
      </g>
      <circle className="helium-orbital-core" cx="10" cy="10" r="1.85" fill="currentColor" />
    </svg>
  );
}

/** Monoline SVG Solar Spark Corona emblem for Claude Code 'max' mode. */
export function ClaudeMaxSolarIcon({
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
      <g className="claude-max-corona">
        <line x1="10" y1="2.2" x2="10" y2="5.4" />
        <line x1="10" y1="14.6" x2="10" y2="17.8" />
        <line x1="2.2" y1="10" x2="5.4" y2="10" />
        <line x1="14.6" y1="10" x2="17.8" y2="10" />
        <line x1="4.5" y1="4.5" x2="6.7" y2="6.7" />
        <line x1="13.3" y1="13.3" x2="15.5" y2="15.5" />
        <line x1="15.5" y1="4.5" x2="13.3" y2="6.7" />
        <line x1="6.7" y1="13.3" x2="4.5" y2="15.5" />
      </g>
      <circle className="claude-max-core" cx="10" cy="10" r="2.2" fill="currentColor" />
    </svg>
  );
}

export interface ElectricBoltIconProps {
  readonly className?: string;
  readonly active?: boolean;
  /** Increments on every Fast Mode activation; remounts the SVG to replay the crackle. */
  readonly burstKey?: number;
  readonly provider?: ModelProviderFamilyTab;
}

/** Monoline lightning bolt with diagonal sky-strike impact followed by electric arc crackle. */
export function ElectricBoltIcon({
  className = 'w-4 h-4',
  active = false,
  burstKey = 0,
  provider,
}: ElectricBoltIconProps): ReactElement {
  return (
    <svg
      key={burstKey}
      viewBox="0 0 20 20"
      fill="none"
      className={`electric-bolt ${className}`}
      data-active={active ? 'true' : 'false'}
      data-burst={burstKey > 0 ? 'true' : 'false'}
      data-provider={provider}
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

export function EffectLeadingIcon({
  isUltraActive,
  isExtraActive,
  extraVariant,
  maxVariant,
  sizeClass,
  fallbackDotClass,
}: {
  readonly isUltraActive: boolean;
  readonly isExtraActive: boolean;
  readonly extraVariant?: ExtraEffectVariant | undefined;
  readonly maxVariant: MaxEffectVariant;
  readonly sizeClass: string;
  readonly fallbackDotClass?: string | undefined;
}): ReactElement | null {
  if (maxVariant === 'claude') {
    return <ClaudeMaxSolarIcon className={`${sizeClass} text-[var(--claude-orange)] shrink-0`} />;
  }
  if (isUltraActive || maxVariant === 'codex') {
    return (
      <UltraHyperReasoningIcon
        className={`${sizeClass} text-[var(--full-access-purple)] shrink-0`}
      />
    );
  }
  if (isExtraActive) {
    if (extraVariant === 'helium') {
      return <HeliumSpectralIcon className={`${sizeClass} text-[var(--helium-rose)] shrink-0`} />;
    }
    return <ExtraQuantumResonanceIcon className={`${sizeClass} text-[var(--link)] shrink-0`} />;
  }
  if (fallbackDotClass !== undefined) {
    return <span className={fallbackDotClass} />;
  }
  return null;
}

export function EffectSliderFillOverlay({
  effectiveFastMode,
  isExtraActive,
  extraVariant,
  maxVariant,
  provider,
  tid,
}: {
  readonly effectiveFastMode: boolean;
  readonly isExtraActive: boolean;
  readonly extraVariant?: ExtraEffectVariant | undefined;
  readonly maxVariant: MaxEffectVariant;
  readonly provider: ModelProviderFamilyTab;
  readonly tid: (base: string) => string;
}): ReactElement | null {
  if (effectiveFastMode) {
    const isClaude = provider === 'claude';
    return (
      <svg
        data-testid={tid('fast-mode-speed-animation')}
        data-provider={provider}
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
          stroke={isClaude ? '#fed7aa' : '#67e8f9'}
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
          stroke={isClaude ? '#fb923c' : '#fcd34d'}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (maxVariant === 'claude') {
    return (
      <svg
        data-testid={tid('max-solar-wave-animation')}
        viewBox="0 0 240 32"
        preserveAspectRatio="none"
        className="w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <path
          className="max-solar-wave-1"
          d="M -20 16 Q 10 5, 40 16 T 100 16 T 160 16 T 220 16 T 280 16"
          fill="none"
          stroke="#fed7aa"
          strokeWidth="1.5"
          strokeOpacity="0.72"
        />
        <path
          className="max-solar-wave-2"
          d="M -20 16 Q 10 27, 40 16 T 100 16 T 160 16 T 220 16 T 280 16"
          fill="none"
          stroke="#fbbf24"
          strokeWidth="1.5"
          strokeOpacity="0.72"
        />
      </svg>
    );
  }

  if (isExtraActive) {
    const isHelium = extraVariant === 'helium';
    return (
      <svg
        data-testid={tid('extra-quantum-wave-animation')}
        data-extra-variant={isHelium ? 'helium' : 'quantum'}
        viewBox="0 0 240 32"
        preserveAspectRatio="none"
        className="w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <path
          className="extra-quantum-wave-1"
          d="M -20 16 Q 10 5, 40 16 T 100 16 T 160 16 T 220 16 T 280 16"
          fill="none"
          stroke={isHelium ? '#fda4af' : '#a7f3d0'}
          strokeWidth="1.5"
          strokeOpacity="0.65"
        />
        <path
          className="extra-quantum-wave-2"
          d="M -20 16 Q 10 27, 40 16 T 100 16 T 160 16 T 220 16 T 280 16"
          fill="none"
          stroke={isHelium ? '#fcd34d' : '#67e8f9'}
          strokeWidth="1.5"
          strokeOpacity="0.65"
        />
      </svg>
    );
  }

  return null;
}

export function EffectStatusBanner({
  isUltraActive,
  isExtraActive,
  extraVariant,
  maxVariant,
  tid,
}: {
  readonly isUltraActive: boolean;
  readonly isExtraActive: boolean;
  readonly extraVariant?: ExtraEffectVariant | undefined;
  readonly maxVariant: MaxEffectVariant;
  readonly tid: (base: string) => string;
}): ReactElement | null {
  const { t } = useTranslation();
  if (isUltraActive) {
    return (
      <div
        data-testid={tid('ultra-active-status-banner')}
        className="flex flex-wrap items-center justify-between overflow-hidden mt-1.5 px-2.5 py-1.5 gap-x-2 gap-y-1 rounded-xl border border-[var(--full-access-purple)]/45 bg-[var(--full-access-purple-soft)]"
      >
        <span
          data-ultra="true"
          className="ultra-purple-text min-w-0 text-[11px] font-bold tracking-tight"
        >
          {t('discussionSetup.effectVisuals.ultraRunning')}
        </span>
        <span className="shrink-0 text-[11px] font-semibold text-[var(--full-access-purple)]">
          {t('discussionSetup.effectVisuals.fullAccessDelegated')}
        </span>
      </div>
    );
  }

  if (maxVariant === 'claude') {
    return (
      <div
        data-testid={tid('max-active-status-banner')}
        data-max="claude"
        className="flex flex-wrap items-center justify-between overflow-hidden mt-1.5 px-2.5 py-1.5 gap-x-2 gap-y-1 rounded-xl border border-[var(--claude-orange)]/45 bg-[var(--claude-orange-soft)]"
      >
        <span
          data-max="claude"
          className="max-orange-text min-w-0 text-[11px] font-bold tracking-tight"
        >
          {t('discussionSetup.effectVisuals.maxRunning')}
        </span>
        <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--claude-orange-vivid)]">
          Claude Max Reasoning
        </span>
      </div>
    );
  }

  if (maxVariant === 'codex') {
    return (
      <div
        data-testid={tid('max-active-status-banner')}
        data-max="codex"
        className="flex flex-wrap items-center justify-between overflow-hidden mt-1.5 px-2.5 py-1.5 gap-x-2 gap-y-1 rounded-xl border border-[var(--full-access-purple)]/45 bg-[var(--full-access-purple-soft)]"
      >
        <span
          data-max="codex"
          className="ultra-purple-text min-w-0 text-[11px] font-bold tracking-tight"
        >
          {t('discussionSetup.effectVisuals.maxRunning')}
        </span>
        <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--full-access-purple)]">
          Codex Max Reasoning
        </span>
      </div>
    );
  }

  if (isExtraActive) {
    const isHelium = extraVariant === 'helium';
    const variantAttr = isHelium ? 'helium' : 'quantum';
    return (
      <div
        data-testid={tid('extra-active-status-banner')}
        data-extra-variant={variantAttr}
        className={`flex flex-wrap items-center justify-between overflow-hidden mt-1.5 px-2.5 py-1.5 gap-x-2 gap-y-1 rounded-xl border ${
          isHelium
            ? 'border-[var(--helium-rose)]/45 bg-[var(--helium-rose-soft)]'
            : 'border-[var(--link)]/45 bg-[var(--link-soft)]'
        }`}
      >
        <span
          data-extra="true"
          data-extra-variant={variantAttr}
          className="extra-neon-text min-w-0 text-[11px] font-bold tracking-tight"
        >
          {t('discussionSetup.effectVisuals.extraRunning')}
        </span>
        <span
          className={`shrink-0 font-mono text-[11px] font-semibold ${
            isHelium ? 'text-[var(--helium-rose-deep)]' : 'text-[var(--link)]'
          }`}
        >
          {isHelium ? 'Helium Spectral Synthesis' : 'Quantum Deep Synthesis'}
        </span>
      </div>
    );
  }

  return null;
}

export function DiscussionSeatEffectEmblem({
  effect,
  provider,
  modelId,
  className = 'size-3.5 shrink-0',
}: {
  readonly effect: string;
  readonly provider?: ModelProviderFamilyTab | undefined;
  readonly modelId?: string | undefined;
  readonly className?: string | undefined;
}): ReactElement | null {
  const maxVariant = resolveMaxEffectVariant(effect, provider, modelId);
  if (maxVariant === 'claude') {
    return <ClaudeMaxSolarIcon className={`${className} text-[var(--claude-orange)]`} />;
  }
  if (effect === 'ultra' || maxVariant === 'codex') {
    return <UltraHyperReasoningIcon className={`${className} text-[var(--full-access-purple)]`} />;
  }
  const extraVariant = resolveExtraEffectVariant(effect, modelId);
  if (extraVariant === 'helium') {
    return <HeliumSpectralIcon className={`${className} text-[var(--helium-rose)]`} />;
  }
  if (extraVariant === 'quantum') {
    return <ExtraQuantumResonanceIcon className={`${className} text-[var(--link)]`} />;
  }
  return null;
}

function DiscussionExtraEffectCallout({
  testIdSuffix,
  extraVariant,
  effectBurstKey,
  reduceMotion,
  activeLabel,
}: {
  readonly testIdSuffix: string;
  readonly extraVariant: 'helium' | 'quantum';
  readonly effectBurstKey: number;
  readonly reduceMotion: boolean;
  readonly activeLabel: string;
}): ReactElement {
  const isHelium = extraVariant === 'helium';
  const entranceInitial = reduceMotion ? false : { opacity: 0, y: -4, scale: 0.98 };
  return (
    <motion.div
      key={`extra-${extraVariant}-${testIdSuffix}-${String(effectBurstKey)}`}
      data-testid={`discussion-seat-extra-effect-${testIdSuffix}`}
      data-extra="true"
      data-extra-variant={extraVariant}
      initial={entranceInitial}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className={`relative flex items-center justify-between gap-2 overflow-hidden rounded-xl border px-2.5 py-1.5 ${
        isHelium
          ? 'border-[var(--helium-rose)]/45 bg-[var(--helium-rose-soft)]'
          : 'border-[var(--link)]/45 bg-[var(--link-soft)]'
      }`}
    >
      <svg
        viewBox="0 0 240 28"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-45"
      >
        <path
          className="extra-quantum-wave-1"
          d="M -20 14 Q 10 4, 40 14 T 100 14 T 160 14 T 220 14 T 280 14"
          fill="none"
          stroke={isHelium ? 'var(--helium-extra-coral)' : 'var(--extra-emerald)'}
          strokeWidth="1.5"
        />
        <path
          className="extra-quantum-wave-2"
          d="M -20 14 Q 10 24, 40 14 T 100 14 T 160 14 T 220 14 T 280 14"
          fill="none"
          stroke={isHelium ? 'var(--helium-extra-d3-gold)' : 'var(--extra-cyan)'}
          strokeWidth="1.5"
        />
      </svg>
      <span className="relative z-10 inline-flex min-w-0 items-center gap-1.5">
        {isHelium ? (
          <HeliumSpectralIcon className="size-3.5 shrink-0 text-[var(--helium-rose)]" />
        ) : (
          <ExtraQuantumResonanceIcon className="size-3.5 shrink-0 text-[var(--link)]" />
        )}
        <span
          data-extra="true"
          data-extra-variant={extraVariant}
          className="extra-neon-text truncate text-[11px] font-bold tracking-tight"
        >
          {activeLabel}
        </span>
      </span>
      <span
        className={`relative z-10 shrink-0 font-mono text-[11px] font-semibold ${
          isHelium ? 'text-[var(--helium-rose-deep)]' : 'text-[var(--link)]'
        }`}
      >
        {isHelium ? 'Helium Spectral' : 'Quantum Resonance'}
      </span>
    </motion.div>
  );
}

export function DiscussionEffectCallout({
  testIdSuffix,
  selectedEffect,
  provider = 'codex',
  modelId,
  effectBurstKey,
  reduceMotion,
}: {
  readonly testIdSuffix: string;
  readonly selectedEffect: string;
  readonly provider?: ModelProviderFamilyTab | undefined;
  readonly modelId?: string | undefined;
  readonly effectBurstKey: number;
  readonly reduceMotion: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const entranceInitial = reduceMotion ? false : { opacity: 0, y: -4, scale: 0.98 };
  const maxVariant = resolveMaxEffectVariant(selectedEffect, provider, modelId);
  const extraVariant = resolveExtraEffectVariant(selectedEffect, modelId);

  if (selectedEffect === 'ultra') {
    return (
      <motion.div
        key={`ultra-${testIdSuffix}-${String(effectBurstKey)}`}
        data-testid={`discussion-seat-ultra-effect-${testIdSuffix}`}
        initial={entranceInitial}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex items-center justify-between gap-2 overflow-hidden rounded-xl border border-[var(--full-access-purple)]/45 bg-[var(--full-access-purple-soft)] px-2.5 py-1.5"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <UltraHyperReasoningIcon className="size-3.5 shrink-0 text-[var(--full-access-purple)]" />
          <span
            data-ultra="true"
            className="ultra-purple-text truncate text-[11px] font-bold tracking-tight"
          >
            {t('discussionSetup.effectVisuals.ultraActive')}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--full-access-purple)]">
          Hyper Reasoning
        </span>
      </motion.div>
    );
  }

  if (maxVariant === 'claude') {
    return (
      <motion.div
        key={`max-claude-${testIdSuffix}-${String(effectBurstKey)}`}
        data-testid={`discussion-seat-max-effect-${testIdSuffix}`}
        data-max="claude"
        initial={entranceInitial}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex items-center justify-between gap-2 overflow-hidden rounded-xl border border-[var(--claude-orange)]/45 bg-[var(--claude-orange-soft)] px-2.5 py-1.5"
      >
        <svg
          viewBox="0 0 240 28"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-45"
        >
          <path
            className="max-solar-wave-1"
            d="M -20 14 Q 10 4, 40 14 T 100 14 T 160 14 T 220 14 T 280 14"
            fill="none"
            stroke="var(--claude-max-amber)"
            strokeWidth="1.5"
          />
          <path
            className="max-solar-wave-2"
            d="M -20 14 Q 10 24, 40 14 T 100 14 T 160 14 T 220 14 T 280 14"
            fill="none"
            stroke="var(--claude-max-gold)"
            strokeWidth="1.5"
          />
        </svg>
        <span className="relative z-10 inline-flex min-w-0 items-center gap-1.5">
          <ClaudeMaxSolarIcon className="size-3.5 shrink-0 text-[var(--claude-orange)]" />
          <span
            data-max="claude"
            className="max-orange-text truncate text-[11px] font-bold tracking-tight"
          >
            {t('discussionSetup.effectVisuals.maxActive')}
          </span>
        </span>
        <span className="relative z-10 shrink-0 font-mono text-[11px] font-semibold text-[var(--claude-orange-vivid)]">
          Claude Max
        </span>
      </motion.div>
    );
  }

  if (maxVariant === 'codex') {
    return (
      <motion.div
        key={`max-codex-${testIdSuffix}-${String(effectBurstKey)}`}
        data-testid={`discussion-seat-max-effect-${testIdSuffix}`}
        data-max="codex"
        initial={entranceInitial}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex items-center justify-between gap-2 overflow-hidden rounded-xl border border-[var(--full-access-purple)]/45 bg-[var(--full-access-purple-soft)] px-2.5 py-1.5"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <UltraHyperReasoningIcon className="size-3.5 shrink-0 text-[var(--full-access-purple)]" />
          <span
            data-max="codex"
            className="ultra-purple-text truncate text-[11px] font-bold tracking-tight"
          >
            {t('discussionSetup.effectVisuals.maxActive')}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--full-access-purple)]">
          Codex Max
        </span>
      </motion.div>
    );
  }

  if (extraVariant !== null) {
    return (
      <DiscussionExtraEffectCallout
        testIdSuffix={testIdSuffix}
        extraVariant={extraVariant}
        effectBurstKey={effectBurstKey}
        reduceMotion={reduceMotion}
        activeLabel={t('discussionSetup.effectVisuals.extraActive')}
      />
    );
  }

  return null;
}
