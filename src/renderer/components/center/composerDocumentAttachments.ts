import {
  useCallback,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type RefObject,
} from 'react';
import type { DagRunLaunchAcceptance } from '../../api/types';
import { i18n } from '../../i18n';
import {
  ALLOWED_IMAGE_ACCEPT,
  composeMarkdownImageEmbeds,
  extractClipboardFiles,
  extractUploadedImagePaths,
  isImageCandidateFile,
  uploadAttachedImagesOrFallback,
  validateAndReadAttachedImages,
  type AttachedImageItem,
  type ConsoleMediaUploader,
} from '../common/imageAttachments';

export const COMPOSER_DOCUMENT_ACCEPT = `${ALLOWED_IMAGE_ACCEPT},.md,.markdown,.mdx,.txt,.json,.yaml,.yml,.toml,text/markdown,text/plain`;

export const MAX_COMPOSER_ATTACHMENTS_BYTES = 512 * 1024;
export const LONG_PASTE_CHAR_THRESHOLD = 800;
export const LONG_PASTE_LINE_THRESHOLD = 20;
export const COMPOSER_ATTACH_DOCUMENT_ACTION_ID = 'action:attach-doc';

const ALLOWED_DOCUMENT_EXTENSIONS: ReadonlySet<string> = new Set([
  '.md',
  '.markdown',
  '.mdx',
  '.txt',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
]);

const ALLOWED_DOCUMENT_MIMES: ReadonlySet<string> = new Set([
  'text/markdown',
  'text/x-markdown',
  'text/plain',
  'application/json',
  'application/x-yaml',
  'text/yaml',
  'application/toml',
  'text/toml',
]);

const UTF8_ENCODER = new TextEncoder();

export interface ComposerAttachedDocument {
  readonly id: string;
  readonly name: string;
  readonly content: string;
  readonly byteLength: number;
  readonly kind?: 'file' | 'pasted' | undefined;
}

export function shouldConvertPasteToAttachment(pastedText: string): boolean {
  if (pastedText.trim().length === 0) {
    return false;
  }
  return (
    pastedText.length >= LONG_PASTE_CHAR_THRESHOLD ||
    pastedText.split(/\r?\n/).length >= LONG_PASTE_LINE_THRESHOLD
  );
}

export function derivePastedSnippetTitle(pastedText: string): string {
  const normalized = pastedText.replace(/\r\n/g, '\n');
  const frontmatterMatch = /^---\n[\s\S]*?^name\s*:\s*["']?([^\n"']+)["']?/m.exec(normalized);
  if (frontmatterMatch?.[1] !== undefined && frontmatterMatch[1].trim().length > 0) {
    const raw = frontmatterMatch[1].trim();
    return raw.length > 44 ? `${raw.slice(0, 43).trimEnd()}…` : raw;
  }
  const lines = normalized.split('\n');
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0 || trimmed === '---' || trimmed.startsWith('```')) {
      continue;
    }
    const cleaned = trimmed
      .replace(/^#{1,6}\s+/, '')
      .replace(/^>\s*/, '')
      .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length > 0) {
      return cleaned.length > 44 ? `${cleaned.slice(0, 43).trimEnd()}…` : cleaned;
    }
  }
  return i18n.t('attachments.pastedSnippet');
}

export function appendPastedSnippetToDocuments(
  pastedText: string,
  existing: readonly ComposerAttachedDocument[],
): {
  readonly items: readonly ComposerAttachedDocument[];
  readonly error: string | null;
} {
  const title = derivePastedSnippetTitle(pastedText);
  const byteLength = utf8ByteCount(pastedText);
  const currentTotal = existing.reduce((sum, item) => sum + item.byteLength, 0);
  if (currentTotal + byteLength > MAX_COMPOSER_ATTACHMENTS_BYTES) {
    return {
      items: existing,
      error: i18n.t('attachments.docsTooLarge', { name: title }),
    };
  }
  const record: ComposerAttachedDocument = {
    id: makeAttachmentId('pasted'),
    name: title,
    content: pastedText,
    byteLength,
    kind: 'pasted',
  };
  return { items: [...existing, record], error: null };
}

export function mergeExpandedAttachmentIntoDraft(
  currentDraft: string,
  attachmentContent: string,
): string {
  const trimmedCurrent = currentDraft.trimEnd();
  if (trimmedCurrent.length === 0) {
    return attachmentContent;
  }
  return `${trimmedCurrent}\n\n${attachmentContent}`;
}

export interface ComposerSubmitMeta {
  readonly imagePaths?: readonly string[] | undefined;
  /** Validated DAG launch acceptance criteria; only attached by the composer's DAG mode. */
  readonly launchAcceptance?: DagRunLaunchAcceptance | undefined;
}

export function utf8ByteCount(text: string): number {
  return UTF8_ENCODER.encode(text).length;
}

