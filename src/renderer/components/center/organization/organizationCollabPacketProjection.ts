import { isPlainRecord, parseJsonText } from '../../../../shared/decode';
import type {
  OrganizationCollabInspection,
  OrganizationCollabPacket,
  OrganizationCollabSession,
  OrganizationCollabSessionState,
} from '../../../api/organizationCollabTypes';
import type { DagRunEvent, DagRunState } from '../../../api/types';
import {
  ORCHESTRATOR_UNIT_ID,
  cleanPromptPreviewText,
  stripLeadingMentions,
  summarizeExchangeBody,
  truncateText,
  type InspectedOrganizationRunBundle,
  type OrganizationUnitIndex,
} from './organizationActivityHelpers';
import type {
  ActiveOrganizationCollabSessionSummary,
  CollaborationExchangeKind,
  CollaborationExchangeRecord,
  OfficialExternalPacketKind,
  TeamActiveTaskSummary,
  TeamFolderActivityProjection,
  TeamFolderLiveStatus,
  TeamOfficialExecutiveReportView,
  TeamOfficialOutboxView,
  TeamOfficialPeerPacketView,
} from './organizationViewContracts';

const PROMPT_PREVIEW_MAX_CHARS = 360;
const EXEC_REPORT_FENCE_RE = /```org-executive-report\s*\r?\n([\s\S]*?)```/gi;
const PEER_HANDOFFS_FENCE_RE = /```org-peer-handoffs\s*\r?\n([\s\S]*?)```/gi;

export function isCollabSessionInProgress(state: OrganizationCollabSessionState): boolean {
  return state === 'PLANNING' || state === 'ACTIVE';
}

export function mapOfficialPacketKindToExchangeKind(
  packetKind: OfficialExternalPacketKind,
): CollaborationExchangeKind {
  switch (packetKind) {
    case 'EXECUTIVE_REPORT':
    case 'PEER_HANDOFF':
      return 'delivery';
    case 'CEO_DISPATCH':
    case 'PEER_REJECTION':
      return 'request';
    case 'CEO_ARBITRATION':
      return 'verdict';
  }
}

export function mapCollabSessionStateToDagState(state: OrganizationCollabSessionState): DagRunState {
  switch (state) {
    case 'PLANNING':
    case 'ACTIVE':
      return 'ACTIVE';
    case 'HUMAN_REVIEW':
      return 'HUMAN_REVIEW';
    case 'SETTLED':
      return 'SETTLED';
    case 'FAILED':
    case 'ABORTED':
      return 'ABORTED';
  }
}

export function mapCollabSessionStateToFolderStatus(
  state: OrganizationCollabSessionState,
): TeamFolderLiveStatus {
  if (state === 'PLANNING' || state === 'ACTIVE') return 'working';
  if (state === 'HUMAN_REVIEW') return 'review';
  if (state === 'SETTLED') return 'completed';
  return 'idle';
}

export function buildActiveCollabSessionSummary(
  inspection: OrganizationCollabInspection,
): ActiveOrganizationCollabSessionSummary {
  const { session, delegatedReceipts } = inspection;
  return {
    collabSessionId: session.collabSessionId,
    title: session.title,
    state: session.state,
    selectionMode: session.selectionMode,
    ceoFullDelegation: session.ceoFullDelegation,
    peerRejectionCount: session.peerRejectionCount,
    maxPeerRejectionRounds: session.maxPeerRejectionRounds,
    humanReviewReason: session.humanReviewReason,
    delegatedReceiptsCount: delegatedReceipts.length,
  };
}

