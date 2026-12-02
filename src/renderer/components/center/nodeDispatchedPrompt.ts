import { extractDedicatedWorkerSliceFromProse } from '../../api/swarmWorkerBriefIsolation';
import { i18n } from '../../i18n';
import type {
  ApprovalMode,
  DagNodeView,
  StreamDisplayState,
  SwarmBoardMessageView,
  SwarmMemberView,
  SwarmRunView,
} from '../types/uiModels';
import type { ComposerAgentSlotSpec } from './orchestrationPromptBuilders';
import type { EffectiveDagNodeStatus } from './DagStudioStageGraph';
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
  if (role === 'COORDINATOR') {
    return i18n.t('dag.prompt.roleCoordinator');
  }
  if (role === 'VERIFIER') {
    return i18n.t('dag.prompt.roleVerifier');
  }
  return i18n.t('dag.prompt.roleWorker');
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
  ordered: readonly SwarmBoardMessageView[],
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
 * Extracts full multi-line `@<rosterName>\n<brief>` task briefs posted on `#main`
 * (including multi-chunk `[실행 계획 컨텍스트 k/N]` wakeup sequences).
 */
export function extractDirectBriefsFromBoardMessages(
  messages: readonly SwarmBoardMessageView[],
): ReadonlyMap<string, string> {
  const briefs = new Map<string, string>();
  const ordered = messages.slice().sort((a, b) => a.sequence - b.sequence);
  for (let idx = 0; idx < ordered.length; idx += 1) {
    const msg = ordered[idx];
    if (msg === undefined || msg.authorRosterName === 'operator') {
      continue;
    }
    const directMatch = DIRECT_HEADER_RE.exec(msg.body.trim());
    if (directMatch === null) {
      continue;
    }
    const handle = directMatch[1];
    const bodyAfterHeader = (directMatch[2] ?? '').trim();
    if (handle === undefined || bodyAfterHeader.length === 0) {
      continue;
    }
    if (msg.authorRosterName.toLowerCase() === handle.toLowerCase()) {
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

function formatMessageTargetLabel(msg: SwarmBoardMessageView): string {
  if (msg.mentionsAll) {
    return '@all';
  }
  if (msg.recipients.length > 0) {
    return msg.recipients.map((r) => `@${r}`).join(', ');
  }
  return '#main';
}

function isMessageRelevantWhenUnclaimed(
  msg: SwarmBoardMessageView,
  handle: string,
  role: SubagentRoleKind,
): boolean {
  const handleLower = handle.toLowerCase();
  if (msg.authorRosterName.toLowerCase() === handleLower) {
    return false;
  }
  if (
    msg.mentionsAll ||
    msg.recipients.some((r) => r.toLowerCase() === handleLower)
  ) {
    return true;
  }
  if (role === 'COORDINATOR' && msg.authorRosterName === 'operator') {
    return true;
  }
  if (msg.recipients.length === 0) {
    return msg.authorRosterName === 'operator' || msg.authorRosterName === 'coordinator';
  }
  return false;
}

function isExclusivelyForOtherPeer(params: {
  readonly msg: SwarmBoardMessageView;
  readonly handleLower: string;
  readonly role: SubagentRoleKind;
  readonly hasDirectSelfBrief: boolean;
  readonly runHasAllBroadcast: boolean;
}): boolean {
  const { msg, handleLower, role, hasDirectSelfBrief, runHasAllBroadcast } = params;
  if (msg.mentionsAll) {
    return false;
  }
  if (msg.recipients.some((r) => r.toLowerCase() === handleLower)) {
    return false;
  }
  if (msg.recipients.length > 0) {
    const onlyCoordinator = msg.recipients.every((r) => r.toLowerCase() === 'coordinator');
    if (onlyCoordinator) {
      return role !== 'COORDINATOR' && hasDirectSelfBrief;
    }
    return true;
  }
  // Multi-chunk operator prompts put `@coordinator` only on the final chunk; exclude preceding
  // operator chunks for downstream workers once dedicated `@worker-*` briefs exist.
  const isOperatorPost =
    msg.authorRosterName === 'operator' || msg.authorRosterName.trim().length === 0;
  if (isOperatorPost && role === 'WORKER' && hasDirectSelfBrief && !runHasAllBroadcast) {
    return true;
  }
  return false;
}

function selectMemberBoardWindow(
  swarm: SwarmRunView,
  member: SwarmMemberView,
  role: SubagentRoleKind,
): {
  readonly messages: readonly NodePromptMessageItem[];
  readonly seqWindowLabel: string | null;
} {
  const ordered = swarm.messages.slice().sort((a, b) => a.sequence - b.sequence);
  const handleLower = member.rosterName.toLowerCase();
  const isWorking =
    member.memberState === 'WORKING' && member.inflightTargetSeq > member.committedSeenSeq;
  const hasCommittedHistory = !isWorking && member.committedSeenSeq > 0;
  const hasDirectSelfBrief = ordered.some(
    (msg) => !msg.mentionsAll && msg.recipients.some((r) => r.toLowerCase() === handleLower),
  );
  const runHasAllBroadcast = ordered.some((msg) => msg.mentionsAll);

  const filtered = ordered.filter((msg) => {
    if (msg.authorRosterName.toLowerCase() === handleLower) {
      return false;
    }
    if (
      isExclusivelyForOtherPeer({
        msg,
        handleLower,
        role,
        hasDirectSelfBrief,
        runHasAllBroadcast,
      })
    ) {
      return false;
    }
    if (isWorking) {
      return msg.sequence > member.committedSeenSeq && msg.sequence <= member.inflightTargetSeq;
    }
    if (hasCommittedHistory) {
      return msg.sequence <= member.committedSeenSeq;
    }
    return isMessageRelevantWhenUnclaimed(msg, member.rosterName, role);
  });

  const items: NodePromptMessageItem[] = filtered.map((msg) => ({
    sequence: msg.sequence,
    authorRosterName: msg.authorRosterName || 'operator',
    targetLabel: formatMessageTargetLabel(msg),
    body: msg.body,
    isDirectMention:
      msg.mentionsAll || msg.recipients.some((r) => r.toLowerCase() === handleLower),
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
    `Swarm wakeup delta for ${rosterLabel} (role=${role}, ${headerSeq}):`,
  ];
  if (wakeupMessages.length > 0) {
    for (const msg of wakeupMessages) {
      lines.push(`[#${String(msg.sequence)} #main:@${msg.authorRosterName}] ${msg.body}`);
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
  member: SwarmMemberView | undefined,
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
  linkedSwarm: SwarmRunView | null | undefined,
  handle: string | null,
  role: SubagentRoleKind,
): string | undefined {
  if (role !== 'WORKER' || handle === null || linkedSwarm === null || linkedSwarm === undefined) {
    return undefined;
  }
  const coordMsg = linkedSwarm.messages
    .filter((m) => m.authorRosterName === 'coordinator')
    .at(-1);
  if (coordMsg === undefined) {
    return undefined;
  }
  const siblings = linkedSwarm.members
    .filter((m) => (m.roleKind === 'WORKER' || m.roleKind === 'HELPER') && m.rosterName !== handle)
    .map((m) => m.rosterName);
  return extractDedicatedWorkerSliceFromProse(coordMsg.body, handle, siblings) ?? undefined;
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

export function resolveDagNodeDispatchedPrompt(params: {
  readonly node: DagNodeView;
  readonly nodeStatus: EffectiveDagNodeStatus;
  readonly nodeRole: SubagentRoleKind;
  readonly allowSubagents: boolean;
  readonly modelSubtitle: string | null;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly linkedSwarm?: SwarmRunView | null | undefined;
}): NodeDispatchedPromptView {
  const {
    node,
    nodeStatus,
    nodeRole,
    allowSubagents,
    modelSubtitle,
    approvalMode,
    agentSlots,
    linkedSwarm,
  } = params;
  const parsedHandle = extractRosterHandleFromTitle(node.title);
  const matchedMember =
    linkedSwarm?.members.find((m) => m.memberId === node.nodeId) ??
    (parsedHandle !== null
      ? linkedSwarm?.members.find(
          (m) => m.rosterName.toLowerCase() === parsedHandle.toLowerCase(),
        )
      : undefined);

  const handle = matchedMember?.rosterName ?? parsedHandle;
  const rosterLabel = handle !== null ? `@${handle}` : node.title;
  const directBriefs =
    linkedSwarm !== null && linkedSwarm !== undefined
      ? extractDirectBriefsFromBoardMessages(linkedSwarm.messages)
      : new Map<string, string>();
  const directBrief = handle !== null ? directBriefs.get(handle) : undefined;
  const slot = findMatchingSlot(agentSlots, handle, node.ordinal);

  const windowResult =
    linkedSwarm !== null && linkedSwarm !== undefined && matchedMember !== undefined
      ? selectMemberBoardWindow(linkedSwarm, matchedMember, nodeRole)
      : { messages: [], seqWindowLabel: null };

  const assignedBrief = resolveDagAssignedBrief({
    directBrief,
    proseSliceBrief: resolveWorkerProseFallbackBrief(linkedSwarm, handle, nodeRole),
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

  const resolvedModel =
    modelSubtitle ??
    (matchedMember !== undefined && matchedMember.modelLabel !== '미확인 모델'
      ? matchedMember.modelLabel
      : slot !== undefined
        ? `${slot.modelId} · ${slot.effect}`
        : null);

  return {
    rosterLabel,
    roleLabel: formatRoleLabel(nodeRole),
    modelLabel: resolvedModel,
    approvalLabel: formatApprovalLabel(approvalMode),
    subagentPolicyLabel,
    deliveryPhase: resolveDagDeliveryPhase(nodeStatus, matchedMember),
    seqWindowLabel: windowResult.seqWindowLabel,
    assignedBrief,
    wakeupMessages: windowResult.messages,
    assembledPromptText,
    byteLength: utf8Encoder.encode(assembledPromptText).byteLength,
  };
}

function mapSwarmRoleToSubagentRole(roleKind: SwarmMemberView['roleKind']): SubagentRoleKind {
  if (roleKind === 'COORDINATOR') {
    return 'COORDINATOR';
  }
  return roleKind === 'VERIFIER' || roleKind === 'MONITOR' ? 'VERIFIER' : 'WORKER';
}

export function resolveSwarmMemberDispatchedPrompt(params: {
  readonly swarm: SwarmRunView;
  readonly member: SwarmMemberView;
  readonly allowSubagents: boolean | undefined;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
}): NodeDispatchedPromptView {
  const { swarm, member, allowSubagents = false, approvalMode, agentSlots } = params;
  const role = mapSwarmRoleToSubagentRole(member.roleKind);
  const rosterLabel = `@${member.rosterName}`;
  const directBriefs = extractDirectBriefsFromBoardMessages(swarm.messages);
  const directBrief = directBriefs.get(member.rosterName);
  const slot = agentSlots?.find(
    (s) => s.rosterName.toLowerCase() === member.rosterName.toLowerCase(),
  );
  const windowResult = selectMemberBoardWindow(swarm, member, role);

  const fallbackObjective =
    slot?.objective?.trim() ??
    (windowResult.messages.length > 0
      ? windowResult.messages.map((m) => m.body).join('\n\n')
      : `${rosterLabel} 담당 작업 수행`);
  const assignedBrief =
    directBrief !== undefined && directBrief.length > 0 ? directBrief : fallbackObjective;

  const subagentPolicyLabel = formatSubagentPolicyLabel(role, allowSubagents);
  const assembledPromptText = assembleCliPromptEnvelope({
    rosterLabel,
    role,
    subagentPolicyLabel,
    seqWindowLabel: windowResult.seqWindowLabel,
    assignedBrief,
    wakeupMessages: windowResult.messages,
  });

  const deliveryPhase: NodePromptDeliveryPhase =
    member.memberState === 'WORKING'
      ? 'executing'
      : member.turnsUsed > 0 || member.committedSeenSeq > 0
        ? 'delivered'
        : 'queued';

  return {
    rosterLabel,
    roleLabel: member.roleKind,
    modelLabel: member.modelLabel !== '미확인 모델' ? member.modelLabel : null,
    approvalLabel: formatApprovalLabel(approvalMode),
    subagentPolicyLabel,
    deliveryPhase,
    seqWindowLabel: windowResult.seqWindowLabel,
    assignedBrief,
    wakeupMessages: windowResult.messages,
    assembledPromptText,
    byteLength: utf8Encoder.encode(assembledPromptText).byteLength,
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

export function mapMemberRoleToSubagentRole(
  roleKind: SwarmMemberView['roleKind'],
): SubagentRoleKind {
  return mapSwarmRoleToSubagentRole(roleKind);
}
