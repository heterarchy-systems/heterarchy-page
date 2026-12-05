import {
  classifySwarmRunLifecycle,
  isSwarmMemberActivelyWorking,
  isSwarmRunCompletedState,
  swarmLifecycleToCardState,
} from '../../api/swarmLifecycleAuthority';
import { i18n } from '../../i18n';
import type {
  ActiveThreadView,
  ChatOrchestrationCardView,
  ChatTurnMessageView,
  CodeDiffFileView,
  DagNodeView,
  DagStateView,
  StreamDisplayState,
  SwarmBoardMessageView,
  SwarmMemberView,
  SwarmRunView,
  ThreadMicroAction,
  ThreadSummary,
} from '../types/uiModels';
import {
  extractCleanResponseFromStreamText,
  extractPromptFromDagBoardMessages,
  isDagExecutionSwarmRun,
  projectOrchestrationWaveToDagState,
  type ProjectedWaveDagResult,
} from './waveDagProjection';

const LEADING_MENTION_OR_DONE_RE = /^(?:@[a-z0-9_-]+\s+|\[done\]\s*|\[final_delivery\]\s*)+/i;

export interface CleanFlowDeliverableSummary {
  readonly author: string;
  readonly sequence: number;
  readonly summaryText: string;
}

function cleanBoardMessageBody(rawBody: string): string {
  const withoutHeader = rawBody.trim().replace(LEADING_MENTION_OR_DONE_RE, '').trim();
  const extracted = extractCleanResponseFromStreamText(withoutHeader);
  const candidate = extracted.length > 0 ? extracted : withoutHeader;
  return candidate.replace(LEADING_MENTION_OR_DONE_RE, '').trim();
}

function isOperatorBootstrapPost(msg: SwarmBoardMessageView, firstSeq: number | undefined): boolean {
  if (msg.authorRosterName === 'operator' || msg.authorRosterName.trim().length === 0) {
    return true;
  }
  return msg.sequence === firstSeq && msg.body.trimStart().startsWith('@coordinator');
}

/**
 * Extracts the cleanest final synthesis/verdict deliverable from a completed Swarm/DAG board,
 * preferring `@coordinator`'s closing synthesis and falling back to `@verifier-*` or latest post.
 */
export function extractCleanSwarmBoardSummary(
  swarm: SwarmRunView | null | undefined,
): CleanFlowDeliverableSummary | null {
  if (swarm == null) {
    return null;
  }
  const serverSummary = swarm.terminalSummary?.trim() ?? '';
  if (serverSummary.length > 0) {
    const coordRoster =
      swarm.members.find((m) => m.roleKind === 'COORDINATOR')?.rosterName ?? 'coordinator';
    const latestCoordSeq = swarm.messages.reduce(
      (maxSeq, msg) =>
        msg.authorRosterName === coordRoster && msg.sequence > maxSeq ? msg.sequence : maxSeq,
      0,
    );
    const fallbackSeq = swarm.messages.reduce(
      (maxSeq, msg) => (msg.sequence > maxSeq ? msg.sequence : maxSeq),
      0,
    );
    return {
      author: coordRoster,
      sequence: latestCoordSeq > 0 ? latestCoordSeq : fallbackSeq,
      summaryText: serverSummary,
    };
  }
  if (swarm.messages.length === 0) {
    return null;
  }
  const ordered = [...swarm.messages].sort((a, b) => a.sequence - b.sequence);
  const firstSeq = ordered[0]?.sequence;
  const candidates = ordered
    .filter((msg) => !isOperatorBootstrapPost(msg, firstSeq))
    .reverse();

  const preferred =
    candidates.find(
      (msg) =>
        msg.authorRosterName === 'coordinator' && cleanBoardMessageBody(msg.body).length > 0,
    ) ??
    candidates.find(
      (msg) =>
        msg.authorRosterName.startsWith('verifier') && cleanBoardMessageBody(msg.body).length > 0,
    ) ??
    candidates.find((msg) => cleanBoardMessageBody(msg.body).length > 0);

  if (preferred === undefined) {
    return null;
  }
  const summaryText = cleanBoardMessageBody(preferred.body);
  if (summaryText.length === 0) {
    return null;
  }
  return {
    author: preferred.authorRosterName,
    sequence: preferred.sequence,
    summaryText,
  };
}

