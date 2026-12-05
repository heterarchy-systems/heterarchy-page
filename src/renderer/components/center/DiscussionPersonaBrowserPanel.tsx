import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { DiscussionPersonaItem } from '../../api/types';
import type { AgentProfileView } from '../types/uiModels';
import {
  CheckIcon,
  ExternalLinkIcon,
  PlusIcon,
  SearchIcon,
} from '../icons/MonolineIcons';
import { formatPersonaDefaultBindingBadge } from './discussionSeatProfileBinding';
import {
  extractPersonaCategories,
  filterPersonasByCategory,
  formatPersonaCategoryLabel,
  matchesPersonaCategory,
  primaryPersonaCategory,
} from './personaCategoryHelpers';

export type PersonaBrowserTab = 'personas' | 'packs';
export type PersonaRoleFilter = 'debater' | 'moderator' | 'all';

export interface DiscussionPersonaBrowserPanelProps {
  readonly activeTab: PersonaBrowserTab;
  readonly onChangeTab: (tab: PersonaBrowserTab) => void;
  readonly roleFilter: PersonaRoleFilter;
  readonly onChangeRoleFilter: (filter: PersonaRoleFilter) => void;
  readonly activeTargetLabel: string | null;
  readonly onClearTarget: () => void;
  readonly individualPersonas: readonly DiscussionPersonaItem[];
  readonly triadPersonas: readonly DiscussionPersonaItem[];
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly assignedPersonaIds: ReadonlySet<string>;
  readonly selectedTriadPersonaId: string | null;
  readonly canAddMoreDebaters: boolean;
  readonly onAssignPersona: (persona: DiscussionPersonaItem) => void;
  readonly onApplyTriadPersona: (triad: DiscussionPersonaItem) => void;
  readonly onCreatePack?: (() => void) | undefined;
  readonly onEditPack?: ((pack: DiscussionPersonaItem) => void) | undefined;
  readonly onClonePack?: ((pack: DiscussionPersonaItem) => void) | undefined;
  readonly onDeletePack?: ((personaId: string) => Promise<void> | void) | undefined;
  readonly onOpenPersonaSettings?: (() => void) | undefined;
}

function isModeratorPersona(persona: DiscussionPersonaItem): boolean {
  return persona.roleScope === 'moderator';
}

function matchesRoleFilter(
  persona: DiscussionPersonaItem,
  filter: PersonaRoleFilter,
): boolean {
  if (filter === 'all') {
    return true;
  }
  if (filter === 'moderator') {
    return persona.roleScope === 'moderator' || persona.roleScope === 'any';
  }
  return (
    persona.roleScope === 'debater' ||
    persona.roleScope === 'any' ||
    persona.roleScope === 'a' ||
    persona.roleScope === 'b' ||
    persona.roleScope === 'c' ||
    persona.roleScope === 'd' ||
    persona.roleScope === 'e'
  );
}

function matchesSearchQuery(persona: DiscussionPersonaItem, query: string): boolean {
  if (query.length === 0) {
    return true;
  }
  return (
    persona.displayName.toLowerCase().includes(query) ||
    persona.description.toLowerCase().includes(query) ||
    persona.personaId.toLowerCase().includes(query)
  );
}

function CategoryFilterChipsBar({
  testId,
  ariaLabel,
  categories,
  selectedCategory,
  onSelectCategory,
}: {
  readonly testId: string;
  readonly ariaLabel?: string | undefined;
  readonly categories: readonly string[];
  readonly selectedCategory: string;
  readonly onSelectCategory: (category: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid={testId}
      role="group"
      aria-label={ariaLabel}
      className="flex flex-wrap items-center gap-1.5"
    >
      <button
        type="button"
        aria-pressed={selectedCategory === 'all'}
        onClick={() => {
          onSelectCategory('all');
        }}
        className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
          selectedCategory === 'all'
            ? 'border-[var(--link)] bg-[var(--link-soft)] text-[var(--link)]'
            : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
        }`}
      >
        {t('discussionSetup.shared.all')}
      </button>
      {categories.map((cat) => (
        <button
          key={cat}
          type="button"
          aria-pressed={selectedCategory === cat}
          onClick={() => {
            onSelectCategory(cat);
          }}
          className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            selectedCategory === cat
              ? 'border-[var(--link)] bg-[var(--link-soft)] text-[var(--link)]'
              : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
          }`}
        >
          {formatPersonaCategoryLabel(cat, t)}
        </button>
      ))}
    </div>
  );
}

