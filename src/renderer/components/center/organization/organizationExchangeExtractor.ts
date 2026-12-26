import { isDagRunInProgressState } from '../../../../shared/executionContracts';
import type { DagRunEvent, DagRunMember, DagRunVerdict, EdgeDispatchedPromptReceipt } from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import {
  ORCHESTRATOR_UNIT_ID, REPLAN_MARKER_RE, buildRunMemberLookup, classifyExchangeKind,
  cleanPromptPreviewText, extractLeadingMentionPrefix, findRunRoleMember, formatUnitActorLabel,
  isRejectionFeedbackExchange, isSystemActorName, mergeBundlePromptReceipts, normalizeHandle,
  parseMentionsFromBody, resolveLogicalSystemSender, resolveRunMemberRef, summarizeExchangeBody,
  truncateText, type InspectedOrganizationRunBundle, type OrganizationUnitIndex,
  type RunMemberLookup, type RunMemberRef,
} from './organizationActivityHelpers';
import type {
  CollaborationDirectedEdge, CollaborationExchangeKind, CollaborationExchangeRecord,
  TeamMemberOutgoingEntry, TeamMemberPromptEntry,
} from './organizationViewContracts';

const SUMMARY_MAX_CHARS = 140;
const PROMPT_PREVIEW_MAX_CHARS = 360;

export interface MemberExchangeRecord {
  readonly id: string;
  readonly seq: number | null;
  readonly kind: CollaborationExchangeKind;
  readonly fromMemberId: string;
  readonly fromProfileId: string;
  readonly fromDisplayName: string;
  readonly fromTeamId: string | null;
  readonly fromUnitId: string | null;
  readonly fromUnitName: string;
  readonly toMemberId: string;
  readonly toProfileId: string;
  readonly toDisplayName: string;
  readonly toTeamId: string | null;
  readonly toUnitId: string | null;
  readonly toUnitName: string;
  readonly summary: string;
  readonly inFlight: boolean;
  readonly timestampMs: number;
}

export interface RunCommunicationResult {
  readonly lookup: RunMemberLookup;
  readonly receivedByMemberId: ReadonlyMap<string, readonly TeamMemberPromptEntry[]>;
  readonly outgoingByMemberId: ReadonlyMap<string, readonly TeamMemberOutgoingEntry[]>;
  readonly crossUnitExchanges: readonly CollaborationExchangeRecord[];
  readonly memberExchanges: readonly MemberExchangeRecord[];
}

interface RunCommAcc {
  readonly bundle: InspectedOrganizationRunBundle;
  readonly lookup: RunMemberLookup;
  readonly eventBySeq: ReadonlyMap<number, DagRunEvent>;
  readonly isActiveRun: boolean;
  readonly receivedByMemberId: Map<string, TeamMemberPromptEntry[]>;
  readonly outgoingByMemberId: Map<string, TeamMemberOutgoingEntry[]>;
  readonly crossUnitExchanges: CollaborationExchangeRecord[];
  readonly memberExchanges: MemberExchangeRecord[];
  readonly coveredMemberTargets: Set<string>;
  readonly coveredUnitTargets: Set<string>;
}

interface ExchangeEmitInput {
  readonly idPrefix: string; readonly seq: number; readonly fromRef: RunMemberRef | null;
  readonly fallbackSenderName: string; readonly toRef: RunMemberRef;
  readonly textForClassification: string; readonly hasRejectionFeedback: boolean;
  readonly summary: string; readonly fullPromptText: string; readonly promptPreview: string;
  readonly sha256: string | null; readonly verifiedReceipt: boolean; readonly timestampMs: number;
}

interface CrossUnitRecordSpec {
  readonly outId: string; readonly crossId: string; readonly seq: number | null;
  readonly fromRef: RunMemberRef; readonly toRef: RunMemberRef;
  readonly kind: CollaborationExchangeKind; readonly summary: string;
  readonly fullPromptText: string; readonly promptPreview: string;
  readonly sha256: string | null; readonly verifiedReceipt: boolean;
  readonly inFlight: boolean; readonly timestampMs: number;
}

export function pushMapListItem<K, V>(map: Map<K, V[]>, key: K, item: V): void {
  const list = map.get(key);
  if (list !== undefined) list.push(item);
  else map.set(key, [item]);
}

