import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkdownContent } from '../common/MarkdownContent';
import { ArchiveBookIcon, ChevronRightIcon } from '../icons/MonolineIcons';

interface EmbeddedDocumentSection {
  readonly fileName: string;
  readonly body: string;
}

const EMBEDDED_DOC_HEADING_RE = /^### 첨부 문서:\s*`([^`\n]+)`\s*$/gm;

/**
 * Splits a user message created with attached `.md`/text files into lead prompt + structured
 * collapsible attached-document sections so long attached specs stay clean and readable.
 */
function splitEmbeddedDocumentSections(content: string): {
  readonly leadText: string;
  readonly documents: readonly EmbeddedDocumentSection[];
} {
  const matcher = new RegExp(EMBEDDED_DOC_HEADING_RE.source, 'gm');
  const matches: { readonly fileName: string; readonly start: number; readonly headerEnd: number }[] =
    [];
  let execResult = matcher.exec(content);
  while (execResult !== null) {
    const fileName = execResult[1]?.trim() ?? '';
    if (fileName.length > 0) {
      matches.push({
        fileName,
        start: execResult.index,
        headerEnd: execResult.index + execResult[0].length,
      });
    }
    execResult = matcher.exec(content);
  }
  if (matches.length === 0) {
    return { leadText: content, documents: [] };
  }
  const firstMatch = matches[0];
  const leadText = firstMatch !== undefined ? content.slice(0, firstMatch.start).trim() : content;
  const documents = matches.map((entry, idx): EmbeddedDocumentSection => {
    const nextStart = matches[idx + 1]?.start ?? content.length;
    return {
      fileName: entry.fileName,
      body: content.slice(entry.headerEnd, nextStart).trim(),
    };
  });
  return { leadText, documents };
}

/**
 * Renders chat message content with full GFM Markdown support (`MarkdownContent`), plus sleek
 * collapsible Markdown document cards when attached `.md`/text files are embedded.
 */
export function ChatMessageBody({
  content,
  className,
}: {
  readonly content: string;
  readonly className?: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { leadText, documents } = splitEmbeddedDocumentSections(content);
  if (documents.length === 0) {
    return <MarkdownContent text={content} className={className} />;
  }

  return (
    <div className="space-y-2.5">
      {leadText.length > 0 ? <MarkdownContent text={leadText} className={className} /> : null}
      <div className="space-y-2">
        {documents.map((doc, idx) => (
          <details
            key={`${doc.fileName}-${String(idx)}`}
            open={documents.length === 1 && doc.body.length <= 4000}
            data-testid="chat-attached-document-card"
            className="group rounded-xl border border-[var(--card-border)] bg-[var(--card)]/90 px-3 py-2"
          >
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-[var(--foreground)] select-none">
              <ChevronRightIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)] transition-transform duration-150 group-open:rotate-90" />
              <ArchiveBookIcon className="size-3.5 shrink-0 text-[var(--link)]" />
              <span className="truncate font-mono">{doc.fileName}</span>
              <span className="ml-auto shrink-0 text-[11px] font-normal text-[var(--muted-foreground)]">
                {t('chat.attachedDocument')}
              </span>
            </summary>
            <div className="mt-2 border-t border-[var(--card-border)] pt-2">
              <MarkdownContent text={doc.body} />
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
