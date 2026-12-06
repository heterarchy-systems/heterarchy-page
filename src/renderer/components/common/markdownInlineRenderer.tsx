import { Fragment, type ReactElement, type ReactNode } from 'react';
import {
  MarkdownInlineImage,
  type LightboxImageTarget,
} from './ImageLightboxModal';
import { MarkdownDisplayMath, MarkdownInlineMath } from './MarkdownMath';
import {
  cleanInlineDirectives,
  findDoubleStarClose,
  findMatchingCodeTick,
  findSingleStarClose,
  tryParseMarkdownImage,
  tryParseMarkdownLink,
} from './markdownInlineParser';
import {
  segmentSoftBreakLines,
  tryParseInlineMath,
} from './markdownMathParser';

export type OpenImageHandler = (target: LightboxImageTarget) => void;

interface InlineTokenMatch {
  readonly node: ReactNode;
  readonly end: number;
}

const ESCAPABLE_MARKDOWN_CHARS = '\\`*_{}[]()#+-.!|~$';

function decodeReadablePath(rawHref: string): string {
  const withoutScheme = rawHref.startsWith('file://') ? rawHref.slice('file://'.length) : rawHref;
  try {
    return decodeURIComponent(withoutScheme);
  } catch {
    return withoutScheme;
  }
}

function isLocalFileHref(trimmedHref: string): boolean {
  return (
    trimmedHref.startsWith('file://') ||
    trimmedHref.startsWith('/') ||
    trimmedHref.startsWith('./') ||
    trimmedHref.startsWith('../')
  );
}

function renderLocalFileReference(
  label: string,
  trimmedHref: string,
  keyPrefix: string,
  onOpenImage?: OpenImageHandler,
): ReactElement {
  const readablePath = decodeReadablePath(trimmedHref);
  const hashMatch = /#(L\d+(?:-L?\d+)?)$/i.exec(trimmedHref);
  const lineAnchor = hashMatch?.[1];
  const showAnchorHint =
    lineAnchor !== undefined && !label.toLowerCase().includes(lineAnchor.toLowerCase());
  return (
    <span
      key={keyPrefix}
      title={readablePath}
      data-testid="markdown-file-reference"
      className="inline-flex items-baseline gap-1 px-1.5 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] font-mono text-xs text-[var(--link)]"
    >
      <span>{renderInlineMarkdown(label, `${keyPrefix}-lbl`, onOpenImage)}</span>
      {showAnchorHint ? (
        <span className="text-[11px] text-[var(--muted-foreground)]">#{lineAnchor}</span>
      ) : null}
    </span>
  );
}

function renderLinkNode(
  label: string,
  rawHref: string,
  keyPrefix: string,
  onOpenImage?: OpenImageHandler,
): ReactNode {
  const trimmedHref = rawHref.trim();
  if (isLocalFileHref(trimmedHref)) {
    return renderLocalFileReference(label, trimmedHref, keyPrefix, onOpenImage);
  }

  try {
    const parsedUrl = new URL(trimmedHref);
    if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
      return (
        <a
          key={keyPrefix}
          href={parsedUrl.href}
          target="_blank"
          rel="noreferrer noopener"
          title={parsedUrl.href}
          className="font-medium text-[var(--link)] underline decoration-[var(--link)]/40 underline-offset-2 transition-colors duration-150 hover:decoration-[var(--link)]"
        >
          {renderInlineMarkdown(label, `${keyPrefix}-lbl`, onOpenImage)}
        </a>
      );
    }
  } catch {
    // Non-URL or unsupported scheme falls through to safe plain text
  }

  return <span key={keyPrefix}>{renderInlineMarkdown(label, `${keyPrefix}-txt`, onOpenImage)}</span>;
}

function tryMatchInlineImageOrLink(
  src: string,
  index: number,
  keyPrefix: string,
  tokenSeq: number,
  onOpenImage?: OpenImageHandler,
): InlineTokenMatch | null {
  const image = tryParseMarkdownImage(src, index);
  if (image !== null) {
    return {
      node: (
        <MarkdownInlineImage
          key={`${keyPrefix}-img-${String(tokenSeq)}`}
          alt={image.alt}
          rawSrc={image.src}
          onOpenImage={onOpenImage}
        />
      ),
      end: image.end,
    };
  }
  if (src[index] === '[') {
    const link = tryParseMarkdownLink(src, index);
    if (link !== null) {
      return {
        node: renderLinkNode(
          link.label,
          link.href,
          `${keyPrefix}-lnk-${String(tokenSeq)}`,
          onOpenImage,
        ),
        end: link.end,
      };
    }
  }
  return null;
}

