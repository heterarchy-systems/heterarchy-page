import type {
  ConvergenceRoundRecord,
  EdgeDispatchedPromptReceipt,
} from '../../api/types';
import { extractDedicatedWorkerSliceFromProse } from '../../api/dagRunWorkerBriefIsolation';
import { i18n } from '../../i18n';
import type {
  ApprovalMode,
  DagNodeView,
  DagRunEventView,
  DagRunMemberView,
  DagRunView,
  StreamDisplayState,
} from '../types/uiModels';
import type { ComposerAgentSlotSpec } from './orchestrationPromptBuilders';
import type { EffectiveDagNodeStatus } from './dag-studio/dagStudioTypes';
import type { SubagentRoleKind } from './SubagentPolicyToggle';

export type NodePromptDeliveryPhase = 'executing' | 'delivered' | 'queued';

export interface NodePromptMessageItem {
  readonly sequence: number;
  readonly authorRosterName: string;
  readonly targetLabel: string;
  readonly body: string;
  readonly isDirectMention: boolean;
}

export interface NodeDispatchedPromptView {
  readonly rosterLabel: string;
  readonly roleLabel: string;
  readonly modelLabel: string | null;
  readonly approvalLabel: string | null;
  readonly subagentPolicyLabel: string;
  readonly deliveryPhase: NodePromptDeliveryPhase;
  readonly seqWindowLabel: string | null;
  readonly assignedBrief: string;
  readonly wakeupMessages: readonly NodePromptMessageItem[];
  readonly assembledPromptText: string;
  readonly byteLength: number;
  readonly edgeReceipt?: EdgeDispatchedPromptReceipt | null | undefined;
  readonly previousAttemptReceipt?: EdgeDispatchedPromptReceipt | null | undefined;
  readonly activeRoundRecord?: ConvergenceRoundRecord | null | undefined;
}

const CHUNK_MARKER_RE = /^\[실행 계획 컨텍스트\s+(\d+)\/(\d+)\]\r?\n/;
const DIRECT_HEADER_RE = /^@([a-z0-9][a-z0-9_-]{0,23})\r?\n([\s\S]+)$/i;
const utf8Encoder = new TextEncoder();

function extractRosterHandleFromTitle(title: string): string | null {
  const match = /@([a-z0-9][a-z0-9_-]{0,23})/i.exec(title);
  return match?.[1] ?? null;
}

/** Viewer-only label (never part of the dispatched envelope); callers re-render via `useTranslation`. */
function formatApprovalLabel(mode: ApprovalMode | undefined): string | null {
  if (mode === 'full_access') {
    return i18n.t('dag.prompt.approvalFullAccess');
  }
  if (mode === 'approve_for_me') {
    return i18n.t('dag.prompt.approvalWorkspaceWrite');
  }
  if (mode === 'ask_for_approval') {
    return i18n.t('dag.prompt.approvalReadOnly');
  }
  return null;
}

function formatSubagentPolicyLabel(
  role: SubagentRoleKind,
  allowSubagents: boolean,
): string {
  if (!allowSubagents) {
    return 'SUBAGENT · DISABLED';
  }
  return role === 'WORKER'
    ? 'SUBAGENT · SCOPED_WORKSPACE_WRITE'
    : 'SUBAGENT · READ_ONLY_RESEARCH';
}

/** Viewer-only role label (never part of the dispatched envelope). */
function formatRoleLabel(role: SubagentRoleKind): string {
  switch (role) {
    case 'COORDINATOR':
      return i18n.t('dag.prompt.roleCoordinator');
    case 'VERIFIER':
      return i18n.t('dag.prompt.roleVerifier');
    case 'RESEARCHER':
      return i18n.t('dag.prompt.roleResearcher');
    case 'REVIEWER':
      return i18n.t('dag.prompt.roleReviewer');
    case 'SYNTHESIZER':
      return i18n.t('dag.prompt.roleSynthesizer');
    default:
      return i18n.t('dag.prompt.roleWorker');
  }
}

function stripLeadingMentionLine(body: string, handle: string): string {
  const prefix = `@${handle}`;
  if (!body.toLowerCase().startsWith(prefix.toLowerCase())) {
    return body.trim();
  }
  const rest = body.slice(prefix.length).replace(/^\r?\n+/, '');
  const withoutChunkLabel = rest.replace(CHUNK_MARKER_RE, '');
  return withoutChunkLabel.trim();
}

