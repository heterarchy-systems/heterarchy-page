import { useState, type ReactElement } from 'react';
import {
  ImageLightboxModal,
  type LightboxImageTarget,
} from './ImageLightboxModal';
import { MarkdownDisplayMath } from './MarkdownMath';
import {
  renderInlineMarkdown,
  renderLinesWithSoftBreaks,
  type OpenImageHandler,
} from './markdownInlineRenderer';
import { isMathCodeFenceLanguage } from './markdownMathParser';
import {
  parseMarkdownBlocks,
  type MarkdownBlock,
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
  isStreamingMockupCandidate,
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

interface MarkdownSizeScale {
  readonly root: string;
  readonly h2: string;
  readonly h3: string;
}

const MARKDOWN_SIZE_CLASSES: Readonly<Record<MarkdownContentSize, MarkdownSizeScale>> = {
  caption: { root: 'space-y-1.5 text-xs leading-relaxed', h2: 'text-sm', h3: 'text-xs' },
  compact: { root: 'space-y-2.5 text-sm leading-relaxed', h2: 'text-base', h3: 'text-sm' },
  feed: { root: 'space-y-3 text-sm leading-7', h2: 'text-base', h3: 'text-sm' },
  reading: { root: 'space-y-4 text-base leading-8', h2: 'text-lg', h3: 'text-base' },
};

function TailCaret({ visible }: { readonly visible: boolean }): ReactElement | null {
  return visible ? <span aria-hidden="true" className="stream-tail-caret" /> : null;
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
              <TailCaret visible={caretInSelf} />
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

function isMockupBlockCandidate(language: string, code: string, isLastBlock: boolean): boolean {
  if (isLastBlock) {
    return isStreamingMockupCandidate(language, code);
  }
  return isExplicitMockupFenceLanguage(language) || isMockupCodeBlock(language, code);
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
  if (isMathCodeFenceLanguage(language)) {
    return <MarkdownDisplayMath expression={code} showTailCaret={isLastBlock} />;
  }
  if (isMockupBlockCandidate(language, code, isLastBlock)) {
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
        <div className="px-3.5 py-1.5 border-b border-[var(--card-border)] font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
          {language}
        </div>
      ) : null}
      <pre className="codex-scroll overflow-x-auto px-3.5 py-3 font-mono text-xs leading-relaxed text-[var(--foreground)]">
        <code>
          {code}
          <TailCaret visible={isLastBlock} />
        </code>
      </pre>
    </div>
  );
}

function MarkdownHeadingBlock({
  level,
  content,
  blockKey,
  isLastBlock,
  sizeClasses,
  onOpenImage,
}: {
  readonly level: 1 | 2 | 3 | 4 | 5 | 6;
  readonly content: string;
  readonly blockKey: string;
  readonly isLastBlock: boolean;
  readonly sizeClasses: MarkdownSizeScale;
  readonly onOpenImage: OpenImageHandler;
}): ReactElement {
  const inner = (
    <>
      {renderInlineMarkdown(content, blockKey, onOpenImage)}
      <TailCaret visible={isLastBlock} />
    </>
  );
  if (level <= 2) {
    return (
      <h3
        className={`pt-2 first:pt-0 ${sizeClasses.h2} font-bold tracking-tight text-[var(--foreground)]`}
      >
        {inner}
      </h3>
    );
  }
  if (level === 3) {
    return (
      <h4
        className={`pt-1.5 first:pt-0 ${sizeClasses.h3} font-bold tracking-tight text-[var(--foreground)]`}
      >
        {inner}
      </h4>
    );
  }
  return (
    <h5 className="pt-1 first:pt-0 text-xs font-semibold tracking-tight text-[var(--foreground)]">
      {inner}
    </h5>
  );
}

