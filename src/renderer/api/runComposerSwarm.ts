import {
  createRequestId,
  parseActivityId,
  parseGoalId,
  parseNodeId,
  parseScopeRevision,
  parseSha256Hex,
  parseSnapshotId,
  parseSwarmMemberId,
  type ActivityId,
  type SnapshotId,
} from '../../shared/ids';
import {
  looksLikeRawSynthesisJson,
  unwrapPlanPromptText,
} from '../components/center/synthesisMarkdownUtils';
import {
  isExcludedBenchmarkModelId,
  migrateRetiredBenchmarkModelId,
} from '../config/modelCatalog';
import { sanitizePromptModelPrescriptions } from '../config/modelPromptSanitizer';
import { i18n } from '../i18n';
import { normalizeSwarmRosterEntry } from '../config/slotRosterRules';
import {
  appendAutonomousDagCoordinatorBrief,
  dispatchAutonomousCoordinatorLifecycle,
} from './autonomousDagWaveDriver';
import type { AutonomousTurnResult } from './autonomousSwarmDriver';
import {
  discoverForgeLeaseIfApplicable,
  type ResolvedForgeLeaseContext,
} from './forgeLeaseDiscovery';
import { runStagedDagWavesAndSettle } from './swarmSettlement';
import type { GatewayClient } from './gatewayClient';
import { handleSwarmTurnDispatchError } from './swarmTurnRecovery';
import {
  bootstrapRosterAndMessagesOrAbort,
  computeRosterVerifierQuorum,
  resolveRosterProfilesByMemberId,
} from './swarmRosterIdentity';
import { countExplicitWorkerSlicesInProse } from './swarmWorkerBriefIsolation';
import { swarmSnapshotFilter } from './swarmSnapshot';
import {
  buildAutonomousCoordinatorRosterSlot,
  buildForgeSwarmTurnDispatchRequest,
  buildStandaloneSwarmTurnDispatchRequest,
} from './swarmTurnDispatchPayload';
import type {
  AddSwarmMemberRequest,
  AgentProfile,
  CliEngine,
  ComposerAgentSlotSpec,
  ComposerApprovalMode,
  ComposerSlotRole,
  ExecutionPreference,
  ExecutionSnapshotFilterParams,
  ForgePrincipalKind,
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
  SwarmChannel,
  SwarmDispatchTurnResponse,
  SwarmExecutionPermissions,
  SwarmRun,
  SwarmRunMode,
} from './types';

export type { ComposerAgentSlotSpec, ComposerApprovalMode, ComposerSlotRole };

export interface ComposerSwarmAuthority {
  readonly writerLeaseId: string;
  readonly expectedLeaseRevision: string;
  readonly participantId: string;
}

export interface ComposerDagTarget {
  readonly goalId: string;
  readonly nodeId: string;
  readonly declaredWriteManifestBlake3Hex: string;
}

const DEFAULT_MANIFEST_BLAKE3_HEX = 'b'.repeat(64);
const DEFAULT_BASELINE_COMMIT_OID = 'a'.repeat(40);
const MAX_COMPOSER_SWARM_AGENTS = 12;

export const MAX_BOARD_CHUNK_BYTES = 15_000;
export const MAX_BOARD_MESSAGE_CHUNKS = 8;
export const MAX_BOARD_TOTAL_BYTES = MAX_BOARD_CHUNK_BYTES * MAX_BOARD_MESSAGE_CHUNKS;

const boardUtf8Encoder = new TextEncoder();

function utf8ByteLength(text: string): number {
  return boardUtf8Encoder.encode(text).byteLength;
}

function fitTextWithinUtf8Bytes(text: string, maxBytes: number): string {
  if (utf8ByteLength(text) <= maxBytes) {
    return text;
  }
  const suffix = '…';
  const suffixBytes = utf8ByteLength(suffix);
  const target = Math.max(0, maxBytes - suffixBytes);
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (utf8ByteLength(text.slice(0, mid)) <= target) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return `${text.slice(0, low)}${suffix}`;
}

function splitLongLineByUtf8Bytes(line: string, maxBytes: number): readonly string[] {
  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const cp of line) {
    const cpBytes = utf8ByteLength(cp);
    if (current.length > 0 && currentBytes + cpBytes > maxBytes) {
      parts.push(current);
      current = cp;
      currentBytes = cpBytes;
    } else {
      current += cp;
      currentBytes += cpBytes;
    }
  }
  if (current.length > 0) {
    parts.push(current);
  }
  return parts;
}

function splitTextByUtf8Lines(text: string, maxBytes: number): readonly string[] {
  if (text.length === 0) {
    return [''];
  }
  if (utf8ByteLength(text) <= maxBytes) {
    return [text];
  }
  const lines = text.split('\n');
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;

  const flushCurrent = (): void => {
    if (current.length > 0) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
    }
  };

  for (const line of lines) {
    const lineBytes = utf8ByteLength(line);
    if (lineBytes > maxBytes) {
      flushCurrent();
      for (const part of splitLongLineByUtf8Bytes(line, maxBytes)) {
        chunks.push(part);
      }
      continue;
    }
    const separatorBytes = current.length > 0 ? 1 : 0;
    if (current.length > 0 && currentBytes + separatorBytes + lineBytes > maxBytes) {
      flushCurrent();
    }
    if (current.length > 0) {
      current += `\n${line}`;
      currentBytes += 1 + lineBytes;
    } else {
      current = line;
      currentBytes = lineBytes;
    }
  }
  flushCurrent();
  return chunks.length > 0 ? chunks : [''];
}

function buildBoardLimitError(stagedDagWaves: boolean): Error {
  return new Error(i18n.t(stagedDagWaves ? 'swarm.run.boardLimitDag' : 'swarm.run.boardLimitSwarm'));
}

/**
 * Splits a Swarm/DAG board message into UTF-8 line/codepoint-safe chunks (`<= 15,000` bytes each,
 * safely beneath SQLite's `16,384`-byte `CHECK` constraint) up to `MAX_BOARD_MESSAGE_CHUNKS` (8).
 *
 * - Single-chunk payloads preserve exact original formatting for 100% backward compatibility.
 * - Multi-chunk payloads post context chunks `1/K .. (K-1)/K` first and place the `@all`/`@coordinator`
 *   wakeup header on the final chunk `K/K` so awakened agents receive every preceding board sequence.
 */