function collectChunkedDirectBrief(
  ordered: readonly DagRunEventView[],
  endIndex: number,
  handle: string,
  totalChunks: number,
): string {
  const parts: string[] = [];
  const startIdx = Math.max(0, endIndex - totalChunks + 1);
  for (let idx = startIdx; idx <= endIndex; idx += 1) {
    const candidate = ordered[idx];
    if (candidate === undefined) {
      continue;
    }
    const stripped = stripLeadingMentionLine(candidate.body, handle).replace(CHUNK_MARKER_RE, '');
    if (stripped.length > 0) {
      parts.push(stripped.trim());
    }
  }
  return parts.join('\n').trim();
}

/**
 * Extracts full multi-line `@<rosterName>\n<brief>` task briefs posted in DAG-run events
 * (including multi-chunk `[실행 계획 컨텍스트 k/N]` wakeup sequences).
 */
export function extractDirectBriefsFromRunEvents(
  events: readonly DagRunEventView[],
): ReadonlyMap<string, string> {
  const briefs = new Map<string, string>();
  const ordered = events.slice().sort((a, b) => a.seq - b.seq);
  for (let idx = 0; idx < ordered.length; idx += 1) {
    const evt = ordered[idx];
    if (evt === undefined || evt.authorKind === 'SYSTEM' || evt.authorName === 'operator') {
      continue;
    }
    const directMatch = DIRECT_HEADER_RE.exec(evt.body.trim());
    if (directMatch === null) {
      continue;
    }
    const handle = directMatch[1];
    const bodyAfterHeader = (directMatch[2] ?? '').trim();
    if (handle === undefined || bodyAfterHeader.length === 0) {
      continue;
    }
    if (evt.authorName.toLowerCase() === handle.toLowerCase()) {
      continue;
    }
    const chunkMatch = CHUNK_MARKER_RE.exec(bodyAfterHeader);
    const totalChunks = chunkMatch !== null ? Number(chunkMatch[2]) : 1;
    const resolved =
      totalChunks > 1
        ? collectChunkedDirectBrief(ordered, idx, handle, totalChunks)
        : bodyAfterHeader;
    if (resolved.length > 0) {
      briefs.set(handle, resolved);
    }
  }
  return briefs;
}

function formatEventTargetLabel(evt: DagRunEventView): string {
  if (evt.mentionsAll) {
    return '@all';
  }
  if (evt.recipients.length > 0) {
    return evt.recipients.map((r) => `@${r}`).join(', ');
  }
  return 'run';
}

function isEventRelevantWhenUnclaimed(
  evt: DagRunEventView,
  handle: string,
  role: SubagentRoleKind,
): boolean {
  const handleLower = handle.toLowerCase();
  if (evt.authorName.toLowerCase() === handleLower) {
    return false;
  }
  if (
    evt.mentionsAll ||
    evt.recipients.some((r) => r.toLowerCase() === handleLower)
  ) {
    return true;
  }
  const isOperatorOrSystem = evt.authorKind === 'SYSTEM' || evt.authorName === 'operator';
  if (role === 'COORDINATOR' && isOperatorOrSystem) {
    return true;
  }
  if (evt.recipients.length === 0) {
    return isOperatorOrSystem || evt.authorName === 'coordinator';
  }
  return false;
}

function isExclusivelyForOtherPeer(params: {
  readonly evt: DagRunEventView;
  readonly handleLower: string;
  readonly role: SubagentRoleKind;
  readonly hasDirectSelfBrief: boolean;
  readonly runHasAllBroadcast: boolean;
}): boolean {
  const { evt, handleLower, role, hasDirectSelfBrief, runHasAllBroadcast } = params;
  if (evt.mentionsAll) {
    return false;
  }
  if (evt.recipients.some((r) => r.toLowerCase() === handleLower)) {
    return false;
  }
  if (evt.recipients.length > 0) {
    const onlyCoordinator = evt.recipients.every((r) => r.toLowerCase() === 'coordinator');
    if (onlyCoordinator) {
      return role !== 'COORDINATOR' && hasDirectSelfBrief;
    }
    return true;
  }
  // Multi-chunk operator prompts put `@coordinator` only on the final chunk; exclude preceding
  // operator chunks for downstream workers once dedicated `@worker-*` briefs exist.
  const isOperatorPost =
    evt.authorKind === 'SYSTEM' ||
    evt.authorName === 'operator' ||
    evt.authorName.trim().length === 0;
  if (isOperatorPost && role === 'WORKER' && hasDirectSelfBrief && !runHasAllBroadcast) {
    return true;
  }
  return false;
}

