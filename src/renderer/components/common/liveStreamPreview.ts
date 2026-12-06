import { isMathCodeFenceLanguage } from './markdownMathParser';
import { CODE_FENCE_OPEN_PATTERN, isClosingCodeFence } from './markdownParser';

export interface LiveStreamPreviewResult {
  readonly proseText: string | null;
  readonly isGeneratingArtifact: boolean;
}

const STREAM_DIRECTIVE_LINE_RE = /^\s*::[a-z][a-z0-9-]*(?:\{.*)?$/gim;
const STREAM_CONTROL_LINE_RE =
  /^\s*\[(?:DEBATE_STATUS|CONSENSUS_GRADE|MODERATION_STEERING|TURN_SUMMARY)\s*:[^\n]*$/gim;

const CSS_DECLARATION_LINE_RE = /^\s*(?:--[\w-]+|[a-z][a-z0-9-]*)\s*:\s*[^;\n]{1,180};\s*$/i;
const CSS_SELECTOR_OPEN_LINE_RE = /^\s*[a-z0-9@_#.*:[\]="',>+~()\s-]+\{\s*$/i;
const CSS_INLINE_RULE_LINE_RE = /^\s*[a-z0-9@_#.*:[\]="',>+~()\s-]+\{[^{}]*:[^{}]*\}\s*$/i;
const CSS_OR_BRACE_ONLY_LINE_RE = /^\s*[{}]\s*$/;
const CSS_COMMENT_LINE_RE = /^\s*\/\*.*$/;
const HTML_COMMENT_LINE_RE = /^\s*<!--.*$/;
const HTML_TAG_LINE_RE =
  /^\s*<(?:!doctype\b|\/?[a-z][a-z0-9-]*(?:\s[^>\n]*)?>?)/i;
const JSON_STRUCTURAL_LINE_RE = /^\s*(?:[[]{}\],]+|"[A-Za-z0-9_-]+"\s*:)/;
const CODE_STATEMENT_LINE_RE =
  /^\s*(?:const|let|var|function|export|import|return|document\.|window\.)\b.*[;{]\s*$/;

function isStrongMarkupLine(line: string): boolean {
  return (
    CSS_SELECTOR_OPEN_LINE_RE.test(line) ||
    CSS_INLINE_RULE_LINE_RE.test(line) ||
    CSS_OR_BRACE_ONLY_LINE_RE.test(line) ||
    CSS_COMMENT_LINE_RE.test(line) ||
    HTML_COMMENT_LINE_RE.test(line) ||
    HTML_TAG_LINE_RE.test(line) ||
    JSON_STRUCTURAL_LINE_RE.test(line) ||
    CODE_STATEMENT_LINE_RE.test(line)
  );
}

function isLiveArtifactLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    return false;
  }
  return isStrongMarkupLine(trimmed) || CSS_DECLARATION_LINE_RE.test(trimmed);
}

function isPredominantlyArtifactLines(lines: readonly string[]): boolean {
  const nonEmpty = lines.filter((ln) => ln.trim().length > 0);
  if (nonEmpty.length === 0) {
    return false;
  }
  const artifactCount = nonEmpty.filter(isLiveArtifactLine).length;
  if (nonEmpty.length === 1) {
    return isStrongMarkupLine(nonEmpty[0] ?? '');
  }
  return artifactCount >= 2 && artifactCount / nonEmpty.length >= 0.45;
}

function scanFenceEnd(
  lines: readonly string[],
  startAfterOpen: number,
  fenceChar: string,
  fenceLen: number,
): number {
  for (let idx = startAfterOpen; idx < lines.length; idx += 1) {
    if (isClosingCodeFence(lines[idx] ?? '', fenceChar, fenceLen)) {
      return idx + 1;
    }
  }
  return lines.length;
}

function stripNonMathFences(text: string): {
  readonly remaining: string;
  readonly suppressed: boolean;
} {
  const lines = text.split('\n');
  const kept: string[] = [];
  let suppressed = false;
  let idx = 0;

  while (idx < lines.length) {
    const line = lines[idx] ?? '';
    const openMatch = CODE_FENCE_OPEN_PATTERN.exec(line);
    if (openMatch === null) {
      kept.push(line);
      idx += 1;
      continue;
    }

    const marker = openMatch[1] ?? '```';
    const language = (openMatch[2] ?? '').trim();
    if (language.length === 0 && isPredominantlyArtifactLines(kept)) {
      kept.length = 0;
      suppressed = true;
      idx += 1;
      continue;
    }

    const nextIdx = scanFenceEnd(lines, idx + 1, marker[0] ?? '`', marker.length);
    if (isMathCodeFenceLanguage(language)) {
      kept.push(...lines.slice(idx, nextIdx));
    } else {
      suppressed = true;
    }
    idx = nextIdx;
  }

  return { remaining: kept.join('\n'), suppressed };
}

function findNextNonEmptyLineIndex(lines: readonly string[], fromIndex: number): number {
  for (let scan = fromIndex; scan < lines.length; scan += 1) {
    if ((lines[scan] ?? '').trim().length > 0) {
      return scan;
    }
  }
  return -1;
}

function measureArtifactRun(lines: readonly string[], startIndex: number): {
  readonly nextIndex: number;
  readonly nonEmptyCount: number;
  readonly hasStrongLine: boolean;
} {
  let idx = startIndex;
  let nonEmptyCount = 0;
  let hasStrongLine = false;

  while (idx < lines.length) {
    const trimmed = (lines[idx] ?? '').trim();
    if (trimmed.length === 0) {
      const nextIdx = findNextNonEmptyLineIndex(lines, idx + 1);
      if (nextIdx === -1 || !isLiveArtifactLine(lines[nextIdx] ?? '')) {
        break;
      }
      idx = nextIdx;
      continue;
    }
    if (!isLiveArtifactLine(trimmed)) {
      break;
    }
    nonEmptyCount += 1;
    hasStrongLine = hasStrongLine || isStrongMarkupLine(trimmed);
    idx += 1;
  }

  return { nextIndex: idx, nonEmptyCount, hasStrongLine };
}

function stripUnfencedArtifactRuns(text: string): {
  readonly remaining: string;
  readonly suppressed: boolean;
} {
  const lines = text.split('\n');
  if (isPredominantlyArtifactLines(lines)) {
    return { remaining: '', suppressed: true };
  }

  const kept: string[] = [];
  let suppressed = false;
  let idx = 0;

  while (idx < lines.length) {
    const line = lines[idx] ?? '';
    if (!isLiveArtifactLine(line)) {
      kept.push(line);
      idx += 1;
      continue;
    }
    const run = measureArtifactRun(lines, idx);
    if (run.nonEmptyCount >= 2 || run.hasStrongLine) {
      suppressed = true;
      idx = run.nextIndex;
      continue;
    }
    kept.push(line);
    idx += 1;
  }

  return { remaining: kept.join('\n'), suppressed };
}

export function sanitizeLiveStreamPreview(
  rawPreview: string | null | undefined,
): LiveStreamPreviewResult {
  if (rawPreview === undefined || rawPreview === null || rawPreview.trim().length === 0) {
    return { proseText: null, isGeneratingArtifact: false };
  }

  const withoutDirectives = rawPreview
    .replace(/\r\n/g, '\n')
    .replace(STREAM_DIRECTIVE_LINE_RE, '')
    .replace(STREAM_CONTROL_LINE_RE, '');
  if (withoutDirectives.trim().length === 0) {
    return { proseText: null, isGeneratingArtifact: false };
  }

  const fencePass = stripNonMathFences(withoutDirectives);
  const artifactPass = stripUnfencedArtifactRuns(fencePass.remaining);
  const cleaned = artifactPass.remaining.replace(/\n{3,}/g, '\n\n').trim();

  return {
    proseText: cleaned.length > 0 ? cleaned : null,
    isGeneratingArtifact: fencePass.suppressed || artifactPass.suppressed,
  };
}
