import {
  parseSwarmMessageId,
  type SnapshotId,
  type SwarmMemberId,
  type WorkspaceId,
} from '../../shared/ids';
import { extractCleanResponseFromStreamText } from '../components/center/waveDagProjection';
import type { GatewayClient } from './gatewayClient';
import { readPersistedSnapshotOutputText } from './snapshotOutputHelpers';
import type {
  CliEngine,
  ExecutionSnapshotFilterParams,
  SwarmChannel,
  SwarmRun,
} from './types';

export interface VerifierReviewAssessment {
  readonly passed: boolean;
  readonly fixTargets: readonly string[];
  readonly rationale: string;
}

const CODE_FENCE_RE = /```[\s\S]*?```/g;
const ROSTER_MENTION_RE = /(^|[^a-zA-Z0-9_@])@([a-z0-9][a-z0-9_-]{0,23})\b/gi;

const EXPLICIT_FINAL_PASS_RE = /\bVERDICT\s*:\s*(?:PASS(?:ED)?|ACCEPTED|APPROVED)\b/i;
const REJECT_SIGNAL_RE =
  /(?:\[fix-needed\]|\[blocked\]|\bVERDICT\s*:\s*(?:REJECT(?:ED)?|BLOCK(?:ED)?|FAIL(?:ED)?|NEEDS_CHANGES|CHANGES_REQUESTED)\b|\b(?:REJECTED|NEEDS_CHANGES|CHANGES_REQUESTED)\b|수정(?:이)?\s*필요|수선(?:이)?\s*필요|보완(?:이)?\s*필요|구현(?:이)?\s*필요|추가\s*구현(?:이)?\s*필요|미구현|미완료|결함\s*발견|검증\s*실패|빌드\s*실패|테스트\s*실패)/i;
const PASS_SIGNAL_RE =
  /(?:\bVERDICT\s*:\s*(?:PASS(?:ED)?|ACCEPTED|APPROVED)\b|\b(?:ACCEPTED|APPROVED|PASS(?:ED)?)\b|검증\s*통과|이상\s*없음|승인)/i;
const TERMINAL_SYNTHESIS_HEADER_RE = /^(?:\[done\]|\[final_delivery\])\b/i;
const COORDINATOR_REDISPATCH_SIGNAL_RE =
  /(?:\bOWNED_FILES\b|\[fix-needed\]|\[redispatch\]|구현을?\s*(?:시작|진행|계속|완료)|수선하세요|수정하세요|진행하세요|수행하세요|반영하세요|추가하세요|작성하세요|착수하세요|\b(?:start\s+implementing|please\s+(?:implement|fix|repair|update)|implement\s+the\s+following)\b)/i;

function stripFencedCode(text: string): string {
  return text.replace(CODE_FENCE_RE, ' ');
}

/**
 * Extracts distinct known `@rosterName` mentions outside fenced code blocks, excluding `selfRosterName`.
 */
export function extractMentionedRosterNames(
  text: string,
  knownRosterNames: ReadonlySet<string>,
  selfRosterName: string,
): readonly string[] {
  const canonicalByLower = new Map<string, string>();
  for (const name of knownRosterNames) {
    canonicalByLower.set(name.toLowerCase(), name);
  }
  const selfLower = selfRosterName.toLowerCase();
  const prose = stripFencedCode(text);
  const found: string[] = [];
  const seen = new Set<string>();
  const matcher = new RegExp(ROSTER_MENTION_RE.source, ROSTER_MENTION_RE.flags);
  let match = matcher.exec(prose);
  while (match !== null) {
    const raw = (match[2] ?? '').toLowerCase();
    const canonical = canonicalByLower.get(raw);
    if (canonical !== undefined && raw !== selfLower && !seen.has(canonical)) {
      seen.add(canonical);
      found.push(canonical);
    }
    match = matcher.exec(prose);
  }
  return found;
}

/**
 * Determines whether `@coordinator`'s synthesis turn is issuing a follow-up wave of work
 * to existing `@worker-*` / `@helper-*` members (e.g. Phase 1 Reconnaissance -> Phase 2 Implementation)
 * rather than delivering a terminal summary.
 */
