import type { ReactElement } from 'react';
import { useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { formatNativeEffectTitle, type ModelProviderFamilyTab } from '../../config/modelCatalog';
import { DiscussionEffectCallout, DiscussionEffectChipIcon } from './ModelEffectVisuals';
import {
  resolveDiscussionEffectChipTone,
  resolveMaxEffectVariant,
} from './modelEffectStyles';

export interface DiscussionCouncilEffectBarProps {
  readonly seatLabel: string;
  readonly effectTestIdSuffix: string;
  readonly effects: readonly string[];
  readonly selectedEffect: string;
  readonly provider?: ModelProviderFamilyTab | undefined;
  readonly disabled: boolean;
  readonly effectBurstKey: number;
  readonly onSelectEffect: (effect: string) => void;
}

export function DiscussionCouncilEffectBar({
  seatLabel,
  effectTestIdSuffix,
  effects,
  selectedEffect,
  provider = 'codex',
  disabled,
  effectBurstKey,
  onSelectEffect,
}: DiscussionCouncilEffectBarProps): ReactElement {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() === true;
  const isUltraActive = selectedEffect === 'ultra';
  const isExtraActive = selectedEffect === 'extra';
  const maxVariant = resolveMaxEffectVariant(selectedEffect, provider);

  return (
    <div className="space-y-1.5">
      <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
        {t('discussionSetup.effectBar.title')}
      </span>

      <div
        role="group"
        aria-label={t('discussionSetup.effectBar.groupAria', { seat: seatLabel })}
        data-ultra={isUltraActive ? 'true' : 'false'}
        data-extra={isExtraActive ? 'true' : 'false'}
        data-max={maxVariant ?? 'false'}
        className="ultra-slider-track extra-slider-track max-slider-track flex flex-wrap items-center gap-1 rounded-xl border border-[var(--debate-border)] bg-[var(--card)]/85 p-1"
      >
        {effects.map((eff) => {
          const isSelected = selectedEffect === eff;
          const chipMaxVariant = isSelected ? resolveMaxEffectVariant(eff, provider) : null;
          const effectTitle = formatNativeEffectTitle(eff);
          return (
            <button
              key={eff}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              aria-label={t('discussionSetup.effectBar.chipAria', { seat: seatLabel, effect: effectTitle })}
              data-ultra={isSelected && eff === 'ultra' ? 'true' : 'false'}
              data-extra={isSelected && eff === 'extra' ? 'true' : 'false'}
              data-max={chipMaxVariant ?? 'false'}
              onClick={() => {
                onSelectEffect(eff);
              }}
              className={`relative inline-flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1 text-center font-mono text-[11px] whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--link)] disabled:opacity-55 ${resolveDiscussionEffectChipTone(eff, isSelected, provider)}`}
            >
              <DiscussionEffectChipIcon effect={eff} isSelected={isSelected} provider={provider} />
              <span>{effectTitle}</span>
            </button>
          );
        })}
      </div>

      <DiscussionEffectCallout
        testIdSuffix={effectTestIdSuffix}
        selectedEffect={selectedEffect}
        provider={provider}
        effectBurstKey={effectBurstKey}
        reduceMotion={reduceMotion}
      />
    </div>
  );
}
