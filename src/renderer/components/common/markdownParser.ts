import { i18n } from '../../i18n';
export type TableAlignment = 'left' | 'center' | 'right';

export interface MarkdownListItem {
  readonly ordered: boolean;
  readonly markerNumber: number;
  readonly lines: string[];
  readonly children: MarkdownListItem[];
}

export type MarkdownBlock =
  | { readonly kind: 'heading'; readonly level: 1 | 2 | 3 | 4 | 5 | 6; readonly content: string }
  | { readonly kind: 'code'; readonly language: string; readonly code: string }
  | { readonly kind: 'hr' }
  | {
      readonly kind: 'table';
      readonly headers: readonly string[];
      readonly alignments: readonly TableAlignment[];
      readonly rows: readonly (readonly string[])[];
    }
  | {
      readonly kind: 'list';
      readonly ordered: boolean;
      readonly start: number;
      readonly items: readonly MarkdownListItem[];
    }
  | { readonly kind: 'blockquote'; readonly lines: readonly string[] }
  | { readonly kind: 'paragraph'; readonly lines: readonly string[] };

const DIRECTIVE_LINE_PATTERN = /^\s*::[a-z][a-z0-9-]*(?:\{.*\})?\s*$/i;
const INLINE_DIRECTIVE_PATTERN = /::(?:cite|turn|entity|browser-[a-z-]+)(?:\[[^\]]*\]|\{[^}]*\})/gi;
const HR_LINE_PATTERN = /^\s*(?:-\s*-\s*-[-\s]*|\*\s*\*\s*\*[*\s]*|_\s*_\s*_[_\s]*)$/;
const HEADING_LINE_PATTERN = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*$/;
const CODE_FENCE_OPEN_PATTERN = /^\s{0,3}(`{3,}|~{3,})([^`~]*)$/;
const BLOCKQUOTE_LINE_PATTERN = /^\s{0,3}>\s?(.*)$/;
const LIST_ITEM_PATTERN = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TABLE_DELIMITER_CELL_PATTERN = /^:?-{2,}:?$/;

export function cleanInlineDirectives(raw: string): string {
  return raw.replace(INLINE_DIRECTIVE_PATTERN, '');
}

/**
 * Extracts a concise single-line plain-text preview from Markdown for collapsed turns.
 */
