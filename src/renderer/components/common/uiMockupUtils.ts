import { parseMarkdownBlocks } from './markdownParser';
import { sanitizeMockupHtmlDocument } from './uiMockupSanitizer';

export const EXPLICIT_UI_MOCKUP_LANGUAGES = [
  'html-mockup',
  'ui-mockup',
  'mockup-html',
  'svg-mockup',
] as const;

const EXPLICIT_MOCKUP_LANGUAGE_SET: ReadonlySet<string> = new Set(EXPLICIT_UI_MOCKUP_LANGUAGES);

const VISUAL_HTML_TAG_PATTERN =
  /<(?:div|main|section|header|nav|aside|article|form|table|button|svg|body|footer|ul|ol|figure)[\s>]/i;

const FENCE_OPEN_PATTERN = /^\s{0,3}(`{3,}|~{3,})([^`~]*)$/;

export const CHAT_UI_MOCKUP_DIRECTIVE_HEADER = '[UI 시안 생성 지침]';

export const CHAT_UI_MOCKUP_PROMPT_DIRECTIVE = `${CHAT_UI_MOCKUP_DIRECTIVE_HEADER}
실제 브라우저에서 즉시 렌더링 가능한 단일 self-contained HTML5 + 인라인 <style> CSS + 인라인 <svg> UI 시안을 \`\`\`html-mockup 코드 블록으로 포함해 주세요. 외부 CDN·URL·이미지 링크와 <script> 태그는 사용하지 마세요.`;

export function formatChatPromptWithUiMockupDirective(prompt: string): string {
  const trimmed = prompt.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  if (trimmed.includes(CHAT_UI_MOCKUP_DIRECTIVE_HEADER)) {
    return trimmed;
  }
  return `${trimmed}\n\n${CHAT_UI_MOCKUP_PROMPT_DIRECTIVE}`;
}

export function normalizeFenceLanguage(language: string): string {
  const token = language.trim().split(/\s+/)[0] ?? '';
  return token.toLowerCase();
}

export function isExplicitMockupFenceLanguage(language: string): boolean {
  return EXPLICIT_MOCKUP_LANGUAGE_SET.has(normalizeFenceLanguage(language));
}

export function isMockupCodeBlock(language: string, code: string): boolean {
  const trimmed = code.trim();
  if (trimmed.length === 0) {
    return false;
  }
  const normalized = normalizeFenceLanguage(language);
  if (EXPLICIT_MOCKUP_LANGUAGE_SET.has(normalized)) {
    return true;
  }
  if (normalized === 'svg') {
    return /<svg[\s>]/i.test(trimmed) && /<\/svg>/i.test(trimmed);
  }
  if (normalized === 'html') {
    const hasDocumentOrStyle = /<!doctype\s+html/i.test(trimmed) || /<style[\s>]/i.test(trimmed);
    return hasDocumentOrStyle && VISUAL_HTML_TAG_PATTERN.test(trimmed);
  }
  return false;
}

/**
 * Defense-in-depth HTML/SVG/CSS sanitizer for inline UI mockup previews.
 * Always paired with `<iframe sandbox="" referrerPolicy="no-referrer" />`.
 */
export function sanitizeMockupHtml(rawCode: string): string {
  return sanitizeMockupHtmlDocument(rawCode);
}

const SANDBOX_MOCKUP_CSP_META =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; base-uri \'none\'; form-action \'none\';" />';

const BASE_SANDBOX_RESET_CSS = `
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  min-height: 100%;
  font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", "Noto Sans KR", "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
  background: #f8fafc;
  color: #0f172a;
  line-height: 1.5;
}
img, svg { max-width: 100%; height: auto; }
a { pointer-events: none; }
`.trim();

function splitDocumentMarkup(sanitized: string): {
  readonly headStyles: string;
  readonly bodyHtml: string;
} {
  const headMatch = /<head\b[^>]*>([\s\S]*?)<\/head\s*>/i.exec(sanitized);
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(sanitized);
  if (bodyMatch !== null) {
    const headRaw = headMatch?.[1] ?? '';
    const styleBlocks = headRaw.match(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi) ?? [];
    return {
      headStyles: styleBlocks.join('\n'),
      bodyHtml: (bodyMatch[1] ?? '').trim(),
    };
  }
  const strippedOuter = sanitized
    .replace(/<!doctype\b[^>]*>/gi, '')
    .replace(/<\/?(?:html|head|body)\b[^>]*>/gi, '')
    .trim();
  return {
    headStyles: '',
    bodyHtml: strippedOuter,
  };
}