export function buildCollabSessionTaskSummary(
  session: OrganizationCollabSession,
  inspection: OrganizationCollabInspection | null,
): TeamActiveTaskSummary {
  const teamRuns =
    inspection !== null && inspection.session.collabSessionId === session.collabSessionId
      ? inspection.teamRuns
      : [];
  const workingCount = teamRuns.filter(
    (tr) => tr.runState === 'ACTIVE' || tr.runState === 'PLANNING' || tr.runState === 'CONVERGING',
  ).length;
  const completedCount = teamRuns.filter((tr) => tr.runState === 'SETTLED').length;
  const totalCount = Math.max(session.selectedTeamIds.length, teamRuns.length);
  return {
    dagRunId: session.collabSessionId,
    entryKind: 'collab_session',
    collabSessionId: session.collabSessionId,
    title: session.title,
    runState: mapCollabSessionStateToDagState(session.state),
    isLive: isCollabSessionInProgress(session.state),
    turnsUsed: teamRuns.length,
    maxTurns: Math.max(1, totalCount * (session.maxPeerRejectionRounds + 1)),
    workingMemberCount: workingCount,
    completedMemberCount: completedCount,
    totalParticipatingCount: totalCount,
    updatedAtMs: session.updatedAtMs,
  };
}

export function resolveTeamBoundCollabRunId(
  teamId: string,
  inspection: OrganizationCollabInspection | null,
): string | null {
  if (inspection === null) return null;
  const matches = inspection.teamRuns
    .filter((tr) => tr.teamId === teamId)
    .sort((a, b) => b.attemptRound - a.attemptRound || b.teamRunOrdinal - a.teamRunOrdinal);
  return matches[0]?.dagRunId ?? null;
}

function resolveUnitDisplayName(
  unitKind: 'ORCHESTRATOR' | 'TEAM',
  teamId: string | null,
  fallbackDisplayName: string,
  index: OrganizationUnitIndex,
): string {
  if (unitKind === 'ORCHESTRATOR') return index.orchestratorDisplayName;
  if (teamId !== null) {
    const team = index.teamById.get(teamId);
    if (team !== undefined) return team.team.name;
  }
  return fallbackDisplayName.trim().length > 0 ? fallbackDisplayName : 'Team';
}

function resolveUnitId(unitKind: 'ORCHESTRATOR' | 'TEAM', teamId: string | null): string {
  return unitKind === 'TEAM' && teamId !== null ? teamId : ORCHESTRATOR_UNIT_ID;
}

function isPacketTargetInFlight(
  packet: OrganizationCollabPacket,
  sessionActive: boolean,
  teamsById: ReadonlyMap<string, TeamFolderActivityProjection>,
): boolean {
  if (!sessionActive || packet.toUnitKind !== 'TEAM' || packet.toTeamId === null) return false;
  const target = teamsById.get(packet.toTeamId);
  return target !== undefined && target.status === 'working';
}

export function projectCollabSessionExchanges(
  inspection: OrganizationCollabInspection,
  index: OrganizationUnitIndex,
  teamsById: ReadonlyMap<string, TeamFolderActivityProjection>,
): readonly CollaborationExchangeRecord[] {
  const { session, packets } = inspection;
  const sessionActive = isCollabSessionInProgress(session.state);
  const sorted = [...packets].sort((a, b) => a.seq - b.seq || a.createdAtMs - b.createdAtMs);
  return sorted.map((packet): CollaborationExchangeRecord => {
    const fromUnitId = resolveUnitId(packet.fromUnitKind, packet.fromTeamId);
    const toUnitId = resolveUnitId(packet.toUnitKind, packet.toTeamId);
    const fromUnitName = resolveUnitDisplayName(
      packet.fromUnitKind,
      packet.fromTeamId,
      packet.fromDisplayName,
      index,
    );
    const toUnitName = resolveUnitDisplayName(
      packet.toUnitKind,
      packet.toTeamId,
      packet.toDisplayName,
      index,
    );
    const previewSource = packet.bodyMarkdown.trim().length > 0 ? packet.bodyMarkdown : packet.summary;
    return {
      id: packet.packetId,
      dagRunId: packet.sourceDagRunId ?? session.collabSessionId,
      runTitle: session.title,
      seq: packet.seq,
      kind: mapOfficialPacketKindToExchangeKind(packet.packetKind),
      packetKind: packet.packetKind,
      fromUnitId,
      fromUnitName,
      fromMemberName: packet.fromDisplayName,
      toUnitId,
      toUnitName,
      toMemberName: packet.toDisplayName,
      toTeamId: packet.toUnitKind === 'TEAM' ? packet.toTeamId : null,
      toProfileId: null,
      summary: packet.summary,
      promptPreview: truncateText(cleanPromptPreviewText(previewSource), PROMPT_PREVIEW_MAX_CHARS),
      fullPromptText: previewSource,
      verifiedReceipt: false,
      bodyMarkdown: packet.bodyMarkdown,
      decisionRequest: packet.decisionRequest,
      riskAndStatus: packet.riskAndStatus,
      acceptanceCriteria: packet.acceptanceCriteria,
      worktreeSnapshotOid: packet.worktreeSnapshotOid,
      sha256: null,
      inFlight: isPacketTargetInFlight(packet, sessionActive, teamsById),
      timestampMs: packet.createdAtMs,
    };
  });
}