export function summarizeMarkdownPreview(markdown: string, maxLength = 120): string {
  const lines = markdown.split(/\r?\n/);
  for (const rawLine of lines) {
    if (DIRECTIVE_LINE_PATTERN.test(rawLine) || HR_LINE_PATTERN.test(rawLine)) {
      continue;
    }
    const trimmed = rawLine.trim();
    if (trimmed.length === 0 || trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      continue;
    }
    if (trimmed.startsWith('|') && trimmed.includes('---')) {
      continue;
    }
    const plain = cleanInlineDirectives(trimmed)
      .replace(/^#{1,6}\s+/, '')
      .replace(/^>\s*/, '')
      .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_~`]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (plain.length > 0) {
      return plain.length > maxLength ? `${plain.slice(0, maxLength).trimEnd()}…` : plain;
    }
  }
  return i18n.t('markdown.foldedNotice');
}

function splitPipeTableRow(line: string): string[] {
  const trimmed = line.trim();
  const withoutOuter = trimmed.replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  let inCodeTicks = 0;

  for (let i = 0; i < withoutOuter.length; i += 1) {
    const ch = withoutOuter[i] ?? '';
    if (ch === '\\' && i + 1 < withoutOuter.length) {
      const next = withoutOuter[i + 1] ?? '';
      if (next === '|') {
        current += '|';
        i += 1;
        continue;
      }
    }
    if (ch === '`') {
      let tickRun = 1;
      while (i + tickRun < withoutOuter.length && withoutOuter[i + tickRun] === '`') {
        tickRun += 1;
      }
      if (inCodeTicks === 0) {
        inCodeTicks = tickRun;
      } else if (inCodeTicks === tickRun) {
        inCodeTicks = 0;
      }
      current += '`'.repeat(tickRun);
      i += tickRun - 1;
      continue;
    }
    if (ch === '|' && inCodeTicks === 0) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseTableAlignments(
  delimiterLine: string,
  expectedColumns: number,
): TableAlignment[] | null {
  const trimmed = delimiterLine.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) {
    return null;
  }
  const rawCells = splitPipeTableRow(trimmed);
  if (rawCells.length < 2 || rawCells.length !== expectedColumns) {
    return null;
  }
  const alignments: TableAlignment[] = [];
  for (const cell of rawCells) {
    const compact = cell.trim();
    if (!TABLE_DELIMITER_CELL_PATTERN.test(compact)) {
      return null;
    }
    const startsColon = compact.startsWith(':');
    const endsColon = compact.endsWith(':');
    if (startsColon && endsColon) {
      alignments.push('center');
    } else if (endsColon) {
      alignments.push('right');
    } else {
      alignments.push('left');
    }
  }
  return alignments;
}

function isTableStartAt(lines: readonly string[], index: number): boolean {
  const headerLine = lines[index];
  const delimiterLine = lines[index + 1];
  if (headerLine === undefined || delimiterLine === undefined) {
    return false;
  }
  if (!headerLine.includes('|')) {
    return false;
  }
  const headerCells = splitPipeTableRow(headerLine);
  if (headerCells.length < 2) {
    return false;
  }
  return parseTableAlignments(delimiterLine, headerCells.length) !== null;
}

function measureIndentSpaces(whitespace: string): number {
  let count = 0;
  for (const ch of whitespace) {
    count += ch === '\t' ? 2 : 1;
  }
  return count;
}

function parseListBlock(
  lines: readonly string[],
  startIndex: number,
): { readonly block: MarkdownBlock; readonly nextIndex: number } {
  interface StackEntry {
    readonly indent: number;
    readonly items: MarkdownListItem[];
  }

  const firstMatch = LIST_ITEM_PATTERN.exec(lines[startIndex] ?? '');
  const rootMarker = firstMatch?.[2] ?? '-';
  const rootOrdered = /^\d/.test(rootMarker);
  const rootStart = rootOrdered ? Math.max(1, Number.parseInt(rootMarker, 10) || 1) : 1;
  const rootIndent = measureIndentSpaces(firstMatch?.[1] ?? '');

  const rootItems: MarkdownListItem[] = [];
  const stack: StackEntry[] = [{ indent: rootIndent, items: rootItems }];

  let idx = startIndex;
  while (idx < lines.length) {
    const rawLine = lines[idx] ?? '';
    if (DIRECTIVE_LINE_PATTERN.test(rawLine)) {
      idx += 1;
      continue;
    }

    if (rawLine.trim().length === 0) {
      let lookahead = idx + 1;
      while (lookahead < lines.length && (lines[lookahead] ?? '').trim().length === 0) {
        lookahead += 1;
      }
      const nextLine = lines[lookahead];
      if (nextLine !== undefined && LIST_ITEM_PATTERN.test(nextLine)) {
        idx = lookahead;
        continue;
      }
      break;
    }

    if (
      CODE_FENCE_OPEN_PATTERN.test(rawLine) ||
      HR_LINE_PATTERN.test(rawLine) ||
      HEADING_LINE_PATTERN.test(rawLine) ||
      BLOCKQUOTE_LINE_PATTERN.test(rawLine) ||
      isTableStartAt(lines, idx)
    ) {
      break;
    }

    const itemMatch = LIST_ITEM_PATTERN.exec(rawLine);
    if (itemMatch !== null) {
      const indent = measureIndentSpaces(itemMatch[1] ?? '');
      const marker = itemMatch[2] ?? '-';
      const content = itemMatch[3] ?? '';
      const ordered = /^\d/.test(marker);
      const markerNumber = ordered ? Math.max(1, Number.parseInt(marker, 10) || 1) : 1;

      while (stack.length > 1 && indent < (stack.at(-1)?.indent ?? 0)) {
        stack.pop();
      }

      const top = stack.at(-1);
      if (top !== undefined && indent >= top.indent + 2 && top.items.length > 0) {
        const parentItem = top.items.at(-1);
        if (parentItem !== undefined) {
          const newItem: MarkdownListItem = {
            ordered,
            markerNumber,
            lines: [content],
            children: [],
          };
          parentItem.children.push(newItem);
          stack.push({ indent, items: parentItem.children });
          idx += 1;
          continue;
        }
      }

      const targetList = stack.at(-1)?.items ?? rootItems;
      targetList.push({
        ordered,
        markerNumber,
        lines: [content],
        children: [],
      });
      idx += 1;
      continue;
    }

    const lineIndent = measureIndentSpaces(/^(\s*)/.exec(rawLine)?.[1] ?? '');
    const currentList = stack.at(-1)?.items ?? rootItems;
    const activeItem = currentList.at(-1);
    if (activeItem !== undefined && lineIndent >= rootIndent + 1) {
      activeItem.lines.push(rawLine.trim());
      idx += 1;
      continue;
    }

    break;
  }

  return {
    block: {
      kind: 'list',
      ordered: rootOrdered,
      start: rootStart,
      items: rootItems,
    },
    nextIndex: idx,
  };
}

function toHeadingLevel(hashes: string): 1 | 2 | 3 | 4 | 5 | 6 {
  switch (hashes.length) {
    case 1:
      return 1;
    case 2:
      return 2;
    case 3:
      return 3;
    case 4:
      return 4;
    case 5:
      return 5;
    default:
      return 6;
  }
}

export function parseMarkdownBlocks(rawText: string): readonly MarkdownBlock[] {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';

    if (line.trim().length === 0 || DIRECTIVE_LINE_PATTERN.test(line)) {
      i += 1;
      continue;
    }

    const fenceMatch = CODE_FENCE_OPEN_PATTERN.exec(line);
    if (fenceMatch !== null) {
      const fenceChars = fenceMatch[1] ?? '```';
      const fenceChar = fenceChars[0] ?? '`';
      const fenceLen = fenceChars.length;
      const language = (fenceMatch[2] ?? '').trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length) {
        const candidate = lines[i] ?? '';
        const closeTrim = candidate.trim();
        if (
          closeTrim.length >= fenceLen &&
          closeTrim.split('').every((ch) => ch === fenceChar)
        ) {
          i += 1;
          break;
        }
        codeLines.push(candidate);
        i += 1;
      }
      blocks.push({ kind: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    if (HR_LINE_PATTERN.test(line)) {
      blocks.push({ kind: 'hr' });
      i += 1;
      continue;
    }

    const headingMatch = HEADING_LINE_PATTERN.exec(line);
    if (headingMatch !== null) {
      blocks.push({
        kind: 'heading',
        level: toHeadingLevel(headingMatch[1] ?? '#'),
        content: headingMatch[2] ?? '',
      });
      i += 1;
      continue;
    }

    if (isTableStartAt(lines, i)) {
      const headerCells = splitPipeTableRow(line);
      const alignments = parseTableAlignments(lines[i + 1] ?? '', headerCells.length) ?? [];
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = lines[i] ?? '';
        if (
          rowLine.trim().length === 0 ||
          DIRECTIVE_LINE_PATTERN.test(rowLine) ||
          !rowLine.includes('|') ||
          CODE_FENCE_OPEN_PATTERN.test(rowLine) ||
          HEADING_LINE_PATTERN.test(rowLine) ||
          HR_LINE_PATTERN.test(rowLine)
        ) {
          break;
        }
        const rawRow = splitPipeTableRow(rowLine);
        const normalizedRow = headerCells.map((_, colIdx) => rawRow[colIdx] ?? '');
        rows.push(normalizedRow);
        i += 1;
      }
      blocks.push({
        kind: 'table',
        headers: headerCells,
        alignments,
        rows,
      });
      continue;
    }

    if (BLOCKQUOTE_LINE_PATTERN.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const quoteMatch = BLOCKQUOTE_LINE_PATTERN.exec(lines[i] ?? '');
        if (quoteMatch === null) {
          break;
        }
        quoteLines.push(quoteMatch[1] ?? '');
        i += 1;
      }
      blocks.push({ kind: 'blockquote', lines: quoteLines });
      continue;
    }

    if (LIST_ITEM_PATTERN.test(line)) {
      const parsed = parseListBlock(lines, i);
      blocks.push(parsed.block);
      i = parsed.nextIndex;
      continue;
    }

    const paragraphLines: string[] = [line];
    i += 1;
    while (i < lines.length) {
      const next = lines[i] ?? '';
      if (
        next.trim().length === 0 ||
        DIRECTIVE_LINE_PATTERN.test(next) ||
        CODE_FENCE_OPEN_PATTERN.test(next) ||
        HR_LINE_PATTERN.test(next) ||
        HEADING_LINE_PATTERN.test(next) ||
        BLOCKQUOTE_LINE_PATTERN.test(next) ||
        LIST_ITEM_PATTERN.test(next) ||
        isTableStartAt(lines, i)
      ) {
        break;
      }
      paragraphLines.push(next);
      i += 1;
    }
    blocks.push({ kind: 'paragraph', lines: paragraphLines });
  }

  return blocks;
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

export function tryParseMarkdownLink(
  src: string,
  start: number,
): { readonly label: string; readonly href: string; readonly end: number } | null {
  if (src[start] !== '[') {
    return null;
  }
  let bracketDepth = 1;
  let i = start + 1;
  while (i < src.length && bracketDepth > 0) {
    const ch = src[i] ?? '';
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '`') {
      let ticks = 1;
      while (src[i + ticks] === '`') {
        ticks += 1;
      }
      const closeTick = findMatchingCodeTick(src, i + ticks, ticks);
      if (closeTick !== -1) {
        i = closeTick + ticks;
        continue;
      }
    }
    if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth -= 1;
      if (bracketDepth === 0) {
        break;
      }
    }
    i += 1;
  }

  if (bracketDepth !== 0 || src[i + 1] !== '(') {
    return null;
  }
  const label = src.slice(start + 1, i);
  let parenDepth = 1;
  let j = i + 2;
  while (j < src.length && parenDepth > 0) {
    const ch = src[j] ?? '';
    if (ch === '\\') {
      j += 2;
      continue;
    }
    if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) {
        break;
      }
    }
    j += 1;
  }
  if (parenDepth !== 0) {
    return null;
  }
  const rawDest = src.slice(i + 2, j).trim();
  const href = rawDest.split(/\s+"/)[0]?.trim() ?? '';
  if (href.length === 0) {
    return null;
  }
  return { label, href, end: j + 1 };
}

