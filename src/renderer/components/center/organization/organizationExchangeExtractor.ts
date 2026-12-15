import { isDagRunInProgressState } from '../../../../shared/executionContracts';
import type { DagRunEvent, DagRunMember, EdgeDispatchedPromptReceipt } from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import {
  ORCHESTRATOR_UNIT_ID,
  buildRunMemberLookup,
  classifyExchangeKind,
  formatUnitActorLabel,
  isRejectionFeedbackExchange,
  isSystemActorName,
  mergeBundlePromptReceipts,
  normalizeHandle,
  parseMentionsFromBody,
  resolveRunMemberRef,
  stripLeadingMentions,
  summarizeExchangeBody,
  truncateText,
  type InspectedOrganizationRunBundle,
  type OrganizationUnitIndex,
  type RunMemberLookup,
  type RunMemberRef,
} from './organizationActivityHelpers';
import type {
  CollaborationDirectedEdge,
  CollaborationExchangeKind,
  CollaborationExchangeRecord,
  TeamMemberOutgoingEntry,
  TeamMemberPromptEntry,
} from './organizationViewContracts';

const SUMMARY_MAX_CHARS = 140;
const PROMPT_PREVIEW_MAX_CHARS = 360;

export interface RunCommunicationResult {
  readonly lookup: RunMemberLookup;
  readonly receivedByMemberId: ReadonlyMap<string, readonly TeamMemberPromptEntry[]>;
  readonly outgoingByMemberId: ReadonlyMap<string, readonly TeamMemberOutgoingEntry[]>;
  readonly crossUnitExchanges: readonly CollaborationExchangeRecord[];
}

interface RunCommAcc {
  readonly bundle: InspectedOrganizationRunBundle;
  readonly lookup: RunMemberLookup;
  readonly eventBySeq: ReadonlyMap<number, DagRunEvent>;
  readonly isActiveRun: boolean;
  readonly receivedByMemberId: Map<string, TeamMemberPromptEntry[]>;
  readonly outgoingByMemberId: Map<string, TeamMemberOutgoingEntry[]>;
  readonly crossUnitExchanges: CollaborationExchangeRecord[];
  readonly coveredMemberTargets: Set<string>;
  readonly coveredUnitTargets: Set<string>;
}

interface ExchangeEmitInput {
  readonly idPrefix: string;
  readonly seq: number;
  readonly fromRef: RunMemberRef | null;
  readonly fallbackSenderName: string;
  readonly toRef: RunMemberRef;
  readonly textForClassification: string;
  readonly hasRejectionFeedback: boolean;
  readonly summary: string;
  readonly fullPromptText: string;
  readonly promptPreview: string;
  readonly sha256: string | null;
  readonly verifiedReceipt: boolean;
  readonly timestampMs: number;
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
  if (toRef.unitId !== null) {
    acc.coveredUnitTargets.add(`${runId}:${String(seq)}:${toRef.unitId}`);
  }
}

