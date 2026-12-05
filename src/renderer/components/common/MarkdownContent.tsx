import { Fragment, useState, type ReactElement, type ReactNode } from 'react';
import {
  ImageLightboxModal,
  MarkdownInlineImage,
  type LightboxImageTarget,
} from './ImageLightboxModal';
import {
  cleanInlineDirectives,
  findDoubleStarClose,
  findMatchingCodeTick,
  findSingleStarClose,
  parseMarkdownBlocks,
  tryParseMarkdownImage,
  tryParseMarkdownLink,
  type MarkdownListItem,
  type TableAlignment,
} from './markdownParser';
import {
  UiMockupPreviewCard,
  UiMockupStreamingPlaceholder,
} from './UiMockupPreviewCard';
import {
  isExplicitMockupFenceLanguage,
  isMockupCodeBlock,
} from './uiMockupUtils';

/**
 * Reading density: `caption` for small summary cards, `compact` for chat/inspector panes,
 * `feed` for discussion excerpts, `reading` for the long-form full-turn reader.
 */
export type MarkdownContentSize = 'caption' | 'compact' | 'feed' | 'reading';

export interface MarkdownContentProps {
  readonly text: string;
  readonly className?: string | undefined;
  readonly showTailCaret?: boolean | undefined;
  readonly size?: MarkdownContentSize | undefined;
}

const MARKDOWN_SIZE_CLASSES: Readonly<
  Record<MarkdownContentSize, { readonly root: string; readonly h2: string; readonly h3: string }>
> = {
  caption: { root: 'space-y-1.5 text-xs leading-relaxed', h2: 'text-sm', h3: 'text-xs' },
  compact: { root: 'space-y-2.5 text-sm leading-relaxed', h2: 'text-base', h3: 'text-sm' },
  feed: { root: 'space-y-3 text-sm leading-7', h2: 'text-base', h3: 'text-sm' },
  reading: { root: 'space-y-4 text-base leading-8', h2: 'text-lg', h3: 'text-base' },
};

function decodeReadablePath(rawHref: string): string {
  const withoutScheme = rawHref.startsWith('file://') ? rawHref.slice('file://'.length) : rawHref;
  try {
    return decodeURIComponent(withoutScheme);
  } catch {
    return withoutScheme;
  }
}

type OpenImageHandler = (target: LightboxImageTarget) => void;

function renderLinkNode(
  label: string,
  rawHref: string,
  keyPrefix: string,
  onOpenImage?: OpenImageHandler,
): ReactNode {
  const trimmedHref = rawHref.trim();
  const isLocalFile =
    trimmedHref.startsWith('file://') ||
    trimmedHref.startsWith('/') ||
    trimmedHref.startsWith('./') ||
    trimmedHref.startsWith('../');

  if (isLocalFile) {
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
        className="inline-flex items-baseline gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 font-mono text-xs text-[var(--link)]"
      >
        <span>{renderInlineMarkdown(label, `${keyPrefix}-lbl`, onOpenImage)}</span>
        {showAnchorHint ? (
          <span className="text-[11px] text-[var(--muted-foreground)]">#{lineAnchor}</span>
        ) : null}
      </span>
    );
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
): { readonly node: ReactNode; readonly end: number } | null {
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

function renderInlineMarkdown(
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
    const ch = src[i] ?? '';

    if (ch === '\\' && i + 1 < src.length) {
      const next = src[i + 1] ?? '';
      if ('\\`*_{}[]()#+-.!|~'.includes(next)) {
        plainBuffer += next;
        i += 2;
        continue;
      }
    }

    if (ch === '`') {
      let ticks = 1;
      while (src[i + ticks] === '`') {
        ticks += 1;
      }
      const closeIdx = findMatchingCodeTick(src, i + ticks, ticks);
      if (closeIdx !== -1) {
        flushPlain();
        tokenSeq += 1;
        const rawCode = src.slice(i + ticks, closeIdx);
        const normalizedCode =
          rawCode.length >= 2 && rawCode.startsWith(' ') && rawCode.endsWith(' ')
            ? rawCode.slice(1, -1)
            : rawCode;
        nodes.push(
          <code
            key={`${keyPrefix}-code-${String(tokenSeq)}`}
            className="rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-1.5 py-0.5 font-mono text-xs text-[var(--foreground)]"
          >
            {normalizedCode}
          </code>,
        );
        i = closeIdx + ticks;
        continue;
      }
      plainBuffer += '`'.repeat(ticks);
      i += ticks;
      continue;
    }

    const mediaOrLink = tryMatchInlineImageOrLink(src, i, keyPrefix, tokenSeq + 1, onOpenImage);
    if (mediaOrLink !== null) {
      flushPlain();
      tokenSeq += 1;
      nodes.push(mediaOrLink.node);
      i = mediaOrLink.end;
      continue;
    }

    if (ch === '*' && src[i + 1] === '*') {
      const closeMatch = findDoubleStarClose(src, i + 2);
      if (closeMatch !== null) {
        flushPlain();
        tokenSeq += 1;
        const inner = src.slice(i + 2, closeMatch.innerEnd);
        nodes.push(
          <strong
            key={`${keyPrefix}-b-${String(tokenSeq)}`}
            className="font-semibold text-[var(--foreground)]"
          >
            {renderInlineMarkdown(inner, `${keyPrefix}-b-${String(tokenSeq)}`, onOpenImage)}
          </strong>,
        );
        i = closeMatch.afterClose;
        continue;
      }
    }

    if (ch === '~' && src[i + 1] === '~') {
      const strikeClose = src.indexOf('~~', i + 2);
      if (strikeClose !== -1 && strikeClose > i + 2) {
        flushPlain();
        tokenSeq += 1;
        const inner = src.slice(i + 2, strikeClose);
        nodes.push(
          <del
            key={`${keyPrefix}-del-${String(tokenSeq)}`}
            className="text-[var(--muted-foreground)] line-through"
          >
            {renderInlineMarkdown(inner, `${keyPrefix}-del-${String(tokenSeq)}`, onOpenImage)}
          </del>,
        );
        i = strikeClose + 2;
        continue;
      }
    }

    if (ch === '*' && src[i + 1] !== undefined && !/\s/.test(src[i + 1] ?? '')) {
      const closeIdx = findSingleStarClose(src, i + 1);
      if (closeIdx !== -1) {
        flushPlain();
        tokenSeq += 1;
        const inner = src.slice(i + 1, closeIdx);
        nodes.push(
          <em key={`${keyPrefix}-em-${String(tokenSeq)}`} className="italic">
            {renderInlineMarkdown(inner, `${keyPrefix}-em-${String(tokenSeq)}`, onOpenImage)}
          </em>,
        );
        i = closeIdx + 1;
        continue;
      }
    }

    plainBuffer += ch;
    i += 1;
  }

  flushPlain();
  return nodes;
}

