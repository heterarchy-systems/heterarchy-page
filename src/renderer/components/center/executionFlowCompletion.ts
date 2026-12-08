import {
  classifyDagRunLifecycle,
  dagRunLifecycleToCardState,
  isDagRunCompletedState,
  isDagRunMemberActivelyWorking,
} from '../../api/dagRunLifecycleAuthority';
import { i18n } from '../../i18n';
import type {
  ActiveThreadView,
  ChatOrchestrationCardView,
  ChatTurnMessageView,
  CodeDiffFileView,
  DagNodeView,
  DagRunEventView,
  DagRunMemberView,
  DagRunView,
  DagStateView,
  StreamDisplayState,
  ThreadMicroAction,
  ThreadSummary,
} from '../types/uiModels';
import {
  extractCleanResponseFromStreamText,
  extractPromptFromDagRunEvents,
  projectOrchestrationWaveToDagState,
  type ProjectedWaveDagResult,
} from './waveDagProjection';

const LEADING_MENTION_OR_DONE_RE = /^(?:@[a-z0-9_-]+\s+|\[done\]\s*|\[final_delivery\]\s*)+/i;

export interface CleanFlowDeliverableSummary {
  readonly author: string;
  readonly sequence: number;
  readonly summaryText: string;
}

function cleanEventBody(rawBody: string): string {
  const withoutHeader = rawBody.trim().replace(LEADING_MENTION_OR_DONE_RE, '').trim();
  const extracted = extractCleanResponseFromStreamText(withoutHeader);
  const candidate = extracted.length > 0 ? extracted : withoutHeader;
  return candidate.replace(LEADING_MENTION_OR_DONE_RE, '').trim();
}

function isOperatorBootstrapPost(evt: DagRunEventView, firstSeq: number | undefined): boolean {
  if (evt.authorKind === 'SYSTEM' || evt.authorName === 'operator' || evt.authorName.trim().length === 0) {
    return true;
  }
  return evt.seq === firstSeq && evt.body.trimStart().startsWith('@coordinator');
}

/**
 * Extracts the cleanest final synthesis/verdict deliverable from a completed DAG run,
 * preferring `@coordinator`'s closing synthesis and falling back to `@verifier-*` or latest post.
 */
export function extractCleanDagRunSummary(
  dagRun: DagRunView | null | undefined,
): CleanFlowDeliverableSummary | null {
  if (dagRun == null) {
    return null;
  }
  const serverSummary = dagRun.terminalSummary?.trim() ?? '';
  if (serverSummary.length > 0) {
    const coordRoster =
      dagRun.members.find((m) => m.roleKind === 'COORDINATOR')?.rosterName ?? 'coordinator';
    const latestCoordSeq = dagRun.events.reduce(
      (maxSeq, evt) =>
        evt.authorName === coordRoster && evt.seq > maxSeq ? evt.seq : maxSeq,
      0,
    );
    const fallbackSeq = dagRun.events.reduce(
      (maxSeq, evt) => (evt.seq > maxSeq ? evt.seq : maxSeq),
      0,
    );
    return {
      author: coordRoster,
      sequence: latestCoordSeq > 0 ? latestCoordSeq : fallbackSeq,
      summaryText: serverSummary,
    };
  }
  if (dagRun.events.length === 0) {
    return null;
  }
  const ordered = [...dagRun.events].sort((a, b) => a.seq - b.seq);
  const firstSeq = ordered[0]?.seq;
  const candidates = ordered
    .filter((evt) => !isOperatorBootstrapPost(evt, firstSeq))
    .reverse();

  const preferred =
    candidates.find(
      (evt) =>
        evt.authorName === 'coordinator' && cleanEventBody(evt.body).length > 0,
    ) ??
    candidates.find(
      (evt) =>
        evt.authorName.startsWith('verifier') && cleanEventBody(evt.body).length > 0,
    ) ??
    candidates.find((evt) => cleanEventBody(evt.body).length > 0);

  if (preferred === undefined) {
    return null;
  }
  const summaryText = cleanEventBody(preferred.body);
  if (summaryText.length === 0) {
    return null;
  }
  return {
    author: preferred.authorName,
    sequence: preferred.seq,
    summaryText,
  };
}

