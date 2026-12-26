import { tryParseInlineMath } from './markdownMathParser';

const INLINE_DIRECTIVE_PATTERN = /::(?:cite|turn|entity|browser-[a-z-]+)(?:\[[^\]]*\]|\{[^}]*\})/gi;
const SAFE_DATA_IMAGE_URL_RE =
  /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

export function cleanInlineDirectives(raw: string): string {
  return raw.replace(INLINE_DIRECTIVE_PATTERN, '');
}

export function countCharRun(src: string, startIndex: number, targetChar: string): number {
  let run = 1;
  while (startIndex + run < src.length && src[startIndex + run] === targetChar) {
    run += 1;
  }
  return run;
}

export function findMatchingCodeTick(src: string, openEnd: number, tickCount: number): number {
  const target = '`'.repeat(tickCount);
  let searchFrom = openEnd;
  while (searchFrom < src.length) {
    const found = src.indexOf(target, searchFrom);
    if (found === -1) {
      return -1;
    }
    const prevIsTick = found > 0 && src[found - 1] === '`';
    const nextIsTick = src[found + tickCount] === '`';
    if (!prevIsTick && !nextIsTick) {
      return found;
    }
    searchFrom = found + 1;
  }
  return -1;
}

function skipCodeSpanAt(src: string, index: number): number | null {
  if (src[index] !== '`') {
    return null;
  }
  const ticks = countCharRun(src, index, '`');
  const closeTick = findMatchingCodeTick(src, index + ticks, ticks);
  return closeTick !== -1 ? closeTick + ticks : null;
}

function adjustDelimiterDepth(
  ch: string,
  openChar: string,
  closeChar: string,
  depth: number,
): number {
  if (ch === openChar) {
    return depth + 1;
  }
  return ch === closeChar ? depth - 1 : depth;
}

function findClosingLinkBracket(src: string, openBracketIndex: number): number {
  let depth = 1;
  let i = openBracketIndex + 1;
  while (i < src.length) {
    const ch = src.charAt(i);
    if (ch === '\\') {
      i += 2;
      continue;
    }
    const afterCode = skipCodeSpanAt(src, i);
    if (afterCode !== null) {
      i = afterCode;
      continue;
    }
    depth = adjustDelimiterDepth(ch, '[', ']', depth);
    if (depth === 0) {
      return i;
    }
    i += 1;
  }
  return -1;
}

function findClosingLinkParen(src: string, openParenIndex: number): number {
  let depth = 1;
  let j = openParenIndex + 1;
  while (j < src.length) {
    const ch = src.charAt(j);
    if (ch === '\\') {
      j += 2;
      continue;
    }
    depth = adjustDelimiterDepth(ch, '(', ')', depth);
    if (depth === 0) {
      return j;
    }
    j += 1;
  }
  return -1;
}

export function tryParseMarkdownLink(
  src: string,
  start: number,
): { readonly label: string; readonly href: string; readonly end: number } | null {
  if (src[start] !== '[') {
    return null;
  }
  const closeBracket = findClosingLinkBracket(src, start);
  if (closeBracket === -1 || src[closeBracket + 1] !== '(') {
    return null;
  }
  const closeParen = findClosingLinkParen(src, closeBracket + 1);
  if (closeParen === -1) {
    return null;
  }
  const rawDest = src.slice(closeBracket + 2, closeParen).trim();
  const href = rawDest.split(/\s+"/)[0]?.trim() ?? '';
  if (href.length === 0) {
    return null;
  }
  return {
    label: src.slice(start + 1, closeBracket),
    href,
    end: closeParen + 1,
  };
}

/**
 * Parses a Markdown inline image `![alt](src)` starting at `start`.
 */
export function tryParseMarkdownImage(
  src: string,
  start: number,
): { readonly alt: string; readonly src: string; readonly end: number } | null {
  if (src[start] !== '!' || src[start + 1] !== '[') {
    return null;
  }
  const inner = tryParseMarkdownLink(src, start + 1);
  if (inner === null) {
    return null;
  }
  return { alt: inner.label, src: inner.href, end: inner.end };
}

/**
 * Allows only `http://`, `https://`, and raster `data:image/(png|jpeg|webp|gif);base64,...` URLs.
 * Blocks `javascript:`, `file://`, SVG data URLs, and unknown schemes.
 */
export function sanitizeMarkdownImageSrc(rawSrc: string): string | null {
  const trimmed = rawSrc.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (SAFE_DATA_IMAGE_URL_RE.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

function countUnescapedSingleStars(segment: string): number {
  let count = 0;
  let i = 0;
  while (i < segment.length) {
    const ch = segment.charAt(i);
    if (ch === '\\') {
      i += 2;
      continue;
    }
    const afterCode = skipCodeSpanAt(segment, i);
    if (afterCode !== null) {
      i = afterCode;
      continue;
    }
    if (ch === '*') {
      const run = countCharRun(segment, i, '*');
      count += run === 1 ? 1 : 0;
      i += run;
      continue;
    }
    i += 1;
  }
  return count;
}

function skipProtectedInlineSpan(src: string, index: number): number | null {
  const ch = src.charAt(index);
  if (ch === '\\') {
    return index + 2;
  }
  const afterCode = skipCodeSpanAt(src, index);
  if (afterCode !== null) {
    return afterCode;
  }
  const mathMatch = tryParseInlineMath(src, index);
  if (mathMatch !== null) {
    return mathMatch.end;
  }
  if (ch === '[') {
    const link = tryParseMarkdownLink(src, index);
    return link !== null ? link.end : null;
  }
  return null;
}

function resolveDoubleStarRun(
  src: string,
  contentStart: number,
  starIndex: number,
  run: number,
): { readonly innerEnd: number; readonly afterClose: number } | null {
  if (run >= 3 && countUnescapedSingleStars(src.slice(contentStart, starIndex + 1)) % 2 === 0) {
    return { innerEnd: starIndex + 1, afterClose: starIndex + 3 };
  }
  if (starIndex > contentStart) {
    return { innerEnd: starIndex, afterClose: starIndex + 2 };
  }
  return null;
}

export function findDoubleStarClose(
  src: string,
  contentStart: number,
): { readonly innerEnd: number; readonly afterClose: number } | null {
  let i = contentStart;
  while (i < src.length - 1) {
    const skipped = skipProtectedInlineSpan(src, i);
    if (skipped !== null) {
      i = skipped;
      continue;
    }
    if (src[i] !== '*' || src[i + 1] !== '*') {
      i += 1;
      continue;
    }
    const run = countCharRun(src, i, '*');
    const closed = resolveDoubleStarRun(src, contentStart, i, run);
    if (closed !== null) {
      return closed;
    }
    i += run;
  }
  return null;
}

export function findSingleStarClose(src: string, contentStart: number): number {
  let i = contentStart;
  while (i < src.length) {
    const skipped = skipProtectedInlineSpan(src, i);
    if (skipped !== null) {
      i = skipped;
      continue;
    }
    if (src[i] !== '*') {
      i += 1;
      continue;
    }
    if (src[i + 1] === '*') {
      const nestedBold = findDoubleStarClose(src, i + 2);
      i = nestedBold !== null ? nestedBold.afterClose : i + 2;
      continue;
    }
    if (i > contentStart && !/\s/.test(src.charAt(i - 1))) {
      return i;
    }
    i += 1;
  }
  return -1;
}

export function decodeReadablePath(rawHref: string): string {
  const withoutScheme = rawHref.startsWith('file://') ? rawHref.slice('file://'.length) : rawHref;
  try {
    return decodeURIComponent(withoutScheme);
  } catch {
    return withoutScheme;
  }
}
