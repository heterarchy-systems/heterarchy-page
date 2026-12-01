export type SubagentActivityStatus = 'running' | 'completed' | 'failed';

export interface ParsedSubagentStream {
  readonly id: string;
  readonly engine: string;
  readonly role: string;
  readonly subagentType: string;
  readonly model: string;
  readonly status: SubagentActivityStatus;
  readonly stepCount: number;
  readonly streamText: string;
}

export interface ParsedAgentStreamWithSubagents {
  readonly mainStreamText: string;
  readonly subagents: readonly ParsedSubagentStream[];
  readonly activeSubagentCount: number;
}

interface MutableSubagentBuilder {
  readonly id: string;
  engine: string;
  role: string;
  subagentType: string;
  model: string;
  status: SubagentActivityStatus;
  stepCount: number;
  readonly lines: string[];
}

interface ParserState {
  readonly mainLines: string[];
  readonly order: string[];
  readonly byId: Map<string, MutableSubagentBuilder>;
  activeContinuationSubagentId: string | null;
}

const SUBAGENT_DETECT_RE = /^\[SUBAGENT_(?:INIT|THINKING|PLAN|RESPONSE|RESULT):/im;
const SUBAGENT_INIT_RE = /^\[SUBAGENT_INIT:([a-z0-9_-]+)\]\s+(.+)$/i;
const SUBAGENT_EVENT_RE =
  /^\[SUBAGENT_(THINKING|PLAN|RESPONSE|RESULT):([a-z0-9_-]+):([^\]\s]+)\]\s?(.*)$/i;