function selectMemberEventWindow(
  dagRun: DagRunView,
  member: DagRunMemberView,
  role: SubagentRoleKind,
): {
  readonly messages: readonly NodePromptMessageItem[];
  readonly seqWindowLabel: string | null;
} {
  const ordered = dagRun.events.slice().sort((a, b) => a.seq - b.seq);
  const handleLower = member.rosterName.toLowerCase();
  const isWorking =
    member.memberState === 'WORKING' && member.inflightTargetSeq > member.committedSeenSeq;
  const hasCommittedHistory = !isWorking && member.committedSeenSeq > 0;
  const hasDirectSelfBrief = ordered.some(
    (evt) => !evt.mentionsAll && evt.recipients.some((r) => r.toLowerCase() === handleLower),
  );
  const runHasAllBroadcast = ordered.some((evt) => evt.mentionsAll);

  const filtered = ordered.filter((evt) => {
    if (evt.authorName.toLowerCase() === handleLower) {
      return false;
    }
    if (
      isExclusivelyForOtherPeer({
        evt,
        handleLower,
        role,
        hasDirectSelfBrief,
        runHasAllBroadcast,
      })
    ) {
      return false;
    }
    if (isWorking) {
      return evt.seq > member.committedSeenSeq && evt.seq <= member.inflightTargetSeq;
    }
    if (hasCommittedHistory) {
      return evt.seq <= member.committedSeenSeq;
    }
    return isEventRelevantWhenUnclaimed(evt, member.rosterName, role);
  });

  const items: NodePromptMessageItem[] = filtered.map((evt) => ({
    sequence: evt.seq,
    authorRosterName: evt.authorName || 'operator',
    targetLabel: formatEventTargetLabel(evt),
    body: evt.body,
    isDirectMention:
      evt.mentionsAll || evt.recipients.some((r) => r.toLowerCase() === handleLower),
  }));

  if (isWorking) {
    return {
      messages: items,
      seqWindowLabel: `seq ${String(member.committedSeenSeq + 1)}..=${String(member.inflightTargetSeq)}`,
    };
  }
  if (hasCommittedHistory) {
    return {
      messages: items,
      seqWindowLabel: `seq 1..=${String(member.committedSeenSeq)}`,
    };
  }
  const firstSeq = items[0]?.sequence;
  const lastSeq = items.at(-1)?.sequence;
  return {
    messages: items,
    seqWindowLabel:
      firstSeq !== undefined && lastSeq !== undefined
        ? `seq ${String(firstSeq)}..=${String(lastSeq)}`
        : null,
  };
}

function assembleCliPromptEnvelope(params: {
  readonly rosterLabel: string;
  readonly role: SubagentRoleKind;
  readonly subagentPolicyLabel: string;
  readonly seqWindowLabel: string | null;
  readonly assignedBrief: string;
  readonly wakeupMessages: readonly NodePromptMessageItem[];
}): string {
  const { rosterLabel, role, subagentPolicyLabel, seqWindowLabel, assignedBrief, wakeupMessages } =
    params;
  const headerSeq = seqWindowLabel ?? 'pending';
  const lines: string[] = [
    `DAG wakeup delta for ${rosterLabel} (role=${role}, ${headerSeq}):`,
  ];
  if (wakeupMessages.length > 0) {
    for (const msg of wakeupMessages) {
      lines.push(`[#${String(msg.sequence)} @${msg.authorRosterName}] ${msg.body}`);
    }
  } else {
    lines.push(`[Assigned Node Brief]\n${assignedBrief}`);
  }
  lines.push('');
  lines.push(`## Node Execution Policy`);
  lines.push(`- Role: ${role}`);
  lines.push(`- ${subagentPolicyLabel}`);
  return lines.join('\n');
}

function resolveDagDeliveryPhase(
  nodeStatus: EffectiveDagNodeStatus,
  member: DagRunMemberView | undefined,
): NodePromptDeliveryPhase {
  if (nodeStatus === 'running' || member?.memberState === 'WORKING') {
    return 'executing';
  }
  if (
    nodeStatus === 'verified' ||
    nodeStatus === 'stopped' ||
    nodeStatus === 'failed' ||
    (member !== undefined && member.turnsUsed > 0)
  ) {
    return 'delivered';
  }
  return 'queued';
}

function findMatchingSlot(
  slots: readonly ComposerAgentSlotSpec[] | undefined,
  handle: string | null,
  nodeOrdinal: number,
): ComposerAgentSlotSpec | undefined {
  if (slots === undefined || slots.length === 0) {
    return undefined;
  }
  if (handle !== null) {
    const byName = slots.find(
      (slot) => slot.rosterName.toLowerCase() === handle.toLowerCase(),
    );
    if (byName !== undefined) {
      return byName;
    }
  }
  return slots[nodeOrdinal - 1];
}

