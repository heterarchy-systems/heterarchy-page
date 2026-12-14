import type {
  CliEngine,
  ComposerAgentSlotSpec,
  ConsoleDagRunConvergenceResponse,
  DagBlueprintDraftItem,
  DiscussionPlanHistoryItem,
  ForgeDashboardDagNode,
  ForgeDagProgressResponse,
} from '../../api/types';
import {
  parseActivityId,
  parseDagRunId,
  parseGoalId,
  parseNodeId,
  type ActivityId,
  type DagRunId,
  type GoalId,
  type WorkspaceId,
} from '../../../shared/ids';
import type {
  DagEdgeView,
  DagNodeView,
  DagRunHistoryItem,
  DagRunRoleKindValue,
  DagRunView,
  DagStateView,
} from '../types/uiModels';

export interface DiscussionBlueprintSourceSession {
  readonly sessionId: string;
  readonly workspaceId: string | null;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
}

export interface ScopedExtraBlueprintDraft {
  readonly workspaceId: string | null;
  readonly projectId: string | null;
  readonly draft: DagBlueprintDraftItem;
}

export interface ExecutionsStudioData {
  readonly dagState: DagStateView;
  readonly dagProgress: ForgeDagProgressResponse | null;
  readonly dagHistory: readonly DagRunHistoryItem[];
  readonly activeDagRunId: string | null;
  readonly linkedDagRun: DagRunView | null;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
}

function safeId<T>(parser: (raw: string) => T, raw: string, fallback: T): T {
  try {
    return parser(raw);
  } catch {
    return fallback;
  }
}

function deterministicUuid(prefix: string, idx: number): string {
  return `${prefix}-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`;
}

function parseDagRunIdFallback(seed: string): DagRunId {
  return safeId(parseDagRunId, seed, parseDagRunId(deterministicUuid('dddddddd', 0)));
}

function sessionMatchesScope(
  session: DiscussionBlueprintSourceSession,
  workspaceId: string | null,
  projectId: string | null | undefined,
): boolean {
  if (workspaceId === null || session.workspaceId === null || session.workspaceId === workspaceId) {
    return true;
  }
  return projectId !== undefined && projectId !== null && session.workspaceId === projectId;
}

function planToDraft(
  sessionId: string,
  plan: DiscussionPlanHistoryItem,
): DagBlueprintDraftItem | null {
  const hasBlueprint = plan.dagBlueprint !== undefined && plan.dagBlueprint !== null;
  if (!hasBlueprint && plan.planTitle.trim().length === 0) {
    return null;
  }
  return {
    id: `${sessionId}:${plan.planId}`,
    sessionId,
    planId: plan.planId,
    title: plan.planTitle,
    promptText: plan.planPrompt,
    blueprint: plan.dagBlueprint ?? null,
    generatedAtMs: plan.generatedAtMs,
    launchedRunId: plan.launches.at(-1)?.runId ?? null,
  };
}

export function extractBlueprintDraftsFromDiscussions(params: {
  readonly sessions: readonly DiscussionBlueprintSourceSession[];
  readonly workspaceId: string | null;
  readonly projectId?: string | null | undefined;
}): readonly DagBlueprintDraftItem[] {
  const { sessions, workspaceId, projectId } = params;
  const drafts: DagBlueprintDraftItem[] = [];
  const seenPlanIds = new Set<string>();
  for (const session of sessions) {
    if (!sessionMatchesScope(session, workspaceId, projectId)) continue;
    for (const plan of session.planHistory ?? []) {
      const draft = planToDraft(session.sessionId, plan);
      if (draft !== null && !seenPlanIds.has(draft.id)) {
        seenPlanIds.add(draft.id);
        drafts.push(draft);
      }
    }
  }
  return drafts.sort((a, b) => b.generatedAtMs - a.generatedAtMs);
}

/** Merge discussion-derived blueprint drafts with standalone Blueprint Studio drafts without duplicates. */
export function mergeBlueprintDrafts(
  primary: readonly DagBlueprintDraftItem[],
  extras: readonly DagBlueprintDraftItem[],
): readonly DagBlueprintDraftItem[] {
  if (extras.length === 0) return primary;
  const seen = new Set(primary.map((item) => item.id));
  const merged = [...primary];
  for (const extra of extras) {
    if (!seen.has(extra.id)) {
      seen.add(extra.id);
      merged.push(extra);
    }
  }
  return merged.sort((a, b) => b.generatedAtMs - a.generatedAtMs);
}

export function upsertScopedExtraBlueprintDraft(
  prev: readonly ScopedExtraBlueprintDraft[],
  entry: ScopedExtraBlueprintDraft,
): readonly ScopedExtraBlueprintDraft[] {
  return [entry, ...prev.filter((item) => item.draft.id !== entry.draft.id)];
}