function emitReceivedPrompt(acc: RunCommAcc, input: ExchangeEmitInput): void {
  const fromRole = input.fromRef !== null ? input.fromRef.member.roleKind : null;
  const isFeedback = isRejectionFeedbackExchange(
    fromRole,
    input.toRef.member.roleKind,
    input.textForClassification,
    input.hasRejectionFeedback,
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

function emitOutgoingAndCrossUnit(acc: RunCommAcc, input: ExchangeEmitInput): void {
  const { fromRef, toRef } = input;
  if (fromRef === null) return;
  const runId = acc.bundle.run.dagRunId;
  const exchangeKind = classifyExchangeKind(
    fromRef.unitId,
    fromRef.member.roleKind,
    toRef.member.roleKind,
    input.textForClassification,
    input.hasRejectionFeedback,
  );
  pushMapListItem(acc.outgoingByMemberId, fromRef.member.memberId, {
    id: `${input.idPrefix}-out-${runId}-${String(input.seq)}-${toRef.member.memberId}`,
    seq: input.seq,
    toUnitLabel: formatUnitActorLabel(toRef, toRef.displayName),
    toTeamId: toRef.teamId,
    toProfileId: toRef.profileId,
    kind: exchangeKind,
    summary: input.summary,
    sha256: input.sha256,
    timestampMs: input.timestampMs,
  });
  if (fromRef.unitId === null || toRef.unitId === null || fromRef.unitId === toRef.unitId) return;
  acc.crossUnitExchanges.push({
    id: `${input.idPrefix}-x-${runId}-${String(input.seq)}-${fromRef.member.memberId}-${toRef.member.memberId}`,
    dagRunId: runId,
    runTitle: acc.bundle.run.title,
    seq: input.seq,
    kind: exchangeKind,
    fromUnitId: fromRef.unitId,
    fromUnitName: fromRef.unitName ?? fromRef.displayName,
    fromMemberName: fromRef.displayName,
    toUnitId: toRef.unitId,
    toUnitName: toRef.unitName ?? toRef.displayName,
    toMemberName: toRef.displayName,
    toTeamId: toRef.teamId,
    toProfileId: toRef.profileId,
    summary: input.summary,
    promptPreview: input.promptPreview,
    sha256: input.sha256,
    inFlight: acc.isActiveRun && isMemberInFlight(toRef.member),
    timestampMs: input.timestampMs,
  });
}

function buildReceiptTextFields(
  receipt: EdgeDispatchedPromptReceipt,
  matchingEvent: DagRunEvent | undefined,
): { readonly summary: string; readonly fullPromptText: string; readonly classificationText: string } {
  const rawSummary = receipt.senderTurnSummary.trim();
  const bodyContext = matchingEvent !== undefined ? matchingEvent.body : receipt.assembledCliPrompt;
  const classificationText = rawSummary.length > 0 ? `${rawSummary}\n${bodyContext}` : bodyContext;
  const summary =
    rawSummary.length > 0
      ? truncateText(rawSummary, SUMMARY_MAX_CHARS)
      : summarizeExchangeBody(bodyContext, SUMMARY_MAX_CHARS);
  const fullPromptText =
    receipt.assembledCliPrompt.trim().length > 0 ? receipt.assembledCliPrompt : bodyContext;
  return { summary, fullPromptText, classificationText };
}

function isMemberTargetCovered(acc: RunCommAcc, seq: number, toRef: RunMemberRef): boolean {
  return acc.coveredMemberTargets.has(`${acc.bundle.run.dagRunId}:${String(seq)}:${toRef.member.memberId}`);
}

function registerReceiptExchange(acc: RunCommAcc, receipt: EdgeDispatchedPromptReceipt): void {
  const toRef = resolveRunMemberRef(receipt.toNodeId, acc.lookup);
  if (toRef === null || isMemberTargetCovered(acc, receipt.eventSeq, toRef)) return;
  const fromRef = isSystemActorName(receipt.fromNodeId)
    ? null
    : resolveRunMemberRef(receipt.fromNodeId, acc.lookup);
  if (fromRef !== null && fromRef.member.memberId === toRef.member.memberId) return;
  markTargetCovered(acc, receipt.eventSeq, toRef);
  const matchingEvent = acc.eventBySeq.get(receipt.eventSeq);
  const { summary, fullPromptText, classificationText } = buildReceiptTextFields(receipt, matchingEvent);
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
    promptPreview: truncateText(fullPromptText, PROMPT_PREVIEW_MAX_CHARS),
    sha256: receipt.dispatchedPromptSha256,
    verifiedReceipt: true,
    timestampMs: matchingEvent !== undefined ? matchingEvent.createdAtMs : acc.bundle.run.updatedAtMs,
  };
  emitReceivedPrompt(acc, input);
  emitOutgoingAndCrossUnit(acc, input);
}

function resolveEventAuthor(evt: DagRunEvent, lookup: RunMemberLookup): RunMemberRef | null {
  if (evt.authorKind === 'SYSTEM' || isSystemActorName(evt.authorName)) return null;
  if (evt.authorMemberId !== null) {
    const byId = lookup.byMemberId.get(evt.authorMemberId.toLowerCase());
    if (byId !== undefined) return byId;
  }
  const byName = resolveRunMemberRef(evt.authorName, lookup);
  if (byName !== null) return byName;
  if (normalizeHandle(evt.authorName) === 'coordinator') {
    return lookup.all.find((ref) => ref.member.roleKind === 'COORDINATOR') ?? null;
  }
  return null;
}

function makeEventEmitInput(
  idPrefix: string,
  evt: DagRunEvent,
  fromRef: RunMemberRef | null,
  toRef: RunMemberRef,
  summary: string,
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
    promptPreview: truncateText(stripLeadingMentions(evt.body), PROMPT_PREVIEW_MAX_CHARS),
    sha256: null,
    verifiedReceipt: false,
    timestampMs: evt.createdAtMs,
  };
}

