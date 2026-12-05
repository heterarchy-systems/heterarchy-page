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
import { AlertIcon, ArchiveBookIcon, ChevronRightIcon, CloseIcon } from '../icons/MonolineIcons';
import {
  COMPOSER_DOCUMENT_ACCEPT,
  formatAttachmentByteSize,
  type ComposerAttachedDocument,
} from './composerDocumentAttachments';

export interface PastedDocumentCardsStripProps {
  readonly items: readonly ComposerAttachedDocument[];
  readonly disabled: boolean;
  readonly onRemoveItem: (id: string) => void;
  readonly onExpandItemToTextField?: ((item: ComposerAttachedDocument) => void) | undefined;
}

export function PastedDocumentCardsStrip({
  items,
  disabled,
  onRemoveItem,
  onExpandItemToTextField,
}: PastedDocumentCardsStripProps): ReactElement | null {
  const { t } = useTranslation();
  if (items.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="composer-attached-files">
      {items.map((doc) => (
        <div
          key={doc.id}
          data-testid="composer-attached-file-chip"
          data-attachment-kind={doc.kind ?? 'file'}
          className="inline-flex max-w-full items-center gap-2.5 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 text-xs text-[var(--foreground)] shadow-2xs"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)]">
            <ArchiveBookIcon className="size-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="max-w-[14rem] truncate font-medium text-[var(--foreground)]">
                {doc.name}
              </span>
              <span className="shrink-0 font-mono text-[10px] text-[var(--muted-foreground)] tabular-nums">
                {formatAttachmentByteSize(doc.byteLength)}
              </span>
            </div>
            {onExpandItemToTextField !== undefined ? (
              <button
                type="button"
                disabled={disabled}
                data-testid="attachment-expand-to-text-field"
                onClick={() => {
                  onExpandItemToTextField(doc);
                }}
                className="mt-0.5 inline-flex cursor-pointer items-center gap-0.5 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)] disabled:opacity-45"
              >
                <span>{t('attachments.expandToTextField')}</span>
                <ChevronRightIcon className="size-3 shrink-0" />
              </button>
            ) : null}
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onRemoveItem(doc.id);
            }}
            aria-label={t('attachments.removeFile', { name: doc.name })}
            className="shrink-0 cursor-pointer rounded-full p-1 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
          >
            <CloseIcon className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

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
  readonly onExpandItemToTextField?: ((item: ComposerAttachedDocument) => void) | undefined;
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
  onExpandItemToTextField,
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

      <PastedDocumentCardsStrip
        items={items}
        disabled={disabled}
        onRemoveItem={onRemoveItem}
        onExpandItemToTextField={onExpandItemToTextField}
      />

      <ImageLightboxModal
        image={lightboxImage}
        onClose={() => {
          setLightboxImage(null);
        }}
      />
    </>
  );
}
