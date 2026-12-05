import { useRef, useState, type KeyboardEvent, type ReactElement, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { SubmitDiscussionInterventionOptions } from '../../api/types';
import { TW_BTN_PRIMARY } from '../../styles/twTokens';
import {
  composePromptWithUploadedImages,
  extractUploadedImagePaths,
  uploadAttachedImagesOrFallback,
  useImageAttachments,
  type ConsoleMediaUploader,
} from '../common/imageAttachments';
import { ArrowUpIcon, ImageIcon } from '../icons/MonolineIcons';
import { PastedDocumentCardsStrip } from './ComposerDocumentAttachmentsBar';
import {
  composePromptWithAttachedDocuments,
  mergeExpandedAttachmentIntoDraft,
  usePastedTextAttachments,
} from './composerDocumentAttachments';
import { DiscussionImageAttachmentsBar } from './DiscussionImageAttachmentsBar';

export interface DiscussionArenaInterventionBoxProps {
  readonly running: boolean;
  readonly canRun: boolean;
  readonly queuedInterventionCount: number;
  readonly textareaRef?: RefObject<HTMLTextAreaElement | null> | undefined;
  readonly onUploadMedia?: ConsoleMediaUploader | undefined;
  readonly onSubmitIntervention: (
    message: string,
    options?: SubmitDiscussionInterventionOptions,
  ) => void;
}

/** Docked editorial `토론에 개입하기` composer pinned to the bottom of the discussion arena. */
export function DiscussionArenaInterventionBox({
  running,
  canRun,
  queuedInterventionCount,
  textareaRef,
  onUploadMedia,
  onSubmitIntervention,
}: DiscussionArenaInterventionBoxProps): ReactElement {
  const { t } = useTranslation();
  const [interventionText, setInterventionText] = useState('');
  const [uploadingImages, setUploadingImages] = useState(false);
  const localInputRef = useRef<HTMLTextAreaElement | null>(null);
  const effectiveInputRef = textareaRef ?? localInputRef;
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const imageAttachments = useImageAttachments(uploadingImages, imageInputRef);
  const pastedAttachments = usePastedTextAttachments(uploadingImages);

  const handleSend = async (): Promise<void> => {
    const trimmed = interventionText.trim();
    const hasImages = imageAttachments.items.length > 0;
    const hasPastedDocs = pastedAttachments.items.length > 0;
    if ((trimmed.length === 0 && !hasImages && !hasPastedDocs) || uploadingImages) {
      return;
    }
    let composedMessage = hasPastedDocs
      ? composePromptWithAttachedDocuments(trimmed, pastedAttachments.items)
      : trimmed;
    let imagePaths: readonly string[] = [];
    if (hasImages) {
      setUploadingImages(true);
      try {
        const uploaded = await uploadAttachedImagesOrFallback(
          imageAttachments.items,
          onUploadMedia,
        );
        composedMessage = composePromptWithUploadedImages(composedMessage, uploaded);
        imagePaths = extractUploadedImagePaths(uploaded);
      } catch (error: unknown) {
        imageAttachments.setError(
          error instanceof Error && error.message.trim().length > 0
            ? t('discussionArena.intervention.uploadFailedWithReason', { reason: error.message })
            : t('discussionArena.intervention.uploadFailed'),
        );
        return;
      } finally {
        setUploadingImages(false);
      }
    }

    if (imagePaths.length > 0) {
      onSubmitIntervention(composedMessage, { imagePaths });
    } else {
      onSubmitIntervention(composedMessage);
    }
    setInterventionText('');
    imageAttachments.clearAll();
    pastedAttachments.clearAll();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleSend();
    }
  };

  return (
    <form
      data-testid="discussion-intervention-box"
      data-running={running ? 'true' : 'false'}
      onDragOver={imageAttachments.handleDragOver}
      onDragLeave={imageAttachments.handleDragLeave}
      onDrop={imageAttachments.handleDrop}
      onPaste={imageAttachments.handlePaste}
      onSubmit={(event) => {
        event.preventDefault();
        void handleSend();
      }}
      className="shrink-0 space-y-2 border-t border-[var(--card-border)] bg-[var(--background)] px-6 pt-3.5 pb-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--foreground)]">
          {t('discussionArena.intervention.heading')}
        </span>

        <button
          type="button"
          data-testid="discussion-intervention-image-button"
          disabled={uploadingImages}
          onClick={imageAttachments.openFilePicker}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
        >
          <ImageIcon className="size-3 shrink-0" />
          <span>
            {t('discussionArena.intervention.image')}
            {imageAttachments.items.length > 0
              ? ` (${String(imageAttachments.items.length)})`
              : ''}
          </span>
        </button>
      </div>

      <DiscussionImageAttachmentsBar
        fileInputRef={imageInputRef}
        fileInputTestId="discussion-intervention-image-input"
        items={imageAttachments.items}
        error={imageAttachments.error ?? pastedAttachments.error}
        isDragOver={imageAttachments.isDragOver}
        disabled={uploadingImages}
        compact
        onFileInputChange={imageAttachments.handleFileInputChange}
        onRemoveItem={imageAttachments.removeItem}
        onDismissError={() => {
          imageAttachments.dismissError();
          pastedAttachments.dismissError();
        }}
      />

      <PastedDocumentCardsStrip
        items={pastedAttachments.items}
        disabled={uploadingImages}
        onRemoveItem={pastedAttachments.removeItem}
        onExpandItemToTextField={(doc) => {
          setInterventionText((prev) => mergeExpandedAttachmentIntoDraft(prev, doc.content));
          pastedAttachments.removeItem(doc.id);
        }}
      />

      <div className="flex items-end gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 shadow-[var(--shadow-composer)] transition-colors focus-within:border-[var(--muted-foreground)]/50">
        <textarea
          ref={effectiveInputRef}
          aria-label={t('discussionArena.intervention.inputAria')}
          rows={2}
          value={interventionText}
          onKeyDown={handleKeyDown}
          onPaste={(event) => {
            imageAttachments.handlePaste(event);
            pastedAttachments.handleTextPaste(event);
          }}
          onChange={(event) => {
            setInterventionText(event.target.value);
          }}
          placeholder={t('discussionArena.intervention.placeholder')}
          className="min-h-10 min-w-0 flex-1 resize-none bg-transparent text-sm leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
        />
        <button
          type="submit"
          data-testid="discussion-intervention-submit-button"
          disabled={
            uploadingImages ||
            (interventionText.trim().length === 0 &&
              imageAttachments.items.length === 0 &&
              pastedAttachments.items.length === 0) ||
            (!running && !canRun)
          }
          className={`${TW_BTN_PRIMARY} shrink-0 cursor-pointer rounded-full px-3.5 py-1.5`}
        >
          <span>
            {t(running ? 'discussionArena.intervention.sendToModerator' : 'discussionArena.intervention.interveneAndContinue')}
          </span>
          <ArrowUpIcon className="size-3.5 shrink-0" />
        </button>
      </div>

      <p role="status" aria-live="polite" className="text-[11px] text-[var(--muted-foreground)]">
        {queuedInterventionCount > 0
          ? t('discussionArena.intervention.queuedStatus', { count: queuedInterventionCount })
          : t('discussionArena.intervention.idleStatus')}
      </p>
    </form>
  );
}