function PersonaRow({
  persona,
  bindingBadge,
  isAssigned,
  hasActiveTarget,
  canAssign,
  onAssign,
}: {
  readonly persona: DiscussionPersonaItem;
  readonly bindingBadge: string | null;
  readonly isAssigned: boolean;
  readonly hasActiveTarget: boolean;
  readonly canAssign: boolean;
  readonly onAssign: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const roleLabel = t(isModeratorPersona(persona) ? 'discussionSetup.shared.moderator' : 'discussionSetup.shared.debater');
  const showSelectedBadge = isAssigned && !hasActiveTarget;

  return (
    <div
      data-testid={`discussion-persona-row-${persona.personaId}`}
      className="flex items-start justify-between gap-4 py-3.5"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-semibold text-[var(--foreground)]">
            {persona.displayName}
          </span>
          <span className="rounded-md bg-[var(--secondary)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
            {roleLabel}
          </span>
          <span
            data-testid={`discussion-persona-category-badge-${persona.personaId}`}
            className="rounded-md border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted-foreground)]"
          >
            {formatPersonaCategoryLabel(primaryPersonaCategory(persona), t)}
          </span>
          {bindingBadge !== null ? (
            <span
              data-testid={`discussion-persona-binding-badge-${persona.personaId}`}
              className="rounded-md border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--muted-foreground)]"
            >
              {bindingBadge}
            </span>
          ) : null}
        </div>
        <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
          {persona.description}
        </p>
      </div>

      {showSelectedBadge ? (
        <span
          data-testid={`discussion-persona-selected-${persona.personaId}`}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)]"
        >
          <CheckIcon className="size-3.5 shrink-0" />
          <span>{t('discussionSetup.shared.selected')}</span>
        </span>
      ) : (
        <button
          type="button"
          disabled={!canAssign}
          data-testid={`discussion-persona-assign-${persona.personaId}`}
          onClick={onAssign}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <PlusIcon className="size-3.5 shrink-0" />
          <span>{t(hasActiveTarget ? 'discussionSetup.shared.apply' : 'discussionSetup.shared.add')}</span>
        </button>
      )}
    </div>
  );
}