function readOptionalTrimmedString(record: Record<string, unknown>, key: string): string | null {
  const raw = record[key];
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readStringList(record: Record<string, unknown>, key: string): readonly string[] {
  const raw = record[key];
  if (!Array.isArray(raw)) return [];
  const items: string[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string' && entry.trim().length > 0) {
      items.push(entry.trim());
    }
  }
  return items;
}

function parseJsonSafe(raw: string): unknown {
  try {
    return parseJsonText(raw.trim(), 'fenced-packet');
  } catch {
    return null;
  }
}

function resolveTeamIdByName(
  teamName: string | null,
  index: OrganizationUnitIndex,
): string | null {
  if (teamName === null) return null;
  const target = teamName.trim().toLowerCase();
  for (const entry of index.teamById.values()) {
    if (entry.team.name.trim().toLowerCase() === target) {
      return entry.team.teamId;
    }
  }
  return null;
}

function parseExecReportFromEvent(
  evt: DagRunEvent,
  dagRunId: string,
): TeamOfficialExecutiveReportView | null {
  EXEC_REPORT_FENCE_RE.lastIndex = 0;
  let lastMatch: RegExpExecArray | null = null;
  let current = EXEC_REPORT_FENCE_RE.exec(evt.body);
  while (current !== null) {
    lastMatch = current;
    current = EXEC_REPORT_FENCE_RE.exec(evt.body);
  }
  const jsonText = lastMatch?.[1];
  if (jsonText === undefined) return null;
  const parsed = parseJsonSafe(jsonText);
  if (!isPlainRecord(parsed)) return null;
  const summary =
    readOptionalTrimmedString(parsed, 'summary') ?? summarizeExchangeBody(evt.body, 140);
  const bodyMarkdown =
    readOptionalTrimmedString(parsed, 'bodyMarkdown') ?? stripLeadingMentions(evt.body);
  return {
    packetId: `parsed-exec-${dagRunId}-${String(evt.seq)}`,
    seq: evt.seq,
    summary,
    bodyMarkdown,
    decisionRequest: readOptionalTrimmedString(parsed, 'decisionRequest'),
    riskAndStatus: readOptionalTrimmedString(parsed, 'riskAndStatus'),
    createdAtMs: evt.createdAtMs,
  };
}

