/**
 * DOM-parser allowlist HTML/SVG/CSS sanitizer for sandboxed UI mockup previews.
 *
 * Always paired with `<iframe sandbox="" referrerPolicy="no-referrer" />` and an
 * inline `<meta http-equiv="Content-Security-Policy" ... />` inside `srcDoc`.
 */

const SAFE_SVG_XMLNS_URIS: ReadonlySet<string> = new Set([
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xlink',
  'http://www.w3.org/1999/xhtml',
]);

const ALLOWED_HEAD_TAGS: ReadonlySet<string> = new Set(['style', 'title']);

const ALLOWED_BODY_TAGS: ReadonlySet<string> = new Set([
  'div', 'span', 'main', 'section', 'header', 'footer', 'nav', 'aside', 'article',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'wbr',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  'figure', 'figcaption', 'blockquote', 'pre', 'code', 'kbd', 'samp',
  'small', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'ins', 'mark', 'sub', 'sup',
  'time', 'abbr', 'q', 'cite', 'dfn', 'var', 'data', 'bdi', 'bdo',
  'a', 'img', 'picture', 'canvas', 'style',
  'button', 'label', 'input', 'select', 'option', 'optgroup', 'textarea',
  'progress', 'meter', 'details', 'summary', 'fieldset', 'legend', 'form', 'output', 'datalist',
  'svg', 'g', 'defs', 'symbol', 'use', 'path', 'circle', 'ellipse', 'rect', 'line',
  'polyline', 'polygon', 'text', 'tspan', 'lineargradient', 'radialgradient', 'stop',
  'clippath', 'mask', 'pattern', 'filter', 'fegaussianblur', 'feoffset', 'feblend',
  'fecolormatrix', 'fedropshadow', 'title', 'desc', 'image', 'marker', 'switch',
]);

const FORBIDDEN_ATTRS: ReadonlySet<string> = new Set([
  'srcdoc', 'action', 'formaction', 'ping', 'dynsrc', 'lowsrc', 'background',
  'poster', 'data', 'srcset', 'imagesrcset', 'target', 'method', 'enctype',
  'xlink:actuate', 'xlink:show', 'http-equiv', 'content', 'integrity',
  'crossorigin', 'referrerpolicy', 'is',
]);

const SAFE_FRAGMENT_REF_RE = /^#[A-Za-z0-9_.:-]*$/;
const SAFE_RASTER_DATA_IMAGE_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

function stripAsciiControlChars(value: string, keepWhitespace = false): string {
  let out = '';
  for (let idx = 0; idx < value.length; idx += 1) {
    const code = value.charCodeAt(idx);
    const isAllowedWs = keepWhitespace && (code === 0x09 || code === 0x0a || code === 0x0d);
    if (isAllowedWs || (code > 0x1f && code !== 0x7f)) {
      out += value[idx] ?? '';
    }
  }
  return out;
}

function decodeCssEscapeSequence(hex: string | undefined, literal: string | undefined): string {
  if (hex !== undefined) {
    const codePoint = Number.parseInt(hex, 16);
    if (!Number.isFinite(codePoint) || codePoint <= 0x1f || codePoint === 0x7f || codePoint > 0x10ffff) {
      return '';
    }
    const decoded = String.fromCodePoint(codePoint);
    return decoded === '"' || decoded === "'" || decoded === '\\' ? `\\${hex} ` : decoded;
  }
  if (literal === undefined) {
    return '';
  }
  return literal === '"' || literal === "'" || literal === '\\' ? `\\${literal}` : literal;
}

function normalizeCssForSanitization(rawCss: string): string {
  const withoutControls = stripAsciiControlChars(rawCss, true);
  const withoutComments = withoutControls.replace(/\/\*[\s\S]*?\*\//g, '');
  return withoutComments.replace(
    /\\([0-9a-fA-F]{1,6})[ \t\r\n\f]?|\\([^\r\n\f0-9a-fA-F])/g,
    (_full: string, hex?: string, literal?: string) => decodeCssEscapeSequence(hex, literal),
  );
}

function isAllowedCssUrl(rawUrl: string): boolean {
  const cleaned = stripAsciiControlChars(rawUrl).trim();
  if (cleaned.length === 0) {
    return false;
  }
  return SAFE_FRAGMENT_REF_RE.test(cleaned) || SAFE_RASTER_DATA_IMAGE_RE.test(cleaned);
}

export function sanitizeMockupCssText(css: string): string {
  const normalized = normalizeCssForSanitization(css);
  return normalized
    .replace(/<\/?\s*style\b[^>]*>/gi, '')
    .replace(/@(?:import|charset|namespace)\b[^;{}]*(?:;|$)/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, 'none')
    .replace(/(?:-webkit-)?image-set\s*\([^)]*\)/gi, 'none')
    .replace(/(?:behavior|-moz-binding)\s*:[^;{}]*(?:;|$)/gi, '')
    .replace(
      /url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/gi,
      (_match: string, dq?: string, sq?: string, bare?: string) => {
        const rawUrl = stripAsciiControlChars(dq ?? sq ?? bare ?? '').trim();
        if (!isAllowedCssUrl(rawUrl)) {
          return 'none';
        }
        return `url("${rawUrl.replace(/"/g, '%22')}")`;
      },
    );
}

