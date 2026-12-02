import { useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { DiscussionPersonaItem } from '../../api/types';
import { ChevronDownIcon, PlusIcon, SearchIcon } from '../icons/MonolineIcons';

interface PackBuilderAddDebaterControlProps {
  /** Debater personas not yet seated in the pack. */
  readonly personas: readonly DiscussionPersonaItem[];
  readonly disabled: boolean;
  readonly atLimit: boolean;
  readonly maxDebaters: number;
  /** Adds a seat; an empty id adds an unassigned seat. */
  readonly onAdd: (personaId: string) => void;
}

/** One "Add debater" control with a searchable persona list, replacing a wall of quick-add chips. */
export function PackBuilderAddDebaterControl({
  personas,
  disabled,
  atLimit,
  maxDebaters,
  onAdd,
}: PackBuilderAddDebaterControlProps): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const toggleRef = useRef<HTMLButtonElement>(null);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0) return personas;
    return personas.filter(
      (item) =>
        item.displayName.toLowerCase().includes(needle) ||
        item.description.toLowerCase().includes(needle),
    );
  }, [personas, query]);

  const close = (): void => {
    setOpen(false);
    setQuery('');
    // The list unmounts with the focused option; hand focus back to the toggle instead of <body>.
    toggleRef.current?.focus();
  };

  const add = (personaId: string): void => {
    onAdd(personaId);
    close();
  };

  if (atLimit) {
    return (
      <p className="rounded-xl border border-dashed border-[var(--card-border)] px-3.5 py-2.5 text-center text-[11px] text-[var(--muted-foreground)]">
        {t('discussionSetup.packBuilder.addLimit', { max: maxDebaters })}
      </p>
    );
  }

  return (
    <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)]">
      <button
        ref={toggleRef}
        type="button"
        data-testid="discussion-pack-builder-add-debater"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          setOpen((prev) => !prev);
        }}
        className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--sidebar)]/60 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <PlusIcon className="size-3.5 shrink-0" />
        <span>{t('discussionSetup.packBuilder.addDebater')}</span>
        <ChevronDownIcon className={`size-3 shrink-0 text-[var(--muted-foreground)] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open ? (
        <div
          data-testid="discussion-pack-builder-quick-add"
          className="space-y-2 border-t border-[var(--card-border)] p-2.5"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            // First Escape clears the search (native), the next one closes the list; neither closes a host dialog.
            event.preventDefault();
            if (query.length > 0) {
              setQuery('');
              return;
            }
            close();
          }}
        >
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
            <input
              type="search"
              value={query}
              autoFocus
              aria-label={t('discussionSetup.packBuilder.addSearch')}
              placeholder={t('discussionSetup.packBuilder.addSearch')}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
              className="h-8 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pr-3 pl-8 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
            />
          </div>
          <ul className="codex-scroll max-h-64 space-y-0.5 overflow-y-auto">
            {matches.map((persona) => (
              <li key={persona.personaId}>
                <button
                  type="button"
                  data-testid={`pack-builder-quick-add-${persona.personaId}`}
                  onClick={() => {
                    add(persona.personaId);
                  }}
                  className="flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[var(--sidebar)]"
                >
                  <span className="text-xs font-medium text-[var(--foreground)]">{persona.displayName}</span>
                  {persona.description.length > 0 ? (
                    <span className="line-clamp-1 text-[11px] text-[var(--muted-foreground)]">{persona.description}</span>
                  ) : null}
                </button>
              </li>
            ))}
            {matches.length === 0 ? (
              <li className="px-2.5 py-2 text-[11px] text-[var(--muted-foreground)]">
                {t('discussionSetup.packBuilder.noMatches')}
              </li>
            ) : null}
            <li className="border-t border-[var(--card-border)] pt-0.5">
              <button
                type="button"
                data-testid="discussion-pack-builder-add-blank-seat"
                onClick={() => {
                  add('');
                }}
                className="w-full cursor-pointer rounded-xl px-2.5 py-2 text-left text-xs text-[var(--muted-foreground)] transition-colors hover:bg-[var(--sidebar)] hover:text-[var(--foreground)]"
              >
                {t('discussionSetup.packBuilder.addBlank')}
              </button>
            </li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}