export function formatAttachmentByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${String(bytes)} B`;
  }
  const kb = bytes / 1024;
  return `${kb >= 100 ? String(Math.round(kb)) : kb.toFixed(1)} KB`;
}

function extractLowerExtension(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase();
  const lastDot = trimmed.lastIndexOf('.');
  return lastDot > 0 ? trimmed.slice(lastDot) : '';
}

export function isSupportedComposerDocumentFile(file: File): boolean {
  const ext = extractLowerExtension(file.name);
  if (ext.length > 0) {
    return ALLOWED_DOCUMENT_EXTENSIONS.has(ext);
  }
  const mime = file.type.trim().toLowerCase();
  return mime.length > 0 && ALLOWED_DOCUMENT_MIMES.has(mime);
}

function readFileTextCompat(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => {
      reject(new Error(`파일을 읽지 못했습니다: ${file.name}`));
    };
    reader.readAsText(file, 'utf-8');
  });
}

function makeAttachmentId(name: string): string {
  const randomPart =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`;
  return `doc-${randomPart}-${name}`;
}

export async function validateAndReadComposerFiles(
  incomingFiles: readonly File[],
  existing: readonly ComposerAttachedDocument[],
): Promise<{
  readonly items: readonly ComposerAttachedDocument[];
  readonly error: string | null;
}> {
  if (incomingFiles.length === 0) {
    return { items: existing, error: null };
  }

  const next = [...existing];
  let totalBytes = existing.reduce((sum, item) => sum + item.byteLength, 0);
  let firstError: string | null = null;

  for (const file of incomingFiles) {
    if (!isSupportedComposerDocumentFile(file)) {
      firstError ??= i18n.t('attachments.unsupportedType', { name: file.name });
      continue;
    }
    let text: string;
    try {
      text = await readFileTextCompat(file);
    } catch {
      firstError ??= i18n.t('attachments.readFailed', { name: file.name });
      continue;
    }
    if (text.includes('\0')) {
      firstError ??= i18n.t('attachments.binary', { name: file.name });
      continue;
    }
    const byteLength = utf8ByteCount(text);
    const existingIdx = next.findIndex((item) => item.name === file.name);
    const replacedBytes = existingIdx >= 0 ? (next[existingIdx]?.byteLength ?? 0) : 0;
    const candidateTotal = totalBytes - replacedBytes + byteLength;
    if (candidateTotal > MAX_COMPOSER_ATTACHMENTS_BYTES) {
      firstError ??= i18n.t('attachments.docsTooLarge', { name: file.name });
      continue;
    }
    const record: ComposerAttachedDocument = {
      id: makeAttachmentId(file.name),
      name: file.name,
      content: text,
      byteLength,
    };
    if (existingIdx >= 0) {
      next[existingIdx] = record;
    } else {
      next.push(record);
    }
    totalBytes = candidateTotal;
  }

  return { items: next, error: firstError };
}

/**
 * Composes user prompt text + attached Markdown/text documents into a structured Markdown prompt.
 */
