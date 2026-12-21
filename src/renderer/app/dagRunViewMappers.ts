import {
  isDagRunInProgressState,
  pickDagRunExecutionContractFields,
} from '../../shared/executionContracts';
import { i18n } from '../i18n';
import type { GoalId, NodeId, SnapshotId } from '../../shared/ids';
import type { ComposerDagTarget } from '../api/runComposerDag';
import type {
  DagRunEvent,
  DagRunInspection,
  ForgeDagCurrentResult,
  ForgeDagRunSettlementGetResult,
  WorkspaceSkillMetadata,
} from '../api/types';
import { resolveActiveDraftThreadView } from '../components/center/chatThreadIsolation';
import { resolveIsolatedSelectedSnapshotEntry } from '../components/center/dagNodeSubagentSlots';
import { mapDagRunMemberFromSqlite } from '../components/center/dagRunAuthority';
import { buildFallbackExecutionActiveThread } from '../components/center/executionFlowCompletion';
import type { DraftThreadTurn } from '../components/center/scheduledNavigation';
import type { ThreadSubmissionSnapshot } from '../components/center/threadSubmissionRegistry';
import type { ProjectedWaveDagResult } from '../components/center/waveDagProjection';
import type {
  ActiveThreadView,
  AgentProfileView,
  CodeDiffFileView,
  DagNodeView,
  DagRunEventView,
  DagRunView,
  DagStateView,
  StreamDisplayState,
  WorkspaceSkillView,
} from '../components/types/uiModels';
import type { StreamBufferEntry, StreamStoreSnapshot } from '../stores/streamBufferStore';
import {
  readBufferForNodeFromSnapshot,
  safeParseNodeId,
  safeParseSnapshotId,
} from './appContracts';

