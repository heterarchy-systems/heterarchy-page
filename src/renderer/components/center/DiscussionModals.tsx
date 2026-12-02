import { useEffect, useId, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type {
  DiscussionAdrDraftResponse,
  DiscussionSourceSnippetResponse,
  ModeratorSystemPromptItem,
} from '../../api/types';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_PRIMARY,
  TW_INPUT,
  TW_MODAL_BACKDROP,
  TW_MODAL_SURFACE,
} from '../../styles/twTokens';
import {
  AlertIcon,
  ArchiveBookIcon,
  CheckIcon,
  CloseIcon,
  EditPencilIcon,
  FolderClosedIcon,
  GitBranchForkIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import { MarkdownContent } from '../common/MarkdownContent';
import { unwrapAdrDraftFields } from './synthesisMarkdownUtils';

export interface DiscussionForkModalProps {
  readonly open: boolean;
  readonly upToTurnSeq: number;
  readonly availablePhases?: readonly string[] | undefined;
  readonly moderatorPrompts?: readonly ModeratorSystemPromptItem[] | undefined;
  readonly currentModeratorPromptId?: string | null | undefined;
  readonly defaultBranchLabel?: string | undefined;
  readonly busy: boolean;
  readonly errorMessage: string | null;
  readonly onClose: () => void;
  readonly onConfirm: (input: {
    readonly branchLabel: string;
    readonly steeringPrompt: string | null;
    readonly upToPhaseId?: string | null | undefined;
    readonly moderatorSystemPromptId?: string | null | undefined;
  }) => Promise<void>;
}

function ForkModalForm({
  upToTurnSeq,
  availablePhases,
  moderatorPrompts,
  currentModeratorPromptId,
  defaultBranchLabel,
  busy,
  errorMessage,
  onClose,
  onConfirm,
}: Omit<DiscussionForkModalProps, 'open'>): ReactElement {
  const { t } = useTranslation();
  const titleId = useId();
  const branchInputId = useId();
  const steeringInputId = useId();
  const [branchLabel, setBranchLabel] = useState(() => defaultBranchLabel ?? '');
  const [steeringPrompt, setSteeringPrompt] = useState('');
  const [selectedPhaseId, setSelectedPhaseId] = useState<string>('');
  const [selectedModeratorPromptId, setSelectedModeratorPromptId] = useState<string>('');
  const trimmedLabel = branchLabel.trim();
  const trimmedSteering = steeringPrompt.trim();

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [busy, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="discussion-fork-modal"
      className={TW_MODAL_SURFACE}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--secondary)] text-[var(--foreground)]">
            <GitBranchForkIcon className="size-4" />
          </span>
          <div>
            <h3 id={titleId} className="text-base font-bold tracking-tight text-[var(--foreground)]">
              {t('discussionOutcome.modals.forkTitle')}
            </h3>
            <p className="text-xs text-[var(--muted-foreground)]">
              {t('discussionOutcome.modals.forkSubtitle', { seq: upToTurnSeq })}
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label={t('discussionOutcome.modals.forkCloseAria')}
          disabled={busy}
          onClick={onClose}
          className="rounded-full p-1 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
        >
          <CloseIcon className="size-4" />
        </button>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmedLabel.length === 0 || busy) {
            return;
          }
          void onConfirm({
            branchLabel: trimmedLabel,
            steeringPrompt: trimmedSteering.length > 0 ? trimmedSteering : null,
            ...(selectedPhaseId.length > 0 ? { upToPhaseId: selectedPhaseId } : {}),
            ...(selectedModeratorPromptId.length > 0
              ? { moderatorSystemPromptId: selectedModeratorPromptId }
              : {}),
          });
        }}
        className="space-y-3"
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={branchInputId} className="text-xs font-semibold text-[var(--foreground)]">
              {t('discussionOutcome.modals.branchName')}
            </label>
            <span
              data-testid="discussion-fork-preview-badge"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]"
            >
              <GitBranchForkIcon className="size-3 shrink-0" />
              <span>{t('discussionOutcome.branchLabel', { label: trimmedLabel.length > 0 ? trimmedLabel : '...' })}</span>
            </span>
          </div>
          <input
            id={branchInputId}
            type="text"
            required
            autoFocus
            disabled={busy}
            value={branchLabel}
            onChange={(event) => {
              setBranchLabel(event.target.value);
            }}
            placeholder={t('discussionOutcome.modals.branchPlaceholder')}
            className={TW_INPUT}
          />
        </div>

        {availablePhases !== undefined && availablePhases.length > 0 ? (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--foreground)]">
              {t('discussionOutcome.modals.phaseLabel')}
            </label>
            <select
              aria-label={t('discussionOutcome.modals.phaseAria')}
              data-testid="discussion-fork-phase-select"
              disabled={busy}
              value={selectedPhaseId}
              onChange={(event) => {
                setSelectedPhaseId(event.target.value);
              }}
              className={TW_INPUT}
            >
              <option value="">{t('discussionOutcome.modals.phaseDefault', { seq: upToTurnSeq })}</option>
              {availablePhases.map((phaseId) => (
                <option key={phaseId} value={phaseId}>
                  {phaseId}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {moderatorPrompts !== undefined && moderatorPrompts.length > 0 ? (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--foreground)]">
              {t('discussionOutcome.modals.moderatorLabel')}
            </label>
            <select
              aria-label={t('discussionOutcome.modals.moderatorAria')}
              data-testid="discussion-fork-moderator-prompt-select"
              disabled={busy}
              value={selectedModeratorPromptId}
              onChange={(event) => {
                setSelectedModeratorPromptId(event.target.value);
              }}
              className={TW_INPUT}
            >
              <option value="">
                {t('discussionOutcome.modals.moderatorKeep')}
                {currentModeratorPromptId !== null && currentModeratorPromptId !== undefined
                  ? ` (${currentModeratorPromptId})`
                  : ''}
              </option>
              {moderatorPrompts.map((prompt) => (
                <option key={prompt.promptId} value={prompt.promptId}>
                  {prompt.displayName} ({prompt.promptId})
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label
            htmlFor={steeringInputId}
            className="block text-xs font-semibold text-[var(--foreground)]"
          >
            {t('discussionOutcome.modals.steeringLabel')}
          </label>
          <textarea
            id={steeringInputId}
            rows={3}
            disabled={busy}
            value={steeringPrompt}
            onChange={(event) => {
              setSteeringPrompt(event.target.value);
            }}
            placeholder={t('discussionOutcome.modals.steeringPlaceholder')}
            className={`${TW_INPUT} resize-y leading-relaxed`}
          />
        </div>

        {errorMessage !== null ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-3 py-2 text-xs text-[var(--error)]"
          >
            <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button type="button" disabled={busy} onClick={onClose} className={TW_BTN_CANCEL_PILL}>
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            data-testid="discussion-fork-confirm-button"
            disabled={trimmedLabel.length === 0 || busy}
            className={`${TW_BTN_PRIMARY} px-4 py-2`}
          >
            <GitBranchForkIcon className="size-3.5" />
            <span>{t(busy ? 'discussionOutcome.modals.forkCreating' : 'discussionOutcome.modals.forkConfirm')}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export function DiscussionForkModal({
  open,
  ...rest
}: DiscussionForkModalProps): ReactElement | null {
  if (!open) {
    return null;
  }
  return (
    <div
      className={TW_MODAL_BACKDROP}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !rest.busy) {
          rest.onClose();
        }
      }}
    >
      <ForkModalForm key={`fork-${String(rest.upToTurnSeq)}`} {...rest} />
    </div>
  );
}

export interface DiscussionAdrApprovalModalProps {
  readonly open: boolean;
  readonly draft: DiscussionAdrDraftResponse | null;
  readonly busy: boolean;
  readonly errorMessage: string | null;
  readonly onClose: () => void;
  readonly onApprove: (input: {
    readonly title: string;
    readonly path: string;
    readonly tags: readonly string[];
    readonly markdownBody: string;
  }) => Promise<void>;
}

function parseTagsInput(raw: string): readonly string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

function AdrApprovalForm({
  draft,
  busy,
  errorMessage,
  onClose,
  onApprove,
}: {
  readonly draft: DiscussionAdrDraftResponse;
  readonly busy: boolean;
  readonly errorMessage: string | null;
  readonly onClose: () => void;
  readonly onApprove: DiscussionAdrApprovalModalProps['onApprove'];
}): ReactElement {
  const { t } = useTranslation();
  const titleId = useId();
  const adrTitleInputId = useId();
  const adrPathInputId = useId();
  const adrTagsInputId = useId();
  const adrBodyInputId = useId();

  const unwrappedDraft = unwrapAdrDraftFields(draft);
  const [title, setTitle] = useState(() => unwrappedDraft.title);
  const [path, setPath] = useState(() => unwrappedDraft.suggestedPath);
  const [tagsText, setTagsText] = useState(() => unwrappedDraft.tags.join(', '));
  const [markdownBody, setMarkdownBody] = useState(() => unwrappedDraft.markdownBody);
  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [busy, onClose]);

  const parsedTags = parseTagsInput(tagsText);
  const canSubmit =
    !busy &&
    title.trim().length > 0 &&
    path.trim().length > 0 &&
    markdownBody.trim().length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="discussion-adr-approval-modal"
      className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 text-left shadow-[var(--shadow-modal)]"
    >
      <div className="flex shrink-0 items-start justify-between gap-3 pb-3 border-b border-[var(--card-border)]">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--secondary)] text-[var(--foreground)]">
            <ArchiveBookIcon className="size-4" />
          </span>
          <div>
            <h3 id={titleId} className="text-base font-bold tracking-tight text-[var(--foreground)]">
              {t('discussionOutcome.modals.adrTitle')}
            </h3>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              {t('discussionOutcome.modals.adrAuthor')} · <span className="font-mono">{draft.moderatorModel}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label={t('discussionOutcome.modals.adrCloseAria')}
          disabled={busy}
          onClick={onClose}
          className="rounded-full p-1 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
        >
          <CloseIcon className="size-4" />
        </button>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!canSubmit) {
            return;
          }
          void onApprove({
            title: title.trim(),
            path: path.trim(),
            tags: parsedTags,
            markdownBody: markdownBody.trim(),
          });
        }}
        className="flex min-h-0 flex-1 flex-col gap-3 pt-4"
      >
        <div
          role="note"
          data-testid="discussion-adr-human-permission-banner"
          className="flex items-start gap-2 rounded-2xl border border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--debate-butter-ink)]"
        >
          <ShieldIcon className="mt-0.5 size-4 shrink-0 text-[var(--debate-butter-accent)]" />
          <span>{t('discussionOutcome.modals.adrBanner')}</span>
        </div>

        <div className="codex-scroll min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor={adrTitleInputId} className="text-xs font-semibold text-[var(--foreground)]">
                {t('discussionOutcome.modals.adrTitleLabel')}
              </label>
              <input
                id={adrTitleInputId}
                type="text"
                required
                disabled={busy}
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                }}
                className={TW_INPUT}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={adrPathInputId} className="text-xs font-semibold text-[var(--foreground)]">
                {t('discussionOutcome.modals.adrPathLabel')}
              </label>
              <input
                id={adrPathInputId}
                type="text"
                required
                disabled={busy}
                value={path}
                onChange={(event) => {
                  setPath(event.target.value);
                }}
                className={`${TW_INPUT} font-mono`}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor={adrTagsInputId} className="text-xs font-semibold text-[var(--foreground)]">
              {t('discussionOutcome.modals.adrTagsLabel')}
            </label>
            <input
              id={adrTagsInputId}
              type="text"
              disabled={busy}
              value={tagsText}
              onChange={(event) => {
                setTagsText(event.target.value);
              }}
              placeholder="adr, architecture, discussion"
              className={TW_INPUT}
            />
            {parsedTags.length > 0 ? (
              <div className="flex flex-wrap gap-1 pt-1">
                {parsedTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={adrBodyInputId} className="text-xs font-semibold text-[var(--foreground)]">
                {t('discussionOutcome.modals.adrBodyLabel')}
              </label>
              <div
                role="group"
                aria-label={t('discussionOutcome.modals.adrViewToggleAria')}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)]/80 p-0.5"
              >
                <button
                  type="button"
                  data-testid="discussion-adr-modal-mode-preview"
                  aria-pressed={viewMode === 'preview'}
                  onClick={() => {
                    setViewMode('preview');
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                    viewMode === 'preview'
                      ? 'bg-[var(--background)] text-[var(--foreground)]'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <span>{t('discussionOutcome.modals.adrPreview')}</span>
                </button>
                <button
                  type="button"
                  data-testid="discussion-adr-modal-mode-edit"
                  aria-pressed={viewMode === 'edit'}
                  onClick={() => {
                    setViewMode('edit');
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                    viewMode === 'edit'
                      ? 'bg-[var(--background)] text-[var(--foreground)]'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <EditPencilIcon className="size-3 shrink-0" />
                  <span>{t('discussionOutcome.modals.adrEdit')}</span>
                </button>
              </div>
            </div>
            {viewMode === 'preview' ? (
              <div
                data-testid="discussion-adr-modal-markdown-preview"
                className="codex-scroll max-h-80 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5"
              >
                <MarkdownContent text={markdownBody} />
              </div>
            ) : (
              <textarea
                id={adrBodyInputId}
                rows={12}
                required
                disabled={busy}
                value={markdownBody}
                onChange={(event) => {
                  setMarkdownBody(event.target.value);
                }}
                className="codex-scroll w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 font-mono text-xs leading-relaxed text-[var(--foreground)] focus:outline-none"
              />
            )}
          </div>
        </div>

        {errorMessage !== null ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-3 py-2 text-xs text-[var(--error)]"
          >
            <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--card-border)] pt-3">
          <button type="button" disabled={busy} onClick={onClose} className={TW_BTN_CANCEL_PILL}>
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            data-testid="discussion-adr-approve-submit"
            disabled={!canSubmit}
            className={`${TW_BTN_PRIMARY} px-4 py-2`}
          >
            <CheckIcon className="size-3.5" />
            <span>{t(busy ? 'discussionOutcome.modals.adrSaving' : 'discussionOutcome.modals.adrApprove')}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export function DiscussionAdrApprovalModal({
  open,
  draft,
  ...rest
}: DiscussionAdrApprovalModalProps): ReactElement | null {
  if (!open || draft === null) {
    return null;
  }
  return (
    <div
      className={TW_MODAL_BACKDROP}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !rest.busy) {
          rest.onClose();
        }
      }}
    >
      <AdrApprovalForm key={draft.approvalToken} draft={draft} {...rest} />
    </div>
  );
}

export interface DiscussionSourcePreviewDrawerProps {
  readonly open: boolean;
  readonly loading: boolean;
  readonly errorMessage: string | null;
  readonly targetLabel: string | null;
  readonly snippet: DiscussionSourceSnippetResponse | null;
  readonly highlightStartLine: number | null;
  readonly highlightEndLine: number | null;
  readonly onClose: () => void;
}

export function DiscussionSourcePreviewDrawer({
  open,
  loading,
  errorMessage,
  targetLabel,
  snippet,
  highlightStartLine,
  highlightEndLine,
  onClose,
}: DiscussionSourcePreviewDrawerProps): ReactElement {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() === true;
  const titleId = useId();

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence initial={false}>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/25"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            data-testid="discussion-source-preview-drawer"
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
            transition={{ duration: reduceMotion ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex h-full w-full max-w-2xl flex-col border-l border-[var(--border)] bg-[var(--card)] text-left shadow-[var(--shadow-modal)]"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--card-border)] bg-[var(--sidebar)] px-5 py-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <FolderClosedIcon className="size-4 shrink-0 text-[var(--muted-foreground)]" />
                  <h3
                    id={titleId}
                    className="truncate text-sm font-bold tracking-tight text-[var(--foreground)]"
                  >
                    {t('discussionOutcome.modals.previewTitle')}
                  </h3>
                  {snippet !== null ? (
                    <span className="shrink-0 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)] tabular-nums">
                      {t('discussionOutcome.modals.previewRange', { start: snippet.startLine, end: snippet.endLine, total: snippet.totalLines })}
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 truncate font-mono text-xs text-[var(--link)]">
                  {snippet?.relativePath ?? targetLabel ?? ''}
                </p>
              </div>

              <button
                type="button"
                aria-label={t('discussionOutcome.modals.previewCloseAria')}
                onClick={onClose}
                className="rounded-full p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
              >
                <CloseIcon className="size-4" />
              </button>
            </div>

            <div className="codex-scroll min-h-0 flex-1 overflow-y-auto p-4">
              {loading ? (
                <div className="py-10 text-center text-xs text-[var(--muted-foreground)]">
                  {t('discussionOutcome.modals.previewLoading')}
                </div>
              ) : errorMessage !== null ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-4 py-3 text-xs text-[var(--error)]"
                >
                  <AlertIcon className="mt-0.5 size-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              ) : snippet === null || snippet.lines.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--muted-foreground)]">
                  {t('discussionOutcome.modals.previewEmpty')}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-[var(--card-border)] bg-[var(--background)]">
                  <table className="w-full border-collapse font-mono text-xs">
                    <tbody>
                      {snippet.lines.map((line) => {
                        const isHighlighted =
                          highlightStartLine !== null &&
                          line.lineNumber >= highlightStartLine &&
                          line.lineNumber <= (highlightEndLine ?? highlightStartLine);
                        return (
                          <tr
                            key={line.lineNumber}
                            data-highlighted={isHighlighted ? 'true' : 'false'}
                            className={
                              isHighlighted
                                ? 'bg-[var(--link-soft)]'
                                : 'hover:bg-[var(--sidebar)]/70'
                            }
                          >
                            <td
                              className={`w-14 select-none border-r border-[var(--card-border)] px-3 py-0.5 text-right text-[11px] tabular-nums ${
                                isHighlighted
                                  ? 'border-l-2 border-l-[var(--link)] font-semibold text-[var(--link)]'
                                  : 'text-[var(--muted-foreground)]'
                              }`}
                            >
                              {String(line.lineNumber)}
                            </td>
                            <td className="px-3 py-0.5 whitespace-pre text-[var(--foreground)]">
                              {line.content.length > 0 ? line.content : ' '}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