const SAFE_DATA_IMAGE_URL_RE =
  /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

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
    const ch = segment[i] ?? '';
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '`') {
      let ticks = 1;
      while (segment[i + ticks] === '`') {
        ticks += 1;
      }
      const closeTick = findMatchingCodeTick(segment, i + ticks, ticks);
      if (closeTick !== -1) {
        i = closeTick + ticks;
        continue;
      }
    }
    if (ch === '*') {
      let run = 1;
      while (segment[i + run] === '*') {
        run += 1;
      }
      if (run === 1) {
        count += 1;
      }
      i += run;
      continue;
    }
    i += 1;
  }
  return count;
}

export function findDoubleStarClose(
  src: string,
  contentStart: number,
): { readonly innerEnd: number; readonly afterClose: number } | null {
  let i = contentStart;
  while (i < src.length - 1) {
    const ch = src[i] ?? '';
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '`') {
      let ticks = 1;
      while (src[i + ticks] === '`') {
        ticks += 1;
      }
      const closeTick = findMatchingCodeTick(src, i + ticks, ticks);
      if (closeTick !== -1) {
        i = closeTick + ticks;
        continue;
      }
    }
    if (ch === '[') {
      const link = tryParseMarkdownLink(src, i);
      if (link !== null) {
        i = link.end;
        continue;
      }
    }
    if (ch === '*' && src[i + 1] === '*') {
      let run = 2;
      while (src[i + run] === '*') {
        run += 1;
      }
      if (run >= 3) {
        const candidateWithTrailingStar = src.slice(contentStart, i + 1);
        if (countUnescapedSingleStars(candidateWithTrailingStar) % 2 === 0) {
          return { innerEnd: i + 1, afterClose: i + 3 };
        }
      }
      if (i > contentStart) {
        return { innerEnd: i, afterClose: i + 2 };
      }
      i += run;
      continue;
    }
    i += 1;
  }
  return null;
}

export function findSingleStarClose(src: string, contentStart: number): number {
  let i = contentStart;
  while (i < src.length) {
    const ch = src[i] ?? '';
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '`') {
      let ticks = 1;
      while (src[i + ticks] === '`') {
        ticks += 1;
      }
      const closeTick = findMatchingCodeTick(src, i + ticks, ticks);
      if (closeTick !== -1) {
        i = closeTick + ticks;
        continue;
      }
    }
    if (ch === '[') {
      const link = tryParseMarkdownLink(src, i);
      if (link !== null) {
        i = link.end;
        continue;
      }
    }
    if (ch === '*') {
      if (src[i + 1] === '*') {
        const nestedBold = findDoubleStarClose(src, i + 2);
        if (nestedBold !== null) {
          i = nestedBold.afterClose;
          continue;
        }
        i += 2;
        continue;
      }
      const prevChar = src[i - 1] ?? ' ';
      if (i > contentStart && !/\s/.test(prevChar)) {
        return i;
      }
    }
    i += 1;
  }
  return -1;
}
