import { useEffect, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { CloseIcon } from '../icons/MonolineIcons';
import { sanitizeMarkdownImageSrc } from './markdownParser';

export interface LightboxImageTarget {
  readonly src: string;
  readonly alt: string;
}

export interface MarkdownInlineImageProps {
  readonly alt: string;
  readonly rawSrc: string;
  readonly onOpenImage?: ((target: LightboxImageTarget) => void) | undefined;
}

export function MarkdownInlineImage({
  alt,
  rawSrc,
  onOpenImage,
}: MarkdownInlineImageProps): ReactElement {
  const { t } = useTranslation();
  const safeSrc = sanitizeMarkdownImageSrc(rawSrc);
  const resolvedAlt = alt.trim().length > 0 ? alt.trim() : t('attachments.attachedImage');
  if (safeSrc === null) {
    return (
      <span
        data-testid="markdown-image-blocked"
        className="inline-flex items-center rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 font-mono text-xs text-[var(--muted-foreground)]"
      >
        {resolvedAlt}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        onOpenImage?.({ src: safeSrc, alt: resolvedAlt });
      }}
      aria-label={t('attachments.enlargeImage', { name: resolvedAlt })}
      className="my-1.5 block max-w-full cursor-zoom-in rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-1 text-left transition-opacity duration-150 hover:opacity-95 focus-visible:outline-2 focus-visible:outline-[var(--link)]"
    >
      <img
        src={safeSrc}
        alt={resolvedAlt}
        loading="lazy"
        data-testid="markdown-image"
        className="max-h-72 max-w-full rounded-lg object-contain cursor-zoom-in"
      />
    </button>
  );
}

export interface ImageLightboxModalProps {
  readonly image: LightboxImageTarget | null;
  readonly onClose: () => void;
}

/**
 * Full-size image lightbox modal dismissed by Escape key, backdrop click, or close button.
 */
export function ImageLightboxModal({
  image,
  onClose,
}: ImageLightboxModalProps): ReactElement | null {
  const { t } = useTranslation();
  useEffect(() => {
    if (image === null) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [image, onClose]);

  if (image === null) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={image.alt || t('attachments.lightbox')}
      data-testid="image-lightbox-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6 backdrop-blur-xs"
    >
      <div
        onClick={(event) => {
          event.stopPropagation();
        }}
        className="relative flex max-h-[92vh] max-w-[92vw] flex-col items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-[var(--shadow-modal)]"
      >
        <div className="flex w-full items-center justify-between gap-4 px-1">
          <span className="truncate text-xs font-medium text-[var(--foreground)]">
            {image.alt || t('attachments.attachedImage')}
          </span>
          <button
            type="button"
            aria-label={t('attachments.closeLightbox')}
            data-testid="image-lightbox-close"
            onClick={onClose}
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <CloseIcon className="size-4" />
          </button>
        </div>
        <img
          src={image.src}
          alt={image.alt || t('attachments.attachedImage')}
          className="max-h-[82vh] max-w-[88vw] rounded-xl object-contain"
        />
      </div>
    </div>
  );
}
