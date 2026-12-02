import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { SkillPackageItem } from '../../api/types';
import type { WorkspaceSkillView } from '../types/uiModels';
import { CloseIcon, PlusIcon, SkillsLayersIcon } from '../icons/MonolineIcons';
import {
  formatDiscussionSkillInput,
  parseDiscussionSkillInput,
} from './discussionAssistantConfig';
import {
  applySkillSelectionToText,
  detectActiveSkillToken,
  filterSkillAutocompleteItems,
  type SkillAutocompleteItem,
} from './discussionSeatSkillAutocomplete';

export interface DiscussionSeatSkillTextareaProps {
  readonly label: string;
  readonly scopeHint: string;
  readonly placeholder: string;
  readonly ariaLabel: string;
  readonly testId: string;
  readonly chipsTestId?: string | undefined;
  readonly skills: readonly string[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly onChangeSkills: (nextSkills: readonly string[]) => void;
}

const EMPTY_WORKSPACE_SKILLS: readonly WorkspaceSkillView[] = [];
const EMPTY_SKILL_PACKAGES: readonly SkillPackageItem[] = [];

function SkillAutocompletePopover({
  testId,
  items,
  hasCatalog,
  query,
  highlightedIndex,
  attachedSet,
  onHoverIndex,
  onSelectItem,
  onClose,
}: {
  readonly testId: string;
  readonly items: readonly SkillAutocompleteItem[];
  readonly hasCatalog: boolean;
  readonly query: string;
  readonly highlightedIndex: number;
  readonly attachedSet: ReadonlySet<string>;
  readonly onHoverIndex: (index: number) => void;
  readonly onSelectItem: (item: SkillAutocompleteItem) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const firstPackageIdx = items.findIndex((item) => item.kind === 'package');
  const firstSkillIdx = items.findIndex((item) => item.kind === 'skill');

  return (
    <div
      id={`${testId}-autocomplete`}
      data-testid={`${testId}-autocomplete`}
      role="listbox"
      aria-label={t('discussionArena.skills.autocompleteAria')}
      className="absolute right-0 left-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-[var(--card-border)] bg-[var(--card)] shadow-[var(--shadow-modal)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--card-border)] px-2.5 py-1.5">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[var(--foreground)]">
          <SkillsLayersIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
          <span className="truncate">{t('discussionArena.skills.autocompleteHeading')}</span>
          {query.length > 0 ? (
            <span className="rounded bg-[var(--sidebar)] px-1.5 py-0.5 font-mono text-[10px] font-normal text-[var(--muted-foreground)]">
              {query}
            </span>
          ) : null}
        </span>
        <button
          type="button"
          aria-label={t('discussionArena.skills.closeAutocomplete')}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={onClose}
          className="cursor-pointer rounded-md p-0.5 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
        >
          <CloseIcon className="size-3.5" />
        </button>
      </div>

      <div className="codex-scroll max-h-56 space-y-0.5 overflow-y-auto p-1">
        {items.length === 0 ? (
          <div className="px-2.5 py-3 text-center text-[11px] text-[var(--muted-foreground)]">
            {t(hasCatalog ? 'discussionArena.skills.noMatch' : 'discussionArena.skills.noCatalog')}
          </div>
        ) : (
          items.map((item, idx) => {
            const isHighlighted = idx === highlightedIndex;
            const showPackageHeading = idx === firstPackageIdx;
            const showSkillHeading = idx === firstSkillIdx;
            return (
              <div key={item.key}>
                {showPackageHeading ? (
                  <div className="px-2 pt-1 pb-0.5 text-[10px] font-semibold tracking-wide text-[var(--muted-foreground)]">
                    {t('discussionArena.skills.packagesHeading')}
                  </div>
                ) : null}
                {showSkillHeading ? (
                  <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-semibold tracking-wide text-[var(--muted-foreground)]">
                    {t('discussionArena.skills.skillsHeading')}
                  </div>
                ) : null}
                {item.kind === 'package' ? (
                  <PackageAutocompleteOption
                    testId={testId}
                    pkg={item.pkg}
                    highlighted={isHighlighted}
                    attachedSet={attachedSet}
                    onHover={() => {
                      onHoverIndex(idx);
                    }}
                    onSelect={() => {
                      onSelectItem(item);
                    }}
                  />
                ) : (
                  <SkillAutocompleteOption
                    testId={testId}
                    skill={item.skill}
                    highlighted={isHighlighted}
                    attached={attachedSet.has(item.skill.id)}
                    onHover={() => {
                      onHoverIndex(idx);
                    }}
                    onSelect={() => {
                      onSelectItem(item);
                    }}
                  />
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function PackageAutocompleteOption({
  testId,
  pkg,
  highlighted,
  attachedSet,
  onHover,
  onSelect,
}: {
  readonly testId: string;
  readonly pkg: SkillPackageItem;
  readonly highlighted: boolean;
  readonly attachedSet: ReadonlySet<string>;
  readonly onHover: () => void;
  readonly onSelect: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const allAttached =
    pkg.skillIds.length > 0 && pkg.skillIds.every((skillId) => attachedSet.has(skillId));
  return (
    <button
      type="button"
      role="option"
      aria-selected={highlighted}
      data-testid={`${testId}-autocomplete-pkg-${pkg.packageId}`}
      onMouseEnter={onHover}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={onSelect}
      className={`flex w-full cursor-pointer flex-col gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors ${
        highlighted
          ? 'bg-[var(--link-soft)] text-[var(--foreground)]'
          : 'text-[var(--foreground)] hover:bg-[var(--secondary)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold">{pkg.displayName}</span>
        <span className="flex shrink-0 items-center gap-1">
          <span className="rounded bg-[var(--sidebar)] px-1.5 py-0.5 text-[10px] text-[var(--muted-foreground)] tabular-nums">
            {t('discussionArena.skills.packageSkillCount', { count: pkg.skillIds.length })}
          </span>
          {allAttached ? (
            <span className="rounded bg-[var(--success-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--success)]">
              {t('discussionArena.skills.added')}
            </span>
          ) : null}
        </span>
      </div>
      {pkg.description.trim().length > 0 ? (
        <span className="truncate text-[11px] text-[var(--muted-foreground)]">
          {pkg.description}
        </span>
      ) : null}
    </button>
  );
}

function SkillAutocompleteOption({
  testId,
  skill,
  highlighted,
  attached,
  onHover,
  onSelect,
}: {
  readonly testId: string;
  readonly skill: WorkspaceSkillView;
  readonly highlighted: boolean;
  readonly attached: boolean;
  readonly onHover: () => void;
  readonly onSelect: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      role="option"
      aria-selected={highlighted}
      data-testid={`${testId}-autocomplete-skill-${skill.id}`}
      onMouseEnter={onHover}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={onSelect}
      className={`flex w-full cursor-pointer flex-col gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors ${
        highlighted
          ? 'bg-[var(--link-soft)] text-[var(--foreground)]'
          : 'text-[var(--foreground)] hover:bg-[var(--secondary)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
            ${skill.id}
          </span>
          {skill.name.trim().length > 0 && skill.name !== skill.id ? (
            <span className="truncate text-[11px] text-[var(--muted-foreground)]">
              {skill.name}
            </span>
          ) : null}
        </span>
        {attached ? (
          <span className="shrink-0 rounded bg-[var(--success-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--success)]">
            {t('discussionArena.skills.added')}
          </span>
        ) : null}
      </div>
      {skill.description.trim().length > 0 ? (
        <span className="truncate text-[11px] text-[var(--muted-foreground)]">
          {skill.description}
        </span>
      ) : null}
    </button>
  );
}

/**
 * Compact `$skill` multiline input for per-seat (`개별 스킬`) and per-assistant (`조수 스킬`)
 * bindings with interactive `$`/`/` autocomplete, skill package expansion, and removable chips.
 */
export function DiscussionSeatSkillTextarea({
  label,
  scopeHint,
  placeholder,
  ariaLabel,
  testId,
  chipsTestId,
  skills,
  availableSkills = EMPTY_WORKSPACE_SKILLS,
  skillPackages = EMPTY_SKILL_PACKAGES,
  onChangeSkills,
}: DiscussionSeatSkillTextareaProps): ReactElement {
  const { t } = useTranslation();
  const [rawText, setRawText] = useState<string>(() => formatDiscussionSkillInput(skills));
  const [caret, setCaret] = useState<number>(0);
  const [focused, setFocused] = useState<boolean>(false);
  const [typedSinceSelect, setTypedSinceSelect] = useState<boolean>(false);
  const [manualOpen, setManualOpen] = useState<boolean>(false);
  const [dismissed, setDismissed] = useState<boolean>(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastCommittedKeyRef = useRef<string>(skills.join('\n'));

  useEffect(() => {
    const incomingKey = skills.join('\n');
    if (incomingKey !== lastCommittedKeyRef.current) {
      lastCommittedKeyRef.current = incomingKey;
      setRawText(formatDiscussionSkillInput(skills));
    }
  }, [skills]);

  const hasCatalog = availableSkills.length > 0 || skillPackages.length > 0;
  const activeToken = useMemo(() => detectActiveSkillToken(rawText, caret), [rawText, caret]);
  const filterQuery = manualOpen && !typedSinceSelect ? '' : (activeToken?.query ?? '');
  const items = useMemo(
    () => filterSkillAutocompleteItems(availableSkills, skillPackages, filterQuery),
    [availableSkills, skillPackages, filterQuery],
  );
  const attachedSet = useMemo(() => new Set(skills), [skills]);

  const autoTriggered =
    focused &&
    !dismissed &&
    typedSinceSelect &&
    activeToken !== null &&
    hasCatalog &&
    (items.length > 0 || activeToken.hasExplicitTrigger);
  const popoverOpen = manualOpen || autoTriggered;
  const clampedIndex = items.length > 0 ? Math.min(highlightedIndex, items.length - 1) : 0;

  useEffect(() => {
    if (!popoverOpen) {
      return;
    }
    const handleOutsideMouseDown = (event: MouseEvent): void => {
      const target = event.target;
      if (target instanceof Node && containerRef.current?.contains(target) === true) {
        return;
      }
      setManualOpen(false);
      setDismissed(true);
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown);
    };
  }, [popoverOpen]);

  const handleSelectItem = (item: SkillAutocompleteItem): void => {
    const selectedIds = item.kind === 'package' ? item.pkg.skillIds : [item.skill.id];
    const replaceToken = typedSinceSelect && activeToken !== null;
    const result = applySkillSelectionToText(rawText, activeToken, selectedIds, replaceToken);
    lastCommittedKeyRef.current = result.nextSkills.join('\n');
    setRawText(result.nextText);
    setCaret(result.nextCaret);
    setManualOpen(false);
    setDismissed(true);
    setTypedSinceSelect(false);
    setHighlightedIndex(0);
    onChangeSkills(result.nextSkills);

    const nextCaret = result.nextCaret;
    queueMicrotask(() => {
      const el = textareaRef.current;
      if (el !== null) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handleRemoveSkill = (skillIdToRemove: string): void => {
    const nextSkills = skills.filter((id) => id !== skillIdToRemove);
    const nextText = formatDiscussionSkillInput(nextSkills);
    lastCommittedKeyRef.current = nextSkills.join('\n');
    setRawText(nextText);
    setCaret(nextText.length);
    setTypedSinceSelect(false);
    onChangeSkills(nextSkills);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (!popoverOpen) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setManualOpen(false);
      setDismissed(true);
      return;
    }
    if (items.length === 0) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % items.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + items.length) % items.length);
      return;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      const selected = items[clampedIndex];
      if (selected !== undefined) {
        event.preventDefault();
        handleSelectItem(selected);
      }
    }
  };

  return (
    <div ref={containerRef} className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={testId} className="text-[11px] font-medium text-[var(--foreground)]">
          {label}
        </label>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[var(--muted-foreground)]">{scopeHint}</span>
          <button
            type="button"
            data-testid={`${testId}-picker-btn`}
            aria-expanded={popoverOpen}
            onClick={() => {
              setManualOpen((prev) => !prev);
              setDismissed(false);
              setTypedSinceSelect(false);
              setHighlightedIndex(0);
            }}
            className="inline-flex cursor-pointer items-center gap-0.5 rounded-md border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)]"
          >
            <PlusIcon className="size-2.5 shrink-0" />
            <span>{t('discussionArena.skills.pickSkill')}</span>
          </button>
        </div>
      </div>

      <div className="relative">
        <textarea
          ref={textareaRef}
          id={testId}
          data-testid={testId}
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={popoverOpen}
          aria-controls={popoverOpen ? `${testId}-autocomplete` : undefined}
          rows={2}
          value={rawText}
          placeholder={placeholder}
          onFocus={(event) => {
            setFocused(true);
            setCaret(event.currentTarget.selectionStart);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          onSelect={(event) => {
            setCaret(event.currentTarget.selectionStart);
          }}
          onChange={(event) => {
            const nextRaw = event.target.value;
            const nextCaret = event.target.selectionStart;
            setRawText(nextRaw);
            setCaret(nextCaret);
            setDismissed(false);
            setTypedSinceSelect(true);
            setHighlightedIndex(0);
            const parsed = parseDiscussionSkillInput(nextRaw);
            lastCommittedKeyRef.current = parsed.join('\n');
            onChangeSkills(parsed);
          }}
          onKeyDown={handleKeyDown}
          className="codex-single-focus-ring w-full resize-y rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-2.5 py-2 font-mono text-xs leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:ring-2 focus:ring-[var(--link)]/20 focus:outline-none focus-visible:outline-none"
        />

        {popoverOpen ? (
          <SkillAutocompletePopover
            testId={testId}
            items={items}
            hasCatalog={hasCatalog}
            query={filterQuery}
            highlightedIndex={clampedIndex}
            attachedSet={attachedSet}
            onHoverIndex={setHighlightedIndex}
            onSelectItem={handleSelectItem}
            onClose={() => {
              setManualOpen(false);
              setDismissed(true);
            }}
          />
        ) : null}
      </div>

      {skills.length > 0 ? (
        <div
          data-testid={chipsTestId ?? `${testId}-chips`}
          className="flex flex-wrap items-center gap-1"
        >
          {skills.map((skillId) => (
            <span
              key={skillId}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
            >
              <span>${skillId}</span>
              <button
                type="button"
                aria-label={t('discussionArena.skills.removeSkillAria', { skill: skillId })}
                onClick={() => {
                  handleRemoveSkill(skillId);
                }}
                className="inline-flex cursor-pointer items-center rounded p-0.5 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
              >
                <CloseIcon className="size-2.5" />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      <div className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
        {t('discussionArena.skills.enteredCount', { count: skills.length })}
      </div>
    </div>
  );
}