function MarkdownTableBlock({
  headers,
  alignments,
  rows,
  blockKey,
  onOpenImage,
}: {
  readonly headers: readonly string[];
  readonly alignments: readonly TableAlignment[];
  readonly rows: readonly (readonly string[])[];
  readonly blockKey: string;
  readonly onOpenImage: OpenImageHandler;
}): ReactElement {
  return (
    <div className="codex-scroll overflow-x-auto rounded-xl border border-[var(--card-border)]">
      <table className="w-full border-collapse text-xs leading-relaxed">
        <thead>
          <tr className="border-b border-[var(--card-border)] bg-[var(--sidebar)]">
            {headers.map((headerCell, colIdx) => (
              <th
                key={`${blockKey}-th-${String(colIdx)}`}
                className={`px-3 py-2 font-semibold text-[var(--foreground)] ${tableCellAlignClass(alignments[colIdx])}`}
              >
                {renderInlineMarkdown(
                  headerCell,
                  `${blockKey}-th-${String(colIdx)}`,
                  onOpenImage,
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--card-border)]">
          {rows.map((row, rowIdx) => (
            <tr key={`${blockKey}-tr-${String(rowIdx)}`} className="align-top">
              {row.map((cell, colIdx) => (
                <td
                  key={`${blockKey}-td-${String(rowIdx)}-${String(colIdx)}`}
                  className={`px-3 py-2 break-words text-[var(--foreground)] ${tableCellAlignClass(alignments[colIdx])}`}
                >
                  {renderInlineMarkdown(
                    cell,
                    `${blockKey}-td-${String(rowIdx)}-${String(colIdx)}`,
                    onOpenImage,
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MarkdownBlockView({
  block,
  blockKey,
  isLastBlock,
  sizeClasses,
  onOpenImage,
}: {
  readonly block: MarkdownBlock;
  readonly blockKey: string;
  readonly isLastBlock: boolean;
  readonly sizeClasses: MarkdownSizeScale;
  readonly onOpenImage: OpenImageHandler;
}): ReactElement {
  switch (block.kind) {
    case 'heading':
      return (
        <MarkdownHeadingBlock
          level={block.level}
          content={block.content}
          blockKey={blockKey}
          isLastBlock={isLastBlock}
          sizeClasses={sizeClasses}
          onOpenImage={onOpenImage}
        />
      );
    case 'hr':
      return <hr className="my-3 border-0 border-t border-[var(--card-border)]" />;
    case 'code':
      return (
        <MarkdownCodeBlock
          language={block.language}
          code={block.code}
          isLastBlock={isLastBlock}
        />
      );
    case 'math':
      return <MarkdownDisplayMath expression={block.expression} showTailCaret={isLastBlock} />;
    case 'table':
      return (
        <MarkdownTableBlock
          headers={block.headers}
          alignments={block.alignments}
          rows={block.rows}
          blockKey={blockKey}
          onOpenImage={onOpenImage}
        />
      );
    case 'blockquote':
      return (
        <blockquote className="pl-3.5 border-l-2 border-[var(--border)] text-[var(--muted-foreground)]">
          {renderLinesWithSoftBreaks(block.lines, blockKey, onOpenImage)}
          <TailCaret visible={isLastBlock} />
        </blockquote>
      );
    case 'list':
      return renderMarkdownList(
        block.ordered,
        block.start,
        block.items,
        blockKey,
        isLastBlock,
        onOpenImage,
      );
    default:
      return (
        <p className="break-words text-[var(--foreground)]">
          {renderLinesWithSoftBreaks(block.lines, blockKey, onOpenImage)}
          <TailCaret visible={isLastBlock} />
        </p>
      );
  }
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
        <TailCaret visible />
      </div>
    ) : null;
  }

  return (
    <div
      data-testid="markdown-content"
      className={`${sizeClasses.root} text-[var(--foreground)] select-text ${className ?? ''}`.trim()}
    >
      {blocks.map((block, idx) => {
        const blockKey = `md-blk-${String(idx)}`;
        const isLastBlock = showTailCaret && idx === blocks.length - 1;
        return (
          <MarkdownBlockView
            key={blockKey}
            block={block}
            blockKey={blockKey}
            isLastBlock={isLastBlock}
            sizeClasses={sizeClasses}
            onOpenImage={setLightboxImage}
          />
        );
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
