import { useState, type KeyboardEvent, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { DiscussionAdrDraftResponse } from '../../api/types';
import { TW_BTN_PRIMARY } from '../../styles/twTokens';
import {
  AlertIcon,
  ArchiveBookIcon,
  CheckIcon,
  RefreshIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import {
  AdrMarkdownEditorField,
  AdrMetaInputsRow,
  AdrTagInputField,
} from './DiscussionAdrFields';
import { unwrapAdrDraftFields } from './synthesisMarkdownUtils';

export interface AdrDraftEditsSnapshot {
  readonly approvalToken: string;
  readonly title: string;
  readonly path: string;
  readonly tags: readonly string[];
  readonly markdownBody: string;
  readonly viewMode: 'edit' | 'preview';
}

export type AdrApproveCommitHandler = (input: {
  readonly title: string;
  readonly path: string;
  readonly tags: readonly string[];
  readonly markdownBody: string;
}) => Promise<void>;

function parseTagTokens(raw: string): readonly string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/^#+/, '');
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

function mergeUniqueTags(
  baseTags: readonly string[],
  extraTags: readonly string[],
): readonly string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const tag of [...baseTags, ...extraTags]) {
    const trimmed = tag.trim().replace(/^#+/, '');
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      merged.push(trimmed);
    }
  }
  return merged;
}

function resolveInitialAdrFormFields(
  draft: DiscussionAdrDraftResponse,
  initialEdits: AdrDraftEditsSnapshot | null,
) {
  const matchingEdits =
    initialEdits !== null && initialEdits.approvalToken === draft.approvalToken
      ? initialEdits
      : null;
  const unwrappedDraft = unwrapAdrDraftFields(draft);
  const unwrappedEdits =
    matchingEdits !== null
      ? unwrapAdrDraftFields({
          title: matchingEdits.title,
          suggestedPath: matchingEdits.path,
          tags: matchingEdits.tags,
          markdownBody: matchingEdits.markdownBody,
        })
      : null;
  return {
    title: unwrappedEdits?.title ?? unwrappedDraft.title,
    path: unwrappedEdits?.suggestedPath ?? unwrappedDraft.suggestedPath,
    tags: unwrappedEdits?.tags ?? unwrappedDraft.tags,
    markdownBody: unwrappedEdits?.markdownBody ?? unwrappedDraft.markdownBody,
    viewMode: matchingEdits?.viewMode ?? ('preview' as const),
  };
}

function AdrApprovalHeader({
  moderatorModel,
}: {
  readonly moderatorModel: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <ArchiveBookIcon className="size-4 shrink-0 text-[var(--foreground)]" />
        <h4 className="text-sm font-bold tracking-tight text-[var(--foreground)]">
          {t('discussionOutcome.memory.reviewTitle')}
        </h4>
        <span className="text-[11px] text-[var(--muted-foreground)]">
          {t('discussionOutcome.modals.adrAuthor')} ·{' '}
          <span className="font-mono">{moderatorModel}</span>
        </span>
      </div>

      <span
        role="note"
        data-testid="discussion-adr-human-permission-banner"
        className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted-foreground)]"
      >
        <ShieldIcon className="size-3.5 shrink-0 text-[var(--debate-butter-accent)]" />
        <span>{t('discussionOutcome.memory.humanApprovalNote')}</span>
      </span>
    </div>
  );
}

