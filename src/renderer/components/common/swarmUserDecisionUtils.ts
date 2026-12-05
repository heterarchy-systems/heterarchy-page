import { isForbiddenPrototypeKey, isPlainRecord } from '../../../shared/decode';
import { i18n } from '../../i18n';

export interface SwarmUserDecisionQuestion {
  readonly id: string;
  readonly question: string;
  readonly options: readonly string[];
}

export interface SwarmUserDecisionPayload {
  readonly title: string;
  readonly summary?: string | undefined;
  readonly questions: readonly SwarmUserDecisionQuestion[];
  readonly source: 'fence' | 'markdown_fallback';
}

const DECISION_FENCE_RE =
  /```[ \t]*(?:swarm-user-decision|user-decision)[ \t]*\r?\n([\s\S]*?)```/gi;

const DECISION_HEADING_RE =
  /^#{1,4}\s*(?:[^\n]*?(?:사용자\s*결정(?:으로\s*남는\s*것|\s*필요)?|user\s*decisions?(?:\s*needed|\s*required)?|open\s*decisions?))\s*$/im;

const NEXT_HEADING_RE = /^#{1,4}\s+/;
const LIST_ITEM_PREFIX_RE = /^(?:[-*+]|\d+[.)])\s+(.+)$/;

function readStringField(record: Readonly<Record<string, unknown>>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value.trim() : '';
}

function readStringArrayField(
  record: Readonly<Record<string, unknown>>,
  key: string,
): readonly string[] {
  const value = record[key];
  if (!Array.isArray(value)) {
    return [];
  }
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.trim().length > 0) {
      out.push(item.trim());
    }
  }
  return out;
}

function parseDecisionFenceJson(rawJson: string): SwarmUserDecisionPayload | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson.trim());
  } catch {
    return null;
  }
  if (!isPlainRecord(parsed) || !Array.isArray(parsed.questions)) {
    return null;
  }
  const questions: SwarmUserDecisionQuestion[] = [];
  for (let idx = 0; idx < parsed.questions.length; idx += 1) {
    const item: unknown = parsed.questions[idx];
    if (!isPlainRecord(item)) {
      continue;
    }
    const question = readStringField(item, 'question');
    const options = readStringArrayField(item, 'options');
    if (question.length === 0) {
      continue;
    }
    const rawId = readStringField(item, 'id');
    const id = rawId.length > 0 && !isForbiddenPrototypeKey(rawId) ? rawId : `q${String(idx + 1)}`;
    questions.push({
      id,
      question,
      options:
        options.length >= 2
          ? options
          : [
              i18n.t('swarm.decision.defaultOptionRecommended'),
              i18n.t('swarm.decision.defaultOptionHold'),
            ],
    });
  }
  if (questions.length === 0) {
    return null;
  }
  const title = readStringField(parsed, 'title') || i18n.t('swarm.decision.defaultTitle');
  const summary = readStringField(parsed, 'summary');
  return {
    title,
    ...(summary.length > 0 ? { summary } : {}),
    questions: questions.slice(0, 6),
    source: 'fence',
  };
}

function cleanBulletMarkdown(raw: string): string {
  return raw
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractFallbackMarkdownDecisions(markdown: string): SwarmUserDecisionPayload | null {
  const headingMatch = DECISION_HEADING_RE.exec(markdown);
  if (headingMatch === null) {
    return null;
  }
  const sectionStart = headingMatch.index + headingMatch[0].length;
  const remaining = markdown.slice(sectionStart);
  const lines = remaining.split(/\r?\n/);
  const items: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) {
      continue;
    }
    if (NEXT_HEADING_RE.test(trimmed)) {
      break;
    }
    const bulletMatch = LIST_ITEM_PREFIX_RE.exec(trimmed);
    if (bulletMatch?.[1] !== undefined) {
      const cleaned = cleanBulletMarkdown(bulletMatch[1]);
      if (cleaned.length > 0) {
        items.push(cleaned);
      }
    }
  }

  if (items.length === 0) {
    return null;
  }

  const defaultOptions: readonly string[] = [
    i18n.t('swarm.decision.defaultOptionRecommended'),
    i18n.t('swarm.decision.defaultOptionHold'),
  ];
  const headingTitle = headingMatch[0].replace(/^#{1,4}\s*/, '').trim();

  return {
    title: headingTitle.length > 0 ? headingTitle : i18n.t('swarm.decision.defaultTitle'),
    questions: items.slice(0, 6).map((question, idx) => ({
      id: `decision-${String(idx + 1)}`,
      question,
      options: defaultOptions,
    })),
    source: 'markdown_fallback',
  };
}

export function extractSwarmUserDecision(markdown: string): SwarmUserDecisionPayload | null {
  if (markdown.trim().length === 0) {
    return null;
  }
  const matcher = new RegExp(DECISION_FENCE_RE.source, DECISION_FENCE_RE.flags);
  let lastPayload: SwarmUserDecisionPayload | null = null;
  let match = matcher.exec(markdown);
  while (match !== null) {
    const parsed = parseDecisionFenceJson(match[1] ?? '');
    if (parsed !== null) {
      lastPayload = parsed;
    }
    match = matcher.exec(markdown);
  }
  if (lastPayload !== null) {
    return lastPayload;
  }
  return extractFallbackMarkdownDecisions(markdown);
}

export function stripSwarmUserDecisionFence(markdown: string): string {
  return markdown.replace(DECISION_FENCE_RE, '').replace(/\n{3,}/g, '\n\n').trim();
}

export function formatSwarmUserDecisionReply(params: {
  readonly payload: SwarmUserDecisionPayload;
  readonly selections: Readonly<Record<string, string>>;
  readonly customNote: string;
}): string {
  const lines: string[] = [
    '@coordinator [사용자 결정 전달]',
    `제목: ${params.payload.title}`,
  ];
  params.payload.questions.forEach((item, idx) => {
    const chosen =
      (Object.hasOwn(params.selections, item.id) ? params.selections[item.id] : undefined) ??
      item.options[0] ??
      '';
    lines.push(`${String(idx + 1)}. ${item.question}`);
    lines.push(`   -> 선택: ${chosen}`);
  });
  const note = params.customNote.trim();
  if (note.length > 0) {
    lines.push('', `추가 지시: ${note}`);
  }
  lines.push('', '위 결정을 반영하여 보류된 작업을 이어서 마무리하고 독립 검증 후 최종 완료해 주세요.');
  return lines.join('\n');
}