function parseSinglePeerPacket(
  item: unknown,
  evt: DagRunEvent,
  dagRunId: string,
  itemIndex: number,
  index: OrganizationUnitIndex,
): TeamOfficialPeerPacketView | null {
  if (!isPlainRecord(item)) return null;
  const rawKind = readOptionalTrimmedString(item, 'packetKind');
  const packetKind: 'PEER_HANDOFF' | 'PEER_REJECTION' =
    rawKind === 'PEER_REJECTION' ? 'PEER_REJECTION' : 'PEER_HANDOFF';
  const rawTeamId = readOptionalTrimmedString(item, 'toTeamId');
  const rawTeamName = readOptionalTrimmedString(item, 'toTeamName');
  const peerTeamId = rawTeamId ?? resolveTeamIdByName(rawTeamName, index);
  const resolvedTeam = peerTeamId !== null ? index.teamById.get(peerTeamId) : undefined;
  const peerTeamName = rawTeamName ?? resolvedTeam?.team.name ?? 'Peer Team';
  const summary = readOptionalTrimmedString(item, 'summary');
  const bodyMarkdown =
    readOptionalTrimmedString(item, 'workingSpecMarkdown') ??
    readOptionalTrimmedString(item, 'bodyMarkdown') ??
    summary ??
    '';
  if (summary === null && bodyMarkdown.length === 0) return null;
  return {
    packetId: `parsed-peer-${dagRunId}-${String(evt.seq)}-${String(itemIndex)}`,
    seq: evt.seq,
    packetKind,
    direction: 'OUTGOING',
    peerTeamId,
    peerTeamName,
    summary: summary ?? summarizeExchangeBody(bodyMarkdown, 140),
    bodyMarkdown,
    acceptanceCriteria: readStringList(item, 'acceptanceCriteria'),
    worktreeSnapshotOid: readOptionalTrimmedString(item, 'worktreeSnapshotOid'),
    createdAtMs: evt.createdAtMs,
  };
}

function parsePeerPacketsFromEvent(
  evt: DagRunEvent,
  dagRunId: string,
  index: OrganizationUnitIndex,
): readonly TeamOfficialPeerPacketView[] {
  PEER_HANDOFFS_FENCE_RE.lastIndex = 0;
  let lastMatch: RegExpExecArray | null = null;
  let current = PEER_HANDOFFS_FENCE_RE.exec(evt.body);
  while (current !== null) {
    lastMatch = current;
    current = PEER_HANDOFFS_FENCE_RE.exec(evt.body);
  }
  const jsonText = lastMatch?.[1];
  if (jsonText === undefined) return [];
  const parsed = parseJsonSafe(jsonText);
  if (!Array.isArray(parsed)) return [];
  const out: TeamOfficialPeerPacketView[] = [];
  for (let i = 0; i < parsed.length; i += 1) {
    const packet = parseSinglePeerPacket(parsed[i], evt, dagRunId, i, index);
    if (packet !== null) out.push(packet);
  }
  return out;
}

export function parseFencedTeamOutboxFromEvents(
  events: readonly DagRunEvent[],
  dagRunId: string,
  index: OrganizationUnitIndex,
): TeamOfficialOutboxView | undefined {
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  let executiveReport: TeamOfficialExecutiveReportView | null = null;
  let peerPackets: readonly TeamOfficialPeerPacketView[] = [];
  for (const evt of ordered) {
    if (evt.authorKind !== 'MEMBER') continue;
    const parsedExec = parseExecReportFromEvent(evt, dagRunId);
    if (parsedExec !== null) executiveReport = parsedExec;
    const parsedPeers = parsePeerPacketsFromEvent(evt, dagRunId, index);
    if (parsedPeers.length > 0) peerPackets = parsedPeers;
  }
  if (executiveReport === null && peerPackets.length === 0) return undefined;
  return { executiveReport, peerPackets };
}

function buildSessionPeerPacketView(
  packet: OrganizationCollabPacket,
  direction: 'OUTGOING' | 'INCOMING',
  index: OrganizationUnitIndex,
): TeamOfficialPeerPacketView | null {
  if (packet.packetKind !== 'PEER_HANDOFF' && packet.packetKind !== 'PEER_REJECTION') return null;
  const peerTeamId = direction === 'OUTGOING' ? packet.toTeamId : packet.fromTeamId;
  const fallbackName = direction === 'OUTGOING' ? packet.toDisplayName : packet.fromDisplayName;
  const peerTeamName = resolveUnitDisplayName('TEAM', peerTeamId, fallbackName, index);
  return {
    packetId: packet.packetId,
    seq: packet.seq,
    packetKind: packet.packetKind,
    direction,
    peerTeamId,
    peerTeamName,
    summary: packet.summary,
    bodyMarkdown: packet.bodyMarkdown,
    acceptanceCriteria: packet.acceptanceCriteria,
    worktreeSnapshotOid: packet.worktreeSnapshotOid,
    createdAtMs: packet.createdAtMs,
  };
}

