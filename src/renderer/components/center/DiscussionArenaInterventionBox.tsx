import { useRef, useState, type KeyboardEvent, type ReactElement, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionInterventionKind,
  DiscussionPremiseOverrideMode,
  SubmitDiscussionInterventionOptions,
} from '../../api/types';
import { TW_BTN_PRIMARY } from '../../styles/twTokens';
import {
  composePromptWithUploadedImages,
  extractUploadedImagePaths,
  uploadAttachedImagesOrFallback,
  useImageAttachments,
  type ConsoleMediaUploader,
} from '../common/imageAttachments';
import { ArrowUpIcon, ImageIcon } from '../icons/MonolineIcons';
import { DiscussionImageAttachmentsBar } from './DiscussionImageAttachmentsBar';
import { DiscussionInterventionModeControl } from './DiscussionInterventionModeControl';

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

/** Docked editorial `토론에 개입하기` composer pinned to the bottom of the left discussion column. */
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
  const [interventionKind, setInterventionKind] = useState<DiscussionInterventionKind>('general');
  const [premiseOverrideMode, setPremiseOverrideMode] =
    useState<DiscussionPremiseOverrideMode>('after_current_phase');
  const [uploadingImages, setUploadingImages] = useState(false);
  const [showModeOptions, setShowModeOptions] = useState(false);
  const localInputRef = useRef<HTMLTextAreaElement | null>(null);
  const effectiveInputRef = textareaRef ?? localInputRef;
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const imageAttachments = useImageAttachments(uploadingImages, imageInputRef);

  const handleSend = async (): Promise<void> => {
    const trimmed = interventionText.trim();
    const hasImages = imageAttachments.items.length > 0;
    if ((trimmed.length === 0 && !hasImages) || uploadingImages) {
      return;
    }
    let composedMessage = trimmed;
    let imagePaths: readonly string[] = [];
    if (hasImages) {
      setUploadingImages(true);
      try {
        const uploaded = await uploadAttachedImagesOrFallback(
          imageAttachments.items,
          onUploadMedia,
        );
        composedMessage = composePromptWithUploadedImages(trimmed, uploaded);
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

    const baseOpts: SubmitDiscussionInterventionOptions = {
      ...(interventionKind === 'premise_override'
        ? { kind: 'premise_override', premiseOverrideMode }
        : {}),
      ...(imagePaths.length > 0 ? { imagePaths } : {}),
    };
    const hasOpts =
      baseOpts.kind !== undefined ||
      baseOpts.premiseOverrideMode !== undefined ||
      (baseOpts.imagePaths !== undefined && baseOpts.imagePaths.length > 0);
    if (hasOpts) {
      onSubmitIntervention(composedMessage, baseOpts);
    } else {
      onSubmitIntervention(composedMessage);
    }
    setInterventionText('');
    imageAttachments.clearAll();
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

        <div className="flex items-center gap-1.5">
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

          <button
            type="button"
            data-testid="discussion-intervention-mode-toggle"
            aria-expanded={showModeOptions}
            onClick={() => {
              setShowModeOptions((prev) => !prev);
            }}
            className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors ${
              interventionKind === 'premise_override'
                ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
            }`}
          >
            {t(
              interventionKind === 'premise_override'
                ? 'discussionArena.intervention.premiseOverride'
                : 'discussionArena.intervention.mode',
            )}
          </button>
        </div>
      </div>

      {showModeOptions || interventionKind === 'premise_override' ? (
        <DiscussionInterventionModeControl
          kind={interventionKind}
          premiseOverrideMode={premiseOverrideMode}
          onChangeKind={setInterventionKind}
          onChangePremiseOverrideMode={setPremiseOverrideMode}
        />
      ) : null}

      <DiscussionImageAttachmentsBar
        fileInputRef={imageInputRef}
        fileInputTestId="discussion-intervention-image-input"
        items={imageAttachments.items}
        error={imageAttachments.error}
        isDragOver={imageAttachments.isDragOver}
        disabled={uploadingImages}
        compact
        onFileInputChange={imageAttachments.handleFileInputChange}
        onRemoveItem={imageAttachments.removeItem}
        onDismissError={imageAttachments.dismissError}
      />

      <div className="flex items-end gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 shadow-[var(--shadow-composer)] transition-colors focus-within:border-[var(--muted-foreground)]/50">
        <textarea
          ref={effectiveInputRef}
          aria-label={t('discussionArena.intervention.inputAria')}
          rows={2}
          value={interventionText}
          onKeyDown={handleKeyDown}
          onPaste={imageAttachments.handlePaste}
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
            (interventionText.trim().length === 0 && imageAttachments.items.length === 0) ||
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