function isMemberInFlight(member: DagRunMember): boolean {
  return member.memberState === 'WORKING' || member.memberState === 'WAKE_QUEUED';
}

function markTargetCovered(acc: RunCommAcc, seq: number, toRef: RunMemberRef): void {
  const runId = acc.bundle.run.dagRunId;
  acc.coveredMemberTargets.add(`${runId}:${String(seq)}:${toRef.member.memberId}`);
  if (toRef.unitId !== null) acc.coveredUnitTargets.add(`${runId}:${String(seq)}:${toRef.unitId}`);
}

function emitReceivedPrompt(acc: RunCommAcc, input: ExchangeEmitInput): void {
  const fromRole = input.fromRef !== null ? input.fromRef.member.roleKind : null;
  const isFeedback = isRejectionFeedbackExchange(
    fromRole, input.toRef.member.roleKind, input.textForClassification, input.hasRejectionFeedback,
  );
  pushMapListItem(acc.receivedByMemberId, input.toRef.member.memberId, {
    id: `${input.idPrefix}-${acc.bundle.run.dagRunId}-${String(input.seq)}-${input.toRef.member.memberId}`,
    seq: input.seq,
    fromUnitLabel: formatUnitActorLabel(input.fromRef, input.fallbackSenderName),
    fromTeamId: input.fromRef !== null ? input.fromRef.teamId : null,
    kind: isFeedback ? 'feedback' : 'request',
    summary: input.summary,
    fullPromptText: input.fullPromptText,
    sha256: input.sha256,
    verifiedReceipt: input.verifiedReceipt,
    timestampMs: input.timestampMs,
  });
}

function recordOutgoingAndCrossUnit(acc: RunCommAcc, spec: CrossUnitRecordSpec): void {
  const { fromRef, toRef } = spec;
  const outgoingKind: 'delivery' | 'request' = spec.kind === 'request' ? 'request' : 'delivery';
  pushMapListItem(acc.outgoingByMemberId, fromRef.member.memberId, {
    id: spec.outId, seq: spec.seq, toUnitLabel: formatUnitActorLabel(toRef, toRef.displayName),
    toTeamId: toRef.teamId, toProfileId: toRef.profileId, kind: outgoingKind,
    summary: spec.summary, fullPromptText: spec.fullPromptText,
    verifiedReceipt: spec.verifiedReceipt, sha256: spec.sha256, timestampMs: spec.timestampMs,
  });
  acc.memberExchanges.push({
    id: spec.outId,
    seq: spec.seq,
    kind: spec.kind,
    fromMemberId: fromRef.member.memberId,
    fromProfileId: fromRef.profileId,
    fromDisplayName: fromRef.displayName,
    fromTeamId: fromRef.teamId,
    fromUnitId: fromRef.unitId,
    fromUnitName: fromRef.unitName ?? fromRef.displayName,
    toMemberId: toRef.member.memberId,
    toProfileId: toRef.profileId,
    toDisplayName: toRef.displayName,
    toTeamId: toRef.teamId,
    toUnitId: toRef.unitId,
    toUnitName: toRef.unitName ?? toRef.displayName,
    summary: spec.summary,
    inFlight: spec.inFlight,
    timestampMs: spec.timestampMs,
  });
  if (fromRef.unitId === null || toRef.unitId === null || fromRef.unitId === toRef.unitId) return;
  acc.crossUnitExchanges.push({
    id: spec.crossId, dagRunId: acc.bundle.run.dagRunId, runTitle: acc.bundle.run.title,
    seq: spec.seq, kind: spec.kind, fromUnitId: fromRef.unitId,
    fromUnitName: fromRef.unitName ?? fromRef.displayName, fromMemberName: fromRef.displayName,
    toUnitId: toRef.unitId, toUnitName: toRef.unitName ?? toRef.displayName,
    toMemberName: toRef.displayName, toTeamId: toRef.teamId, toProfileId: toRef.profileId,
    summary: spec.summary, promptPreview: spec.promptPreview, fullPromptText: spec.fullPromptText,
    verifiedReceipt: spec.verifiedReceipt, sha256: spec.sha256,
    inFlight: spec.inFlight, timestampMs: spec.timestampMs,
  });
}

