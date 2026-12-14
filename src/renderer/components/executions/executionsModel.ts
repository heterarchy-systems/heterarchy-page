import { pickDagRunExecutionContractFields } from '../../../shared/executionContracts';
import { parseGoalId } from '../../../shared/ids';
import type {
  ConsoleDagRunConvergenceResponse,
  DagRun,
  DagRunEvent,
  DagRunInspection,
  DagRunMember,
} from '../../api/types';
import { mapDagRunEvent } from '../../app/dagRunViewMappers';
import type {
  DagEdgeView,
  DagNodeView,
  DagRunEventView,
  DagRunMemberView,
  DagRunRoleKindValue,
  DagRunView,
} from '../types/uiModels';
import type { ExecutionsStudioData } from './executionsBlueprintModel';

export {
  buildBlueprintStudioPreview,
  extractBlueprintDraftsFromDiscussions,
  mapBlueprintRosterToComposerSlots,
  mergeBlueprintDrafts,
  selectScopedExtraBlueprintDrafts,
  upsertScopedExtraBlueprintDraft,
  type DiscussionBlueprintSourceSession,
  type ExecutionsStudioData,
  type ScopedExtraBlueprintDraft,
} from './executionsBlueprintModel';

const SYSTEM_PSEUDO_HANDLES = new Set(['', 'system', 'runner', 'owner', 'user']);

export function isSystemPseudoNode(rawId: string): boolean {
  const normalized = rawId.trim().toLowerCase().replace(/^@/, '');
  return SYSTEM_PSEUDO_HANDLES.has(normalized);
}

const ROLE_HINTS: readonly (readonly [string, DagRunRoleKindValue])[] = [
  ['researcher', 'RESEARCHER'],
  ['coordinator', 'COORDINATOR'],
  ['reviewer', 'REVIEWER'],
  ['verifier', 'VERIFIER'],
  ['synthesizer', 'SYNTHESIZER'],
  ['helper', 'HELPER'],
  ['monitor', 'MONITOR'],
];

function inferRoleKindFromId(rawId: string): DagRunRoleKindValue {
  const lowered = rawId.trim().toLowerCase().replace(/^@/, '');
  for (const [prefix, role] of ROLE_HINTS) {
    if (lowered.startsWith(prefix)) return role;
  }
  return 'WORKER';
}

function formatModelLabel(
  preferredModel: string | null,
  preferredReasoning: string | null,
  fallbackLabel: string | undefined,
): string {
  const model = preferredModel?.trim() ?? '';
  if (model.length === 0) return fallbackLabel ?? 'unknown';
  const reasoning = preferredReasoning?.trim() ?? '';
  return reasoning.length > 0 ? `${model} · ${reasoning}` : model;
}

function firstNonEmpty<T>(...lists: readonly (readonly T[] | undefined)[]): readonly T[] {
  for (const list of lists) {
    if (list !== undefined && list.length > 0) return list;
  }
  return [];
}

function firstDefined<T>(...values: readonly (T | null | undefined)[]): T | null {
  for (const value of values) {
    if (value !== undefined && value !== null) return value;
  }
  return null;
}

function resolveMemberPref(
  member: DagRunMember,
  cached: DagRunMemberView | undefined,
): {
  readonly cliEngine: DagRunMemberView['cliEngine'];
  readonly preferredModel: string | null;
  readonly preferredReasoning: string | null;
  readonly modelLabel: string;
} {
  const pref = member.executionPreference;
  const cliEngine = firstDefined(pref?.cliEngine, cached?.cliEngine) ?? undefined;
  const preferredModel = firstDefined(pref?.preferredModel, cached?.preferredModel);
  const preferredReasoning = firstDefined(pref?.preferredReasoning, cached?.preferredReasoning);
  const modelLabel = formatModelLabel(preferredModel, preferredReasoning, cached?.modelLabel);
  return { cliEngine, preferredModel, preferredReasoning, modelLabel };
}