const MAIN_TAG_START_RE = /^\[(INIT|THINKING|PLAN|RESPONSE|RESULT|STDERR):/i;
const FAILED_STATUS_RE = /^(?:error|failed|fail|cancelled|canceled|aborted|denied|timeout)/i;

function extractHeaderToken(header: string, key: string): string | null {
  const tokenPrefix = `${key}=`;
  for (const part of header.split(/\s+/)) {
    if (part.startsWith(tokenPrefix)) {
      const value = part.slice(tokenPrefix.length).trim();
      return value.length > 0 ? value : null;
    }
  }
  return null;
}

function parseInitLineBody(rawBody: string): {
  readonly id: string;
  readonly subagentType: string;
  readonly model: string;
  readonly role: string;
} | null {
  const sepIdx = rawBody.indexOf(' :: ');
  const header = sepIdx >= 0 ? rawBody.slice(0, sepIdx).trim() : rawBody.trim();
  const rolePart = sepIdx >= 0 ? rawBody.slice(sepIdx + 4).trim() : '';
  const id = extractHeaderToken(header, 'id');
  if (id === null) {
    return null;
  }
  return {
    id,
    subagentType: extractHeaderToken(header, 'type') ?? 'custom',
    model: extractHeaderToken(header, 'model') ?? 'inherit',
    role: rolePart.length > 0 ? rolePart : id,
  };
}

function parseResultLineBody(rawBody: string): {
  readonly rawStatus: string;
  readonly status: SubagentActivityStatus;
  readonly summary: string;
} {
  const sepIdx = rawBody.indexOf(' :: ');
  const header = sepIdx >= 0 ? rawBody.slice(0, sepIdx).trim() : rawBody.trim();
  const summary = sepIdx >= 0 ? rawBody.slice(sepIdx + 4).trim() : '';
  const rawStatus = extractHeaderToken(header, 'status') ?? 'completed';
  const status: SubagentActivityStatus = FAILED_STATUS_RE.test(rawStatus) ? 'failed' : 'completed';
  return { rawStatus, status, summary };
}

function ensureSubagentBuilder(
  state: ParserState,
  id: string,
  engine: string,
): MutableSubagentBuilder {
  const existing = state.byId.get(id);
  if (existing !== undefined) {
    return existing;
  }
  const created: MutableSubagentBuilder = {
    id,
    engine,
    role: id,
    subagentType: 'custom',
    model: 'inherit',
    status: 'running',
    stepCount: 0,
    lines: [],
  };
  state.order.push(id);
  state.byId.set(id, created);
  return created;
}

function applyInitLine(state: ParserState, engine: string, body: string): void {
  const parsed = parseInitLineBody(body);
  state.activeContinuationSubagentId = null;
  if (parsed === null) {
    return;
  }
  const builder = ensureSubagentBuilder(state, parsed.id, engine);
  builder.engine = engine;
  builder.role = parsed.role;
  builder.subagentType = parsed.subagentType;
  builder.model = parsed.model;
}

function applySubagentEventLine(
  state: ParserState,
  tag: string,
  engine: string,
  subagentId: string,
  text: string,
): void {
  const builder = ensureSubagentBuilder(state, subagentId, engine);
  if (tag === 'RESULT') {
    const res = parseResultLineBody(text);
    builder.status = res.status;
    const summarySuffix = res.summary.length > 0 ? ` :: ${res.summary}` : '';
    builder.lines.push(`[RESULT:${engine}] status=${res.rawStatus} thinking_tokens=0${summarySuffix}`);
    state.activeContinuationSubagentId = null;
    return;
  }
  builder.stepCount += 1;
  builder.lines.push(`[${tag}:${engine}] ${text}`);
  state.activeContinuationSubagentId = tag === 'THINKING' || tag === 'RESPONSE' ? subagentId : null;
}

function processRawStreamLine(state: ParserState, rawLine: string): void {
  const initMatch = SUBAGENT_INIT_RE.exec(rawLine);
  if (initMatch !== null) {
    applyInitLine(state, (initMatch[1] ?? 'cli').toLowerCase(), initMatch[2] ?? '');
    return;
  }
  const eventMatch = SUBAGENT_EVENT_RE.exec(rawLine);
  if (eventMatch !== null) {
    const tag = (eventMatch[1] ?? '').toUpperCase();
    const engine = (eventMatch[2] ?? 'cli').toLowerCase();
    const subagentId = eventMatch[3] ?? '';
    applySubagentEventLine(state, tag, engine, subagentId, eventMatch[4] ?? '');
    return;
  }
  if (MAIN_TAG_START_RE.test(rawLine)) {
    state.activeContinuationSubagentId = null;
    state.mainLines.push(rawLine);
    return;
  }
  if (state.activeContinuationSubagentId !== null) {
    state.byId.get(state.activeContinuationSubagentId)?.lines.push(rawLine);
    return;
  }
  state.mainLines.push(rawLine);
}

/**
 * Separates `[SUBAGENT_*]` wire blocks emitted by `heterarchy-orchestration` from the parent
 * agent's main stream while reconstructing per-subagent `[THINKING]/[PLAN]/[RESPONSE]/[RESULT]`
 * timelines suitable for `StreamCatchupRenderer`.
 */
export function parseSubagentStream(rawText: string): ParsedAgentStreamWithSubagents {
  if (!SUBAGENT_DETECT_RE.test(rawText)) {
    return {
      mainStreamText: rawText,
      subagents: [],
      activeSubagentCount: 0,
    };
  }

  const state: ParserState = {
    mainLines: [],
    order: [],
    byId: new Map(),
    activeContinuationSubagentId: null,
  };

  for (const rawLine of rawText.split('\n')) {
    processRawStreamLine(state, rawLine);
  }

  const subagents: ParsedSubagentStream[] = [];
  let activeSubagentCount = 0;
  for (const id of state.order) {
    const builder = state.byId.get(id);
    if (builder === undefined) {
      continue;
    }
    if (builder.status === 'running') {
      activeSubagentCount += 1;
    }
    subagents.push({
      id: builder.id,
      engine: builder.engine,
      role: builder.role,
      subagentType: builder.subagentType,
      model: builder.model,
      status: builder.status,
      stepCount: builder.stepCount,
      streamText: builder.lines.join('\n'),
    });
  }

  return {
    mainStreamText: state.mainLines.join('\n'),
    subagents,
    activeSubagentCount,
  };
}