function mapSwarmMemberToCardAgentStatus(
  member: SwarmMemberView,
  runState: SwarmRunView['state'],
): ChatOrchestrationCardView['agents'][number]['status'] {
  if (isSwarmRunCompletedState(runState)) {
    if (member.memberState === 'KILLED' || member.memberState === 'SUSPENDED_QUOTA') {
      return 'FAILED';
    }
    return 'DONE';
  }
  if (runState === 'ABORTED' || member.memberState === 'KILLED') {
    return member.turnsUsed > 0 ? 'DONE' : 'FAILED';
  }
  if (isSwarmMemberActivelyWorking(member.memberState)) {
    return 'ACTIVE';
  }
  return member.turnsUsed > 0 ? 'DONE' : 'WAITING';
}

function buildHydratedOrchestrationCard(
  swarm: SwarmRunView,
  mode: 'dag' | 'swarm',
  cardState: ChatOrchestrationCardView['state'],
): ChatOrchestrationCardView {
  const coordModel = swarm.members.find((m) => m.roleKind === 'COORDINATOR')?.modelLabel ?? '';
  const boardPreview = swarm.messages
    .slice(-4)
    .map((msg) => ({
      sequence: msg.sequence,
      author: msg.authorRosterName,
      target: msg.mentionsAll ? '@all' : (msg.recipients[0] ?? '#main'),
      text: cleanBoardMessageBody(msg.body).slice(0, 140),
    }))
    .filter((entry) => entry.text.length > 0);

  return {
    kind: 'native_run',
    mode,
    runId: swarm.swarmRunId,
    title: swarm.title,
    agentCount: swarm.members.length,
    topologyLabelKey: mode === 'dag' ? 'swarm.completion.dagTopology' : 'swarm.completion.swarmTopology',
    modelLabel: coordModel,
    effectLabel: '',
    state: cardState,
    agents: swarm.members.map((member) => ({
      agentId: member.memberId,
      handle: `@${member.rosterName}`,
      roleBadge: member.roleKind,
      stageLabel: mode === 'dag' ? member.roleKind : 'Swarm',
      objective: i18n.t('swarm.completion.memberObjective', { mode: member.workspaceMode, turns: member.turnsUsed }),
      status: mapSwarmMemberToCardAgentStatus(member, swarm.state),
      modelLabel: member.modelLabel,
    })),
    ...(boardPreview.length > 0 ? { boardPreview } : {}),
  };
}

/**
 * Reconstructs a rich `ActiveThreadView` (including `ChatOrchestrationCard` and final
 * assistant deliverable summary) when viewing a Swarm or DAG thread after app reload.
 */
function buildFallbackSwarmActiveThread(params: {
  readonly swarmRun: SwarmRunView;
  readonly microActions: readonly ThreadMicroAction[];
  readonly stream: StreamDisplayState;
  readonly getSwarmExecutionMode: (runId: string) => 'dag' | 'swarm' | null;
}): ActiveThreadView {
  const { swarmRun, microActions, stream, getSwarmExecutionMode } = params;
  const mode: 'dag' | 'swarm' = isDagExecutionSwarmRun(swarmRun, getSwarmExecutionMode)
    ? 'dag'
    : 'swarm';
  const cardState = swarmLifecycleToCardState(
    classifySwarmRunLifecycle({
      state: swarmRun.state,
      members: swarmRun.members,
      messages: swarmRun.messages,
      driverStatus: swarmRun.driverStatus,
      terminalDisposition: swarmRun.terminalDisposition,
    }),
  );
  const isCompleted = cardState === 'COMPLETED';
  const unsettledDisposition =
    cardState === 'NEEDS_DECISION' || cardState === 'HOLD' ? cardState : null;
  const promptText = extractPromptFromDagBoardMessages(swarmRun.messages) ?? swarmRun.title;
  const summary =
    isCompleted || unsettledDisposition !== null ? extractCleanSwarmBoardSummary(swarmRun) : null;
  const messages: ChatTurnMessageView[] = [
    {
      id: `hydrated-user-${swarmRun.swarmRunId}`,
      role: 'user',
      content: promptText,
      executionModeBadge: i18n.t(
        mode === 'dag' ? 'swarm.completion.dagModeBadge' : 'swarm.completion.swarmModeBadge',
      ),
      orchestrationCard: buildHydratedOrchestrationCard(swarmRun, mode, cardState),
    },
  ];
  if (summary !== null) {
    const finalLabelKey = isCompleted
      ? mode === 'dag'
        ? 'swarm.completion.dagFinalLabel'
        : 'swarm.completion.swarmFinalLabel'
      : unsettledDisposition === 'NEEDS_DECISION'
        ? 'chat.card.needsDecision'
        : 'chat.card.hold';
    messages.push({
      id: `hydrated-final-${swarmRun.swarmRunId}`,
      role: 'assistant',
      speakerLabel: `@${summary.author} · #${String(summary.sequence)}`,
      executionStatus: isCompleted ? 'completed' : 'unknown',
      executionStatusLabel: i18n.t(finalLabelKey),
      content: summary.summaryText,
    });
  }
  const totalMembers = Math.max(1, swarmRun.members.length);
  const doneMembers = isCompleted
    ? swarmRun.members.length
    : swarmRun.members.filter((m) => m.turnsUsed > 0).length;

  return {
    threadId: swarmRun.swarmRunId,
    title: swarmRun.title,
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
        : swarmRun.members.filter((m) => m.memberState === 'WORKING').length,
      activeVerifiers: swarmRun.members.filter((m) => m.roleKind === 'VERIFIER').length,
      swarmState: isCompleted ? 'COMPLETED' : (unsettledDisposition ?? swarmRun.state),
    },
  };
}

