import { useState, type ChangeEvent, type ReactElement, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  formatImageByteSize,
  type AttachedImageItem,
} from '../common/imageAttachments';
import {
  ImageLightboxModal,
  type LightboxImageTarget,
} from '../common/ImageLightboxModal';
import { AlertIcon, ArchiveBookIcon, CloseIcon } from '../icons/MonolineIcons';
import {
  COMPOSER_DOCUMENT_ACCEPT,
  formatAttachmentByteSize,
  type ComposerAttachedDocument,
} from './composerDocumentAttachments';

export interface ComposerDocumentAttachmentsBarProps {
  readonly fileInputRef: RefObject<HTMLInputElement | null>;
  readonly items: readonly ComposerAttachedDocument[];
  readonly images?: readonly AttachedImageItem[] | undefined;
  readonly error: string | null;
  readonly isDragOver: boolean;
  readonly disabled: boolean;
  readonly onFileInputChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly onRemoveItem: (id: string) => void;
  readonly onRemoveImage?: ((id: string) => void) | undefined;
  readonly onDismissError: () => void;
}

/**
 * Renders the hidden file input, drag-and-drop highlight banner, attachment validation error pill,
 * image thumbnail cards with lightbox preview, and removable Markdown/text document chips.
 */
export function ComposerDocumentAttachmentsBar({
  fileInputRef,
  items,
  images = [],
  error,
  isDragOver,
  disabled,
  onFileInputChange,
  onRemoveItem,
  onRemoveImage,
  onDismissError,
}: ComposerDocumentAttachmentsBarProps): ReactElement {
  const { t } = useTranslation();
  const [lightboxImage, setLightboxImage] = useState<LightboxImageTarget | null>(null);

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept={COMPOSER_DOCUMENT_ACCEPT}
        multiple
        disabled={disabled}
        data-testid="composer-document-file-input"
        aria-label={t('attachments.fileInput')}
        onChange={onFileInputChange}
        className="hidden"
      />

      {isDragOver ? (
        <div
          data-testid="composer-drop-hint"
          className="flex items-center gap-2 rounded-xl border border-dashed border-[var(--link)] bg-[var(--link-soft)] px-3 py-1.5 text-xs font-medium text-[var(--link)]"
        >
          <ArchiveBookIcon className="size-3.5 shrink-0" />
          <span>{t('attachments.dropHint')}</span>
        </div>
      ) : null}

      {error !== null ? (
        <div
          role="alert"
          data-testid="composer-attachment-error"
          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-3 py-1.5 text-xs font-medium text-[var(--error)]"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <AlertIcon className="size-3.5 shrink-0" />
            <span className="min-w-0 break-words">{error}</span>
          </div>
          <button
            type="button"
            aria-label={t('attachments.dismissError')}
            onClick={onDismissError}
            className="shrink-0 rounded p-0.5 hover:bg-[var(--error)]/10"
          >
            <CloseIcon className="size-3" />
          </button>
        </div>
      ) : null}

      {images.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2" data-testid="composer-attached-images">
          {images.map((img) => (
            <div
              key={img.id}
              data-testid="composer-attached-image-chip"
              className="group relative inline-flex max-w-full items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--secondary)] p-1.5 pr-2 text-xs text-[var(--foreground)]"
            >
              <button
                type="button"
                aria-label={t('attachments.zoomImage', { name: img.name })}
                onClick={() => {
                  setLightboxImage({ src: img.previewUrl, alt: img.name });
                }}
                className="shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-[var(--card-border)] bg-[var(--card)]"
              >
                <img
                  src={img.previewUrl}
                  alt={img.name}
                  className="size-10 object-cover"
                />
              </button>
              <div className="min-w-0">
                <div className="max-w-[11rem] truncate font-mono text-xs font-medium text-[var(--foreground)]">
                  {img.name}
                </div>
                <div className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  {formatImageByteSize(img.byteLength)}
                </div>
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  onRemoveImage?.(img.id);
                }}
                aria-label={t('attachments.removeImage', { name: img.name })}
                className="shrink-0 rounded-full p-0.5 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--card)] hover:text-[var(--foreground)] disabled:opacity-45"
              >
                <CloseIcon className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {items.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="composer-attached-files">
          {items.map((doc) => (
            <span
              key={doc.id}
              data-testid="composer-attached-file-chip"
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] px-2 py-0.5 text-xs text-[var(--foreground)]"
            >
              <ArchiveBookIcon className="size-3.5 shrink-0 text-[var(--link)]" />
              <span className="max-w-[14rem] truncate font-mono font-medium">{doc.name}</span>
              <span className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                · {formatAttachmentByteSize(doc.byteLength)}
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  onRemoveItem(doc.id);
                }}
                aria-label={t('attachments.removeFile', { name: doc.name })}
                className="shrink-0 text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)] disabled:opacity-45"
              >
                <CloseIcon className="size-3" />
              </button>
            </span>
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