function sanitizeUrlAttribute(el: Element, attrName: string, rawValue: string): void {
  const lower = attrName.toLowerCase();
  const cleaned = stripAsciiControlChars(rawValue).trim();
  if (lower === 'href' || lower === 'xlink:href') {
    if (SAFE_FRAGMENT_REF_RE.test(cleaned)) {
      el.setAttribute(attrName, cleaned);
      return;
    }
    if (lower === 'href' && el.tagName.toLowerCase() === 'a') {
      el.setAttribute('href', '#');
      return;
    }
    el.removeAttribute(attrName);
    return;
  }
  if (SAFE_RASTER_DATA_IMAGE_RE.test(cleaned)) {
    el.setAttribute(attrName, cleaned);
    return;
  }
  el.removeAttribute(attrName);
}

function sanitizeElementAttributes(el: Element): void {
  for (const attr of Array.from(el.attributes)) {
    const lower = attr.name.toLowerCase();
    if (lower.startsWith('on') || FORBIDDEN_ATTRS.has(lower)) {
      el.removeAttribute(attr.name);
      continue;
    }
    if (lower === 'xmlns' || lower.startsWith('xmlns:')) {
      if (!SAFE_SVG_XMLNS_URIS.has(attr.value.trim().toLowerCase())) {
        el.removeAttribute(attr.name);
      }
      continue;
    }
    if (lower === 'href' || lower === 'xlink:href' || lower === 'src') {
      sanitizeUrlAttribute(el, attr.name, attr.value);
      continue;
    }
    if (lower === 'style') {
      el.setAttribute(attr.name, sanitizeMockupCssText(attr.value));
    }
  }
}

function sanitizeSubtree(root: Element, allowedTags: ReadonlySet<string>): void {
  for (const node of Array.from(root.childNodes)) {
    if (node.nodeType === 8) {
      node.parentNode?.removeChild(node);
    }
  }
  for (const element of Array.from(root.children)) {
    const tag = element.tagName.toLowerCase();
    if (!allowedTags.has(tag)) {
      element.remove();
      continue;
    }
    sanitizeElementAttributes(element);
    if (tag === 'style') {
      element.textContent = sanitizeMockupCssText(element.textContent);
      continue;
    }
    sanitizeSubtree(element, ALLOWED_BODY_TAGS);
  }
}

function fallbackStripMarkup(rawCode: string): string {
  return stripAsciiControlChars(rawCode, true)
    .replace(/<[^>]+>/g, '')
    .trim();
}

/**
 * Defense-in-depth DOM allowlist sanitizer for inline UI mockup previews.
 * Falls back to tag stripping when `DOMParser` is unavailable.
 */
export function sanitizeMockupHtmlDocument(rawCode: string): string {
  const withoutNul = rawCode.split('\u0000').join('');
  if (typeof DOMParser === 'undefined') {
    return fallbackStripMarkup(withoutNul);
  }
  const hasBodyTag = /<body\b/i.test(withoutNul);
  const doc = new DOMParser().parseFromString(withoutNul, 'text/html');
  sanitizeSubtree(doc.head, ALLOWED_HEAD_TAGS);
  sanitizeSubtree(doc.body, ALLOWED_BODY_TAGS);

  if (hasBodyTag) {
    return `<!doctype html><html><head>${doc.head.innerHTML}</head><body>${doc.body.innerHTML}</body></html>`;
  }
  const headHtml = doc.head.innerHTML.trim();
  const bodyHtml = doc.body.innerHTML.trim();
  if (headHtml.length > 0 && bodyHtml.length > 0) {
    return `${headHtml}\n${bodyHtml}`;
  }
  return headHtml.length > 0 ? headHtml : bodyHtml;
}
