import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { DiscussionPersonaItem } from '../../api/types';
import { ChevronDownIcon, CopyIcon, EditPencilIcon, TrashIcon } from '../icons/MonolineIcons';
import {
  formatPersonaCategoryLabel,
  formatPersonaSubtitle,
  primaryPersonaCategory,
} from './personaCategoryHelpers';
import { packDebaterPersonaIds } from './discussionPackSerializer';

/**
 * Delete needs a second, explicit click: the first click arms the button (label switches to the
 * confirm wording), blur or Escape disarms it. Deletion is irreversible, so one stray click must not do it.
 */
function CatalogDeleteButton({
  testId,
  name,
  variant,
  disabled,
  deleting,
  onConfirm,
}: {
  readonly testId: string;
  readonly name: string;
  readonly variant: 'icon' | 'text';
  readonly disabled: boolean;
  readonly deleting: boolean;
  readonly onConfirm: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [armed, setArmed] = useState(false);
  const label = armed
    ? t('discussionSetup.catalog.deleteConfirmAria', { name })
    : t('discussionSetup.catalog.deleteAria', { name });
  const shape =
    variant === 'icon' && !armed
      ? 'size-7 justify-center rounded-full text-[var(--muted-foreground)] hover:bg-[var(--error-soft)] hover:text-[var(--error)]'
      : 'gap-1 rounded-xl border border-[var(--error)]/35 bg-[var(--error-soft)] px-2 py-1 text-[11px] font-medium text-[var(--error)] hover:opacity-90';
  return (
    <button
      type="button"
      data-testid={testId}
      data-armed={armed ? 'true' : undefined}
      aria-label={label}
      title={label}
      disabled={disabled || deleting}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        onConfirm();
      }}
      onBlur={() => {
        setArmed(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && armed) {
          event.preventDefault();
          setArmed(false);
        }
      }}
      className={`inline-flex cursor-pointer items-center transition-colors duration-150 disabled:opacity-50 ${shape}`}
    >
      <TrashIcon className={variant === 'icon' && !armed ? 'size-3.5' : 'size-3'} />
      {variant === 'text' || armed ? (
        <span>
          {t(
            deleting
              ? 'discussionSetup.shared.deleting'
              : armed
                ? 'discussionSetup.catalog.deleteConfirm'
                : 'discussionSetup.shared.delete',
          )}
        </span>
      ) : null}
    </button>
  );
}

interface PersonaCatalogPersonaRowProps {
  readonly item: DiscussionPersonaItem;
  readonly expanded: boolean;
  readonly isEditing?: boolean | undefined;
  readonly busy: boolean;
  readonly deleting: boolean;
  readonly canDelete: boolean;
  readonly onToggle: () => void;
  readonly onEdit?: (() => void) | undefined;
  readonly onDuplicate: () => void;
  readonly onDelete: () => void;
}