function renderLinesWithSoftBreaks(
  lines: readonly string[],
  keyPrefix: string,
  onOpenImage?: OpenImageHandler,
): ReactNode {
  return lines.map((line, idx) => (
    <Fragment key={`${keyPrefix}-ln-${String(idx)}`}>
      {idx > 0 ? <br /> : null}
      {renderInlineMarkdown(line, `${keyPrefix}-ln-${String(idx)}`, onOpenImage)}
    </Fragment>
  ));
}

function renderMarkdownList(
  ordered: boolean,
  start: number,
  items: readonly MarkdownListItem[],
  keyPrefix: string,
  appendCaret: boolean,
  onOpenImage?: OpenImageHandler,
): ReactElement {
  const ListTag = ordered ? 'ol' : 'ul';
  const listStyleClass = ordered ? 'list-decimal' : 'list-disc';

  return (
    <ListTag
      key={keyPrefix}
      start={ordered && start !== 1 ? start : undefined}
      className={`${listStyleClass} space-y-1.5 pl-5 text-[var(--foreground)] marker:text-[var(--muted-foreground)]`}
    >
      {items.map((item, idx) => {
        const isLastItem = appendCaret && idx === items.length - 1;
        const caretInSelf = isLastItem && item.children.length === 0;
        const childOrdered = item.children[0]?.ordered ?? false;
        const childStart = item.children[0]?.markerNumber ?? 1;

        return (
          <li key={`${keyPrefix}-item-${String(idx)}`} className="space-y-1 break-words">
            <div>
              {renderLinesWithSoftBreaks(
                item.lines,
                `${keyPrefix}-item-${String(idx)}`,
                onOpenImage,
              )}
              {caretInSelf ? <span aria-hidden="true" className="stream-tail-caret" /> : null}
            </div>
            {item.children.length > 0
              ? renderMarkdownList(
                  childOrdered,
                  childStart,
                  item.children,
                  `${keyPrefix}-sub-${String(idx)}`,
                  isLastItem,
                  onOpenImage,
                )
              : null}
          </li>
        );
      })}
    </ListTag>
  );
}

function tableCellAlignClass(alignment: TableAlignment | undefined): string {
  switch (alignment) {
    case 'center':
      return 'text-center';
    case 'right':
      return 'text-right';
    default:
      return 'text-left';
  }
}

function MarkdownCodeBlock({
  language,
  code,
  isLastBlock,
}: {
  readonly language: string;
  readonly code: string;
  readonly isLastBlock: boolean;
}): ReactElement {
  const isMockupCandidate =
    isExplicitMockupFenceLanguage(language) || isMockupCodeBlock(language, code);
  if (isMockupCandidate) {
    if (isLastBlock) {
      const lineCount = code.length === 0 ? 0 : code.split(/\r?\n/).length;
      return <UiMockupStreamingPlaceholder language={language} lineCount={lineCount} />;
    }
    if (isMockupCodeBlock(language, code)) {
      return <UiMockupPreviewCard code={code} language={language} />;
    }
  }
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]">
      {language.length > 0 ? (
        <div className="border-b border-[var(--card-border)] px-3.5 py-1.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
          {language}
        </div>
      ) : null}
      <pre className="codex-scroll overflow-x-auto px-3.5 py-3 font-mono text-xs leading-relaxed text-[var(--foreground)]">
        <code>
          {code}
          {isLastBlock ? <span aria-hidden="true" className="stream-tail-caret" /> : null}
        </code>
      </pre>
    </div>
  );
}

