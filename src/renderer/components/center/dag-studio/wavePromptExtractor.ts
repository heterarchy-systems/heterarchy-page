import type { ChatOrchestrationCardView, DagRunEventView } from '../../types/uiModels';
import { parseSubagentStream } from '../subagentStreamParser';

const CONTEXT_CHUNK_HEADER_RE = /\[실행 계획 컨텍스트\s+\d+\/\d+\]\r?\n?/;
const WAKEUP_SENTINEL = 'Return your findings as your CLI response.';
const PRIOR_STAGE_MARKER = '\n\n[PRIOR VERIFIED STAGE CONTEXT — RESUMING FROM STAGE ';
const PRIOR_CONTEXT_MARKER = '\n\n[PRIOR CONTEXT]\n';
const AUTONOMOUS_DAG_BRIEF_SUFFIX_MARKER =
  '\n[HETERARCHY DAG HARNESS CONTRACT] Autonomous 3-Wave Pipeline:';
const OBJECTIVE_LINE_RE = /^([a-z0-9_-]+):\s+(.+)$/i;
const MENTION_PREFIX_RE = /^@(?:coordinator|all)\r?\n/;
const STREAM_STRUCTURED_TAG_RE = /^\[(INIT|THINKING|PLAN|RESPONSE|RESULT|STDERR):/im;
const STREAM_RESPONSE_LINE_RE = /^\[RESPONSE:[a-z0-9_-]+\]\s?(.*)$/i;
const STREAM_NON_RESPONSE_TAG_RE = /^\[(INIT|THINKING|PLAN|RESULT|STDERR):/i;

function recordObjectiveLine(objectives: Map<string, string>, rawLine: string): void {
  const match = OBJECTIVE_LINE_RE.exec(rawLine.trim());
  const handle = match?.[1];
  const objective = match?.[2];
  if (handle !== undefined && objective !== undefined && !objectives.has(handle)) {
    objectives.set(handle, objective.trim());
  }
}

export function parseObjectivesFromRunEvents(
  events: readonly DagRunEventView[],
): ReadonlyMap<string, string> {
  const objectives = new Map<string, string>();
  for (const evt of events) {
    for (const rawLine of evt.body.split(/\r?\n/)) {
      recordObjectiveLine(objectives, rawLine);
    }
  }
  return objectives;
}

export function parseMemberOutputsFromRunEvents(
  events: readonly DagRunEventView[],
): ReadonlyMap<string, string> {
  const outputs = new Map<string, string>();
  const ordered = events.slice().sort((a, b) => a.seq - b.seq);
  for (const evt of ordered) {
    const author = evt.authorName.trim();
    const body = evt.body.trim();
    if (evt.authorKind !== 'SYSTEM' && author.length > 0 && author !== 'operator' && body.length > 0) {
      outputs.set(author, body);
    }
  }
  return outputs;
}

function stripMarkerSuffix(text: string, marker: string): string {
  const idx = text.indexOf(marker);
  return idx >= 0 ? text.slice(0, idx) : text;
}

function stripTrailingPriorStageContext(prompt: string): string {
  const withoutStage = stripMarkerSuffix(prompt, PRIOR_STAGE_MARKER);
  const withoutPrior = stripMarkerSuffix(withoutStage, PRIOR_CONTEXT_MARKER);
  return stripMarkerSuffix(withoutPrior, AUTONOMOUS_DAG_BRIEF_SUFFIX_MARKER).trim();
}

function nonEmptyOrNull(value: string): string | null {
  return value.length > 0 ? value : null;
}

function extractChunkedContextPrompt(candidates: readonly DagRunEventView[]): string | null {
  const slices: string[] = [];
  for (const evt of candidates) {
    const match = CONTEXT_CHUNK_HEADER_RE.exec(evt.body);
    if (match === null) {
      continue;
    }
    const afterMarker = evt.body.slice(match.index + match[0].length);
    if (afterMarker.length > 0) {
      slices.push(afterMarker);
    }
  }
  return nonEmptyOrNull(stripTrailingPriorStageContext(slices.join('\n')));
}

/**
 * Recovers the original user/plan execution prompt from persisted DAG-run events
 * (handling both single-message wakeup headers and multi-chunk `[실행 계획 컨텍스트 k/N]` posts)
 * so restarting a failed DAG stage after app reload never falls back to a short header title.
 */
export function extractPromptFromDagRunEvents(
  events: readonly DagRunEventView[],
): string | null {
  if (events.length === 0) {
    return null;
  }
  const initialEvents = events.filter(
    (evt) => evt.authorKind === 'SYSTEM' || evt.authorName === 'operator' || evt.authorName.length === 0,
  );
  const candidates = (initialEvents.length > 0 ? initialEvents : events)
    .slice()
    .sort((a, b) => a.seq - b.seq);

  if (candidates.some((evt) => CONTEXT_CHUNK_HEADER_RE.test(evt.body))) {
    return extractChunkedContextPrompt(candidates);
  }

  const firstBody = candidates[0]?.body ?? '';
  const sentinelIdx = firstBody.indexOf(WAKEUP_SENTINEL);
  if (sentinelIdx >= 0) {
    return nonEmptyOrNull(
      stripTrailingPriorStageContext(firstBody.slice(sentinelIdx + WAKEUP_SENTINEL.length)),
    );
  }

  const mentionMatch = MENTION_PREFIX_RE.exec(firstBody);
  if (mentionMatch !== null) {
    return nonEmptyOrNull(stripTrailingPriorStageContext(firstBody.slice(mentionMatch[0].length)));
  }

  return nonEmptyOrNull(stripTrailingPriorStageContext(firstBody));
}

function stepResponseExtraction(
  line: string,
  inResponse: boolean,
  responseLines: string[],
): boolean {
  const responseMatch = STREAM_RESPONSE_LINE_RE.exec(line);
  if (responseMatch !== null) {
    const body = responseMatch[1] ?? '';
    if (body.trim() !== 'agent_response') {
      responseLines.push(body);
      return true;
    }
    return inResponse;
  }
  if (STREAM_NON_RESPONSE_TAG_RE.test(line)) {
    return false;
  }
  if (inResponse) {
    responseLines.push(line);
  }
  return inResponse;
}

/**
 * Extracts clean verbatim `[RESPONSE]` deliverable text from a captured CLI stream buffer,
 * stripping `[SUBAGENT_*]`, `[INIT]`, `[THINKING]`, `[PLAN]`, `[RESULT]`, and `[STDERR]` noise.
 * Returns plain unstructured text unchanged.
 */
export function extractCleanResponseFromStreamText(rawText: string): string {
  const withoutSubagents = parseSubagentStream(rawText).mainStreamText;
  if (!STREAM_STRUCTURED_TAG_RE.test(withoutSubagents)) {
    return withoutSubagents.trim();
  }
  const responseLines: string[] = [];
  let inResponse = false;
  for (const line of withoutSubagents.split('\n')) {
    inResponse = stepResponseExtraction(line, inResponse, responseLines);
  }
  return responseLines.join('\n').trim();
}

export function findLatestDagOrchestrationCard(
  messages: readonly { readonly orchestrationCard?: ChatOrchestrationCardView | undefined }[] | undefined,
): ChatOrchestrationCardView | undefined {
  if (messages === undefined) {
    return undefined;
  }
  for (let idx = messages.length - 1; idx >= 0; idx -= 1) {
    const candidate = messages[idx]?.orchestrationCard;
    if (candidate !== undefined && candidate.agents.length > 0) {
      return candidate;
    }
  }
  return undefined;
}
