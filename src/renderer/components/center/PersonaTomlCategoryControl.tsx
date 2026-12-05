import { useMemo, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_INPUT_COMPACT } from '../../styles/twTokens';
import {
  DISCUSSION_PERSONA_CATEGORY_SUGGESTIONS,
  formatPersonaCategoryLabel,
} from './personaCategoryHelpers';
import {
  applyPersonaCategoryToToml,
  readPersonaCategoriesFromToml,
} from './personaTomlCategoryHelpers';

export interface PersonaTomlCategoryControlProps {
  readonly tomlContent: string;
  readonly disabled: boolean;
  readonly onChangeToml: (nextToml: string) => void;
}

/**
 * 1-click category selector + custom category input inside Persona Settings TOML editor
 * that stays live-synchronized with top-level `categories = ["..."]`.
 */
export function PersonaTomlCategoryControl({
  tomlContent,
  disabled,
  onChangeToml,
}: PersonaTomlCategoryControlProps): ReactElement {
  const { t } = useTranslation();
  const currentCategories = useMemo(
    () => readPersonaCategoriesFromToml(tomlContent),
    [tomlContent],
  );
  const activeCategory = currentCategories[0] ?? '';

  const selectCategory = (nextCategory: string): void => {
    onChangeToml(applyPersonaCategoryToToml(tomlContent, nextCategory));
  };

  return (
    <div
      data-testid="persona-toml-category-control"
      className="space-y-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/50 p-3"
    >
      <div className="space-y-0.5">
        <div className="text-xs font-semibold text-[var(--foreground)]">
          {t('discussionSetup.personaCategoryControl.title')}
        </div>
        <p className="text-[11px] text-[var(--muted-foreground)]">
          {t('discussionSetup.personaCategoryControl.description')}
        </p>
      </div>

      <div
        role="group"
        aria-label={t('discussionSetup.personaCategoryControl.chipsAria')}
        data-testid="persona-toml-category-chips"
        className="flex flex-wrap items-center gap-1.5"
      >
        {DISCUSSION_PERSONA_CATEGORY_SUGGESTIONS.map((category) => {
          const isSelected = activeCategory === category;
          return (
            <button
              key={category}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              data-testid={`persona-toml-category-chip-${category}`}
              onClick={() => {
                selectCategory(category);
              }}
              className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                isSelected
                  ? 'border-[var(--link)] bg-[var(--link-soft)] text-[var(--link)]'
                  : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {formatPersonaCategoryLabel(category, t)}
            </button>
          );
        })}
      </div>

      <input
        type="text"
        data-testid="persona-toml-category-input"
        aria-label={t('discussionSetup.personaCategoryControl.customAria')}
        placeholder={t('discussionSetup.personaCategoryControl.customPlaceholder')}
        value={activeCategory}
        disabled={disabled}
        onChange={(event) => {
          selectCategory(event.target.value);
        }}
        className={TW_INPUT_COMPACT}
      />
    </div>
  );
}
