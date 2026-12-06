import katex from 'katex';
import type { ReactElement } from 'react';

function renderKatexHtml(expression: string, displayMode: boolean): string | null {
  const trimmed = expression.trim();
  if (trimmed.length === 0) {
    return null;
  }
  try {
    return katex.renderToString(trimmed, {
      displayMode,
      throwOnError: true,
      trust: false,
      strict: 'ignore',
      output: 'htmlAndMathml',
    });
  } catch {
    return null;
  }
}

export function MarkdownInlineMath({
  expression,
}: {
  readonly expression: string;
}): ReactElement {
  const html = renderKatexHtml(expression, false);
  if (html === null) {
    return (
      <code
        data-testid="markdown-inline-math-fallback"
        className="px-1 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] font-mono text-xs text-[var(--muted-foreground)]"
      >
        {expression}
      </code>
    );
  }
  return (
    <span
      data-testid="markdown-inline-math"
      className="markdown-math-inline"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function MarkdownDisplayMath({
  expression,
  showTailCaret = false,
}: {
  readonly expression: string;
  readonly showTailCaret?: boolean | undefined;
}): ReactElement {
  const html = renderKatexHtml(expression, true);
  if (html === null) {
    return (
      <span
        data-testid="markdown-display-math-fallback"
        className="codex-scroll block overflow-x-auto my-2 px-3.5 py-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] font-mono text-xs leading-relaxed text-[var(--muted-foreground)]"
      >
        {expression}
        {showTailCaret ? <span aria-hidden="true" className="stream-tail-caret" /> : null}
      </span>
    );
  }
  return (
    <span
      data-testid="markdown-display-math"
      className="markdown-math-display codex-scroll block overflow-x-auto my-2 py-1"
    >
      <span dangerouslySetInnerHTML={{ __html: html }} />
      {showTailCaret ? <span aria-hidden="true" className="stream-tail-caret" /> : null}
    </span>
  );
}