export function splitBoardBodyIntoChunks(params: {
  readonly wakeupHeader: string;
  readonly contentBody: string;
  readonly singleSeparator?: '\n' | '\n\n' | undefined;
  readonly stagedDagWaves?: boolean | undefined;
  readonly maxChunkBytes?: number | undefined;
  readonly maxChunks?: number | undefined;
}): readonly string[] {
  const maxChunkBytes = params.maxChunkBytes ?? MAX_BOARD_CHUNK_BYTES;
  const maxChunks = params.maxChunks ?? MAX_BOARD_MESSAGE_CHUNKS;
  const maxTotalBytes = maxChunkBytes * maxChunks;
  const separator = params.singleSeparator ?? '\n\n';
  const stagedDagWaves = params.stagedDagWaves === true;
  const trimmedHeader = params.wakeupHeader.trim();
  const singleBody =
    trimmedHeader.length > 0
      ? `${trimmedHeader}${separator}${params.contentBody}`
      : params.contentBody;

  const totalBytes = utf8ByteLength(singleBody);
  if (totalBytes <= maxChunkBytes) {
    return [singleBody];
  }
  if (totalBytes > maxTotalBytes) {
    throw buildBoardLimitError(stagedDagWaves);
  }

  const maxPrefixBytes = utf8ByteLength(
    `[실행 계획 컨텍스트 ${String(maxChunks)}/${String(maxChunks)}]\n`,
  );
  const normalBudget = Math.max(256, maxChunkBytes - maxPrefixBytes);
  const wakeupBlock = trimmedHeader.length > 0 ? `${trimmedHeader}\n\n` : '';
  const wakeupBlockBytes = utf8ByteLength(wakeupBlock);
  const lastBudget = maxChunkBytes - wakeupBlockBytes - maxPrefixBytes;

  const rawSlices = [...splitTextByUtf8Lines(params.contentBody, normalBudget)];

  if (trimmedHeader.length > 0 && lastBudget < 128) {
    if (
      utf8ByteLength(trimmedHeader) + maxPrefixBytes + 2 > maxChunkBytes ||
      rawSlices.length + 1 > maxChunks
    ) {
      throw buildBoardLimitError(stagedDagWaves);
    }
    const totalChunks = rawSlices.length + 1;
    const contextChunks = rawSlices.map(
      (slice, index) => `[실행 계획 컨텍스트 ${String(index + 1)}/${String(totalChunks)}]\n${slice}`,
    );
    return [
      ...contextChunks,
      `${trimmedHeader}\n\n[실행 계획 컨텍스트 ${String(totalChunks)}/${String(totalChunks)}]`,
    ];
  }

  const lastSlice = rawSlices.at(-1);
  if (lastSlice !== undefined && trimmedHeader.length > 0 && utf8ByteLength(lastSlice) > lastBudget) {
    rawSlices.pop();
    rawSlices.push(...splitTextByUtf8Lines(lastSlice, lastBudget));
  }

  if (rawSlices.length > maxChunks) {
    throw buildBoardLimitError(stagedDagWaves);
  }

  const totalChunks = rawSlices.length;
  return rawSlices.map((slice, index) => {
    const label = `[실행 계획 컨텍스트 ${String(index + 1)}/${String(totalChunks)}]\n`;
    if (index === totalChunks - 1 && trimmedHeader.length > 0) {
      return `${trimmedHeader}\n\n${label}${slice}`;
    }
    return `${label}${slice}`;
  });
}

export async function resolveComposerDagTarget(
  client: GatewayClient,
  scope: ForgeWorkspaceScope,
  target?: ComposerDagTarget | null,
  signal?: AbortSignal,
): Promise<SwarmRunMode> {
  const rawGoalId = target?.goalId.trim() ?? '';
  const rawNodeId = target?.nodeId.trim() ?? '';
  const rawManifestHex = target?.declaredWriteManifestBlake3Hex.trim() ?? '';

  if (rawGoalId.length === 0) {
    return { kind: 'STANDALONE', hybridTarget: null };
  }

  if (rawNodeId.length > 0 && rawManifestHex.length > 0) {
    const goalId = parseGoalId(rawGoalId);
    const nodeId = parseNodeId(rawNodeId);
    const declaredWriteManifestBlake3Hex = parseSha256Hex(rawManifestHex);
    if (/^0+$/.test(declaredWriteManifestBlake3Hex)) {
      throw new Error(i18n.t('swarm.run.invalidManifestDigest'));
    }
    const dag = await client.readCurrentDag(scope, goalId, signal);
    if (
      !dag.found ||
      dag.goal_id !== goalId ||
      !dag.nodes.some((node) => node.node_id === nodeId && node.lifecycle === 'active')
    ) {
      throw new Error(i18n.t('swarm.run.selectActiveNode'));
    }
    return {
      kind: 'DAG_NODE_HYBRID',
      hybridTarget: {
        goalId,
        nodeId,
        dagRevision: dag.dag_revision,
        declaredWriteManifestBlake3Hex,
      },
    };
  }

  try {
    const goalId = parseGoalId(rawGoalId);
    const dag = await client.readCurrentDag(scope, goalId, signal);
    if (!dag.found || dag.goal_id !== goalId) {
      return { kind: 'STANDALONE', hybridTarget: null };
    }
    const activeNode =
      (rawNodeId.length > 0
        ? dag.nodes.find((node) => node.node_id === rawNodeId && node.lifecycle === 'active')
        : undefined) ?? dag.nodes.find((node) => node.lifecycle === 'active');
    if (activeNode === undefined) {
      return { kind: 'STANDALONE', hybridTarget: null };
    }
    const declaredWriteManifestBlake3Hex =
      rawManifestHex.length > 0 && !/^0+$/.test(rawManifestHex)
        ? parseSha256Hex(rawManifestHex)
        : parseSha256Hex(DEFAULT_MANIFEST_BLAKE3_HEX);
    return {
      kind: 'DAG_NODE_HYBRID',
      hybridTarget: {
        goalId,
        nodeId: activeNode.node_id,
        dagRevision: dag.dag_revision,
        declaredWriteManifestBlake3Hex,
      },
    };
  } catch {
    return { kind: 'STANDALONE', hybridTarget: null };
  }
}

export interface ComposerSwarmMember {
  readonly memberId: AddSwarmMemberRequest['memberId'];
  readonly rosterName: string;
  readonly role: AddSwarmMemberRequest['roleKind'];
  readonly objective: string;
  readonly provider?: CliEngine | undefined;
  readonly modelId?: string | undefined;
  readonly effect?: string | undefined;
  readonly writeFiles?: readonly string[] | undefined;
  readonly allowSubagents?: boolean | undefined;
}

export interface ComposerSwarmObserver {
  onCreateRequested(): void;
  /** Await durable execution ownership evidence before any roster or turn dispatch follows run creation. */
  onRunCreated?(run: SwarmRun): Promise<void>;
  onRun(run: SwarmRun, members: readonly ComposerSwarmMember[]): void;
  onSnapshot(
    member: ComposerSwarmMember,
    snapshotId: SnapshotId,
    filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>,
  ): void;
  onOutcome(
    member: ComposerSwarmMember,
    status: 'DONE' | 'FAILED' | 'UNKNOWN',
    detail?: string,
  ): void;
}

