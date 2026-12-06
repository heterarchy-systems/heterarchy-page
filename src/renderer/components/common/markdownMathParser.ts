export interface InlineMathMatch {
  readonly expression: string;
  readonly displayMode: boolean;
  readonly end: number;
}

export interface BlockMathMatch {
  readonly expression: string;
  readonly nextIndex: number;
}

export type SoftBreakSegment =
  | { readonly kind: 'line'; readonly text: string }
  | { readonly kind: 'display-math'; readonly expression: string };

interface MultiLineMathOpener {
  readonly closeKind: '$$' | '\\]';
  readonly firstRemainder: string;
  readonly isBareFence: boolean;
}

const SINGLE_DOLLAR_FORBIDDEN_PREV_RE = /[0-9A-Za-z$]/;
const SINGLE_DOLLAR_FORBIDDEN_NEXT_RE = /[0-9A-Za-z_$]/;

export function isMathCodeFenceLanguage(language: string): boolean {
  const normalized = language.trim().toLowerCase();
  return normalized === 'math' || normalized === 'latex' || normalized === 'katex';
}

function hasOddPrecedingBackslashes(src: string, index: number): boolean {
  let count = 0;
  while (index - 1 - count >= 0 && src[index - 1 - count] === '\\') {
    count += 1;
  }
  return count % 2 === 1;
}

function findClosingBackslashDelimiter(
  src: string,
  closeChar: ')' | ']',
  fromIndex: number,
): number {
  for (let i = fromIndex; i < src.length; i += 1) {
    if (src[i] !== '\\') {
      continue;
    }
    if (src[i + 1] === closeChar) {
      return i;
    }
    i += 1;
  }
  return -1;
}

function findUnescapedDoubleDollar(src: string, fromIndex: number): number {
  for (let i = fromIndex; i < src.length - 1; i += 1) {
    const ch = src[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '$' && src[i + 1] === '$') {
      return i;
    }
  }
  return -1;
}

function canOpenSingleDollar(src: string, index: number): boolean {
  if (index > 0 && SINGLE_DOLLAR_FORBIDDEN_PREV_RE.test(src[index - 1] ?? '')) {
    return false;
  }
  const firstInner = src[index + 1];
  return firstInner !== undefined && firstInner !== '$' && !/\s/.test(firstInner);
}

function canCloseSingleDollar(src: string, closeIndex: number): boolean {
  const prev = src[closeIndex - 1] ?? '';
  if (prev.length === 0 || /\s/.test(prev)) {
    return false;
  }
  const after = src[closeIndex + 1] ?? '';
  return after.length === 0 || !SINGLE_DOLLAR_FORBIDDEN_NEXT_RE.test(after);
}

function tryParseBackslashInlineMath(src: string, index: number): InlineMathMatch | null {
  const next = src[index + 1];
  if (next !== '(' && next !== '[') {
    return null;
  }
  const closeChar = next === '(' ? ')' : ']';
  const closeIdx = findClosingBackslashDelimiter(src, closeChar, index + 2);
  if (closeIdx === -1) {
    return null;
  }
  const expression = src.slice(index + 2, closeIdx).trim();
  if (expression.length === 0) {
    return null;
  }
  return { expression, displayMode: next === '[', end: closeIdx + 2 };
}

function tryParseDoubleDollarInlineMath(src: string, index: number): InlineMathMatch | null {
  if (src[index + 2] === '$') {
    return null;
  }
  const closeIdx = findUnescapedDoubleDollar(src, index + 2);
  if (closeIdx === -1) {
    return null;
  }
  const expression = src.slice(index + 2, closeIdx).trim();
  if (expression.length === 0) {
    return null;
  }
  return { expression, displayMode: true, end: closeIdx + 2 };
}

function stepSingleDollarScan(
  src: string,
  pos: number,
  braceDepth: number,
): { readonly nextPos: number; readonly nextDepth: number } | null {
  const ch = src[pos] ?? '';
  if (ch === '\\') {
    return { nextPos: pos + 2, nextDepth: braceDepth };
  }
  if (ch === '`' || ch === '\n') {
    return null;
  }
  if (ch === '{') {
    return { nextPos: pos + 1, nextDepth: braceDepth + 1 };
  }
  if (ch === '}') {
    return braceDepth > 0 ? { nextPos: pos + 1, nextDepth: braceDepth - 1 } : null;
  }
  return { nextPos: pos + 1, nextDepth: braceDepth };
}

