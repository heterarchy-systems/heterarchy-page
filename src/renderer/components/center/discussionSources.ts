import type {
  DiscussionAssistantReceipt,
  DiscussionInputBaseline,
  DiscussionOutcomeAxes,
  DiscussionParticipantFailure,
  DiscussionResolutionDraft,
  DiscussionSpec,
} from '../../api/types';
import { i18n } from '../../i18n';
import { findMatchingCodeTick, tryParseMarkdownLink } from '../common/markdownParser';
import { formatMultipartyExportMetadataLines } from './discussionMultipartyConfig';
import {
  getActiveParticipantRoles,
  resolveSeatModelFromMap,
  type DiscussionModelsMap,
} from './discussionRoundtableSeats';
import type { DiscussionParticipantRole, DiscussionTurn } from './runDiscussion';

export interface DiscussionCitedSource {
  readonly key: string;
  readonly kind: 'web' | 'file';
  readonly rawTarget: string;
  readonly startLine: number | null;
  readonly endLine: number | null;
  readonly label: string;
  readonly displayTarget: string;
  readonly externalHref: string | null;
  readonly turnNumbers: readonly number[];
}

export interface ParticipantSourceGroup {
  readonly role: DiscussionParticipantRole;
  /** i18n key of the participant role label; the rendering component translates it. */
  readonly roleLabelKey: (typeof ROLE_DISPLAY_LABEL_KEY)[DiscussionParticipantRole];
  readonly modelDisplayName: string;
  readonly sources: readonly DiscussionCitedSource[];
}

const PARTICIPANT_ORDER: readonly DiscussionParticipantRole[] = ['a', 'b', 'c', 'd', 'e', 'moderator'];

const ROLE_DISPLAY_LABEL_KEY = {
  a: 'discussionOutcome.roles.a',
  b: 'discussionOutcome.roles.b',
  c: 'discussionOutcome.roles.c',
  d: 'discussionOutcome.roles.d',
  e: 'discussionOutcome.roles.e',
  moderator: 'discussionOutcome.roles.moderator',
} as const satisfies Readonly<Record<DiscussionParticipantRole, string>>;