export interface ComposerSwarmParams {
  readonly client: GatewayClient;
  readonly scope: ForgeWorkspaceScope;
  readonly registeredScope?: RegisteredWorkspaceScope | null | undefined;
  readonly authority?: ComposerSwarmAuthority | undefined;
  readonly mode: SwarmRunMode;
  readonly count: number;
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
  readonly prompt: string;
  readonly observer: ComposerSwarmObserver;
  readonly signal: AbortSignal;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly workspaceHostPath?: string | null | undefined;
  readonly stagedDagWaves?: boolean | undefined;
  /**
   * Optional 0-based wave index (`0` = Stage 1 Coordinator, `1` = Stage 2 Workers,
   * `2` = Stage 3 Verifiers) from which to resume staged DAG execution without
   * re-dispatching already verified upstream stages.
   */
  readonly startFromWaveIndex?: number | undefined;
  /**
   * Completed upstream stage outputs carried forward into the board brief when
   * retrying/resuming from Stage 2 or Stage 3.
   */
  readonly priorWaveContext?: string | undefined;
  /**
   * When true (Heterarchy Swarm autonomous mode), spawns only the user-chosen `@coordinator`
   * with `maxMembers = count` (`1..12` upper bound) and embeds the autonomous right-sizing
   * and allowed-model selection contract so the Coordinator recruits only needed agents.
   */
  readonly autonomousCoordinator?: boolean | undefined;
}

/**
 * Formats an Antigravity-inspired structured Swarm mission brief with explicit
 * sub-task decomposition, verification checklist, and board synthesis guidance.
 */
export function buildAutonomousSwarmCoordinatorBrief(params: {
  readonly prompt: string;
  readonly maxMembers: number;
  readonly priorContext?: string | undefined;
}): string {
  const sections: string[] = [
    params.prompt.trim(),
    '',
    'EXECUTION PROTOCOL:',
    `- Decompose the goal into clear, disjoint sub-tasks before recruiting specialists (cap: ${String(params.maxMembers)} agents).`,
    '- Assign each worker explicit file ownership, done criteria, and verification checks.',
    '- Require independent verification before closing; report concise board synthesis with changed files and test receipts.',
  ];
  const prior = params.priorContext?.trim() ?? '';
  if (prior.length > 0) {
    sections.push('', 'PRIOR VERIFIED CONTEXT:', prior);
  }
  return sections.join('\n');
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

const FALLBACK_MODEL_CATALOG: readonly {
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
}[] = [
  { provider: 'codex', modelId: 'gpt-6.2-astra', effect: 'high' },
  { provider: 'codex', modelId: 'gpt-6.2-sol', effect: 'xhigh' },
  { provider: 'codex', modelId: 'gpt-6-luna', effect: 'max' },
  { provider: 'claude', modelId: 'claude-fable-5-2', effect: 'high' },
  { provider: 'claude', modelId: 'claude-opus-5-5', effect: 'high' },
  { provider: 'claude', modelId: 'claude-sonnet-5-5', effect: 'high' },
  { provider: 'claude', modelId: 'claude-haiku-5-5', effect: 'medium' },
  { provider: 'agy', modelId: 'agy/claude-opus-5-5', effect: 'high' },
  { provider: 'agy', modelId: 'agy/claude-sonnet-5-5', effect: 'high' },
  { provider: 'agy', modelId: 'gemini-4-argon', effect: 'high' },
  { provider: 'agy', modelId: 'gemini-4-hydrogen', effect: 'xhigh' },
  { provider: 'agy', modelId: 'gemini-4-carbon', effect: 'high' },
  { provider: 'agy', modelId: 'gemini-4-neon', effect: 'high' },
];

export function isComposerModelExcluded(
  modelId: string,
  excludedModelIds: readonly string[] | undefined,
): boolean {
  return isExcludedBenchmarkModelId(modelId, excludedModelIds);
}

export function mapApprovalModeToWire(
  approvalMode?: ComposerApprovalMode,
): 'read-only' | 'workspace-write' | 'full-access' | undefined {
  if (approvalMode === 'full_access') {
    return 'full-access';
  }
  if (approvalMode === 'approve_for_me') {
    return 'workspace-write';
  }
  if (approvalMode === 'ask_for_approval') {
    return 'read-only';
  }
  return undefined;
}

export function resolveSwarmExecutionPermissions(
  approvalMode?: ComposerApprovalMode,
): SwarmExecutionPermissions {
  if (approvalMode === 'full_access') {
    return {
      allowWorkspaceWrite: true,
      allowLocalShell: true,
      allowNetwork: true,
    };
  }
  if (approvalMode === 'ask_for_approval') {
    return {
      allowWorkspaceWrite: false,
      allowLocalShell: false,
      allowNetwork: false,
    };
  }
  return {
    allowWorkspaceWrite: true,
    allowLocalShell: true,
    allowNetwork: false,
  };
}

function requireId(value: string, label: string): string {
  const id = value.trim().toLowerCase();
  if (!UUID.test(id) || id === NIL_UUID) {
    throw new Error(i18n.t('swarm.run.requireUuid', { label }));
  }
  return id;
}

function resolveParticipantId(rawParticipantId: string | undefined): string {
  const candidate = (rawParticipantId ?? '').trim().toLowerCase();
  if (UUID.test(candidate) && candidate !== NIL_UUID) {
    return candidate;
  }
  return globalThis.crypto.randomUUID().toLowerCase();
}

function isSignalAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

function waitToInspect(signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const finish = (): void => {
      globalThis.clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve(!signal.aborted);
    };
    const timer = globalThis.setTimeout(finish, 700);
    signal.addEventListener('abort', finish, { once: true });
  });
}

interface ResolvedRosterSlot extends ComposerSwarmMember {
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
}

function defaultObjectiveForRole(
  role: AddSwarmMemberRequest['roleKind'],
  index: number,
): string {
  if (role === 'coordinator') {
    return 'Frame the goal, identify decision criteria, and propose a conclusion.';
  }
  if (role === 'verifier') {
    return 'Test the claims and cite counterexamples or gaps in evidence.';
  }
  return `Independently investigate the goal and report evidence for angle ${String(index)}.`;
}