export function selectScopedExtraBlueprintDrafts(
  entries: readonly ScopedExtraBlueprintDraft[],
  workspaceId: string | null,
  projectId: string | null,
): readonly DagBlueprintDraftItem[] {
  return entries
    .filter(
      (entry) =>
        (workspaceId !== null && entry.workspaceId === workspaceId) ||
        (projectId !== null && entry.projectId === projectId),
    )
    .map((entry) => entry.draft);
}

const SLOT_ROLE_TO_DAG_ROLE: Readonly<Record<string, DagRunRoleKindValue>> = {
  COORDINATOR: 'COORDINATOR',
  RESEARCHER: 'RESEARCHER',
  REVIEWER: 'REVIEWER',
  VERIFIER: 'VERIFIER',
  SYNTHESIZER: 'SYNTHESIZER',
  HELPER: 'WORKER',
};

export function mapBlueprintRosterToComposerSlots(
  draft: DagBlueprintDraftItem,
): readonly ComposerAgentSlotSpec[] {
  const roster = draft.blueprint?.recommendedRoster ?? [];
  return roster.map((slot, idx) => {
    const provider: CliEngine = slot.provider === 'auto' ? 'codex' : slot.provider;
    return {
      slotIndex: idx,
      rosterName: slot.rosterName ?? `${slot.role.toLowerCase()}-${String(idx + 1)}`,
      role: slot.role,
      provider,
      modelId: slot.modelId,
      effect: slot.effect,
      selectionMode: 'manual',
      ...(slot.objective !== null ? { objective: slot.objective } : {}),
      ...(slot.writeFiles !== null ? { writeFiles: slot.writeFiles } : {}),
      allowSubagents: slot.allowSubagents,
    };
  });
}

function makePreviewNode(params: {
  readonly nodeId: string;
  readonly ordinal: number;
  readonly title: string;
  readonly objective: string;
  readonly status: 'ready' | 'pending';
  readonly waitingOn: readonly string[];
  readonly roleKind: DagRunRoleKindValue;
  readonly acceptance?: readonly string[];
  readonly writeFiles?: readonly string[];
}): DagNodeView {
  return {
    nodeId: params.nodeId,
    ordinal: params.ordinal,
    title: params.title,
    objective: params.objective,
    acceptance: params.acceptance ?? [],
    lifecycle: 'pending',
    lifecycleReason: null,
    status: params.status,
    waitingOn: params.waitingOn,
    revision: 1,
    evidenceCount: 0,
    snapshotId: null,
    roleKind: params.roleKind,
    ...(params.writeFiles !== undefined ? { writeFiles: params.writeFiles } : {}),
  };
}

function buildLegacyBlueprintPreview(
  draft: DagBlueprintDraftItem,
  goalId: GoalId,
): ExecutionsStudioData {
  const nodes: readonly DagNodeView[] = [
    makePreviewNode({ nodeId: 'coordinator', ordinal: 1, title: '@coordinator', objective: draft.title, status: 'ready', waitingOn: [], roleKind: 'COORDINATOR' }),
    makePreviewNode({ nodeId: 'worker-1', ordinal: 2, title: '@worker-1', objective: draft.promptText.slice(0, 140), status: 'pending', waitingOn: ['coordinator'], roleKind: 'WORKER' }),
    makePreviewNode({ nodeId: 'verifier-1', ordinal: 3, title: '@verifier-1', objective: 'Verification gate', status: 'pending', waitingOn: ['worker-1'], roleKind: 'VERIFIER' }),
  ];
  const edges: readonly DagEdgeView[] = [
    { upstream: 'coordinator', downstream: 'worker-1' },
    { upstream: 'worker-1', downstream: 'verifier-1' },
  ];
  return {
    dagState: { kind: 'found', goalId, dagRevision: 1, headRevision: 1, nodes, edges, lineage: [] },
    dagProgress: null,
    dagHistory: [{ dagRunId: draft.id, goalId, title: draft.title, dagRevision: 1, state: 'ACTIVE', updatedAtLabel: 'draft', nodes, edges, lineage: [] }],
    activeDagRunId: draft.id,
    linkedDagRun: null,
    convergenceProjection: null,
  };
}

type BlueprintSlice = NonNullable<DagBlueprintDraftItem['blueprint']>['slices'][number];
type BlueprintRoster = NonNullable<DagBlueprintDraftItem['blueprint']>['recommendedRoster'];

function groupSlicesByWave(slices: readonly BlueprintSlice[]): ReadonlyMap<number, BlueprintSlice[]> {
  const byWave = new Map<number, BlueprintSlice[]>();
  for (const slice of [...slices].sort((a, b) => a.waveIndex - b.waveIndex)) {
    const existing = byWave.get(slice.waveIndex) ?? [];
    existing.push(slice);
    byWave.set(slice.waveIndex, existing);
  }
  return byWave;
}

