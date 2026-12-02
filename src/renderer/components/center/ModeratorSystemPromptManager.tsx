import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ModeratorSystemPromptItem,
  UpsertModeratorSystemPromptRequest,
} from '../../api/types';
import {
  defaultDiscussionPersonaAssignmentsStore,
  useDiscussionPersonaAssignments,
} from '../../stores/discussionPersonaAssignmentsStore';
import { BUILTIN_MODERATOR_PROMPT_FALLBACKS } from './discussionMultipartyConfig';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_INPUT } from '../../styles/twTokens';
import {
  AlertIcon,
  CheckIcon,
  CopyIcon,
  EditPencilIcon,
  PlusIcon,
  RefreshIcon,
  ShieldIcon,
  TrashIcon,
} from '../icons/MonolineIcons';

export interface ModeratorSystemPromptManagerProps {
  readonly prompts: readonly ModeratorSystemPromptItem[] | undefined;
  readonly onUpsert?: ((request: UpsertModeratorSystemPromptRequest) => Promise<void>) | undefined;
  readonly onDelete?: ((promptId: string) => Promise<void>) | undefined;
  readonly onRefresh?: (() => void) | undefined;
}

export function ModeratorSystemPromptManager({
  prompts,
  onUpsert,
  onDelete,
  onRefresh,
}: ModeratorSystemPromptManagerProps): ReactElement {
  const { t } = useTranslation();
  const assignments = useDiscussionPersonaAssignments(defaultDiscussionPersonaAssignmentsStore);
  const selectedPromptId = assignments.moderatorSystemPromptId ?? 'inquiry';
  const catalog =
    prompts !== undefined && prompts.length > 0 ? prompts : BUILTIN_MODERATOR_PROMPT_FALLBACKS;

  const [editorOpen, setEditorOpen] = useState(false);
  const [promptId, setPromptId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [description, setDescription] = useState('');
  const [protocolKind, setProtocolKind] = useState('custom');
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const openNewEditor = (): void => {
    setPromptId('');
    setDisplayName('');
    setDescription('');
    setProtocolKind('custom');
    setInstructions('');
    setErrorMessage(null);
    setSuccessMessage(null);
    setEditorOpen(true);
  };

  const openEditOrDuplicate = (item: ModeratorSystemPromptItem, duplicate: boolean): void => {
    setPromptId(duplicate ? `${item.promptId}-custom` : item.promptId);
    setDisplayName(duplicate ? `${item.displayName} (사본)` : item.displayName);
    setDescription(item.description);
    setProtocolKind(duplicate ? 'custom' : item.protocolKind);
    setInstructions(item.instructions);
    setErrorMessage(null);
    setSuccessMessage(null);
    setEditorOpen(true);
  };

  const handleSave = async (): Promise<void> => {
    if (onUpsert === undefined) {
      return;
    }
    const trimmedPromptId = promptId.trim();
    const trimmedName = displayName.trim();
    const trimmedInstructions = instructions.trim();
    if (trimmedName.length === 0 || trimmedInstructions.length === 0) {
      setErrorMessage(t('discussionSetup.moderatorPrompts.nameAndBodyRequired'));
      return;
    }
    const reservedBuiltInIds = new Set([
      ...BUILTIN_MODERATOR_PROMPT_FALLBACKS.map((item) => item.promptId),
      ...catalog.filter((item) => item.builtIn).map((item) => item.promptId),
    ]);
    if (trimmedPromptId.length > 0 && reservedBuiltInIds.has(trimmedPromptId)) {
      setErrorMessage(t('discussionSetup.moderatorPrompts.builtInReserved', { id: trimmedPromptId }));
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await onUpsert({
        promptId: trimmedPromptId.length > 0 ? trimmedPromptId : null,
        displayName: trimmedName,
        description: description.trim(),
        protocolKind: protocolKind.trim().length > 0 ? protocolKind.trim() : 'custom',
        instructions: trimmedInstructions,
      });
      setSuccessMessage(t('discussionSetup.moderatorPrompts.saved', { name: trimmedName }));
      setEditorOpen(false);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionSetup.moderatorPrompts.saveFailed'),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (targetId: string): Promise<void> => {
    if (onDelete === undefined) {
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await onDelete(targetId);
      if (selectedPromptId === targetId) {
        defaultDiscussionPersonaAssignmentsStore.setModeratorSystemPrompt('inquiry');
      }
      setSuccessMessage(t('discussionSetup.moderatorPrompts.deleted', { id: targetId }));
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('discussionSetup.moderatorPrompts.deleteFailed'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="moderator-system-prompt-manager"
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ShieldIcon className="size-4 text-[var(--link)]" />
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              {t('discussionSetup.moderatorPrompts.title')}
            </h3>
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)]">
            {t('discussionSetup.moderatorPrompts.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onRefresh !== undefined ? (
            <button
              type="button"
              onClick={onRefresh}
              className={TW_BTN_SECONDARY}
              aria-label={t('discussionSetup.moderatorPrompts.refreshAria')}
            >
              <RefreshIcon className="size-3.5" />
              <span>{t('common.refresh')}</span>
            </button>
          ) : null}
          {onUpsert !== undefined ? (
            <button
              type="button"
              data-testid="moderator-prompt-new-btn"
              onClick={openNewEditor}
              className={`${TW_BTN_PRIMARY} px-3 py-1.5`}
            >
              <PlusIcon className="size-3.5" />
              <span>{t('discussionSetup.moderatorPrompts.newProtocol')}</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="space-y-3 p-4">
        {errorMessage !== null ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-3 py-2 text-xs text-[var(--error)]"
          >
            <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {successMessage !== null ? (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-3 py-2 text-xs text-[var(--success)]"
          >
            <CheckIcon className="size-3.5 shrink-0" />
            <span>{successMessage}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {catalog.map((item) => {
            const active = selectedPromptId === item.promptId;
            return (
              <div
                key={item.promptId}
                data-testid={`moderator-prompt-card-${item.promptId}`}
                className={`flex flex-col justify-between gap-2 rounded-2xl border p-3 transition-colors ${
                  active
                    ? 'border-[var(--link)]/50 bg-[var(--link-soft)]/35'
                    : 'border-[var(--card-border)] bg-[var(--background)]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-[var(--foreground)]">
                      {item.displayName}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]">
                        {t(item.builtIn ? 'discussionSetup.moderatorPrompts.builtIn' : 'discussionSetup.moderatorPrompts.custom')} · <span className="font-mono">{item.protocolKind}</span>
                      </span>
                      <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                        {item.sha256.slice(0, 8)}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                    {item.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                  <button
                    type="button"
                    data-testid={`moderator-prompt-select-${item.promptId}`}
                    onClick={() => {
                      defaultDiscussionPersonaAssignmentsStore.setModeratorSystemPrompt(item.promptId);
                    }}
                    className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-[var(--foreground)] text-[var(--background)]'
                        : 'border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--secondary)]'
                    }`}
                  >
                    {t(active ? 'discussionSetup.moderatorPrompts.applied' : 'discussionSetup.moderatorPrompts.applyDefault')}
                  </button>

                  <div className="flex items-center gap-1">
                    {onUpsert !== undefined ? (
                      <button
                        type="button"
                        data-testid={`moderator-prompt-duplicate-${item.promptId}`}
                        onClick={() => {
                          openEditOrDuplicate(item, true);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                      >
                        <CopyIcon className="size-3" />
                        <span>{t('discussionSetup.moderatorPrompts.duplicate')}</span>
                      </button>
                    ) : null}
                    {!item.builtIn && onUpsert !== undefined ? (
                      <button
                        type="button"
                        data-testid={`moderator-prompt-edit-${item.promptId}`}
                        onClick={() => {
                          openEditOrDuplicate(item, false);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                      >
                        <EditPencilIcon className="size-3" />
                        <span>{t('discussionSetup.moderatorPrompts.edit')}</span>
                      </button>
                    ) : null}
                    {!item.builtIn && onDelete !== undefined ? (
                      <button
                        type="button"
                        disabled={busy}
                        data-testid={`moderator-prompt-delete-${item.promptId}`}
                        onClick={() => {
                          void handleDelete(item.promptId);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--error)] hover:bg-[var(--error-soft)] disabled:opacity-45"
                      >
                        <TrashIcon className="size-3" />
                        <span>{t('discussionSetup.shared.delete')}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {editorOpen ? (
          <form
            data-testid="moderator-prompt-editor-form"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSave();
            }}
            className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--sidebar)]/60 p-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
                <span>{t('discussionSetup.moderatorPrompts.idLabel')}</span>
                <input
                  type="text"
                  data-testid="moderator-prompt-input-id"
                  value={promptId}
                  onChange={(event) => {
                    setPromptId(event.target.value);
                  }}
                  placeholder={t('discussionSetup.moderatorPrompts.idPlaceholder')}
                  className={`${TW_INPUT} font-mono`}
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
                <span>{t('discussionSetup.moderatorPrompts.nameLabel')}</span>
                <input
                  type="text"
                  required
                  data-testid="moderator-prompt-input-name"
                  value={displayName}
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                  }}
                  placeholder={t('discussionSetup.moderatorPrompts.namePlaceholder')}
                  className={TW_INPUT}
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
                <span>{t('discussionSetup.moderatorPrompts.kindLabel')}</span>
                <input
                  type="text"
                  value={protocolKind}
                  onChange={(event) => {
                    setProtocolKind(event.target.value);
                  }}
                  placeholder="custom"
                  className={TW_INPUT}
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-medium text-[var(--foreground)]">
              <span>{t('discussionSetup.moderatorPrompts.descriptionLabel')}</span>
              <input
                type="text"
                data-testid="moderator-prompt-input-description"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                }}
                placeholder={t('discussionSetup.moderatorPrompts.descriptionPlaceholder')}
                className={TW_INPUT}
              />
            </label>

            <label className="block space-y-1 text-xs font-medium text-[var(--foreground)]">
              <span>{t('discussionSetup.moderatorPrompts.instructionsLabel')}</span>
              <textarea
                rows={5}
                required
                data-testid="moderator-prompt-input-instructions"
                value={instructions}
                onChange={(event) => {
                  setInstructions(event.target.value);
                }}
                placeholder={t('discussionSetup.moderatorPrompts.instructionsPlaceholder')}
                className={`${TW_INPUT} resize-y leading-relaxed`}
              />
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditorOpen(false);
                }}
                className={TW_BTN_SECONDARY}
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                data-testid="moderator-prompt-save-btn"
                disabled={busy}
                className={`${TW_BTN_PRIMARY} px-4 py-1.5`}
              >
                <span>{t(busy ? 'discussionSetup.moderatorPrompts.saving' : 'discussionSetup.moderatorPrompts.save')}</span>
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
}
