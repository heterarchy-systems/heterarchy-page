/**
 * Pure sanitizers & JSON-envelope unwrappers for Moderator Plan Handoff and Alexandria ADR drafts.
 *
 * Ensures that even if a CLI run prepends conversational text or directive lines
 * (e.g. `::browser-complete{title="..."}`) before its JSON payload — or if an older
 * persisted draft in SQLite stored the raw JSON envelope — the UI always renders
 * clean human-readable Markdown rather than raw JSON braces.
 */

function isJsonRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Strips CLI directive lines such as `::browser-complete{title="..."}` from Markdown text.
 */
export function stripCliDirectiveLines(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim();
      return !(trimmed.startsWith('::') && trimmed.includes('{') && trimmed.endsWith('}'));
    })
    .join('\n')
    .trim();
}

/**
 * Converts literal escaped newlines (`\n`, `\r\n`, `\t`, `\"`) back into actual Markdown
 * formatting when an LLM double-escaped newlines inside JSON or persisted raw escaped text.
 * Leaves genuine multi-line Markdown containing code examples (e.g. `` `\n` ``) untouched.
 */
export function unescapeDoubleEscapedMarkdown(raw: string): string {
  if (!raw.includes('\\n')) {
    return raw;
  }
  const normalizedCrlf = raw.replace(/\r\n/g, '\n');
  const realNewlines = (normalizedCrlf.match(/\n/g) ?? []).length;
  const literalNewlines = (normalizedCrlf.match(/\\n/g) ?? []).length;
  const looksLikeMarkdownStructure =
    /(?:^|\\n)\s*(?:#{1,6}\s|[-*+]\s|\d+\.\s|```|>\s)/.test(normalizedCrlf);
  const shouldUnescape =
    (realNewlines === 0 &&
      (literalNewlines >= 2 || (literalNewlines === 1 && looksLikeMarkdownStructure))) ||
    (literalNewlines >= 3 && literalNewlines > realNewlines * 2);
  if (!shouldUnescape) {
    return raw;
  }
  return normalizedCrlf
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"');
}

function finalizeExtractedMarkdown(raw: string): string {
  return stripCliDirectiveLines(unescapeDoubleEscapedMarkdown(stripCliDirectiveLines(raw)));
}

/**
 * Scans `raw` for balanced `{ ... }` JSON objects outside string literals and parses each valid object.
 */
export function extractBalancedJsonObjects(
  raw: string,
): readonly Readonly<Record<string, unknown>>[] {
  const results: Readonly<Record<string, unknown>>[] = [];
  const len = raw.length;

  for (let start = 0; start < len; start += 1) {
    if (raw[start] !== '{') {
      continue;
    }
    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;

    for (let i = start; i < len; i += 1) {
      const ch = raw[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }

    if (end > start) {
      const candidate = raw.slice(start, end + 1);
      try {
        const parsed: unknown = JSON.parse(candidate);
        if (isJsonRecord(parsed)) {
          results.push(parsed);
          start = end;
        }
      } catch {
        // Not a valid JSON object starting at `start`; continue scanning inner `{` positions.
      }
    }
  }

  return results;
}

/**
 * Extracts a partial JSON string field value from an incomplete streaming JSON object
 * (e.g. `{"planTitle":"...","planPrompt":"## 1. 목표\n- ...` before the closing `"}` arrives).
 */
function extractStreamingJsonStringField(raw: string, fieldName: string): string | null {
  const marker = `"${fieldName}"`;
  const keyIdx = raw.lastIndexOf(marker);
  if (keyIdx < 0) {
    return null;
  }
  let cursor = keyIdx + marker.length;
  while (cursor < raw.length && /\s/.test(raw[cursor] ?? '')) {
    cursor += 1;
  }
  if (raw[cursor] !== ':') {
    return null;
  }
  cursor += 1;
  while (cursor < raw.length && /\s/.test(raw[cursor] ?? '')) {
    cursor += 1;
  }
  if (raw[cursor] !== '"') {
    return null;
  }
  cursor += 1;

  let out = '';
  let escaped = false;
  for (let i = cursor; i < raw.length; i += 1) {
    const ch = raw[i] ?? '';
    if (escaped) {
      if (ch === 'n') {
        out += '\n';
      } else if (ch === 'r') {
        // skip CR
      } else if (ch === 't') {
        out += '\t';
      } else {
        out += ch;
      }
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      break;
    }
    out += ch;
  }
  return finalizeExtractedMarkdown(out);
}

export function looksLikeRawSynthesisJson(raw: string): boolean {
  return (
    raw.includes('"planTitle"') ||
    raw.includes('"planPrompt"') ||
    raw.includes('"recommendedMode"') ||
    raw.includes('"markdownBody"') ||
    raw.includes('"suggestedPath"')
  );
}

function readNonEmptyString(
  obj: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined {
  const val = obj[key];
  if (typeof val === 'string' && val.trim().length > 0) {
    return val.trim();
  }
  return undefined;
}

function readStringArray(
  obj: Readonly<Record<string, unknown>>,
  key: string,
): readonly string[] | undefined {
  const val = obj[key];
  if (!Array.isArray(val)) {
    return undefined;
  }
  const items = val
    .filter((item): item is string => typeof item === 'string')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return items.length > 0 ? items : undefined;
}

export interface UnwrappedPlanFields {
  readonly planPrompt: string;
  readonly planTitle?: string;
  readonly citedPaths?: readonly string[];
}

function unwrapPlanPromptOnce(rawPrompt: string): {
  readonly unwrapped: UnwrappedPlanFields;
  readonly extractedFromEnvelope: boolean;
} {
  const objects = extractBalancedJsonObjects(rawPrompt);
  for (let i = objects.length - 1; i >= 0; i -= 1) {
    const obj = objects[i];
    if (obj === undefined) {
      continue;
    }
    const prompt =
      readNonEmptyString(obj, 'planPrompt') ??
      readNonEmptyString(obj, 'markdownBody') ??
      readNonEmptyString(obj, 'prompt');
    if (prompt !== undefined) {
      const planTitle = readNonEmptyString(obj, 'planTitle') ?? readNonEmptyString(obj, 'title');
      const citedPaths = readStringArray(obj, 'citedPaths');
      return {
        extractedFromEnvelope: true,
        unwrapped: {
          planPrompt: finalizeExtractedMarkdown(prompt),
          ...(planTitle !== undefined ? { planTitle } : {}),
          ...(citedPaths !== undefined ? { citedPaths } : {}),
        },
      };
    }
  }

  if (looksLikeRawSynthesisJson(rawPrompt)) {
    const partialTitle =
      extractStreamingJsonStringField(rawPrompt, 'planTitle') ??
      extractStreamingJsonStringField(rawPrompt, 'title');
    const partialPrompt =
      extractStreamingJsonStringField(rawPrompt, 'planPrompt') ??
      extractStreamingJsonStringField(rawPrompt, 'markdownBody');
    if (partialPrompt !== null && partialPrompt.length > 0) {
      return {
        extractedFromEnvelope: true,
        unwrapped: {
          planPrompt: partialPrompt,
          ...(partialTitle !== null && partialTitle.length > 0 ? { planTitle: partialTitle } : {}),
        },
      };
    }
    // Streaming JSON header arrived (`{"planTitle":...`) before `"planPrompt"` started
    if (partialTitle !== null && partialTitle.length > 0) {
      return {
        extractedFromEnvelope: true,
        unwrapped: {
          planPrompt: `### ${partialTitle}\n\n구현 계획 본문을 생성하고 있습니다...`,
          planTitle: partialTitle,
        },
      };
    }
  }

  return {
    extractedFromEnvelope: false,
    unwrapped: { planPrompt: finalizeExtractedMarkdown(rawPrompt) },
  };
}

/**
 * Unwraps clean Markdown from a Plan Handoff prompt string (handling embedded JSON envelopes,
 * conversational preambles, `::directive{...}` lines, double-escaped newlines, and partial
 * streaming JSON previews).
 */
export function unwrapPlanPromptText(rawPrompt: string): UnwrappedPlanFields {
  const first = unwrapPlanPromptOnce(rawPrompt);
  if (first.extractedFromEnvelope && looksLikeRawSynthesisJson(first.unwrapped.planPrompt)) {
    const second = unwrapPlanPromptOnce(first.unwrapped.planPrompt);
    if (second.extractedFromEnvelope) {
      const planTitle = second.unwrapped.planTitle ?? first.unwrapped.planTitle;
      const citedPaths = second.unwrapped.citedPaths ?? first.unwrapped.citedPaths;
      return {
        planPrompt: second.unwrapped.planPrompt,
        ...(planTitle !== undefined ? { planTitle } : {}),
        ...(citedPaths !== undefined ? { citedPaths } : {}),
      };
    }
  }
  return first.unwrapped;
}

export interface UnwrappedAdrFields {
  readonly title: string;
  readonly suggestedPath: string;
  readonly tags: readonly string[];
  readonly markdownBody: string;
}

function unwrapAdrDraftOnce(draft: {
  readonly title: string;
  readonly suggestedPath: string;
  readonly tags: readonly string[];
  readonly markdownBody: string;
}): {
  readonly unwrapped: UnwrappedAdrFields;
  readonly extractedFromEnvelope: boolean;
} {
  const objects = extractBalancedJsonObjects(draft.markdownBody);
  for (let i = objects.length - 1; i >= 0; i -= 1) {
    const obj = objects[i];
    if (obj === undefined) {
      continue;
    }
    const body = readNonEmptyString(obj, 'markdownBody');
    if (body !== undefined) {
      const innerTitle = readNonEmptyString(obj, 'title');
      const innerPath = readNonEmptyString(obj, 'suggestedPath');
      const innerTags = readStringArray(obj, 'tags');
      return {
        extractedFromEnvelope: true,
        unwrapped: {
          title: innerTitle ?? draft.title,
          suggestedPath: innerPath ?? draft.suggestedPath,
          tags: innerTags ?? draft.tags,
          markdownBody: finalizeExtractedMarkdown(body),
        },
      };
    }
  }

  if (looksLikeRawSynthesisJson(draft.markdownBody)) {
    const partialBody = extractStreamingJsonStringField(draft.markdownBody, 'markdownBody');
    if (partialBody !== null && partialBody.length > 0) {
      const partialTitle = extractStreamingJsonStringField(draft.markdownBody, 'title');
      const partialPath = extractStreamingJsonStringField(draft.markdownBody, 'suggestedPath');
      return {
        extractedFromEnvelope: true,
        unwrapped: {
          ...draft,
          title:
            partialTitle !== null && partialTitle.length > 0 ? partialTitle : draft.title,
          suggestedPath:
            partialPath !== null && partialPath.length > 0 ? partialPath : draft.suggestedPath,
          markdownBody: partialBody,
        },
      };
    }
  }

  return {
    extractedFromEnvelope: false,
    unwrapped: {
      ...draft,
      markdownBody: finalizeExtractedMarkdown(draft.markdownBody),
    },
  };
}

/**
 * Unwraps clean ADR Markdown & metadata when `markdownBody` inadvertently contains a raw JSON
 * synthesis envelope (including fallback `# 1. 배경... # 2. 합의된 아키텍처 결정\n{ ... }` wrappers)
 * or double-escaped newlines.
 */
export function unwrapAdrDraftFields(draft: {
  readonly title: string;
  readonly suggestedPath: string;
  readonly tags: readonly string[];
  readonly markdownBody: string;
}): UnwrappedAdrFields {
  const first = unwrapAdrDraftOnce(draft);
  if (first.extractedFromEnvelope && looksLikeRawSynthesisJson(first.unwrapped.markdownBody)) {
    const second = unwrapAdrDraftOnce(first.unwrapped);
    if (second.extractedFromEnvelope) {
      return second.unwrapped;
    }
  }
  return first.unwrapped;
}
