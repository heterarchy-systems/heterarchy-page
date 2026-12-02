import {
  useCallback,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type RefObject,
} from 'react';
import { i18n } from '../../i18n';
import type {
  AllowedImageMediaType,
  ConsoleMediaUploadedItem,
  ConsoleMediaUploadItemRequest,
  ConsoleMediaUploadResponse,
} from '../../api/types';

export const MAX_ATTACHED_IMAGES = 4;
export const MAX_SINGLE_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_IMAGE_BYTES = 20 * 1024 * 1024;

export const ALLOWED_IMAGE_ACCEPT =
  '.png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif';

const IMAGE_CANDIDATE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.svg',
  '.svgz',
]);

export interface AttachedImageItem {
  readonly id: string;
  readonly name: string;
  readonly mediaType: AllowedImageMediaType;
  readonly byteLength: number;
  readonly dataBase64: string;
  readonly previewUrl: string;
}

export type ConsoleMediaUploader = (
  images: readonly ConsoleMediaUploadItemRequest[],
  signal?: AbortSignal,
) => Promise<ConsoleMediaUploadResponse>;

function lowerExt(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase();
  const dot = trimmed.lastIndexOf('.');
  return dot > 0 ? trimmed.slice(dot) : '';
}

export function isSvgFile(file: File): boolean {
  const ext = lowerExt(file.name);
  const mime = file.type.trim().toLowerCase();
  return ext === '.svg' || ext === '.svgz' || mime.includes('svg');
}

export function isImageCandidateFile(file: File): boolean {
  const ext = lowerExt(file.name);
  if (IMAGE_CANDIDATE_EXTENSIONS.has(ext)) {
    return true;
  }
  return file.type.trim().toLowerCase().startsWith('image/');
}

function isPngMagic(b: Uint8Array): boolean {
  return (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  );
}