function buildOutboxFromSession(
  teamId: string,
  inspection: OrganizationCollabInspection,
  index: OrganizationUnitIndex,
): TeamOfficialOutboxView | undefined {
  const sorted = [...inspection.packets].sort(
    (a, b) => b.seq - a.seq || b.createdAtMs - a.createdAtMs,
  );
  let executiveReport: TeamOfficialExecutiveReportView | null = null;
  const peerPackets: TeamOfficialPeerPacketView[] = [];
  for (const packet of sorted) {
    if (
      executiveReport === null &&
      packet.packetKind === 'EXECUTIVE_REPORT' &&
      packet.fromUnitKind === 'TEAM' &&
      packet.fromTeamId === teamId
    ) {
      executiveReport = {
        packetId: packet.packetId,
        seq: packet.seq,
        summary: packet.summary,
        bodyMarkdown: packet.bodyMarkdown,
        decisionRequest: packet.decisionRequest,
        riskAndStatus: packet.riskAndStatus,
        createdAtMs: packet.createdAtMs,
      };
    }
    if (packet.fromUnitKind === 'TEAM' && packet.fromTeamId === teamId) {
      const outgoing = buildSessionPeerPacketView(packet, 'OUTGOING', index);
      if (outgoing !== null) peerPackets.push(outgoing);
    } else if (packet.toUnitKind === 'TEAM' && packet.toTeamId === teamId) {
      const incoming = buildSessionPeerPacketView(packet, 'INCOMING', index);
      if (incoming !== null) peerPackets.push(incoming);
    }
  }
  if (executiveReport === null && peerPackets.length === 0) return undefined;
  return { executiveReport, peerPackets };
}

export function buildTeamOfficialOutbox(
  teamId: string,
  activeCollabInspection: OrganizationCollabInspection | null,
  currentBundle: InspectedOrganizationRunBundle | null,
  index: OrganizationUnitIndex,
): TeamOfficialOutboxView | undefined {
  if (activeCollabInspection !== null) {
    const fromSession = buildOutboxFromSession(teamId, activeCollabInspection, index);
    if (fromSession !== undefined) return fromSession;
  }
  if (currentBundle === null) return undefined;
  return parseFencedTeamOutboxFromEvents(currentBundle.events, currentBundle.run.dagRunId, index);
}