function PackRowActions({
  triad,
  activeTriad,
  deleting,
  onApply,
  onEdit,
  onClone,
  onDelete,
}: {
  readonly triad: DiscussionPersonaItem;
  readonly activeTriad: boolean;
  readonly deleting: boolean;
  readonly onApply: () => void;
  readonly onEdit?: (() => void) | undefined;
  readonly onClone?: (() => void) | undefined;
  readonly onDelete?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
      {!triad.builtIn && onEdit !== undefined ? (
        <button
          type="button"
          data-testid={`discussion-edit-pack-${triad.personaId}`}
          disabled={deleting}
          onClick={onEdit}
          className="cursor-pointer rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
        >
          수정
        </button>
      ) : null}

      {onClone !== undefined ? (
        <button
          type="button"
          data-testid={`discussion-clone-pack-${triad.personaId}`}
          disabled={deleting}
          onClick={onClone}
          className="cursor-pointer rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
        >
          복제
        </button>
      ) : null}

      {!triad.builtIn && onDelete !== undefined ? (
        <button
          type="button"
          data-testid={`discussion-delete-pack-${triad.personaId}`}
          disabled={deleting}
          onClick={onDelete}
          className="cursor-pointer rounded-lg border border-[var(--error)]/30 bg-[var(--error-soft)] px-2 py-1 text-[11px] font-medium text-[var(--error)] transition-opacity hover:opacity-90 disabled:opacity-45"
        >
          {deleting ? '삭제 중...' : '삭제'}
        </button>
      ) : null}

      <button
        type="button"
        data-testid={`discussion-triad-persona-${triad.personaId}`}
        aria-pressed={activeTriad}
        disabled={deleting}
        onClick={onApply}
        className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
          activeTriad
            ? 'border-[var(--link)] bg-[var(--link-soft)] text-[var(--link)]'
            : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--secondary)]'
        }`}
      >
        {activeTriad ? <CheckIcon className="size-3.5 shrink-0" /> : null}
        <span>{t(activeTriad ? 'discussionSetup.shared.selected' : 'discussionSetup.shared.apply')}</span>
      </button>
    </div>
  );
}

function resolvePackExtraCount(triad: DiscussionPersonaItem): number {
  const seats = triad.seats;
  if (seats === null) {
    return 0;
  }
  let roundtableExtras = 0;
  for (const key of ['c', 'd', 'e'] as const) {
    const value = seats[key];
    if (value != null && value.trim().length > 0) {
      roundtableExtras += 1;
    }
  }
  return roundtableExtras > 0 ? roundtableExtras : (seats.extraDebaters?.length ?? 0);
}

function PacksTabList({
  triadPersonas,
  selectedTriadPersonaId,
  onApplyTriadPersona,
  onCreatePack,
  onEditPack,
  onClonePack,
  onDeletePack,
}: {
  readonly triadPersonas: readonly DiscussionPersonaItem[];
  readonly selectedTriadPersonaId: string | null;
  readonly onApplyTriadPersona: (triad: DiscussionPersonaItem) => void;
  readonly onCreatePack?: (() => void) | undefined;
  readonly onEditPack?: ((pack: DiscussionPersonaItem) => void) | undefined;
  readonly onClonePack?: ((pack: DiscussionPersonaItem) => void) | undefined;
  readonly onDeletePack?: ((personaId: string) => Promise<void> | void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedPackCategory, setSelectedPackCategory] = useState<string>('all');

  const packCategories = useMemo(
    () => extractPersonaCategories(triadPersonas),
    [triadPersonas],
  );
  const effectivePackCategory =
    selectedPackCategory === 'all' || packCategories.includes(selectedPackCategory)
      ? selectedPackCategory
      : 'all';
  const filteredPacks = useMemo(
    () => filterPersonasByCategory(triadPersonas, effectivePackCategory),
    [triadPersonas, effectivePackCategory],
  );

  const handleDelete = async (personaId: string): Promise<void> => {
    if (onDeletePack === undefined) {
      return;
    }
    setDeletingId(personaId);
    try {
      await onDeletePack(personaId);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div data-testid="discussion-triad-persona-bar" className="space-y-3">
      {packCategories.length > 0 ? (
        <CategoryFilterChipsBar
          testId="discussion-setup-pack-categories"
          ariaLabel={t('discussionSetup.personaBrowser.packCategoryFilterAria')}
          categories={packCategories}
          selectedCategory={effectivePackCategory}
          onSelectCategory={setSelectedPackCategory}
        />
      ) : null}

      <div className="flex items-center justify-between gap-2 pb-1">
        <span
          data-testid="discussion-setup-pack-count"
          className="text-xs text-[var(--muted-foreground)] tabular-nums"
        >
          {t('discussionSetup.personaBrowser.packCount', { total: String(filteredPacks.length) })}
        </span>
        {onCreatePack !== undefined ? (
          <button
            type="button"
            data-testid="discussion-create-pack-btn"
            onClick={onCreatePack}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)]"
          >
            <PlusIcon className="size-3.5 shrink-0" />
            <span>{t('discussionSetup.personaBrowser.newPack')}</span>
          </button>
        ) : null}
      </div>

      {filteredPacks.length === 0 ? (
        <div className="py-10 text-center text-xs text-[var(--muted-foreground)]">
          {t(
            triadPersonas.length === 0
              ? 'discussionSetup.personaBrowser.noPacks'
              : 'discussionSetup.personaBrowser.noMatchingPacks',
          )}
        </div>
      ) : (
        <div className="divide-y divide-[var(--card-border)]">
          {filteredPacks.map((triad) => {
            const activeTriad = selectedTriadPersonaId === triad.personaId;
            const extraCount = resolvePackExtraCount(triad);
            const presetSeatCount = triad.seatConfigs?.length ?? 0;
            const packBadgeLabel =
              extraCount > 0
                ? t('discussionSetup.personaBrowser.packBadgeSized', {
                    people: String(3 + extraCount),
                  })
                : t('discussionSetup.personaBrowser.packBadge');
            return (
              <div key={triad.personaId} className="flex items-start justify-between gap-3 py-3.5">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold text-[var(--foreground)]">
                      {triad.displayName}
                    </span>
                    <span
                      data-testid={`discussion-triad-pack-badge-${triad.personaId}`}
                      className="rounded-md bg-[var(--secondary)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]"
                    >
                      {packBadgeLabel}
                    </span>
                    <span
                      data-testid={`discussion-triad-pack-category-badge-${triad.personaId}`}
                      className="rounded-md border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted-foreground)]"
                    >
                      {formatPersonaCategoryLabel(primaryPersonaCategory(triad), t)}
                    </span>
                    {presetSeatCount > 0 ? (
                      <span
                        data-testid={`discussion-triad-pack-preset-badge-${triad.personaId}`}
                        className="rounded-md border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--muted-foreground)]"
                      >
                        {t('discussionSetup.personaBrowser.modelPresetSeats', {
                          count: String(presetSeatCount),
                        })}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                    {triad.description}
                  </p>
                </div>

                <PackRowActions
                  triad={triad}
                  activeTriad={activeTriad}
                  deleting={deletingId === triad.personaId}
                  onApply={() => {
                    onApplyTriadPersona(triad);
                  }}
                  onEdit={
                    onEditPack !== undefined
                      ? () => {
                          onEditPack(triad);
                        }
                      : undefined
                  }
                  onClone={
                    onClonePack !== undefined
                      ? () => {
                          onClonePack(triad);
                        }
                      : undefined
                  }
                  onDelete={
                    onDeletePack !== undefined
                      ? () => {
                          void handleDelete(triad.personaId);
                        }
                      : undefined
                  }
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Right-column searchable `페르소나 N | 토론 구성 팩 M` browser panel for the split setup workbench.
 */
export function DiscussionPersonaBrowserPanel({
  activeTab,
  onChangeTab,
  roleFilter,
  onChangeRoleFilter,
  activeTargetLabel,
  onClearTarget,
  individualPersonas,
  triadPersonas,
  profiles = [],
  assignedPersonaIds,
  selectedTriadPersonaId,
  canAddMoreDebaters,
  onAssignPersona,
  onApplyTriadPersona,
  onCreatePack,
  onEditPack,
  onClonePack,
  onDeletePack,
  onOpenPersonaSettings,
}: DiscussionPersonaBrowserPanelProps): ReactElement {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const roleFilteredPersonas = useMemo(
    () => individualPersonas.filter((persona) => matchesRoleFilter(persona, roleFilter)),
    [individualPersonas, roleFilter],
  );
  const categories = useMemo(
    () => extractPersonaCategories(roleFilteredPersonas),
    [roleFilteredPersonas],
  );
  const effectiveCategory =
    selectedCategory === 'all' || categories.includes(selectedCategory) ? selectedCategory : 'all';

  const filteredPersonas = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return roleFilteredPersonas.filter(
      (persona) =>
        matchesPersonaCategory(persona, effectiveCategory) &&
        matchesSearchQuery(persona, normalizedQuery),
    );
  }, [roleFilteredPersonas, effectiveCategory, searchQuery]);

  return (
    <section
      aria-label={t('discussionSetup.personaBrowser.sectionAria')}
      data-testid="discussion-persona-browser"
      className="space-y-4"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--card-border)]">
        <div role="tablist" aria-label={t('discussionSetup.personaBrowser.tablistAria')} className="flex items-center gap-5">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'personas'}
            data-testid="discussion-personas-tab"
            onClick={() => {
              onChangeTab('personas');
            }}
            className={`relative cursor-pointer pb-2.5 text-sm transition-colors ${
              activeTab === 'personas'
                ? 'font-semibold text-[var(--foreground)] after:absolute after:right-0 after:bottom-0 after:left-0 after:h-0.5 after:bg-[var(--foreground)]'
                : 'font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <span>{t('discussionSetup.personaBrowser.personasTab')}</span>
            <span className="ml-1.5 font-mono text-xs text-[var(--muted-foreground)] tabular-nums">
              {String(individualPersonas.length)}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'packs'}
            data-testid="discussion-packs-tab"
            onClick={() => {
              onChangeTab('packs');
            }}
            className={`relative cursor-pointer pb-2.5 text-sm transition-colors ${
              activeTab === 'packs'
                ? 'font-semibold text-[var(--foreground)] after:absolute after:right-0 after:bottom-0 after:left-0 after:h-0.5 after:bg-[var(--foreground)]'
                : 'font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <span>{t('discussionSetup.personaBrowser.packsTab')}</span>
            <span className="ml-1.5 font-mono text-xs text-[var(--muted-foreground)] tabular-nums">
              {String(triadPersonas.length)}
            </span>
          </button>
        </div>

        {activeTargetLabel !== null ? (
          <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-[var(--link)]/35 bg-[var(--link-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--link)]">
            <span>{t('discussionSetup.personaBrowser.target', { target: activeTargetLabel })}</span>
            <button
              type="button"
              onClick={onClearTarget}
              className="cursor-pointer underline hover:opacity-80"
            >
              {t('discussionSetup.personaBrowser.clearTarget')}
            </button>
          </div>
        ) : null}
      </div>

      {activeTab === 'personas' ? (
        <div className="space-y-3">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
            <input
              type="search"
              data-testid="discussion-persona-search-input"
              aria-label={t('discussionSetup.personaBrowser.searchAria')}
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
              }}
              placeholder={t('discussionSetup.personaBrowser.searchPlaceholder')}
              className="w-full rounded-xl border border-[var(--card-border)] bg-[var(--card)] py-2 pr-3 pl-9 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
            />
          </div>

          <CategoryFilterChipsBar
            testId="discussion-setup-persona-categories"
            categories={categories}
            selectedCategory={effectiveCategory}
            onSelectCategory={setSelectedCategory}
          />

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-xs text-[var(--muted-foreground)] tabular-nums">
              {t('discussionSetup.personaBrowser.personaCount', { total: String(filteredPersonas.length) })}
            </span>
            <select
              aria-label={t('discussionSetup.personaBrowser.roleFilterAria')}
              data-testid="discussion-persona-role-filter"
              value={roleFilter}
              onChange={(event) => {
                const v = event.target.value;
                if (v === 'debater' || v === 'moderator' || v === 'all') {
                  onChangeRoleFilter(v);
                }
              }}
              className="rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-xs font-medium text-[var(--foreground)] hover:border-[var(--card-border)] focus:border-[var(--link)] focus:outline-none"
            >
              <option value="debater">{t('discussionSetup.shared.debater')}</option>
              <option value="moderator">{t('discussionSetup.shared.moderator')}</option>
              <option value="all">{t('discussionSetup.shared.all')}</option>
            </select>
          </div>

          {filteredPersonas.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--card-border)] py-8 text-center text-xs text-[var(--muted-foreground)]">
              {t('discussionSetup.personaBrowser.empty')}
            </div>
          ) : (
            <div className="divide-y divide-[var(--card-border)] border-t border-[var(--card-border)]">
              {filteredPersonas.map((persona) => {
                const isMod = isModeratorPersona(persona);
                const canAssign = isMod || activeTargetLabel !== null || canAddMoreDebaters;
                return (
                  <PersonaRow
                    key={persona.personaId}
                    persona={persona}
                    bindingBadge={formatPersonaDefaultBindingBadge(persona, profiles)}
                    isAssigned={assignedPersonaIds.has(persona.personaId)}
                    hasActiveTarget={activeTargetLabel !== null}
                    canAssign={canAssign}
                    onAssign={() => {
                      onAssignPersona(persona);
                    }}
                  />
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-[var(--card-border)] pt-3 text-xs text-[var(--muted-foreground)]">
            <span>{t('discussionSetup.personaBrowser.settingsHint')}</span>
            {onOpenPersonaSettings !== undefined ? (
              <button
                type="button"
                onClick={onOpenPersonaSettings}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-medium text-[var(--foreground)] hover:text-[var(--link)]"
              >
                <span>{t('discussionSetup.shared.personaSettings')}</span>
                <ExternalLinkIcon className="size-3.5 shrink-0" />
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <PacksTabList
          triadPersonas={triadPersonas}
          selectedTriadPersonaId={selectedTriadPersonaId}
          onApplyTriadPersona={onApplyTriadPersona}
          onCreatePack={onCreatePack}
          onEditPack={onEditPack}
          onClonePack={onClonePack}
          onDeletePack={onDeletePack}
        />
      )}
    </section>
  );
}