export function extractCoordinatorRedispatchTargets(params: {
  readonly synthesisText: string;
  readonly authorRosterNames: readonly string[];
  readonly coordinatorRosterName: string;
  readonly verificationPassed: boolean;
}): readonly string[] {
  const trimmed = params.synthesisText.trim();
  if (trimmed.length === 0 || TERMINAL_SYNTHESIS_HEADER_RE.test(trimmed)) {
    return [];
  }
  const prose = stripFencedCode(trimmed);
  const authorSet = new Set<string>(params.authorRosterNames);
  const mentionedAuthors = extractMentionedRosterNames(
    prose,
    authorSet,
    params.coordinatorRosterName,
  );
  if (mentionedAuthors.length === 0) {
    return [];
  }
  if (!params.verificationPassed || COORDINATOR_REDISPATCH_SIGNAL_RE.test(prose)) {
    return mentionedAuthors;
  }
  return [];
}

/**
 * Converts retrospective `@rosterName` references inside a terminal `[done]` summary
 * into inline code spans (`` `rosterName` ``) so Orchestration's board `@mention` scanner
 * does not re-queue idle members into `WAKE_QUEUED` after final synthesis.
 */
export function neutralizeTerminalBoardMentions(
  text: string,
  knownRosterNames: ReadonlySet<string>,
): string {
  if (text.length === 0 || knownRosterNames.size === 0) {
    return text;
  }
  const lowerSet = new Set<string>();
  for (const name of knownRosterNames) {
    lowerSet.add(name.toLowerCase());
  }
  return text.replace(ROSTER_MENTION_RE, (full, prefix: string, rawName: string) => {
    if (lowerSet.has(rawName.toLowerCase())) {
      return `${prefix}\`${rawName}\``;
    }
    return full;
  });
}

/**
 * Classifies a Verifier's response into approval vs defect/repair request, extracting any
 * explicitly `@mentioned` workers/helpers that must repair before re-verification.
 */
export function classifyVerifierAssessment(params: {
  readonly responseText: string;
  readonly workerRosterNames: readonly string[];
  readonly verifierRosterName: string;
}): VerifierReviewAssessment {
  const trimmed = params.responseText.trim();
  const fallbackRationale = trimmed.length > 0 ? trimmed : 'Independent verification passed.';
  if (trimmed.length === 0) {
    return { passed: true, fixTargets: [], rationale: fallbackRationale };
  }
  const prose = stripFencedCode(trimmed);
  const workerSet = new Set<string>(params.workerRosterNames);
  const mentionedWorkers = extractMentionedRosterNames(
    prose,
    workerSet,
    params.verifierRosterName,
  );
  const hasExplicitFinalPass = EXPLICIT_FINAL_PASS_RE.test(prose);
  const hasRejectSignal = REJECT_SIGNAL_RE.test(prose);
  const hasPassSignal = PASS_SIGNAL_RE.test(prose);

  if (hasRejectSignal && !hasExplicitFinalPass) {
    return {
      passed: false,
      fixTargets: mentionedWorkers.length > 0 ? mentionedWorkers : params.workerRosterNames,
      rationale: fallbackRationale,
    };
  }
  if (mentionedWorkers.length > 0 && !hasPassSignal) {
    return {
      passed: false,
      fixTargets: mentionedWorkers,
      rationale: fallbackRationale,
    };
  }
  return {
    passed: true,
    fixTargets: [],
    rationale: fallbackRationale,
  };
}

/**
 * Resolves the `#main` board wakeup header for a completed worker/helper post:
 * preserves genuine peer `@mentions` emitted by the worker, otherwise hands off directly
 * to independent Verifiers (true peer-to-peer Swarm flow) or `@coordinator`.
 */
export function buildWorkerBoardWakeupHeader(params: {
  readonly cleanOutput: string;
  readonly selfRosterName: string;
  readonly knownRosterNames: ReadonlySet<string>;
  readonly verifierRosterNames: readonly string[];
}): string {
  const existingMentions = extractMentionedRosterNames(
    params.cleanOutput,
    params.knownRosterNames,
    params.selfRosterName,
  );
  if (existingMentions.length > 0) {
    return '';
  }
  if (params.verifierRosterNames.length > 0) {
    return `${params.verifierRosterNames.map((name) => `@${name}`).join(' ')} [done]`;
  }
  return '@coordinator [done]';
}

