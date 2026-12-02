import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
import { ArrowRightIcon, CloseIcon, DiscussionIcon, ImageIcon } from '../icons/MonolineIcons';
import { DiscussionImageAttachmentsBar } from './DiscussionImageAttachmentsBar';

export interface DiscussionInterventionModeControlProps {
  readonly kind: DiscussionInterventionKind;
  readonly premiseOverrideMode: DiscussionPremiseOverrideMode;
  readonly onChangeKind: (kind: DiscussionInterventionKind) => void;
  readonly onChangePremiseOverrideMode: (mode: DiscussionPremiseOverrideMode) => void;
}

export function DiscussionInterventionModeControl({
  kind,
  premiseOverrideMode,
  onChangeKind,
  onChangePremiseOverrideMode,
}: DiscussionInterventionModeControlProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="discussion-intervention-mode-control"
      className="space-y-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/70 p-2 text-[11px]"
    >
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          data-testid="discussion-intervention-kind-general"
          aria-pressed={kind === 'general'}
          onClick={() => {
            onChangeKind('general');
          }}
          className={`cursor-pointer rounded-full px-2 py-0.5 font-medium transition-colors ${
            kind === 'general'
              ? 'bg-[var(--secondary)] text-[var(--foreground)]'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
          }`}
        >
          {t('discussionRoom.intervention.kindGeneral')}
        </button>
        <button
          type="button"
          data-testid="discussion-intervention-kind-premise-override"
          aria-pressed={kind === 'premise_override'}
          onClick={() => {
            onChangeKind('premise_override');
          }}
          className={`cursor-pointer rounded-full px-2 py-0.5 font-medium transition-colors ${
            kind === 'premise_override'
              ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
          }`}
        >
          {t('discussionRoom.intervention.kindPremise')}
        </button>
      </div>

      {kind === 'premise_override' ? (
        <div
          data-testid="discussion-premise-override-mode-group"
          className="flex flex-wrap items-center gap-1 pt-0.5"
        >
          <button
            type="button"
            data-testid="discussion-premise-mode-after-phase"
            aria-pressed={premiseOverrideMode === 'after_current_phase'}
            onClick={() => {
              onChangePremiseOverrideMode('after_current_phase');
            }}
            className={`cursor-pointer rounded-lg border px-2 py-0.5 transition-colors ${
              premiseOverrideMode === 'after_current_phase'
                ? 'border-[var(--link)]/45 bg-[var(--link-soft)] text-[var(--foreground)]'
                : 'border-[var(--card-border)] text-[var(--muted-foreground)]'
            }`}
          >
            {t('discussionRoom.intervention.premiseAfterPhase')}
          </button>
          <button
            type="button"
            data-testid="discussion-premise-mode-restart"
            aria-pressed={premiseOverrideMode === 'restart_phase_immediately'}
            onClick={() => {
              onChangePremiseOverrideMode('restart_phase_immediately');
            }}
            className={`cursor-pointer rounded-lg border px-2 py-0.5 transition-colors ${
              premiseOverrideMode === 'restart_phase_immediately'
                ? 'border-[var(--warning)]/45 bg-[var(--warning-soft)] text-[var(--warning)]'
                : 'border-[var(--card-border)] text-[var(--muted-foreground)]'
            }`}
          >
            {t('discussionRoom.intervention.premiseRestart')}
          </button>
        </div>
      ) : (
        <div className="text-[11px] text-[var(--muted-foreground)]">
          {t('discussionRoom.intervention.generalBoundary')}
        </div>
      )}
    </div>
  );
}

export interface DiscussionInterventionFloatingComposerProps {
  readonly open: boolean;
  readonly onChangeOpen: (open: boolean) => void;
  readonly running: boolean;
  readonly canRun: boolean;
  readonly reduceMotion: boolean;
  readonly moderatorDisplayName: string;
  readonly queuedInterventionCount: number;
  readonly onUploadMedia?: ConsoleMediaUploader | undefined;
  readonly onSubmitIntervention: (
    message: string,
    options?: SubmitDiscussionInterventionOptions,
  ) => void;
}

