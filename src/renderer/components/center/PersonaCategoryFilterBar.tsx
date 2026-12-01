import type { ReactElement } from 'react';
import type { DiscussionPersonaItem } from '../../api/types';
import { extractPersonaCategories } from './personaCategoryHelpers';

export interface PersonaCategoryFilterBarProps {
  readonly personas: readonly DiscussionPersonaItem[];
  readonly selectedCategory: string;
  readonly onSelectCategory: (category: string) => void;
}

export function PersonaCategoryBadges({
  categories,
}: {
  readonly categories?: readonly string[] | undefined;
}): ReactElement | null {
  const list = categories !== undefined && categories.length > 0 ? categories : ['미분류'];
  return (
    <>
      {list.map((cat) => (
        <span
          key={cat}
          className="rounded-full border border-[var(--card-border)] bg-[var(--background)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]"
        >
          {cat}
        </span>
      ))}
    </>
  );
}

export function PersonaCategoryFilterBar({
  personas,
  selectedCategory,
  onSelectCategory,
}: PersonaCategoryFilterBarProps): ReactElement | null {
  const categories = extractPersonaCategories(personas);
  if (categories.length === 0) {
    return null;
  }
  return (
    <div
      data-testid="persona-category-filter-bar"
      role="group"
      aria-label="페르소나 카테고리 필터"
      className="flex flex-wrap items-center gap-1.5"
    >
      <button
        type="button"
        data-testid="persona-category-tab-all"
        aria-pressed={selectedCategory === 'all'}
        onClick={() => {
          onSelectCategory('all');
        }}
        className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
          selectedCategory === 'all'
            ? 'border-[var(--link)]/45 bg-[var(--link-soft)] text-[var(--foreground)]'
            : 'border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
        }`}
      >
        전체
      </button>
      {categories.map((cat) => {
        const active = selectedCategory === cat;
        return (
          <button
            key={cat}
            type="button"
            data-testid={`persona-category-tab-${cat}`}
            aria-pressed={active}
            onClick={() => {
              onSelectCategory(cat);
            }}
            className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
              active
                ? 'border-[var(--link)]/45 bg-[var(--link-soft)] text-[var(--foreground)]'
                : 'border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            {cat}
          </button>
        );
      })}
    </div>
  );
}
