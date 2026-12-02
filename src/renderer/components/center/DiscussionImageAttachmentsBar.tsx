import { useState, type ChangeEvent, type ReactElement, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ALLOWED_IMAGE_ACCEPT,
  formatImageByteSize,
  type AttachedImageItem,
} from '../common/imageAttachments';
import {
  ImageLightboxModal,
  type LightboxImageTarget,
} from '../common/ImageLightboxModal';
import { AlertIcon, CloseIcon, ImageIcon } from '../icons/MonolineIcons';

export interface DiscussionImageAttachmentsBarProps {
  readonly fileInputRef: RefObject<HTMLInputElement | null>;
  readonly fileInputTestId: string;
  readonly items: readonly AttachedImageItem[];
  readonly error: string | null;
  readonly isDragOver: boolean;
  readonly disabled: boolean;
  readonly compact?: boolean | undefined;
  readonly onFileInputChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly onRemoveItem: (id: string) => void;
  readonly onDismissError: () => void;
}

export function DiscussionImageAttachmentsBar({
  fileInputRef,
  fileInputTestId,
  items,
  error,
  isDragOver,
  disabled,
  compact = false,
  onFileInputChange,
  onRemoveItem,
  onDismissError,
}: DiscussionImageAttachmentsBarProps): ReactElement {
  const { t } = useTranslation();
  const [lightboxImage, setLightboxImage] = useState<LightboxImageTarget | null>(null);

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept={ALLOWED_IMAGE_ACCEPT}
        multiple
        disabled={disabled}
        data-testid={fileInputTestId}
        aria-label={t('discussionRoom.images.fileInputLabel')}
        onChange={onFileInputChange}
        className="hidden"
      />

      {isDragOver ? (
        <div
          data-testid="discussion-image-drop-hint"
          className="mb-2 flex items-center gap-1.5 rounded-xl border border-dashed border-[var(--link)] bg-[var(--link-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--link)]"
        >
          <ImageIcon className="size-3.5 shrink-0" />
          <span>{t('discussionRoom.images.dropHint')}</span>
        </div>
      ) : null}

      {error !== null ? (
        <div
          role="alert"
          data-testid="discussion-image-error"
          className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--error)]"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <AlertIcon className="size-3.5 shrink-0" />
            <span className="min-w-0 break-words">{error}</span>
          </div>
          <button
            type="button"
            aria-label={t('discussionRoom.images.dismissError')}
            onClick={onDismissError}
            className="shrink-0 rounded p-0.5 hover:bg-[var(--error)]/10"
          >
            <CloseIcon className="size-3" />
          </button>
        </div>
      ) : null}

      {items.length > 0 ? (
        <div className="mb-2 flex flex-wrap items-center gap-1.5" data-testid="discussion-attached-images">
          {items.map((img) => (
            <div
              key={img.id}
              data-testid="composer-attached-image-chip"
              className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[var(--debate-border)] bg-[var(--card)]/95 p-1 pr-2 text-xs text-[var(--foreground)]"
            >
              <button
                type="button"
                aria-label={t('discussionRoom.images.zoom', { name: img.name })}
                onClick={() => {
                  setLightboxImage({ src: img.previewUrl, alt: img.name });
                }}
                className="shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-[var(--card-border)]"
              >
                <img
                  src={img.previewUrl}
                  alt={img.name}
                  className={compact ? 'size-8 object-cover' : 'size-10 object-cover'}
                />
              </button>
              <div className="min-w-0">
                <div className="max-w-[9rem] truncate font-mono text-[11px] font-medium text-[var(--foreground)]">
                  {img.name}
                </div>
                <div className="font-mono text-[10px] text-[var(--muted-foreground)] tabular-nums">
                  {formatImageByteSize(img.byteLength)}
                </div>
              </div>
              <button
                type="button"
                disabled={disabled}
                aria-label={t('discussionRoom.images.remove', { name: img.name })}
                onClick={() => {
                  onRemoveItem(img.id);
                }}
                className="shrink-0 rounded-full p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
              >
                <CloseIcon className="size-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <ImageLightboxModal
        image={lightboxImage}
        onClose={() => {
          setLightboxImage(null);
        }}
      />
    </>
  );
}