function emitOutgoingAndCrossUnit(acc: RunCommAcc, input: ExchangeEmitInput): void {
  const { fromRef, toRef } = input;
  if (fromRef === null) return;
  const runId = acc.bundle.run.dagRunId;
  const kind = classifyExchangeKind(
    fromRef.unitId, fromRef.member.roleKind, toRef.member.roleKind,
    input.textForClassification, input.hasRejectionFeedback,
  );
  recordOutgoingAndCrossUnit(acc, {
    outId: `${input.idPrefix}-out-${runId}-${String(input.seq)}-${toRef.member.memberId}`,
    crossId: `${input.idPrefix}-x-${runId}-${String(input.seq)}-${fromRef.member.memberId}-${toRef.member.memberId}`,
    seq: input.seq, fromRef, toRef, kind, summary: input.summary, fullPromptText: input.fullPromptText,
    promptPreview: input.promptPreview, sha256: input.sha256, verifiedReceipt: input.verifiedReceipt,
    inFlight: acc.isActiveRun && isMemberInFlight(toRef.member), timestampMs: input.timestampMs,
  });
}

function buildReceiptTextFields(
  receipt: EdgeDispatchedPromptReceipt, matchingEvent: DagRunEvent | undefined,
): { readonly summary: string; readonly fullPromptText: string; readonly classificationText: string } {
  const rawSummary = receipt.senderTurnSummary.trim();
  const bodyContext = matchingEvent !== undefined ? matchingEvent.body : receipt.assembledCliPrompt;
  const classificationText = rawSummary.length > 0 ? `${rawSummary}\n${bodyContext}` : bodyContext;
  const summary =
    rawSummary.length > 0
      ? summarizeExchangeBody(rawSummary, SUMMARY_MAX_CHARS)
      : summarizeExchangeBody(bodyContext, SUMMARY_MAX_CHARS);
  const fullPromptText = receipt.assembledCliPrompt.trim().length > 0 ? receipt.assembledCliPrompt : bodyContext;
  return { summary, fullPromptText, classificationText };
}

function isMemberTargetCovered(acc: RunCommAcc, seq: number, toRef: RunMemberRef): boolean {
  return acc.coveredMemberTargets.has(`${acc.bundle.run.dagRunId}:${String(seq)}:${toRef.member.memberId}`);
}

function registerReceiptExchange(acc: RunCommAcc, receipt: EdgeDispatchedPromptReceipt): void {
  const toRef = resolveRunMemberRef(receipt.toNodeId, acc.lookup);
  if (toRef === null || isMemberTargetCovered(acc, receipt.eventSeq, toRef)) return;
  const matchingEvent = acc.eventBySeq.get(receipt.eventSeq);
  const { summary, fullPromptText, classificationText } = buildReceiptTextFields(receipt, matchingEvent);
  const eventAuthor = matchingEvent !== undefined ? resolveEventAuthor(matchingEvent, acc.lookup) : null;
  const fromRef = isSystemActorName(receipt.fromNodeId)
    ? (eventAuthor !== null && eventAuthor.member.memberId !== toRef.member.memberId
        ? eventAuthor
        : resolveLogicalSystemSender(classificationText, toRef, acc.lookup))
    : resolveRunMemberRef(receipt.fromNodeId, acc.lookup);
  if (fromRef !== null && fromRef.member.memberId === toRef.member.memberId) return;
  markTargetCovered(acc, receipt.eventSeq, toRef);
  const input: ExchangeEmitInput = {
    idPrefix: 'rcpt',
    seq: receipt.eventSeq,
    fromRef,
    fallbackSenderName: receipt.fromNodeId.length > 0 ? receipt.fromNodeId : 'System',
    toRef,
    textForClassification: classificationText,
    hasRejectionFeedback: receipt.structuredHandoffPacket.rejectionFeedback.length > 0,
    summary,
    fullPromptText,
    promptPreview: truncateText(cleanPromptPreviewText(fullPromptText), PROMPT_PREVIEW_MAX_CHARS),
    sha256: receipt.dispatchedPromptSha256,
    verifiedReceipt: true,
    timestampMs: matchingEvent !== undefined ? matchingEvent.createdAtMs : acc.bundle.run.updatedAtMs,
  };
  emitReceivedPrompt(acc, input);
  emitOutgoingAndCrossUnit(acc, input);
}

function isSystemAuthoredEvent(evt: DagRunEvent): boolean {
  return evt.authorKind === 'SYSTEM' || isSystemActorName(evt.authorName);
}

