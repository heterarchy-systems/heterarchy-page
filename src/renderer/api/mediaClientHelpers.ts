import { WireDecodeError } from '../../shared/decode';
import type {
  AllowedImageMediaType,
  ConsoleMediaUploadedItem,
  ConsoleMediaUploadResponse,
} from './types';

const ALLOWED_IMAGE_MEDIA_TYPES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

function isAllowedImageMediaType(value: string): value is AllowedImageMediaType {
  return ALLOWED_IMAGE_MEDIA_TYPES.has(value);
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new WireDecodeError(path, 'Expected object');
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = v;
  }
  return out;
}

function asNonEmptyString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new WireDecodeError(path, 'Expected non-empty string');
  }
  return value;
}

function asNonNegativeInt(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new WireDecodeError(path, 'Expected non-negative integer');
  }
  return value;
}

/**
 * Resolves a Gateway-returned media URL (e.g. `/diagnostics/console/media/<id>`) against
 * `baseUrl` (`http://127.0.0.1:7979`) so Electron `file://` or packaged renderer views load it.
 */
export function resolveGatewayMediaUrl(baseUrl: string, rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${normalizedBase}${normalizedPath}`;
}

function decodeUploadedMediaItem(
  raw: unknown,
  path: string,
  baseUrl: string,
): ConsoleMediaUploadedItem {
  const rec = asRecord(raw, path);
  const mediaId = asNonEmptyString(rec.mediaId, `${path}.mediaId`);
  const name = asNonEmptyString(rec.name, `${path}.name`);
  const rawType = asNonEmptyString(rec.mediaType, `${path}.mediaType`);
  if (!isAllowedImageMediaType(rawType)) {
    throw new WireDecodeError(`${path}.mediaType`, `Unsupported image mediaType: ${rawType}`);
  }
  const byteLength = asNonNegativeInt(rec.byteLength, `${path}.byteLength`);
  const stagedPath = asNonEmptyString(rec.stagedPath, `${path}.stagedPath`);
  const rawUrl = asNonEmptyString(rec.url, `${path}.url`);
  return {
    mediaId,
    name,
    mediaType: rawType,
    byteLength,
    stagedPath,
    url: resolveGatewayMediaUrl(baseUrl, rawUrl),
  };
}

export function decodeConsoleMediaUploadResponse(
  raw: unknown,
  baseUrl: string,
  path = 'diagnostics.consoleMediaUpload',
): ConsoleMediaUploadResponse {
  const rec = asRecord(raw, path);
  if (!Array.isArray(rec.items)) {
    throw new WireDecodeError(`${path}.items`, 'Expected array');
  }
  const items = rec.items.map((item, idx) =>
    decodeUploadedMediaItem(item, `${path}.items[${String(idx)}]`, baseUrl),
  );
  return { items };
}