/**
 * Resolves the `#main` board wakeup header for a completed Verifier post:
 * routes rejections directly back to the responsible workers (`[fix-needed]`),
 * and routes approvals to `@coordinator [done]`.
 */
export function buildVerifierBoardWakeupHeader(params: {
  readonly cleanOutput: string;
  readonly assessment: VerifierReviewAssessment;
  readonly selfRosterName: string;
  readonly knownRosterNames: ReadonlySet<string>;
}): string {
  const existingMentions = extractMentionedRosterNames(
    params.cleanOutput,
    params.knownRosterNames,
    params.selfRosterName,
  );
  if (!params.assessment.passed) {
    const alreadyTargetsWorker = params.assessment.fixTargets.some((target) =>
      existingMentions.includes(target),
    );
    if (alreadyTargetsWorker) {
      return '';
    }
    const targets =
      params.assessment.fixTargets.length > 0
        ? params.assessment.fixTargets.map((name) => `@${name}`).join(' ')
        : '@coordinator';
    return `${targets} [fix-needed]`;
  }
  if (existingMentions.includes('coordinator')) {
    return '';
  }
  return '@coordinator [done]';
}

const MAX_RELAY_BODY_BYTES = 100_000;
const relayUtf8Encoder = new TextEncoder();

function clampRelayUtf8Text(text: string, maxBytes: number): string {
  if (relayUtf8Encoder.encode(text).byteLength <= maxBytes) {
    return text;
  }
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (relayUtf8Encoder.encode(text.slice(0, mid)).byteLength <= maxBytes) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return `${text.slice(0, low)}…`;
}

export async function resolveAvailableCliProviders(
  client: GatewayClient,
  signal: AbortSignal,
): Promise<ReadonlySet<CliEngine> | undefined> {
  try {
    const settings = await client.getCliSettings(signal);
    const available = new Set<CliEngine>();
    for (const tool of settings.tools) {
      if (tool.executableValid && tool.loginState !== 'logged_out') {
        available.add(tool.tool);
      }
    }
    return available.size > 0 ? available : undefined;
  } catch {
    return undefined;
  }
}

export async function readCleanSwarmTurnResponse(params: {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId;
  readonly snapshotId: SnapshotId | null;
  readonly filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | null;
}): Promise<string> {
  if (params.snapshotId === null || params.filter === null) {
    return '';
  }
  const captured = await readPersistedSnapshotOutputText({
    client: params.client,
    workspaceId: params.workspaceId,
    snapshotId: params.snapshotId,
    filter: params.filter,
  });
  if (captured === null || captured.text.trim().length === 0) {
    return '';
  }
  return extractCleanResponseFromStreamText(captured.text);
}

export async function postSwarmBoardChunks(params: {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId;
  readonly swarmRunId: SwarmRun['swarmRunId'];
  readonly channelId: SwarmChannel['channelId'];
  readonly authorMemberId: SwarmMemberId | null;
  readonly wakeupHeader: string;
  readonly contentBody: string;
  readonly splitBoardChunks: (args: {
    readonly wakeupHeader: string;
    readonly contentBody: string;
    readonly singleSeparator?: '\n' | '\n\n' | undefined;
  }) => readonly string[];
  readonly wokenTracker?: Set<SwarmMemberId> | undefined;
  readonly signal: AbortSignal;
}): Promise<void> {
  const clampedBody = clampRelayUtf8Text(params.contentBody.trim(), MAX_RELAY_BODY_BYTES);
  const chunks = params.splitBoardChunks({
    wakeupHeader: params.wakeupHeader,
    contentBody: clampedBody,
    singleSeparator: '\n',
  });
  for (const body of chunks) {
    params.signal.throwIfAborted();
    const posted = await params.client.postSwarmMessage(
      params.workspaceId,
      params.swarmRunId,
      {
        messageId: parseSwarmMessageId(globalThis.crypto.randomUUID()),
        channelId: params.channelId,
        authorMemberId: params.authorMemberId,
        body,
      },
      params.signal,
    );
    if (params.wokenTracker !== undefined) {
      for (const id of posted.wokenMemberIds) {
        params.wokenTracker.add(id);
      }
      for (const id of posted.coalescedDoorbellMemberIds) {
        params.wokenTracker.add(id);
      }
    }
  }
}

