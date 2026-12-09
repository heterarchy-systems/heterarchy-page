import { useId, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { OBLIGATION_STARS_MAX } from '../../../api/organizationMissionWire';
import { StarIcon } from '../../icons/MonolineIcons';

const STARS = Array.from({ length: OBLIGATION_STARS_MAX }, (_, index) => index + 1);

/** Difficulty picker: five native radio buttons drawn as stars, so arrow keys and screen readers work as usual. */
export function DifficultyStarsInput(props: {
  readonly label: string;
  readonly hint: string;
  /** Stars chosen, or null when the row holds no valid star count (new or carried over from an older plan). */
  readonly value: number | null;
  readonly onChange: (stars: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  const name = useId();
  const chosen = props.value ?? 0;
  return (
    <fieldset title={props.hint} className="space-y-1">
      <legend className="block text-[11px] font-medium text-[var(--muted-foreground)]">{props.label}</legend>
      <div className="flex h-9 items-center">
        {STARS.map((stars) => (
          <label
            key={stars}
            className="inline-flex h-9 w-6 items-center justify-center rounded-lg text-[var(--warning)] cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--link)]"
          >
            <input
              type="radio"
              name={name}
              value={stars}
              checked={stars === props.value}
              aria-label={t('organizationMission.plan.starsOption', { count: stars, maxStars: OBLIGATION_STARS_MAX })}
              onChange={() => {
                props.onChange(stars);
              }}
              className="sr-only"
            />
            <StarIcon className="w-4 h-4" filled={stars <= chosen} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * An obligation's difficulty as stars. In a plan from before difficulty stars (`legacy`, decided once per
 * plan) every weight reads as an earlier weight, so one plan never mixes stars and weights.
 */
export function DifficultyStars({ weight, legacy }: { readonly weight: number; readonly legacy: boolean }): ReactElement {
  const { t } = useTranslation();
  if (legacy) {
    return <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">{t('organizationMission.work.legacyWeight', { weight })}</span>;
  }
  return (
    <span role="img" aria-label={t('organizationMission.work.weight', { weight, maxStars: OBLIGATION_STARS_MAX })} className="inline-flex items-center text-[var(--warning)]">
      {STARS.map((stars) => <StarIcon key={stars} className="w-3 h-3" filled={stars <= weight} />)}
    </span>
  );
}