function mapDagRunMemberToCardAgentStatus(
  member: DagRunMemberView,
  runState: DagRunView['state'],
): ChatOrchestrationCardView['agents'][number]['status'] {
  if (isDagRunCompletedState(runState)) {
    if (member.memberState === 'KILLED' || member.memberState === 'SUSPENDED_QUOTA') {
      return 'FAILED';
    }
    return 'DONE';
  }
  if (runState === 'ABORTED' || member.memberState === 'KILLED') {
    return member.turnsUsed > 0 ? 'DONE' : 'FAILED';
  }
  if (isDagRunMemberActivelyWorking(member.memberState)) {
    return 'ACTIVE';
  }
  return member.turnsUsed > 0 ? 'DONE' : 'WAITING';
}

function buildHydratedOrchestrationCard(
  dagRun: DagRunView,
  cardState: ChatOrchestrationCardView['state'],
): ChatOrchestrationCardView {
  const coordModel = dagRun.members.find((m) => m.roleKind === 'COORDINATOR')?.modelLabel ?? '';
  const boardPreview = dagRun.events
    .slice(-4)
    .map((evt) => ({
      sequence: evt.seq,
      author: evt.authorName,
      target: evt.mentionsAll ? '@all' : (evt.recipients[0] ?? 'run'),
      text: cleanEventBody(evt.body).slice(0, 140),
    }))
    .filter((entry) => entry.text.length > 0);

  return {
    kind: 'native_run',
    mode: 'dag',
    runId: dagRun.dagRunId,
    title: dagRun.title,
    agentCount: dagRun.members.length,
    topologyLabelKey: 'dag.completion.dagTopology',
    modelLabel: coordModel,
    effectLabel: '',
    state: cardState,
    agents: dagRun.members.map((member) => ({
      agentId: member.memberId,
      handle: `@${member.rosterName}`,
      roleBadge: member.roleKind,
      stageLabel: member.roleKind,
      objective: i18n.t('dag.completion.memberObjective', { mode: member.workspaceMode, turns: member.turnsUsed }),
      status: mapDagRunMemberToCardAgentStatus(member, dagRun.state),
      modelLabel: member.modelLabel,
    })),
    ...(boardPreview.length > 0 ? { boardPreview } : {}),
  };
}

/**
 * Reconstructs a rich `ActiveThreadView` (including `ChatOrchestrationCard` and final
 * assistant deliverable summary) when viewing a DAG execution thread after app reload.
 */
function buildFallbackDagRunActiveThread(params: {
  readonly dagRun: DagRunView;
  readonly microActions: readonly ThreadMicroAction[];
  readonly stream: StreamDisplayState;
}): ActiveThreadView {
  const { dagRun, microActions, stream } = params;
  const cardState = dagRunLifecycleToCardState(
    classifyDagRunLifecycle({
      state: dagRun.state,
      members: dagRun.members,
      events: dagRun.events,
      driverStatus: dagRun.driverStatus,
      terminalDisposition: dagRun.terminalDisposition,
    }),
  );
  const isCompleted = cardState === 'COMPLETED';
  const unsettledDisposition =
    cardState === 'NEEDS_DECISION' || cardState === 'HOLD' ? cardState : null;
  const promptText = extractPromptFromDagRunEvents(dagRun.events) ?? dagRun.title;
  const summary =
    isCompleted || unsettledDisposition !== null ? extractCleanDagRunSummary(dagRun) : null;
  const messages: ChatTurnMessageView[] = [
    {
      id: `hydrated-user-${dagRun.dagRunId}`,
      role: 'user',
      content: promptText,
      executionModeBadge: i18n.t('dag.completion.dagModeBadge'),
      orchestrationCard: buildHydratedOrchestrationCard(dagRun, cardState),
    },
  ];
  if (summary !== null) {
    const finalLabelKey = isCompleted
      ? 'dag.completion.dagFinalLabel'
      : unsettledDisposition === 'NEEDS_DECISION'
        ? 'chat.card.needsDecision'
        : 'chat.card.hold';
    messages.push({
      id: `hydrated-final-${dagRun.dagRunId}`,
      role: 'assistant',
      speakerLabel: `@${summary.author} · #${String(summary.sequence)}`,
      executionStatus: isCompleted ? 'completed' : 'unknown',
      executionStatusLabel: i18n.t(finalLabelKey),
      content: summary.summaryText,
    });
  }
  const totalMembers = Math.max(1, dagRun.members.length);
  const doneMembers = isCompleted
    ? dagRun.members.length
    : dagRun.members.filter((m) => m.turnsUsed > 0).length;

  return {
    threadId: dagRun.dagRunId,
    title: dagRun.title,
    promptText,
    attachedSkillIds: [],
    assistantIntro: '',
    microActions,
    messages,
    stream,
    inlineProgress: {
      completedSteps: doneMembers,
      totalSteps: totalMembers,
      activeWorkers: isCompleted
        ? 0
        : dagRun.members.filter((m) => m.memberState === 'WORKING').length,
      activeVerifiers: dagRun.members.filter((m) => m.roleKind === 'VERIFIER').length,
      runState: isCompleted ? 'COMPLETED' : (unsettledDisposition ?? dagRun.state),
    },
  };
}

