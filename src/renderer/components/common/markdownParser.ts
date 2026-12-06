import {
  countCharRun,
  cleanInlineDirectives,
  findDoubleStarClose,
  findMatchingCodeTick,
  findSingleStarClose,
  sanitizeMarkdownImageSrc,
  tryParseMarkdownImage,
  tryParseMarkdownLink,
} from './markdownInlineParser';
import {
  isMathBlockStartAt,
  tryParseInlineMath,
  tryParseMathBlock,
} from './markdownMathParser';

export {
  cleanInlineDirectives,
  findDoubleStarClose,
  findMatchingCodeTick,
  findSingleStarClose,
  sanitizeMarkdownImageSrc,
  tryParseMarkdownImage,
  tryParseMarkdownLink,
};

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
  | { readonly kind: 'math'; readonly expression: string }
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
const HR_LINE_PATTERN = /^\s*(?:-\s*-\s*-[-\s]*|\*\s*\*\s*\*[*\s]*|_\s*_\s*_[_\s]*)$/;
const HEADING_LINE_PATTERN = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*$/;
export const CODE_FENCE_OPEN_PATTERN = /^\s{0,3}(`{3,}|~{3,})([^`~]*)$/;
const BLOCKQUOTE_LINE_PATTERN = /^\s{0,3}>\s?(.*)$/;
const LIST_ITEM_PATTERN = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TABLE_DELIMITER_CELL_PATTERN = /^:?-{2,}:?$/;

export function isClosingCodeFence(
  line: string,
  fenceChar: string,
  fenceLen: number,
): boolean {
  const trimmed = line.trim();
  if (trimmed.length < fenceLen) {
    return false;
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] !== fenceChar) {
      return false;
    }
  }
  return true;
}

function resolveNextCodeTicks(inCodeTicks: number, tickRun: number): number {
  if (inCodeTicks === 0) {
    return tickRun;
  }
  return inCodeTicks === tickRun ? 0 : inCodeTicks;
}

function stepPipeTableScan(
  src: string,
  index: number,
  inCodeTicks: number,
): {
  readonly chunk: string;
  readonly nextIndex: number;
  readonly nextTicks: number;
  readonly flushCell: boolean;
} {
  if (inCodeTicks === 0) {
    const mathMatch = tryParseInlineMath(src, index);
    if (mathMatch !== null) {
      return {
        chunk: src.slice(index, mathMatch.end),
        nextIndex: mathMatch.end,
        nextTicks: 0,
        flushCell: false,
      };
    }
  }
  const ch = src.charAt(index);
  if (ch === '\\' && src[index + 1] === '|') {
    return { chunk: '|', nextIndex: index + 2, nextTicks: inCodeTicks, flushCell: false };
  }
  if (ch === '`') {
    const tickRun = countCharRun(src, index, '`');
    return {
      chunk: '`'.repeat(tickRun),
      nextIndex: index + tickRun,
      nextTicks: resolveNextCodeTicks(inCodeTicks, tickRun),
      flushCell: false,
    };
  }
  if (ch === '|' && inCodeTicks === 0) {
    return { chunk: '', nextIndex: index + 1, nextTicks: 0, flushCell: true };
  }
  return { chunk: ch, nextIndex: index + 1, nextTicks: inCodeTicks, flushCell: false };
}

