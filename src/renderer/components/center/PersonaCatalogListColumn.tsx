import { useMemo, useState, type ReactElement } from 'react';
import type { DiscussionPersonaItem } from '../../api/types';
import { ChevronDownIcon, CopyIcon, SearchIcon, TrashIcon } from '../icons/MonolineIcons';
import {
  extractPersonaCategories,
  filterPersonasByCategory,
  formatPersonaSubtitle,
} from './personaCategoryHelpers';

export interface PersonaCatalogListColumnProps {
  readonly personas: readonly DiscussionPersonaItem[];
  readonly busy: boolean;
  readonly onDelete: ((personaId: string) => Promise<void>) | undefined;
  readonly onLoadDerivedToml: (persona: DiscussionPersonaItem) => void;
}

export function PersonaCatalogListColumn({
  personas,
  busy,
  onDelete,
  onLoadDerivedToml,
}: PersonaCatalogListColumnProps): ReactElement {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const categories = useMemo(() => extractPersonaCategories(personas), [personas]);
  const effectiveCategory =
    selectedCategory === 'all' || categories.includes(selectedCategory) ? selectedCategory : 'all';

  const visiblePersonas = useMemo(() => {
    const byCategory = filterPersonasByCategory(personas, effectiveCategory);
    const normalizedQuery = query.trim().toLowerCase();
    if (normalizedQuery.length === 0) {
      return byCategory;
    }
    return byCategory.filter(
      (item) =>
        item.displayName.toLowerCase().includes(normalizedQuery) ||
        item.personaId.toLowerCase().includes(normalizedQuery) ||
        item.description.toLowerCase().includes(normalizedQuery),
    );
  }, [effectiveCategory, personas, query]);

  const toggleExpanded = (personaId: string): void => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(personaId)) {
        next.delete(personaId);
      } else {
        next.add(personaId);
      }
      return next;
    });
  };

  const handleDeleteClick = async (personaId: string): Promise<void> => {
    if (onDelete === undefined) {
      return;
    }
    setDeletingId(personaId);
    try {
      await onDelete(personaId);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex flex-col border-b border-[var(--card-border)] lg:col-span-5 lg:border-r lg:border-b-0">
      <div className="space-y-3 border-b border-[var(--card-border)] px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-[var(--foreground)]">등록된 페르소나</h4>
          <span
            data-testid="persona-catalog-count"
            className="text-xs font-medium text-[var(--muted-foreground)] tabular-nums"
          >
            {String(visiblePersonas.length)}개
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="relative sm:col-span-7">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
            <input
              type="search"
              data-testid="persona-search-input"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
              placeholder="이름으로 검색"
              aria-label="등록된 페르소나 검색"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-1.5 pr-3 pl-8 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--foreground)]/40 focus:outline-none"
            />
          </div>

          <div className="relative sm:col-span-5">
            <select
              data-testid="persona-category-select"
              aria-label="페르소나 분야 필터"
              value={effectiveCategory}
              onChange={(event) => {
                setSelectedCategory(event.target.value);
              }}
              className="w-full appearance-none rounded-xl border border-[var(--border)] bg-[var(--background)] py-1.5 pr-7 pl-3 text-xs text-[var(--foreground)] focus:border-[var(--foreground)]/40 focus:outline-none"
            >
              <option value="all">전체 분야</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
          </div>
        </div>
      </div>

      <div className="codex-scroll max-h-[520px] flex-1 divide-y divide-[var(--card-border)] overflow-y-auto">
        {visiblePersonas.length === 0 ? (
          <div
            data-testid="persona-catalog-empty"
            className="px-5 py-10 text-center text-xs text-[var(--muted-foreground)]"
          >
            조건에 일치하는 페르소나가 없습니다.
          </div>
        ) : (
          visiblePersonas.map((item) => {
            const expanded = expandedIds.has(item.personaId);
            const isDeleting = deletingId === item.personaId;
            return (
              <div
                key={item.personaId}
                data-testid={`discussion-persona-item-${item.personaId}`}
                className="transition-colors duration-150 hover:bg-[var(--sidebar)]/45"
              >
                <button
                  type="button"
                  data-testid={`toggle-persona-instructions-${item.personaId}`}
                  aria-expanded={expanded}
                  onClick={() => {
                    toggleExpanded(item.personaId);
                  }}
                  className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left focus:outline-none focus-visible:bg-[var(--sidebar)]/70"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="truncate text-[13px] font-semibold text-[var(--foreground)]">
                      {item.displayName}
                    </div>
                    <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                      {formatPersonaSubtitle(item)}
                    </div>
                    {item.seats !== null ? (
                      <div className="truncate font-mono text-[10px] text-[var(--muted-foreground)]">
                        {`A: ${item.seats.a} · 중재: ${item.seats.moderator} · B: ${item.seats.b}`}
                      </div>
                    ) : null}
                  </div>
                  <ChevronDownIcon
                    className={`size-3.5 shrink-0 text-[var(--muted-foreground)] transition-transform duration-150 ${
                      expanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {expanded ? (
                  <div
                    data-testid={`persona-instructions-preview-${item.personaId}`}
                    className="space-y-2.5 border-t border-[var(--card-border)] bg-[var(--background)]/70 px-5 py-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                        {`id = "${item.personaId}"`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          data-testid={`duplicate-persona-${item.personaId}`}
                          disabled={busy}
                          onClick={() => {
                            onLoadDerivedToml(item);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] disabled:opacity-50"
                        >
                          <CopyIcon className="size-3" />
                          <span>사본으로 편집</span>
                        </button>
                        {!item.builtIn && onDelete !== undefined ? (
                          <button
                            type="button"
                            data-testid={`delete-persona-${item.personaId}`}
                            disabled={busy || isDeleting}
                            onClick={() => {
                              void handleDeleteClick(item.personaId);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--error)]/35 bg-[var(--error-soft)] px-2 py-1 text-[11px] font-medium text-[var(--error)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
                          >
                            <TrashIcon className="size-3" />
                            <span>{isDeleting ? '삭제 중...' : '삭제'}</span>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                      {item.description}
                    </p>

                    <pre className="codex-scroll max-h-44 overflow-y-auto rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-3 font-mono text-[11px] leading-relaxed break-words whitespace-pre-wrap text-[var(--foreground)]">
                      {item.seats !== null
                        ? `[A]\n${item.seats.a}\n\n[중재자]\n${item.seats.moderator}\n\n[B]\n${item.seats.b}`
                        : item.instructions}
                    </pre>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-[var(--card-border)] bg-[var(--sidebar)]/45 px-5 py-3.5 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
        페르소나는 관점과 지침을 담습니다. 모델·조수·사용할 스킬은 토론실에서 선택합니다.
      </div>
    </div>
  );
}