function sliceToPreviewNode(
  slice: BlueprintSlice,
  ordinal: number,
  isFirstWave: boolean,
  upstreamIds: readonly string[],
  roster: BlueprintRoster,
): DagNodeView {
  const slot = roster.find((r) => r.role === slice.role || r.rosterName === slice.sliceId);
  return makePreviewNode({
    nodeId: slice.sliceId,
    ordinal,
    title: `@${slot?.rosterName ?? slice.sliceId} · ${slice.title}`,
    objective: slice.objective,
    status: isFirstWave ? 'ready' : 'pending',
    waitingOn: upstreamIds,
    roleKind: SLOT_ROLE_TO_DAG_ROLE[slice.role] ?? 'WORKER',
    acceptance: slice.nodeAcceptanceCriteria.map((c) => c.text),
    writeFiles: slice.writeFiles,
  });
}

function buildStructuredBlueprintNodes(
  blueprint: NonNullable<DagBlueprintDraftItem['blueprint']>,
): {
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly DagEdgeView[];
  readonly progressNodes: readonly ForgeDashboardDagNode[];
} {
  const byWave = groupSlicesByWave(blueprint.slices);
  const waveNumbers = [...byWave.keys()].sort((a, b) => a - b);
  const nodes: DagNodeView[] = [];
  const edges: DagEdgeView[] = [];
  const progressNodes: ForgeDashboardDagNode[] = [];
  let ordinal = 0;

  waveNumbers.forEach((waveNum, idx) => {
    const prevWave = idx > 0 ? (byWave.get(waveNumbers[idx - 1] ?? -1) ?? []) : [];
    const upstreamIds = prevWave.map((s) => s.sliceId);
    for (const slice of byWave.get(waveNum) ?? []) {
      ordinal += 1;
      nodes.push(sliceToPreviewNode(slice, ordinal, idx === 0, upstreamIds, blueprint.recommendedRoster));
      progressNodes.push({
        nodeId: parseNodeId(deterministicUuid('cccccccc', ordinal)),
        title: slice.title,
        nodeRevision: 1,
        status: 'pending',
      });
      for (const up of upstreamIds) edges.push({ upstream: up, downstream: slice.sliceId });
    }
  });
  return { nodes, edges, progressNodes };
}

function buildStructuredBlueprintPreview(
  draft: DagBlueprintDraftItem,
  blueprint: NonNullable<DagBlueprintDraftItem['blueprint']>,
  workspaceId: WorkspaceId,
  goalId: GoalId,
): ExecutionsStudioData {
  const activityId: ActivityId = parseActivityId(deterministicUuid('bbbbbbbb', 0));
  const { nodes, edges, progressNodes } = buildStructuredBlueprintNodes(blueprint);
  return {
    dagState: { kind: 'found', goalId, dagRevision: 1, headRevision: 1, nodes, edges, lineage: [] },
    dagProgress: {
      workspaceId,
      activityId,
      goalId,
      goalRevision: 1,
      dagRevision: 1,
      revisionId: draft.id,
      sourceState: 'current',
      nodes: progressNodes,
      counts: { pending: progressNodes.length, running: 0, stopped: 0, verified: 0, failed: 0, unknown: 0 },
      canonical: { status: 'pending' },
    },
    dagHistory: [{ dagRunId: draft.id, goalId, title: draft.title, dagRevision: 1, state: 'ACTIVE', updatedAtLabel: 'draft', timestampMs: draft.generatedAtMs, nodes, edges, lineage: [] }],
    activeDagRunId: draft.id,
    linkedDagRun: null,
    convergenceProjection: {
      workspaceId,
      dagRunId: parseDagRunIdFallback(draft.id),
      convergenceLoop: blueprint.convergenceLoop,
      rounds: [{ roundOrdinal: 1, workerAttempt: 1, reviewerVerdict: 'PENDING', verifierOutcome: 'PENDING', circuitTrippedKind: 'NONE', candidateTreeBlake3Hex: null, diffDigestHex: null, verifierSkipped: false, rejectionSummary: null }],
      promptReceipts: [],
    },
  };
}

export function buildBlueprintStudioPreview(
  draft: DagBlueprintDraftItem,
  workspaceId: WorkspaceId,
): ExecutionsStudioData {
  const goalId: GoalId = safeId(parseGoalId, draft.planId ?? '', parseGoalId(deterministicUuid('aaaaaaaa', 0)));
  return draft.blueprint === null
    ? buildLegacyBlueprintPreview(draft, goalId)
    : buildStructuredBlueprintPreview(draft, draft.blueprint, workspaceId, goalId);
}