export function buildSandboxedMockupSrcDoc(rawCode: string, language = 'html-mockup'): string {
  const sanitized = sanitizeMockupHtml(rawCode);
  const normalized = normalizeFenceLanguage(language);
  const { headStyles, bodyHtml } = splitDocumentMarkup(sanitized);
  const isSvgOnly = normalized === 'svg' || normalized === 'svg-mockup';
  const renderedBody = isSvgOnly
    ? `<div style="display:flex;align-items:center;justify-content:center;padding:20px;min-height:100vh;background:#ffffff;">${bodyHtml}</div>`
    : bodyHtml;

  return [
    '<!doctype html>',
    '<html lang="ko">',
    '<head>',
    `  ${SANDBOX_MOCKUP_CSP_META}`,
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
    `  <style>${BASE_SANDBOX_RESET_CSS}</style>`,
    headStyles,
    '</head>',
    '<body>',
    renderedBody,
    '</body>',
    '</html>',
  ]
    .filter((line) => line.length > 0)
    .join('\n');
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractMockupTitle(rawCode: string, fallback: string): string {
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(rawCode);
  const headingMatch = /<h[12]\b[^>]*>([\s\S]*?)<\/h[12]\s*>/i.exec(rawCode);
  const ariaLabelMatch = /aria-label\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(rawCode);
  const rawCandidate =
    titleMatch?.[1] ?? headingMatch?.[1] ?? ariaLabelMatch?.[1] ?? ariaLabelMatch?.[2] ?? '';
  const cleaned = stripHtmlTags(rawCandidate);
  if (cleaned.length === 0) {
    return fallback;
  }
  return cleaned.length > 56 ? `${cleaned.slice(0, 55).trimEnd()}…` : cleaned;
}

export interface ExtractedUiMockup {
  readonly id: string;
  readonly index: number;
  readonly language: string;
  readonly code: string;
  readonly title: string;
}

export function extractUiMockupsFromMarkdown(
  markdown: string,
  idPrefix = 'mockup',
  fallbackTitlePrefix = 'UI Mockup',
): readonly ExtractedUiMockup[] {
  const blocks = parseMarkdownBlocks(markdown);
  const results: ExtractedUiMockup[] = [];
  for (const block of blocks) {
    if (block.kind !== 'code') {
      continue;
    }
    if (!isMockupCodeBlock(block.language, block.code)) {
      continue;
    }
    const index = results.length;
    const fallback = `${fallbackTitlePrefix} #${String(index + 1)}`;
    results.push({
      id: `${idPrefix}-${String(index)}`,
      index,
      language: normalizeFenceLanguage(block.language) || 'html-mockup',
      code: block.code,
      title: extractMockupTitle(block.code, fallback),
    });
  }
  return results;
}

function isClosingFenceLine(trimmed: string, fenceChar: string, fenceLen: number): boolean {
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

/**
 * Removes UI mockup fenced code blocks from Markdown before building concise Arena
 * card summaries and excerpts so raw CSS/HTML boilerplate never crowds the text preview.
 */
export function stripMockupFencesForExcerpt(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const kept: string[] = [];
  let idx = 0;

  while (idx < lines.length) {
    const line = lines[idx] ?? '';
    const openMatch = FENCE_OPEN_PATTERN.exec(line);
    if (openMatch === null) {
      kept.push(line);
      idx += 1;
      continue;
    }

    const fenceMarker = openMatch[1] ?? '```';
    const fenceChar = fenceMarker[0] ?? '`';
    const fenceLen = fenceMarker.length;
    const language = (openMatch[2] ?? '').trim();
    const bodyLines: string[] = [];
    let scan = idx + 1;
    let closed = false;

    while (scan < lines.length) {
      const scanLine = lines[scan] ?? '';
      const trimmed = scanLine.trim();
      if (isClosingFenceLine(trimmed, fenceChar, fenceLen)) {
        closed = true;
        scan += 1;
        break;
      }
      bodyLines.push(scanLine);
      scan += 1;
    }

    const body = bodyLines.join('\n');
    const shouldStrip =
      isExplicitMockupFenceLanguage(language) || isMockupCodeBlock(language, body);

    if (!shouldStrip) {
      for (let copyIdx = idx; copyIdx < scan; copyIdx += 1) {
        kept.push(lines[copyIdx] ?? '');
      }
    } else if (!closed && scan >= lines.length) {
      break;
    }
    idx = scan;
  }

  return kept
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
