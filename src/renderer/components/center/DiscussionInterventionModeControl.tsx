import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
          일반 질문·자료 추가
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
          핵심 전제 변경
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
            현재 단계 완료 후 재평가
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
            즉시 전제 교체 재시작
          </button>
        </div>
      ) : (
        <div className="text-[11px] text-[var(--muted-foreground)]">
          예상 적용 경계: 다음 확정 단계 경계 (동일 단계 기준점 보존)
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
            ? `이미지 업로드에 실패했습니다: ${error.message}`
            : '이미지 업로드에 실패했습니다. 다시 시도해 주세요.',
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
                    중재자에게 방향 전달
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
                    ? `대기 중인 개입 ${String(queuedInterventionCount)}건이 중재자 스티어링으로 반영됩니다.`
                    : '개입 내용을 중재자에게 보내 참가자들의 논의를 스티어링합니다.'}
                </p>
              </div>

              <button
                type="button"
                aria-label="중재 입력창 닫기"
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
              aria-label="직접 중재 입력"
              rows={3}
              value={interventionText}
              onKeyDown={handleKeyDown}
              onPaste={imageAttachments.handlePaste}
              onChange={(event) => {
                setInterventionText(event.target.value);
              }}
              placeholder={
                running
                  ? '중재자에게 전달할 스티어링 방향이나 질문을 입력하세요 (⌘V 이미지 첨부 가능)'
                  : '중재자가 참가자들에게 지시할 다음 논의 방향을 입력하세요 (⌘V 이미지 첨부 가능)'
              }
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
                    이미지
                    {imageAttachments.items.length > 0
                      ? ` (${String(imageAttachments.items.length)})`
                      : ''}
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
                <span>{running ? '중재자에게 전달' : '개입 후 이어가기'}</span>
                <ArrowRightIcon className="size-3.5" />
              </button>
            </div>
          </motion.form>
        ) : null}
      </AnimatePresence>

      <button
        type="button"
        data-testid="discussion-intervention-fab"
        aria-label={open ? '중재 입력창 닫기' : '중재자에게 개입하기'}
        aria-expanded={open}
        title={open ? '중재 입력창 닫기' : '중재자에게 개입하기'}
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