function tryParseSingleDollarInlineMath(src: string, index: number): InlineMathMatch | null {
  if (!canOpenSingleDollar(src, index)) {
    return null;
  }
  let braceDepth = 0;
  let pos = index + 1;
  while (pos < src.length) {
    if (src[pos] === '$') {
      if (braceDepth === 0 && pos > index + 1 && canCloseSingleDollar(src, pos)) {
        return {
          expression: src.slice(index + 1, pos),
          displayMode: false,
          end: pos + 1,
        };
      }
      return null;
    }
    const stepped = stepSingleDollarScan(src, pos, braceDepth);
    if (stepped === null) {
      return null;
    }
    pos = stepped.nextPos;
    braceDepth = stepped.nextDepth;
  }
  return null;
}

export function tryParseInlineMath(src: string, index: number): InlineMathMatch | null {
  if (hasOddPrecedingBackslashes(src, index)) {
    return null;
  }
  const ch = src[index];
  if (ch === '\\') {
    return tryParseBackslashInlineMath(src, index);
  }
  if (ch !== '$') {
    return null;
  }
  if (src[index + 1] === '$') {
    return tryParseDoubleDollarInlineMath(src, index);
  }
  return tryParseSingleDollarInlineMath(src, index);
}

function tryParseSingleLineMathBlock(trimmed: string): string | null {
  if (trimmed.startsWith('$$') && !trimmed.startsWith('$$$') && trimmed.length > 4) {
    const closeIdx = findUnescapedDoubleDollar(trimmed, 2);
    if (closeIdx === trimmed.length - 2) {
      const expr = trimmed.slice(2, closeIdx).trim();
      return expr.length > 0 ? expr : null;
    }
  }
  if (trimmed.startsWith('\\[') && trimmed.length > 4) {
    const closeIdx = findClosingBackslashDelimiter(trimmed, ']', 2);
    if (closeIdx === trimmed.length - 2) {
      const expr = trimmed.slice(2, closeIdx).trim();
      return expr.length > 0 ? expr : null;
    }
  }
  return null;
}

function resolveMultiLineMathOpener(trimmed: string): MultiLineMathOpener | null {
  if (
    trimmed === '$$' ||
    (trimmed.startsWith('$$') &&
      !trimmed.startsWith('$$$') &&
      findUnescapedDoubleDollar(trimmed, 2) === -1)
  ) {
    return {
      closeKind: '$$',
      firstRemainder: trimmed.slice(2).trim(),
      isBareFence: trimmed === '$$',
    };
  }
  if (
    trimmed === '\\[' ||
    (trimmed.startsWith('\\[') && findClosingBackslashDelimiter(trimmed, ']', 2) === -1)
  ) {
    return {
      closeKind: '\\]',
      firstRemainder: trimmed.slice(2).trim(),
      isBareFence: trimmed === '\\[',
    };
  }
  return null;
}

function findMathBlockClosingPos(line: string, closeKind: '$$' | '\\]'): number {
  const pos =
    closeKind === '$$'
      ? findUnescapedDoubleDollar(line, 0)
      : findClosingBackslashDelimiter(line, ']', 0);
  if (pos === -1 || line.slice(pos + 2).trim().length > 0) {
    return -1;
  }
  return pos;
}

function buildMultiLineMathExpression(
  firstRemainder: string,
  middleLines: readonly string[],
  trailingBeforeClose: string,
): string {
  const parts: string[] = [];
  if (firstRemainder.length > 0) {
    parts.push(firstRemainder);
  }
  parts.push(...middleLines);
  if (trailingBeforeClose.trim().length > 0) {
    parts.push(trailingBeforeClose.trimEnd());
  }
  return parts.join('\n').trim();
}

export function tryParseMathBlock(
  lines: readonly string[],
  startIndex: number,
): BlockMathMatch | null {
  const trimmed = (lines[startIndex] ?? '').trim();
  const singleLine = tryParseSingleLineMathBlock(trimmed);
  if (singleLine !== null) {
    return { expression: singleLine, nextIndex: startIndex + 1 };
  }
  const opener = resolveMultiLineMathOpener(trimmed);
  if (opener === null) {
    return null;
  }
  for (let idx = startIndex + 1; idx < lines.length; idx += 1) {
    const candidate = lines[idx] ?? '';
    const closePos = findMathBlockClosingPos(candidate, opener.closeKind);
    if (closePos !== -1) {
      const expression = buildMultiLineMathExpression(
        opener.firstRemainder,
        lines.slice(startIndex + 1, idx),
        candidate.slice(0, closePos),
      );
      return expression.length > 0 ? { expression, nextIndex: idx + 1 } : null;
    }
  }
  if (!opener.isBareFence) {
    return null;
  }
  const streamingExpr = lines.slice(startIndex + 1).join('\n').trim();
  return streamingExpr.length > 0 ? { expression: streamingExpr, nextIndex: lines.length } : null;
}

