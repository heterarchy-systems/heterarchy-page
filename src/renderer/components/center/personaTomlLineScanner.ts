/**
 * Shared line-level TOML primitives for persona drafts. The live editor controls (category,
 * default model binding) and the strict validator all read/escape TOML through these helpers so
 * multiline string bodies (`instructions = """…"""`) are never mistaken for keys or tables.
 */

type MultilineQuote = '"""' | "'''";

const KEY_LINE_RE = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/;

export function unescapeTomlBasicString(raw: string): string {
  return raw.replace(/\\([nt"\\])/g, (_match: string, esc: string) => {
    if (esc === 'n') {
      return '\n';
    }
    if (esc === 't') {
      return '\t';
    }
    return esc;
  });
}

function stripTomlControlChars(value: string): string {
  let out = '';
  for (let idx = 0; idx < value.length; idx += 1) {
    const code = value.charCodeAt(idx);
    if (code === 0x09 || code === 0x0a || code === 0x0d) {
      out += ' ';
    } else if (code > 0x1f && code !== 0x7f) {
      out += value[idx] ?? '';
    }
  }
  return out;
}

/** Escapes a single-line TOML basic string value (newlines/tabs collapse to spaces, control chars stripped). */
export function escapeTomlBasicString(value: string): string {
  return stripTomlControlChars(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

interface QuoteScanState {
  inDouble: boolean;
  inSingle: boolean;
  escaped: boolean;
}

function advanceQuoteState(state: QuoteScanState, ch: string): void {
  if (state.inDouble) {
    if (state.escaped) {
      state.escaped = false;
    } else if (ch === '\\') {
      state.escaped = true;
    } else if (ch === '"') {
      state.inDouble = false;
    }
    return;
  }
  if (state.inSingle) {
    if (ch === "'") {
      state.inSingle = false;
    }
    return;
  }
  if (ch === '"') {
    state.inDouble = true;
  } else if (ch === "'") {
    state.inSingle = true;
  }
}

export function stripTomlInlineComment(rawValue: string): string {
  const state: QuoteScanState = { inDouble: false, inSingle: false, escaped: false };
  for (let i = 0; i < rawValue.length; i += 1) {
    const ch = rawValue[i] ?? '';
    if (ch === '#' && !state.inDouble && !state.inSingle) {
      return rawValue.slice(0, i).trim();
    }
    advanceQuoteState(state, ch);
  }
  return rawValue.trim();
}

/** Returns the unquoted value of a basic/literal TOML string, or `null` when not quoted. */
export function unquoteTomlString(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length < 2) {
    return null;
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return unescapeTomlBasicString(trimmed.slice(1, -1)).trim();
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).trim();
  }
  return null;
}

/** Splits the body of a TOML inline array on top-level commas (commas inside quotes are kept). */
export function splitTomlArrayItems(body: string): readonly string[] {
  const items: string[] = [];
  let token = '';
  const state: QuoteScanState = { inDouble: false, inSingle: false, escaped: false };
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i] ?? '';
    if (ch === ',' && !state.inDouble && !state.inSingle) {
      items.push(token.trim());
      token = '';
      continue;
    }
    advanceQuoteState(state, ch);
    token += ch;
  }
  items.push(token.trim());
  return items.filter((item) => item.length > 0);
}

function advanceMultilineQuote(
  rhs: string,
  activeQuote: MultilineQuote | null,
): MultilineQuote | null {
  if (activeQuote !== null) {
    return rhs.includes(activeQuote) ? null : activeQuote;
  }
  const trimmed = rhs.trimStart();
  const quote = trimmed.startsWith('"""') ? '"""' : trimmed.startsWith("'''") ? "'''" : null;
  if (quote === null) {
    return null;
  }
  return trimmed.slice(3).includes(quote) ? null : quote;
}

interface TopLevelKeyLine {
  readonly index: number;
  readonly key: string;
  readonly rawValue: string;
}

/**
 * Collects top-level `key = value` lines before the first table header, skipping multiline
 * string bodies so lines such as `[공통 토론 원칙]` inside `instructions` are never treated as tables.
 */
function scanTopLevelKeyLines(lines: readonly string[]): {
  readonly entries: readonly TopLevelKeyLine[];
  readonly firstSectionIndex: number;
} {
  const entries: TopLevelKeyLine[] = [];
  let activeQuote: MultilineQuote | null = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (activeQuote !== null) {
      activeQuote = advanceMultilineQuote(line, activeQuote);
      continue;
    }
    if (line.trim().startsWith('[')) {
      return { entries, firstSectionIndex: index };
    }
    const match = KEY_LINE_RE.exec(line);
    if (match !== null) {
      const rawValue = match[2] ?? '';
      entries.push({ index, key: match[1] ?? '', rawValue });
      activeQuote = advanceMultilineQuote(rawValue, null);
    }
  }
  return { entries, firstSectionIndex: lines.length };
}

function splitTomlLines(tomlContent: string): string[] {
  const normalized = tomlContent.replaceAll('\r\n', '\n');
  return normalized.length > 0 ? normalized.split('\n') : [];
}

/** Raw (comment-stripped) value of the first top-level `key = …` line, if present. */
export function readTopLevelTomlValue(tomlContent: string, key: string): string | undefined {
  const entry = scanTopLevelKeyLines(splitTomlLines(tomlContent)).entries.find(
    (item) => item.key === key,
  );
  return entry === undefined ? undefined : stripTomlInlineComment(entry.rawValue);
}

/**
 * Removes every top-level line whose key is in `keys`, then inserts `replacementLines` right
 * before the first remaining top-level key in `anchorKeys` (else before the first table header,
 * else at the end). Multiline bodies and table sections are preserved byte-for-byte.
 */
export function rewriteTopLevelTomlKeys(
  tomlContent: string,
  keys: ReadonlySet<string>,
  replacementLines: readonly string[],
  anchorKeys: ReadonlySet<string>,
): string {
  const lines = splitTomlLines(tomlContent);
  const { entries, firstSectionIndex } = scanTopLevelKeyLines(lines);
  const removed = new Set(entries.filter((e) => keys.has(e.key)).map((e) => e.index));
  const anchor = entries.find((e) => !removed.has(e.index) && anchorKeys.has(e.key));
  const insertAt = anchor?.index ?? firstSectionIndex;
  const result: string[] = [];
  for (let index = 0; index <= lines.length; index += 1) {
    if (index === insertAt) {
      result.push(...replacementLines);
    }
    const line = lines[index];
    if (line !== undefined && !removed.has(index)) {
      result.push(line);
    }
  }
  return result.join('\n');
}