export function buildFallbackExecutionActiveThread(params: {
  readonly swarmRun: SwarmRunView | null;
  readonly dagState: DagStateView;
  readonly selectedDagNode: DagNodeView | null;
  readonly diffFiles: readonly CodeDiffFileView[];
  readonly stream: StreamDisplayState;
  readonly getSwarmExecutionMode: (runId: string) => 'dag' | 'swarm' | null;
}): ActiveThreadView {
  const { swarmRun, dagState, selectedDagNode, diffFiles, stream, getSwarmExecutionMode } = params;
  const microActions = diffFiles.map((file) => ({
    id: `diff:${file.filePath}`,
    kind: 'edited' as const,
    filePath: file.filePath,
    addedLines: file.addedLines,
    deletedLines: file.deletedLines,
  }));

  if (swarmRun !== null) {
    return buildFallbackSwarmActiveThread({
      swarmRun,
      microActions,
      stream,
      getSwarmExecutionMode,
    });
  }

  const completedNodes =
    dagState.kind === 'found'
      ? dagState.nodes.filter((n) => n.lifecycle === 'completed').length
      : 0;
  const totalNodes = dagState.kind === 'found' ? dagState.nodes.length : 1;

  return {
    threadId: 'goal-thread',
    title: i18n.t('swarm.completion.goalThreadTitle'),
    promptText: selectedDagNode?.objective ?? i18n.t('swarm.completion.goalExecution'),
    attachedSkillIds: [],
    assistantIntro:
      dagState.kind === 'found'
        ? i18n.t('swarm.completion.goalRevisionLoaded', { revision: dagState.dagRevision })
        : i18n.t('swarm.completion.goalExecutionLoaded'),
    microActions,
    stream,
    inlineProgress: {
      completedSteps: completedNodes,
      totalSteps: totalNodes,
      activeWorkers: 0,
      activeVerifiers: 0,
      swarmState: completedNodes > 0 && completedNodes === totalNodes ? 'COMPLETED' : null,
    },
  };
}

/**
 * Ensures selecting any `swarm-dag-*` item in DAG Studio resolves its authoritative
 * projected 3-Wave `DagStateView` and `ForgeDagProgressResponse` from `swarmHistory`.
 */
export function resolveSelectedProjectedWaveDag(params: {
  readonly primaryProjected: ProjectedWaveDagResult | null;
  readonly activeDagRunId: string | null;
  readonly swarmHistory: readonly SwarmRunView[];
  readonly activeThreadSummary: ThreadSummary | null;
  readonly getSwarmExecutionMode: (runId: string) => 'dag' | 'swarm' | null;
  readonly activeWorkspaceId: string | null;
}): ProjectedWaveDagResult | null {
  const {
    primaryProjected,
    activeDagRunId,
    swarmHistory,
    activeThreadSummary,
    getSwarmExecutionMode,
    activeWorkspaceId,
  } = params;
  if (
    activeDagRunId === null ||
    !activeDagRunId.startsWith('swarm-dag-') ||
    primaryProjected?.dagRunItem.dagRunId === activeDagRunId
  ) {
    return primaryProjected;
  }
  const targetSwarmId = activeDagRunId.slice('swarm-dag-'.length);
  const targetSwarm = swarmHistory.find((run) => run.swarmRunId === targetSwarmId) ?? null;
  if (targetSwarm === null) {
    return primaryProjected;
  }
  return (
    projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary:
        activeThreadSummary?.swarmRunId === targetSwarmId ? activeThreadSummary : null,
      activeDraftTurn: null,
      resolvedActiveThread: null,
      swarmRun: targetSwarm,
      swarmHistory,
      getSwarmExecutionMode,
      activeWorkspaceId:
        targetSwarm.workspaceId.length > 0 ? targetSwarm.workspaceId : activeWorkspaceId,
    }) ?? primaryProjected
  );
}