function resolveAllowedModelForSlot(
  requested: { readonly provider: CliEngine; readonly modelId: string; readonly effect: string },
  defaultFallback: { readonly provider: CliEngine; readonly modelId: string; readonly effect: string },
  allSlots: readonly ComposerAgentSlotSpec[] | undefined,
  excludedModelIds: readonly string[] | undefined,
): { readonly provider: CliEngine; readonly modelId: string; readonly effect: string } {
  if (!isComposerModelExcluded(requested.modelId, excludedModelIds)) {
    return requested;
  }
  if (!isComposerModelExcluded(defaultFallback.modelId, excludedModelIds)) {
    return defaultFallback;
  }
  if (allSlots !== undefined) {
    const allowedPeer = allSlots.find(
      (peer) => !isComposerModelExcluded(peer.modelId, excludedModelIds),
    );
    if (allowedPeer !== undefined) {
      return {
        provider: allowedPeer.provider,
        modelId: allowedPeer.modelId,
        effect: allowedPeer.effect,
      };
    }
  }
  const sameProviderFallback = FALLBACK_MODEL_CATALOG.find(
    (entry) =>
      entry.provider === requested.provider &&
      !isComposerModelExcluded(entry.modelId, excludedModelIds),
  );
  if (sameProviderFallback !== undefined) {
    return sameProviderFallback;
  }
  const anyFallback = FALLBACK_MODEL_CATALOG.find(
    (entry) => !isComposerModelExcluded(entry.modelId, excludedModelIds),
  );
  if (anyFallback !== undefined) {
    return anyFallback;
  }
  throw new Error(i18n.t('swarm.run.excludedModel', { model: requested.modelId }));
}

function buildResolvedRoster(params: {
  readonly count: number;
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
  readonly agentSlots: readonly ComposerAgentSlotSpec[] | undefined;
  readonly excludedModelIds: readonly string[] | undefined;
}): readonly ResolvedRosterSlot[] {
  const { count, provider, effect, agentSlots, excludedModelIds } = params;
  const modelId = migrateRetiredBenchmarkModelId(params.modelId);
  const defaultSpec = { provider, modelId, effect };

  if (agentSlots !== undefined && agentSlots.length > 0) {
    if (agentSlots.length > MAX_COMPOSER_SWARM_AGENTS) {
      throw new Error(i18n.t('swarm.run.maxAgents', { max: MAX_COMPOSER_SWARM_AGENTS }));
    }
    const roleCounts: Record<AddSwarmMemberRequest['roleKind'], number> = {
      coordinator: 0,
      worker: 0,
      helper: 0,
      verifier: 0,
      monitor: 0,
    };
    const usedNames = new Set<string>();
    return agentSlots.map((slot, index) => {
      const resolvedModel = resolveAllowedModelForSlot(
        {
          provider: slot.provider,
          modelId: migrateRetiredBenchmarkModelId(slot.modelId),
          effect: slot.effect,
        },
        defaultSpec,
        agentSlots,
        excludedModelIds,
      );
      const { role, rosterName } = normalizeSwarmRosterEntry({
        slotRole: slot.role,
        rawRosterName: slot.rosterName,
        index,
        total: agentSlots.length,
        roleCounts,
        usedNames,
      });
      const objective =
        slot.objective !== undefined && slot.objective.trim().length > 0
          ? slot.objective.trim()
          : defaultObjectiveForRole(role, index);
      return {
        memberId: parseSwarmMemberId(globalThis.crypto.randomUUID()),
        rosterName,
        role,
        objective,
        provider: resolvedModel.provider,
        modelId: resolvedModel.modelId,
        effect: resolvedModel.effect,
        ...(slot.writeFiles !== undefined ? { writeFiles: slot.writeFiles } : {}),
        allowSubagents: slot.allowSubagents === true,
      };
    });
  }

  if (count < 1) {
    throw new Error(i18n.t('swarm.run.noAgents'));
  }
  if (count > MAX_COMPOSER_SWARM_AGENTS) {
    throw new Error(i18n.t('swarm.run.maxAgents', { max: MAX_COMPOSER_SWARM_AGENTS }));
  }
  if (isComposerModelExcluded(modelId, excludedModelIds)) {
    throw new Error(i18n.t('swarm.run.excludedModel', { model: modelId }));
  }

  return Array.from({ length: count }, (_, index) => {
    const role: AddSwarmMemberRequest['roleKind'] =
      index === 0 ? 'coordinator' : index === count - 1 ? 'verifier' : 'worker';
    const rosterName =
      index === 0 ? 'coordinator' : index === count - 1 ? 'verifier' : `worker-${String(index)}`;
    return {
      memberId: parseSwarmMemberId(globalThis.crypto.randomUUID()),
      rosterName,
      role,
      objective: defaultObjectiveForRole(role, index),
      provider,
      modelId,
      effect,
      allowSubagents: false,
    };
  });
}

function reportTurn(
  receipt: SwarmDispatchTurnResponse,
  member: ComposerSwarmMember,
  run: SwarmRun,
  profile: AgentProfile,
  preference: ExecutionPreference,
  observer: ComposerSwarmObserver,
): 'DONE' | 'FAILED' | 'UNKNOWN' {
  const snapshot = receipt.committedSnapshot;
  const filter = swarmSnapshotFilter(run, receipt.wakeupBatch.member);
  if (
    snapshot.goalId !== filter.goalId ||
    snapshot.dagRevision !== filter.dagRevision ||
    snapshot.nodeId !== filter.nodeId ||
    snapshot.assignmentId !== filter.assignmentId ||
    snapshot.attempt !== filter.attempt ||
    snapshot.profileId !== profile.profileId ||
    snapshot.resolvedEngine !== preference.cliEngine ||
    snapshot.resolvedModel !== preference.preferredModel ||
    snapshot.resolvedReasoning !== preference.preferredReasoning
  ) {
    throw new Error(i18n.t('swarm.run.receiptMismatch'));
  }
  observer.onSnapshot(member, snapshot.snapshotId, filter);
  const supervision = receipt.supervision;
  if (
    receipt.disposition.kind === 'COMPLETED' &&
    supervision.status === 'EXITED' &&
    supervision.ledger.state.status === 'EXITED' &&
    supervision.ledger.state.exitCode === 0
  ) {
    observer.onOutcome(member, 'DONE');
    return 'DONE';
  }
  const outcome: 'FAILED' | 'UNKNOWN' = supervision.status === 'UNKNOWN' ? 'UNKNOWN' : 'FAILED';
  observer.onOutcome(
    member,
    outcome,
    supervision.unknownReason ?? receipt.disposition.kind,
  );
  return outcome;
}

function isRegisteredScopeCurrent(
  registered: RegisteredWorkspaceScope | null | undefined,
  scope: ForgeWorkspaceScope,
): boolean {
  return (
    registered !== null &&
    registered !== undefined &&
    registered.active &&
    registered.workspaceId === scope.workspace_id &&
    registered.workspaceRevision === scope.workspace_revision &&
    registered.locationId === scope.locator.location_id &&
    registered.locationRevision === scope.locator.expected_revision
  );
}