export function composePromptWithAttachedDocuments(
  draftText: string,
  attachedFiles: readonly ComposerAttachedDocument[],
): string {
  if (attachedFiles.length === 0) {
    return draftText;
  }
  const trimmedPrompt = draftText.trim();
  const leadText = trimmedPrompt.length > 0 ? trimmedPrompt : '첨부한 문서를 검토해 주세요.';
  const docSections = attachedFiles.map((doc) => {
    const safeName = doc.name.replace(/`/g, "'");
    const normalizedBody = doc.content.replace(/\r\n/g, '\n').trimEnd();
    return `### 첨부 문서: \`${safeName}\`\n\n${normalizedBody}`;
  });
  return `${leadText}\n\n${docSections.join('\n\n')}`;
}

export function hasComposerSubmittableContent(
  draftText: string,
  equippedSkillIds: readonly string[],
  attachedFiles: readonly ComposerAttachedDocument[],
  attachedImages: readonly AttachedImageItem[] = [],
): boolean {
  return (
    draftText.trim().length > 0 ||
    equippedSkillIds.length > 0 ||
    attachedFiles.length > 0 ||
    attachedImages.length > 0
  );
}

export async function submitComposerWithAttachments(
  draftText: string,
  controller: ComposerDocumentAttachmentsController,
  onSubmitPrompt: (overridePromptText?: string, meta?: ComposerSubmitMeta) => Promise<void>,
  onUploadMedia?: ConsoleMediaUploader,
): Promise<void> {
  const hasDocs = controller.items.length > 0;
  const hasImages = controller.images.length > 0;
  if (!hasDocs && !hasImages) {
    await onSubmitPrompt();
    return;
  }

  let imagePrefix = '';
  let imagePaths: readonly string[] = [];
  if (hasImages) {
    try {
      const uploaded = await uploadAttachedImagesOrFallback(controller.images, onUploadMedia);
      imagePrefix = composeMarkdownImageEmbeds(uploaded);
      imagePaths = extractUploadedImagePaths(uploaded);
    } catch (error: unknown) {
      controller.setError(
        error instanceof Error && error.message.trim().length > 0
          ? i18n.t('attachments.imageUploadFailedWith', { message: error.message })
          : i18n.t('attachments.imageUploadFailed'),
      );
      return;
    }
  }

  const trimmedDraft = draftText.trim();
  const baseText = hasDocs
    ? composePromptWithAttachedDocuments(draftText, controller.items)
    : trimmedDraft.length > 0
      ? trimmedDraft
      : '첨부한 이미지를 검토·설명해 주세요.';
  const composed = imagePrefix.length > 0 ? `${imagePrefix}\n\n${baseText}` : baseText;
  const meta: ComposerSubmitMeta | undefined = imagePaths.length > 0 ? { imagePaths } : undefined;
  controller.clearAll();
  if (meta !== undefined) {
    await onSubmitPrompt(composed, meta);
  } else {
    await onSubmitPrompt(composed);
  }
}

export function composerFormSurfaceClassName(isDragOver: boolean): string {
  const base =
    'composer-form-surface rounded-2xl border bg-[var(--card)] px-4 py-3 space-y-2.5 shadow-[var(--shadow-composer)] transition-colors duration-150';
  return isDragOver
    ? `${base} border-[var(--link)] ring-2 ring-[var(--link)]/25`
    : `${base} border-[var(--border)]`;
}

export interface ComposerDocumentAttachmentsController {
  readonly items: readonly ComposerAttachedDocument[];
  readonly images: readonly AttachedImageItem[];
  readonly error: string | null;
  readonly isDragOver: boolean;
  readonly openFilePicker: () => void;
  readonly removeItem: (id: string) => void;
  readonly removeImage: (id: string) => void;
  readonly clearAll: () => void;
  readonly setError: (message: string | null) => void;
  readonly dismissError: () => void;
  readonly handleFileInputChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly handleDragOver: (event: DragEvent<HTMLFormElement>) => void;
  readonly handleDragLeave: (event: DragEvent<HTMLFormElement>) => void;
  readonly handleDrop: (event: DragEvent<HTMLFormElement>) => void;
  readonly handlePaste: (event: ClipboardEvent<HTMLElement>) => void;
  readonly handleSlashActionOrForward: (
    actionId: string,
    onRunSlashAction: (actionId: string) => void,
  ) => void;
}

async function ingestComposerFiles(
  fileList: readonly File[],
  existingDocs: readonly ComposerAttachedDocument[],
  existingImages: readonly AttachedImageItem[],
): Promise<{
  readonly docs: readonly ComposerAttachedDocument[];
  readonly images: readonly AttachedImageItem[];
  readonly error: string | null;
}> {
  const imageCandidates: File[] = [];
  const docCandidates: File[] = [];
  for (const file of fileList) {
    if (isImageCandidateFile(file)) {
      imageCandidates.push(file);
    } else {
      docCandidates.push(file);
    }
  }
  let nextImages = existingImages;
  let nextDocs = existingDocs;
  let combinedError: string | null = null;
  if (imageCandidates.length > 0) {
    const imgResult = await validateAndReadAttachedImages(imageCandidates, existingImages);
    nextImages = imgResult.items;
    combinedError ??= imgResult.error;
  }
  if (docCandidates.length > 0) {
    const docResult = await validateAndReadComposerFiles(docCandidates, existingDocs);
    nextDocs = docResult.items;
    combinedError ??= docResult.error;
  }
  return { docs: nextDocs, images: nextImages, error: combinedError };
}

/**
 * Converts a long plain-text paste into a document chip (consuming the event), or returns
 * `null` so a short paste flows into the text field unchanged.
 */
function captureLongTextPaste(
  event: ClipboardEvent<HTMLElement>,
  currentItems: readonly ComposerAttachedDocument[],
): ReturnType<typeof appendPastedSnippetToDocuments> | null {
  const pastedText =
    typeof event.clipboardData.getData === 'function' ? event.clipboardData.getData('text/plain') : '';
  if (!shouldConvertPasteToAttachment(pastedText)) {
    return null;
  }
  event.preventDefault();
  event.stopPropagation();
  return appendPastedSnippetToDocuments(pastedText, currentItems);
}

export function useComposerDocumentAttachments(
  disabled: boolean,
  fileInputRef: RefObject<HTMLInputElement | null>,
): ComposerDocumentAttachmentsController {
  const [items, setItems] = useState<readonly ComposerAttachedDocument[]>([]);
  const [images, setImages] = useState<readonly AttachedImageItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const itemsRef = useRef<readonly ComposerAttachedDocument[]>(items);
  const imagesRef = useRef<readonly AttachedImageItem[]>(images);

  const ingestFiles = useCallback(
    async (fileList: readonly File[]): Promise<void> => {
      if (disabled || fileList.length === 0) {
        return;
      }
      const result = await ingestComposerFiles(fileList, itemsRef.current, imagesRef.current);
      itemsRef.current = result.docs;
      imagesRef.current = result.images;
      setItems(result.docs);
      setImages(result.images);
      setError(result.error);
    },
    [disabled],
  );

  const openFilePicker = useCallback((): void => {
    if (!disabled) fileInputRef.current?.click();
  }, [disabled, fileInputRef]);

  const removeItem = useCallback((id: string): void => {
    const next = itemsRef.current.filter((item) => item.id !== id);
    itemsRef.current = next;
    setItems(next);
    setError(null);
  }, []);

  const removeImage = useCallback((id: string): void => {
    const next = imagesRef.current.filter((item) => item.id !== id);
    imagesRef.current = next;
    setImages(next);
    setError(null);
  }, []);

  const clearAll = useCallback((): void => {
    itemsRef.current = [];
    imagesRef.current = [];
    setItems([]);
    setImages([]);
    setError(null);
  }, []);

  const dismissError = useCallback((): void => { setError(null); }, []);

  const handleFileInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>): void => {
      const files = event.currentTarget.files ? Array.from(event.currentTarget.files) : [];
      event.currentTarget.value = '';
      if (files.length > 0) void ingestFiles(files);
    },
    [ingestFiles],
  );

  const handleDragOver = useCallback(
    (event: DragEvent<HTMLFormElement>): void => {
      if (disabled || !Array.from(event.dataTransfer.types).includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      setIsDragOver(true);
    },
    [disabled],
  );

  const handleDragLeave = useCallback((event: DragEvent<HTMLFormElement>): void => {
    const related = event.relatedTarget;
    if (!(related instanceof Node && event.currentTarget.contains(related))) setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    (event: DragEvent<HTMLFormElement>): void => {
      setIsDragOver(false);
      if (disabled) return;
      const dropped = Array.from(event.dataTransfer.files);
      if (dropped.length > 0) {
        event.preventDefault();
        void ingestFiles(dropped);
      }
    },
    [disabled, ingestFiles],
  );

  const handlePaste = useCallback(
    (event: ClipboardEvent<HTMLElement>): void => {
      if (disabled || event.defaultPrevented) return;
      const pastedFiles = extractClipboardFiles(event.clipboardData);
      if (pastedFiles.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        void ingestFiles(pastedFiles);
        return;
      }
      const captured = captureLongTextPaste(event, itemsRef.current);
      if (captured !== null) {
        itemsRef.current = captured.items;
        setItems(captured.items);
        setError(captured.error);
      }
    },
    [disabled, ingestFiles],
  );

  const handleSlashActionOrForward = useCallback(
    (actionId: string, onRunSlashAction: (id: string) => void): void => {
      if (actionId === COMPOSER_ATTACH_DOCUMENT_ACTION_ID) {
        openFilePicker();
        return;
      }
      if (actionId === 'action:clear') clearAll();
      onRunSlashAction(actionId);
    },
    [clearAll, openFilePicker],
  );

  return {
    items, images, error, isDragOver, openFilePicker, removeItem, removeImage, clearAll,
    setError, dismissError, handleFileInputChange, handleDragOver, handleDragLeave,
    handleDrop, handlePaste, handleSlashActionOrForward,
  };
}

export interface PastedTextAttachmentsController {
  readonly items: readonly ComposerAttachedDocument[];
  readonly error: string | null;
  readonly removeItem: (id: string) => void;
  readonly clearAll: () => void;
  readonly dismissError: () => void;
  readonly handleTextPaste: (event: ClipboardEvent<HTMLElement>) => void;
}

export function usePastedTextAttachments(disabled: boolean): PastedTextAttachmentsController {
  const [items, setItems] = useState<readonly ComposerAttachedDocument[]>([]);
  const [error, setError] = useState<string | null>(null);
  const itemsRef = useRef<readonly ComposerAttachedDocument[]>(items);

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

  const handleTextPaste = useCallback(
    (event: ClipboardEvent<HTMLElement>): void => {
      if (disabled || event.defaultPrevented) {
        return;
      }
      const pastedFiles = extractClipboardFiles(event.clipboardData);
      if (pastedFiles.length > 0) {
        return;
      }
      const captured = captureLongTextPaste(event, itemsRef.current);
      if (captured !== null) {
        itemsRef.current = captured.items;
        setItems(captured.items);
        setError(captured.error);
      }
    },
    [disabled],
  );

  return { items, error, removeItem, clearAll, dismissError, handleTextPaste };
}