/** Accordion row for a single persona: name + subtitle, expanding to id, description and instructions. */
export function PersonaCatalogPersonaRow({
  item,
  expanded,
  isEditing = false,
  busy,
  deleting,
  canDelete,
  onToggle,
  onEdit,
  onDuplicate,
  onDelete,
}: PersonaCatalogPersonaRowProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid={`discussion-persona-item-${item.personaId}`}
      className={`transition-colors duration-150 ${
        isEditing ? 'bg-[var(--sidebar)]/70' : 'hover:bg-[var(--sidebar)]/45'
      }`}
    >
      <button
        type="button"
        data-testid={`toggle-persona-instructions-${item.personaId}`}
        aria-expanded={expanded}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 px-5 py-2.5 text-left focus:outline-none focus-visible:bg-[var(--sidebar)]/70"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-[var(--foreground)]">
              {item.displayName}
            </span>
            {isEditing ? (
              <span className="shrink-0 rounded-full bg-[var(--link-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--link)]">
                {t('discussionSetup.catalog.editing')}
              </span>
            ) : null}
          </div>
          <div className="truncate text-[11px] text-[var(--muted-foreground)]">{formatPersonaSubtitle(item, t)}</div>
        </div>
        <ChevronDownIcon
          className={`size-3.5 shrink-0 text-[var(--muted-foreground)] transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
        />
      </button>

      {expanded ? (
        <div
          data-testid={`persona-instructions-preview-${item.personaId}`}
          className="space-y-2.5 border-t border-[var(--card-border)] bg-[var(--background)]/70 px-5 py-3.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-[var(--muted-foreground)]">{`id = "${item.personaId}"`}</span>
            <div className="flex items-center gap-1.5">
              {!item.builtIn && onEdit !== undefined ? (
                <button
                  type="button"
                  data-testid={`edit-persona-${item.personaId}`}
                  aria-label={t('discussionSetup.catalog.editAria', { name: item.displayName })}
                  disabled={busy}
                  onClick={onEdit}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] disabled:opacity-50"
                >
                  <EditPencilIcon className="size-3" />
                  <span>{t('discussionSetup.catalog.edit')}</span>
                </button>
              ) : null}
              <button
                type="button"
                data-testid={`duplicate-persona-${item.personaId}`}
                disabled={busy}
                onClick={onDuplicate}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] disabled:opacity-50"
              >
                <CopyIcon className="size-3" />
                <span>{t('discussionSetup.catalog.duplicate')}</span>
              </button>
              {canDelete ? (
                <CatalogDeleteButton
                  testId={`delete-persona-${item.personaId}`}
                  name={item.displayName}
                  variant="text"
                  disabled={busy}
                  deleting={deleting}
                  onConfirm={onDelete}
                />
              ) : null}
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">{item.description}</p>
          <pre className="codex-scroll max-h-44 overflow-y-auto rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-3 font-mono text-[11px] leading-relaxed break-words whitespace-pre-wrap text-[var(--foreground)]">
            {item.instructions}
          </pre>
        </div>
      ) : null}
    </div>
  );
}

interface PersonaCatalogPackRowProps {
  readonly pack: DiscussionPersonaItem;
  readonly nameById: ReadonlyMap<string, string>;
  readonly active: boolean;
  readonly busy: boolean;
  readonly deleting: boolean;
  readonly canDelete: boolean;
  readonly onOpen: (() => void) | undefined;
  readonly onDuplicate: () => void;
  readonly onDelete: () => void;
}

/** Pack row: one click opens the pack in the builder; seats are summarized by persona name. */
export function PersonaCatalogPackRow({
  pack,
  nameById,
  active,
  busy,
  deleting,
  canDelete,
  onOpen,
  onDuplicate,
  onDelete,
}: PersonaCatalogPackRowProps): ReactElement {
  const { t } = useTranslation();
  const debaterIds = packDebaterPersonaIds(pack).filter((id) => id.trim().length > 0);
  const nameOf = (id: string): string => nameById.get(id) ?? id;
  const moderatorId = pack.seats?.moderator ?? '';
  const meta = t('discussionSetup.catalog.packMeta', {
    category: formatPersonaCategoryLabel(primaryPersonaCategory(pack), t),
    count: debaterIds.length,
    origin: t(pack.builtIn ? 'discussionSetup.personaOrigin.builtIn' : 'discussionSetup.personaOrigin.user'),
  });
  const openLabel = t(pack.builtIn ? 'discussionSetup.catalog.openPackClone' : 'discussionSetup.catalog.openPackEdit', {
    name: pack.displayName,
  });

  return (
    <div
      data-testid={`discussion-persona-item-${pack.personaId}`}
      className={`group relative transition-colors duration-150 ${active ? 'bg-[var(--link-soft)]' : 'hover:bg-[var(--sidebar)]/45'}`}
    >
      {active ? <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-[var(--link)]" /> : null}
      <button
        type="button"
        data-testid={`open-pack-builder-${pack.personaId}`}
        aria-current={active ? 'true' : undefined}
        disabled={busy || onOpen === undefined}
        onClick={onOpen}
        className="flex w-full cursor-pointer flex-col items-start gap-0.5 px-5 py-2.5 pr-20 text-left focus:outline-none focus-visible:bg-[var(--sidebar)]/70 disabled:cursor-default"
      >
        <span className="sr-only">{openLabel}</span>
        <span aria-hidden="true" className="flex w-full min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold text-[var(--foreground)]">{pack.displayName}</span>
          {active ? (
            <span className="shrink-0 rounded-full bg-[var(--card)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--link)]">
              {t('discussionSetup.catalog.editing')}
            </span>
          ) : null}
        </span>
        <span className="block w-full truncate text-[11px] text-[var(--muted-foreground)]">{meta}</span>
        <span className="block w-full truncate text-[11px] text-[var(--muted-foreground)]">
          {t('discussionSetup.catalog.packSeats', {
            moderator: moderatorId.length > 0 ? nameOf(moderatorId) : '-',
            debaters: debaterIds.map(nameOf).join(', '),
          })}
        </span>
      </button>

      <div className="absolute top-2.5 right-3 flex items-center gap-0.5 opacity-60 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <button
          type="button"
          data-testid={`duplicate-persona-${pack.personaId}`}
          aria-label={t('discussionSetup.catalog.duplicateAria', { name: pack.displayName })}
          title={t('discussionSetup.catalog.duplicate')}
          disabled={busy}
          onClick={onDuplicate}
          className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-50"
        >
          <CopyIcon className="size-3.5" />
        </button>
        {canDelete ? (
          <CatalogDeleteButton
            testId={`delete-persona-${pack.personaId}`}
            name={pack.displayName}
            variant="icon"
            disabled={busy}
            deleting={deleting}
            onConfirm={onDelete}
          />
        ) : null}
      </div>
    </div>
  );
}