function isJpegMagic(b: Uint8Array): boolean {
  return b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

function isWebpMagic(b: Uint8Array): boolean {
  return (
    b.length >= 12 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  );
}

function isGifMagic(b: Uint8Array): boolean {
  return (
    b.length >= 6 &&
    b[0] === 0x47 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x38 &&
    (b[4] === 0x37 || b[4] === 0x39) &&
    b[5] === 0x61
  );
}

/**
 * Verifies actual raster image magic bytes (`PNG`, `JPEG`, `WebP`, `GIF` only).
 * Rejects SVG, HTML, scripts, and spoofed extensions deterministically.
 */
export function detectImageMagicMediaType(bytes: Uint8Array): AllowedImageMediaType | null {
  if (isPngMagic(bytes)) return 'image/png';
  if (isJpegMagic(bytes)) return 'image/jpeg';
  if (isWebpMagic(bytes)) return 'image/webp';
  if (isGifMagic(bytes)) return 'image/gif';
  return null;
}

export function canonicalExtensionForImageType(mediaType: AllowedImageMediaType): string {
  switch (mediaType) {
    case 'image/png':
      return '.png';
    case 'image/jpeg':
      return '.jpg';
    case 'image/webp':
      return '.webp';
    case 'image/gif':
      return '.gif';
  }
}

export function formatImageByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${String(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb >= 100 ? String(Math.round(kb)) : kb.toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readFileBytesCompat(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer().then((buf) => new Uint8Array(buf));
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error(`이미지를 읽지 못했습니다: ${file.name}`));
      }
    };
    reader.onerror = () => {
      reject(new Error(`이미지를 읽지 못했습니다: ${file.name}`));
    };
    reader.readAsArrayBuffer(file);
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function makeImageAttachmentId(name: string): string {
  const rand =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`;
  return `img-${rand}-${name}`;
}

function normalizeImageFileName(
  rawName: string,
  mediaType: AllowedImageMediaType,
  existingNames: ReadonlySet<string>,
): string {
  const ext = canonicalExtensionForImageType(mediaType);
  const trimmed = rawName.trim();
  const isUnnamed = trimmed.length === 0 || /^image\.(png|jpe?g|webp|gif)$/i.test(trimmed);
  if (!isUnnamed && !existingNames.has(trimmed)) {
    return trimmed;
  }
  let idx = 1;
  let candidate = `screenshot-${String(idx)}${ext}`;
  while (existingNames.has(candidate)) {
    idx += 1;
    candidate = `screenshot-${String(idx)}${ext}`;
  }
  return candidate;
}

/**
 * Extracts files from `clipboardData.items` (real browser Cmd+V screenshots) with fallback to
 * `clipboardData.files` (synthetic events / file copies). Never touches plain text pastes.
 */
export function extractClipboardFiles(clipboardData: DataTransfer | null | undefined): readonly File[] {
  if (clipboardData === null || clipboardData === undefined) {
    return [];
  }
  const fromItems: File[] = [];
  if (clipboardData.items.length > 0) {
    for (const item of Array.from(clipboardData.items)) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file !== null) {
          fromItems.push(file);
        }
      }
    }
  }
  if (fromItems.length > 0) {
    return fromItems;
  }
  return Array.from(clipboardData.files);
}

async function validateSingleImageFile(
  file: File,
  currentCount: number,
  currentTotalBytes: number,
  existingNames: ReadonlySet<string>,
): Promise<{ readonly item?: AttachedImageItem; readonly error?: string }> {
  const label = file.name.trim().length > 0 ? file.name : i18n.t('attachments.clipboardImage');
  if (isSvgFile(file)) {
    return { error: i18n.t('attachments.svgBlocked', { name: label }) };
  }
  if (currentCount >= MAX_ATTACHED_IMAGES) {
    return { error: i18n.t('attachments.tooManyImages', { max: MAX_ATTACHED_IMAGES }) };
  }
  let bytes: Uint8Array;
  try {
    bytes = await readFileBytesCompat(file);
  } catch {
    return { error: i18n.t('attachments.imageReadFailed', { name: label }) };
  }
  if (bytes.byteLength === 0) {
    return { error: i18n.t('attachments.emptyImage', { name: label }) };
  }
  if (bytes.byteLength > MAX_SINGLE_IMAGE_BYTES) {
    return { error: i18n.t('attachments.imageTooLarge', { name: label }) };
  }
  if (currentTotalBytes + bytes.byteLength > MAX_TOTAL_IMAGE_BYTES) {
    return { error: i18n.t('attachments.imagesTooLarge', { name: label }) };
  }
  const detectedType = detectImageMagicMediaType(bytes);
  if (detectedType === null) {
    return { error: i18n.t('attachments.invalidImage', { name: label }) };
  }
  const name = normalizeImageFileName(file.name, detectedType, existingNames);
  const dataBase64 = bytesToBase64(bytes);
  return {
    item: {
      id: makeImageAttachmentId(name),
      name,
      mediaType: detectedType,
      byteLength: bytes.byteLength,
      dataBase64,
      previewUrl: `data:${detectedType};base64,${dataBase64}`,
    },
  };
}

export async function validateAndReadAttachedImages(
  incomingFiles: readonly File[],
  existing: readonly AttachedImageItem[],
): Promise<{
  readonly items: readonly AttachedImageItem[];
  readonly error: string | null;
}> {
  if (incomingFiles.length === 0) {
    return { items: existing, error: null };
  }
  const next = [...existing];
  const existingNames = new Set(existing.map((item) => item.name));
  let totalBytes = existing.reduce((sum, item) => sum + item.byteLength, 0);
  let firstError: string | null = null;

  for (const file of incomingFiles) {
    const result = await validateSingleImageFile(file, next.length, totalBytes, existingNames);
    if (result.error !== undefined) {
      firstError ??= result.error;
      continue;
    }
    if (result.item !== undefined) {
      next.push(result.item);
      existingNames.add(result.item.name);
      totalBytes += result.item.byteLength;
    }
  }
  return { items: next, error: firstError };
}

export async function uploadAttachedImagesOrFallback(
  images: readonly AttachedImageItem[],
  uploader?: ConsoleMediaUploader,
  signal?: AbortSignal,
): Promise<readonly ConsoleMediaUploadedItem[]> {
  if (images.length === 0) {
    return [];
  }
  if (uploader !== undefined) {
    const response = await uploader(
      images.map((img) => ({
        name: img.name,
        mediaType: img.mediaType,
        dataBase64: img.dataBase64,
      })),
      signal,
    );
    return response.items;
  }
  return images.map((img) => ({
    mediaId: img.id,
    name: img.name,
    mediaType: img.mediaType,
    byteLength: img.byteLength,
    stagedPath: '',
    url: img.previewUrl,
  }));
}

export function composeMarkdownImageEmbeds(uploaded: readonly ConsoleMediaUploadedItem[]): string {
  return uploaded
    .map((item) => {
      const safeAlt = item.name.replace(/[[\]()\r\n]/g, ' ').trim() || '첨부 이미지';
      return `![${safeAlt}](${item.url})`;
    })
    .join('\n\n');
}

export function composePromptWithUploadedImages(
  draftText: string,
  uploaded: readonly ConsoleMediaUploadedItem[],
  defaultLead = '첨부한 이미지를 검토·설명해 주세요.',
): string {
  if (uploaded.length === 0) {
    return draftText;
  }
  const embeds = composeMarkdownImageEmbeds(uploaded);
  const trimmed = draftText.trim();
  const body = trimmed.length > 0 ? trimmed : defaultLead;
  return `${embeds}\n\n${body}`;
}

export function extractUploadedImagePaths(
  uploaded: readonly ConsoleMediaUploadedItem[],
): readonly string[] {
  return uploaded.map((item) => item.stagedPath).filter((path) => path.trim().length > 0);
}

export function appendSwarmImagePathsNote(prompt: string, imagePaths: readonly string[]): string {
  if (imagePaths.length === 0) {
    return prompt;
  }
  const lines = imagePaths.map((p) => `- ${p}`).join('\n');
  return `${prompt}\n\n[첨부 이미지 로컬 경로 — 비전/read_file 도구로 직접 확인하세요]\n${lines}`;
}

export interface ImageAttachmentsController {
  readonly items: readonly AttachedImageItem[];
  readonly error: string | null;
  readonly isDragOver: boolean;
  readonly openFilePicker: () => void;
  readonly removeItem: (id: string) => void;
  readonly clearAll: () => void;
  readonly setError: (message: string | null) => void;
  readonly dismissError: () => void;
  readonly handleFileInputChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly handleDragOver: (event: DragEvent<HTMLFormElement>) => void;
  readonly handleDragLeave: (event: DragEvent<HTMLFormElement>) => void;
  readonly handleDrop: (event: DragEvent<HTMLFormElement>) => void;
  readonly handlePaste: (event: ClipboardEvent<HTMLElement>) => void;
}

export function useImageAttachments(
  disabled: boolean,
  fileInputRef: RefObject<HTMLInputElement | null>,
): ImageAttachmentsController {
  const [items, setItems] = useState<readonly AttachedImageItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const itemsRef = useRef<readonly AttachedImageItem[]>(items);

  const ingestImages = useCallback(
    async (files: readonly File[]): Promise<void> => {
      if (disabled || files.length === 0) {
        return;
      }
      const result = await validateAndReadAttachedImages(files, itemsRef.current);
      itemsRef.current = result.items;
      setItems(result.items);
      setError(result.error);
    },
    [disabled],
  );

  const openFilePicker = useCallback((): void => {
    if (!disabled) {
      fileInputRef.current?.click();
    }
  }, [disabled, fileInputRef]);

  const removeItem = useCallback((id: string): void => {
    const next = itemsRef.current.filter((item) => item.id !== id);
    itemsRef.current = next;
    setItems(next);
    setError(null);
  }, []);

  const clearAll = useCallback((): void => {
    itemsRef.current = [];
    setItems([]);
    setError(null);
  }, []);

  const dismissError = useCallback((): void => {
    setError(null);
  }, []);

  const handleFileInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>): void => {
      const files = event.currentTarget.files ? Array.from(event.currentTarget.files) : [];
      event.currentTarget.value = '';
      if (files.length > 0) {
        void ingestImages(files);
      }
    },
    [ingestImages],
  );

  const handleDragOver = useCallback(
    (event: DragEvent<HTMLFormElement>): void => {
      if (disabled) {
        return;
      }
      if (Array.from(event.dataTransfer.types).includes('Files')) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setIsDragOver(true);
      }
    },
    [disabled],
  );

  const handleDragLeave = useCallback((event: DragEvent<HTMLFormElement>): void => {
    const related = event.relatedTarget;
    if (related instanceof Node && event.currentTarget.contains(related)) {
      return;
    }
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    (event: DragEvent<HTMLFormElement>): void => {
      setIsDragOver(false);
      if (disabled) {
        return;
      }
      const dropped = Array.from(event.dataTransfer.files);
      if (dropped.length > 0) {
        event.preventDefault();
        void ingestImages(dropped);
      }
    },
    [disabled, ingestImages],
  );

  const handlePaste = useCallback(
    (event: ClipboardEvent<HTMLElement>): void => {
      if (disabled || event.defaultPrevented) {
        return;
      }
      const pastedFiles = extractClipboardFiles(event.clipboardData);
      if (pastedFiles.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        void ingestImages(pastedFiles);
      }
    },
    [disabled, ingestImages],
  );

  return {
    items,
    error,
    isDragOver,
    openFilePicker,
    removeItem,
    clearAll,
    setError,
    dismissError,
    handleFileInputChange,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handlePaste,
  };
}