export function DiscussionInterventionFloatingComposer({
  open,
  onChangeOpen,
  running,
  canRun,
  reduceMotion,
  moderatorDisplayName,
  queuedInterventionCount,
  onUploadMedia,
  onSubmitIntervention,
}: DiscussionInterventionFloatingComposerProps): ReactElement {
  const { t } = useTranslation();
  const [interventionText, setInterventionText] = useState('');
  const [interventionKind, setInterventionKind] = useState<DiscussionInterventionKind>('general');
  const [premiseOverrideMode, setPremiseOverrideMode] =
    useState<DiscussionPremiseOverrideMode>('after_current_phase');
  const [uploadingImages, setUploadingImages] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const imageAttachments = useImageAttachments(uploadingImages, imageInputRef);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [open]);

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
            ? t('discussionRoom.errors.imageUploadFailedWithReason', { message: error.message })
            : t('discussionRoom.errors.imageUploadFailed'),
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
    onChangeOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onChangeOpen(false);
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="pointer-events-none absolute right-6 bottom-6 z-30 flex flex-col items-end gap-3">
      <AnimatePresence initial={false}>
        {open ? (
          <motion.form
            key="discussion-intervention-popover"
            data-testid="discussion-intervention-popover"
            data-running={running ? 'true' : 'false'}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            onDragOver={imageAttachments.handleDragOver}
            onDragLeave={imageAttachments.handleDragLeave}
            onDrop={imageAttachments.handleDrop}
            onPaste={imageAttachments.handlePaste}
            onSubmit={(event) => {
              event.preventDefault();
              void handleSend();
            }}
            className="debate-harmony-composer pointer-events-auto w-80 space-y-2.5 rounded-3xl border p-4 shadow-[var(--shadow-modal)] sm:w-96"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <DiscussionIcon className="size-3.5 shrink-0 text-[var(--debate-butter-accent)]" />
                  <span className="text-xs font-semibold text-[var(--debate-ink)]">
                    {t('discussionRoom.intervention.title')}
                  </span>
                  <span className="truncate font-mono text-[11px] text-[var(--debate-muted)]">
                    {moderatorDisplayName}
                  </span>
                </div>
                <p
                  role="status"
                  aria-live="polite"
                  className="text-[11px] leading-relaxed text-[var(--debate-muted)]"
                >
                  {queuedInterventionCount > 0
                    ? t('discussionRoom.intervention.queued', { count: queuedInterventionCount })
                    : t('discussionRoom.intervention.idleHint')}
                </p>
              </div>

              <button
                type="button"
                aria-label={t('discussionRoom.intervention.close')}
                onClick={() => {
                  onChangeOpen(false);
                }}
                className="rounded-full p-1 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
              >
                <CloseIcon className="size-3.5" />
              </button>
            </div>

            <DiscussionInterventionModeControl
              kind={interventionKind}
              premiseOverrideMode={premiseOverrideMode}
              onChangeKind={setInterventionKind}
              onChangePremiseOverrideMode={setPremiseOverrideMode}
            />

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

            <textarea
              ref={inputRef}
              aria-label={t('discussionRoom.intervention.inputLabel')}
              rows={3}
              value={interventionText}
              onKeyDown={handleKeyDown}
              onPaste={imageAttachments.handlePaste}
              onChange={(event) => {
                setInterventionText(event.target.value);
              }}
              placeholder={t(
                running
                  ? 'discussionRoom.intervention.placeholderRunning'
                  : 'discussionRoom.intervention.placeholderIdle',
              )}
              className="w-full resize-none rounded-2xl border border-[var(--debate-border)]/80 bg-[var(--card)]/90 px-3 py-2 text-sm leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--debate-border-active)] focus:outline-none"
            />

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="discussion-intervention-image-button"
                  disabled={uploadingImages}
                  onClick={imageAttachments.openFilePicker}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--debate-border)] bg-[var(--card)]/90 px-2 py-1 text-[11px] font-medium text-[var(--debate-ink)] transition-colors hover:bg-[var(--secondary)] disabled:opacity-45"
                >
                  <ImageIcon className="size-3 text-[var(--debate-muted)]" />
                  <span>
                    {imageAttachments.items.length > 0
                      ? t('discussionRoom.composer.imagesWithCount', { count: imageAttachments.items.length })
                      : t('discussionRoom.composer.images')}
                  </span>
                </button>
                <span className="text-[11px] text-[var(--debate-muted)]">⌘/Ctrl + Enter</span>
              </div>
              <button
                type="submit"
                disabled={
                  uploadingImages ||
                  (interventionText.trim().length === 0 && imageAttachments.items.length === 0) ||
                  (!running && !canRun)
                }
                className={`${TW_BTN_PRIMARY} px-3.5 py-1.5`}
              >
                <span>{t(running ? 'discussionRoom.intervention.sendRunning' : 'discussionRoom.intervention.sendIdle')}</span>
                <ArrowRightIcon className="size-3.5" />
              </button>
            </div>
          </motion.form>
        ) : null}
      </AnimatePresence>

      <button
        type="button"
        data-testid="discussion-intervention-fab"
        aria-label={t(open ? 'discussionRoom.intervention.close' : 'discussionRoom.intervention.open')}
        aria-expanded={open}
        title={t(open ? 'discussionRoom.intervention.close' : 'discussionRoom.intervention.open')}
        onClick={() => {
          onChangeOpen(!open);
        }}
        className="debate-harmony-rostrum pointer-events-auto relative flex size-12 cursor-pointer items-center justify-center rounded-full border text-[var(--debate-ink)] shadow-[var(--shadow-floating)] transition-transform duration-150 hover:scale-105 active:scale-95"
      >
        {open ? <CloseIcon className="size-5" /> : <DiscussionIcon className="size-5" />}
        {!open && queuedInterventionCount > 0 ? (
          <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-[var(--foreground)] font-mono text-[11px] font-semibold text-[var(--background)] tabular-nums">
            {String(queuedInterventionCount)}
          </span>
        ) : null}
      </button>
    </div>
  );
}