interface SwarmRosterAndBoardPlan {
  readonly roster: readonly ResolvedRosterSlot[];
  readonly boardChunks: readonly string[];
  readonly maxMembers: number;
  readonly maxSpawnDepth: number;
  readonly maxTotalTurns: number;
}

interface BuildSwarmRosterAndBoardParams {
  readonly autonomousCoordinator: boolean;
  readonly count: number;
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
  readonly agentSlots: readonly ComposerAgentSlotSpec[] | undefined;
  readonly excludedModelIds: readonly string[] | undefined;
  readonly sanitizedPrompt: string;
  readonly stagedDagWaves: boolean;
  readonly startFromWaveIndex: number | undefined;
  readonly priorWaveContext: string | undefined;
}

function buildAutonomousRosterAndBoard(
  params: BuildSwarmRosterAndBoardParams,
): SwarmRosterAndBoardPlan {
  const {
    count,
    provider,
    modelId,
    effect,
    agentSlots,
    excludedModelIds,
    sanitizedPrompt,
    stagedDagWaves,
    priorWaveContext,
  } = params;
  if (count < 1) {
    throw new Error(i18n.t('swarm.run.noAgents'));
  }
  if (count > MAX_COMPOSER_SWARM_AGENTS) {
    throw new Error(i18n.t('swarm.run.maxAgents', { max: MAX_COMPOSER_SWARM_AGENTS }));
  }
  if (isComposerModelExcluded(modelId, excludedModelIds)) {
    throw new Error(i18n.t('swarm.run.excludedModel', { model: modelId }));
  }
  const coordinatorSlot: ResolvedRosterSlot = buildAutonomousCoordinatorRosterSlot({
    provider,
    modelId,
    effect,
    agentSlots,
  });
  const basePrompt = stagedDagWaves
    ? appendAutonomousDagCoordinatorBrief(sanitizedPrompt.trim(), count)
    : sanitizedPrompt.trim();
  const trimmedPrior = priorWaveContext?.trim() ?? '';
  const contentBody =
    trimmedPrior.length > 0 ? `${basePrompt}\n\n[PRIOR CONTEXT]\n${trimmedPrior}` : basePrompt;
  const boardChunks = splitBoardBodyIntoChunks({
    wakeupHeader: '@coordinator',
    contentBody,
    singleSeparator: '\n',
    stagedDagWaves,
  });
  const explicitWorkers = stagedDagWaves ? 0 : countExplicitWorkerSlicesInProse(sanitizedPrompt);
  const minimumSettlingCap = !stagedDagWaves && count === 2 ? 3 : count;
  const effectiveMaxMembers =
    explicitWorkers >= 1
      ? Math.min(
          MAX_COMPOSER_SWARM_AGENTS,
          Math.max(minimumSettlingCap, 1 + explicitWorkers + Math.ceil(explicitWorkers / 4)),
        )
      : minimumSettlingCap;
  return {
    roster: [coordinatorSlot],
    boardChunks,
    maxMembers: effectiveMaxMembers,
    maxSpawnDepth: stagedDagWaves ? 2 : 4,
    maxTotalTurns: stagedDagWaves
      ? Math.max(12, effectiveMaxMembers * 4)
      : Math.max(48, effectiveMaxMembers * 8),
  };
}

function resolvePriorStageNumber(startFromWaveIndex: number | undefined): number {
  return startFromWaveIndex !== undefined &&
    Number.isInteger(startFromWaveIndex) &&
    startFromWaveIndex > 0
    ? startFromWaveIndex + 1
    : 1;
}

function buildManualRosterAndBoard(
  params: BuildSwarmRosterAndBoardParams,
): SwarmRosterAndBoardPlan {
  const {
    count,
    provider,
    modelId,
    effect,
    agentSlots,
    excludedModelIds,
    sanitizedPrompt,
    stagedDagWaves,
    startFromWaveIndex,
    priorWaveContext,
  } = params;
  const resolvedRoster = buildResolvedRoster({
    count,
    provider,
    modelId,
    effect,
    agentSlots,
    excludedModelIds,
  });
  const wakeupHeader = [
    '@all',
    ...resolvedRoster.map((member) => `${member.rosterName}: ${member.objective}`),
    'Return your findings as your CLI response.',
  ].join('\n');
  const trimmedPrior = stagedDagWaves ? (priorWaveContext?.trim() ?? '') : '';
  let contentBody = sanitizedPrompt;
  if (trimmedPrior.length > 0) {
    const stageNum = resolvePriorStageNumber(startFromWaveIndex);
    const header = `\n\n[PRIOR VERIFIED STAGE CONTEXT — RESUMING FROM STAGE ${String(stageNum)}]\n`;
    const baseBytes = utf8ByteLength(`${wakeupHeader}\n\n${contentBody}${header}`);
    const budgetBytes = Math.max(0, MAX_BOARD_TOTAL_BYTES - 2_000 - baseBytes);
    if (budgetBytes > 64) {
      contentBody = `${contentBody}${header}${fitTextWithinUtf8Bytes(trimmedPrior, budgetBytes)}`;
    }
  }
  const boardChunks = splitBoardBodyIntoChunks({
    wakeupHeader,
    contentBody,
    singleSeparator: '\n\n',
    stagedDagWaves,
  });
  return {
    roster: resolvedRoster,
    boardChunks,
    maxMembers: resolvedRoster.length,
    maxSpawnDepth: 0,
    maxTotalTurns: stagedDagWaves
      ? Math.max(12, resolvedRoster.length * 4)
      : resolvedRoster.length,
  };
}

function buildSwarmRosterAndBoardPlan(
  params: BuildSwarmRosterAndBoardParams,
): SwarmRosterAndBoardPlan {
  return params.autonomousCoordinator
    ? buildAutonomousRosterAndBoard(params)
    : buildManualRosterAndBoard(params);
}