function mapInspectedMember(
  member: DagRunMember,
  cachedMembers: readonly DagRunMemberView[],
): DagRunMemberView {
  const cached = cachedMembers.find(
    (entry) => entry.memberId === member.memberId || entry.rosterName === member.rosterName,
  );
  const { cliEngine, preferredModel, preferredReasoning, modelLabel } = resolveMemberPref(
    member,
    cached,
  );
  const hasModelPref = preferredModel !== null || preferredReasoning !== null;

  return {
    memberId: member.memberId,
    rosterName: member.rosterName,
    roleKind: member.roleKind,
    workspaceMode: member.workspaceMode,
    worktreePath: member.worktreePath,
    memberState: member.memberState,
    profileId: member.identity.profileId,
    ...(cliEngine !== undefined ? { cliEngine } : {}),
    ...(hasModelPref ? { preferredModel, preferredReasoning } : {}),
    modelLabel,
    committedSeenSeq: member.committedSeenSeq,
    inflightTargetSeq: member.inflightTargetSeq,
    activeSnapshotId: member.activeSnapshotId,
    latestSnapshotId: member.latestSnapshotId ?? null,
    ...(member.usageReceipt !== undefined ? { usageReceipt: member.usageReceipt } : {}),
    turnsUsed: member.turnsUsed,
  };
}

function resolveConvergenceFields(
  inspection: DagRunInspection | null,
  cachedRun: DagRunView | undefined,
  convergenceProjection: ConsoleDagRunConvergenceResponse | null,
): Pick<DagRunView, 'convergenceLoop' | 'convergenceRounds' | 'promptReceipts'> {
  const sources = [convergenceProjection, inspection, cachedRun].filter(
    (s): s is ConsoleDagRunConvergenceResponse | DagRunInspection | DagRunView =>
      s !== null && s !== undefined,
  );
  const convergenceLoop = firstDefined(...sources.map((s) => s.convergenceLoop));
  const convergenceRounds = firstNonEmpty(
    ...sources.map((s) => ('rounds' in s ? s.rounds : s.convergenceRounds)),
  );
  const promptReceipts = firstNonEmpty(...sources.map((s) => s.promptReceipts));
  return { convergenceLoop, convergenceRounds, promptReceipts };
}

function pickOptionalDriverFields(
  inspection: DagRunInspection,
): Partial<Pick<DagRunView, 'driverStatus' | 'terminalDisposition' | 'terminalSummary'>> {
  return {
    ...(inspection.driverStatus !== undefined ? { driverStatus: inspection.driverStatus } : {}),
    ...(inspection.terminalDisposition !== undefined
      ? { terminalDisposition: inspection.terminalDisposition }
      : {}),
    ...(inspection.terminalSummary !== undefined
      ? { terminalSummary: inspection.terminalSummary }
      : {}),
  };
}

function mapSettlementLinks(
  cachedRun: DagRunView | undefined,
): Pick<DagRunView, 'settlementId' | 'settledFileCount' | 'outboxSequence'> {
  return {
    settlementId: cachedRun?.settlementId ?? null,
    settledFileCount: cachedRun?.settledFileCount ?? null,
    outboxSequence: cachedRun?.outboxSequence ?? null,
  };
}

export function mapInspectionToDagRunView(params: {
  readonly inspection: DagRunInspection;
  readonly events: readonly DagRunEventView[];
  readonly cachedRun: DagRunView | undefined;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
}): DagRunView {
  const { inspection, events, cachedRun, convergenceProjection } = params;
  const { run } = inspection;
  const cachedMembers = cachedRun?.members ?? [];
  const members = inspection.members.map((member) => mapInspectedMember(member, cachedMembers));
  const watermark = members.reduce((maxSeq, m) => Math.max(maxSeq, m.committedSeenSeq), 0);

  return {
    dagRunId: run.dagRunId,
    workspaceId: run.workspaceId,
    teamId: run.teamId ?? null,
    organizationId: run.organizationId ?? null,
    title: run.title,
    state: run.state,
    ...pickDagRunExecutionContractFields(run),
    ...pickOptionalDriverFields(inspection),
    acceptanceCriteria: inspection.acceptanceCriteria,
    ...resolveConvergenceFields(inspection, cachedRun, convergenceProjection),
    requiredVerifierQuorum: run.requiredVerifierQuorum,
    totalTurnsUsed: run.totalTurnsUsed,
    maxTotalTurns: run.maxTotalTurns,
    maxMembers: run.maxMembers,
    maxSpawnDepth: run.maxSpawnDepth,
    excludedModelIds: run.excludedModels ?? [],
    committedSeenWatermark: watermark,
    members,
    events,
    verdicts: inspection.verdicts.map((v) => ({
      verdictId: v.verdictId,
      verifierMemberId: v.verifierMemberId,
      outcome: v.outcome,
      rationale: v.rationale,
      reviewedDiffDigestHex: v.reviewedDiffDigestHex,
    })),
    convergedCommitOid: run.convergedCommitOid,
    convergedTreeBlake3Hex: run.convergedTreeBlake3Hex,
    convergedDiffDigestHex: run.convergedDiffDigestHex,
    ...mapSettlementLinks(cachedRun),
    timestampMs: run.createdAtMs,
    endedAtMs: run.updatedAtMs,
  };
}