export function derivePlannedExecutionTitle(planTitle: string | undefined, promptText: string): string {
  const trimmedPlanTitle = planTitle?.trim() ?? '';
  if (trimmedPlanTitle.length > 0) return trimmedPlanTitle;
  const resolved =
    promptText
      .split(/\r?\n/)
      .map((line) => line.replace(/^[#>*\s]+/, '').trim())
      .find((line) => line.length > 0 && !/^[-=]+$/.test(line)) ?? i18n.t('dag.workbench.defaultRunTitle');
  return resolved.length > 64 ? resolved.slice(0, 64).trimEnd() : resolved;
}

export function resolveComposerLaunchTarget(dagTarget: ComposerDagTarget): {
  readonly hasDagTarget: boolean;
  readonly targetInput: { readonly dagTarget?: ComposerDagTarget };
} {
  const hasDagTarget = dagTarget.goalId.trim().length > 0;
  return {
    hasDagTarget,
    targetInput: hasDagTarget ? { dagTarget } : {},
  };
}

export function mapSkillMetadata(skill: WorkspaceSkillMetadata): WorkspaceSkillView {
  return {
    id: skill.identifier,
    name: skill.name,
    description: skill.description,
    scope: skill.scope,
    relativePath: skill.identifier,
  };
}

export function mapDagResult(goalId: GoalId, result: ForgeDagCurrentResult): DagStateView {
  if (!result.found) {
    return { kind: 'missing', goalId };
  }
  return {
    kind: 'found',
    goalId: result.goal_id,
    dagRevision: result.dag_revision,
    headRevision: result.head_revision,
    nodes: result.nodes.map((node) => ({
      nodeId: node.node_id,
      ordinal: node.ordinal,
      title: node.title,
      objective: node.objective,
      acceptance: node.acceptance,
      lifecycle: node.lifecycle,
      lifecycleReason: node.lifecycle_reason,
      status: node.status,
      waitingOn: node.waiting_on,
      revision: node.revision,
      evidenceCount: node.evidence_count,
      createdAtMs: node.created_at_ms,
      updatedAtMs: node.updated_at_ms,
      snapshotId: null,
    })),
    edges: result.edges.map((edge) => ({
      upstream: edge.upstream,
      downstream: edge.downstream,
    })),
    lineage: result.lineage.map((item) => ({
      priorNodeId: item.prior_node_id,
      successorNodeId: item.successor_node_id,
      kind: item.kind,
    })),
  };
}

export function parseEventMentions(body: string): {
  readonly recipients: readonly string[];
  readonly mentionsAll: boolean;
} {
  const mentionsAll = /(?:^|\s)@all(?:\b|$)/i.test(body);
  const recipients: string[] = [];
  const regex = /(?:^|\s)@([a-z0-9][a-z0-9_-]*)/gi;
  let match = regex.exec(body);
  while (match !== null) {
    const name = match[1];
    if (name !== undefined && name.toLowerCase() !== 'all' && !recipients.includes(name)) {
      recipients.push(name);
    }
    match = regex.exec(body);
  }
  return { recipients, mentionsAll };
}

export function mapDagRunEvent(event: DagRunEvent): DagRunEventView {
  const parsed = parseEventMentions(event.body);
  return {
    eventId: event.eventId,
    seq: event.seq,
    authorKind: event.authorKind,
    authorName: event.authorName,
    recipients: parsed.recipients,
    mentionsAll: parsed.mentionsAll,
    body: event.body,
    createdAtMs: event.createdAtMs,
  };
}

function pickInspectionOptionalDriverFields(
  inspection: DagRunInspection,
): Partial<
  Pick<
    DagRunView,
    | 'driverStatus'
    | 'terminalDisposition'
    | 'terminalSummary'
    | 'settlementMode'
    | 'settlementQuality'
    | 'activeEscalation'
  >
> {
  return {
    ...(inspection.driverStatus !== undefined ? { driverStatus: inspection.driverStatus } : {}),
    ...(inspection.terminalDisposition !== undefined
      ? { terminalDisposition: inspection.terminalDisposition }
      : {}),
    ...(inspection.terminalSummary !== undefined
      ? { terminalSummary: inspection.terminalSummary }
      : {}),
    ...(inspection.settlementMode !== undefined ? { settlementMode: inspection.settlementMode } : {}),
    ...(inspection.settlementQuality !== undefined
      ? { settlementQuality: inspection.settlementQuality }
      : {}),
    ...(inspection.activeEscalation !== undefined
      ? { activeEscalation: inspection.activeEscalation }
      : {}),
  };
}

export function mapDagRunInspection(
  inspection: DagRunInspection,
  events: readonly DagRunEvent[],
  profiles: readonly AgentProfileView[],
  settlement: ForgeDagRunSettlementGetResult | null,
): DagRunView {
  const mappedMembers = inspection.members.map((member) =>
    mapDagRunMemberFromSqlite(inspection.run, member, profiles),
  );
  const coordinatorWatermark =
    mappedMembers.find((m) => m.roleKind === 'COORDINATOR')?.committedSeenSeq ??
    mappedMembers.reduce((maxSeq, m) => Math.max(maxSeq, m.committedSeenSeq), 0);

  return {
    dagRunId: inspection.run.dagRunId,
    workspaceId: inspection.run.workspaceId,
    teamId: inspection.run.teamId ?? null,
    organizationId: inspection.run.organizationId ?? null,
    title: inspection.run.title,
    state: inspection.run.state,
    ...pickDagRunExecutionContractFields(inspection.run),
    ...pickInspectionOptionalDriverFields(inspection),
    acceptanceCriteria: inspection.acceptanceCriteria,
    ...(inspection.convergenceLoop !== undefined
      ? { convergenceLoop: inspection.convergenceLoop }
      : {}),
    ...(inspection.convergenceRounds !== undefined
      ? { convergenceRounds: inspection.convergenceRounds }
      : {}),
    ...(inspection.promptReceipts !== undefined
      ? { promptReceipts: inspection.promptReceipts }
      : {}),
    requiredVerifierQuorum: inspection.run.requiredVerifierQuorum,
    totalTurnsUsed: inspection.run.totalTurnsUsed,
    maxTotalTurns: inspection.run.maxTotalTurns,
    maxMembers: inspection.run.maxMembers,
    maxSpawnDepth: inspection.run.maxSpawnDepth,
    excludedModelIds: inspection.run.excludedModels ?? [],
    committedSeenWatermark: coordinatorWatermark,
    members: mappedMembers,
    events: events.map(mapDagRunEvent),
    verdicts: inspection.verdicts.map((v) => ({
      verdictId: v.verdictId,
      verifierMemberId: v.verifierMemberId,
      outcome: v.outcome,
      rationale: v.rationale,
      reviewedDiffDigestHex: v.reviewedDiffDigestHex,
    })),
    convergedCommitOid: inspection.run.convergedCommitOid,
    convergedTreeBlake3Hex: inspection.run.convergedTreeBlake3Hex,
    convergedDiffDigestHex: inspection.run.convergedDiffDigestHex,
    settlementId: settlement?.receipt?.settlement_id ?? null,
    settledFileCount: settlement?.receipt?.settled_file_count ?? null,
    outboxSequence: settlement?.outbox_entry?.sequence ?? null,
    timestampMs: inspection.run.createdAtMs,
    endedAtMs: !isDagRunInProgressState(inspection.run.state) ? inspection.run.updatedAtMs : undefined,
  };
}

export function mapSettlementToDiffFiles(
  settlement: ForgeDagRunSettlementGetResult | null,
): readonly CodeDiffFileView[] {
  const receipt = settlement?.receipt;
  if (receipt === null || receipt === undefined) {
    return [];
  }
  const upserted: CodeDiffFileView[] = receipt.upserted_paths.map((filePath) => ({
    filePath,
    changeKind: 'modified',
    addedLines: 0,
    deletedLines: 0,
    lines: [
      {
        kind: 'hunk',
        text: `settled tree ${receipt.settled_tree_blake3.slice(0, 12)} · commit ${receipt.converged_commit_oid.slice(0, 12)}`,
      },
    ],
  }));
  const deleted: CodeDiffFileView[] = receipt.deleted_paths.map((filePath) => ({
    filePath,
    changeKind: 'deleted',
    addedLines: 0,
    deletedLines: 0,
    lines: [
      {
        kind: 'removed',
        text: `- removed in settlement ${receipt.settlement_id}`,
      },
    ],
  }));
  return [...upserted, ...deleted];
}

export function mapStreamBufferToDisplay(
  streamKey: string,
  entry: StreamBufferEntry | undefined,
  fallbackText: string,
  isNodeCompleted: boolean,
): StreamDisplayState {
  if (entry !== undefined) {
    const isCompleted = entry.isComplete;
    return {
      streamKey,
      snapshotId: entry.snapshotId,
      text: entry.text,
      offset: entry.offset,
      isCompleted,
      isStreaming:
        !isCompleted && (entry.streamPhase === 'streaming' || entry.streamPhase === 'catching_up'),
      statusLabel: `${entry.status} · ${entry.streamPhase}`,
      errorMessage: entry.errorMessage,
    };
  }
  return {
    streamKey,
    snapshotId: null,
    text: fallbackText,
    offset: fallbackText.length,
    isCompleted: isNodeCompleted,
    isStreaming: false,
    statusLabel: isNodeCompleted ? 'COMPLETED' : 'IDLE',
    errorMessage: null,
  };
}

export function resolveActiveThreadView(params: {
  readonly initialThread: ActiveThreadView | undefined;
  readonly activeThreadId: string | null;
  readonly parsedSelectedNodeId: NodeId | null;
  readonly selectedDagNode: DagNodeView | null;
  readonly streamSnapshot: StreamStoreSnapshot;
  readonly activeDraftTurn: DraftThreadTurn | null;
  readonly submissionSnapshot: ThreadSubmissionSnapshot;
  readonly activeBufferEntry: StreamBufferEntry | undefined;
  readonly dagState: DagStateView;
  readonly dagRun: DagRunView | null;
  readonly diffFiles: readonly CodeDiffFileView[];
}): ActiveThreadView | null {
  if (params.initialThread !== undefined && params.activeThreadId === params.initialThread.threadId) {
    const nodeBuffer = readBufferForNodeFromSnapshot(
      params.streamSnapshot,
      params.parsedSelectedNodeId,
    );
    const streamOverride =
      params.selectedDagNode !== null
        ? mapStreamBufferToDisplay(
            params.selectedDagNode.nodeId,
            nodeBuffer,
            params.initialThread.stream.text,
            params.selectedDagNode.lifecycle === 'completed',
          )
        : params.initialThread.stream;
    return { ...params.initialThread, stream: streamOverride };
  }

  if (params.activeDraftTurn !== null) {
    const draftLiveStatus = params.submissionSnapshot.liveChatStatusByThreadId.get(
      params.activeDraftTurn.threadId,
    );
    return resolveActiveDraftThreadView({
      draft: params.activeDraftTurn,
      streamEntries: params.streamSnapshot.entries,
      activeBufferEntry: params.activeBufferEntry,
      selectedDagNode: params.selectedDagNode,
      dagState: params.dagState,
      dagRun: params.dagRun,
      liveChatStatus:
        draftLiveStatus !== undefined
          ? { threadId: params.activeDraftTurn.threadId, view: draftLiveStatus }
          : null,
      mapBufferToDisplay: mapStreamBufferToDisplay,
    });
  }

  if (params.dagRun !== null || params.dagState.kind === 'found') {
    const streamKey =
      params.selectedDagNode?.nodeId ?? params.dagRun?.dagRunId ?? 'active-stream';
    return buildFallbackExecutionActiveThread({
      dagRun: params.dagRun,
      dagState: params.dagState,
      selectedDagNode: params.selectedDagNode,
      diffFiles: params.diffFiles,
      stream: mapStreamBufferToDisplay(
        streamKey,
        params.activeBufferEntry,
        '',
        params.selectedDagNode?.lifecycle === 'completed',
      ),
    });
  }

  return null;
}

function buildProjectedWaveFallbackStream(
  studioSelectedNode: DagNodeView,
  projectedWaveDag: ProjectedWaveDagResult | null,
): StreamDisplayState | null {
  if (projectedWaveDag === null) {
    return null;
  }
  const waveMember = projectedWaveDag.memberByNodeId.get(studioSelectedNode.nodeId);
  if (
    waveMember === undefined ||
    (waveMember.output === undefined && waveMember.detail === undefined)
  ) {
    return null;
  }
  const fallbackText = waveMember.output ?? '';
  const lifecycle = studioSelectedNode.lifecycle;
  return {
    streamKey: studioSelectedNode.nodeId,
    snapshotId: waveMember.snapshotId,
    text: fallbackText,
    offset: fallbackText.length,
    isCompleted: lifecycle === 'completed' || lifecycle === 'failed',
    isStreaming: lifecycle === 'active',
    statusLabel: lifecycle === 'failed' ? 'FAILED' : lifecycle === 'completed' ? 'COMPLETED' : 'ACTIVE',
    errorMessage: waveMember.detail ?? null,
  };
}

export function resolveStudioNodeStream(params: {
  readonly studioSelectedNode: DagNodeView | null;
  readonly resolvedActiveThread: ActiveThreadView | null;
  readonly selectedNodeId: string | null;
  readonly selectedSnapshotId: SnapshotId | null;
  readonly currentStudioNodes: readonly DagNodeView[];
  readonly streamSnapshot: StreamStoreSnapshot;
  readonly projectedWaveDag: ProjectedWaveDagResult | null;
}): StreamDisplayState | null {
  const { studioSelectedNode } = params;
  if (studioSelectedNode === null) {
    return params.resolvedActiveThread?.stream ?? null;
  }
  const directSnapshotId =
    studioSelectedNode.snapshotId !== null
      ? safeParseSnapshotId(studioSelectedNode.snapshotId)
      : null;
  const parsedId = safeParseNodeId(studioSelectedNode.nodeId);
  const bufferEntry =
    (directSnapshotId !== null ? params.streamSnapshot.entries.get(directSnapshotId) : undefined) ??
    (parsedId !== null ? readBufferForNodeFromSnapshot(params.streamSnapshot, parsedId) : undefined) ??
    resolveIsolatedSelectedSnapshotEntry({
      selectedNodeId: params.selectedNodeId,
      studioSelectedNodeId: studioSelectedNode.nodeId,
      selectedSnapshotId: params.selectedSnapshotId,
      currentStudioNodes: params.currentStudioNodes,
      streamEntries: params.streamSnapshot.entries,
    });
  if (bufferEntry !== undefined) {
    return mapStreamBufferToDisplay(
      studioSelectedNode.nodeId,
      bufferEntry,
      '',
      studioSelectedNode.lifecycle === 'completed',
    );
  }
  return buildProjectedWaveFallbackStream(studioSelectedNode, params.projectedWaveDag);
}