function resolveWorkerProseFallbackBrief(
  linkedDagRun: DagRunView | null | undefined,
  handle: string | null,
  role: SubagentRoleKind,
): string | undefined {
  if (role !== 'WORKER' || handle === null || linkedDagRun === null || linkedDagRun === undefined) {
    return undefined;
  }
  const coordEvt = linkedDagRun.events
    .filter((m) => m.authorName === 'coordinator')
    .at(-1);
  if (coordEvt === undefined) {
    return undefined;
  }
  const siblings = linkedDagRun.members
    .filter((m) => (m.roleKind === 'WORKER' || m.roleKind === 'HELPER') && m.rosterName !== handle)
    .map((m) => m.rosterName);
  return extractDedicatedWorkerSliceFromProse(coordEvt.body, handle, siblings) ?? undefined;
}

function resolveDagAssignedBrief(params: {
  readonly directBrief: string | undefined;
  readonly proseSliceBrief: string | undefined;
  readonly slot: ComposerAgentSlotSpec | undefined;
  readonly nodeObjective: string;
  readonly wakeupMessages: readonly NodePromptMessageItem[];
  readonly role: SubagentRoleKind;
}): string {
  if (params.directBrief !== undefined && params.directBrief.length > 0) {
    return params.directBrief;
  }
  if (params.proseSliceBrief !== undefined && params.proseSliceBrief.length > 0) {
    return params.proseSliceBrief;
  }
  if (params.role === 'COORDINATOR' && params.wakeupMessages.length > 0) {
    return params.wakeupMessages.map((m) => m.body).join('\n\n');
  }
  const slotObj = params.slot?.objective?.trim() ?? '';
  if (slotObj.length > params.nodeObjective.trim().length) {
    return slotObj;
  }
  return params.nodeObjective.trim();
}

function resolveNodeEdgeReceiptContext(params: {
  readonly nodeId: string;
  readonly handle: string | null;
  readonly memberId: string | undefined;
  readonly linkedDagRun: DagRunView | null | undefined;
}): {
  readonly edgeReceipt: EdgeDispatchedPromptReceipt | null;
  readonly previousAttemptReceipt: EdgeDispatchedPromptReceipt | null;
  readonly activeRoundRecord: ConvergenceRoundRecord | null;
} {
  const { nodeId, handle, memberId, linkedDagRun } = params;
  const allReceipts = linkedDagRun?.promptReceipts ?? [];
  const targetKeys = new Set<string>(
    [nodeId.toLowerCase(), handle?.toLowerCase(), memberId?.toLowerCase()].filter(
      (v): v is string => v !== undefined && v.length > 0,
    ),
  );
  const matchingReceipts = allReceipts
    .filter((r) => targetKeys.has(r.toNodeId.trim().toLowerCase().replace(/^@/, '')))
    .sort((a, b) => a.eventSeq - b.eventSeq);
  const edgeReceipt = matchingReceipts.at(-1) ?? null;
  const previousAttemptReceipt =
    matchingReceipts.length >= 2 ? (matchingReceipts.at(-2) ?? null) : null;
  const rounds = linkedDagRun?.convergenceRounds ?? [];
  const activeRoundRecord =
    edgeReceipt !== null
      ? (rounds.find((r) => r.roundOrdinal === edgeReceipt.roundOrdinal) ?? null)
      : (rounds.at(-1) ?? null);
  return { edgeReceipt, previousAttemptReceipt, activeRoundRecord };
}

function resolveMemberAndModelLabel(params: {
  readonly node: DagNodeView;
  readonly handle: string | null;
  readonly modelSubtitle: string | null;
  readonly slot: ComposerAgentSlotSpec | undefined;
  readonly matchedMember: DagRunMemberView | undefined;
}): string | null {
  const { modelSubtitle, slot, matchedMember } = params;
  if (modelSubtitle !== null) return modelSubtitle;
  if (matchedMember !== undefined && matchedMember.modelLabel !== '미확인 모델') {
    return matchedMember.modelLabel;
  }
  return slot !== undefined ? `${slot.modelId} · ${slot.effect}` : null;
}