function collectBroadcastTargetsByUnit(
  acc: RunCommAcc,
  evt: DagRunEvent,
  fromRef: RunMemberRef,
  summary: string,
): ReadonlyMap<string, readonly RunMemberRef[]> {
  const runId = acc.bundle.run.dagRunId;
  const targetsByUnit = new Map<string, RunMemberRef[]>();
  for (const ref of acc.lookup.all) {
    if (ref.member.memberId === fromRef.member.memberId) continue;
    if (ref.unitId === null || ref.unitId === fromRef.unitId) continue;
    const memberKey = `${runId}:${String(evt.seq)}:${ref.member.memberId}`;
    if (!acc.coveredMemberTargets.has(memberKey)) {
      acc.coveredMemberTargets.add(memberKey);
      emitReceivedPrompt(acc, makeEventEmitInput('all', evt, fromRef, ref, summary));
    }
    pushMapListItem(targetsByUnit, ref.unitId, ref);
  }
  return targetsByUnit;
}

function registerMentionsAllDispatch(
  acc: RunCommAcc,
  evt: DagRunEvent,
  fromRef: RunMemberRef,
  summary: string,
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
  acc: RunCommAcc,
  evt: DagRunEvent,
  fromRef: RunMemberRef | null,
  recipient: string,
  summary: string,
): void {
  const toRef = resolveRunMemberRef(recipient, acc.lookup);
  if (toRef === null) return;
  if (fromRef !== null && toRef.member.memberId === fromRef.member.memberId) return;
  const memberKey = `${acc.bundle.run.dagRunId}:${String(evt.seq)}:${toRef.member.memberId}`;
  if (acc.coveredMemberTargets.has(memberKey)) return;
  markTargetCovered(acc, evt.seq, toRef);
  const input = makeEventEmitInput('evt', evt, fromRef, toRef, summary);
  emitReceivedPrompt(acc, input);
  emitOutgoingAndCrossUnit(acc, input);
}

function isCoordinatorBroadcast(mentionsAll: boolean, fromRef: RunMemberRef | null): boolean {
  if (!mentionsAll || fromRef === null) return false;
  return fromRef.member.roleKind === 'COORDINATOR' || fromRef.unitId === ORCHESTRATOR_UNIT_ID;
}

function registerEventExchanges(acc: RunCommAcc, evt: DagRunEvent): void {
  const fromRef = resolveEventAuthor(evt, acc.lookup);
  const { recipients, mentionsAll } = parseMentionsFromBody(evt.body);
  const summary = summarizeExchangeBody(evt.body, SUMMARY_MAX_CHARS);
  for (const recipient of recipients) {
    registerMentionRecipient(acc, evt, fromRef, recipient, summary);
  }
  if (isCoordinatorBroadcast(mentionsAll, fromRef) && fromRef !== null) {
    registerMentionsAllDispatch(acc, evt, fromRef, summary);
  }
}

export function extractRunCommunication(
  bundle: InspectedOrganizationRunBundle,
  index: OrganizationUnitIndex,
  profiles: readonly AgentProfileView[],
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
    coveredMemberTargets: new Set(),
    coveredUnitTargets: new Set(),
  };
  for (const receipt of mergeBundlePromptReceipts(bundle)) registerReceiptExchange(acc, receipt);
  for (const evt of [...bundle.events].sort((a, b) => a.seq - b.seq)) registerEventExchanges(acc, evt);
  return {
    lookup,
    receivedByMemberId: acc.receivedByMemberId,
    outgoingByMemberId: acc.outgoingByMemberId,
    crossUnitExchanges: acc.crossUnitExchanges,
  };
}

export function compareExchangesChronologically(
  a: CollaborationExchangeRecord,
  b: CollaborationExchangeRecord,
): number {
  if (a.timestampMs !== b.timestampMs) return a.timestampMs - b.timestampMs;
  const seqDiff = (a.seq ?? 0) - (b.seq ?? 0);
  return seqDiff !== 0 ? seqDiff : a.id.localeCompare(b.id);
}

function buildDirectedEdge(
  edgeId: string,
  list: readonly CollaborationExchangeRecord[],
): CollaborationDirectedEdge | null {
  const first = list[0];
  const latest = list.at(-1);
  if (first === undefined || latest === undefined) return null;
  const deliveryCount = list.filter((item) => item.kind === 'delivery').length;
  const requestCount = list.length - deliveryCount;
  const dominantKind: CollaborationExchangeKind =
    requestCount > deliveryCount
      ? 'request'
      : deliveryCount > requestCount
        ? 'delivery'
        : latest.kind;
  return {
    edgeId,
    fromUnitId: first.fromUnitId,
    toUnitId: first.toUnitId,
    deliveryCount,
    requestCount,
    dominantKind,
    latestSummary: latest.summary,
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
    b.latestTimestampMs !== a.latestTimestampMs
      ? b.latestTimestampMs - a.latestTimestampMs
      : a.edgeId.localeCompare(b.edgeId),
  );
}