function AdrApprovalFooter({
  errorMessage,
  canRun,
  canSubmit,
  onRequestDraft,
}: {
  readonly errorMessage: string | null;
  readonly canRun: boolean;
  readonly canSubmit: boolean;
  readonly onRequestDraft: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      {errorMessage !== null ? (
        <div
          role="alert"
          className="flex items-start gap-2 border-l border-[var(--error)] pl-3 text-xs text-[var(--error)]"
        >
          <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          data-testid="discussion-adr-redraft-inline-btn"
          disabled={!canRun}
          onClick={onRequestDraft}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
        >
          <RefreshIcon className="size-3.5 shrink-0" />
          <span>{t('discussionOutcome.memory.redraft')}</span>
        </button>

        <button
          type="submit"
          data-testid="discussion-adr-approve-submit"
          disabled={!canSubmit}
          className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-2`}
        >
          <CheckIcon className="size-3.5 shrink-0" />
          <span>{t('discussionOutcome.memory.approve')}</span>
        </button>
      </div>
    </>
  );
}

export function AdrInlineApprovalForm({
  draft,
  initialEdits,
  errorMessage,
  canRun,
  onEditsChange,
  onRequestDraft,
  onApprove,
}: {
  readonly draft: DiscussionAdrDraftResponse;
  readonly initialEdits: AdrDraftEditsSnapshot | null;
  readonly errorMessage: string | null;
  readonly canRun: boolean;
  readonly onEditsChange?: ((edits: AdrDraftEditsSnapshot) => void) | undefined;
  readonly onRequestDraft: () => void;
  readonly onApprove: AdrApproveCommitHandler;
}): ReactElement {
  const [initial] = useState(() => resolveInitialAdrFormFields(draft, initialEdits));
  const [title, setTitle] = useState(initial.title);
  const [path, setPath] = useState(initial.path);
  const [tags, setTags] = useState<readonly string[]>(initial.tags);
  const [tagDraftInput, setTagDraftInput] = useState('');
  const [markdownBody, setMarkdownBody] = useState(initial.markdownBody);
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>(initial.viewMode);

  const emitSnapshot = (next: Partial<Omit<AdrDraftEditsSnapshot, 'approvalToken'>>): void => {
    onEditsChange?.({
      approvalToken: draft.approvalToken,
      title: next.title ?? title,
      path: next.path ?? path,
      tags: next.tags ?? tags,
      markdownBody: next.markdownBody ?? markdownBody,
      viewMode: next.viewMode ?? viewMode,
    });
  };

  const commitPendingTags = (rawInput: string): readonly string[] => {
    const parsed = parseTagTokens(rawInput);
    if (parsed.length === 0) return tags;
    const nextTags = mergeUniqueTags(tags, parsed);
    setTags(nextTags);
    setTagDraftInput('');
    emitSnapshot({ tags: nextTags });
    return nextTags;
  };

  const handleTagInputKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commitPendingTags(tagDraftInput);
    } else if (event.key === 'Backspace' && tagDraftInput.length === 0 && tags.length > 0) {
      const nextTags = tags.slice(0, -1);
      setTags(nextTags);
      emitSnapshot({ tags: nextTags });
    }
  };

  const effectiveTags = mergeUniqueTags(tags, parseTagTokens(tagDraftInput));
  const canSubmit =
    title.trim().length > 0 && path.trim().length > 0 && markdownBody.trim().length > 0;
  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!canSubmit) return;
    const finalTags = commitPendingTags(tagDraftInput);
    void onApprove({
      title: title.trim(),
      path: path.trim(),
      tags: finalTags,
      markdownBody: markdownBody.trim(),
    });
  };
  const updateField = (next: Partial<Omit<AdrDraftEditsSnapshot, 'approvalToken'>>): void => {
    if (next.title !== undefined) setTitle(next.title);
    if (next.path !== undefined) setPath(next.path);
    if (next.tags !== undefined) setTags(next.tags);
    if (next.markdownBody !== undefined) setMarkdownBody(next.markdownBody);
    if (next.viewMode !== undefined) setViewMode(next.viewMode);
    emitSnapshot(next);
  };

  return (
    <form data-testid="discussion-adr-approval-modal" onSubmit={handleSubmit} className="space-y-4 text-left">
      <AdrApprovalHeader moderatorModel={draft.moderatorModel} />
      <AdrMetaInputsRow
        title={title}
        path={path}
        onTitleChange={(next) => { updateField({ title: next }); }}
        onPathChange={(next) => { updateField({ path: next }); }}
      />
      <AdrTagInputField
        tags={tags}
        effectiveTags={effectiveTags}
        tagDraftInput={tagDraftInput}
        onTagDraftInputChange={setTagDraftInput}
        onKeyDown={handleTagInputKeyDown}
        onBlur={() => { if (tagDraftInput.trim().length > 0) commitPendingTags(tagDraftInput); }}
        onRemoveTag={(tag) => { updateField({ tags: tags.filter((item) => item !== tag) }); }}
      />
      <AdrMarkdownEditorField
        markdownBody={markdownBody}
        viewMode={viewMode}
        onViewModeChange={(next) => { updateField({ viewMode: next }); }}
        onMarkdownBodyChange={(next) => { updateField({ markdownBody: next }); }}
      />
      <AdrApprovalFooter
        errorMessage={errorMessage}
        canRun={canRun}
        canSubmit={canSubmit}
        onRequestDraft={onRequestDraft}
      />
    </form>
  );
}