function resolveEventAuthor(evt: DagRunEvent, lookup: RunMemberLookup): RunMemberRef | null {
  if (isSystemAuthoredEvent(evt)) return null;
  if (evt.authorMemberId !== null) {
    const byId = lookup.byMemberId.get(evt.authorMemberId.toLowerCase());
    if (byId !== undefined) return byId;
  }
  const byName = resolveRunMemberRef(evt.authorName, lookup);
  if (byName !== null) return byName;
  return normalizeHandle(evt.authorName) === 'coordinator' ? findRunRoleMember(lookup, 'COORDINATOR') : null;
}

function makeEventEmitInput(
  idPrefix: string, evt: DagRunEvent, fromRef: RunMemberRef | null, toRef: RunMemberRef, summary: string,
): ExchangeEmitInput {
  return {
    idPrefix,
    seq: evt.seq,
    fromRef,
    fallbackSenderName: evt.authorName.length > 0 ? evt.authorName : 'System',
    toRef,
    textForClassification: evt.body,
    hasRejectionFeedback: false,
    summary,
    fullPromptText: evt.body,
    promptPreview: truncateText(cleanPromptPreviewText(evt.body), PROMPT_PREVIEW_MAX_CHARS),
    sha256: null,
    verifiedReceipt: false,
    timestampMs: evt.createdAtMs,
  };
}

function collectBroadcastTargetsByUnit(
  acc: RunCommAcc, evt: DagRunEvent, fromRef: RunMemberRef, summary: string,
): ReadonlyMap<string, readonly RunMemberRef[]> {
  const runId = acc.bundle.run.dagRunId;
  const targetsByUnit = new Map<string, RunMemberRef[]>();
  for (const ref of acc.lookup.all) {
    if (ref.member.memberId === fromRef.member.memberId || ref.unitId === null) continue;
    if (ref.unitId === fromRef.unitId && fromRef.teamId === null) continue;
    const memberKey = `${runId}:${String(evt.seq)}:${ref.member.memberId}`;
    if (!acc.coveredMemberTargets.has(memberKey)) {
      acc.coveredMemberTargets.add(memberKey);
      const input = makeEventEmitInput('all', evt, fromRef, ref, summary);
      emitReceivedPrompt(acc, input);
      if (ref.unitId === fromRef.unitId) emitOutgoingAndCrossUnit(acc, input);
    }
    if (ref.unitId !== fromRef.unitId) pushMapListItem(targetsByUnit, ref.unitId, ref);
  }
  return targetsByUnit;
}

function registerMentionsAllDispatch(
  acc: RunCommAcc, evt: DagRunEvent, fromRef: RunMemberRef, summary: string,
): void {
  const runId = acc.bundle.run.dagRunId;
  const targetsByUnit = collectBroadcastTargetsByUnit(acc, evt, fromRef, summary);
  for (const [unitId, unitMembers] of targetsByUnit.entries()) {
    const unitKey = `${runId}:${String(evt.seq)}:${unitId}`;
    if (acc.coveredUnitTargets.has(unitKey)) continue;
    const representative = unitMembers.find((m) => m.isLeader) ?? unitMembers[0];
    if (representative === undefined) continue;
    acc.coveredUnitTargets.add(unitKey);
    emitOutgoingAndCrossUnit(acc, makeEventEmitInput('all', evt, fromRef, representative, summary));
  }
}

function registerMentionRecipient(
  acc: RunCommAcc, evt: DagRunEvent, authorRef: RunMemberRef | null, recipient: string, summary: string,
): void {
  const toRef = resolveRunMemberRef(recipient, acc.lookup);
  if (toRef === null || isMemberTargetCovered(acc, evt.seq, toRef)) return;
  const fromRef =
    authorRef === null && isSystemAuthoredEvent(evt)
      ? resolveLogicalSystemSender(evt.body, toRef, acc.lookup)
      : authorRef;
  if (fromRef !== null && toRef.member.memberId === fromRef.member.memberId) return;
  markTargetCovered(acc, evt.seq, toRef);
  const input = makeEventEmitInput('evt', evt, fromRef, toRef, summary);
  emitReceivedPrompt(acc, input);
  emitOutgoingAndCrossUnit(acc, input);
}