function tryMatchInlineCodeSpan(
  src: string,
  index: number,
  keyPrefix: string,
  tokenSeq: number,
): InlineTokenMatch | null {
  if (src[index] !== '`') {
    return null;
  }
  let ticks = 1;
  while (src[index + ticks] === '`') {
    ticks += 1;
  }
  const closeIdx = findMatchingCodeTick(src, index + ticks, ticks);
  if (closeIdx === -1) {
    return { node: '`'.repeat(ticks), end: index + ticks };
  }
  const rawCode = src.slice(index + ticks, closeIdx);
  const normalizedCode =
    rawCode.length >= 2 && rawCode.startsWith(' ') && rawCode.endsWith(' ')
      ? rawCode.slice(1, -1)
      : rawCode;
  return {
    node: (
      <code
        key={`${keyPrefix}-code-${String(tokenSeq)}`}
        className="px-1.5 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] font-mono text-xs text-[var(--foreground)]"
      >
        {normalizedCode}
      </code>
    ),
    end: closeIdx + ticks,
  };
}

function tryMatchInlineMathNode(
  src: string,
  index: number,
  keyPrefix: string,
  tokenSeq: number,
): InlineTokenMatch | null {
  const math = tryParseInlineMath(src, index);
  if (math === null) {
    return null;
  }
  const key = `${keyPrefix}-math-${String(tokenSeq)}`;
  return {
    node: math.displayMode ? (
      <MarkdownDisplayMath key={key} expression={math.expression} />
    ) : (
      <MarkdownInlineMath key={key} expression={math.expression} />
    ),
    end: math.end,
  };
}

function tryMatchBoldEmphasis(
  src: string,
  index: number,
  keyPrefix: string,
  tokenSeq: number,
  onOpenImage?: OpenImageHandler,
): InlineTokenMatch | null {
  if (src[index] !== '*' || src[index + 1] !== '*') {
    return null;
  }
  const closeMatch = findDoubleStarClose(src, index + 2);
  if (closeMatch === null) {
    return null;
  }
  const inner = src.slice(index + 2, closeMatch.innerEnd);
  const key = `${keyPrefix}-b-${String(tokenSeq)}`;
  return {
    node: (
      <strong key={key} className="font-semibold text-[var(--foreground)]">
        {renderInlineMarkdown(inner, key, onOpenImage)}
      </strong>
    ),
    end: closeMatch.afterClose,
  };
}

function tryMatchStrikeEmphasis(
  src: string,
  index: number,
  keyPrefix: string,
  tokenSeq: number,
  onOpenImage?: OpenImageHandler,
): InlineTokenMatch | null {
  if (src[index] !== '~' || src[index + 1] !== '~') {
    return null;
  }
  const strikeClose = src.indexOf('~~', index + 2);
  if (strikeClose <= index + 2) {
    return null;
  }
  const inner = src.slice(index + 2, strikeClose);
  const key = `${keyPrefix}-del-${String(tokenSeq)}`;
  return {
    node: (
      <del key={key} className="text-[var(--muted-foreground)] line-through">
        {renderInlineMarkdown(inner, key, onOpenImage)}
      </del>
    ),
    end: strikeClose + 2,
  };
}

function tryMatchItalicEmphasis(
  src: string,
  index: number,
  keyPrefix: string,
  tokenSeq: number,
  onOpenImage?: OpenImageHandler,
): InlineTokenMatch | null {
  const nextChar = src[index + 1];
  if (src[index] !== '*' || nextChar === undefined || /\s/.test(nextChar)) {
    return null;
  }
  const closeIdx = findSingleStarClose(src, index + 1);
  if (closeIdx === -1) {
    return null;
  }
  const inner = src.slice(index + 1, closeIdx);
  const key = `${keyPrefix}-em-${String(tokenSeq)}`;
  return {
    node: (
      <em key={key} className="italic">
        {renderInlineMarkdown(inner, key, onOpenImage)}
      </em>
    ),
    end: closeIdx + 1,
  };
}