function buildNodesFromMembers(
  run: DagRun,
  members: readonly DagRunMemberView[],
): readonly DagNodeView[] {
  const settled = run.state === 'SETTLED' || run.state === 'CANDIDATE_READY';
  return members.map((member, index) => {
    const done = settled || member.memberState === 'STOPPED' || member.turnsUsed > 0;
    const status = done ? 'completed' : member.memberState === 'WORKING' ? 'active' : 'pending';
    return {
      nodeId: member.memberId,
      ordinal: index + 1,
      title: `@${member.rosterName}`,
      objective: member.modelLabel,
      acceptance: [],
      lifecycle: status,
      lifecycleReason: null,
      status,
      waitingOn: [],
      revision: 1,
      evidenceCount: member.turnsUsed,
      snapshotId: member.latestSnapshotId ?? member.activeSnapshotId,
      roleKind: member.roleKind,
      usageReceipt: member.usageReceipt ?? null,
    };
  });
}

function buildNodesFromReceipts(
  run: DagRun,
  convergenceProjection: ConsoleDagRunConvergenceResponse,
): { readonly nodes: readonly DagNodeView[]; readonly edges: readonly DagEdgeView[] } {
  const nodeIds: string[] = [];
  const pushNode = (rawId: string): void => {
    if (!isSystemPseudoNode(rawId) && !nodeIds.includes(rawId)) nodeIds.push(rawId);
  };
  for (const receipt of convergenceProjection.promptReceipts) {
    pushNode(receipt.fromNodeId);
    pushNode(receipt.toNodeId);
  }
  const done = run.state === 'SETTLED' || run.state === 'CANDIDATE_READY';
  const nodes: DagNodeView[] = nodeIds.map((id, index) => ({
    nodeId: id,
    ordinal: index + 1,
    title: id.startsWith('@') ? id : `@${id}`,
    objective:
      convergenceProjection.promptReceipts
        .find((r) => r.toNodeId === id)
        ?.senderTurnSummary.slice(0, 120) ?? id,
    acceptance: [],
    lifecycle: done ? 'completed' : 'active',
    lifecycleReason: null,
    status: done ? 'completed' : 'active',
    waitingOn: [],
    revision: 1,
    evidenceCount: 0,
    snapshotId: null,
    roleKind: inferRoleKindFromId(id),
  }));
  const validSet = new Set(nodeIds);
  const edges: DagEdgeView[] = convergenceProjection.promptReceipts
    .filter((r) => validSet.has(r.fromNodeId) && validSet.has(r.toNodeId))
    .map((r) => ({ upstream: r.fromNodeId, downstream: r.toNodeId }));
  return { nodes, edges };
}