function splitPipeTableRow(line: string): string[] {
  const withoutOuter = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  let inCodeTicks = 0;
  let i = 0;

  while (i < withoutOuter.length) {
    const step = stepPipeTableScan(withoutOuter, i, inCodeTicks);
    inCodeTicks = step.nextTicks;
    i = step.nextIndex;
    if (step.flushCell) {
      cells.push(current.trim());
      current = '';
    } else {
      current += step.chunk;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseSingleTableAlignment(cell: string): TableAlignment | null {
  const compact = cell.trim();
  if (!TABLE_DELIMITER_CELL_PATTERN.test(compact)) {
    return null;
  }
  if (compact.startsWith(':') && compact.endsWith(':')) {
    return 'center';
  }
  return compact.endsWith(':') ? 'right' : 'left';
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
    const parsed = parseSingleTableAlignment(cell);
    if (parsed === null) {
      return null;
    }
    alignments.push(parsed);
  }
  return alignments;
}

function isTableStartAt(lines: readonly string[], index: number): boolean {
  const headerLine = lines[index];
  const delimiterLine = lines[index + 1];
  if (headerLine === undefined || delimiterLine === undefined || !headerLine.includes('|')) {
    return false;
  }
  const headerCells = splitPipeTableRow(headerLine);
  return headerCells.length >= 2 && parseTableAlignments(delimiterLine, headerCells.length) !== null;
}

function isNonListBlockStartAt(lines: readonly string[], index: number): boolean {
  const rawLine = lines[index] ?? '';
  return (
    CODE_FENCE_OPEN_PATTERN.test(rawLine) ||
    HR_LINE_PATTERN.test(rawLine) ||
    HEADING_LINE_PATTERN.test(rawLine) ||
    BLOCKQUOTE_LINE_PATTERN.test(rawLine) ||
    isMathBlockStartAt(lines, index) ||
    isTableStartAt(lines, index)
  );
}

function measureIndentSpaces(whitespace: string): number {
  let count = 0;
  for (const ch of whitespace) {
    count += ch === '\t' ? 2 : 1;
  }
  return count;
}

interface ListStackEntry {
  readonly indent: number;
  readonly items: MarkdownListItem[];
}

function parseListMarkerSpec(match: RegExpExecArray | null): {
  readonly indent: number;
  readonly ordered: boolean;
  readonly markerNumber: number;
  readonly content: string;
} {
  const marker = match?.[2] ?? '-';
  const ordered = /^\d/.test(marker);
  const rawNum = ordered ? Number.parseInt(marker, 10) : 1;
  return {
    indent: measureIndentSpaces(match?.[1] ?? ''),
    ordered,
    markerNumber: Number.isNaN(rawNum) || rawNum < 1 ? 1 : rawNum,
    content: match?.[3] ?? '',
  };
}

function advanceBlankLinesInList(lines: readonly string[], blankIndex: number): number | null {
  let lookahead = blankIndex + 1;
  while (lookahead < lines.length && (lines[lookahead] ?? '').trim().length === 0) {
    lookahead += 1;
  }
  const nextLine = lines[lookahead];
  return nextLine !== undefined && LIST_ITEM_PATTERN.test(nextLine) ? lookahead : null;
}

function appendListItemToStack(
  stack: ListStackEntry[],
  rootItems: MarkdownListItem[],
  match: RegExpExecArray,
): void {
  const spec = parseListMarkerSpec(match);
  while (stack.length > 1 && spec.indent < (stack.at(-1)?.indent ?? 0)) {
    stack.pop();
  }
  const newItem: MarkdownListItem = {
    ordered: spec.ordered,
    markerNumber: spec.markerNumber,
    lines: [spec.content],
    children: [],
  };
  const top = stack.at(-1);
  const parentItem =
    top !== undefined && spec.indent >= top.indent + 2 ? top.items.at(-1) : undefined;
  if (parentItem !== undefined) {
    parentItem.children.push(newItem);
    stack.push({ indent: spec.indent, items: parentItem.children });
    return;
  }
  const targetList = top?.items ?? rootItems;
  targetList.push(newItem);
}

function tryAppendListContinuationLine(
  stack: readonly ListStackEntry[],
  rootItems: readonly MarkdownListItem[],
  rootIndent: number,
  rawLine: string,
): boolean {
  const leadingWhitespace = /^(\s*)/.exec(rawLine)?.[1] ?? '';
  const lineIndent = measureIndentSpaces(leadingWhitespace);
  const currentList = stack.at(-1)?.items ?? rootItems;
  const activeItem = currentList.at(-1);
  if (activeItem === undefined || lineIndent < rootIndent + 1) {
    return false;
  }
  activeItem.lines.push(rawLine.trim());
  return true;
}

function stepListBlockLine(
  lines: readonly string[],
  idx: number,
  stack: ListStackEntry[],
  rootItems: MarkdownListItem[],
  rootIndent: number,
): number | null {
  const rawLine = lines[idx] ?? '';
  if (DIRECTIVE_LINE_PATTERN.test(rawLine)) {
    return idx + 1;
  }
  if (rawLine.trim().length === 0) {
    return advanceBlankLinesInList(lines, idx);
  }
  if (isNonListBlockStartAt(lines, idx)) {
    return null;
  }
  const itemMatch = LIST_ITEM_PATTERN.exec(rawLine);
  if (itemMatch !== null) {
    appendListItemToStack(stack, rootItems, itemMatch);
    return idx + 1;
  }
  return tryAppendListContinuationLine(stack, rootItems, rootIndent, rawLine) ? idx + 1 : null;
}

function parseListBlock(
  lines: readonly string[],
  startIndex: number,
): { readonly block: MarkdownBlock; readonly nextIndex: number } {
  const rootSpec = parseListMarkerSpec(LIST_ITEM_PATTERN.exec(lines[startIndex] ?? ''));
  const rootItems: MarkdownListItem[] = [];
  const stack: ListStackEntry[] = [{ indent: rootSpec.indent, items: rootItems }];

  let idx = startIndex;
  while (idx < lines.length) {
    const nextIdx = stepListBlockLine(lines, idx, stack, rootItems, rootSpec.indent);
    if (nextIdx === null) {
      break;
    }
    idx = nextIdx;
  }

  return {
    block: {
      kind: 'list',
      ordered: rootSpec.ordered,
      start: rootSpec.markerNumber,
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

function parseCodeFenceBlock(
  lines: readonly string[],
  startIndex: number,
  fenceMatch: RegExpExecArray,
): { readonly block: MarkdownBlock; readonly nextIndex: number } {
  const fenceChars = fenceMatch[1] ?? '```';
  const fenceChar = fenceChars[0] ?? '`';
  const fenceLen = fenceChars.length;
  const language = (fenceMatch[2] ?? '').trim();
  const codeLines: string[] = [];
  let idx = startIndex + 1;
  while (idx < lines.length) {
    const candidate = lines[idx] ?? '';
    if (isClosingCodeFence(candidate, fenceChar, fenceLen)) {
      idx += 1;
      break;
    }
    codeLines.push(candidate);
    idx += 1;
  }
  return {
    block: { kind: 'code', language, code: codeLines.join('\n') },
    nextIndex: idx,
  };
}

function isTableRowTerminator(lines: readonly string[], index: number): boolean {
  const rowLine = lines[index] ?? '';
  return (
    rowLine.trim().length === 0 ||
    DIRECTIVE_LINE_PATTERN.test(rowLine) ||
    !rowLine.includes('|') ||
    CODE_FENCE_OPEN_PATTERN.test(rowLine) ||
    HEADING_LINE_PATTERN.test(rowLine) ||
    HR_LINE_PATTERN.test(rowLine) ||
    isMathBlockStartAt(lines, index)
  );
}

function parseTableBlock(
  lines: readonly string[],
  startIndex: number,
): { readonly block: MarkdownBlock; readonly nextIndex: number } {
  const headerCells = splitPipeTableRow(lines[startIndex] ?? '');
  const alignments = parseTableAlignments(lines[startIndex + 1] ?? '', headerCells.length) ?? [];
  const rows: string[][] = [];
  let idx = startIndex + 2;
  while (idx < lines.length && !isTableRowTerminator(lines, idx)) {
    const rawRow = splitPipeTableRow(lines[idx] ?? '');
    rows.push(headerCells.map((_, colIdx) => rawRow[colIdx] ?? ''));
    idx += 1;
  }
  return {
    block: { kind: 'table', headers: headerCells, alignments, rows },
    nextIndex: idx,
  };
}

function parseBlockquoteBlock(
  lines: readonly string[],
  startIndex: number,
): { readonly block: MarkdownBlock; readonly nextIndex: number } {
  const quoteLines: string[] = [];
  let idx = startIndex;
  while (idx < lines.length) {
    const quoteMatch = BLOCKQUOTE_LINE_PATTERN.exec(lines[idx] ?? '');
    if (quoteMatch === null) {
      break;
    }
    quoteLines.push(quoteMatch[1] ?? '');
    idx += 1;
  }
  return {
    block: { kind: 'blockquote', lines: quoteLines },
    nextIndex: idx,
  };
}

function isParagraphTerminator(lines: readonly string[], index: number): boolean {
  const next = lines[index] ?? '';
  return (
    next.trim().length === 0 ||
    DIRECTIVE_LINE_PATTERN.test(next) ||
    LIST_ITEM_PATTERN.test(next) ||
    isNonListBlockStartAt(lines, index)
  );
}

function parseParagraphBlock(
  lines: readonly string[],
  startIndex: number,
): { readonly block: MarkdownBlock; readonly nextIndex: number } {
  const paragraphLines: string[] = [lines[startIndex] ?? ''];
  let idx = startIndex + 1;
  while (idx < lines.length && !isParagraphTerminator(lines, idx)) {
    paragraphLines.push(lines[idx] ?? '');
    idx += 1;
  }
  return {
    block: { kind: 'paragraph', lines: paragraphLines },
    nextIndex: idx,
  };
}

function tryParseSingleLineBlock(line: string): MarkdownBlock | null {
  if (HR_LINE_PATTERN.test(line)) {
    return { kind: 'hr' };
  }
  const headingMatch = HEADING_LINE_PATTERN.exec(line);
  if (headingMatch !== null) {
    return {
      kind: 'heading',
      level: toHeadingLevel(headingMatch[1] ?? '#'),
      content: headingMatch[2] ?? '',
    };
  }
  return null;
}

function parseNextMarkdownBlock(
  lines: readonly string[],
  index: number,
): { readonly block: MarkdownBlock; readonly nextIndex: number } {
  const line = lines[index] ?? '';
  const fenceMatch = CODE_FENCE_OPEN_PATTERN.exec(line);
  if (fenceMatch !== null) {
    return parseCodeFenceBlock(lines, index, fenceMatch);
  }
  const mathBlock = tryParseMathBlock(lines, index);
  if (mathBlock !== null) {
    return {
      block: { kind: 'math', expression: mathBlock.expression },
      nextIndex: mathBlock.nextIndex,
    };
  }
  const singleLine = tryParseSingleLineBlock(line);
  if (singleLine !== null) {
    return { block: singleLine, nextIndex: index + 1 };
  }
  if (isTableStartAt(lines, index)) {
    return parseTableBlock(lines, index);
  }
  if (BLOCKQUOTE_LINE_PATTERN.test(line)) {
    return parseBlockquoteBlock(lines, index);
  }
  if (LIST_ITEM_PATTERN.test(line)) {
    return parseListBlock(lines, index);
  }
  return parseParagraphBlock(lines, index);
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
    const parsed = parseNextMarkdownBlock(lines, i);
    blocks.push(parsed.block);
    i = parsed.nextIndex;
  }

  return blocks;
}