const REPO_FILE_PATH_PATTERN =
  /^(?:\.?\.?\/|\/)?(?:[A-Za-z0-9._-]+\/)+[A-Za-z0-9._-]+\.(?:rs|py|tsx?|jsx?|mjs|cjs|toml|md|json|ya?ml|sql|css|html|sh|proto)(?::\d+(?:-\d+)?|#L\d+(?:-L?\d+)?)?$/;

const BARE_HTTP_URL_PATTERN = /https?:\/\/[^\s<>()[\]"'`]+/g;

function stripInlineFormatting(rawLabel: string): string {
  return rawLabel
    .replace(/[`*~]+/g, '')
    .replace(/^_+|_+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeFileHref(rawHref: string): string {
  const withoutScheme = rawHref.startsWith('file://') ? rawHref.slice('file://'.length) : rawHref;
  try {
    return decodeURIComponent(withoutScheme);
  } catch {
    return withoutScheme;
  }
}

function formatCompactFileTarget(fullPath: string): string {
  const normalized = fullPath.replace(/\\/g, '/');
  const segments = normalized.split('/').filter((seg) => seg.length > 0);
  if (segments.length <= 4) {
    return normalized;
  }
  return `…/${segments.slice(-4).join('/')}`;
}

function deriveFileBasenameLabel(decodedPath: string): string {
  const normalized = decodedPath.replace(/\\/g, '/');
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
}

function trimTrailingUrlPunctuation(rawUrl: string): string {
  return rawUrl.replace(/[.,;:!?)\]}>'"]+$/, '');
}

function parseLineRangeFromTarget(decodedTarget: string): {
  readonly startLine: number | null;
  readonly endLine: number | null;
} {
  const hashMatch = /#L(\d+)(?:-L?(\d+))?$/i.exec(decodedTarget);
  if (hashMatch !== null && hashMatch[1] !== undefined) {
    const start = Number(hashMatch[1]);
    const end = hashMatch[2] !== undefined ? Number(hashMatch[2]) : start;
    if (Number.isSafeInteger(start) && start >= 1) {
      return {
        startLine: start,
        endLine: Number.isSafeInteger(end) && end >= start ? end : start,
      };
    }
  }
  const colonMatch = /:(\d+)(?:-(\d+))?$/.exec(decodedTarget);
  if (colonMatch !== null && colonMatch[1] !== undefined) {
    const start = Number(colonMatch[1]);
    const end = colonMatch[2] !== undefined ? Number(colonMatch[2]) : start;
    if (Number.isSafeInteger(start) && start >= 1) {
      return {
        startLine: start,
        endLine: Number.isSafeInteger(end) && end >= start ? end : start,
      };
    }
  }
  return { startLine: null, endLine: null };
}

interface MutableSourceEntry {
  readonly key: string;
  readonly kind: 'web' | 'file';
  readonly rawTarget: string;
  readonly startLine: number | null;
  readonly endLine: number | null;
  label: string;
  readonly displayTarget: string;
  readonly externalHref: string | null;
  readonly turnNumbers: Set<number>;
}

function recordSource(
  bucket: Map<string, MutableSourceEntry>,
  entry: {
    readonly key: string;
    readonly kind: 'web' | 'file';
    readonly rawTarget: string;
    readonly startLine: number | null;
    readonly endLine: number | null;
    readonly label: string;
    readonly displayTarget: string;
    readonly externalHref: string | null;
    readonly turnNumber: number;
  },
): void {
  const existing = bucket.get(entry.key);
  if (existing !== undefined) {
    existing.turnNumbers.add(entry.turnNumber);
    if (
      entry.label.length > 0 &&
      entry.label !== existing.displayTarget &&
      existing.label === existing.displayTarget
    ) {
      existing.label = entry.label;
    }
    return;
  }
  bucket.set(entry.key, {
    key: entry.key,
    kind: entry.kind,
    rawTarget: entry.rawTarget,
    startLine: entry.startLine,
    endLine: entry.endLine,
    label: entry.label.length > 0 ? entry.label : entry.displayTarget,
    displayTarget: entry.displayTarget,
    externalHref: entry.externalHref,
    turnNumbers: new Set([entry.turnNumber]),
  });
}

function classifyAndRecordHref(
  bucket: Map<string, MutableSourceEntry>,
  rawLabel: string,
  rawHref: string,
  turnNumber: number,
): void {
  const trimmedHref = rawHref.trim();
  if (trimmedHref.length === 0) {
    return;
  }
  const cleanedLabel = stripInlineFormatting(rawLabel);

  const isLocalFile =
    trimmedHref.startsWith('file://') ||
    trimmedHref.startsWith('/') ||
    trimmedHref.startsWith('./') ||
    trimmedHref.startsWith('../') ||
    REPO_FILE_PATH_PATTERN.test(trimmedHref);

  if (isLocalFile) {
    const decoded = decodeFileHref(trimmedHref);
    const basename = deriveFileBasenameLabel(decoded);
    const effectiveLabel = cleanedLabel.length > 0 ? cleanedLabel : basename;
    const range = parseLineRangeFromTarget(decoded);
    recordSource(bucket, {
      key: `file:${decoded}`,
      kind: 'file',
      rawTarget: decoded,
      startLine: range.startLine,
      endLine: range.endLine,
      label: effectiveLabel,
      displayTarget: formatCompactFileTarget(decoded),
      externalHref: null,
      turnNumber,
    });
    return;
  }

  try {
    const parsedUrl = new URL(trimmedHref);
    if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
      const compactUrl = `${parsedUrl.host}${parsedUrl.pathname}${parsedUrl.hash}`;
      const effectiveLabel =
        cleanedLabel.length > 0 && cleanedLabel !== parsedUrl.href ? cleanedLabel : compactUrl;
      recordSource(bucket, {
        key: `web:${parsedUrl.href}`,
        kind: 'web',
        rawTarget: parsedUrl.href,
        startLine: null,
        endLine: null,
        label: effectiveLabel,
        displayTarget: compactUrl,
        externalHref: parsedUrl.href,
        turnNumber,
      });
    }
  } catch {
    // Ignore unsupported schemes or malformed links
  }
}

function extractSourcesFromTurnText(
  bucket: Map<string, MutableSourceEntry>,
  text: string,
  turnNumber: number,
): void {
  const residualChars: string[] = [];
  let i = 0;

  while (i < text.length) {
    const ch = text[i] ?? '';

    // Skip fenced code blocks when scanning prose citations
    if (ch === '`' && text[i + 1] === '`' && text[i + 2] === '`') {
      const closeFence = text.indexOf('```', i + 3);
      if (closeFence === -1) {
        break;
      }
      i = closeFence + 3;
      residualChars.push(' ');
      continue;
    }

    // Inline code spans: check if the code span is an explicit repo file path citation
    if (ch === '`') {
      let ticks = 1;
      while (text[i + ticks] === '`') {
        ticks += 1;
      }
      const closeTick = findMatchingCodeTick(text, i + ticks, ticks);
      if (closeTick !== -1) {
        const codeText = text.slice(i + ticks, closeTick).trim();
        if (REPO_FILE_PATH_PATTERN.test(codeText)) {
          classifyAndRecordHref(bucket, deriveFileBasenameLabel(codeText), codeText, turnNumber);
        }
        i = closeTick + ticks;
        residualChars.push(' ');
        continue;
      }
    }

    // Markdown links `[label](href)`
    if (ch === '[') {
      const parsedLink = tryParseMarkdownLink(text, i);
      if (parsedLink !== null) {
        classifyAndRecordHref(bucket, parsedLink.label, parsedLink.href, turnNumber);
        i = parsedLink.end;
        residualChars.push(' ');
        continue;
      }
    }

    residualChars.push(ch);
    i += 1;
  }

  // Scan remaining prose for bare http(s):// URLs
  const residualText = residualChars.join('');
  for (const match of residualText.matchAll(BARE_HTTP_URL_PATTERN)) {
    const candidate = trimTrailingUrlPunctuation(match[0]);
    if (candidate.length > 0) {
      classifyAndRecordHref(bucket, '', candidate, turnNumber);
    }
  }
}

/**
 * Aggregates cited web URLs and workspace file references per active participant (`a..e`, `moderator`).
 */
export function extractDiscussionSourcesByParticipant(
  turns: readonly DiscussionTurn[],
  models: DiscussionModelsMap,
): {
  readonly groups: readonly ParticipantSourceGroup[];
  readonly totalSourceCount: number;
} {
  const bucketsByRole: Readonly<Record<DiscussionParticipantRole, Map<string, MutableSourceEntry>>> =
    {
      a: new Map(),
      b: new Map(),
      c: new Map(),
      d: new Map(),
      e: new Map(),
      moderator: new Map(),
    };

  turns.forEach((turn, idx) => {
    if (turn.role === 'human') {
      return;
    }
    const turnNumber = (turn.stepIndex ?? idx) + 1;
    extractSourcesFromTurnText(bucketsByRole[turn.role], turn.text, turnNumber);
  });

  const activeSet = new Set<DiscussionParticipantRole>(getActiveParticipantRoles(models));
  const orderedActiveRoles = PARTICIPANT_ORDER.filter(
    (role) => activeSet.has(role) || bucketsByRole[role].size > 0,
  );
  const groups: ParticipantSourceGroup[] = orderedActiveRoles.map((role) => {
    const entries = Array.from(bucketsByRole[role].values()).map(
      (entry): DiscussionCitedSource => ({
        key: entry.key,
        kind: entry.kind,
        rawTarget: entry.rawTarget,
        startLine: entry.startLine,
        endLine: entry.endLine,
        label: entry.label,
        displayTarget: entry.displayTarget,
        externalHref: entry.externalHref,
        turnNumbers: Array.from(entry.turnNumbers).sort((x, y) => x - y),
      }),
    );
    return {
      role,
      roleLabelKey: ROLE_DISPLAY_LABEL_KEY[role],
      modelDisplayName: resolveSeatModelFromMap(models, role).displayName,
      sources: entries,
    };
  });

  const totalSourceCount = groups.reduce((acc, group) => acc + group.sources.length, 0);
  return { groups, totalSourceCount };
}

const MAX_VERIFICATION_TARGETS = 512;
const VERIFICATION_BATCH_LIMIT = 128;

/**
 * Collects unique citation target strings (capped at 512) for workspace verification.
 */
export function collectUniqueVerificationTargets(
  groups: readonly ParticipantSourceGroup[],
): readonly string[] {
  const unique = new Set<string>();
  for (const group of groups) {
    for (const source of group.sources) {
      if (source.rawTarget.length > 0) {
        unique.add(source.rawTarget);
        if (unique.size >= MAX_VERIFICATION_TARGETS) {
          return Array.from(unique);
        }
      }
    }
  }
  return Array.from(unique);
}

/**
 * Splits citation verification targets into Gateway-compatible batches (<= 128 per call).
 */
export function chunkVerificationTargets(
  targets: readonly string[],
  batchSize: number = VERIFICATION_BATCH_LIMIT,
): readonly (readonly string[])[] {
  const safeBatchSize = Math.max(1, Math.min(VERIFICATION_BATCH_LIMIT, Math.trunc(batchSize)));
  const chunks: (readonly string[])[] = [];
  for (let i = 0; i < targets.length; i += safeBatchSize) {
    chunks.push(targets.slice(i, i + safeBatchSize));
  }
  return chunks;
}

const EXPORT_ROLE_LABEL_KEYS = {
  a: 'discussionOutcome.exportDoc.roleA',
  b: 'discussionOutcome.exportDoc.roleB',
  c: 'discussionOutcome.exportDoc.roleC',
  d: 'discussionOutcome.exportDoc.roleD',
  e: 'discussionOutcome.exportDoc.roleE',
  moderator: 'discussionOutcome.exportDoc.moderator',
  human: 'discussionOutcome.exportDoc.human',
} as const satisfies Readonly<Record<DiscussionTurn['role'], string>>;

/**
 * Formats the discussion goal, turns, and synthesized conclusion into a downloadable Markdown document.
 */
export function buildDiscussionMarkdownExport(input: {
  readonly title: string;
  readonly goal: string;
  readonly workspaceName: string | null;
  readonly models: DiscussionModelsMap;
  readonly turns: readonly DiscussionTurn[];
  readonly conclusion: DiscussionTurn | undefined;
  readonly spec?: DiscussionSpec | null | undefined;
  readonly currentBaseline?: DiscussionInputBaseline | null | undefined;
  readonly outcomeAxes?: DiscussionOutcomeAxes | null | undefined;
  readonly resolutionDrafts?: readonly DiscussionResolutionDraft[] | undefined;
  readonly participantFailures?: readonly DiscussionParticipantFailure[] | undefined;
  readonly assistantReceipts?: readonly DiscussionAssistantReceipt[] | undefined;
}): string {
  const heading = input.title.trim().length > 0 ? input.title.trim() : i18n.t('discussionOutcome.exportDoc.defaultTitle');
  const multipartyMetaLines = formatMultipartyExportMetadataLines({
    spec: input.spec,
    currentBaseline: input.currentBaseline,
    outcomeAxes: input.outcomeAxes,
    resolutionDrafts: input.resolutionDrafts,
    participantFailures: input.participantFailures,
    assistantReceipts: input.assistantReceipts,
  });
  const activeSeatHeaderLines = getActiveParticipantRoles(input.models).map((role) =>
    i18n.t('discussionOutcome.exportDoc.seatLine', {
      role: i18n.t(EXPORT_ROLE_LABEL_KEYS[role]),
      model: resolveSeatModelFromMap(input.models, role).displayName,
    }),
  );
  const rosterHeaderLines =
    input.spec != null
      ? multipartyMetaLines
      : [...activeSeatHeaderLines, ...multipartyMetaLines];
  const lines: string[] = [
    `# ${heading}`,
    '',
    i18n.t('discussionOutcome.exportDoc.goalLine', { goal: input.goal.trim() }),
    ...(input.workspaceName !== null && input.workspaceName.trim().length > 0
      ? [i18n.t('discussionOutcome.exportDoc.workspaceLine', { name: input.workspaceName.trim() })]
      : []),
    ...rosterHeaderLines,
    '',
    '---',
    '',
    i18n.t('discussionOutcome.exportDoc.recordHeading'),
    '',
  ];

  const feedTurns =
    input.conclusion !== undefined ? input.turns.slice(0, -1) : input.turns;

  feedTurns.forEach((turn, idx) => {
    const seq = turn.turnSeq ?? (turn.stepIndex ?? idx) + 1;
    const pid = turn.participantId?.trim() ?? '';
    const roleText =
      pid.length > 0
        ? turn.participantDisplayName !== undefined && turn.participantDisplayName.trim().length > 0
          ? `${turn.participantDisplayName} (${pid})`
          : pid
        : turn.role === 'moderator' && turn.isModeratorSteering === true
          ? i18n.t('discussionOutcome.exportDoc.moderatorSteering')
          : i18n.t(EXPORT_ROLE_LABEL_KEYS[turn.role]);
    const effectPart = turn.effect !== undefined ? ` (${turn.effect})` : '';
    lines.push(`### #${String(seq)} ${roleText} · ${turn.model}${effectPart}`);
    lines.push('');
    lines.push(turn.text.trim());
    lines.push('');
  });

  if (input.conclusion !== undefined) {
    lines.push('---');
    lines.push('');
    lines.push(i18n.t('discussionOutcome.exportDoc.conclusionHeading'));
    lines.push('');
    lines.push(input.conclusion.text.trim());
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Produces a filesystem-safe `<title>.md` download filename.
 */
export function sanitizeDiscussionExportFilename(rawTitle: string): string {
  const withoutControlChars = Array.from(rawTitle.trim())
    .map((ch) => (ch.charCodeAt(0) < 32 ? '-' : ch))
    .join('');
  const cleaned = withoutControlChars
    .replace(/[<>:"/\\|?*]+/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 80)
    .trim();
  const base = cleaned.length > 0 ? cleaned : 'discussion-conclusion';
  return base.toLowerCase().endsWith('.md') ? base : `${base}.md`;
}