export async function runComposerSwarm(params: ComposerSwarmParams): Promise<void> {
  const {
    client,
    scope,
    authority,
    signal,
    observer,
    provider,
    modelId,
    effect,
    count,
    agentSlots,
    excludedModelIds,
    approvalMode,
    workspaceHostPath,
    stagedDagWaves = false,
    startFromWaveIndex,
    priorWaveContext,
    autonomousCoordinator = false,
  } = params;
  const workspaceId = scope.workspace_id;
  const hasExplicitLease = (authority?.writerLeaseId.trim().length ?? 0) > 0;

  let registered: RegisteredWorkspaceScope;
  if (hasExplicitLease) {
    if (
      params.registeredScope === null ||
      params.registeredScope === undefined ||
      !isRegisteredScopeCurrent(params.registeredScope, scope)
    ) {
      throw new Error(i18n.t('swarm.run.refreshScope'));
    }
    registered = params.registeredScope;
  } else if (
    params.registeredScope !== null &&
    params.registeredScope !== undefined &&
    isRegisteredScopeCurrent(params.registeredScope, scope)
  ) {
    registered = params.registeredScope;
  } else {
    const fallbackLocator =
      params.registeredScope?.locator ??
      `v1:${scope.locator.location_id}:${String(scope.locator.expected_revision)}:${scope.locator.relative_root}`;
    registered = await client.registerWorkspaceScope(
      {
        requestId: createRequestId(),
        expectedRevision: params.registeredScope?.revision ?? parseScopeRevision(0),
        scope: {
          workspaceId,
          locationId: scope.locator.location_id,
          locationRevision: scope.locator.expected_revision,
          workspaceRevision: scope.workspace_revision,
          locator: fallbackLocator,
        },
      },
      signal,
    );
  }

  let resolvedLease: ResolvedForgeLeaseContext | null;
  let fallbackActivityId: ActivityId | null;
  let participantId: string;

  const unwrappedPrompt =
    looksLikeRawSynthesisJson(params.prompt) ||
    params.prompt.includes('::') ||
    params.prompt.includes('\\n')
      ? unwrapPlanPromptText(params.prompt).planPrompt
      : params.prompt;
  const sanitizedPrompt = sanitizePromptModelPrescriptions(unwrappedPrompt, excludedModelIds, {
    coordinatorModelId: modelId,
    coordinatorEffect: effect,
  });

  const buildSwarmRosterAndBoardBody = (): SwarmRosterAndBoardPlan =>
    buildSwarmRosterAndBoardPlan({
      autonomousCoordinator,
      count,
      provider,
      modelId,
      effect,
      agentSlots,
      excludedModelIds,
      sanitizedPrompt,
      stagedDagWaves,
      startFromWaveIndex,
      priorWaveContext,
    });

  if (hasExplicitLease) {
    fallbackActivityId = null;
    const writerLeaseId = requireId(authority?.writerLeaseId ?? '', 'Forge Writer Lease');
    participantId = requireId(authority?.participantId ?? '', i18n.t('swarm.run.workspaceParticipant'));
    const expectedRevision = Number((authority?.expectedLeaseRevision ?? '').trim());
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
      throw new Error(i18n.t('swarm.run.leaseRevision'));
    }
    const { roster, boardChunks, maxMembers, maxSpawnDepth, maxTotalTurns } =
      buildSwarmRosterAndBoardBody();
    const baselineMember = roster[0];
    if (baselineMember === undefined) throw new Error(i18n.t('swarm.run.noAgents'));
    const [lease, cli] = await Promise.all([
      client.readForgeWriterLease({ scope, writerLeaseId, expectedRevision }, signal),
      client.getCliSettings(signal),
    ]);
    if (
      !lease.found ||
      lease.status !== 'active' ||
      lease.owner_session_id === null ||
      lease.lease_until_ms <= Date.now()
    ) {
      throw new Error(i18n.t('swarm.run.leaseRequired'));
    }
    resolvedLease = {
      writerLeaseId,
      expectedRevision,
      forgeSessionId: lease.owner_session_id,
      activityId: lease.activity_id,
    };
    const uniqueProviders = new Set(roster.map((slot) => slot.provider));
    for (const slotProvider of uniqueProviders) {
      const tool = cli.tools.find((entry) => entry.tool === slotProvider);
      if (tool === undefined || !tool.executableValid || tool.loginState === 'logged_out') {
        throw new Error(`설정 → CLI 연결에서 ${slotProvider} 실행 경로와 로그인을 확인하세요.`);
      }
    }
    await executeResolvedSwarmRun({
      client,
      scope,
      registered,
      workspaceId,
      participantId,
      roster,
      boardChunks,
      maxMembers,
      maxSpawnDepth,
      maxTotalTurns,
      mode: params.mode,
      prompt: sanitizedPrompt,
      resolvedLease,
      fallbackActivityId,
      approvalMode,
      excludedModelIds,
      workspaceHostPath,
      stagedDagWaves,
      startFromWaveIndex,
      observer,
      signal,
    });
    return;
  }

  participantId = resolveParticipantId(authority?.participantId);
  const { roster, boardChunks, maxMembers, maxSpawnDepth, maxTotalTurns } =
    buildSwarmRosterAndBoardBody();
  const baselineMember = roster[0];
  if (baselineMember === undefined) throw new Error(i18n.t('swarm.run.noAgents'));

  const [discovered, cli] = await Promise.all([
    discoverForgeLeaseIfApplicable(autonomousCoordinator, client, scope, registered.locator, signal),
    client.getCliSettings(signal),
  ]);
  resolvedLease = discovered.lease;
  fallbackActivityId = discovered.fallbackActivityId;

  const uniqueProviders = new Set(roster.map((slot) => slot.provider));
  for (const slotProvider of uniqueProviders) {
    const tool = cli.tools.find((entry) => entry.tool === slotProvider);
    if (tool === undefined || !tool.executableValid || tool.loginState === 'logged_out') {
      throw new Error(`설정 → CLI 연결에서 ${slotProvider} 실행 경로와 로그인을 확인하세요.`);
    }
  }

  await executeResolvedSwarmRun({
    client,
    scope,
    registered,
    workspaceId,
    participantId,
    roster,
    boardChunks,
    maxMembers,
    maxSpawnDepth,
    maxTotalTurns,
    mode: params.mode,
    prompt: sanitizedPrompt,
    resolvedLease,
    fallbackActivityId,
    approvalMode,
    excludedModelIds,
    workspaceHostPath,
    stagedDagWaves,
    startFromWaveIndex,
    observer,
    signal,
  });
}

