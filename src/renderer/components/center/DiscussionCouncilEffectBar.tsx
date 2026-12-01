import type { ReactElement } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { formatNativeEffectTitle } from '../../config/modelCatalog';
import { ExtraQuantumResonanceIcon, UltraHyperReasoningIcon } from './ModelEffectPicker';

export interface DiscussionCouncilEffectBarProps {
  readonly seatLabel: string;
  readonly effectTestIdSuffix: string;
  readonly effects: readonly string[];
  readonly selectedEffect: string;
  readonly disabled: boolean;
  readonly effectBurstKey: number;
  readonly onSelectEffect: (effect: string) => void;
}

function resolveEffectChipTone(eff: string, isSelected: boolean): string {
  if (isSelected) {
    return eff === 'ultra' || eff === 'extra'
      ? 'effect-slider-fill font-bold text-[var(--card)]'
      : 'bg-[var(--debate-ink)] font-semibold text-[var(--card)]';
  }
  if (eff === 'ultra') {
    return 'font-semibold text-[var(--full-access-purple)] hover:bg-[var(--full-access-purple-soft)]';
  }
  if (eff === 'extra') {
    return 'font-semibold text-[var(--link)] hover:bg-[var(--link-soft)]';
  }
  return 'font-medium text-[var(--debate-muted)] hover:bg-[var(--secondary)] hover:text-[var(--debate-ink)]';
}

function CouncilEffectCallout({
  effectTestIdSuffix,
  selectedEffect,
  effectBurstKey,
  reduceMotion,
}: {
  readonly effectTestIdSuffix: string;
  readonly selectedEffect: string;
  readonly effectBurstKey: number;
  readonly reduceMotion: boolean;
}): ReactElement | null {
  const entranceInitial = reduceMotion ? false : ({ opacity: 0, y: -4, scale: 0.98 } as const);

  if (selectedEffect === 'ultra') {
    return (
      <motion.div
        key={`ultra-${effectTestIdSuffix}-${String(effectBurstKey)}`}
        data-testid={`discussion-seat-ultra-effect-${effectTestIdSuffix}`}
        initial={entranceInitial}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex items-center justify-between gap-2 overflow-hidden rounded-xl border border-[var(--full-access-purple)]/45 bg-[var(--full-access-purple-soft)] px-2.5 py-1.5"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <UltraHyperReasoningIcon className="size-3.5 shrink-0 text-[var(--full-access-purple)]" />
          <span
            data-ultra="true"
            className="ultra-purple-text truncate font-mono text-[11px] font-bold tracking-tight"
          >
            ULTRA 과추론 활성
          </span>
        </span>
        <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--full-access-purple)]">
          Hyper Reasoning
        </span>
      </motion.div>
    );
  }

  if (selectedEffect === 'extra') {
    return (
      <motion.div
        key={`extra-${effectTestIdSuffix}-${String(effectBurstKey)}`}
        data-testid={`discussion-seat-extra-effect-${effectTestIdSuffix}`}
        initial={entranceInitial}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex items-center justify-between gap-2 overflow-hidden rounded-xl border border-[var(--link)]/45 bg-[var(--link-soft)] px-2.5 py-1.5"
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
            stroke="var(--extra-emerald)"
            strokeWidth="1.5"
          />
          <path
            className="extra-quantum-wave-2"
            d="M -20 14 Q 10 24, 40 14 T 100 14 T 160 14 T 220 14 T 280 14"
            fill="none"
            stroke="var(--extra-cyan)"
            strokeWidth="1.5"
          />
        </svg>
        <span className="relative z-10 inline-flex min-w-0 items-center gap-1.5">
          <ExtraQuantumResonanceIcon className="size-3.5 shrink-0 text-[var(--link)]" />
          <span
            data-extra="true"
            className="extra-neon-text truncate font-mono text-[11px] font-bold tracking-tight"
          >
            EXTRA HIGH 심층 추론
          </span>
        </span>
        <span className="relative z-10 shrink-0 font-mono text-[11px] font-semibold text-[var(--link)]">
          Quantum Resonance
        </span>
      </motion.div>
    );
  }

  return null;
}

export function DiscussionCouncilEffectBar({
  seatLabel,
  effectTestIdSuffix,
  effects,
  selectedEffect,
  disabled,
  effectBurstKey,
  onSelectEffect,
}: DiscussionCouncilEffectBarProps): ReactElement {
  const reduceMotion = useReducedMotion() === true;
  const isUltraActive = selectedEffect === 'ultra';
  const isExtraActive = selectedEffect === 'extra';

  return (
    <div className="space-y-1.5">
      <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
        추론 강도 (Effect)
      </span>

      <div
        role="group"
        aria-label={`${seatLabel} Effect 설정`}
        data-ultra={isUltraActive ? 'true' : 'false'}
        data-extra={isExtraActive ? 'true' : 'false'}
        className="ultra-slider-track extra-slider-track flex flex-wrap items-center gap-1 rounded-xl border border-[var(--debate-border)] bg-[var(--card)]/85 p-1"
      >
        {effects.map((eff) => {
          const isSelected = selectedEffect === eff;
          const effectTitle = formatNativeEffectTitle(eff);
          return (
            <button
              key={eff}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              aria-label={`${seatLabel} Effect ${effectTitle}`}
              data-ultra={isSelected && eff === 'ultra' ? 'true' : 'false'}
              data-extra={isSelected && eff === 'extra' ? 'true' : 'false'}
              onClick={() => {
                onSelectEffect(eff);
              }}
              className={`relative inline-flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1 text-center font-mono text-[11px] whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--link)] disabled:opacity-55 ${resolveEffectChipTone(eff, isSelected)}`}
            >
              {isSelected && eff === 'ultra' ? (
                <UltraHyperReasoningIcon className="size-3 shrink-0 text-[var(--card)]" />
              ) : isSelected && eff === 'extra' ? (
                <ExtraQuantumResonanceIcon className="size-3 shrink-0 text-[var(--card)]" />
              ) : null}
              <span>{effectTitle}</span>
            </button>
          );
        })}
      </div>

      <CouncilEffectCallout
        effectTestIdSuffix={effectTestIdSuffix}
        selectedEffect={selectedEffect}
        effectBurstKey={effectBurstKey}
        reduceMotion={reduceMotion}
      />
    </div>
  );
}