function resolveEnrichedDagRun(params: {
  readonly run: DagRun;
  readonly mergedEvents: readonly DagRunEventView[];
  readonly cachedRun: DagRunView | undefined;
  readonly inspection: DagRunInspection | null;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
}): DagRunView | null {
  const { run, mergedEvents, cachedRun, inspection, convergenceProjection } = params;
  if (inspection !== null) {
    return mapInspectionToDagRunView({ inspection, events: mergedEvents, cachedRun, convergenceProjection });
  }
  if (cachedRun !== undefined) {
    return { ...cachedRun, events: mergedEvents, ...resolveConvergenceFields(null, cachedRun, convergenceProjection) };
  }
  if (convergenceProjection === null || convergenceProjection.promptReceipts.length === 0) {
    return null;
  }
  return {
    dagRunId: run.dagRunId,
    workspaceId: run.workspaceId,
    title: run.title,
    state: run.state,
    requiredVerifierQuorum: run.requiredVerifierQuorum,
    totalTurnsUsed: run.totalTurnsUsed,
    maxTotalTurns: run.maxTotalTurns,
    committedSeenWatermark: 0,
    members: [],
    events: mergedEvents,
    verdicts: [],
    convergedCommitOid: run.convergedCommitOid,
    convergedTreeBlake3Hex: run.convergedTreeBlake3Hex,
    convergedDiffDigestHex: run.convergedDiffDigestHex,
    settlementId: null,
    settledFileCount: null,
    outboxSequence: null,
    timestampMs: run.createdAtMs,
    endedAtMs: run.updatedAtMs,
    convergenceLoop: convergenceProjection.convergenceLoop,
    convergenceRounds: convergenceProjection.rounds,
    promptReceipts: convergenceProjection.promptReceipts,
  };
}

function buildFoundStudioResult(params: {
  readonly run: DagRun;
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly DagEdgeView[];
  readonly linkedDagRun: DagRunView | null;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
}): ExecutionsStudioData {
  const { run, nodes, edges, linkedDagRun, convergenceProjection } = params;
  const goalId = parseGoalId(run.dagRunId);
  const historyState =
    run.state === 'SETTLED' ? 'COMPLETED' : run.state === 'ABORTED' ? 'ABORTED' : 'ACTIVE';
  return {
    dagState: { kind: 'found', goalId, dagRevision: 1, headRevision: 1, nodes, edges, lineage: [] },
    dagProgress: null,
    dagHistory: [{ dagRunId: run.dagRunId, goalId, title: run.title, dagRevision: 1, state: historyState, updatedAtLabel: 'live', timestampMs: run.createdAtMs, nodes, edges, lineage: [] }],
    activeDagRunId: run.dagRunId,
    linkedDagRun,
    convergenceProjection,
  };
}

function resolveStudioTopology(
  run: DagRun,
  linkedDagRun: DagRunView | null,
  convergenceProjection: ConsoleDagRunConvergenceResponse | null,
): { readonly nodes: readonly DagNodeView[]; readonly edges: readonly DagEdgeView[] } | null {
  if (linkedDagRun !== null && linkedDagRun.members.length > 0) {
    return { nodes: buildNodesFromMembers(run, linkedDagRun.members), edges: [] };
  }
  if (convergenceProjection !== null && convergenceProjection.promptReceipts.length > 0) {
    const fromReceipts = buildNodesFromReceipts(run, convergenceProjection);
    return fromReceipts.nodes.length > 0 ? fromReceipts : null;
  }
  return null;
}

export function buildExecutionsRunStudioData(params: {
  readonly run: DagRun;
  readonly events: readonly DagRunEvent[];
  readonly cachedRun: DagRunView | undefined;
  readonly inspection?: DagRunInspection | null | undefined;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
}): ExecutionsStudioData {
  const { run, events, cachedRun, inspection = null, convergenceProjection } = params;
  const mergedEvents = events.length > 0 ? events.map(mapDagRunEvent) : (cachedRun?.events ?? []);
  const linkedDagRun = resolveEnrichedDagRun({ run, mergedEvents, cachedRun, inspection, convergenceProjection });
  const topology = resolveStudioTopology(run, linkedDagRun, convergenceProjection);

  if (topology !== null) {
    return buildFoundStudioResult({ run, ...topology, linkedDagRun, convergenceProjection });
  }
  return {
    dagState: { kind: 'none' },
    dagProgress: null,
    dagHistory: [],
    activeDagRunId: run.dagRunId,
    linkedDagRun,
    convergenceProjection,
  };
}
