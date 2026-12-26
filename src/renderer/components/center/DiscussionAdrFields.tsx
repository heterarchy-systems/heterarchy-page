import { useId, type KeyboardEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkdownContent } from '../common/MarkdownContent';
import { CloseIcon, EditPencilIcon } from '../icons/MonolineIcons';

export function AdrMetaInputsRow({
  title,
  path,
  onTitleChange,
  onPathChange,
}: {
  readonly title: string;
  readonly path: string;
  readonly onTitleChange: (next: string) => void;
  readonly onPathChange: (next: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const titleInputId = useId();
  const pathInputId = useId();

  return (
    <div className="grid grid-cols-1 gap-5 border-t border-[var(--border)]/50 pt-3 sm:grid-cols-2">
      <div className="space-y-1">
        <label
          htmlFor={titleInputId}
          className="block text-[11px] font-semibold text-[var(--muted-foreground)]"
        >
          {t('discussionOutcome.modals.adrTitleLabel')}
        </label>
        <input
          id={titleInputId}
          aria-label={t('discussionOutcome.modals.adrTitleLabel')}
          type="text"
          required
          value={title}
          onChange={(event) => {
            onTitleChange(event.target.value);
          }}
          className="w-full border-0 border-b border-[var(--border)] bg-transparent px-0 py-1.5 text-sm font-medium text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
        />
      </div>

      <div className="space-y-1">
        <label
          htmlFor={pathInputId}
          className="block text-[11px] font-semibold text-[var(--muted-foreground)]"
        >
          {t('discussionOutcome.memory.pathLabel')}
        </label>
        <input
          id={pathInputId}
          aria-label={t('discussionOutcome.memory.pathLabel')}
          type="text"
          required
          value={path}
          onChange={(event) => {
            onPathChange(event.target.value);
          }}
          className="w-full border-0 border-b border-[var(--border)] bg-transparent px-0 py-1.5 font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
        />
      </div>
    </div>
  );
}

export function AdrTagInputField({
  tags,
  effectiveTags,
  tagDraftInput,
  onTagDraftInputChange,
  onKeyDown,
  onBlur,
  onRemoveTag,
}: {
  readonly tags: readonly string[];
  readonly effectiveTags: readonly string[];
  readonly tagDraftInput: string;
  readonly onTagDraftInputChange: (next: string) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  readonly onBlur: () => void;
  readonly onRemoveTag: (tag: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const tagsInputId = useId();

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={tagsInputId}
        className="block text-[11px] font-semibold text-[var(--muted-foreground)]"
      >
        {t('discussionOutcome.memory.tagsLabel')}
      </label>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)]/70 pb-1.5">
        {effectiveTags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
          >
            <span>#{tag}</span>
            {tags.includes(tag) ? (
              <button
                type="button"
                aria-label={t('discussionOutcome.memory.removeTagAria', { tag })}
                onClick={() => {
                  onRemoveTag(tag);
                }}
                className="cursor-pointer rounded-full p-0.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              >
                <CloseIcon className="size-2.5" />
              </button>
            ) : null}
          </span>
        ))}
        <input
          id={tagsInputId}
          type="text"
          value={tagDraftInput}
          onChange={(event) => {
            onTagDraftInputChange(event.target.value);
          }}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          placeholder={t('discussionOutcome.memory.tagPlaceholder')}
          className="min-w-36 flex-1 bg-transparent py-0.5 font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
        />
      </div>
    </div>
  );
}

export function AdrMarkdownEditorField({
  markdownBody,
  viewMode,
  onViewModeChange,
  onMarkdownBodyChange,
}: {
  readonly markdownBody: string;
  readonly viewMode: 'edit' | 'preview';
  readonly onViewModeChange: (next: 'edit' | 'preview') => void;
  readonly onMarkdownBodyChange: (next: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const bodyInputId = useId();
  const activeTabClass = 'bg-[var(--background)] text-[var(--foreground)]';
  const inactiveTabClass = 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={bodyInputId}
          className="text-[11px] font-semibold text-[var(--muted-foreground)]"
        >
          {t('discussionOutcome.modals.adrBodyLabel')}
        </label>

        <div
          role="group"
          aria-label={t('discussionOutcome.modals.adrViewToggleAria')}
          className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)]/80 p-0.5"
        >
          <button
            type="button"
            data-testid="discussion-adr-mode-preview"
            aria-pressed={viewMode === 'preview'}
            onClick={() => {
              onViewModeChange('preview');
            }}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
              viewMode === 'preview' ? activeTabClass : inactiveTabClass
            }`}
          >
            <span>{t('discussionOutcome.modals.adrPreview')}</span>
          </button>
          <button
            type="button"
            data-testid="discussion-adr-mode-edit"
            aria-pressed={viewMode === 'edit'}
            onClick={() => {
              onViewModeChange('edit');
            }}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
              viewMode === 'edit' ? activeTabClass : inactiveTabClass
            }`}
          >
            <EditPencilIcon className="size-3 shrink-0" />
            <span>{t('discussionOutcome.modals.adrEdit')}</span>
          </button>
        </div>
      </div>

      {viewMode === 'edit' ? (
        <textarea
          id={bodyInputId}
          rows={10}
          required
          value={markdownBody}
          onChange={(event) => {
            onMarkdownBodyChange(event.target.value);
          }}
          className="codex-scroll w-full resize-y border-0 border-b border-[var(--border)]/70 bg-transparent px-0 py-2 font-mono text-xs leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
        />
      ) : (
        <div
          data-testid="discussion-adr-markdown-preview"
          className="codex-scroll max-h-80 overflow-y-auto border-b border-[var(--border)]/60 py-2"
        >
          <MarkdownContent text={markdownBody} />
        </div>
      )}
    </div>
  );
}