function tryMatchInlineEmphasis(
  src: string,
  index: number,
  keyPrefix: string,
  tokenSeq: number,
  onOpenImage?: OpenImageHandler,
): InlineTokenMatch | null {
  const bold = tryMatchBoldEmphasis(src, index, keyPrefix, tokenSeq, onOpenImage);
  if (bold !== null) {
    return bold;
  }
  const strike = tryMatchStrikeEmphasis(src, index, keyPrefix, tokenSeq, onOpenImage);
  if (strike !== null) {
    return strike;
  }
  return tryMatchItalicEmphasis(src, index, keyPrefix, tokenSeq, onOpenImage);
}

function tryMatchProtectedInlineToken(
  src: string,
  index: number,
  keyPrefix: string,
  tokenSeq: number,
): InlineTokenMatch | null {
  const code = tryMatchInlineCodeSpan(src, index, keyPrefix, tokenSeq);
  if (code !== null) {
    return code;
  }
  return tryMatchInlineMathNode(src, index, keyPrefix, tokenSeq);
}

function tryMatchRichInlineToken(
  src: string,
  index: number,
  keyPrefix: string,
  tokenSeq: number,
  onOpenImage?: OpenImageHandler,
): InlineTokenMatch | null {
  const media = tryMatchInlineImageOrLink(src, index, keyPrefix, tokenSeq, onOpenImage);
  if (media !== null) {
    return media;
  }
  return tryMatchInlineEmphasis(src, index, keyPrefix, tokenSeq, onOpenImage);
}

function isEscapableMarkdownPair(src: string, index: number): boolean {
  if (src[index] !== '\\' || index + 1 >= src.length) {
    return false;
  }
  const nextChar = src[index + 1];
  return nextChar !== undefined && ESCAPABLE_MARKDOWN_CHARS.includes(nextChar);
}

export function renderInlineMarkdown(
  rawInput: string,
  keyPrefix: string,
  onOpenImage?: OpenImageHandler,
): ReactNode[] {
  const src = cleanInlineDirectives(rawInput);
  const nodes: ReactNode[] = [];
  let plainBuffer = '';
  let i = 0;
  let tokenSeq = 0;

  const flushPlain = (): void => {
    if (plainBuffer.length > 0) {
      nodes.push(plainBuffer);
      plainBuffer = '';
    }
  };

  while (i < src.length) {
    const protectedMatch = tryMatchProtectedInlineToken(src, i, keyPrefix, tokenSeq + 1);
    if (protectedMatch !== null) {
      flushPlain();
      tokenSeq += 1;
      nodes.push(protectedMatch.node);
      i = protectedMatch.end;
      continue;
    }

    if (isEscapableMarkdownPair(src, i)) {
      plainBuffer += src.charAt(i + 1);
      i += 2;
      continue;
    }

    const richMatch = tryMatchRichInlineToken(src, i, keyPrefix, tokenSeq + 1, onOpenImage);
    if (richMatch !== null) {
      flushPlain();
      tokenSeq += 1;
      nodes.push(richMatch.node);
      i = richMatch.end;
      continue;
    }

    plainBuffer += src.charAt(i);
    i += 1;
  }

  flushPlain();
  return nodes;
}

export function renderLinesWithSoftBreaks(
  lines: readonly string[],
  keyPrefix: string,
  onOpenImage?: OpenImageHandler,
): ReactNode {
  const segments = segmentSoftBreakLines(lines);
  return segments.map((segment, idx) => {
    const segKey = `${keyPrefix}-ln-${String(idx)}`;
    if (segment.kind === 'display-math') {
      return <MarkdownDisplayMath key={segKey} expression={segment.expression} />;
    }
    const prevIsLine = idx > 0 && segments[idx - 1]?.kind === 'line';
    return (
      <Fragment key={segKey}>
        {prevIsLine ? <br /> : null}
        {renderInlineMarkdown(segment.text, segKey, onOpenImage)}
      </Fragment>
    );
  });
}