export function MarkdownContent({
  text,
  className,
  showTailCaret = false,
  size = 'compact',
}: MarkdownContentProps): ReactElement | null {
  const sizeClasses = MARKDOWN_SIZE_CLASSES[size];
  const [lightboxImage, setLightboxImage] = useState<LightboxImageTarget | null>(null);
  const blocks = parseMarkdownBlocks(text);
  if (blocks.length === 0) {
    return showTailCaret ? (
      <div className={className}>
        <span aria-hidden="true" className="stream-tail-caret" />
      </div>
    ) : null;
  }

  return (
    <div
      data-testid="markdown-content"
      className={`${sizeClasses.root} text-[var(--foreground)] select-text ${className ?? ''}`.trim()}
    >
      {blocks.map((block, idx) => {
        const key = `md-blk-${String(idx)}`;
        const isLastBlock = showTailCaret && idx === blocks.length - 1;

        switch (block.kind) {
          case 'heading': {
            const content = (
              <>
                {renderInlineMarkdown(block.content, key, setLightboxImage)}
                {isLastBlock ? <span aria-hidden="true" className="stream-tail-caret" /> : null}
              </>
            );
            if (block.level <= 2) {
              return (
                <h3
                  key={key}
                  className={`pt-2 ${sizeClasses.h2} font-bold tracking-tight text-[var(--foreground)] first:pt-0`}
                >
                  {content}
                </h3>
              );
            }
            if (block.level === 3) {
              return (
                <h4
                  key={key}
                  className={`pt-1.5 ${sizeClasses.h3} font-bold tracking-tight text-[var(--foreground)] first:pt-0`}
                >
                  {content}
                </h4>
              );
            }
            return (
              <h5
                key={key}
                className="pt-1 text-xs font-semibold tracking-tight text-[var(--foreground)] first:pt-0"
              >
                {content}
              </h5>
            );
          }

          case 'hr':
            return <hr key={key} className="my-3 border-0 border-t border-[var(--card-border)]" />;

          case 'code':
            return (
              <MarkdownCodeBlock
                key={key}
                language={block.language}
                code={block.code}
                isLastBlock={isLastBlock}
              />
            );

          case 'table':
            return (
              <div
                key={key}
                className="codex-scroll overflow-x-auto rounded-xl border border-[var(--card-border)]"
              >
                <table className="w-full border-collapse text-xs leading-relaxed">
                  <thead>
                    <tr className="border-b border-[var(--card-border)] bg-[var(--sidebar)]">
                      {block.headers.map((headerCell, colIdx) => (
                        <th
                          key={`${key}-th-${String(colIdx)}`}
                          className={`px-3 py-2 font-semibold text-[var(--foreground)] ${tableCellAlignClass(block.alignments[colIdx])}`}
                        >
                          {renderInlineMarkdown(
                            headerCell,
                            `${key}-th-${String(colIdx)}`,
                            setLightboxImage,
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--card-border)]">
                    {block.rows.map((row, rowIdx) => (
                      <tr key={`${key}-tr-${String(rowIdx)}`} className="align-top">
                        {row.map((cell, colIdx) => (
                          <td
                            key={`${key}-td-${String(rowIdx)}-${String(colIdx)}`}
                            className={`break-words px-3 py-2 text-[var(--foreground)] ${tableCellAlignClass(block.alignments[colIdx])}`}
                          >
                            {renderInlineMarkdown(
                              cell,
                              `${key}-td-${String(rowIdx)}-${String(colIdx)}`,
                              setLightboxImage,
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="border-l-2 border-[var(--border)] pl-3.5 text-[var(--muted-foreground)]"
              >
                {renderLinesWithSoftBreaks(block.lines, key, setLightboxImage)}
                {isLastBlock ? <span aria-hidden="true" className="stream-tail-caret" /> : null}
              </blockquote>
            );

          case 'list':
            return renderMarkdownList(
              block.ordered,
              block.start,
              block.items,
              key,
              isLastBlock,
              setLightboxImage,
            );

          case 'paragraph':
            return (
              <p key={key} className="break-words text-[var(--foreground)]">
                {renderLinesWithSoftBreaks(block.lines, key, setLightboxImage)}
                {isLastBlock ? <span aria-hidden="true" className="stream-tail-caret" /> : null}
              </p>
            );
        }
      })}
      <ImageLightboxModal
        image={lightboxImage}
        onClose={() => {
          setLightboxImage(null);
        }}
      />
    </div>
  );
}