function resolveBroadcastAuthor(
  evt: DagRunEvent, authorRef: RunMemberRef | null, lookup: RunMemberLookup,
): RunMemberRef | null {
  if (authorRef !== null) {
    return authorRef.member.roleKind === 'COORDINATOR' ||
      authorRef.unitId === ORCHESTRATOR_UNIT_ID ||
      authorRef.isLeader
      ? authorRef
      : null;
  }
  if (!isSystemAuthoredEvent(evt)) return null;
  if (REPLAN_MARKER_RE.test(evt.body)) {
    return findRunRoleMember(lookup, 'VERIFIER') ?? findRunRoleMember(lookup, 'COORDINATOR');
  }
  return findRunRoleMember(lookup, 'COORDINATOR');
}

function parseEventRecipients(evt: DagRunEvent): { readonly recipients: readonly string[]; readonly mentionsAll: boolean } {
  if (isSystemAuthoredEvent(evt)) {
    const leading = extractLeadingMentionPrefix(evt.body);
    if (leading !== null) return parseMentionsFromBody(leading);
  }
  return parseMentionsFromBody(evt.body);
}

function registerEventExchanges(acc: RunCommAcc, evt: DagRunEvent): void {
  const fromRef = resolveEventAuthor(evt, acc.lookup);
  const { recipients, mentionsAll } = parseEventRecipients(evt);
  const summary = summarizeExchangeBody(evt.body, SUMMARY_MAX_CHARS);
  for (const recipient of recipients) registerMentionRecipient(acc, evt, fromRef, recipient, summary);
  if (!mentionsAll) return;
  const broadcastAuthor = resolveBroadcastAuthor(evt, fromRef, acc.lookup);
  if (broadcastAuthor !== null) registerMentionsAllDispatch(acc, evt, broadcastAuthor, summary);
}

function resolveVerdictVerifier(
  acc: RunCommAcc, verdict: DagRunVerdict, coordUnitId: string, preExistingUnits: ReadonlySet<string>,
): RunMemberRef | null {
  const ref = acc.lookup.byMemberId.get(verdict.verifierMemberId.toLowerCase());
  if (ref === undefined || ref.unitId === null || ref.unitId === coordUnitId) return null;
  return preExistingUnits.has(ref.unitId) ? null : ref;
}

function emitFormalVerdictExchange(
  acc: RunCommAcc, verdict: DagRunVerdict, verifierRef: RunMemberRef, coordRef: RunMemberRef,
): void {
  const runId = acc.bundle.run.dagRunId;
  const kind: CollaborationExchangeKind = verdict.outcome === 'ACCEPTED' ? 'delivery' : 'request';
  const body = verdict.rationale.trim().length > 0 ? verdict.rationale.trim() : verdict.outcome;
  recordOutgoingAndCrossUnit(acc, {
    outId: `verdict-out-${runId}-${verdict.verdictId}`,
    crossId: `verdict-x-${runId}-${verdict.verdictId}`,
    seq: null, fromRef: verifierRef, toRef: coordRef, kind,
    summary: summarizeExchangeBody(body, SUMMARY_MAX_CHARS),
    fullPromptText: body,
    promptPreview: truncateText(cleanPromptPreviewText(body), PROMPT_PREVIEW_MAX_CHARS),
    sha256: null, verifiedReceipt: false, inFlight: false, timestampMs: verdict.recordedAtMs,
  });
}

function registerVerdictExchanges(acc: RunCommAcc): void {
  const verdicts = acc.bundle.inspection?.verdicts ?? [];
  const coordRef = findRunRoleMember(acc.lookup, 'COORDINATOR');
  if (verdicts.length === 0 || coordRef === null || coordRef.unitId === null) return;
  const coordUnitId = coordRef.unitId;
  const preExistingUnits = new Set(
    acc.crossUnitExchanges.filter((ex) => ex.toUnitId === coordUnitId).map((ex) => ex.fromUnitId),
  );
  const sorted = [...verdicts].sort((a, b) => a.recordedAtMs - b.recordedAtMs);
  for (const verdict of sorted) {
    const verifierRef = resolveVerdictVerifier(acc, verdict, coordUnitId, preExistingUnits);
    if (verifierRef !== null) emitFormalVerdictExchange(acc, verdict, verifierRef, coordRef);
  }
}

