const MAX_SESSION_TITLE_CHARS = 72;
const MAX_DERIVED_TITLE_CHARS = 68;
const LONG_GOAL_THRESHOLD_CHARS = 80;
const EXPLICIT_TOPIC_CLAUSE_RE = /토론\s*주제\s*[:：]\s*([^\r\n]+)/;
const LEADING_MARKDOWN_PREFIX_RE = /^(?:#{1,6}\s+|>\s+|[-*+]\s+|\d+\.\s+)+/;

function stripInlineTitleMarkdown(raw: string): string {
  return raw
    .replace(LEADING_MARKDOWN_PREFIX_RE, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateConciseTitle(text: string, maxChars: number): string {
  if (text.length <= maxChars) {
    return text;
  }
  const sentenceMatch = /^(.+?[.!?。])(?:\s+|$)/.exec(text);
  const firstSentence = sentenceMatch?.[1]?.trim() ?? '';
  if (firstSentence.length >= 12 && firstSentence.length <= maxChars) {
    return firstSentence;
  }
  const budget = Math.max(1, maxChars - 1);
  const sliced = text.slice(0, budget);
  const lastSpace = sliced.lastIndexOf(' ');
  const cutoff = lastSpace >= Math.floor(budget * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${cutoff.trim()}…`;
}

/**
 * Derives a compact single-line discussion headline and indicates whether a full topic brief
 * should be offered behind a collapsible disclosure control.
 */
export function deriveConciseDiscussionTitle(
  sessionTitle: string | undefined,
  goal: string,
): { readonly title: string; readonly hasLongGoal: boolean } {
  const trimmedGoal = goal.trim();
  const normalizedSession =
    sessionTitle !== undefined ? sessionTitle.replace(/\s+/g, ' ').trim() : '';

  if (normalizedSession.length > 0 && normalizedSession.length <= MAX_SESSION_TITLE_CHARS) {
    const hasLongGoal =
      trimmedGoal.length > LONG_GOAL_THRESHOLD_CHARS ||
      (trimmedGoal.length > 0 && trimmedGoal !== normalizedSession);
    return { title: normalizedSession, hasLongGoal };
  }

  const explicitTopicMatch = EXPLICIT_TOPIC_CLAUSE_RE.exec(trimmedGoal);
  const rawCandidate =
    explicitTopicMatch?.[1]?.trim() ??
    trimmedGoal
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ??
    '';

  const cleanedCandidate = stripInlineTitleMarkdown(rawCandidate);
  const title =
    cleanedCandidate.length > 0
      ? truncateConciseTitle(cleanedCandidate, MAX_DERIVED_TITLE_CHARS)
      : '토론 세션';
  const hasLongGoal =
    trimmedGoal.length > LONG_GOAL_THRESHOLD_CHARS ||
    (trimmedGoal.length > 0 && trimmedGoal !== title);

  return { title, hasLongGoal };
}
