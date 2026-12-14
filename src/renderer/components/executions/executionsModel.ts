import type {
  CliEngine,
  ComposerAgentSlotSpec,
  ConsoleDagRunConvergenceResponse,
  DagBlueprintDraftItem,
  DagRun,
  DagRunEvent,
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
import { mapDagRunEvent } from '../../app/dagRunViewMappers';
import {
  normalizeWaveRoleKind,
  projectOrchestrationWaveToDagState,
} from '../center/waveDagProjection';

export interface DiscussionBlueprintSourceSession {
  readonly sessionId: string;
  readonly workspaceId: string | null;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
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

export function extractBlueprintDraftsFromDiscussions(params: {
  readonly sessions: readonly DiscussionBlueprintSourceSession[];
  readonly workspaceId: string | null;
  readonly projectId?: string | null | undefined;
}): readonly DagBlueprintDraftItem[] {
  const { sessions, workspaceId, projectId } = params;
  const drafts: DagBlueprintDraftItem[] = [];
  const seenPlanIds = new Set<string>();

  for (const session of sessions) {
    const matchesWorkspace =
      workspaceId === null ||
      session.workspaceId === null ||
      session.workspaceId === workspaceId ||
      (projectId !== undefined && projectId !== null && session.workspaceId === projectId);
    if (!matchesWorkspace) {
      continue;
    }
    for (const plan of session.planHistory ?? []) {
      const hasBlueprint = plan.dagBlueprint !== undefined && plan.dagBlueprint !== null;
      if (!hasBlueprint && plan.planTitle.trim().length === 0) {
        continue;
      }
      const dedupeKey = `${session.sessionId}:${plan.planId}`;
      if (seenPlanIds.has(dedupeKey)) {
        continue;
      }
      seenPlanIds.add(dedupeKey);
      const latestLaunch = plan.launches.at(-1);
      drafts.push({
        id: dedupeKey,
        sessionId: session.sessionId,
        planId: plan.planId,
        title: plan.planTitle,
        promptText: plan.planPrompt,
        blueprint: plan.dagBlueprint ?? null,
        generatedAtMs: plan.generatedAtMs,
        launchedRunId: latestLaunch?.runId ?? null,
      });
    }
  }

  return drafts.sort((a, b) => b.generatedAtMs - a.generatedAtMs);
}

/** Merge discussion-derived blueprint drafts with standalone Blueprint Studio drafts without duplicates. */
export function mergeBlueprintDrafts(
  primary: readonly DagBlueprintDraftItem[],
  extras: readonly DagBlueprintDraftItem[],
): readonly DagBlueprintDraftItem[] {
  if (extras.length === 0) {
    return primary;
  }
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

export interface ScopedExtraBlueprintDraft {
  readonly workspaceId: string | null;
  readonly projectId: string | null;
  readonly draft: DagBlueprintDraftItem;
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

export interface ExecutionsStudioData {
  readonly dagState: DagStateView;
  readonly dagProgress: ForgeDagProgressResponse | null;
  readonly dagHistory: readonly DagRunHistoryItem[];
  readonly activeDagRunId: string | null;
  readonly linkedDagRun: DagRunView | null;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
}

function roleKindFromSlotRole(role: string): DagRunRoleKindValue {
  switch (role) {
    case 'COORDINATOR':
      return 'COORDINATOR';
    case 'RESEARCHER':
      return 'RESEARCHER';
    case 'REVIEWER':
      return 'REVIEWER';
    case 'VERIFIER':
      return 'VERIFIER';
    case 'SYNTHESIZER':
      return 'SYNTHESIZER';
    case 'HELPER':
    default:
      return 'WORKER';
  }
}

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

function buildLegacyBlueprintPreview(
  draft: DagBlueprintDraftItem,
  goalId: GoalId,
): ExecutionsStudioData {
  const nodes: readonly DagNodeView[] = [
    {
      nodeId: 'coordinator',
      ordinal: 1,
      title: '@coordinator',
      objective: draft.title,
      acceptance: [],
      lifecycle: 'pending',
      lifecycleReason: null,
      status: 'ready',
      waitingOn: [],
      revision: 1,
      evidenceCount: 0,
      snapshotId: null,
      roleKind: 'COORDINATOR',
    },
    {
      nodeId: 'worker-1',
      ordinal: 2,
      title: '@worker-1',
      objective: draft.promptText.slice(0, 140),
      acceptance: [],
      lifecycle: 'pending',
      lifecycleReason: null,
      status: 'pending',
      waitingOn: ['coordinator'],
      revision: 1,
      evidenceCount: 0,
      snapshotId: null,
      roleKind: 'WORKER',
    },
    {
      nodeId: 'verifier-1',
      ordinal: 3,
      title: '@verifier-1',
      objective: 'Verification gate',
      acceptance: [],
      lifecycle: 'pending',
      lifecycleReason: null,
      status: 'pending',
      waitingOn: ['worker-1'],
      revision: 1,
      evidenceCount: 0,
      snapshotId: null,
      roleKind: 'VERIFIER',
    },
  ];
  const edges: readonly DagEdgeView[] = [
    { upstream: 'coordinator', downstream: 'worker-1' },
    { upstream: 'worker-1', downstream: 'verifier-1' },
  ];
  return {
    dagState: { kind: 'found', goalId, dagRevision: 1, headRevision: 1, nodes, edges, lineage: [] },
    dagProgress: null,
    dagHistory: [
      {
        dagRunId: draft.id,
        goalId,
        title: draft.title,
        dagRevision: 1,
        state: 'ACTIVE',
        updatedAtLabel: 'draft',
        nodes,
        edges,
        lineage: [],
      },
    ],
    activeDagRunId: draft.id,
    linkedDagRun: null,
    convergenceProjection: null,
  };
}

function buildStructuredBlueprintPreview(
  draft: DagBlueprintDraftItem,
  blueprint: NonNullable<DagBlueprintDraftItem['blueprint']>,
  workspaceId: WorkspaceId,
  goalId: GoalId,
): ExecutionsStudioData {
  const activityId: ActivityId = parseActivityId(deterministicUuid('bbbbbbbb', 0));
  const byWave = new Map<number, typeof blueprint.slices[number][]>();
  for (const slice of [...blueprint.slices].sort((a, b) => a.waveIndex - b.waveIndex)) {
    const existing = byWave.get(slice.waveIndex) ?? [];
    existing.push(slice);
    byWave.set(slice.waveIndex, existing);
  }
  const waveNumbers = [...byWave.keys()].sort((a, b) => a - b);
  const nodes: DagNodeView[] = [];
  const edges: DagEdgeView[] = [];
  const progressNodes: ForgeDashboardDagNode[] = [];
  let ordinal = 0;

  for (let i = 0; i < waveNumbers.length; i += 1) {
    const waveNum = waveNumbers[i];
    if (waveNum === undefined) continue;
    const prevWaveSlices = i > 0 ? (byWave.get(waveNumbers[i - 1] ?? -1) ?? []) : [];
    const upstreamIds = prevWaveSlices.map((s) => s.sliceId);
    for (const slice of byWave.get(waveNum) ?? []) {
      ordinal += 1;
      const slot = blueprint.recommendedRoster.find(
        (r) => r.role === slice.role || r.rosterName === slice.sliceId,
      );
      nodes.push({
        nodeId: slice.sliceId,
        ordinal,
        title: `@${slot?.rosterName ?? slice.sliceId} · ${slice.title}`,
        objective: slice.objective,
        acceptance: slice.nodeAcceptanceCriteria.map((c) => c.text),
        lifecycle: 'pending',
        lifecycleReason: null,
        status: i === 0 ? 'ready' : 'pending',
        waitingOn: upstreamIds,
        revision: 1,
        evidenceCount: 0,
        snapshotId: null,
        roleKind: roleKindFromSlotRole(slice.role),
        writeFiles: slice.writeFiles,
      });
      progressNodes.push({
        nodeId: parseNodeId(deterministicUuid('cccccccc', ordinal)),
        title: slice.title,
        nodeRevision: 1,
        status: 'pending',
      });
      for (const up of upstreamIds) edges.push({ upstream: up, downstream: slice.sliceId });
    }
  }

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
    dagHistory: [
      {
        dagRunId: draft.id,
        goalId,
        title: draft.title,
        dagRevision: 1,
        state: 'ACTIVE',
        updatedAtLabel: 'draft',
        timestampMs: draft.generatedAtMs,
        nodes,
        edges,
        lineage: [],
      },
    ],
    activeDagRunId: draft.id,
    linkedDagRun: null,
    convergenceProjection: {
      workspaceId,
      dagRunId: parseDagRunIdFallback(draft.id),
      convergenceLoop: blueprint.convergenceLoop,
      rounds: [
        {
          roundOrdinal: 1,
          workerAttempt: 1,
          reviewerVerdict: 'PENDING',
          verifierOutcome: 'PENDING',
          circuitTrippedKind: 'NONE',
          candidateTreeBlake3Hex: null,
          diffDigestHex: null,
          verifierSkipped: false,
          rejectionSummary: null,
        },
      ],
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

function parseDagRunIdFallback(seed: string): DagRunId {
  return safeId(parseDagRunId, seed, parseDagRunId(deterministicUuid('dddddddd', 0)));
}

export function buildExecutionsRunStudioData(params: {
  readonly run: DagRun;
  readonly events: readonly DagRunEvent[];
  readonly cachedRun: DagRunView | undefined;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
}): ExecutionsStudioData {
  const { run, events, cachedRun, convergenceProjection } = params;
  const mergedEvents =
    events.length > 0 ? events.map(mapDagRunEvent) : (cachedRun?.events ?? []);

  const enrichedDagRun: DagRunView | null =
    cachedRun !== undefined
      ? {
          ...cachedRun,
          events: mergedEvents,
          ...(convergenceProjection !== null
            ? {
                convergenceLoop: convergenceProjection.convergenceLoop,
                convergenceRounds: convergenceProjection.rounds,
                promptReceipts: convergenceProjection.promptReceipts,
              }
            : {}),
        }
      : convergenceProjection !== null && convergenceProjection.promptReceipts.length > 0
        ? {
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
            convergenceLoop: convergenceProjection.convergenceLoop,
            convergenceRounds: convergenceProjection.rounds,
            promptReceipts: convergenceProjection.promptReceipts,
          }
        : null;

  if (cachedRun !== undefined) {
    const projected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: null,
      activeDraftTurn: null,
      resolvedActiveThread: null,
      dagRun: enrichedDagRun,
      dagRunHistory: enrichedDagRun !== null ? [enrichedDagRun] : [],
      activeWorkspaceId: run.workspaceId,
    });
    if (projected !== null) {
      return {
        dagState: projected.dagState,
        dagProgress: projected.dagProgress,
        dagHistory: [projected.dagRunItem],
        activeDagRunId: projected.dagRunItem.dagRunId,
        linkedDagRun: enrichedDagRun,
        convergenceProjection,
      };
    }
  }

  if (convergenceProjection !== null && convergenceProjection.promptReceipts.length > 0) {
    const nodeIds: string[] = [];
    const pushNode = (rawId: string): void => {
      if (!nodeIds.includes(rawId)) {
        nodeIds.push(rawId);
      }
    };
    for (const r of convergenceProjection.promptReceipts) {
      pushNode(r.fromNodeId);
      pushNode(r.toNodeId);
    }
    const nodes: DagNodeView[] = nodeIds.map((id, index) => ({
      nodeId: id,
      ordinal: index + 1,
      title: id.startsWith('@') ? id : `@${id}`,
      objective:
        convergenceProjection.promptReceipts
          .find((r) => r.toNodeId === id)
          ?.senderTurnSummary.slice(0, 120) ?? id,
      acceptance: [],
      lifecycle: run.state === 'SETTLED' ? 'completed' : 'active',
      lifecycleReason: null,
      status: run.state === 'SETTLED' ? 'completed' : 'active',
      waitingOn: [],
      revision: 1,
      evidenceCount: 0,
      snapshotId: null,
      roleKind: normalizeWaveRoleKind(id.split('-')[0] ?? id),
    }));
    const edges: DagEdgeView[] = convergenceProjection.promptReceipts.map((r) => ({
      upstream: r.fromNodeId,
      downstream: r.toNodeId,
    }));
    const goalId = parseGoalId(run.dagRunId);
    return {
      dagState: { kind: 'found', goalId, dagRevision: 1, headRevision: 1, nodes, edges, lineage: [] },
      dagProgress: null,
      dagHistory: [
        {
          dagRunId: run.dagRunId,
          goalId,
          title: run.title,
          dagRevision: 1,
          state: run.state === 'SETTLED' ? 'COMPLETED' : run.state === 'ABORTED' ? 'ABORTED' : 'ACTIVE',
          updatedAtLabel: 'live',
          timestampMs: run.createdAtMs,
          nodes,
          edges,
          lineage: [],
        },
      ],
      activeDagRunId: run.dagRunId,
      linkedDagRun: enrichedDagRun,
      convergenceProjection,
    };
  }

  return {
    dagState: { kind: 'none' },
    dagProgress: null,
    dagHistory: [],
    activeDagRunId: run.dagRunId,
    linkedDagRun: enrichedDagRun,
    convergenceProjection,
  };
}
