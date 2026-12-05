import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { DiscussionPersonaItem } from '../../api/types';
import { SearchIcon } from '../icons/MonolineIcons';
import { PersonaCatalogPackRow, PersonaCatalogPersonaRow } from './PersonaCatalogRows';
import {
  extractPersonaCategories,
  filterPersonasByCategory,
  formatPersonaCategoryLabel,
  isPackPersona,
} from './personaCategoryHelpers';

export type PersonaCatalogView = 'personas' | 'packs';

export interface PersonaCatalogListColumnProps {
  readonly personas: readonly DiscussionPersonaItem[];
  readonly busy: boolean;
  readonly view: PersonaCatalogView;
  /** Pack currently loaded in the builder, highlighted in the pack list. */
  readonly activePackId?: string | null | undefined;
  /** Custom single persona currently open for in-place TOML editing. */
  readonly activeEditingPersonaId?: string | null | undefined;
  readonly onChangeView: (view: PersonaCatalogView) => void;
  readonly onDelete: ((personaId: string) => Promise<void>) | undefined;
  readonly onEditPersona?: ((persona: DiscussionPersonaItem) => void) | undefined;
  readonly onLoadDerivedToml: (persona: DiscussionPersonaItem) => void;
  readonly onOpenPackInBuilder?: ((pack: DiscussionPersonaItem) => void) | undefined;
}

export function PersonaCatalogListColumn({
  personas,
  busy,
  view,
  activePackId,
  activeEditingPersonaId,
  onChangeView,
  onDelete,
  onEditPersona,
  onLoadDerivedToml,
  onOpenPackInBuilder,
}: PersonaCatalogListColumnProps): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const packs = useMemo(() => personas.filter(isPackPersona), [personas]);
  const singles = useMemo(() => personas.filter((item) => !isPackPersona(item)), [personas]);
  const source = view === 'packs' ? packs : singles;
  const nameById = useMemo(() => new Map(personas.map((item) => [item.personaId, item.displayName])), [personas]);

  const categories = useMemo(() => extractPersonaCategories(source), [source]);
  const effectiveCategory =
    selectedCategory === 'all' || categories.includes(selectedCategory) ? selectedCategory : 'all';

  const visiblePersonas = useMemo(() => {
    const byCategory = filterPersonasByCategory(source, effectiveCategory);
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
  }, [effectiveCategory, source, query]);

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

  const tabs: readonly { readonly id: PersonaCatalogView; readonly label: string; readonly count: number }[] = [
    { id: 'personas', label: t('discussionSetup.catalog.tabPersonas'), count: singles.length },
    { id: 'packs', label: t('discussionSetup.catalog.tabPacks'), count: packs.length },
  ];

  return (
    <div className="flex flex-col border-b border-[var(--card-border)] lg:sticky lg:top-0 lg:col-span-5 lg:max-h-[calc(100vh-7rem)] lg:border-b-0">
      <div className="space-y-3 border-b border-[var(--card-border)] px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <div
            role="group"
            aria-label={t('discussionSetup.catalog.tabsAria')}
            className="inline-flex items-center gap-0.5 rounded-xl bg-[var(--secondary)] p-0.5"
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`persona-catalog-tab-${tab.id}`}
                aria-pressed={view === tab.id}
                onClick={() => {
                  if (tab.id === view) return;
                  // Search text and category belong to one list; carrying them across tabs hides rows silently.
                  setQuery('');
                  setSelectedCategory('all');
                  onChangeView(tab.id);
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  view === tab.id
                    ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  data-testid={`persona-catalog-tab-${tab.id}-count`}
                  className="text-[11px] text-[var(--muted-foreground)] tabular-nums"
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
          <span
            data-testid="persona-catalog-count"
            className="text-xs font-medium text-[var(--muted-foreground)] tabular-nums"
          >
            {t('discussionSetup.catalog.count', { total: String(visiblePersonas.length) })}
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
              placeholder={t('discussionSetup.catalog.searchPlaceholder')}
              aria-label={t(view === 'packs' ? 'discussionSetup.catalog.searchPacksAria' : 'discussionSetup.catalog.searchAria')}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-1.5 pr-3 pl-8 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--foreground)]/40 focus:outline-none"
            />
          </div>

          <div className="relative sm:col-span-5">
            <select
              data-testid="persona-category-select"
              aria-label={t('discussionSetup.catalog.categoryAria')}
              value={effectiveCategory}
              onChange={(event) => {
                setSelectedCategory(event.target.value);
              }}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-1.5 pr-2.5 pl-3 text-xs text-[var(--foreground)] focus:border-[var(--foreground)]/40 focus:outline-none"
            >
              <option value="all">{t('discussionSetup.catalog.allCategories')}</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {formatPersonaCategoryLabel(category, t)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="codex-scroll max-h-[520px] min-h-0 flex-1 divide-y divide-[var(--card-border)] overflow-y-auto lg:max-h-none">
        {visiblePersonas.length === 0 ? (
          <div
            data-testid="persona-catalog-empty"
            className="px-5 py-10 text-center text-xs text-[var(--muted-foreground)]"
          >
            {t(view === 'packs' ? 'discussionSetup.catalog.packsEmpty' : 'discussionSetup.catalog.empty')}
          </div>
        ) : (
          visiblePersonas.map((item) =>
            view === 'packs' ? (
              <PersonaCatalogPackRow
                key={item.personaId}
                pack={item}
                nameById={nameById}
                active={activePackId === item.personaId}
                busy={busy}
                deleting={deletingId === item.personaId}
                canDelete={!item.builtIn && onDelete !== undefined}
                onOpen={
                  onOpenPackInBuilder === undefined
                    ? undefined
                    : () => {
                        onOpenPackInBuilder(item);
                      }
                }
                onDuplicate={() => {
                  onLoadDerivedToml(item);
                }}
                onDelete={() => {
                  void handleDeleteClick(item.personaId);
                }}
              />
            ) : (
              <PersonaCatalogPersonaRow
                key={item.personaId}
                item={item}
                expanded={expandedIds.has(item.personaId)}
                isEditing={activeEditingPersonaId === item.personaId}
                busy={busy}
                deleting={deletingId === item.personaId}
                canDelete={!item.builtIn && onDelete !== undefined}
                onToggle={() => {
                  toggleExpanded(item.personaId);
                }}
                onEdit={
                  !item.builtIn && onEditPersona !== undefined
                    ? () => {
                        onEditPersona(item);
                      }
                    : undefined
                }
                onDuplicate={() => {
                  onLoadDerivedToml(item);
                }}
                onDelete={() => {
                  void handleDeleteClick(item.personaId);
                }}
              />
            ),
          )
        )}
      </div>

      <div className="shrink-0 rounded-bl-2xl border-t border-[var(--card-border)] px-5 py-3 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
        {t(view === 'packs' ? 'discussionSetup.catalog.packFooter' : 'discussionSetup.catalog.footer')}
      </div>
    </div>
  );
}