export function isMathBlockStartAt(lines: readonly string[], startIndex: number): boolean {
  return tryParseMathBlock(lines, startIndex) !== null;
}

export function segmentSoftBreakLines(lines: readonly string[]): readonly SoftBreakSegment[] {
  const segments: SoftBreakSegment[] = [];
  let idx = 0;
  while (idx < lines.length) {
    const mathBlock = tryParseMathBlock(lines, idx);
    if (mathBlock !== null) {
      segments.push({ kind: 'display-math', expression: mathBlock.expression });
      idx = mathBlock.nextIndex;
      continue;
    }
    segments.push({ kind: 'line', text: lines[idx] ?? '' });
    idx += 1;
  }
  return segments;
}

function advanceCodeTicks(text: string, index: number): number {
  let ticks = 1;
  while (text[index + ticks] === '`') {
    ticks += 1;
  }
  const fence = '`'.repeat(ticks);
  const closeIdx = text.indexOf(fence, index + ticks);
  return closeIdx !== -1 ? closeIdx + ticks : index + ticks;
}

function collectInlineMathRanges(
  text: string,
): readonly { readonly start: number; readonly end: number }[] {
  const ranges: { readonly start: number; readonly end: number }[] = [];
  let idx = 0;
  while (idx < text.length) {
    const ch = text[idx];
    if (ch === '`') {
      idx = advanceCodeTicks(text, idx);
      continue;
    }
    const math = tryParseInlineMath(text, idx);
    if (math !== null) {
      ranges.push({ start: idx, end: math.end });
      idx = math.end;
      continue;
    }
    idx += ch === '\\' ? 2 : 1;
  }
  return ranges;
}

export function protectInlineMathSpans(
  text: string,
  transformPlain: (segment: string) => string,
): string {
  const ranges = collectInlineMathRanges(text);
  if (ranges.length === 0) {
    return transformPlain(text);
  }
  const chunks: string[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start > cursor) {
      chunks.push(transformPlain(text.slice(cursor, range.start)));
    }
    chunks.push(text.slice(range.start, range.end));
    cursor = range.end;
  }
  if (cursor < text.length) {
    chunks.push(transformPlain(text.slice(cursor)));
  }
  return chunks.join('');
}

export function collapseMultiLineMathForExcerpt(text: string): string {
  const lines = text.split('\n');
  const out: string[] = [];
  let idx = 0;
  while (idx < lines.length) {
    const mathBlock = tryParseMathBlock(lines, idx);
    if (mathBlock !== null) {
      const compactExpr = mathBlock.expression.replace(/\s+/g, ' ').trim();
      out.push(`$$${compactExpr}$$`);
      idx = mathBlock.nextIndex;
      continue;
    }
    out.push(lines[idx] ?? '');
    idx += 1;
  }
  return out.join('\n');
}

function findSafeWordBreakOutsideMath(
  text: string,
  maxCut: number,
  ranges: readonly { readonly start: number; readonly end: number }[],
): number {
  for (let pos = maxCut - 1; pos >= 0; pos -= 1) {
    const ch = text[pos];
    if (ch !== ' ' && ch !== '\n') {
      continue;
    }
    const insideMath = ranges.some((r) => pos > r.start && pos < r.end);
    if (!insideMath) {
      return pos;
    }
  }
  return -1;
}

export function truncatePreservingInlineMath(text: string, targetChars: number): string {
  if (text.length <= targetChars) {
    return text;
  }
  const ranges = collectInlineMathRanges(text);
  const straddled = ranges.find((r) => r.start < targetChars && r.end > targetChars);
  if (straddled !== undefined) {
    const adjustedCut = straddled.end <= targetChars + 48 ? straddled.end : straddled.start;
    const prefix = text.slice(0, adjustedCut).trim();
    return prefix.length > 0 ? `${prefix}…` : `${text.slice(0, straddled.end).trim()}…`;
  }
  const safeBreak = findSafeWordBreakOutsideMath(text, targetChars, ranges);
  const cut = safeBreak > targetChars * 0.65 ? safeBreak : targetChars;
  return `${text.slice(0, cut).trim()}…`;
}