export function resolveDagNodeDispatchedPrompt(params: {
  readonly node: DagNodeView;
  readonly nodeStatus: EffectiveDagNodeStatus;
  readonly nodeRole: SubagentRoleKind;
  readonly allowSubagents: boolean;
  readonly modelSubtitle: string | null;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly linkedDagRun?: DagRunView | null | undefined;
}): NodeDispatchedPromptView {
  const {
    node,
    nodeStatus,
    nodeRole,
    allowSubagents,
    modelSubtitle,
    approvalMode,
    agentSlots,
    linkedDagRun,
  } = params;
  const parsedHandle = extractRosterHandleFromTitle(node.title);
  const matchedMember =
    linkedDagRun?.members.find((m) => m.memberId === node.nodeId) ??
    (parsedHandle !== null
      ? linkedDagRun?.members.find(
          (m) => m.rosterName.toLowerCase() === parsedHandle.toLowerCase(),
        )
      : undefined);

  const handle = matchedMember?.rosterName ?? parsedHandle;
  const rosterLabel = handle !== null ? `@${handle}` : node.title;
  const directBrief =
    handle !== null && linkedDagRun !== null && linkedDagRun !== undefined
      ? extractDirectBriefsFromRunEvents(linkedDagRun.events).get(handle)
      : undefined;
  const slot = findMatchingSlot(agentSlots, handle, node.ordinal);
  const windowResult =
    linkedDagRun !== null && linkedDagRun !== undefined && matchedMember !== undefined
      ? selectMemberEventWindow(linkedDagRun, matchedMember, nodeRole)
      : { messages: [], seqWindowLabel: null };

  const assignedBrief = resolveDagAssignedBrief({
    directBrief,
    proseSliceBrief: resolveWorkerProseFallbackBrief(linkedDagRun, handle, nodeRole),
    slot,
    nodeObjective: node.objective,
    wakeupMessages: windowResult.messages,
    role: nodeRole,
  });

  const subagentPolicyLabel = formatSubagentPolicyLabel(nodeRole, allowSubagents);
  const assembledPromptText = assembleCliPromptEnvelope({
    rosterLabel,
    role: nodeRole,
    subagentPolicyLabel,
    seqWindowLabel: windowResult.seqWindowLabel,
    assignedBrief,
    wakeupMessages: windowResult.messages,
  });

  const receiptCtx = resolveNodeEdgeReceiptContext({
    nodeId: node.nodeId,
    handle,
    memberId: matchedMember?.memberId,
    linkedDagRun,
  });
  const effectiveAssembledPrompt =
    receiptCtx.edgeReceipt?.assembledCliPrompt ?? assembledPromptText;

  return {
    rosterLabel,
    roleLabel: formatRoleLabel(nodeRole),
    modelLabel: resolveMemberAndModelLabel({ node, handle, modelSubtitle, slot, matchedMember }),
    approvalLabel: formatApprovalLabel(approvalMode),
    subagentPolicyLabel,
    deliveryPhase: resolveDagDeliveryPhase(nodeStatus, matchedMember),
    seqWindowLabel: windowResult.seqWindowLabel,
    assignedBrief,
    wakeupMessages: windowResult.messages,
    assembledPromptText: effectiveAssembledPrompt,
    byteLength: utf8Encoder.encode(effectiveAssembledPrompt).byteLength,
    ...receiptCtx,
  };
}

export interface NormalizedStreamPaneInput {
  readonly streamKey: string;
  readonly text: string;
  readonly offset: number;
  readonly isCompleted: boolean;
  readonly isStreaming: boolean;
  readonly rawStatusLabel: string;
  readonly errorMessage: string | null;
  readonly emptyMainPlaceholder: string | undefined;
}

export function normalizeStreamForPane(params: {
  readonly stream: StreamDisplayState | null;
  readonly fallbackKey: string;
  readonly fallbackStatusLabel: string;
  readonly emptyPlaceholderText: string;
  readonly isRunAborted: boolean;
  readonly isPaused: boolean;
}): NormalizedStreamPaneInput {
  const { stream, fallbackKey, fallbackStatusLabel, emptyPlaceholderText, isRunAborted, isPaused } =
    params;
  const halted = isRunAborted || isPaused;
  if (stream === null) {
    return {
      streamKey: fallbackKey,
      text: '',
      offset: 0,
      isCompleted: halted,
      isStreaming: false,
      rawStatusLabel: fallbackStatusLabel,
      errorMessage: null,
      emptyMainPlaceholder: emptyPlaceholderText,
    };
  }
  return {
    streamKey: stream.streamKey,
    text: stream.text,
    offset: stream.offset,
    isCompleted: stream.isCompleted || halted,
    isStreaming: stream.isStreaming && !halted,
    rawStatusLabel: stream.statusLabel,
    errorMessage: stream.errorMessage,
    emptyMainPlaceholder: undefined,
  };
}