async function executeResolvedSwarmRun(params: {
  readonly client: GatewayClient;
  readonly scope: ForgeWorkspaceScope;
  readonly registered: RegisteredWorkspaceScope;
  readonly workspaceId: ForgeWorkspaceScope['workspace_id'];
  readonly participantId: string;
  readonly roster: readonly ResolvedRosterSlot[];
  readonly boardChunks: readonly string[];
  readonly maxMembers: number;
  readonly maxSpawnDepth: number;
  readonly maxTotalTurns: number;
  readonly mode: SwarmRunMode;
  readonly prompt: string;
  readonly resolvedLease: ResolvedForgeLeaseContext | null;
  readonly fallbackActivityId: ActivityId | null;
  readonly approvalMode: ComposerApprovalMode | undefined;
  readonly excludedModelIds: readonly string[] | undefined;
  readonly workspaceHostPath?: string | null | undefined;
  readonly stagedDagWaves?: boolean | undefined;
  readonly startFromWaveIndex?: number | undefined;
  readonly observer: ComposerSwarmObserver;
  readonly signal: AbortSignal;
}): Promise<void> {
  const {
    client,
    scope,
    registered,
    workspaceId,
    participantId,
    roster,
    boardChunks,
    maxMembers,
    maxSpawnDepth,
    maxTotalTurns,
    mode,
    prompt,
    resolvedLease,
    fallbackActivityId,
    approvalMode,
    excludedModelIds,
    workspaceHostPath,
    stagedDagWaves = false,
    startFromWaveIndex,
    observer,
    signal,
  } = params;

  const baselineMember = roster[0];
  if (baselineMember === undefined) {
    throw new Error(i18n.t('swarm.run.noAgents'));
  }

  const profileBySlotMemberId = await resolveRosterProfilesByMemberId(client, roster, signal);
  const requiredVerifierQuorum = computeRosterVerifierQuorum(roster);
  const queryScope = {
    workspaceId,
    workspaceRevision: registered.workspaceRevision,
    locationId: registered.locationId,
    locationRevision: registered.locationRevision,
    locator: registered.locator,
  };
  const title = Array.from(prompt.trim()).slice(0, 60).join('') || 'Heterarchy Swarm Run';
  const normalizedExcluded =
    excludedModelIds !== undefined
      ? excludedModelIds.map((id) => id.trim()).filter((id) => id.length > 0)
      : [];

  observer.onCreateRequested();

  let run: SwarmRun;
  let mainChannel: SwarmChannel;
  let principal: { readonly kind: ForgePrincipalKind; readonly id: string };

  if (resolvedLease !== null) {
    const created = await client.forgeCreateSwarmRun(
      workspaceId,
      {
        requestId: createRequestId(),
        title,
        mode,
        maxMembers,
        maxSpawnDepth,
        maxTotalTurns,
        requiredVerifierQuorum,
        allowWorkerAllMention: false,
        scope: queryScope,
        forgeSessionId: resolvedLease.forgeSessionId,
        baselineMemberId: baselineMember.memberId,
        ...(normalizedExcluded.length > 0 ? { excludedModels: normalizedExcluded } : {}),
      },
      signal,
    );
    run = created.run;
    mainChannel = created.mainChannel;
    principal = created.principal;
  } else {
    const created = await client.createSwarmRun(
      workspaceId,
      {
        requestId: createRequestId(),
        title,
        mode,
        maxMembers,
        maxSpawnDepth,
        maxTotalTurns,
        requiredVerifierQuorum,
        allowWorkerAllMention: false,
        baselineCommitOid: DEFAULT_BASELINE_COMMIT_OID,
        baselineTreeBlake3Hex: DEFAULT_MANIFEST_BLAKE3_HEX,
        scope: queryScope,
        ...(normalizedExcluded.length > 0 ? { excludedModels: normalizedExcluded } : {}),
      },
      signal,
    );
    run = created.run;
    mainChannel = created.mainChannel;
    principal = { kind: 'trusted_stdio', id: '' };
  }

  await observer.onRunCreated?.(run);
  observer.onRun(run, []);
  const profileByMemberId = new Map<
    string,
    { readonly profile: AgentProfile; readonly preference: ExecutionPreference; readonly provider: CliEngine }
  >();
  const { members, woken } = await bootstrapRosterAndMessagesOrAbort({
    client,
    workspaceId,
    run,
    mainChannel,
    roster,
    profileBySlotMemberId,
    baseParticipantId: participantId,
    basePrincipal: principal,
    boardChunks,
    onMemberAdmitted: (admitted, resolvedProfile, allAdmitted) => {
      profileByMemberId.set(admitted.memberId, {
        profile: resolvedProfile.profile,
        preference: resolvedProfile.preference,
        provider: admitted.provider,
      });
      observer.onRun(run, allAdmitted);
    },
    signal,
  });
  const pending = new Map(
    members
      .filter((member) => woken.has(member.memberId))
      .map((member) => [
        member.memberId,
        { member, snapshotId: parseSnapshotId(globalThis.crypto.randomUUID()) },
      ]),
  );
  for (const member of members) {
    if (!woken.has(member.memberId)) {
      observer.onOutcome(member, 'FAILED', i18n.t('swarm.run.notDispatchedFromBoard'));
    }
  }

  const isAutonomousCoordinatorRun = maxSpawnDepth > 0;
  const observation = new AbortController();
  const inspectSignal = AbortSignal.any([signal, observation.signal]);
  const inspect = async (): Promise<void> => {
    while (
      !isSignalAborted(inspectSignal) &&
      (pending.size > 0 || isAutonomousCoordinatorRun) &&
      (await waitToInspect(inspectSignal))
    ) {
      if (pending.size === 0) {
        continue;
      }
      try {
        const state = await client.inspectSwarmRun(workspaceId, run.swarmRunId, inspectSignal);
        for (const member of state.members) {
          const launch = pending.get(member.memberId);
          if (
            launch !== undefined &&
            member.activeSnapshotId === launch.snapshotId &&
            member.attemptEpoch > 0
          ) {
            observer.onSnapshot(
              launch.member,
              launch.snapshotId,
              swarmSnapshotFilter(run, member),
            );
          }
        }
      } catch {
        if (inspectSignal.aborted) {
          return;
        }
      }
    }
  };

  const standaloneActivityId =
    fallbackActivityId ?? parseActivityId(globalThis.crypto.randomUUID());
  const standaloneLeaseId = globalThis.crypto.randomUUID();
  const standalonePermissions = resolveSwarmExecutionPermissions(approvalMode);
  const wireApprovalMode = mapApprovalModeToWire(approvalMode);
  const candidateHost = workspaceHostPath?.trim() ?? '';
  const candidateRel = scope.locator.relative_root.trim();
  const resolvedWorktreePath =
    candidateHost.startsWith('/') || /^[A-Za-z]:[\\/]/.test(candidateHost)
      ? candidateHost
      : candidateRel.startsWith('/') || /^[A-Za-z]:[\\/]/.test(candidateRel)
        ? candidateRel
        : `/var/tmp/heterarchy-workspace-${workspaceId}`;

  const waitRetryBackoff = (ms: number): Promise<boolean> => {
    if (signal.aborted) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const done = (): void => {
        globalThis.clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve(!signal.aborted);
      };
      const timer = globalThis.setTimeout(done, ms);
      signal.addEventListener('abort', done, { once: true });
    });
  };

  const executeSingleTurnRequest = async (
    member: ResolvedRosterSlot,
    snapshotId: SnapshotId,
  ): Promise<SwarmDispatchTurnResponse> => {
    const allowSubagents = member.allowSubagents === true;
    if (resolvedLease !== null) {
      const payload = buildForgeSwarmTurnDispatchRequest({
        scope,
        writerLeaseId: resolvedLease.writerLeaseId,
        expectedLeaseRevision: resolvedLease.expectedRevision,
        expectedForgeSessionId: resolvedLease.forgeSessionId,
        snapshotId,
        wireApprovalMode,
        allowSubagents,
      });
      return client.dispatchForgeSwarmTurn(
        workspaceId,
        run.swarmRunId,
        member.memberId,
        payload,
        signal,
      );
    }
    const payload = buildStandaloneSwarmTurnDispatchRequest({
      snapshotId,
      activityId: standaloneActivityId,
      defaultWorktreePath: resolvedWorktreePath,
      leaseId: standaloneLeaseId,
      permissions: standalonePermissions,
      allowSubagents,
    });
    return client.dispatchSwarmTurn(workspaceId, run.swarmRunId, member.memberId, payload, signal);
  };

  const allowTransientRetry = maxTotalTurns > roster.length;
  const maxTransientRetries = Math.min(3, Math.max(1, maxTotalTurns - roster.length));
  const transientRetryBackoffsMs = [1_500, 2_500, 4_000] as const;
  const completedTurnsByMember = new Map<string, number>();

  const dispatchPendingMember = async (entry: {
    readonly member: ResolvedRosterSlot;
    readonly snapshotId: SnapshotId;
  }): Promise<AutonomousTurnResult> => {
    const { member } = entry;
    let activeSnapshotId = entry.snapshotId;
    const memberProfile = profileByMemberId.get(member.memberId);
    if (memberProfile === undefined) {
      pending.delete(member.memberId);
      return { outcome: 'FAILED', snapshotId: null, filter: null };
    }
    const previousTurnsUsed = completedTurnsByMember.get(member.memberId) ?? 0;
    try {
      let receipt = await executeSingleTurnRequest(member, activeSnapshotId);
      let retryCount = 0;
      while (
        allowTransientRetry &&
        retryCount < maxTransientRetries &&
        receipt.disposition.kind === 'TRANSIENT_FAILED' &&
        receipt.disposition.member.memberState === 'WAKE_QUEUED' &&
        (await waitRetryBackoff(transientRetryBackoffsMs[retryCount] ?? 4_000))
      ) {
        retryCount += 1;
        const retrySnapshotId = parseSnapshotId(globalThis.crypto.randomUUID());
        activeSnapshotId = retrySnapshotId;
        pending.set(member.memberId, { member, snapshotId: retrySnapshotId });
        receipt = await executeSingleTurnRequest(member, retrySnapshotId);
      }
      const outcome = reportTurn(
        receipt,
        member,
        run,
        memberProfile.profile,
        memberProfile.preference,
        observer,
      );
      if (outcome === 'DONE') {
        completedTurnsByMember.set(member.memberId, receipt.wakeupBatch.member.turnsUsed);
      }
      return {
        outcome,
        snapshotId: receipt.committedSnapshot.snapshotId,
        filter: swarmSnapshotFilter(run, receipt.wakeupBatch.member),
      };
    } catch (error: unknown) {
      const recovered = await handleSwarmTurnDispatchError({
        error,
        client,
        workspaceId,
        swarmRunId: run.swarmRunId,
        member,
        provider: memberProfile.provider,
        snapshotId: activeSnapshotId,
        previousTurnsUsed,
        observer,
        signal,
      });
      if (recovered.outcome === 'DONE') {
        completedTurnsByMember.set(member.memberId, previousTurnsUsed + 1);
      }
      return recovered;
    } finally {
      pending.delete(member.memberId);
    }
  };

  const pendingEntries = [...pending.values()];
  const orderedWaves = [
    pendingEntries.filter((entry) => entry.member.role === 'coordinator'),
    pendingEntries.filter((entry) => entry.member.role === 'worker'),
    pendingEntries.filter(
      (entry) => entry.member.role !== 'coordinator' && entry.member.role !== 'worker',
    ),
  ].filter((wave) => wave.length > 0);

  const resumeWaveIndex =
    stagedDagWaves &&
    startFromWaveIndex !== undefined &&
    Number.isInteger(startFromWaveIndex) &&
    startFromWaveIndex > 0
      ? Math.min(startFromWaveIndex, orderedWaves.length)
      : 0;

  const observing = inspect();
  try {
    if (stagedDagWaves && orderedWaves.length > 1) {
      await runStagedDagWavesAndSettle({
        client,
        workspaceId,
        run,
        allMembers: members,
        orderedWaves,
        resumeWaveIndex,
        isStandalone: resolvedLease === null,
        removePending: (memberId) => {
          pending.delete(memberId);
        },
        dispatchEntry: dispatchPendingMember,
        onReusedOutcome: (reusedMember) => {
          observer.onOutcome(reusedMember, 'DONE', i18n.t('swarm.run.reusedVerified'));
        },
        onSkippedOutcome: (skippedMember) => {
          observer.onOutcome(skippedMember, 'FAILED', i18n.t('swarm.run.upstreamWaveFailed'));
        },
        onSettled: (settledRun) => {
          observer.onRun(settledRun, members);
        },
        signal,
      });
    } else if (resumeWaveIndex > 0) {
      for (const reusedEntry of pendingEntries) {
        pending.delete(reusedEntry.member.memberId);
        observer.onOutcome(reusedEntry.member, 'DONE', i18n.t('swarm.run.reusedVerified'));
      }
    } else if (isAutonomousCoordinatorRun && pendingEntries[0] !== undefined) {
      const coordinatorEntry = pendingEntries[0];
      await dispatchAutonomousCoordinatorLifecycle({
        stagedDagWaves,
        isStandalone: resolvedLease === null,
        removePending: (memberId) => {
          pending.delete(memberId);
        },
        driver: {
          client,
          workspaceId,
          run,
          mainChannel,
          coordinator: coordinatorEntry.member,
          initialCoordinatorSnapshotId: coordinatorEntry.snapshotId,
          baseParticipantId: participantId,
          basePrincipal: principal,
          maxMembers,
          maxTotalTurns,
          originalPrompt: prompt,
          excludedModelIds,
          profileByMemberId,
          registerPending: (member, snapshotId) => {
            pending.set(member.memberId, { member, snapshotId });
          },
          dispatchMemberTurn: dispatchPendingMember,
          splitBoardChunks: splitBoardBodyIntoChunks,
          observer,
          signal,
        },
      });
    } else {
      await Promise.all(pendingEntries.map((entry) => dispatchPendingMember(entry)));
    }
  } finally {
    observation.abort();
    await observing;
  }
}