export function extractLegacyFencedExchangesForRun(
  bundle: InspectedOrganizationRunBundle,
  index: OrganizationUnitIndex,
): readonly CollaborationExchangeRecord[] {
  const teamId = typeof bundle.run.teamId === 'string' ? bundle.run.teamId : null;
  if (teamId === null) return [];
  const teamEntry = index.teamById.get(teamId);
  if (teamEntry === undefined) return [];
  const outbox = parseFencedTeamOutboxFromEvents(bundle.events, bundle.run.dagRunId, index);
  if (outbox === undefined) return [];
  const records: CollaborationExchangeRecord[] = [];
  if (outbox.executiveReport !== null) {
    const report = outbox.executiveReport;
    records.push({
      id: report.packetId,
      dagRunId: bundle.run.dagRunId,
      runTitle: bundle.run.title,
      seq: report.seq,
      kind: 'delivery',
      packetKind: 'EXECUTIVE_REPORT',
      fromUnitId: teamId,
      fromUnitName: teamEntry.team.name,
      fromMemberName: teamEntry.team.name,
      toUnitId: ORCHESTRATOR_UNIT_ID,
      toUnitName: index.orchestratorDisplayName,
      toMemberName: index.orchestratorDisplayName,
      toTeamId: null,
      toProfileId: null,
      summary: report.summary,
      promptPreview: truncateText(cleanPromptPreviewText(report.bodyMarkdown), PROMPT_PREVIEW_MAX_CHARS),
      fullPromptText: report.bodyMarkdown,
      verifiedReceipt: false,
      bodyMarkdown: report.bodyMarkdown,
      decisionRequest: report.decisionRequest,
      riskAndStatus: report.riskAndStatus,
      sha256: null,
      inFlight: false,
      timestampMs: report.createdAtMs,
    });
  }
  for (const peer of outbox.peerPackets) {
    if (peer.peerTeamId === null || peer.peerTeamId === teamId) continue;
    records.push({
      id: peer.packetId,
      dagRunId: bundle.run.dagRunId,
      runTitle: bundle.run.title,
      seq: peer.seq,
      kind: mapOfficialPacketKindToExchangeKind(peer.packetKind),
      packetKind: peer.packetKind,
      fromUnitId: teamId,
      fromUnitName: teamEntry.team.name,
      fromMemberName: teamEntry.team.name,
      toUnitId: peer.peerTeamId,
      toUnitName: peer.peerTeamName,
      toMemberName: peer.peerTeamName,
      toTeamId: peer.peerTeamId,
      toProfileId: null,
      summary: peer.summary,
      promptPreview: truncateText(cleanPromptPreviewText(peer.bodyMarkdown), PROMPT_PREVIEW_MAX_CHARS),
      fullPromptText: peer.bodyMarkdown,
      verifiedReceipt: false,
      bodyMarkdown: peer.bodyMarkdown,
      acceptanceCriteria: peer.acceptanceCriteria,
      worktreeSnapshotOid: peer.worktreeSnapshotOid,
      sha256: null,
      inFlight: false,
      timestampMs: peer.createdAtMs,
    });
  }
  return records;
}

export function resolveEffectiveCollabInspection(
  activeCollabInspection: OrganizationCollabInspection | null | undefined,
  selectedRunId: string | null,
): OrganizationCollabInspection | null {
  if (activeCollabInspection === undefined || activeCollabInspection === null) return null;
  if (selectedRunId === null) return activeCollabInspection;
  if (activeCollabInspection.session.collabSessionId === selectedRunId) return activeCollabInspection;
  if (activeCollabInspection.teamRuns.some((tr) => tr.dagRunId === selectedRunId)) {
    return activeCollabInspection;
  }
  return null;
}

export function buildAvailableGraphRunsWithCollab(params: {
  readonly collabSessions: readonly OrganizationCollabSession[] | undefined;
  readonly effectiveCollab: OrganizationCollabInspection | null;
  readonly allCollabChildRunIds?: ReadonlySet<string> | undefined;
  readonly availableBundles: readonly InspectedOrganizationRunBundle[];
  readonly maxRuns: number;
  readonly buildBundleSummary: (bundle: InspectedOrganizationRunBundle) => TeamActiveTaskSummary;
}): readonly TeamActiveTaskSummary[] {
  const {
    collabSessions,
    effectiveCollab,
    allCollabChildRunIds,
    availableBundles,
    maxRuns,
    buildBundleSummary,
  } = params;
  const childRunIds = new Set<string>(allCollabChildRunIds ?? []);
  for (const teamRun of effectiveCollab?.teamRuns ?? []) {
    childRunIds.add(teamRun.dagRunId);
  }
  const hasCollabSessions = (collabSessions?.length ?? 0) > 0;
  const sessionTasks = (collabSessions ?? []).map((session) =>
    buildCollabSessionTaskSummary(session, effectiveCollab),
  );
  const standaloneTasks = availableBundles
    .filter((b) => {
      if (childRunIds.has(b.run.dagRunId)) return false;
      if (hasCollabSessions && b.run.title.trimStart().startsWith('[Collab]')) return false;
      return true;
    })
    .map(buildBundleSummary);
  return [...sessionTasks, ...standaloneTasks].slice(0, maxRuns);
}