export function buildFallbackExecutionActiveThread(params: {
  readonly dagRun: DagRunView | null;
  readonly dagState: DagStateView;
  readonly selectedDagNode: DagNodeView | null;
  readonly diffFiles: readonly CodeDiffFileView[];
  readonly stream: StreamDisplayState;
}): ActiveThreadView {
  const { dagRun, dagState, selectedDagNode, diffFiles, stream } = params;
  const microActions = diffFiles.map((file) => ({
    id: `diff:${file.filePath}`,
    kind: 'edited' as const,
    filePath: file.filePath,
    addedLines: file.addedLines,
    deletedLines: file.deletedLines,
  }));

  if (dagRun !== null) {
    return buildFallbackDagRunActiveThread({
      dagRun,
      microActions,
      stream,
    });
  }

  const completedNodes =
    dagState.kind === 'found'
      ? dagState.nodes.filter((n) => n.lifecycle === 'completed').length
      : 0;
  const totalNodes = dagState.kind === 'found' ? dagState.nodes.length : 1;

  return {
    threadId: 'goal-thread',
    title: i18n.t('dag.completion.goalThreadTitle'),
    promptText: selectedDagNode?.objective ?? i18n.t('dag.completion.goalExecution'),
    attachedSkillIds: [],
    assistantIntro:
      dagState.kind === 'found'
        ? i18n.t('dag.completion.goalRevisionLoaded', { revision: dagState.dagRevision })
        : i18n.t('dag.completion.goalExecutionLoaded'),
    microActions,
    stream,
    inlineProgress: {
      completedSteps: completedNodes,
      totalSteps: totalNodes,
      activeWorkers: 0,
      activeVerifiers: 0,
      runState: completedNodes > 0 && completedNodes === totalNodes ? 'COMPLETED' : null,
    },
  };
}

/**
 * Ensures selecting any `dag-run-*` item in DAG Studio resolves its authoritative
 * projected 3-Wave `DagStateView` and `ForgeDagProgressResponse` from `dagRunHistory`.
 */
export function resolveSelectedProjectedWaveDag(params: {
  readonly primaryProjected: ProjectedWaveDagResult | null;
  readonly activeDagRunId: string | null;
  readonly dagRunHistory: readonly DagRunView[];
  readonly activeThreadSummary: ThreadSummary | null;
  readonly activeWorkspaceId: string | null;
}): ProjectedWaveDagResult | null {
  const {
    primaryProjected,
    activeDagRunId,
    dagRunHistory,
    activeThreadSummary,
    activeWorkspaceId,
  } = params;
  if (
    activeDagRunId === null ||
    !activeDagRunId.startsWith('dag-run-') ||
    primaryProjected?.dagRunItem.dagRunId === activeDagRunId
  ) {
    return primaryProjected;
  }
  const targetDagRunId = activeDagRunId.slice('dag-run-'.length);
  const targetDagRun = dagRunHistory.find((run) => run.dagRunId === targetDagRunId) ?? null;
  if (targetDagRun === null) {
    return primaryProjected;
  }
  return (
    projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary:
        activeThreadSummary?.dagRunId === targetDagRunId ? activeThreadSummary : null,
      activeDraftTurn: null,
      resolvedActiveThread: null,
      dagRun: targetDagRun,
      dagRunHistory,
      activeWorkspaceId:
        targetDagRun.workspaceId.length > 0 ? targetDagRun.workspaceId : activeWorkspaceId,
    }) ?? primaryProjected
  );
}
