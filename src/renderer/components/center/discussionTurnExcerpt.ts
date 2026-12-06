import {
  collapseMultiLineMathForExcerpt,
  protectInlineMathSpans,
  truncatePreservingInlineMath,
} from '../common/markdownMathParser';

const EXCERPT_CHAR_THRESHOLD = 400;
const EXCERPT_TARGET_CHARS = 360;
const DISCUSSION_JSON_FENCE_RE = /```heterarchy-discussion-json[\s\S]*?```/gi;
const CLI_DIRECTIVE_LINE_RE = /^::[a-z0-9_-]+\{[^\n]*\}\s*$/gim;
/** Engine control markers (`[DEBATE_STATUS: ...]`, `[CONSENSUS_OUTCOME: ...]`, `[FACT_CHECK_NEEDED: ...]`, `[CALL_SEATS: ...]`) including full-width punctuation, CRLF, and case-insensitive tags. */
const CONTROL_MARKER_LINE_RE =
  /^[ \t]*[[\uFF3B](?:[A-Z][A-Z_]*_STATUS|CONSENSUS_OUTCOME|FACT_CHECK_NEEDED|CALL_SEATS)[ \t]*[:\uFF1A][^\r\n\]\uFF3D]+[\]\uFF3D][ \t\r]*$/gim;
const LEADING_BLOCK_MARKER_RE = /^(?:#{1,6}\s+|>\s*|[-*+]\s+)/;
const HORIZONTAL_RULE_LINE_RE = /^\s*(?:[-*_]\s*){3,}$/;
const LEADING_MARKDOWN_PREFIX_RE = /^(?:#{1,6}\s+|>\s+|[-*+]\s+|\d+\.\s+)+/;

export function cleanTurnBodyText(rawText: string): string {
  return rawText
    .replace(DISCUSSION_JSON_FENCE_RE, '')
    .replace(CLI_DIRECTIVE_LINE_RE, '')
    .replace(CONTROL_MARKER_LINE_RE, '')
    .replace(/(?:\r?\n){3,}/g, '\n\n')
    .trim();
}

function stripPlainMarkdownSegment(segment: string): string {
  return segment
    .replace(/!?\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|~~)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])[*_](\S(?:.*?\S)?)[*_](?=[\s).,!?:;]|$)/g, '$1$2')
    .replace(/[ \t]+/g, ' ');
}

/** Removes inline Markdown markers while keeping identifiers like `SCHEMA_VERSION` and math spans intact. */
export function stripInlineMarkdown(text: string): string {
  return protectInlineMathSpans(text, stripPlainMarkdownSegment).trim();
}

function stripMarkdownSyntaxForPlainLine(text: string): string {
  return stripInlineMarkdown(text.replace(LEADING_MARKDOWN_PREFIX_RE, '')).replace(/\s+/g, ' ');
}

function toPlainExcerptLine(line: string): string {
  const trimmed = line.trim();
  const bullet = /^[-*+]\s+/.test(trimmed) ? '• ' : '';
  return `${bullet}${stripInlineMarkdown(trimmed.replace(LEADING_BLOCK_MARKER_RE, ''))}`;
}

function findFirstMarkdownHeading(lines: readonly string[]): string | null {
  for (const line of lines) {
    const headingMatch = /^#{1,3}\s+(.+)$/.exec(line);
    if (headingMatch?.[1] !== undefined) {
      return stripMarkdownSyntaxForPlainLine(headingMatch[1]);
    }
  }
  return null;
}

export function extractHeadlineFromCleanText(cleanText: string, fallbackLabel: string): string {
  const lines = cleanText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const heading = findFirstMarkdownHeading(lines);
  if (heading !== null) {
    return heading;
  }
  const firstProse = lines.find((line) => !line.startsWith('|') && !line.startsWith('```')) ?? '';
  const plain = stripMarkdownSyntaxForPlainLine(firstProse);
  if (plain.length === 0) {
    return fallbackLabel;
  }
  const sentence = plain.split(/[.!?]\s+/)[0] ?? plain;
  return sentence.length > 56 ? `${sentence.slice(0, 56).trim()}…` : sentence;
}

export function extractQuotedContextLine(cleanText: string): string | null {
  const quoteMatch = /^>\s*(.+)$/m.exec(cleanText);
  if (quoteMatch?.[1] !== undefined) {
    const cleaned = stripMarkdownSyntaxForPlainLine(quoteMatch[1]);
    return cleaned.length > 0 ? cleaned.slice(0, 110) : null;
  }
  return null;
}

function isProseParagraphBlock(block: string): boolean {
  return (
    block.length > 0 &&
    !block.startsWith('#') &&
    !block.startsWith('|') &&
    !block.startsWith('```')
  );
}

export function buildExcerptText(cleanText: string): {
  readonly excerpt: string;
  readonly isTruncated: boolean;
} {
  if (cleanText.length <= EXCERPT_CHAR_THRESHOLD) {
    return { excerpt: cleanText, isTruncated: false };
  }
  const normalizedMath = collapseMultiLineMathForExcerpt(cleanText);
  const paragraphs = normalizedMath
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(isProseParagraphBlock);
  const candidate = paragraphs.length > 0 ? paragraphs.join('\n') : normalizedMath;
  const plain = candidate
    .split('\n')
    .filter((line) => !HORIZONTAL_RULE_LINE_RE.test(line))
    .map(toPlainExcerptLine)
    .filter((line) => line.length > 0)
    .join('\n');
  if (plain.length <= EXCERPT_TARGET_CHARS) {
    return { excerpt: plain, isTruncated: true };
  }
  return {
    excerpt: truncatePreservingInlineMath(plain, EXCERPT_TARGET_CHARS),
    isTruncated: true,
  };
}