export function extractRunCommunication(
  bundle: InspectedOrganizationRunBundle, index: OrganizationUnitIndex, profiles: readonly AgentProfileView[],
): RunCommunicationResult {
  const lookup = buildRunMemberLookup(bundle, index, profiles);
  const acc: RunCommAcc = {
    bundle,
    lookup,
    eventBySeq: new Map(bundle.events.map((evt) => [evt.seq, evt])),
    isActiveRun: isDagRunInProgressState(bundle.run.state),
    receivedByMemberId: new Map(),
    outgoingByMemberId: new Map(),
    crossUnitExchanges: [],
    memberExchanges: [],
    coveredMemberTargets: new Set(),
    coveredUnitTargets: new Set(),
  };
  for (const receipt of mergeBundlePromptReceipts(bundle)) registerReceiptExchange(acc, receipt);
  for (const evt of [...bundle.events].sort((a, b) => a.seq - b.seq)) registerEventExchanges(acc, evt);
  registerVerdictExchanges(acc);
  return {
    lookup,
    receivedByMemberId: acc.receivedByMemberId,
    outgoingByMemberId: acc.outgoingByMemberId,
    crossUnitExchanges: acc.crossUnitExchanges,
    memberExchanges: acc.memberExchanges,
  };
}

export function compareExchangesChronologically(a: CollaborationExchangeRecord, b: CollaborationExchangeRecord): number {
  if (a.timestampMs !== b.timestampMs) return a.timestampMs - b.timestampMs;
  const seqDiff = (a.seq ?? 0) - (b.seq ?? 0);
  return seqDiff !== 0 ? seqDiff : a.id.localeCompare(b.id);
}

function resolveDominantEdgeKind(
  deliveryCount: number,
  requestCount: number,
  verdictCount: number,
  latestKind: CollaborationExchangeKind,
): CollaborationExchangeKind {
  if (verdictCount > 0 && verdictCount >= deliveryCount && verdictCount >= requestCount) return 'verdict';
  if (requestCount > deliveryCount) return 'request';
  if (deliveryCount > requestCount) return 'delivery';
  return latestKind;
}

function buildDirectedEdge(edgeId: string, list: readonly CollaborationExchangeRecord[]): CollaborationDirectedEdge | null {
  const first = list[0];
  const latest = list.at(-1);
  if (first === undefined || latest === undefined) return null;
  const deliveryCount = list.filter((item) => item.kind === 'delivery').length;
  const requestCount = list.filter((item) => item.kind === 'request').length;
  const verdictCount = list.length - deliveryCount - requestCount;
  const dominantKind = resolveDominantEdgeKind(deliveryCount, requestCount, verdictCount, latest.kind);
  return {
    edgeId,
    fromUnitId: first.fromUnitId,
    toUnitId: first.toUnitId,
    deliveryCount,
    requestCount,
    dominantKind,
    ...(latest.packetKind !== undefined ? { packetKind: latest.packetKind } : {}),
    latestSummary: latest.summary,
    ...(latest.bodyMarkdown !== undefined ? { bodyMarkdown: latest.bodyMarkdown } : {}),
    ...(latest.decisionRequest !== undefined ? { decisionRequest: latest.decisionRequest } : {}),
    ...(latest.riskAndStatus !== undefined ? { riskAndStatus: latest.riskAndStatus } : {}),
    ...(latest.acceptanceCriteria !== undefined ? { acceptanceCriteria: latest.acceptanceCriteria } : {}),
    ...(latest.worktreeSnapshotOid !== undefined ? { worktreeSnapshotOid: latest.worktreeSnapshotOid } : {}),
    inFlight: list.some((item) => item.inFlight),
    latestTimestampMs: latest.timestampMs,
    exchanges: list,
  };
}

export function aggregateDirectedEdges(
  exchanges: readonly CollaborationExchangeRecord[],
): readonly CollaborationDirectedEdge[] {
  const grouped = new Map<string, CollaborationExchangeRecord[]>();
  for (const ex of exchanges) pushMapListItem(grouped, `${ex.fromUnitId}->${ex.toUnitId}`, ex);
  const edges: CollaborationDirectedEdge[] = [];
  for (const [edgeId, list] of grouped.entries()) {
    const edge = buildDirectedEdge(edgeId, list);
    if (edge !== null) edges.push(edge);
  }
  return edges.sort((a, b) =>
    b.latestTimestampMs !== a.latestTimestampMs ? b.latestTimestampMs - a.latestTimestampMs : a.edgeId.localeCompare(b.edgeId),
  );
}
