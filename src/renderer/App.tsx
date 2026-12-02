import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { currentLocale, i18n } from './i18n';
import {
  createRequestId,
  parseActivityId,
  parseGoalId,
  parseNodeId,
  parseProfileId,
  parseProfileRevision,
  parseScopeRevision,
  parseSnapshotId,
  parseSwarmMemberId,
  parseSwarmMessageId,
  parseSwarmRunId,
  parseWorkspaceId,
  type ActivityId,
  type GoalId,
  type SnapshotId,
  type SwarmRunId,
  type WorkspaceId,
} from '../shared/ids';
import type { DesktopAppInfo, HeterarchyDesktopBridge } from '../shared/ipc';
import { useCliQuotaUsage } from './api/useCliQuotaUsage';
import {
  DEFAULT_GATEWAY_BASE_URL,
  GatewayClient,
  GatewayHttpError,
  GatewayOfflineError,
  resolveBrowserGatewayClientOptions, resolveDesktopGatewayClientSwap,
} from './api/gatewayClient';
import type {
  BrokerSettingsRequest,
  BrokerSettingsResponse,
  CastElectionVoteRequest,
  CastProposalVoteRequest,
  CliSettingsResponse,
  CliToolKey,
  ConsoleItemMeta,
  CreateGovernanceProposalRequest,
  CreateGovernanceTeamRequest,
  ConsoleProjectItem,
  CreateProfileRequest,
  DiscussionPersonaItem,
  DiscussionSessionResponse,
  DiscussionSessionSummary,
  EnsureConsoleProjectScopeResponse,
  OAuthMcpStatusResponse,
  OrganizationGovernanceResponse,
  CreateScheduleRequest,
  DaemonLogsResponse,
  ForgeDagCurrentResult,
  ForgeDagProgressResponse,
  ForgeDashboardScope,
  ForgeGoal,
  ForgeLocationEntry,
  ForgeSwarmSettlementGetResult,
  ForgeWorkspaceEntry,
  ForgeWorkspaceScope,
  McpConnectionsResponse,
  OrchestrationRealtimeEvent,
  RegisteredWorkspaceScope,
  ScheduledJobItem,
  SkillPackageItem,
  SkillPackagesResponse,
  SwarmBoardMessage,
  SwarmRun,
  SwarmRunInspection,
  UpsertMcpConnectionRequest,
  UpsertSkillPackageRequest,
  UpsertDiscussionPersonaRequest,
  WorkspaceSkillMetadata,
} from './api/types';
import {
  pickPreferredObservableMember,
  resolveObservableMemberAttempt,
  resolveObservableMemberSnapshotId,
  swarmSnapshotFilter,
} from './api/swarmSnapshot';
import {
  resolveComposerDagTarget,
  runComposerSwarm,
  type ComposerAgentSlotSpec,
  type ComposerDagTarget,
  type ComposerSwarmAuthority,
} from './api/runComposerSwarm';
import { executeStudioSwarmResume } from './api/resumeComposerSwarm';
import {
  loadPersistedApprovalMode,
  nextCycledApprovalMode,
  resolveEffectiveApprovalMode,
  resolveRunApprovalMode,
  savePersistedApprovalMode,
  saveRunApprovalMode,
  toConsoleChatWireApprovalMode,
} from './api/approvalModeStorage';
import {
  applyMemberOutcomeToNativeCard,
  createSwarmRunLiveSyncController,
  finalizeAutonomousNativeCard,
  mergeNativeCardAgentsOnRun,
  resolveHeaderStudioToggleVisibility,
  retireReplacedSwarmRun,
  selectSwarmRunStateAfterRefresh,
} from './api/swarmLiveSyncHelpers';
import {
  inspectWorkspaceSwarmRunsBounded,
  reconcileInspectedSwarmThreads,
} from './api/workspaceSwarmLoader';
import { ActiveThreadStream } from './components/center/ActiveThreadStream';
import {
  canReuseActiveDraftTurn,
  dispatchConsoleChatWithLiveStatus,
  resolveActiveDraftThreadView,
  type ChatLiveStatusState,
} from './components/center/chatThreadIsolation';
import type { ComposerSubmitMeta } from './components/center/composerDocumentAttachments';
import {
  appendSwarmImagePathsNote,
  type ConsoleMediaUploader,
} from './components/common/imageAttachments';
import { AgentProfilesView } from './components/center/AgentProfilesView';
import { DagStudioCanvasView } from './components/center/DagStudioCanvasView';
import { purgeSnapshotIdsFireAndForget } from './api/snapshotOutputHelpers';
import {
  buildInMemoryPriorWaveContext,
  collectForgeDagSnapshotIds,
  fetchAndBuildPriorWaveContextForRetry,
  resolveRestorableDagNodeTarget,
  resolveRestorableSwarmMemberTarget,
  resolveWorkspaceIdForSwarmRun,
  restoreStudioSnapshotIfMissing,
} from './components/center/snapshotRestoreHelpers';
import {
  extractDagStateNodes,
  mergeDagSlotSubagentPreferences,
  resolveIsolatedSelectedSnapshotEntry,
  resolveNativeRunAutonomousFlags,
  resolveSubmissionAgentSlots,
  toggleDagNodeSubagentsInSlots,
} from './components/center/dagNodeSubagentSlots';
import {
  buildEffectiveDagHistory,
  filterNativeSwarmRunsOnly,
  isDagExecutionSwarmRun,
  projectOrchestrationWaveToDagState,
  resolveLinkedSwarmForDagStudio,
} from './components/center/waveDagProjection';
import {
  applySwarmConsoleMeta,
  buildDagRetryLaunchPlan,
  loadAuthoritativeDagRetryContext,
  mapAgentProfileToView,
  mapSwarmMemberFromSqlite,
  mergeSwarmRunMonotonic,
  resolveActiveDagSwarmRunId,
  resolveAuthoritativeProfilesForMembers,
  upsertSwarmRunInHistory,
} from './components/center/dagSwarmAuthority';
import {
  detectPromptExecutionMode,
  isModelExcluded,
  resolveAllowedBenchmarkModel,
} from './components/center/orchestrationPromptBuilders';
import {
  executionModelExclusions,
  isExecutionModelModeAllowed,
  type ExecutionModelMode,
} from './config/executionModelMode';
import { buildModelAvailabilityMap } from './config/modelAvailability';
import { formatRelativeAge as formatRelativeAgeAt } from './config/relativeAge';
import { BENCHMARK_MODELS } from './config/modelCatalog';
import { EmptyStarterCanvas } from './components/center/EmptyStarterCanvas';
import { type ComposerExecutionMode } from './components/center/FloatingComposer';
import {
  IsolatedFloatingComposer,
  type IsolatedComposerHandle,
} from './components/center/IsolatedFloatingComposer';
import { OrganizationModeView } from './components/center/OrganizationModeView';
import { ScheduledView } from './components/center/ScheduledView';
import {
  hasActiveScheduledOccurrence,
  openScheduledOccurrence,
  scheduledSidebarChrome,
  scheduledWorkspaceScope,
  startScheduledViewRefreshLoop,
  type DraftThreadTurn,
} from './components/center/scheduledNavigation';
import { SettingsView, type SettingsSectionId } from './components/center/SettingsView';
import { SkillsDirectoryView } from './components/center/SkillsDirectoryView';
import {
  SwarmStudioCanvasView,
  type SwarmShutdownOutcome,
} from './components/center/SwarmStudioCanvasView';
import { ThreadHeader } from './components/center/ThreadHeader';
import { GatewayBanner } from './components/common/GatewayBanner';
import { NotificationToastViewport } from './components/common/NotificationCenterUi';
import { LeftIconRail, type GatewayHealthTone, type RailDestination } from './components/rail/LeftIconRail';
import {
  DiscussionRoom,
  type DiscussionHandoffDefaults,
  type DiscussionPlannedExecutionPayload,
  type DiscussionRoomHandle,
  type DiscussionSessionSnapshot,
} from './components/center/DiscussionRoom';
import { extractDiscussionMultipartyFields } from './components/center/discussionMultipartyConfig';
import {
  refreshOAuthMcpStatusSafely,
  useConsoleRuntimeSettings,
} from './api/runtimeSettingsHelpers';
import { useModeratorSystemPrompts } from './hooks/useModeratorSystemPrompts';
import {
  abortAndPersistDeletedExecutions,
  abortDagRunBeforeDeleteAndPurge,
  abortSwarmRunBeforeDeleteAndPurge,
  clearPlanLaunchesInSessions,
  collectPriorSessionExecutionIds,
  pruneDraftThreadsByRemovedIds,
  pruneWorkspaceThreadsByRemovedIds,
  type ActiveFrontendRunHandle,
} from './components/center/planExecutionCleanup';
import { buildPlanExecutionStatusIndex } from './components/center/planExecutionStatus';
import {
  buildFallbackExecutionActiveThread,
  resolveSelectedProjectedWaveDag,
} from './components/center/executionFlowCompletion';
import {
  createDiscussionRoomClient,
  deriveClientFallbackCompactions,
  sessionAssistantsToRecord,
  sessionEffectsToRecord,
  sessionModelsToRecord,
  sessionToActiveStep,
  sessionToActiveSteps,
  sessionToResult,
  sessionToStepSpecs,
  sessionToTurns,
} from './components/center/runDiscussion';
import { CreateProjectModal } from './components/sidebar/CreateProjectModal';
import {
  reconcileDiscussionListPreservingOrder,
  reconcileWorkspaceThreadsMap,
  upsertDiscussionSessionPreservingOrder,
} from './components/sidebar/discussionListOrder';
import {
  deduplicateWorkspaceRecords,
  findDuplicateProject,
  normalizeProjectName,
  normalizeProjectPath,
  type ExistingProjectSummary,
} from './components/sidebar/projectUniqueness';
import { ProjectSidebar } from './components/sidebar/ProjectSidebar';
import type {
  ActiveThreadView,
  ChatOrchestrationCardView,
  ChatTurnMessageView,
  AgentProfileView,
  ApprovalMode,
  CodeDiffFileView,
  DagRunHistoryItem,
  DagStateView,
  ProjectWorkspaceView,
  StreamDisplayState,
  SwarmBoardMessageView,
  SwarmMemberView,
  SwarmRunView,
  ThreadSummary,
  WorkspaceSkillView,
  WorkspaceTabId,
} from './components/types/uiModels';
import {
  DiscussionRightPane,
  type DiscussionRightTabId,
} from './components/workspace/DiscussionRightPane';
import { resolveDiscussionChromeState } from './components/workspace/discussionPaneHelpers';
import { RightWorkspacePane } from './components/workspace/RightWorkspacePane';
import {
  isDagOrGovernanceRealtimeEvent,
  isSwarmRealtimeEvent,
  RealtimeSyncStore,
} from './stores/realtimeSyncStore';
import { defaultNotificationCenterStore } from './stores/notificationCenterStore';
import { StreamBufferStore, type StreamBufferEntry, type StreamStoreSnapshot } from './stores/streamBufferStore';

export interface AppProps {
  readonly client?: GatewayClient | undefined;
  readonly streamStore?: StreamBufferStore | undefined;
  readonly realtimeStore?: RealtimeSyncStore | undefined;
  readonly desktopBridge?: HeterarchyDesktopBridge | undefined;
  readonly initialCenterView?: RailDestination | undefined;
  readonly initialThread?: ActiveThreadView | undefined;
  readonly initialDagState?: DagStateView | undefined;
  readonly initialSwarm?: SwarmRunView | undefined;
  readonly initialDiffFiles?: readonly CodeDiffFileView[] | undefined;
  readonly initialSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skipInitialFetch?: boolean | undefined;
}

interface WorkspaceRecord {
  readonly workspaceId: WorkspaceId;
  readonly displayName: string;
  readonly locator: string;
  readonly hostPath?: string | null | undefined;
  readonly scope: ForgeWorkspaceScope | null;
  readonly registeredScope: RegisteredWorkspaceScope | null;
  readonly isLocalDraft: boolean;
}

interface ComposerSelectionState {
  readonly modelId: string;
  readonly provider: string;
  readonly effect: string;
  readonly fastMode: boolean;
}

type ChatTurnSubmission =
  | { readonly kind: 'chat' }
  | { readonly kind: 'native'; readonly mode: 'dag' | 'swarm'; readonly count: number };

interface ChatTurnSubmissionOverrides {
  readonly forceNewThread?: boolean | undefined;
  readonly replacesSwarmRunId?: string | undefined;
  readonly modelMode?: ExecutionModelMode | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly selection?: ComposerSelectionState | undefined;
  readonly targetWorkspace?: WorkspaceRecord | null | undefined;
  readonly parentThreadId?: string | undefined;
  readonly preferredTitle?: string | undefined;
  readonly openStudio?: boolean | undefined;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly equippedSkillIds?: readonly string[] | undefined;
  readonly startFromWaveIndex?: number | undefined;
  readonly priorWaveContext?: string | undefined;
  readonly autonomousCoordinator?: boolean | undefined;
  readonly inheritedFavorite?: boolean | undefined;
  readonly planId?: string | undefined;
  readonly imagePaths?: readonly string[] | undefined;
}

function discussionBelongsToWorkspace(
  session: DiscussionSessionSnapshot,
  workspace: WorkspaceRecord,
  listedWorkspaceIds: ReadonlySet<string>,
): boolean {
  if (session.workspaceId === workspace.workspaceId) {
    return true;
  }
  if (session.workspaceId === null || !listedWorkspaceIds.has(session.workspaceId)) {
    const sessionPath = normalizeProjectPath(session.workspacePath ?? '');
    const workspacePath = normalizeProjectPath(resolveWorkspaceHostPath(workspace) ?? '');
    return sessionPath.length > 0 && workspacePath.length > 0 && sessionPath === workspacePath;
  }
  return false;
}

function derivePlannedExecutionTitle(planTitle: string | undefined, promptText: string): string {
  const trimmedPlanTitle = planTitle?.trim() ?? '';
  if (trimmedPlanTitle.length > 0) return trimmedPlanTitle;
  const resolved = promptText
    .split(/\r?\n/)
    .map((line) => line.replace(/^[#>*\s]+/, '').trim())
    .find((line) => line.length > 0 && !/^[-=]+$/.test(line)) ?? '구현 실행';
  return resolved.length > 64 ? resolved.slice(0, 64).trimEnd() : resolved;
}

/**
 * Age source for a draft row: the matched workspace thread, else the newest local message time.
 * With neither there is no honest age, so the label stays empty instead of a frozen "just now".
 */
function inheritedThreadAge(
  draft: DraftThreadTurn,
  matched: ThreadSummary | undefined,
): Pick<ThreadSummary, 'relativeAge' | 'updatedAtMs'> {
  if (matched !== undefined) {
    return { relativeAge: matched.relativeAge, updatedAtMs: matched.updatedAtMs };
  }
  const newestMessageMs = (draft.messages ?? []).reduce<number | undefined>(
    (latest, message) =>
      message.createdAtMs !== undefined && (latest === undefined || message.createdAtMs > latest)
        ? message.createdAtMs
        : latest,
    undefined,
  );
  return newestMessageMs === undefined ? { relativeAge: '' } : { relativeAge: '', updatedAtMs: newestMessageMs };
}

function draftTurnToThreadSummary(
  draft: DraftThreadTurn,
  workspaceIdOverride: string,
  matchedWsThread?: ThreadSummary,
  preserveId?: string,
): ThreadSummary {
  const kind = draft.executionMode !== undefined ? 'execution' : 'chat';
  const status: ThreadSummary['status'] =
    draft.awaitingReply === true
      ? 'running'
      : draft.executionMode !== undefined
        ? (matchedWsThread?.status ?? (draft.swarmRunId != null ? 'completed' : 'unavailable'))
        : undefined;
  return {
    id: preserveId ?? draft.threadId,
    workspaceId: workspaceIdOverride,
    goalId: draft.goalId ?? matchedWsThread?.goalId ?? null,
    swarmRunId: draft.swarmRunId ?? null,
    kind,
    ...(draft.executionMode !== undefined ? { executionMode: draft.executionMode } : {}),
    ...(status !== undefined ? { status } : {}),
    title: draft.title,
    ...inheritedThreadAge(draft, matchedWsThread),
    unread: matchedWsThread?.unread ?? false,
    branchName: 'main',
    favorite: draft.favorite === true || matchedWsThread?.favorite === true,
    ...(draft.parentThreadId !== undefined ? { parentThreadId: draft.parentThreadId } : {}),
  };
}

const DEFAULT_COMPOSER_SELECTION: ComposerSelectionState = {
  modelId: 'claude-sonnet-5-5',
  provider: 'claude',
  effect: 'high',
  fastMode: false,
};

function currentTimeMs(): number {
  return Date.now();
}

function isAbortError(error: unknown, signal: AbortSignal): boolean {
  return (
    signal.aborted ||
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function isCliAvailabilityError(error: unknown, reason: string): boolean {
  if (
    error instanceof GatewayHttpError &&
    /^(INVALID_CLI_EXECUTABLE|CLI_UNAVAILABLE|CLI_NOT_FOUND|CLI_AUTH_REQUIRED|CLI_LOGIN_REQUIRED)$/i.test(
      error.code,
    )
  ) {
    return true;
  }
  return /CLI\s*연결|실행\s*경로와\s*로그인|실행\s*파일을\s*확인|CLI_UNAVAILABLE|INVALID_CLI_EXECUTABLE/i.test(
    reason,
  );
}

/** Snapshot age text; sidebar rows re-format from `updatedAtMs` at render (see ThreadAgeLabel). */
function formatRelativeAge(updatedAtMs: number): string {
  return formatRelativeAgeAt(i18n.t, Date.now(), updatedAtMs);
}

function formatDiscussionStatusAge(session: DiscussionSessionSnapshot): string {
  switch (session.status) {
    case 'running':
      return i18n.t('threads.age.running');
    case 'completed':
      return formatRelativeAge(session.updatedAtMs);
    case 'partial':
      return i18n.t('threads.age.partial');
    case 'unavailable':
      return i18n.t('threads.age.unavailable');
  }
}

function discussionSnapshotToThreadSummary(
  session: DiscussionSessionSnapshot,
  workspaceIdOverride?: string,
): ThreadSummary {
  const trimmedBranchLabel =
    session.branchLabel !== undefined && session.branchLabel !== null
      ? session.branchLabel.trim()
      : '';
  return {
    id: session.sessionId,
    workspaceId: workspaceIdOverride ?? session.workspaceId ?? '',
    goalId: null,
    swarmRunId: null,
    kind: 'discussion',
    status: session.status,
    title: session.title,
    relativeAge: formatDiscussionStatusAge(session),
    updatedAtMs: session.updatedAtMs,
    unread: false,
    branchName: trimmedBranchLabel.length > 0 ? trimmedBranchLabel : 'main',
    ...(session.parentSessionId !== undefined &&
    session.parentSessionId !== null &&
    session.parentSessionId.length > 0
      ? { parentThreadId: session.parentSessionId }
      : {}),
    ...(trimmedBranchLabel.length > 0 ? { branchLabel: trimmedBranchLabel } : {}),
    ...(session.forkedFromTurnSeq !== undefined && session.forkedFromTurnSeq !== null
      ? { forkedFromTurnSeq: session.forkedFromTurnSeq }
      : {}),
    favorite: session.favorite,
  };
}

function mapSkillMetadata(skill: WorkspaceSkillMetadata): WorkspaceSkillView {
  return {
    id: skill.identifier,
    name: skill.name,
    description: skill.description,
    scope: skill.scope,
    relativePath: skill.identifier,
  };
}

function mapDagResult(goalId: GoalId, result: ForgeDagCurrentResult): DagStateView {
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

function parseBoardMentions(body: string): {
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

function mapSwarmMessage(message: SwarmBoardMessage): SwarmBoardMessageView {
  const parsed = parseBoardMentions(message.body);
  return {
    messageId: message.messageId,
    sequence: message.sequence,
    authorRosterName: message.authorRosterName,
    recipients: parsed.recipients,
    mentionsAll: parsed.mentionsAll,
    body: message.body,
    submittedAtMs: message.submittedAtMs,
  };
}

function mapSwarmInspection(
  inspection: SwarmRunInspection,
  messages: readonly SwarmBoardMessage[],
  profiles: readonly AgentProfileView[],
  settlement: ForgeSwarmSettlementGetResult | null,
): SwarmRunView {
  const mappedMembers = inspection.members.map((member) =>
    mapSwarmMemberFromSqlite(inspection.run, member, profiles),
  );
  const coordinatorWatermark =
    mappedMembers.find((m) => m.roleKind === 'COORDINATOR')?.committedSeenSeq ??
    mappedMembers.reduce((maxSeq, m) => Math.max(maxSeq, m.committedSeenSeq), 0);

  return {
    swarmRunId: inspection.run.swarmRunId,
    workspaceId: inspection.run.workspaceId,
    title: inspection.run.title,
    state: inspection.run.state,
    requiredVerifierQuorum: inspection.run.requiredVerifierQuorum,
    totalTurnsUsed: inspection.run.totalTurnsUsed,
    maxTotalTurns: inspection.run.maxTotalTurns,
    maxMembers: inspection.run.maxMembers,
    maxSpawnDepth: inspection.run.maxSpawnDepth,
    excludedModelIds: inspection.run.excludedModels ?? [],
    committedSeenWatermark: coordinatorWatermark,
    members: mappedMembers,
    messages: messages.map(mapSwarmMessage),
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
    endedAtMs:
      inspection.run.state !== 'ACTIVE' && inspection.run.state !== 'CONVERGING'
        ? inspection.run.updatedAtMs
        : undefined,
  };
}

function mapSettlementToDiffFiles(
  settlement: ForgeSwarmSettlementGetResult | null,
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

function mapStreamBufferToDisplay(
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

const CENTER_VIEW_TITLE_KEYS = {
  empty: 'rail.newChat',
  discussion: 'rail.discussion',
  skills: 'rail.skills',
  profiles: 'rail.profiles',
  organization: 'rail.organization',
  scheduled: 'rail.scheduled',
  settings: 'rail.settings',
} as const satisfies Readonly<Record<Exclude<RailDestination, 'thread'>, string>>;

function isRightPaneEligibleView(view: RailDestination): boolean {
  return view === 'thread';
}

function decodeForgeLocatorRelativeRoot(locator: string): string {
  if (locator.startsWith('hf1:')) {
    const parts = locator.split(':');
    const encodedRoot = parts[3];
    if (encodedRoot !== undefined && encodedRoot.length > 0 && typeof globalThis.atob === 'function') {
      try {
        const base64 = encodedRoot.replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
        const bytes = Uint8Array.from(globalThis.atob(padded), (character) => character.charCodeAt(0));
        const decoded = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
        if (decoded.length > 0) {
          return decoded;
        }
      } catch {
        // Fall through to raw locator below
      }
    }
  }
  return locator;
}

function decodeForgeLocatorDisplayName(locator: string): string {
  const relativeRoot = decodeForgeLocatorRelativeRoot(locator);
  return relativeRoot.split('/').at(-1) ?? relativeRoot;
}

function isAbsoluteHostPath(candidate: string): boolean {
  return candidate.startsWith('/') || /^[A-Za-z]:[\\/]/.test(candidate);
}

function resolveWorkspaceHostPath(workspace: WorkspaceRecord | null): string | null {
  if (workspace === null) {
    return null;
  }
  const explicitHostPath = workspace.hostPath?.trim() ?? '';
  if (explicitHostPath.length > 0 && isAbsoluteHostPath(explicitHostPath)) {
    return explicitHostPath;
  }
  const candidate = decodeForgeLocatorRelativeRoot(workspace.locator).trim();
  if (isAbsoluteHostPath(candidate)) {
    return candidate;
  }
  return null;
}

function consoleProjectToWorkspaceRecord(item: ConsoleProjectItem): WorkspaceRecord {
  return {
    workspaceId: item.projectId,
    displayName: item.displayName,
    locator: item.hostPath,
    hostPath: item.hostPath,
    scope: null,
    registeredScope: null,
    isLocalDraft: true,
  };
}

function mergeAndDeduplicateWorkspaces(
  records: readonly WorkspaceRecord[],
): readonly WorkspaceRecord[] {
  const hostPathById = new Map<string, string>();
  const hostPathByName = new Map<string, string>();
  for (const record of records) {
    const explicit = record.hostPath?.trim() ?? '';
    const candidate =
      explicit.length > 0 ? explicit : record.isLocalDraft ? record.locator.trim() : '';
    if (candidate.length > 0 && isAbsoluteHostPath(candidate)) {
      if (!hostPathById.has(record.workspaceId)) {
        hostPathById.set(record.workspaceId, candidate);
      }
      const normName = normalizeProjectName(record.displayName);
      if (normName.length > 0 && !hostPathByName.has(normName)) {
        hostPathByName.set(normName, candidate);
      }
    }
  }
  const enriched = records.map((record) => {
    const existing = record.hostPath?.trim() ?? '';
    if (existing.length > 0) {
      return record;
    }
    const fallback =
      hostPathById.get(record.workspaceId) ??
      hostPathByName.get(normalizeProjectName(record.displayName));
    return fallback !== undefined ? { ...record, hostPath: fallback } : record;
  });
  return deduplicateWorkspaceRecords(enriched);
}

async function loadEnabledLocationWorkspaces(
  activeClient: GatewayClient,
  locations: readonly ForgeLocationEntry[],
  signal?: AbortSignal,
): Promise<ReadonlyMap<string, readonly ForgeWorkspaceEntry[]>> {
  const pairs = await Promise.all(
    locations.map(async (loc) => {
      if (loc.state !== 'enabled') {
        return [loc.location_id, []] as const;
      }
      const entries = await activeClient
        .listForgeWorkspaces(loc.location_id, loc.revision, signal)
        .catch((): readonly ForgeWorkspaceEntry[] => []);
      return [loc.location_id, entries] as const;
    }),
  );
  return new Map<string, readonly ForgeWorkspaceEntry[]>(pairs);
}

function buildWorkspaceRecords(
  locations: readonly ForgeLocationEntry[],
  workspacesByLocation: ReadonlyMap<string, readonly ForgeWorkspaceEntry[]>,
  scopes: readonly RegisteredWorkspaceScope[],
  localDrafts: readonly WorkspaceRecord[],
): readonly WorkspaceRecord[] {
  const byId = new Map<string, WorkspaceRecord>();

  for (const scope of scopes) {
    byId.set(scope.workspaceId, {
      workspaceId: scope.workspaceId,
      displayName: decodeForgeLocatorDisplayName(scope.locator),
      locator: scope.locator,
      scope: {
        workspace_id: scope.workspaceId,
        workspace_revision: scope.workspaceRevision,
        locator: {
          location_id: scope.locationId,
          expected_revision: scope.locationRevision,
          relative_root: decodeForgeLocatorRelativeRoot(scope.locator),
        },
      },
      registeredScope: scope,
      isLocalDraft: false,
    });
  }

  for (const location of locations) {
    const entries = workspacesByLocation.get(location.location_id) ?? [];
    for (const entry of entries) {
      const existing = byId.get(entry.workspace_id);
      byId.set(entry.workspace_id, {
        workspaceId: entry.workspace_id,
        displayName: entry.display_name,
        locator: entry.locator,
        scope: {
          workspace_id: entry.workspace_id,
          workspace_revision: entry.workspace_revision,
          locator: {
            location_id: location.location_id,
            expected_revision: location.revision,
            relative_root: decodeForgeLocatorRelativeRoot(entry.locator),
          },
        },
        registeredScope: existing?.registeredScope ?? null,
        isLocalDraft: false,
      });
    }
  }

  for (const draft of localDrafts) {
    const existing = byId.get(draft.workspaceId);
    if (existing !== undefined) {
      const existingHostPath = existing.hostPath?.trim() ?? '';
      const draftHostPath = draft.hostPath?.trim() ?? '';
      if (existingHostPath.length === 0 && draftHostPath.length > 0) {
        byId.set(draft.workspaceId, { ...existing, hostPath: draftHostPath });
      }
    } else {
      byId.set(draft.workspaceId, draft);
    }
  }

  return mergeAndDeduplicateWorkspaces(Array.from(byId.values()));
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function readBufferForNodeFromSnapshot(
  snapshot: StreamStoreSnapshot,
  nodeId: ReturnType<typeof parseNodeId> | null,
): StreamBufferEntry | undefined {
  if (nodeId === null) {
    return undefined;
  }
  const boundSnapshotId = snapshot.nodeBindings.get(nodeId);
  return boundSnapshotId !== undefined ? snapshot.entries.get(boundSnapshotId) : undefined;
}

function safeParseNodeId(raw: string): ReturnType<typeof parseNodeId> | null {
  try {
    return parseNodeId(raw);
  } catch {
    return null;
  }
}

function safeParseSnapshotId(raw: string): SnapshotId | null {
  try {
    return parseSnapshotId(raw);
  } catch {
    return null;
  }
}

function safeParseSwarmRunId(raw: string): SwarmRunId | null {
  try {
    return parseSwarmRunId(raw);
  } catch {
    return null;
  }
}

export { projectOrchestrationWaveToDagState } from './components/center/waveDagProjection';

function discussionSummaryToSnapshot(
  summary: DiscussionSessionSummary,
): DiscussionSessionSnapshot {
  return {
    sessionId: summary.sessionId,
    workspaceId: summary.workspaceId,
    workspaceName: summary.workspaceName,
    workspacePath: summary.workspacePath,
    title: summary.title,
    goal: summary.goal,
    presetId: summary.presetId,
    maxRounds: summary.maxRounds,
    models: sessionModelsToRecord(summary.models),
    effects: sessionEffectsToRecord(summary.models),
    assistants: sessionAssistantsToRecord(summary.models),
    attachedSkillIds: summary.attachedSkills,
    steps: [],
    turns: [],
    activeStep: null,
    status: summary.status,
    result: null,
    unavailableMessage: summary.unavailableMessage,
    ...(summary.stoppedByUser ? { stoppedByUser: true } : {}),
    roundCounter: summary.roundCounter,
    ...(summary.parentSessionId !== undefined
      ? { parentSessionId: summary.parentSessionId }
      : {}),
    ...(summary.forkedFromTurnSeq !== undefined
      ? { forkedFromTurnSeq: summary.forkedFromTurnSeq }
      : {}),
    ...(summary.branchLabel !== undefined ? { branchLabel: summary.branchLabel } : {}),
    ...(summary.latestCompletion !== undefined
      ? { latestCompletion: summary.latestCompletion }
      : {}),
    ...(summary.pendingExtension !== undefined
      ? { pendingExtension: summary.pendingExtension }
      : {}),
    favorite: summary.favorite,
    startedAtMs: summary.startedAtMs,
    ...(summary.stepStartedAtMs !== null ? { stepStartedAtMs: summary.stepStartedAtMs } : {}),
    updatedAtMs: summary.updatedAtMs,
  };
}

function discussionResponseToSnapshot(
  session: DiscussionSessionResponse,
): DiscussionSessionSnapshot {
  const turns = sessionToTurns(session);
  return {
    sessionId: session.sessionId,
    requestId: session.requestId,
    workspaceId: session.workspaceId,
    workspaceName: session.workspaceName,
    workspacePath: session.workspacePath,
    title: session.title,
    goal: session.goal,
    presetId: session.presetId,
    maxRounds: session.maxRounds,
    enableWebSearch: session.enableWebSearch,
    models: sessionModelsToRecord(session.models),
    effects: sessionEffectsToRecord(session.models),
    assistants: sessionAssistantsToRecord(session.models),
    ...(session.personas !== undefined ? { personas: session.personas } : {}),
    attachedSkillIds: session.attachedSkills,
    steps: sessionToStepSpecs(session.steps),
    turns,
    activeStep: sessionToActiveStep(session),
    activeSteps: sessionToActiveSteps(session),
    status: session.status,
    result: sessionToResult(session, turns),
    unavailableMessage: session.unavailableMessage,
    ...(session.stoppedByUser ? { stoppedByUser: true } : {}),
    roundCounter: session.roundCounter,
    ...(session.parentSessionId !== undefined ? { parentSessionId: session.parentSessionId } : {}),
    ...(session.forkedFromTurnSeq !== undefined ? { forkedFromTurnSeq: session.forkedFromTurnSeq } : {}),
    ...(session.branchLabel !== undefined ? { branchLabel: session.branchLabel } : {}),
    ...(session.quotaExhaustedRole !== undefined ? { quotaExhaustedRole: session.quotaExhaustedRole } : {}),
    ...(session.adrReceipt !== undefined ? { adrReceipt: session.adrReceipt } : {}),
    ...(session.compactions !== undefined ? { compactions: session.compactions } : {}),
    ...(session.epochCompletions !== undefined ? { epochCompletions: session.epochCompletions } : {}),
    ...(session.latestCompletion !== undefined ? { latestCompletion: session.latestCompletion } : {}),
    ...(session.pendingExtension !== undefined ? { pendingExtension: session.pendingExtension } : {}),
    ...(session.lastInterventionReceipt !== undefined ? { lastInterventionReceipt: session.lastInterventionReceipt } : {}),
    ...(session.planHistory !== undefined ? { planHistory: session.planHistory } : {}),
    ...extractDiscussionMultipartyFields(session),
    favorite: session.favorite,
    startedAtMs: session.startedAtMs,
    ...(session.stepStartedAtMs !== null ? { stepStartedAtMs: session.stepStartedAtMs } : {}),
    updatedAtMs: session.updatedAtMs,
  };
}

export default function App(props: AppProps = {}): ReactElement {
  const { t } = useTranslation();
  const uiLocale = currentLocale();
  const desktopBridge = props.desktopBridge ?? window.heterarchyDesktop;
  const reduceMotion = useReducedMotion() === true;

  const [client, setClient] = useState<GatewayClient>(
    () =>
      props.client ??
      new GatewayClient(resolveBrowserGatewayClientOptions(DEFAULT_GATEWAY_BASE_URL)),
  );
  const [streamStore] = useState<StreamBufferStore>(
    () => props.streamStore ?? new StreamBufferStore(),
  );
  const quotaUsage = useCliQuotaUsage(client);
  const [realtimeStore] = useState<RealtimeSyncStore>(
    () => props.realtimeStore ?? new RealtimeSyncStore(),
  );

  const realtimeState = useSyncExternalStore(realtimeStore.subscribe, realtimeStore.getSnapshot);
  const streamSnapshot = useSyncExternalStore(streamStore.subscribe, streamStore.getSnapshot);

  const [appInfo, setAppInfo] = useState<DesktopAppInfo | null>(null);

  const [gatewayHealth, setGatewayHealth] = useState<GatewayHealthTone>(
    props.skipInitialFetch === true ? 'online' : 'checking',
  );
  const [gatewayOfflineMessage, setGatewayOfflineMessage] = useState<string | null>(null);
  const [isRetryingGateway, setIsRetryingGateway] = useState(false);
  const discussionRoomClient = useMemo(
    () => (gatewayHealth === 'online' ? createDiscussionRoomClient(client) : undefined),
    [gatewayHealth, client],
  );
  const selectedDiscussionIdRef = useRef<string | null>(null);

  const initialView: RailDestination = props.initialCenterView ?? 'empty';
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [centerView, setCenterView] = useState<RailDestination>(initialView);
  const [discussionSessionNonce, setDiscussionSessionNonce] = useState<number>(0);
  const [discussionSessions, setDiscussionSessions] = useState<
    readonly DiscussionSessionSnapshot[]
  >([]);
  const discussionSessionsRef = useRef<readonly DiscussionSessionSnapshot[]>([]);
  useEffect(() => {
    discussionSessionsRef.current = discussionSessions;
  }, [discussionSessions]);
  const [discussionPersonas, setDiscussionPersonas] = useState<readonly DiscussionPersonaItem[]>([]);
  const moderatorPrompts = useModeratorSystemPrompts(client);
  const [settingsInitialSection, setSettingsInitialSection] =
    useState<SettingsSectionId>('connection');
  const [settingsSectionNonce, setSettingsSectionNonce] = useState<number>(0);
  const discussionRoomRef = useRef<DiscussionRoomHandle | null>(null);
  const seenDiscussionIdsRef = useRef<Set<string>>(new Set());
  const renamedDiscussionIdsRef = useRef<Set<string>>(new Set());
  const [viewHistory, setViewHistory] = useState<readonly RailDestination[]>([initialView]);
  const [viewHistoryIndex, setViewHistoryIndex] = useState<number>(0);

  const [workspacePaneOpen, setWorkspacePaneOpen] = useState(
    isRightPaneEligibleView(initialView) &&
      (props.initialDagState?.kind === 'found' || props.initialSwarm !== undefined),
  );
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTabId>('dag');
  const [discussionPaneOpen, setDiscussionPaneOpen] = useState(false);
  const [discussionPaneTabRequest, setDiscussionPaneTabRequest] = useState<{
    readonly tab: DiscussionRightTabId;
    readonly nonce: number;
  } | null>(null);
  const [discussionCompactionBusy, setDiscussionCompactionBusy] = useState(false);

  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createProjectBusy, setCreateProjectBusy] = useState(false);
  const [createProjectError, setCreateProjectError] = useState<string | null>(null);
  const createProjectInFlightRef = useRef(false);

  const [workspaces, setWorkspaces] = useState<readonly WorkspaceRecord[]>([]);
  const [localDrafts, setLocalDrafts] = useState<readonly WorkspaceRecord[]>([]);
  const [expandedWorkspaceIds, setExpandedWorkspaceIds] = useState<readonly string[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<WorkspaceId | null>(null);

  const [skills, setSkills] = useState<readonly WorkspaceSkillView[]>(props.initialSkills ?? []);
  const [skillsTruncated, setSkillsTruncated] = useState(false);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [skillsError, setSkillsError] = useState<string | null>(null);
  const [skillPackages, setSkillPackages] = useState<readonly SkillPackageItem[]>([]);
  const [skillPackagesMeta, setSkillPackagesMeta] = useState<SkillPackagesResponse | null>(null);
  const [mcpConnections, setMcpConnections] = useState<McpConnectionsResponse | null>(null);
  const [schedules, setSchedules] = useState<readonly ScheduledJobItem[]>([]);
  const activeSchedulePolling = useMemo(
    () => hasActiveScheduledOccurrence(schedules),
    [schedules],
  );
  useEffect(() => startScheduledViewRefreshLoop({
    enabled:
      gatewayHealth === 'online' &&
      props.skipInitialFetch !== true &&
      (centerView === 'scheduled' || activeSchedulePolling),
    client,
    onSchedules: setSchedules,
    intervalMs: 2_500,
  }), [centerView, activeSchedulePolling, gatewayHealth, client, props.skipInitialFetch]);

  const [profiles, setProfiles] = useState<readonly AgentProfileView[]>([]);
  const profilesRef = useRef<readonly AgentProfileView[]>([]);
  useEffect(() => {
    profilesRef.current = profiles;
  }, [profiles]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);

  const [daemonLogs, setDaemonLogs] = useState<DaemonLogsResponse | null>(null);
  const [daemonLogsLoading, setDaemonLogsLoading] = useState(false);
  const [daemonLogsError, setDaemonLogsError] = useState<string | null>(null);

  const [activeThreadId, setActiveThreadId] = useState<string | null>(
    props.initialThread?.threadId ?? null,
  );
  const [draftThreads, setDraftThreads] = useState<readonly DraftThreadTurn[]>([]);
  const [liveChatStatus, setLiveChatStatus] = useState<ChatLiveStatusState | null>(null);
const activeChatController = useRef<AbortController | null>(null);
const activeNativeRunRef = useRef<ActiveFrontendRunHandle | null>(null);
  const [threadsByWorkspace, setThreadsByWorkspace] = useState<
    ReadonlyMap<string, readonly ThreadSummary[]>
  >(() => new Map());

  const [dagState, setDagState] = useState<DagStateView>(props.initialDagState ?? { kind: 'none' });
  const [dagProgress, setDagProgress] = useState<ForgeDagProgressResponse | null>(null);
  const [dagProgressLoading, setDagProgressLoading] = useState(false);
  const [dagProgressError, setDagProgressError] = useState<string | null>(null);
  const dagGoalActivityMapRef = useRef<Map<string, ActivityId>>(new Map());
  const [governanceRevision, setGovernanceRevision] = useState<number | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<SnapshotId | null>(null);

  const [swarmRun, setSwarmRun] = useState<SwarmRunView | null>(props.initialSwarm ?? null);
  const [swarmHistory, setSwarmHistory] = useState<readonly SwarmRunView[]>(
    props.initialSwarm !== undefined ? [props.initialSwarm] : [],
  );
  const [diffFiles, setDiffFiles] = useState<readonly CodeDiffFileView[]>(
    props.initialDiffFiles ?? [],
  );
  const [selectedDiffFilePath, setSelectedDiffFilePath] = useState<string | null>(null);
  const [isConverging, setIsConverging] = useState(false);
  const [isSettling, setIsSettling] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  const composerBridgeRef = useRef<IsolatedComposerHandle | null>(null);
  const [equippedSkillIds, setEquippedSkillIds] = useState<readonly string[]>([]);
  const [worktreeIsolated, setWorktreeIsolated] = useState(true);
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>(loadPersistedApprovalMode);
  useEffect(() => { savePersistedApprovalMode(approvalMode); }, [approvalMode]);
  const [executionMode, setExecutionMode] = useState<ComposerExecutionMode>('chat');
  const [dagAgentCount, setDagAgentCount] = useState<number>(3);
  const [swarmAgentCount, setSwarmAgentCount] = useState<number>(4);
  const [excludedModelIds, setExcludedModelIds] = useState<readonly string[]>([]);
  const [dagModelMode, setDagModelMode] = useState<ExecutionModelMode>('mixed');
  const [swarmModelMode, setSwarmModelMode] = useState<ExecutionModelMode>('mixed');
  const [dagExcludedModelIds, setDagExcludedModelIds] = useState<readonly string[]>([]);
  const [swarmExcludedModelIds, setSwarmExcludedModelIds] = useState<readonly string[]>([]);
  const [dagAgentSlots, setDagAgentSlots] = useState<readonly ComposerAgentSlotSpec[]>([]);
  const [swarmAgentSlots, setSwarmAgentSlots] = useState<readonly ComposerAgentSlotSpec[]>([]);
  const [swarmAuthority, setSwarmAuthority] = useState<ComposerSwarmAuthority>({
    writerLeaseId: '', expectedLeaseRevision: '', participantId: '',
  });
  const [dagTarget, setDagTarget] = useState<ComposerDagTarget>({
    goalId: '', nodeId: '', declaredWriteManifestBlake3Hex: '',
  });

  const [dagStudioOpen, setDagStudioOpen] = useState(false);
  const [swarmStudioOpen, setSwarmStudioOpen] = useState(false);
  const [pausedRunIds, setPausedRunIds] = useState<readonly string[]>([]);
  const [focusDiscussionTurn, setFocusDiscussionTurn] = useState<{
    readonly sessionId: string;
    readonly turnSeq: number;
    readonly nonce: number;
  } | null>(null);
  const [dagHistory, setDagHistory] = useState<readonly DagRunHistoryItem[]>([]);
  const [activeDagRunId, setActiveDagRunId] = useState<string | null>(null);
  const dismissedSwarmRunIdsRef = useRef<Set<string>>(new Set());
  const dismissedDagRunIdsRef = useRef<Set<string>>(new Set());
  const dismissedThreadIdsRef = useRef<Set<string>>(new Set());
  const hiddenWorkspaceIdsRef = useRef<Set<string>>(new Set());
  const consoleItemMetaByKeyRef = useRef<Map<string, ConsoleItemMeta>>(new Map());
  const [selectedSwarmMemberId, setSelectedSwarmMemberId] = useState<string | null>(null);
  const [isSubmittingPrompt, setIsSubmittingPrompt] = useState(false);
  const [composerSelection, setComposerSelection] = useState<ComposerSelectionState>(
    DEFAULT_COMPOSER_SELECTION,
  );
  const [governance, setGovernance] = useState<OrganizationGovernanceResponse | null>(null);
  const [governanceLoading, setGovernanceLoading] = useState(false);
  const [governanceError, setGovernanceError] = useState<string | null>(null);
  const [broker, setBroker] = useState<BrokerSettingsResponse | null>(null);
  const [brokerBusy, setBrokerBusy] = useState(false);
  const [brokerError, setBrokerError] = useState<string | null>(null);
  const [oauthMcpStatus, setOauthMcpStatus] = useState<OAuthMcpStatusResponse | null>(null);
  const [oauthMcpError, setOauthMcpError] = useState<string | null>(null);
  const [cliSettings, setCliSettings] = useState<CliSettingsResponse | null>(null);
  const [cliBusy, setCliBusy] = useState(false);
  const [cliError, setCliError] = useState<string | null>(null);

useEffect(() => {
return () => {
activeChatController.current?.abort();
};
}, []);

  const activeWorkspace = workspaces.find((w) => w.workspaceId === activeWorkspaceId) ?? null;

  const refreshSkills = async (
    targetWorkspaceId: WorkspaceId | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    setSkillsLoading(true);
    setSkillsError(null);
    try {
      let res;
      try {
        res = await activeClient.fetchWorkspaceSkills(targetWorkspaceId ?? undefined, signal);
      } catch (scopedError: unknown) {
        if (
          targetWorkspaceId !== null &&
          scopedError instanceof GatewayHttpError &&
          (scopedError.status === 404 ||
            scopedError.status === 401 ||
            (scopedError.status === 409 && scopedError.code === 'FORGE_UNAVAILABLE'))
        ) {
          res = await activeClient.fetchWorkspaceSkills(undefined, signal);
        } else {
          throw scopedError;
        }
      }
      if (isAborted(signal)) {
        return;
      }
      setSkills(res.skills.map(mapSkillMetadata));
      setSkillsTruncated(res.truncated);
    } catch (error: unknown) {
      if (isAborted(signal)) {
        return;
      }
      if (
        error instanceof GatewayOfflineError ||
        (error instanceof GatewayHttpError && error.status >= 502)
      ) {
        setGatewayHealth('offline');
        setGatewayOfflineMessage(error.message);
      } else {
        setSkillsError(error instanceof Error ? error.message : t('errors.loadSkills'));
      }
    } finally {
      if (!isAborted(signal)) {
        setSkillsLoading(false);
      }
    }
  };

  const refreshProfiles = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<readonly AgentProfileView[]> => {
    const activeClient = overrideClient ?? client;
    setProfilesLoading(true);
    setProfilesError(null);
    try {
      const rawProfiles = await activeClient.listProfiles(64, signal);
      if (isAborted(signal)) {
        return [];
      }
      const mapped = rawProfiles
        .filter((p) => p.lifecycleState.toLowerCase() !== 'retired')
        .map(mapAgentProfileToView);
      profilesRef.current = mapped;
      setProfiles(mapped);
      setSelectedProfileId((prev) => prev ?? mapped.at(0)?.profileId ?? null);
      return mapped;
    } catch (error: unknown) {
      if (isAborted(signal)) {
        return [];
      }
      if (
        error instanceof GatewayOfflineError ||
        (error instanceof GatewayHttpError && error.status >= 502)
      ) {
        setGatewayHealth('offline');
        setGatewayOfflineMessage(error.message);
      } else {
        setProfilesError(error instanceof Error ? error.message : t('errors.loadProfiles'));
      }
      return [];
    } finally {
      if (!isAborted(signal)) {
        setProfilesLoading(false);
      }
    }
  };


  const refreshGovernance = async (
    workspaceId: string | null,
    signal?: AbortSignal,
  ): Promise<void> => {
    if (workspaceId === null) {
      setGovernance(null);
      return;
    }
    setGovernanceLoading(true);
    setGovernanceError(null);
    try {
      const response = await client.getGovernance(workspaceId, signal);
      if (!isAborted(signal)) {
        setGovernance(response);
      }
    } catch (error: unknown) {
      if (!isAborted(signal)) {
        setGovernanceError(
          error instanceof Error ? error.message : t('errors.loadGovernance'),
        );
      }
    } finally {
      if (!isAborted(signal)) {
        setGovernanceLoading(false);
      }
    }
  };

  /** Runs a governance mutation, stores the returned snapshot, and rethrows for the view to display. */
  const runGovernanceMutation = async (
    mutate: (workspaceId: string) => Promise<OrganizationGovernanceResponse>,
  ): Promise<void> => {
    if (activeWorkspaceId === null) {
      throw new Error(t('errors.selectWorkspaceFirst'));
    }
    const response = await mutate(activeWorkspaceId);
    setGovernance(response);
  };

  const handleCreateTeam = (req: Omit<CreateGovernanceTeamRequest, 'workspaceId'>): Promise<void> =>
    runGovernanceMutation((workspaceId) => client.createGovernanceTeam({ ...req, workspaceId }));

  const handleDeleteTeam = (teamId: string): Promise<void> =>
    runGovernanceMutation((workspaceId) => client.deleteGovernanceTeam(workspaceId, teamId));

  const handleStartElection = (teamId: string, candidateIds: readonly string[]): Promise<void> =>
    runGovernanceMutation((workspaceId) =>
      client.startGovernanceElection({ workspaceId, teamId, candidateIds }),
    );

  const handleCastElectionVote = (
    electionId: string,
    req: Omit<CastElectionVoteRequest, 'workspaceId'>,
  ): Promise<void> =>
    runGovernanceMutation((workspaceId) =>
      client.castElectionVote(electionId, { ...req, workspaceId }),
    );

  const handleAutoSimulateElection = (electionId: string): Promise<void> =>
    runGovernanceMutation((workspaceId) => client.autoSimulateElection(workspaceId, electionId));

  const handleCreateProposal = (
    req: Omit<CreateGovernanceProposalRequest, 'workspaceId'>,
  ): Promise<void> =>
    runGovernanceMutation((workspaceId) =>
      client.createGovernanceProposal({ ...req, workspaceId }),
    );

  const handleCastProposalVote = (
    proposalId: string,
    req: Omit<CastProposalVoteRequest, 'workspaceId'>,
  ): Promise<void> =>
    runGovernanceMutation((workspaceId) =>
      client.castProposalVote(proposalId, { ...req, workspaceId }),
    );

  const handleCreateProfile = async (req: CreateProfileRequest): Promise<void> => {
    await client.createProfile(req);
    await refreshProfiles();
  };

  const handleRetireProfile = async (profileId: string, revision: number): Promise<void> => {
    await client.retireProfile(parseProfileId(profileId), parseProfileRevision(revision));
    setProfiles((prev) => prev.filter((p) => p.profileId !== profileId));
    setSelectedProfileId((prev) => (prev === profileId ? null : prev));
    await refreshProfiles();
  };

  const handleRetireProfiles = async (
    targets: readonly { readonly profileId: string; readonly revision: number }[],
  ): Promise<void> => {
    if (targets.length === 0) {
      return;
    }
    const retiredIds = new Set<string>();
    try {
      for (const target of targets) {
        await client.retireProfile(
          parseProfileId(target.profileId),
          parseProfileRevision(target.revision),
        );
        retiredIds.add(target.profileId);
      }
    } finally {
      if (retiredIds.size > 0) {
        setProfiles((prev) => prev.filter((p) => !retiredIds.has(p.profileId)));
        setSelectedProfileId((prev) => (prev !== null && retiredIds.has(prev) ? null : prev));
        await refreshProfiles();
      }
    }
  };

  const refreshBrokerAndOAuth = async (signal?: AbortSignal): Promise<void> => {
    const [brokerRes, oauthRes] = await Promise.allSettled([
      client.getBrokerSettings(signal),
      client.getOAuthMcpStatus(signal),
    ]);
    if (isAborted(signal)) {
      return;
    }
    if (brokerRes.status === 'fulfilled') {
      setBroker(brokerRes.value);
      setBrokerError(null);
    } else {
      setBrokerError(
        brokerRes.reason instanceof Error ? brokerRes.reason.message : t('errors.loadBroker'),
      );
    }
    if (oauthRes.status === 'fulfilled') {
      setOauthMcpStatus(oauthRes.value);
      setOauthMcpError(null);
    } else {
      setOauthMcpError(
        oauthRes.reason instanceof Error
          ? oauthRes.reason.message
          : t('errors.loadOAuthMcp'),
      );
    }
  };

  const runBrokerAction = async (
    action: () => Promise<BrokerSettingsResponse>,
  ): Promise<void> => {
    setBrokerBusy(true);
    setBrokerError(null);
    try {
      setBroker(await action());
    } catch (error: unknown) {
      setBrokerError(error instanceof Error ? error.message : t('errors.brokerRequest'));
    } finally {
      setBrokerBusy(false);
    }
  };

  const handleProbeBroker = (): Promise<void> => runBrokerAction(() => client.probeBroker());

  const handleRecoverBrokerOwner = async (): Promise<void> => {
    setBrokerBusy(true);
    setBrokerError(null);
    try {
      const updated = await client.recoverBrokerOwner();
      setBroker(updated);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : t('errors.brokerRecovery');
      setBrokerError(message);
      throw error instanceof Error ? error : new Error(message);
    } finally {
      setBrokerBusy(false);
    }
  };

  const handleSaveBroker = (req: BrokerSettingsRequest): Promise<void> =>
    runBrokerAction(() => client.saveBrokerSettings(req));

  const refreshCliSettings = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    setCliBusy(true);
    setCliError(null);
    try {
      const response = await activeClient.getCliSettings(signal);
      if (!isAborted(signal)) {
        setCliSettings(response);
      }
    } catch (error: unknown) {
      if (!isAborted(signal)) {
        setCliError(error instanceof Error ? error.message : t('errors.detectCli'));
      }
    } finally {
      if (!isAborted(signal)) {
        setCliBusy(false);
      }
    }
  };

  const handleSaveCliPath = async (tool: CliToolKey, path: string | null): Promise<void> => {
    setCliBusy(true);
    setCliError(null);
    try {
      setCliSettings(await client.saveCliPath(tool, path));
      quotaUsage.refresh(true);
    } catch (error: unknown) {
      setCliError(error instanceof Error ? error.message : t('errors.saveCliPath'));
    } finally {
      setCliBusy(false);
    }
  };

  const refreshOAuthMcpStatus = (overrideClient?: GatewayClient): Promise<void> =>
    refreshOAuthMcpStatusSafely(
      (sig) => (overrideClient ?? client).getOAuthMcpStatus(sig),
      setOauthMcpStatus,
      setOauthMcpError,
    );

  const runtimeSettingsState = useConsoleRuntimeSettings({
    client,
    injectedClient: props.client,
    skipInitialFetch: props.skipInitialFetch,
    desktopBridge,
    appInfo,
    setAppInfo,
    createGatewayClient: (opts) => new GatewayClient(opts),
    setClient,
    onAfterSave: async (activeClient) => {
      await Promise.allSettled([
        refreshOAuthMcpStatus(activeClient),
        refreshCliSettings(undefined, activeClient),
      ]);
    },
  });

  const refreshConsoleHub = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    const [mcpRes, pkgRes, schedRes] = await Promise.allSettled([
      activeClient.fetchMcpConnections(signal),
      activeClient.fetchSkillPackages(signal),
      activeClient.fetchSchedules(signal),
    ]);
    if (isAborted(signal)) {
      return;
    }
    if (mcpRes.status === 'fulfilled') {
      setMcpConnections(mcpRes.value);
    }
    if (pkgRes.status === 'fulfilled') {
      setSkillPackages(pkgRes.value.packages);
      setSkillPackagesMeta(pkgRes.value);
    }
    if (schedRes.status === 'fulfilled') {
      setSchedules(schedRes.value.schedules);
    }
  };

  const refreshDiscussionSessions = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    if (typeof activeClient.listDiscussions !== 'function') {
      return;
    }
    try {
      const response = await activeClient.listDiscussions(null, signal);
      if (isAborted(signal)) {
        return;
      }
      for (const item of response.sessions) {
        seenDiscussionIdsRef.current.add(item.sessionId);
      }
      setDiscussionSessions((prev) =>
        reconcileDiscussionListPreservingOrder({
          prev,
          summaries: response.sessions,
          summaryToSnapshot: discussionSummaryToSnapshot,
          dismissedThreadIds: dismissedThreadIdsRef.current,
          metaByKey: consoleItemMetaByKeyRef.current,
          renamedDiscussionIds: renamedDiscussionIdsRef.current,
        }),
      );
    } catch {
      // Discussion list stays as-is if Orchestration is temporarily offline.
    }
  };

  const refreshDiscussionPersonas = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    void moderatorPrompts.refresh(activeClient, signal);
    if (typeof activeClient.listDiscussionPersonas !== 'function') {
      return;
    }
    try {
      const response = await activeClient.listDiscussionPersonas(signal);
      if (!isAborted(signal)) {
        setDiscussionPersonas(response.personas);
      }
    } catch {
      // Persona list remains unchanged when Orchestration is temporarily unavailable.
    }
  };

  const handleUpsertDiscussionPersona = async (
    request: UpsertDiscussionPersonaRequest,
  ): Promise<void> => {
    if (typeof client.upsertDiscussionPersona !== 'function') {
      return;
    }
    await client.upsertDiscussionPersona(request);
    await refreshDiscussionPersonas();
  };

  const handleDeleteDiscussionPersona = async (personaId: string): Promise<void> => {
    if (typeof client.deleteDiscussionPersona !== 'function') {
      return;
    }
    await client.deleteDiscussionPersona(personaId);
    setDiscussionPersonas((prev) => prev.filter((item) => item.personaId !== personaId));
    await refreshDiscussionPersonas();
  };

  const refreshDaemonLogs = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    setDaemonLogsLoading(true);
    setDaemonLogsError(null);
    try {
      const response = await activeClient.fetchDaemonLogs(120, signal);
      if (isAborted(signal)) {
        return;
      }
      setDaemonLogs(response);
    } catch (error: unknown) {
      if (isAborted(signal)) {
        return;
      }
      setDaemonLogsError(
        error instanceof Error ? error.message : t('errors.loadDaemonLogs'),
      );
    } finally {
      if (!isAborted(signal)) {
        setDaemonLogsLoading(false);
      }
    }
  };

  const loadForgeDagForWorkspace = async (
    workspace: WorkspaceRecord,
    preferredGoalId: string | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    if (workspace.isLocalDraft || workspace.scope === null || workspace.registeredScope === null) {
      setDagProgress(null);
      setDagProgressError(null);
      setDagProgressLoading(false);
      return;
    }

    const dashScope: ForgeDashboardScope = {
      workspaceId: workspace.registeredScope.workspaceId,
      locationId: workspace.registeredScope.locationId,
      locationRevision: workspace.registeredScope.locationRevision,
      workspaceRevision: workspace.registeredScope.workspaceRevision,
      locator: workspace.registeredScope.locator,
    };

    setDagProgressLoading(true);
    setDagProgressError(null);
    try {
      const activityResult = await activeClient.listForgeActivities(
        {
          locator: dashScope.locator,
          workspace_id: dashScope.workspaceId,
          workspace_revision: dashScope.workspaceRevision,
          limit: 50,
        },
        signal,
      );
      if (isAborted(signal)) {
        return;
      }

      const goalBatches = await Promise.allSettled(
        activityResult.activities.slice(0, 12).map(async (activity) => {
          const activityId = parseActivityId(activity.activity_id);
          const response = await activeClient.listForgeGoals(
            {
              scope: dashScope,
              sessionId: null,
              activityId,
              limit: 50,
            },
            signal,
          );
          return { activityId, goals: response.goals };
        }),
      );
      if (isAborted(signal)) {
        return;
      }

      const goalEntries: { readonly activityId: ActivityId; readonly goal: ForgeGoal }[] = [];
      const nextMap = new Map<string, ActivityId>();
      for (const batch of goalBatches) {
        if (batch.status !== 'fulfilled') {
          continue;
        }
        for (const goal of batch.value.goals) {
          if (dismissedDagRunIdsRef.current.has(goal.goalId)) {
            continue;
          }
          nextMap.set(goal.goalId, batch.value.activityId);
          goalEntries.push({ activityId: batch.value.activityId, goal });
        }
      }
      dagGoalActivityMapRef.current = nextMap;

      goalEntries.sort((a, b) => b.goal.updatedAtMs - a.goal.updatedAtMs);

      const candidateGoalId =
        preferredGoalId ??
        (dagState.kind === 'found' ? dagState.goalId : null) ??
        (activeDagRunId !== null && activeDagRunId.startsWith('dag-')
          ? activeDagRunId.slice(4)
          : activeDagRunId);

      const prioritizedEntries =
        candidateGoalId !== null
          ? [
              ...goalEntries.filter((entry) => entry.goal.goalId === candidateGoalId),
              ...goalEntries.filter((entry) => entry.goal.goalId !== candidateGoalId),
            ]
          : goalEntries;

      let chosenEntry: { readonly activityId: ActivityId; readonly goal: ForgeGoal } | null = null;
      let chosenDagResult: ForgeDagCurrentResult | null = null;

      for (const entry of prioritizedEntries.slice(0, 8)) {
        const currentDag = await activeClient
          .readCurrentDag(workspace.scope, parseGoalId(entry.goal.goalId), signal)
          .catch(() => null);
        if (isAborted(signal)) {
          return;
        }
        if (currentDag !== null && currentDag.found) {
          chosenEntry = entry;
          chosenDagResult = currentDag;
          break;
        }
      }

      if (chosenEntry === null || chosenDagResult === null) {
        if (preferredGoalId === null) {
          setDagState({ kind: 'none' });
          setDagProgress(null);
        }
        return;
      }

      const goalId = parseGoalId(chosenEntry.goal.goalId);
      const mappedDag = mapDagResult(goalId, chosenDagResult);
      setDagState(mappedDag);

      const progress = await activeClient.readForgeDagProgress(
        {
          scope: dashScope,
          sessionId: null,
          activityId: chosenEntry.activityId,
          goalId,
        },
        signal,
      );
      if (isAborted(signal)) {
        return;
      }
      setDagProgress(progress);
      setDagProgressError(null);

      if (mappedDag.kind === 'found') {
        const dagRunId = `dag-${goalId}`;
        const derivedState: DagRunHistoryItem['state'] =
          progress.sourceState === 'current' && progress.canonical.status === 'settled'
            ? 'COMPLETED'
            : chosenEntry.goal.status.kind === 'cancelled'
              ? 'ABORTED'
              : 'ACTIVE';
        const historyItem: DagRunHistoryItem = {
          dagRunId,
          goalId,
          title: chosenEntry.goal.objective || `Goal DAG #${String(mappedDag.dagRevision)}`,
          dagRevision: mappedDag.dagRevision,
          state: derivedState,
          updatedAtLabel: formatRelativeAge(chosenEntry.goal.updatedAtMs),
          timestampMs: chosenEntry.goal.createdAtMs,
          ...(derivedState === 'COMPLETED' ? { endedAtMs: chosenEntry.goal.updatedAtMs } : {}),
          nodes: mappedDag.nodes,
          edges: mappedDag.edges,
          lineage: mappedDag.lineage,
        };
        setDagHistory((prev) => {
          const rest = prev.filter((item) => item.goalId !== goalId && item.dagRunId !== dagRunId);
          return [historyItem, ...rest];
        });
        setActiveDagRunId((curr) => (curr === null || preferredGoalId !== null ? dagRunId : curr));
      }
    } catch (error: unknown) {
      if (isAborted(signal)) {
        return;
      }
      setDagProgressError(
        error instanceof Error ? error.message : t('errors.loadForgeDag'),
      );
    } finally {
      if (!isAborted(signal)) {
        setDagProgressLoading(false);
      }
    }
  };

  const loadWorkspaceDetail = async (
    workspace: WorkspaceRecord,
    knownProfiles: readonly AgentProfileView[],
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    if (workspace.isLocalDraft) {
      setDagState({ kind: 'none' });
      setDagProgress(null);
      setDagProgressError(null);
      setSwarmRun(null);
      setDiffFiles([]);
      return;
    }
    try {
      const runs = await activeClient.listSwarmRuns(workspace.workspaceId, 32, signal);
      if (isAborted(signal)) {
        return;
      }
      if (runs.length === 0) {
        setSwarmRun(null);
        setSwarmHistory([]);
        setDiffFiles([]);
        setGovernanceRevision(null);
        await loadForgeDagForWorkspace(workspace, null, signal, activeClient);
        return;
      }

      const orderedInspected = await inspectWorkspaceSwarmRunsBounded({
        client: activeClient,
        workspaceId: workspace.workspaceId,
        runs,
        metaByKey: consoleItemMetaByKeyRef.current,
        dismissedSwarmRunIds: dismissedSwarmRunIdsRef.current,
        dismissedThreadIds: dismissedThreadIdsRef.current,
        signal,
      });
      if (isAborted(signal)) {
        return;
      }

      const primaryEntry = orderedInspected.at(0);
      if (primaryEntry === undefined) {
        setSwarmRun(null);
        setSwarmHistory([]);
        setDiffFiles([]);
        setGovernanceRevision(null);
        await loadForgeDagForWorkspace(workspace, null, signal, activeClient);
        return;
      }
      const primaryRun = primaryEntry.runItem;
      const inspection = primaryEntry.insp;

      const nextWorkspaceThreads = reconcileInspectedSwarmThreads({
        workspaceId: workspace.workspaceId,
        orderedInspected,
        metaByKey: consoleItemMetaByKeyRef.current,
        discussionSessions: discussionSessionsRef.current,
        dismissedSwarmRunIds: dismissedSwarmRunIdsRef.current,
        dismissedThreadIds: dismissedThreadIdsRef.current,
        formatRelativeAge,
      });

      setThreadsByWorkspace((prev) =>
        reconcileWorkspaceThreadsMap(prev, workspace.workspaceId, nextWorkspaceThreads),
      );

      let settlementResult: ForgeSwarmSettlementGetResult | null = null;
      if (workspace.scope !== null) {
        try {
          const overview = await activeClient.fetchSwarmOverview(
            workspace.workspaceId,
            primaryRun.swarmRunId,
            {
              workspaceRevision: workspace.scope.workspace_revision,
              locationId: workspace.scope.locator.location_id,
              expectedRevision: workspace.scope.locator.expected_revision,
              relativeRoot: workspace.scope.locator.relative_root,
            },
            signal,
          );
          settlementResult = overview.forgeSettlement;
        } catch {
          settlementResult = null;
        }
        if (isAborted(signal)) {
          return;
        }
      }

      const allInspectedMembers = orderedInspected.flatMap((entry) => entry.insp.members);
      const effectiveProfiles = await resolveAuthoritativeProfilesForMembers({
        client: activeClient,
        members: allInspectedMembers,
        knownProfiles:
          knownProfiles.length >= profilesRef.current.length ? knownProfiles : profilesRef.current,
        refreshProfiles: (sig) => refreshProfiles(sig, activeClient),
        signal,
      });
      if (isAborted(signal)) {
        return;
      }

      const mappedHistory = orderedInspected
        .map((entry, idx) => {
          const mapped = mapSwarmInspection(
            entry.insp,
            entry.board.messages,
            effectiveProfiles,
            idx === 0 ? settlementResult : null,
          );
          const swarmMeta = consoleItemMetaByKeyRef.current.get(`swarm:${mapped.swarmRunId}`);
          if (swarmMeta === undefined) {
            return mapped;
          }
          return {
            ...mapped,
            ...(swarmMeta.customTitle !== null ? { title: swarmMeta.customTitle } : {}),
            ...(swarmMeta.isFavorite ? { favorite: true } : {}),
          };
        })
        .filter((item) => !dismissedSwarmRunIdsRef.current.has(item.swarmRunId));
      const mappedSwarm = mappedHistory.at(0) ?? null;
      setSwarmHistory(mappedHistory);
      setSwarmRun((prev) => {
        if (prev !== null) {
          const matchedPrev = mappedHistory.find((h) => h.swarmRunId === prev.swarmRunId);
          if (matchedPrev !== undefined) {
            return matchedPrev;
          }
        }
        return mappedSwarm;
      });
      setDiffFiles(mapSettlementToDiffFiles(settlementResult));

      const hybridTarget = primaryRun.mode.hybridTarget;
      if (
        hybridTarget !== null &&
        workspace.scope !== null &&
        !dismissedDagRunIdsRef.current.has(hybridTarget.goalId)
      ) {
        const currentDag = await activeClient.readCurrentDag(
          workspace.scope,
          hybridTarget.goalId,
          signal,
        );
        if (isAborted(signal)) {
          return;
        }
        setDagState(mapDagResult(hybridTarget.goalId, currentDag));
        try {
          const gov = await activeClient.fetchDagGovernanceOverview(
            workspace.workspaceId,
            workspace.scope,
            hybridTarget.goalId,
            hybridTarget.dagRevision,
            signal,
          );
          setGovernanceRevision(gov.governance.sourceSequence);
        } catch {
          setGovernanceRevision(null);
        }
        await loadForgeDagForWorkspace(workspace, hybridTarget.goalId, signal, activeClient);
      } else {
        setGovernanceRevision(null);
        await loadForgeDagForWorkspace(workspace, null, signal, activeClient);
      }

      setCenterView((currentCenter) => {
        if (isRightPaneEligibleView(currentCenter)) {
          setWorkspacePaneOpen(true);
        }
        return currentCenter;
      });

      const activeMember = pickPreferredObservableMember(
        inspection.members,
        (member) =>
          resolveObservableMemberSnapshotId(member) !== null &&
          resolveObservableMemberAttempt(member) > 0,
        selectedSwarmMemberId,
      );
      const observableSnapshotId = resolveObservableMemberSnapshotId(activeMember);
      if (activeMember !== undefined && observableSnapshotId !== null) {
        setSelectedSnapshotId(observableSnapshotId);
        const phase = streamStore.getBuffer(observableSnapshotId)?.streamPhase;
        if (phase !== 'catching_up' && phase !== 'streaming' && phase !== 'completed') {
          streamStore.openStream({
            client: activeClient,
            workspaceId: workspace.workspaceId,
            snapshotId: observableSnapshotId,
            ...(hybridTarget === null ? {} : { nodeId: hybridTarget.nodeId }),
            filter: swarmSnapshotFilter(primaryRun, activeMember),
          });
        }
      }
    } catch (error: unknown) {
      if (isAborted(signal)) {
        return;
      }
      if (error instanceof GatewayOfflineError) {
        setGatewayHealth('offline');
        setGatewayOfflineMessage(error.message);
      }
    }
  };

  const applyUpgradedWorkspaceRecord = (
    previousWorkspaceId: WorkspaceId,
    upgraded: WorkspaceRecord,
  ): void => {
    setWorkspaces((prev) =>
      mergeAndDeduplicateWorkspaces([
        upgraded,
        ...prev.filter(
          (w) => w.workspaceId !== previousWorkspaceId && w.workspaceId !== upgraded.workspaceId,
        ),
      ]).filter((w) => !hiddenWorkspaceIdsRef.current.has(w.workspaceId)),
    );
    setLocalDrafts((prev) =>
      mergeAndDeduplicateWorkspaces(
        prev.filter(
          (w) => w.workspaceId !== previousWorkspaceId && w.workspaceId !== upgraded.workspaceId,
        ),
      ),
    );
    setActiveWorkspaceId((curr) => (curr === previousWorkspaceId ? upgraded.workspaceId : curr));
    if (previousWorkspaceId !== upgraded.workspaceId) {
      setExpandedWorkspaceIds((prev) =>
        prev.map((id) => (id === previousWorkspaceId ? upgraded.workspaceId : id)),
      );
      setDiscussionSessions((prev) =>
        prev.map((s) =>
          s.workspaceId === previousWorkspaceId
            ? { ...s, workspaceId: upgraded.workspaceId }
            : s,
        ),
      );
      setDraftThreads((prev) =>
        prev.map((d) =>
          d.workspaceId === previousWorkspaceId
            ? { ...d, workspaceId: upgraded.workspaceId }
            : d,
        ),
      );
    }
  };

  const ensureWorkspaceScopeReady = async (
    target: WorkspaceRecord | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
    options?: {
      readonly assumeOnline?: boolean | undefined;
      readonly swallowErrors?: boolean | undefined;
    },
  ): Promise<WorkspaceRecord | null> => {
    if (target === null) {
      return null;
    }
    if (target.scope !== null && target.registeredScope?.active === true) {
      return target;
    }
    const isOnline = options?.assumeOnline === true || gatewayHealth === 'online';
    if (!isOnline) {
      return target;
    }
    const activeClient = overrideClient ?? client;

    try {
      if (
        (target.isLocalDraft || target.hostPath !== undefined) &&
        typeof activeClient.ensureConsoleProjectScope === 'function'
      ) {
        let provisioned: EnsureConsoleProjectScopeResponse;
        try {
          provisioned = await activeClient.ensureConsoleProjectScope(target.workspaceId, signal);
        } catch (firstError: unknown) {
          if (
            firstError instanceof GatewayHttpError &&
            firstError.status === 404 &&
            target.hostPath !== undefined &&
            target.hostPath !== null &&
            target.hostPath.trim().length > 0 &&
            typeof activeClient.upsertConsoleProject === 'function' &&
            options?.swallowErrors !== true &&
            firstError.message !== 'Not Found' &&
            firstError.message !== 'Gateway returned HTTP 404'
          ) {
            await activeClient.upsertConsoleProject(
              {
                projectId: target.workspaceId,
                displayName: target.displayName,
                hostPath: target.hostPath,
              },
              signal,
            );
            provisioned = await activeClient.ensureConsoleProjectScope(target.workspaceId, signal);
          } else {
            throw firstError;
          }
        }
        if (isAborted(signal)) {
          return null;
        }
        const upgraded: WorkspaceRecord = {
          workspaceId: provisioned.workspaceId,
          displayName: provisioned.displayName,
          locator: provisioned.locator,
          hostPath: provisioned.hostPath,
          scope: {
            workspace_id: provisioned.workspaceId,
            workspace_revision: provisioned.workspaceRevision,
            locator: {
              location_id: provisioned.locationId,
              expected_revision: provisioned.locationRevision,
              relative_root: decodeForgeLocatorRelativeRoot(provisioned.locator),
            },
          },
          registeredScope: {
            workspaceId: provisioned.workspaceId,
            locationId: provisioned.locationId,
            locationRevision: provisioned.locationRevision,
            workspaceRevision: provisioned.workspaceRevision,
            locator: provisioned.locator,
            active: provisioned.active,
            revision: provisioned.scopeRevision,
            generation: provisioned.generation,
            updatedAtMs: currentTimeMs(),
            replayed: false,
          },
          isLocalDraft: false,
        };
        applyUpgradedWorkspaceRecord(target.workspaceId, upgraded);
        return upgraded;
      }

      if (
        target.scope !== null &&
        target.registeredScope?.active !== true &&
        typeof activeClient.registerWorkspaceScope === 'function'
      ) {
        const registered = await activeClient.registerWorkspaceScope(
          {
            requestId: createRequestId(),
            expectedRevision: target.registeredScope?.revision ?? parseScopeRevision(0),
            scope: {
              workspaceId: target.scope.workspace_id,
              locationId: target.scope.locator.location_id,
              locationRevision: target.scope.locator.expected_revision,
              workspaceRevision: target.scope.workspace_revision,
              locator: target.locator,
            },
          },
          signal,
        );
        if (isAborted(signal)) {
          return null;
        }
        const upgraded: WorkspaceRecord = {
          ...target,
          registeredScope: registered,
          isLocalDraft: false,
        };
        applyUpgradedWorkspaceRecord(target.workspaceId, upgraded);
        return upgraded;
      }
    } catch (error: unknown) {
      if (isAborted(signal)) {
        return null;
      }
      if (options?.swallowErrors === true) {
        return target;
      }
      if (error instanceof GatewayHttpError && (error.status === 404 || error.status === 405)) {
        return target;
      }
      throw error;
    }

    return target;
  };

  const bootstrapGateway = async (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ): Promise<void> => {
    const activeClient = overrideClient ?? client;
    setIsRetryingGateway(true);
    setGatewayHealth('checking');
    try {
      await activeClient.healthz(signal);
      if (isAborted(signal)) {
        return;
      }
      setGatewayHealth('online');
      setGatewayOfflineMessage(null);
      void refreshDaemonLogs(signal, activeClient);
      void refreshConsoleHub(signal, activeClient);
      void refreshDiscussionPersonas(signal, activeClient);
      void refreshCliSettings(signal, activeClient);
      quotaUsage.refresh();

      const [locations, scopes, loadedProfiles, persistedProjects, itemMetadataItems] =
        await Promise.all([
          activeClient.listForgeLocations(signal).catch((): readonly ForgeLocationEntry[] => []),
          activeClient
            .listWorkspaceScopes(signal)
            .catch((): readonly RegisteredWorkspaceScope[] => []),
          refreshProfiles(signal, activeClient),
          typeof activeClient.fetchConsoleProjects === 'function'
            ? activeClient
                .fetchConsoleProjects(signal)
                .then((response) => response.projects.map(consoleProjectToWorkspaceRecord))
                .catch((): readonly WorkspaceRecord[] => [])
            : Promise.resolve<readonly WorkspaceRecord[]>([]),
          typeof activeClient.fetchConsoleItemMetadata === 'function'
            ? activeClient
                .fetchConsoleItemMetadata(signal)
                .then((response) => response.items)
                .catch((): readonly ConsoleItemMeta[] => [])
            : Promise.resolve<readonly ConsoleItemMeta[]>([]),
          refreshDiscussionSessions(signal, activeClient),
        ]);
      if (isAborted(signal)) {
        return;
      }

      const nextHiddenWorkspaces = new Set<string>(hiddenWorkspaceIdsRef.current);
      const nextMetaByKey = new Map<string, ConsoleItemMeta>();
      for (const meta of itemMetadataItems) {
        nextMetaByKey.set(`${meta.itemKind}:${meta.itemId}`, meta);
        if (meta.itemKind === 'workspace') {
          if (meta.isDeleted) {
            nextHiddenWorkspaces.add(meta.itemId);
          } else {
            nextHiddenWorkspaces.delete(meta.itemId);
          }
        } else if (meta.itemKind === 'thread' && meta.isDeleted) {
          dismissedThreadIdsRef.current.add(meta.itemId);
        } else if (meta.itemKind === 'dag' && meta.isDeleted) {
          dismissedDagRunIdsRef.current.add(meta.itemId);
        } else if (meta.itemKind === 'swarm' && meta.isDeleted) {
          dismissedSwarmRunIdsRef.current.add(meta.itemId);
        }
      }
      hiddenWorkspaceIdsRef.current = nextHiddenWorkspaces;
      consoleItemMetaByKeyRef.current = nextMetaByKey;

      if (dismissedThreadIdsRef.current.size > 0) {
        setDiscussionSessions((prev) =>
          prev.filter((s) => !dismissedThreadIdsRef.current.has(s.sessionId)),
        );
      }

      const persistedProjectIdSet = new Set(persistedProjects.map((p) => p.workspaceId));
      const mergedLocalProjects = mergeAndDeduplicateWorkspaces([
        ...persistedProjects,
        ...localDrafts,
      ]).filter((w) => !hiddenWorkspaceIdsRef.current.has(w.workspaceId));
      if (persistedProjects.length > 0 || hiddenWorkspaceIdsRef.current.size > 0) {
        setLocalDrafts(mergedLocalProjects);
      }

      const workspacesByLocation = await loadEnabledLocationWorkspaces(
        activeClient,
        locations,
        signal,
      );
      if (isAborted(signal)) {
        return;
      }

      const merged = buildWorkspaceRecords(
        locations,
        workspacesByLocation,
        scopes,
        mergedLocalProjects,
      ).filter((w) => !hiddenWorkspaceIdsRef.current.has(w.workspaceId));
      setWorkspaces(merged);
      const targetWorkspace =
        merged.find((w) => w.workspaceId === activeWorkspaceId) ??
        merged.find((w) => persistedProjectIdSet.has(w.workspaceId)) ??
        merged.at(0) ??
        null;

      if (targetWorkspace !== null) {
        setActiveWorkspaceId(targetWorkspace.workspaceId);
        setExpandedWorkspaceIds((prev) =>
          prev.includes(targetWorkspace.workspaceId)
            ? prev
            : [...prev, targetWorkspace.workspaceId],
        );
        await Promise.all([
          refreshSkills(targetWorkspace.workspaceId, signal, activeClient),
          loadWorkspaceDetail(targetWorkspace, loadedProfiles, signal, activeClient),
        ]);
        const unscopedPersisted = merged.filter(
          (w) =>
            persistedProjectIdSet.has(w.workspaceId) &&
            (w.scope === null || w.registeredScope?.active !== true),
        );
        if (
          unscopedPersisted.length > 0 &&
          typeof activeClient.ensureConsoleProjectScope === 'function'
        ) {
          void Promise.allSettled(
            unscopedPersisted.map(async (projectWorkspace) => {
              const upgraded = await ensureWorkspaceScopeReady(
                projectWorkspace,
                signal,
                activeClient,
                { assumeOnline: true, swallowErrors: true },
              );
              if (
                upgraded !== null &&
                !upgraded.isLocalDraft &&
                projectWorkspace.workspaceId === targetWorkspace.workspaceId &&
                !isAborted(signal)
              ) {
                await Promise.all([
                  refreshSkills(upgraded.workspaceId, signal, activeClient),
                  loadWorkspaceDetail(upgraded, loadedProfiles, signal, activeClient),
                ]);
              }
            }),
          );
        }
      } else {
        setActiveWorkspaceId(null);
        await refreshSkills(null, signal, activeClient);
      }
    } catch (error: unknown) {
      if (isAborted(signal)) {
        return;
      }
      setGatewayHealth('offline');
      setGatewayOfflineMessage(
        error instanceof Error ? error.message : t('errors.gatewayUnreachable'),
      );
    } finally {
      if (!isAborted(signal)) {
        setIsRetryingGateway(false);
      }
    }
  };

  const onMountStartup = useEffectEvent(async (signal: AbortSignal): Promise<void> => {
    let resolvedClient = client;
    if (desktopBridge !== undefined) {
      const [infoResult] = await Promise.allSettled([desktopBridge.getAppInfo()]);
      if (signal.aborted) {
        return;
      }
      if (infoResult.status === 'fulfilled') {
        const info = infoResult.value;
        setAppInfo(info);
        const swapped = resolveDesktopGatewayClientSwap(props.client !== undefined, info, client);
        if (swapped !== null) {
          resolvedClient = new GatewayClient(swapped);
          setClient(resolvedClient);
        }
      }
    }

    if (props.skipInitialFetch !== true) {
      await bootstrapGateway(signal, resolvedClient);
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        void onMountStartup(controller.signal);
      }
    });

    return () => {
      controller.abort();
      streamStore.abortAll();
      realtimeStore.disconnect();
    };
  }, [realtimeStore, streamStore]);

  const activeWorkspaceIsDraft = activeWorkspace?.isLocalDraft ?? true;

  const onRealtimeStateChanged = useEffectEvent((event: OrchestrationRealtimeEvent): void => {
    if (
      activeWorkspace !== null &&
      (isSwarmRealtimeEvent(event.kind) || isDagOrGovernanceRealtimeEvent(event.kind))
    ) {
      void loadWorkspaceDetail(activeWorkspace, profiles);
    }
  });

  const onRealtimeResync = useEffectEvent(
    async (_notice: unknown, signal: AbortSignal): Promise<void> => {
      if (activeWorkspace !== null) {
        await loadWorkspaceDetail(activeWorkspace, profiles, signal);
      }
    },
  );

  useEffect(() => {
    if (props.skipInitialFetch === true || gatewayHealth !== 'online') {
      return undefined;
    }
    if (typeof client.streamConsoleNotifications !== 'function') {
      return undefined;
    }
    return defaultNotificationCenterStore.connectPubSub(client);
  }, [client, gatewayHealth, props.skipInitialFetch]);

  useEffect(() => {
    if (
      props.skipInitialFetch === true ||
      gatewayHealth !== 'online' ||
      activeWorkspaceId === null ||
      activeWorkspaceIsDraft
    ) {
      realtimeStore.disconnect();
      return;
    }

    return realtimeStore.connect(activeWorkspaceId, client, {
      onStateChanged: onRealtimeStateChanged,
      onResyncRequired: onRealtimeResync,
    });
  }, [
    activeWorkspaceId,
    activeWorkspaceIsDraft,
    client,
    gatewayHealth,
    props.skipInitialFetch,
    realtimeStore,
  ]);

  const handleSelectRailView = (view: RailDestination): void => {
    setDagStudioOpen(false);
    setSwarmStudioOpen(false);
    setCenterView(view);
    setViewHistory((prev) => {
      const sliced = prev.slice(0, viewHistoryIndex + 1);
      if (sliced.at(-1) === view) {
        return sliced;
      }
      setViewHistoryIndex(sliced.length);
      return [...sliced, view];
    });
    if (!isRightPaneEligibleView(view)) {
      setWorkspacePaneOpen(false);
    }
    if (view === 'settings' && props.skipInitialFetch !== true) {
      void refreshDaemonLogs();
      void refreshBrokerAndOAuth();
      void refreshCliSettings();
      void runtimeSettingsState.refresh();
      if (gatewayHealth === 'online') {
        void refreshDiscussionPersonas();
      }
    }
    if (
      (view === 'organization' || view === 'profiles') &&
      props.skipInitialFetch !== true &&
      gatewayHealth === 'online'
    ) {
      void refreshGovernance(activeWorkspaceId);
    }
    if ((view === 'skills' || view === 'scheduled') && props.skipInitialFetch !== true) {
      void refreshConsoleHub();
    }
    if (view === 'discussion' && props.skipInitialFetch !== true && gatewayHealth === 'online') {
      void refreshDiscussionSessions();
      void refreshDiscussionPersonas();
      quotaUsage.refresh();
      if (cliSettings === null) {
        void refreshCliSettings();
      }
    }
  };

  const handleNavigateBack = (): void => {
    if (viewHistoryIndex <= 0) {
      return;
    }
    const nextIndex = viewHistoryIndex - 1;
    const target = viewHistory[nextIndex];
    if (target !== undefined) {
      setViewHistoryIndex(nextIndex);
      setCenterView(target);
      if (!isRightPaneEligibleView(target)) {
        setWorkspacePaneOpen(false);
      }
    }
  };

  const handleNavigateForward = (): void => {
    if (viewHistoryIndex >= viewHistory.length - 1) {
      return;
    }
    const nextIndex = viewHistoryIndex + 1;
    const target = viewHistory[nextIndex];
    if (target !== undefined) {
      setViewHistoryIndex(nextIndex);
      setCenterView(target);
      if (!isRightPaneEligibleView(target)) {
        setWorkspacePaneOpen(false);
      }
    }
  };

  const handleSelectSwarmRun = (targetSwarmRunId: string): void => {
    const matched = swarmHistory.find((r) => r.swarmRunId === targetSwarmRunId);
    if (matched !== undefined) {
      setSwarmRun(matched);
    }
  };

  const handleOpenDagStudioForGoal = (targetGoalOrRunId?: string): void => {
    setExecutionMode('dag');
    let resolvedGoalId: string | null = null;
    if (targetGoalOrRunId !== undefined) {
      const normalizedSwarmId = targetGoalOrRunId.startsWith('swarm-dag-')
        ? targetGoalOrRunId.slice('swarm-dag-'.length)
        : targetGoalOrRunId;
      const matchedSwarm = swarmHistory.find((r) => r.swarmRunId === normalizedSwarmId);
      if (matchedSwarm !== undefined) {
        setSwarmRun(matchedSwarm);
        setActiveDagRunId(`swarm-dag-${matchedSwarm.swarmRunId}`);
      } else {
        const matched = dagHistory.find(
          (d) => d.dagRunId === targetGoalOrRunId || d.goalId === targetGoalOrRunId,
        );
        if (matched !== undefined) {
          setActiveDagRunId(matched.dagRunId);
          resolvedGoalId = matched.goalId;
        } else {
          resolvedGoalId = targetGoalOrRunId.startsWith('dag-')
            ? targetGoalOrRunId.slice(4)
            : targetGoalOrRunId;
        }
      }
    }
    setCenterView('thread');
    setSwarmStudioOpen(false);
    setDagStudioOpen(true);
    setWorkspacePaneOpen(false);
    if (
      resolvedGoalId !== null &&
      activeWorkspace !== null &&
      !activeWorkspace.isLocalDraft &&
      gatewayHealth === 'online'
    ) {
      void loadForgeDagForWorkspace(activeWorkspace, resolvedGoalId);
    }
  };

  const handleDeleteDagRun = (targetDagId: string): void => {
    if (targetDagId.startsWith('swarm-dag-')) {
      const swarmId = targetDagId.slice('swarm-dag-'.length);
      handleDeleteSwarmRun(swarmId);
      setSelectedNodeId(null);
      setSelectedSnapshotId(null);
      return;
    }
    dismissedDagRunIdsRef.current.add(targetDagId);
    void abortDagRunBeforeDeleteAndPurge({
      client, workspaceId: activeWorkspace?.workspaceId, gatewayOnline: gatewayHealth !== 'offline',
      dagRunId: targetDagId, swarmHistory, swarmRun,
      activeControllerRef: activeChatController, activeRunRef: activeNativeRunRef,
      onStoppedSubmitting: () => setIsSubmittingPrompt(false),
      purgeSnapshots: () => purgeSnapshotIdsFireAndForget({ client, workspaceId: activeWorkspace?.workspaceId, rawSnapshotIds: collectForgeDagSnapshotIds(targetDagId, dagHistory, dagState) }),
    });
    setDagHistory((prev) => {
      const next = prev.filter(
        (d) => d.dagRunId !== targetDagId && d.goalId !== targetDagId,
      );
      setActiveDagRunId((curr) =>
        curr === targetDagId ? (next.at(0)?.dagRunId ?? null) : curr,
      );
      return next;
    });
    setDagState((prev) => {
      if (
        prev.kind === 'found' &&
        (prev.goalId === targetDagId || `dag-${prev.goalId}` === targetDagId)
      ) {
        setSelectedNodeId(null);
        return { kind: 'none' };
      }
      return prev;
    });
    void client
      .upsertConsoleItemMetadata({
        itemKind: 'dag',
        itemId: targetDagId,
        isDeleted: true,
      })
      .catch(() => undefined);
  };

  const handleToggleFavoriteDagRun = (targetDagId: string): void => {
    let nextFav = true;
    setDagHistory((prev) =>
      prev.map((d) => {
        if (d.dagRunId === targetDagId || d.goalId === targetDagId) {
          nextFav = d.favorite !== true;
          return { ...d, favorite: nextFav };
        }
        return d;
      }),
    );
    void client
      .upsertConsoleItemMetadata({
        itemKind: 'dag',
        itemId: targetDagId,
        isFavorite: nextFav,
      })
      .catch(() => undefined);
  };

  const handleRenameDagRun = (targetDagId: string, newTitle: string): void => {
    const trimmed = newTitle.trim();
    if (trimmed.length === 0) {
      return;
    }
    setDagHistory((prev) =>
      prev.map((d) =>
        d.dagRunId === targetDagId || d.goalId === targetDagId
          ? { ...d, title: trimmed }
          : d,
      ),
    );
    void client
      .upsertConsoleItemMetadata({
        itemKind: 'dag',
        itemId: targetDagId,
        customTitle: trimmed,
      })
      .catch(() => undefined);
  };

  const handleDeleteSwarmRun = (targetSwarmRunId: string): void => {
    dismissedSwarmRunIdsRef.current.add(targetSwarmRunId);
    void abortSwarmRunBeforeDeleteAndPurge({
      client,
      workspaceId: resolveWorkspaceIdForSwarmRun(targetSwarmRunId, swarmRun, swarmHistory, activeWorkspace?.workspaceId),
      gatewayOnline: gatewayHealth !== 'offline', swarmRunId: targetSwarmRunId,
      swarmHistory, swarmRun, activeControllerRef: activeChatController,
      activeRunRef: activeNativeRunRef, onStoppedSubmitting: () => setIsSubmittingPrompt(false),
    });
    setSwarmHistory((prev) => {
      const next = prev.filter((r) => r.swarmRunId !== targetSwarmRunId);
      setSwarmRun((curr) =>
        curr?.swarmRunId === targetSwarmRunId ? (next.at(0) ?? null) : curr,
      );
      return next;
    });
    void client
      .upsertConsoleItemMetadata({
        itemKind: 'swarm',
        itemId: targetSwarmRunId,
        isDeleted: true,
      })
      .catch(() => undefined);
  };

  const handleToggleFavoriteSwarmRun = (targetSwarmRunId: string): void => {
    let nextFav = true;
    setSwarmHistory((prev) =>
      prev.map((r) => {
        if (r.swarmRunId === targetSwarmRunId) {
          nextFav = r.favorite !== true;
          return { ...r, favorite: nextFav };
        }
        return r;
      }),
    );
    setSwarmRun((prev) =>
      prev !== null && prev.swarmRunId === targetSwarmRunId
        ? { ...prev, favorite: nextFav }
        : prev,
    );
    void client
      .upsertConsoleItemMetadata({
        itemKind: 'swarm',
        itemId: targetSwarmRunId,
        isFavorite: nextFav,
      })
      .catch(() => undefined);
  };

  const handleRenameSwarmRun = (targetSwarmRunId: string, newTitle: string): void => {
    const trimmed = newTitle.trim();
    if (trimmed.length === 0) {
      return;
    }
    setSwarmHistory((prev) =>
      prev.map((r) =>
        r.swarmRunId === targetSwarmRunId ? { ...r, title: trimmed } : r,
      ),
    );
    setSwarmRun((prev) =>
      prev !== null && prev.swarmRunId === targetSwarmRunId
        ? { ...prev, title: trimmed }
        : prev,
    );
    void client
      .upsertConsoleItemMetadata({
        itemKind: 'swarm',
        itemId: targetSwarmRunId,
        customTitle: trimmed,
      })
      .catch(() => undefined);
  };

  const isExecutionThread = (thread: ThreadSummary): boolean =>
    thread.kind === 'execution' ||
    thread.executionMode !== undefined ||
    thread.id.startsWith('exec-');

  const persistNonDiscussionThreadMeta = (
    thread: ThreadSummary,
    patch: {
      readonly customTitle?: string | undefined;
      readonly isFavorite?: boolean | undefined;
      readonly isDeleted?: boolean | undefined;
    },
  ): void => {
    const executionThread = isExecutionThread(thread);
    const existingThreadMeta = consoleItemMetaByKeyRef.current.get(`thread:${thread.id}`);
    const existingSwarmMeta =
      thread.swarmRunId !== null
        ? consoleItemMetaByKeyRef.current.get(`swarm:${thread.swarmRunId}`)
        : undefined;
    const resolvedParentId =
      thread.parentThreadId ??
      existingThreadMeta?.parent_item_id ??
      existingSwarmMeta?.parent_item_id ??
      null;
    const resolvedExecutionMode =
      thread.executionMode ??
      existingThreadMeta?.execution_mode ??
      existingSwarmMeta?.execution_mode ??
      null;
    const resolvedWorkspaceId = thread.workspaceId.length > 0 ? thread.workspaceId : null;
    const nowMs = currentTimeMs();

    consoleItemMetaByKeyRef.current.set(`thread:${thread.id}`, {
      itemKind: 'thread',
      itemId: thread.id,
      workspaceId: resolvedWorkspaceId ?? existingThreadMeta?.workspaceId ?? null,
      customTitle: patch.customTitle ?? existingThreadMeta?.customTitle ?? null,
      isFavorite: patch.isFavorite ?? existingThreadMeta?.isFavorite ?? false,
      isDeleted: patch.isDeleted ?? existingThreadMeta?.isDeleted ?? false,
      updatedAtMs: nowMs,
      parent_item_id: resolvedParentId,
      execution_mode: resolvedExecutionMode,
    });

    if (typeof client.upsertConsoleItemMetadata === 'function') {
      void client
        .upsertConsoleItemMetadata({
          itemKind: 'thread',
          itemId: thread.id,
          workspaceId: resolvedWorkspaceId,
          ...(patch.customTitle !== undefined ? { customTitle: patch.customTitle } : {}),
          ...(patch.isFavorite !== undefined ? { isFavorite: patch.isFavorite } : {}),
          ...(patch.isDeleted !== undefined ? { isDeleted: patch.isDeleted } : {}),
          ...(resolvedParentId !== null ? { parent_item_id: resolvedParentId } : {}),
          ...(resolvedExecutionMode !== null ? { execution_mode: resolvedExecutionMode } : {}),
        })
        .catch(() => undefined);
    }

    if (executionThread && thread.swarmRunId !== null) {
      consoleItemMetaByKeyRef.current.set(`swarm:${thread.swarmRunId}`, {
        itemKind: 'swarm',
        itemId: thread.swarmRunId,
        workspaceId: resolvedWorkspaceId ?? existingSwarmMeta?.workspaceId ?? null,
        customTitle: patch.customTitle ?? existingSwarmMeta?.customTitle ?? null,
        isFavorite: patch.isFavorite ?? existingSwarmMeta?.isFavorite ?? false,
        isDeleted: patch.isDeleted ?? existingSwarmMeta?.isDeleted ?? false,
        updatedAtMs: nowMs,
        parent_item_id: resolvedParentId,
        execution_mode: resolvedExecutionMode,
      });
      if (typeof client.upsertConsoleItemMetadata === 'function') {
        void client
          .upsertConsoleItemMetadata({
            itemKind: 'swarm',
            itemId: thread.swarmRunId,
            workspaceId: resolvedWorkspaceId,
            ...(patch.customTitle !== undefined ? { customTitle: patch.customTitle } : {}),
            ...(patch.isFavorite !== undefined ? { isFavorite: patch.isFavorite } : {}),
            ...(patch.isDeleted !== undefined ? { isDeleted: patch.isDeleted } : {}),
            ...(resolvedParentId !== null ? { parent_item_id: resolvedParentId } : {}),
            ...(resolvedExecutionMode !== null ? { execution_mode: resolvedExecutionMode } : {}),
          })
          .catch(() => undefined);
      }
    }
  };

  const handleToggleFavoriteThread = (thread: ThreadSummary): void => {
    const nextFav = thread.favorite !== true;
    const executionThread = isExecutionThread(thread);
    setDiscussionSessions((prev) =>
      prev.map((s) => (s.sessionId === thread.id ? { ...s, favorite: nextFav } : s)),
    );
    setDraftThreads((prev) =>
      prev.map((d) =>
        d.threadId === thread.id ||
        (executionThread && thread.swarmRunId !== null && d.swarmRunId === thread.swarmRunId)
          ? { ...d, favorite: nextFav }
          : d,
      ),
    );
    setThreadsByWorkspace((prev) => {
      const next = new Map(prev);
      for (const [wsId, list] of next.entries()) {
        next.set(
          wsId,
          list.map((t) =>
            t.id === thread.id ||
            (executionThread && thread.swarmRunId !== null && t.swarmRunId === thread.swarmRunId)
              ? { ...t, favorite: nextFav }
              : t,
          ),
        );
      }
      return next;
    });
    if (executionThread && thread.swarmRunId !== null) {
      const targetSwarmRunId = thread.swarmRunId;
      setSwarmHistory((prev) =>
        prev.map((r) => (r.swarmRunId === targetSwarmRunId ? { ...r, favorite: nextFav } : r)),
      );
      setSwarmRun((prev) =>
        prev !== null && prev.swarmRunId === targetSwarmRunId ? { ...prev, favorite: nextFav } : prev,
      );
    }
    if (thread.kind === 'discussion') {
      if (typeof client.updateDiscussion === 'function') {
        void client
          .updateDiscussion(thread.id, { title: null, favorite: nextFav })
          .catch(() => undefined);
      }
      return;
    }
    persistNonDiscussionThreadMeta(thread, { isFavorite: nextFav });
  };

  const handleRenameThread = (thread: ThreadSummary, newTitle: string): void => {
    const trimmed = newTitle.trim();
    if (trimmed.length === 0) {
      return;
    }
    const executionThread = isExecutionThread(thread);
    if (thread.kind === 'discussion') {
      renamedDiscussionIdsRef.current.add(thread.id);
    }
    setDiscussionSessions((prev) =>
      prev.map((s) => (s.sessionId === thread.id ? { ...s, title: trimmed } : s)),
    );
    setDraftThreads((prev) =>
      prev.map((d) =>
        d.threadId === thread.id ||
        (executionThread && thread.swarmRunId !== null && d.swarmRunId === thread.swarmRunId)
          ? { ...d, title: trimmed }
          : d,
      ),
    );
    setThreadsByWorkspace((prev) => {
      const next = new Map(prev);
      for (const [wsId, list] of next.entries()) {
        next.set(
          wsId,
          list.map((t) =>
            t.id === thread.id ||
            (executionThread && thread.swarmRunId !== null && t.swarmRunId === thread.swarmRunId)
              ? { ...t, title: trimmed }
              : t,
          ),
        );
      }
      return next;
    });
    if (executionThread && thread.swarmRunId !== null) {
      const targetSwarmRunId = thread.swarmRunId;
      setSwarmHistory((prev) =>
        prev.map((r) => (r.swarmRunId === targetSwarmRunId ? { ...r, title: trimmed } : r)),
      );
      setSwarmRun((prev) =>
        prev !== null && prev.swarmRunId === targetSwarmRunId ? { ...prev, title: trimmed } : prev,
      );
    }
    if (thread.kind === 'discussion') {
      if (typeof client.updateDiscussion === 'function') {
        void client
          .updateDiscussion(thread.id, { title: trimmed, favorite: null })
          .catch(() => undefined);
      }
      return;
    }
    persistNonDiscussionThreadMeta(thread, { customTitle: trimmed });
  };

  const handleDeleteThread = (thread: ThreadSummary): void => {
    const executionThread = isExecutionThread(thread);
    dismissedThreadIdsRef.current.add(thread.id);
    if (executionThread && thread.swarmRunId !== null) {
      dismissedSwarmRunIdsRef.current.add(thread.swarmRunId);
      dismissedThreadIdsRef.current.add(`exec-${thread.swarmRunId}`);
    }
    void abortSwarmRunBeforeDeleteAndPurge({
      client, workspaceId: thread.workspaceId || activeWorkspace?.workspaceId,
      gatewayOnline: gatewayHealth !== 'offline', swarmRunId: thread.swarmRunId, threadId: thread.id,
      swarmHistory, swarmRun, activeControllerRef: activeChatController,
      activeRunRef: activeNativeRunRef, onStoppedSubmitting: () => setIsSubmittingPrompt(false),
    });
    if (selectedDiscussionIdRef.current === thread.id) {
      selectedDiscussionIdRef.current = null;
    }
    setDiscussionSessions((prev) => {
      const filtered = prev.filter((s) => s.sessionId !== thread.id);
      if (!executionThread || thread.parentThreadId === undefined) {
        return filtered;
      }
      const removedIds = new Set<string>(
        thread.swarmRunId !== null ? [thread.id, thread.swarmRunId] : [thread.id],
      );
      return clearPlanLaunchesInSessions(filtered, thread.parentThreadId, undefined, removedIds);
    });
    setDraftThreads((prev) =>
      prev.filter(
        (d) =>
          d.threadId !== thread.id &&
          !(executionThread && thread.swarmRunId !== null && d.swarmRunId === thread.swarmRunId),
      ),
    );
    setThreadsByWorkspace((prev) => {
      const next = new Map(prev);
      for (const [wsId, list] of next.entries()) {
        next.set(
          wsId,
          list.filter(
            (t) =>
              t.id !== thread.id &&
              !(executionThread && thread.swarmRunId !== null && t.swarmRunId === thread.swarmRunId),
          ),
        );
      }
      return next;
    });
    if (executionThread && thread.swarmRunId !== null) {
      const targetSwarmRunId = thread.swarmRunId;
      setSwarmHistory((prev) => {
        const next = prev.filter((r) => r.swarmRunId !== targetSwarmRunId);
        setSwarmRun((curr) =>
          curr?.swarmRunId === targetSwarmRunId ? (next.at(0) ?? null) : curr,
        );
        return next;
      });
    }
    if (activeThreadId === thread.id) {
      setActiveThreadId(null);
      setDagStudioOpen(false);
      setSwarmStudioOpen(false);
      setWorkspacePaneOpen(false);
      if (thread.kind === 'discussion') {
        setDiscussionSessionNonce((prev) => prev + 1);
      } else {
        setCenterView('empty');
      }
    }
    if (thread.kind === 'discussion') {
      if (typeof client.deleteDiscussion === 'function') {
        void client.deleteDiscussion(thread.id).catch(() => undefined);
      }
      return;
    }
    if (!executionThread && !thread.id.startsWith('exec-')) {
      void client.deleteConsoleChatThread(thread.id).catch(() => undefined);
    }
    persistNonDiscussionThreadMeta(thread, { isDeleted: true });
  };

  const handleOpenSwarmStudioForRun = (targetSwarmRunId: string): void => {
    setExecutionMode('swarm');
    const matched = swarmHistory.find((r) => r.swarmRunId === targetSwarmRunId);
    if (matched !== undefined) {
      setSwarmRun(matched);
    }
    setCenterView('thread');
    setDagStudioOpen(false);
    setSwarmStudioOpen(true);
    setWorkspacePaneOpen(false);
  };

  const markDraftOrchestrationAborted = (targetRunId: string): void => {
    setDraftThreads((prev) =>
      prev.map((d) =>
        d.messages === undefined
          ? d
          : {
              ...d,
              messages: d.messages.map((m) =>
  m.orchestrationCard !== undefined &&
  m.orchestrationCard.runId === targetRunId
                  ? {
                      ...m,
                      orchestrationCard: {
                        ...m.orchestrationCard,
                        state: 'ABORTED',
                      },
                    }
                  : m,
              ),
            },
      ),
    );
  };

  const handleShutdownSwarmRun = async (
    targetSwarmRunId: string,
  ): Promise<SwarmShutdownOutcome> => {
    if (activeWorkspace === null || activeWorkspace.isLocalDraft || gatewayHealth !== 'online') {
      return {
        kind: 'unconfirmed',
        message: t('errors.shutdownUnavailable'),
      };
    }

    const parsedRunId = parseSwarmRunId(targetSwarmRunId);
    let abortErrorMessage: string | null = null;

    try {
      await client.abortSwarmRun(activeWorkspace.workspaceId, parsedRunId);
    } catch (error: unknown) {
      abortErrorMessage =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('errors.shutdownNoResponse');
    }

    // Always reconcile against authoritative server readback (covers HTTP error,
    // lost/timed-out response after server-side abort, and member state confirmation).
    try {
      const [inspection, board] = await Promise.all([
        client.inspectSwarmRun(activeWorkspace.workspaceId, parsedRunId),
        client
          .listSwarmMessages(activeWorkspace.workspaceId, parsedRunId, { limit: 128 })
          .catch(() => ({ messages: [] })),
      ]);
      const effectiveProfiles = await resolveAuthoritativeProfilesForMembers({
        client,
        members: inspection.members,
        knownProfiles: profilesRef.current,
        refreshProfiles: () => refreshProfiles(),
      });
      const mapped = mapSwarmInspection(
        inspection,
        board.messages,
        effectiveProfiles,
        null,
      );
      setSwarmHistory((prev) => {
        const exists = prev.some((item) => item.swarmRunId === mapped.swarmRunId);
        return exists
          ? prev.map((item) => (item.swarmRunId === mapped.swarmRunId ? mapped : item))
          : [mapped, ...prev];
      });
      setSwarmRun((prev) => (prev === null || prev.swarmRunId === mapped.swarmRunId ? mapped : prev));

      if (
        inspection.run.state === 'ABORTED' &&
        inspection.run.swarmRunId === targetSwarmRunId &&
        inspection.run.workspaceId === activeWorkspace.workspaceId
      ) {
        markDraftOrchestrationAborted(targetSwarmRunId);
        setGateError(null);
        void loadWorkspaceDetail(activeWorkspace, profiles);
        return { kind: 'confirmed_aborted' };
      }

      const detailMessage =
        abortErrorMessage !== null
          ? t('errors.shutdownFailedState', { message: abortErrorMessage, state: inspection.run.state })
          : t('errors.shutdownStillActive', { state: inspection.run.state });
      setGateError(detailMessage);
      void loadWorkspaceDetail(activeWorkspace, profiles);
      return { kind: 'still_active', message: detailMessage };
    } catch (readbackError: unknown) {
      const readbackMsg =
        readbackError instanceof Error && readbackError.message.trim().length > 0
          ? readbackError.message
          : t('errors.readbackFailed');
      const combined =
        abortErrorMessage !== null
          ? t('errors.shutdownAndReadbackFailed', { message: abortErrorMessage, readback: readbackMsg })
          : t('errors.shutdownUnconfirmed', { readback: readbackMsg });
      setGateError(combined);
      return { kind: 'unconfirmed', message: combined };
    }
  };

  const handleNewChat = (): void => {
    setActiveThreadId(null);
    setSelectedNodeId(null);
    setSelectedSnapshotId(null);
    setDagStudioOpen(false);
    setSwarmStudioOpen(false);
    setCenterView('empty');
    setWorkspacePaneOpen(false);
  };

  const handleDiscussionSessionChange = (snapshot: DiscussionSessionSnapshot): void => {
    const canonicalSessionId = snapshot.sessionId.trim();
    if (canonicalSessionId.length === 0 || dismissedThreadIdsRef.current.has(canonicalSessionId)) {
      return;
    }
    const isNewSession = !seenDiscussionIdsRef.current.has(canonicalSessionId);
    seenDiscussionIdsRef.current.add(canonicalSessionId);
    setDiscussionSessions((prev) =>
      upsertDiscussionSessionPreservingOrder({
        prev,
        snapshot,
        renamedDiscussionIds: renamedDiscussionIdsRef.current,
      }),
    );
    if (centerView === 'discussion') {
      selectedDiscussionIdRef.current = canonicalSessionId;
      setActiveThreadId(canonicalSessionId);
    }
    if (isNewSession && snapshot.workspaceId !== null && snapshot.workspaceId.length > 0) {
      const targetWorkspaceId = snapshot.workspaceId;
      setExpandedWorkspaceIds((prev) =>
        prev.includes(targetWorkspaceId) ? prev : [...prev, targetWorkspaceId],
      );
    }
  };

  const handleStartWorkspaceChat = (wsId: string): void => {
    const parsedId = parseWorkspaceId(wsId);
    setActiveWorkspaceId(parsedId);
    setExpandedWorkspaceIds((prev) => (prev.includes(wsId) ? prev : [...prev, wsId]));
    if (centerView === 'discussion') {
      selectedDiscussionIdRef.current = null;
      setActiveThreadId(null);
      setDiscussionSessionNonce((prev) => prev + 1);
      return;
    }
    setActiveThreadId(null);
    setSelectedNodeId(null);
    setSelectedSnapshotId(null);
    setDagStudioOpen(false);
    setSwarmStudioOpen(false);
    setCenterView('empty');
    setWorkspacePaneOpen(false);
    const found = workspaces.find((w) => w.workspaceId === parsedId);
    if (found !== undefined && gatewayHealth === 'online') {
      void refreshSkills(parsedId);
      void loadWorkspaceDetail(found, profiles);
    }
  };

  const openMemberStreamIfReady = (
    workspaceId: WorkspaceId,
    member: SwarmMemberView,
    bindAsDagNode: boolean,
  ): void => {
    const rawSnapshotId = resolveObservableMemberSnapshotId(member);
    if (rawSnapshotId === null || member.snapshotFilter === undefined) {
      return;
    }
    const snapshotId = safeParseSnapshotId(rawSnapshotId);
    if (snapshotId === null) {
      return;
    }
    const phase = streamStore.getBuffer(snapshotId)?.streamPhase;
    if (phase !== 'catching_up' && phase !== 'streaming' && phase !== 'completed') {
      const parsedMemberNodeId = bindAsDagNode ? safeParseNodeId(member.memberId) : null;
      streamStore.openStream({
        client,
        workspaceId,
        snapshotId,
        filter: member.snapshotFilter,
        ...(parsedMemberNodeId !== null ? { nodeId: parsedMemberNodeId } : {}),
      });
    }
  };

  const refreshSwarmRunForDagThread = async (
    workspace: WorkspaceRecord,
    rawRunId: string,
    bindObservableStreams: boolean,
    selectAsActiveRun = false,
  ): Promise<void> => {
    const parsedRunId = safeParseSwarmRunId(rawRunId);
    if (parsedRunId === null) {
      return;
    }
    try {
      const [inspection, board] = await Promise.all([
        client.inspectSwarmRun(workspace.workspaceId, parsedRunId),
        client
          .listSwarmMessages(workspace.workspaceId, parsedRunId, { limit: 128 })
          .catch(() => ({ messages: [] })),
      ]);
      const effectiveProfiles = await resolveAuthoritativeProfilesForMembers({
        client,
        members: inspection.members,
        knownProfiles: profilesRef.current,
        refreshProfiles: () => refreshProfiles(),
      });
      const baseMapped = mapSwarmInspection(
        inspection,
        board.messages,
        effectiveProfiles,
        null,
      );
      const swarmMeta = consoleItemMetaByKeyRef.current.get(`swarm:${baseMapped.swarmRunId}`);
      const mapped: SwarmRunView =
        swarmMeta === undefined
          ? baseMapped
          : {
              ...baseMapped,
              ...(swarmMeta.customTitle !== null ? { title: swarmMeta.customTitle } : {}),
              ...(swarmMeta.isFavorite ? { favorite: true } : {}),
            };
      setSwarmHistory((prev) => upsertSwarmRunInHistory(prev, mapped, true));
      setSwarmRun((prev) =>
        selectSwarmRunStateAfterRefresh({
          previous: prev,
          incoming: mapped,
          selectAsActiveRun,
          mergeMonotonic: mergeSwarmRunMonotonic,
        }),
      );
      if (bindObservableStreams) {
        const preferredMember = pickPreferredObservableMember(
          mapped.members,
          (m) => resolveObservableMemberSnapshotId(m) !== null && m.snapshotFilter !== undefined,
        );
        if (preferredMember !== undefined) {
          const preferredSnapshotId = resolveObservableMemberSnapshotId(preferredMember);
          setSelectedSwarmMemberId(preferredMember.memberId);
          setSelectedSnapshotId(
            preferredSnapshotId === null ? null : safeParseSnapshotId(preferredSnapshotId),
          );
          openMemberStreamIfReady(workspace.workspaceId, preferredMember, true);
        }
      }
    } catch {
      // Keep optimistic / cached state when targeted run refresh is unavailable
    }
  };

  const handleSelectThread = (thread: ThreadSummary): void => {
    if (thread.kind === 'discussion') {
      const matchedSession =
        discussionSessions.find((item) => item.sessionId === thread.id) ?? null;
      selectedDiscussionIdRef.current = thread.id;
      setActiveThreadId(thread.id);
      setDagStudioOpen(false);
      setSwarmStudioOpen(false);
      setWorkspacePaneOpen(false);
      setCenterView('discussion');
      if (thread.workspaceId.length > 0) {
        try {
          const parsedWorkspaceId = parseWorkspaceId(thread.workspaceId);
          const targetWorkspace =
            workspaces.find((w) => w.workspaceId === parsedWorkspaceId) ?? null;
          if (targetWorkspace !== null) {
            setActiveWorkspaceId(targetWorkspace.workspaceId);
          }
        } catch {
          // Unscoped discussion session
        }
      }
      if (matchedSession !== null) {
        discussionRoomRef.current?.restoreSession(matchedSession);
      }
      if (
        gatewayHealth === 'online' &&
        typeof client.getDiscussion === 'function' &&
        (matchedSession === null ||
          matchedSession.requestId !== thread.id ||
          matchedSession.compactions === undefined)
      ) {
        const targetSessionId = thread.id;
        void client
          .getDiscussion(targetSessionId)
          .then((session) => {
            const fullSnapshot = discussionResponseToSnapshot(session);
            handleDiscussionSessionChange(fullSnapshot);
            if (selectedDiscussionIdRef.current === targetSessionId) {
              discussionRoomRef.current?.restoreSession(fullSnapshot);
            }
          })
          .catch(() => undefined);
      }
      return;
    }
    selectedDiscussionIdRef.current = null;
    setActiveThreadId(thread.id);
    const executionThread = isExecutionThread(thread);
    const matchedDraft = draftThreads.find((d) => d.threadId === thread.id);
    const draftHasActiveDispatch = matchedDraft?.awaitingReply === true;

    let targetWorkspace: WorkspaceRecord | null = null;
    if (thread.workspaceId.length > 0) {
      try {
        const parsedWorkspaceId = parseWorkspaceId(thread.workspaceId);
        targetWorkspace = workspaces.find((w) => w.workspaceId === parsedWorkspaceId) ?? null;
        if (targetWorkspace !== null) {
          setActiveWorkspaceId(targetWorkspace.workspaceId);
        }
      } catch {
        // Unscoped local draft thread
      }
    }

    if (thread.swarmRunId !== null) {
      const matchedSwarm = swarmHistory.find((r) => r.swarmRunId === thread.swarmRunId);
      if (matchedSwarm !== undefined) {
        setSwarmRun(matchedSwarm);
      }
    }

    if (
      executionThread &&
      thread.executionMode === 'dag' &&
      (thread.goalId !== null || thread.swarmRunId !== null || draftHasActiveDispatch)
    ) {
      setExecutionMode('dag');
      setCenterView('thread');
      setSwarmStudioOpen(false);
      setDagStudioOpen(true);
      setWorkspacePaneOpen(false);
      setSelectedNodeId(null);
      setSelectedSnapshotId(null);
      if (thread.goalId !== null) {
        setActiveDagRunId(`dag-${thread.goalId}`);
      } else if (thread.swarmRunId !== null) {
        setActiveDagRunId(`swarm-dag-${thread.swarmRunId}`);
      }
      const dagWorkspace = targetWorkspace ?? activeWorkspace;
      if (thread.swarmRunId !== null && dagWorkspace !== null && !dagWorkspace.isLocalDraft) {
        const matchedSwarm = swarmHistory.find((r) => r.swarmRunId === thread.swarmRunId);
        if (matchedSwarm !== undefined && matchedSwarm.members.length > 0) {
          const observable = pickPreferredObservableMember(
            matchedSwarm.members,
            (m) => resolveObservableMemberSnapshotId(m) !== null && m.snapshotFilter !== undefined,
          );
          if (observable !== undefined) {
            const observableSnapshotId = resolveObservableMemberSnapshotId(observable);
            setSelectedSwarmMemberId(observable.memberId);
            setSelectedSnapshotId(
              observableSnapshotId === null ? null : safeParseSnapshotId(observableSnapshotId),
            );
            if (gatewayHealth === 'online') {
              openMemberStreamIfReady(dagWorkspace.workspaceId, observable, true);
            }
          }
        }
        if (gatewayHealth === 'online') {
          void refreshSwarmRunForDagThread(dagWorkspace, thread.swarmRunId, true, true);
        }
      }
      if (
        dagWorkspace !== null &&
        !dagWorkspace.isLocalDraft &&
        gatewayHealth === 'online' &&
        (thread.goalId !== null
          ? dagState.kind !== 'found' || dagState.goalId !== thread.goalId
          : thread.swarmRunId === null &&
            (dagState.kind !== 'found' ||
              (targetWorkspace !== null && targetWorkspace.workspaceId !== activeWorkspaceId)))
      ) {
        void loadForgeDagForWorkspace(dagWorkspace, thread.goalId);
      }
      return;
    }

    if (
      executionThread &&
      thread.executionMode === 'swarm' &&
      (thread.swarmRunId !== null || draftHasActiveDispatch)
    ) {
      setExecutionMode('swarm');
      setCenterView('thread');
      setDagStudioOpen(false);
      setSwarmStudioOpen(true);
      setWorkspacePaneOpen(false);
      const swarmWorkspace = targetWorkspace ?? activeWorkspace;
      if (swarmWorkspace !== null && !swarmWorkspace.isLocalDraft && gatewayHealth === 'online' && thread.swarmRunId !== null) {
        void refreshSwarmRunForDagThread(swarmWorkspace, thread.swarmRunId, true, true);
      }
      return;
    }

    setDagStudioOpen(false);
    setSwarmStudioOpen(false);
    setCenterView('thread');
    if (executionThread) {
      setWorkspacePaneOpen(false);
      return;
    }
    if (dagState.kind === 'found' || swarmRun !== null) {
      setWorkspacePaneOpen(true);
    }
  };

  const handleOpenFileDiff = (filePath: string): void => {
    setSelectedDiffFilePath(filePath);
    setWorkspaceTab('changes');
    setWorkspacePaneOpen(true);
  };

  const handleOpenDagTab = (): void => {
    setWorkspaceTab('dag');
    setWorkspacePaneOpen(true);
  };

  const handleOpenSwarmTab = (): void => {
    setWorkspaceTab('swarm');
    setWorkspacePaneOpen(true);
  };

  const handleSelectDagNode = (nodeId: string): void => {
    setSelectedNodeId(nodeId);
    if (!dagStudioOpen) {
      setCenterView('thread');
    }
    const parsedNodeId = safeParseNodeId(nodeId);
    const boundEntry = parsedNodeId !== null ? streamStore.getBufferForNode(parsedNodeId) : undefined;
    const allSwarmRuns = swarmRun !== null ? [swarmRun, ...swarmHistory] : swarmHistory;
    let matchedMember: SwarmMemberView | undefined;
    for (const candidateRun of allSwarmRuns) {
      const found = candidateRun.members.find((m) => m.memberId === nodeId);
      if (found !== undefined) {
        matchedMember = found;
        break;
      }
    }
    let cardSnapshotId: SnapshotId | null = null;
    if (matchedMember === undefined) {
      for (const draft of draftThreads) {
        for (const msg of draft.messages ?? []) {
          const foundAgent = msg.orchestrationCard?.agents.find((a) => a.agentId === nodeId);
          if (foundAgent?.snapshotId !== undefined) {
            cardSnapshotId = foundAgent.snapshotId;
            break;
          }
        }
        if (cardSnapshotId !== null) {
          break;
        }
      }
    }
    if (matchedMember !== undefined || cardSnapshotId !== null) {
      setSelectedSwarmMemberId(nodeId);
    }
    const rawMemberSnapshotId = resolveObservableMemberSnapshotId(matchedMember);
    const memberSnapshotId =
      rawMemberSnapshotId === null ? null : safeParseSnapshotId(rawMemberSnapshotId);
    const resolvedSnapshotId = memberSnapshotId ?? cardSnapshotId ?? boundEntry?.snapshotId ?? null;
    setSelectedSnapshotId(resolvedSnapshotId);
    const restorableTarget = resolveRestorableDagNodeTarget({
      nodeId,
      projectedWaveDag,
      swarmRuns: allSwarmRuns,
      fallbackWorkspaceId: activeWorkspace?.workspaceId,
    });
    if (restorableTarget !== null && gatewayHealth === 'online') {
      const phase = streamStore.getBuffer(restorableTarget.snapshotId)?.streamPhase;
      if (phase !== 'catching_up' && phase !== 'streaming' && phase !== 'completed') {
        streamStore.openStream({
          client,
          workspaceId: restorableTarget.workspaceId,
          snapshotId: restorableTarget.snapshotId,
          filter: restorableTarget.filter,
          ...(restorableTarget.nodeId !== undefined ? { nodeId: restorableTarget.nodeId } : {}),
        });
      }
    }
  };

  const handleSelectMemberSnapshot = (member: SwarmMemberView): void => {
    setCenterView('thread');
    setSelectedSwarmMemberId(member.memberId);
    const rawSnapshotId = resolveObservableMemberSnapshotId(member);
    const snapshotId = rawSnapshotId === null ? null : safeParseSnapshotId(rawSnapshotId);
    setSelectedSnapshotId(snapshotId);
    const restorable = resolveRestorableSwarmMemberTarget({
      member,
      runWorkspaceId: nativeSwarmRun?.workspaceId ?? swarmRun?.workspaceId,
      fallbackWorkspaceId: activeWorkspace?.workspaceId,
    });
    if (restorable !== null && gatewayHealth === 'online') {
      const phase = streamStore.getBuffer(restorable.snapshotId)?.streamPhase;
      if (phase !== 'catching_up' && phase !== 'streaming' && phase !== 'completed') {
        streamStore.openStream({
          client,
          snapshotId: restorable.snapshotId,
          workspaceId: restorable.workspaceId,
          filter: restorable.filter,
        });
      }
    }
  };

  const handleToggleEquipSkill = (skillId: string): void => {
    setEquippedSkillIds((prev) =>
      prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId],
    );
  };

  const handleRunSlashAction = (actionId: string): void => {
    switch (actionId) {
      case 'action:plan':
        setExecutionMode('dag');
        setCenterView('thread');
        setSwarmStudioOpen(false);
        setDagStudioOpen(true);
        setWorkspacePaneOpen(false);
        break;
      case 'action:swarm':
        setExecutionMode('swarm');
        setCenterView('thread');
        setDagStudioOpen(false);
        setSwarmStudioOpen(true);
        setWorkspacePaneOpen(false);
        break;
      case 'action:clear':
        composerBridgeRef.current?.setText('');
        setEquippedSkillIds([]);
        break;
    }
  };

  const handleSubmitChatTurn = async (
  trimmed: string,
  submission: ChatTurnSubmission = { kind: 'chat' },
  overrides?: ChatTurnSubmissionOverrides,
): Promise<void> => {
  if (activeChatController.current !== null) return;
  const attachedCopy = [...(overrides?.equippedSkillIds ?? equippedSkillIds)];
  const content = trimmed.length > 0 ? trimmed : attachedCopy.map((id) => '$' + id).join(' ');
  const replacedDraft =
    overrides?.replacesSwarmRunId !== undefined
      ? (draftThreads.find((d) => d.swarmRunId === overrides.replacesSwarmRunId) ?? null)
      : null;
  const reusableTurn =
    replacedDraft ??
    canReuseActiveDraftTurn({
      submissionKind: submission.kind,
      forceNewThread: overrides?.forceNewThread === true,
      centerView,
      activeDraftTurn,
    });
  const threadId = reusableTurn?.threadId ?? 'thread-' + String(currentTimeMs());
  const selectedMode =
    submission.kind === 'native'
      ? (overrides?.modelMode ?? (submission.mode === 'dag' ? dagModelMode : swarmModelMode))
      : null;
  const runExclusions = selectedMode === null ? [] : executionModelExclusions(
    selectedMode,
    overrides?.excludedModelIds ??
      (submission.kind === 'native' && submission.mode === 'dag'
        ? dagExcludedModelIds
        : swarmExcludedModelIds),
  );
  const effectiveAgentSlots =
    submission.kind === 'native' && submission.mode === 'dag'
      ? (overrides?.agentSlots ?? dagAgentSlots)
      : undefined;
  const coordinatorSlot = effectiveAgentSlots?.[0];
  const baseSelection: ComposerSelectionState =
    coordinatorSlot !== undefined
      ? {
          modelId: coordinatorSlot.modelId,
          provider: coordinatorSlot.provider,
          effect: coordinatorSlot.effect,
          fastMode: false,
        }
      : (overrides?.selection ?? composerSelection);
  const selection = (() => {
    if (selectedMode === null || (
      isExecutionModelModeAllowed(selectedMode, baseSelection.modelId)
      && !isModelExcluded(baseSelection.modelId, runExclusions)
    )) {
      return baseSelection;
    }
    const model = resolveAllowedBenchmarkModel(baseSelection.modelId, runExclusions);
    return { modelId: model.id, provider: model.provider, effect: model.defaultEffect, fastMode: false };
  })();
  const effectiveWorkspace =
    overrides?.targetWorkspace !== undefined ? overrides.targetWorkspace : activeWorkspace;
  const workspaceIdSet = new Set(workspaces.map((w) => w.workspaceId));
  const parentSession =
    overrides?.parentThreadId !== undefined
      ? (discussionSessions.find((s) => s.sessionId === overrides.parentThreadId) ?? null)
      : null;
  const parentIsUnscopedRecent =
    parentSession !== null &&
    parentSession.workspaceId === null &&
    !workspaces.some((w) => discussionBelongsToWorkspace(parentSession, w, workspaceIdSet));
  const workspaceId = parentIsUnscopedRecent ? null : (effectiveWorkspace?.workspaceId ?? null);
  const workspaceName = effectiveWorkspace?.displayName ?? '';
  const resolvedTitle = overrides?.preferredTitle ?? content.slice(0, 48);
  const modeLabel = submission.kind === 'native' ? submission.mode.toUpperCase() : null;
  const userMessage: ChatTurnMessageView = {
    id: 'user-' + String(currentTimeMs()),
    role: 'user',
    content,
    modelLabel: selection.modelId,
    effectLabel: selection.effect,
    fastMode: selection.fastMode,
    attachedSkillIds: attachedCopy,
    createdAtMs: currentTimeMs(),
    ...(modeLabel === null ? {} : { executionModeBadge: t('chat.preparingBadge', { mode: modeLabel }) }),
  };
  if (reusableTurn !== null) {
    setDraftThreads((previous) =>
      previous.map((draft) =>
        draft.threadId === threadId
          ? { ...draft, messages: [...(draft.messages ?? []), userMessage], awaitingReply: true }
          : draft,
      ),
    );
  } else {
    setDraftThreads((previous) => [
      {
        threadId,
        workspaceId,
        title: resolvedTitle,
        promptText: content,
        attachedSkillIds: attachedCopy,
        assistantIntro: '',
        microActions: [],
        messages: [userMessage],
        awaitingReply: true,
        ...(overrides?.parentThreadId !== undefined
          ? { parentThreadId: overrides.parentThreadId }
          : {}),
        ...(submission.kind === 'native' ? { executionMode: submission.mode } : {}),
        swarmRunId: null,
        goalId: null,
      },
      ...previous,
    ]);
  }
  setActiveThreadId(threadId);
  composerBridgeRef.current?.setText('');
  setEquippedSkillIds([]);
  setCenterView('thread');
  if (submission.kind === 'native') {
    if (submission.mode === 'dag') {
      setSwarmStudioOpen(false);
      setDagStudioOpen(true);
      setWorkspacePaneOpen(false);
      setSelectedNodeId(null);
      setSelectedSnapshotId(null);
    } else if (overrides?.openStudio === true) {
      setDagStudioOpen(false);
      setSwarmStudioOpen(true);
    } else {
      setDagStudioOpen(false);
      setSwarmStudioOpen(false);
    }
  } else {
    setSelectedNodeId(null);
    setSelectedSnapshotId(null);
    setDagStudioOpen(false);
    setSwarmStudioOpen(false);
  }
  setIsSubmittingPrompt(true);

  const updateMessages = (
    transform: (messages: readonly ChatTurnMessageView[]) => readonly ChatTurnMessageView[],
    awaitingReply: boolean,
  ): void => {
    setDraftThreads((previous) =>
      previous.map((draft) =>
        draft.threadId === threadId
          ? { ...draft, messages: transform(draft.messages ?? []), awaitingReply }
          : draft,
      ),
    );
  };
  const appendAssistant = (message: ChatTurnMessageView): void => {
    updateMessages((messages) => [...messages, message], true);
  };
  let nativeCard: ChatOrchestrationCardView | undefined;
  const setNativeCard = (next: ChatOrchestrationCardView): void => {
    nativeCard = next;
    updateMessages(
      (messages) => messages.map((message) => message.id === userMessage.id &&
          message.orchestrationCard?.state !== 'ABORTED'
        ? { ...message, orchestrationCard: next, executionModeBadge: modeLabel ?? undefined }
        : message),
      true,
    );
  };
  const appendResponse = (
    response: Awaited<ReturnType<GatewayClient['sendConsoleChat']>>,
  ): void => {
    appendAssistant({
      id: response.turnId,
      role: 'assistant',
      content: response.reply,
      modelLabel: response.modelId,
      effectLabel: response.effect,
      fastMode: response.fastMode,
      latencyMs: response.latencyMs,
      createdAtMs: response.createdAtMs,
      executionStatus: response.executionStatus,
      executionErrorCode: response.errorCode ?? undefined,
      reasoningSummary: response.reasoningSummary ?? undefined,
      executionEvents: response.events.map((event) => ({
        sequence: event.sequence,
        label: [event.eventType, event.itemType].filter((value) => value !== null).join(' · '),
        status: event.status,
      })),
    });
  };
  const controller = new AbortController();
  activeChatController.current = controller;
  activeNativeRunRef.current = { threadId, swarmRunId: null, goalId: null };
  const activeWorkspaceHostPath = resolveWorkspaceHostPath(effectiveWorkspace);
  const request = {
    threadId,
    workspaceId,
    workspaceName,
    ...(activeWorkspaceHostPath !== null ? { workspacePath: activeWorkspaceHostPath } : {}),
    modelId: selection.modelId,
    provider: selection.provider,
    effect: selection.effect,
    fastMode: selection.fastMode,
    attachedSkills: attachedCopy,
    approval_mode: toConsoleChatWireApprovalMode(overrides?.approvalMode, approvalMode),
  };

  let nativeAttempted = false;
  const persistedRunMetaIds = new Set<string>();
  try {
    if (submission.kind === 'chat') {
      const response = await dispatchConsoleChatWithLiveStatus({
        client,
        request: {
          ...request,
          message: content,
          ...(overrides?.imagePaths !== undefined && overrides.imagePaths.length > 0
            ? { imagePaths: overrides.imagePaths }
            : {}),
        },
        signal: controller.signal,
        setLiveChatStatus,
      });
      if (response.threadId !== threadId) throw new Error(t('errors.threadMismatch'));
      appendResponse(response);
    } else {
      realtimeStore.assertMutationsUnlocked();
      if (selectedMode === null || !isExecutionModelModeAllowed(selectedMode, selection.modelId)
        || isModelExcluded(selection.modelId, runExclusions)) {
        throw new Error(t('errors.noModelForMode'));
      }
      const readyWorkspace = await ensureWorkspaceScopeReady(effectiveWorkspace, controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      if (readyWorkspace !== null && !parentIsUnscopedRecent) {
        if (readyWorkspace.workspaceId !== workspaceId) {
          setDraftThreads((previous) =>
            previous.map((draft) =>
              draft.threadId === threadId
                ? { ...draft, workspaceId: readyWorkspace.workspaceId }
                : draft,
            ),
          );
        }
        setExpandedWorkspaceIds((prev) =>
          prev.includes(readyWorkspace.workspaceId) ? prev : [...prev, readyWorkspace.workspaceId],
        );
      }
      const targetReadyWorkspace = readyWorkspace;
      const scope = targetReadyWorkspace?.scope ?? null;
      const registeredScope = targetReadyWorkspace?.registeredScope ?? null;
      if (
        gatewayHealth !== 'online' ||
        targetReadyWorkspace === null ||
        scope === null ||
        registeredScope?.active !== true
      ) {
        throw new Error(t('errors.selectRegisteredWorkspace'));
      }
      if (
        selection.provider !== 'codex' &&
        selection.provider !== 'agy' &&
        selection.provider !== 'claude'
      ) {
        throw new Error(t('errors.selectSupportedModel'));
      }
      if (submission.mode === 'swarm' && overrides?.openStudio === true) {
        setWorkspacePaneOpen(false);
      }
      const mode = submission.mode === 'dag'
        ? await resolveComposerDagTarget(client, scope, dagTarget, controller.signal)
        : { kind: 'STANDALONE', hybridTarget: null } satisfies SwarmRun['mode'];
      const resolvedRunHostPath = resolveWorkspaceHostPath(targetReadyWorkspace);
      const loadedForgeDagForRunIds = new Set<string>();
      const baseComposedPrompt =
        trimmed.length === 0 ? content : [content, ...attachedCopy.map((id) => '$' + id)].join('\n');
      const composedPrompt = appendSwarmImagePathsNote(
        baseComposedPrompt,
        overrides?.imagePaths ?? [],
      );
      const effectiveRunSlots = resolveSubmissionAgentSlots(
        submission.mode,
        overrides?.agentSlots,
        dagAgentSlots,
        swarmAgentSlots,
      );
      const { autonomousCoordinator, expectedDagMemberCount } = resolveNativeRunAutonomousFlags({
        mode: submission.mode, swarmModeKind: mode.kind, startFromWaveIndex: overrides?.startFromWaveIndex,
        effectiveRunSlots, count: submission.count, forceAutonomousCoordinator: overrides?.autonomousCoordinator,
      });
      const runLiveSync = createSwarmRunLiveSyncController({
        mode: submission.mode,
        expectedDagMemberCount,
        refreshRun: (runId) => {
          void refreshSwarmRunForDagThread(
            targetReadyWorkspace,
            runId,
            false,
            submission.mode === 'swarm',
          );
        },
        onAutoFocusSwarmMember: (memberId, snapshotId) => {
          setSelectedSwarmMemberId(memberId);
          setSelectedSnapshotId(snapshotId);
        },
      });

      try {
      await runComposerSwarm({
        client, scope, registeredScope, authority: swarmAuthority,
        mode, count: submission.count,
        provider: selection.provider, modelId: selection.modelId, effect: selection.effect,
        autonomousCoordinator,
        agentSlots: effectiveRunSlots,
        excludedModelIds: runExclusions,
        approvalMode: overrides?.approvalMode ?? approvalMode,
        workspaceHostPath: resolvedRunHostPath,
        stagedDagWaves: submission.mode === 'dag' && mode.kind === 'STANDALONE',
        startFromWaveIndex: overrides?.startFromWaveIndex,
        priorWaveContext: overrides?.priorWaveContext,
        prompt: composedPrompt,
        signal: controller.signal,
        observer: {
          onCreateRequested: () => {
            nativeAttempted = true;
          },
          onRun: (run, members) => {
            saveRunApprovalMode(run.swarmRunId, resolveEffectiveApprovalMode(overrides?.approvalMode, approvalMode));
            if (members.length > 0 && typeof client.listProfiles === 'function') {
              void refreshProfiles();
            }
            runLiveSync.handleRun(run, members);
            setPausedRunIds((prev) =>
              prev.includes(run.swarmRunId) ? prev.filter((id) => id !== run.swarmRunId) : prev,
            );
            const resolvedGoalId = run.mode.hybridTarget?.goalId ?? null;
            activeNativeRunRef.current = { threadId, swarmRunId: run.swarmRunId, goalId: resolvedGoalId };
            const replacedRunId =
              overrides?.replacesSwarmRunId !== undefined &&
              overrides.replacesSwarmRunId !== run.swarmRunId
                ? overrides.replacesSwarmRunId
                : null;
            if (replacedRunId !== null) {
              retireReplacedSwarmRun({
                replacedRunId,
                workspaceId: targetReadyWorkspace.workspaceId,
                resolvedTitle,
                parentThreadId: overrides?.parentThreadId,
                mode: submission.mode,
                nowMs: currentTimeMs(),
                client,
                consoleItemMetaByKey: consoleItemMetaByKeyRef.current,
                dismissedSwarmRunIds: dismissedSwarmRunIdsRef.current,
                dismissedThreadIds: dismissedThreadIdsRef.current,
                setThreadsByWorkspace,
                setSwarmHistory,
                setSwarmRun,
              });
            }
            setDraftThreads((previous) =>
              previous.map((draft) =>
                draft.threadId === threadId
                  ? {
                      ...draft,
                      swarmRunId: run.swarmRunId,
                      goalId: resolvedGoalId,
                    }
                  : draft,
              ),
            );
            if (!persistedRunMetaIds.has(run.swarmRunId)) {
              persistedRunMetaIds.add(run.swarmRunId);
              const nowMs = currentTimeMs();
              const metaWorkspaceId = targetReadyWorkspace.workspaceId;
              const resolvedParentMeta = overrides?.parentThreadId ?? null;
              const isFav = overrides?.inheritedFavorite ?? false;
              consoleItemMetaByKeyRef.current.set(`swarm:${run.swarmRunId}`, {
                itemKind: 'swarm',
                itemId: run.swarmRunId,
                workspaceId: metaWorkspaceId,
                customTitle: resolvedTitle,
                isFavorite: isFav,
                isDeleted: false,
                updatedAtMs: nowMs,
                parent_item_id: resolvedParentMeta,
                execution_mode: submission.mode,
              });
              if (resolvedParentMeta !== null || replacedRunId !== null) {
                consoleItemMetaByKeyRef.current.set(`thread:${threadId}`, {
                  itemKind: 'thread',
                  itemId: threadId,
                  workspaceId: metaWorkspaceId,
                  customTitle: resolvedTitle,
                  isFavorite: isFav,
                  isDeleted: false,
                  updatedAtMs: nowMs,
                  parent_item_id: resolvedParentMeta,
                  execution_mode: submission.mode,
                });
              }
              if (typeof client.upsertConsoleItemMetadata === 'function') {
                if (resolvedParentMeta !== null || replacedRunId !== null) {
                  void client
                    .upsertConsoleItemMetadata({
                      itemKind: 'swarm',
                      itemId: run.swarmRunId,
                      workspaceId: metaWorkspaceId,
                      customTitle: resolvedTitle,
                      ...(isFav ? { isFavorite: true } : {}),
                      ...(resolvedParentMeta !== null ? { parent_item_id: resolvedParentMeta } : {}),
                      execution_mode: submission.mode,
                    })
                    .catch(() => undefined);
                }
                if (resolvedParentMeta !== null) {
                  void client
                    .upsertConsoleItemMetadata({
                      itemKind: 'thread',
                      itemId: threadId,
                      workspaceId: metaWorkspaceId,
                      customTitle: resolvedTitle,
                      ...(isFav ? { isFavorite: true } : {}),
                      parent_item_id: resolvedParentMeta,
                      execution_mode: submission.mode,
                    })
                    .catch(() => undefined);
                }
              }
              if (resolvedParentMeta !== null && typeof client.updateDiscussion === 'function') {
                void client
                  .updateDiscussion(resolvedParentMeta, {
                    planLaunch: {
                      ...(overrides?.planId !== undefined ? { planId: overrides.planId } : {}),
                      runId: run.swarmRunId,
                      executionMode: submission.mode,
                      title: resolvedTitle,
                      launchedAtMs: nowMs,
                    },
                  })
                  .then((updatedSession) => {
                    handleDiscussionSessionChange(discussionResponseToSnapshot(updatedSession));
                  })
                  .catch(() => undefined);
              }
            }
            setNativeCard(
              mergeNativeCardAgentsOnRun({
                previousCard: nativeCard,
                mode: submission.mode,
                run,
                members,
                modelLabel: selection.modelId,
                effectLabel: selection.effect,
              }),
            );
            setWorkspaceTab(submission.mode === 'dag' ? 'dag' : 'swarm');
            if (submission.mode === 'dag') {
              setSwarmStudioOpen(false);
              setDagStudioOpen(true);
              setWorkspacePaneOpen(false);
              if (run.mode.hybridTarget?.goalId !== undefined) {
                setActiveDagRunId(`dag-${run.mode.hybridTarget.goalId}`);
              } else {
                setActiveDagRunId(`swarm-dag-${run.swarmRunId}`);
              }
              if (!loadedForgeDagForRunIds.has(run.swarmRunId)) {
                loadedForgeDagForRunIds.add(run.swarmRunId);
                void loadForgeDagForWorkspace(
                  targetReadyWorkspace,
                  run.mode.hybridTarget?.goalId ?? null,
                );
              }
            } else if (overrides?.openStudio === true) {
              setDagStudioOpen(false);
              setSwarmStudioOpen(true);
              setWorkspacePaneOpen(false);
            } else {
              setWorkspacePaneOpen(true);
            }
          },
          onSnapshot: (member, snapshotId, filter) => {
            if (nativeCard === undefined || controller.signal.aborted) return;
            const streamNodeId =
              mode.hybridTarget !== null
                ? mode.hybridTarget.nodeId
                : submission.mode === 'dag'
                  ? (safeParseNodeId(member.memberId) ?? undefined)
                  : undefined;
            const phase = streamStore.getBuffer(snapshotId)?.streamPhase;
            if (phase === undefined || phase === 'error') {
              streamStore.openStream({
                client, workspaceId: scope.workspace_id, snapshotId, filter,
                ...(streamNodeId !== undefined ? { nodeId: streamNodeId } : {}),
              });
            }
            runLiveSync.handleSnapshot(member, snapshotId);
            if (nativeCard.agents.some((agent) => agent.agentId === member.memberId && agent.snapshotId === snapshotId)) return;
            setNativeCard({
              ...nativeCard,
              agents: nativeCard.agents.map((agent) => agent.agentId === member.memberId
                ? { ...agent, snapshotId, status: 'ACTIVE' } : agent),
            });
          },
          onOutcome: (member, status, detail) => {
            if (nativeCard === undefined || controller.signal.aborted) return;
            runLiveSync.handleOutcome(member);
            setNativeCard(
              applyMemberOutcomeToNativeCard({
                card: nativeCard, memberId: member.memberId, status, detail, autonomousCoordinator,
              }),
            );
          },
        },
      });
      const finalizedCard = finalizeAutonomousNativeCard(nativeCard, controller.signal.aborted);
      if (finalizedCard !== undefined) setNativeCard(finalizedCard);
      } finally {
        runLiveSync.handleFinally(nativeCard?.runId ?? null);
        if (
          !isAborted(controller.signal) &&
          submission.mode === 'dag' &&
          mode.hybridTarget?.goalId !== undefined
        ) {
          void loadForgeDagForWorkspace(targetReadyWorkspace, mode.hybridTarget.goalId);
        }
      }
    }
  } catch (error: unknown) {
    if (!isAbortError(error, controller.signal)) {
      const reason = error instanceof Error ? error.message : t('errors.unknownGateway');
      const notDispatched = submission.kind === 'native' && !nativeAttempted;
      const cliUnavailable = isCliAvailabilityError(error, reason);
      if (notDispatched) {
        setDagStudioOpen(false);
        setSwarmStudioOpen(false);
        updateMessages((messages) => messages.map((message) => message.id === userMessage.id
          ? { ...message, executionModeBadge: (modeLabel ?? '') + ' · OFFLINE / NOT DISPATCHED' }
          : message), true);
      }
      if (nativeCard !== undefined) setNativeCard({ ...nativeCard, state: 'UNKNOWN' });
      const errorStatus: ChatTurnMessageView['executionStatus'] = cliUnavailable
        ? 'unavailable'
        : notDispatched
          ? 'failed'
          : 'unknown';
      const errorStatusLabel = cliUnavailable
        ? 'CLI UNAVAILABLE'
        : submission.kind === 'native' && submission.mode === 'dag'
          ? t('chat.dagRunError')
          : t('chat.runRequestError');
      appendAssistant({
        id: 'execution-status-' + globalThis.crypto.randomUUID(),
        role: 'assistant',
        content: reason,
        executionStatus: errorStatus,
        executionStatusLabel: errorStatusLabel,
        modelLabel: selection.modelId,
        effectLabel: selection.effect,
        createdAtMs: currentTimeMs(),
      });
    }
  } finally {
    if (activeChatController.current === controller) { activeChatController.current = null; activeNativeRunRef.current = null; }
    if (!controller.signal.aborted) {
      updateMessages((messages) => messages, false);
      setIsSubmittingPrompt(false);
    }
  }
};

const handleSubmitPrompt = async (
  submittedText?: string,
  meta?: ComposerSubmitMeta,
): Promise<void> => {
  const rawText = submittedText ?? composerBridgeRef.current?.getText() ?? '';
  const trimmed = rawText.trim();
  const imagePaths = meta?.imagePaths;
  const hasImages = imagePaths !== undefined && imagePaths.length > 0;
  if (trimmed.length === 0 && equippedSkillIds.length === 0 && !hasImages) return;
  const detected = detectPromptExecutionMode(trimmed, executionMode);
  const mode = detected.mode;
  const imageOverrides: ChatTurnSubmissionOverrides | undefined = hasImages
    ? { imagePaths }
    : undefined;
  if (mode === 'chat') {
    await handleSubmitChatTurn(trimmed, { kind: 'chat' }, imageOverrides);
    return;
  }
  if (mode !== executionMode) setExecutionMode(mode);
  const count = detected.requestedAgentCount ?? (mode === 'dag' ? dagAgentCount : swarmAgentCount);
  if (detected.requestedAgentCount !== null) {
    if (mode === 'dag') setDagAgentCount(detected.requestedAgentCount);
    else setSwarmAgentCount(detected.requestedAgentCount);
  }
  await handleSubmitChatTurn(trimmed, { kind: 'native', mode, count }, imageOverrides);
};

  const handleOpenPersonaSettings = (): void => {
    setSettingsInitialSection('personas');
    setSettingsSectionNonce((prev) => prev + 1);
    setDagStudioOpen(false);
    setSwarmStudioOpen(false);
    setWorkspacePaneOpen(false);
    setCenterView('settings');
    if (props.skipInitialFetch !== true && gatewayHealth === 'online') {
      void refreshDiscussionPersonas();
    }
  };

  const discussionHandoffDefaults = useMemo<DiscussionHandoffDefaults>(
    () => ({
      dagModelMode,
      swarmModelMode,
      dagAgentCount,
      swarmAgentCount,
      worktreeIsolated,
      dagExcludedModelIds,
      swarmExcludedModelIds,
      dagAgentSlots,
      swarmAgentSlots,
      approvalMode,
      selectedProfileId,
    }),
    [
      dagModelMode,
      swarmModelMode,
      dagAgentCount,
      swarmAgentCount,
      worktreeIsolated,
      dagExcludedModelIds,
      swarmExcludedModelIds,
      dagAgentSlots,
      swarmAgentSlots,
      approvalMode,
      selectedProfileId,
    ],
  );

  const resetPriorPlanExecutions = async (
    payload: DiscussionPlannedExecutionPayload,
    targetWorkspace: WorkspaceRecord | null,
  ): Promise<void> => {
    activeChatController.current?.abort();
    const priorIds = collectPriorSessionExecutionIds({
      sessionId: payload.sessionId,
      explicitRunIds: payload.replaceRunIds ?? [],
      explicitThreadIds: payload.replaceThreadIds ?? [],
      draftThreads,
      threadsByWorkspace,
    });
    await abortAndPersistDeletedExecutions({
      client,
      workspaceId: targetWorkspace?.workspaceId ?? null,
      gatewayOnline: gatewayHealth === 'online',
      parentSessionId: payload.sessionId,
      executionMode: payload.executionMode,
      swarmRunIds: priorIds.swarmRunIds,
      threadIds: priorIds.threadIds,
      swarmHistory,
      swarmRun,
      metaByKey: consoleItemMetaByKeyRef.current,
      dismissedSwarmRunIds: dismissedSwarmRunIdsRef.current,
      dismissedThreadIds: dismissedThreadIdsRef.current,
      nowMs: currentTimeMs(),
    });
    setPausedRunIds((prev) => prev.filter((id) => !priorIds.swarmRunIds.has(id)));
    setDraftThreads((prev) =>
      pruneDraftThreadsByRemovedIds(prev, priorIds.swarmRunIds, priorIds.threadIds),
    );
    setThreadsByWorkspace((prev) =>
      pruneWorkspaceThreadsByRemovedIds(prev, priorIds.swarmRunIds, priorIds.threadIds),
    );
    setSwarmHistory((prev) => prev.filter((r) => !priorIds.swarmRunIds.has(r.swarmRunId)));
    setSwarmRun((curr) =>
      curr !== null && priorIds.swarmRunIds.has(curr.swarmRunId) ? null : curr,
    );
    const allRemovedIds = new Set<string>([...priorIds.swarmRunIds, ...priorIds.threadIds]);
    setDiscussionSessions((prev) =>
      clearPlanLaunchesInSessions(prev, payload.sessionId, payload.planId, allRemovedIds),
    );
  };

  const handleLaunchPlannedExecution = async (
    payload: DiscussionPlannedExecutionPayload,
  ): Promise<void> => {
    const coordinatorSlot =
      payload.executionMode === 'dag' ? payload.agentSlots[0] : undefined;
    const effectiveSelection: ComposerSelectionState =
      coordinatorSlot !== undefined
        ? {
            ...payload.selection,
            modelId: coordinatorSlot.modelId,
            provider: coordinatorSlot.provider,
            effect: coordinatorSlot.effect,
          }
        : payload.selection;
    setExecutionMode(payload.executionMode);
    if (payload.approvalMode !== undefined) {
      setApprovalMode(payload.approvalMode);
    }
    setWorktreeIsolated(payload.worktreeIsolated);
    setEquippedSkillIds(payload.equippedSkillIds);
    setComposerSelection(effectiveSelection);
    if (payload.executionMode === 'dag') {
      setDagModelMode(payload.modelMode);
      setDagAgentCount(payload.agentCount);
      setDagExcludedModelIds(payload.excludedModelIds);
      setDagAgentSlots(payload.agentSlots);
    } else {
      setSwarmModelMode(payload.modelMode);
      setSwarmAgentCount(payload.agentCount);
      setSwarmExcludedModelIds(payload.excludedModelIds);
      setSwarmAgentSlots(payload.agentSlots);
    }
    if (payload.executionMode === 'dag') {
      setWorkspaceTab('dag');
      setWorkspacePaneOpen(false);
    } else {
      setWorkspaceTab('swarm');
      setWorkspacePaneOpen(true);
    }

    const parentDiscussion =
      discussionSessions.find((s) => s.sessionId === payload.sessionId) ?? null;
    const workspaceIdsSet = new Set(workspaces.map((w) => w.workspaceId));
    const matchedParentWorkspace =
      parentDiscussion !== null
        ? (workspaces.find((w) => discussionBelongsToWorkspace(parentDiscussion, w, workspaceIdsSet)) ??
          null)
        : null;
    const targetWorkspaceForExecution = matchedParentWorkspace ?? activeWorkspace;
    if (
      matchedParentWorkspace !== null &&
      matchedParentWorkspace.workspaceId !== activeWorkspaceId
    ) {
      setActiveWorkspaceId(matchedParentWorkspace.workspaceId);
    }
    if (targetWorkspaceForExecution !== null) {
      const expandId = targetWorkspaceForExecution.workspaceId;
      setExpandedWorkspaceIds((prev) => (prev.includes(expandId) ? prev : [...prev, expandId]));
    }

    if (payload.replaceExistingExecution === true) {
      await resetPriorPlanExecutions(payload, targetWorkspaceForExecution);
    }

    await handleSubmitChatTurn(
      payload.promptText,
      {
        kind: 'native',
        mode: payload.executionMode,
        count: payload.agentCount,
      },
      {
        forceNewThread: true,
        equippedSkillIds: payload.equippedSkillIds,
        modelMode: payload.modelMode,
        excludedModelIds: payload.excludedModelIds,
        agentSlots: payload.agentSlots,
        selection: effectiveSelection,
        ...(payload.approvalMode !== undefined ? { approvalMode: payload.approvalMode } : {}),
        openStudio: true,
        parentThreadId: payload.sessionId,
        ...(payload.planId !== undefined ? { planId: payload.planId } : {}),
        preferredTitle: derivePlannedExecutionTitle(payload.planTitle, payload.promptText),
        targetWorkspace: targetWorkspaceForExecution,
      },
    );
  };

  const existingProjectSummaries: readonly ExistingProjectSummary[] = useMemo(
    () =>
      workspaces.map((w) => ({
        workspaceId: w.workspaceId,
        displayName: w.displayName,
        locator: w.locator,
        relativeRoot: w.scope?.locator.relative_root,
        isLocalDraft: w.isLocalDraft,
      })),
    [workspaces],
  );

  const handleCreateProject = async (input: {
    readonly displayName: string;
    readonly hostPath: string;
  }): Promise<void> => {
    if (createProjectInFlightRef.current) {
      return;
    }
    const duplicate = findDuplicateProject(existingProjectSummaries, input);
    if (duplicate !== null) {
      setCreateProjectError(duplicate.message);
      throw new Error(duplicate.message);
    }
    createProjectInFlightRef.current = true;
    setCreateProjectBusy(true);
    setCreateProjectError(null);
    try {
      const trimmedName = input.displayName.trim();
      const trimmedPath = input.hostPath.trim();
      const draftWorkspaceId = parseWorkspaceId(globalThis.crypto.randomUUID());
      let resolvedRecord: WorkspaceRecord = {
        workspaceId: draftWorkspaceId,
        displayName: trimmedName,
        locator: trimmedPath,
        hostPath: trimmedPath,
        scope: null,
        registeredScope: null,
        isLocalDraft: true,
      };
      let persistedList: readonly WorkspaceRecord[] | null = null;
      if (
        props.skipInitialFetch !== true &&
        gatewayHealth === 'online' &&
        typeof client.upsertConsoleProject === 'function'
      ) {
        try {
          const response = await client.upsertConsoleProject({
            projectId: draftWorkspaceId,
            displayName: trimmedName,
            hostPath: trimmedPath,
          });
          persistedList = response.projects.map(consoleProjectToWorkspaceRecord);
          const matched = persistedList.find(
            (item) =>
              item.workspaceId === draftWorkspaceId ||
              item.locator === trimmedPath ||
              item.displayName === trimmedName,
          );
          if (matched !== undefined) {
            resolvedRecord = matched;
          }
        } catch {
          // Graceful fallback when running against an older Gateway without /diagnostics/console/projects.
        }
      }
      hiddenWorkspaceIdsRef.current.delete(resolvedRecord.workspaceId);
      setLocalDrafts((prev) =>
        mergeAndDeduplicateWorkspaces(
          persistedList !== null ? [...persistedList, ...prev] : [resolvedRecord, ...prev],
        ).filter((w) => !hiddenWorkspaceIdsRef.current.has(w.workspaceId)),
      );
      setWorkspaces((prev) =>
        mergeAndDeduplicateWorkspaces(
          persistedList !== null ? [...persistedList, ...prev] : [resolvedRecord, ...prev],
        ).filter((w) => !hiddenWorkspaceIdsRef.current.has(w.workspaceId)),
      );
      setActiveWorkspaceId(resolvedRecord.workspaceId);
      setExpandedWorkspaceIds((prev) =>
        prev.includes(resolvedRecord.workspaceId) ? prev : [...prev, resolvedRecord.workspaceId],
      );
      setCreateProjectOpen(false);
      if (
        props.skipInitialFetch !== true &&
        gatewayHealth === 'online' &&
        resolvedRecord.isLocalDraft &&
        typeof client.ensureConsoleProjectScope === 'function'
      ) {
        void ensureWorkspaceScopeReady(resolvedRecord, undefined, client, {
          assumeOnline: true,
          swallowErrors: true,
        });
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : t('errors.registerWorkspace');
      setCreateProjectError(message);
      throw error instanceof Error ? error : new Error(message);
    } finally {
      createProjectInFlightRef.current = false;
      setCreateProjectBusy(false);
    }
  };

  const handleDeleteProjects = async (workspaceIds: readonly string[]): Promise<void> => {
    const uniqueIds = Array.from(
      new Set(workspaceIds.map((id) => id.trim()).filter((id) => id.length > 0)),
    );
    if (uniqueIds.length === 0) {
      return;
    }
    const deleteSet = new Set(uniqueIds);
    for (const id of uniqueIds) {
      hiddenWorkspaceIdsRef.current.add(id);
    }

    if (typeof client.batchDeleteConsoleProjects === 'function') {
      try {
        const res = await client.batchDeleteConsoleProjects(uniqueIds);
        for (const hiddenId of res.hiddenWorkspaceIds) {
          hiddenWorkspaceIdsRef.current.add(hiddenId);
        }
        const remainingPersisted = res.projects.map(consoleProjectToWorkspaceRecord);
        setLocalDrafts((prev) =>
          mergeAndDeduplicateWorkspaces([
            ...remainingPersisted,
            ...prev.filter((w) => !deleteSet.has(w.workspaceId)),
          ]).filter((w) => !hiddenWorkspaceIdsRef.current.has(w.workspaceId)),
        );
      } catch (error: unknown) {
        const ignorableOffline =
          props.skipInitialFetch === true ||
          gatewayHealth !== 'online' ||
          error instanceof GatewayOfflineError ||
          (error instanceof GatewayHttpError && error.status === 404);
        if (!ignorableOffline) {
          for (const id of uniqueIds) {
            hiddenWorkspaceIdsRef.current.delete(id);
          }
          throw error instanceof Error ? error : new Error(t('projects.deleteFailed'));
        }
      }
    } else if (typeof client.deleteConsoleProject === 'function') {
      await Promise.allSettled(uniqueIds.map((id) => client.deleteConsoleProject(id)));
    }

    const remainingWorkspaces = workspaces.filter(
      (w) => !deleteSet.has(w.workspaceId) && !hiddenWorkspaceIdsRef.current.has(w.workspaceId),
    );
    setLocalDrafts((prev) =>
      prev.filter(
        (w) => !deleteSet.has(w.workspaceId) && !hiddenWorkspaceIdsRef.current.has(w.workspaceId),
      ),
    );
    setWorkspaces(remainingWorkspaces);
    setExpandedWorkspaceIds((prev) => prev.filter((id) => !deleteSet.has(id)));
    setThreadsByWorkspace((prev) => {
      const next = new Map(prev);
      for (const deletedId of deleteSet) {
        next.delete(deletedId);
      }
      return next;
    });

    if (activeWorkspaceId !== null && deleteSet.has(activeWorkspaceId)) {
      const fallbackWorkspace = remainingWorkspaces.at(0) ?? null;
      setActiveWorkspaceId(fallbackWorkspace?.workspaceId ?? null);
      setSelectedNodeId(null);
      setSelectedSnapshotId(null);
      setDagState({ kind: 'none' });
      setDagProgress(null);
      setDagHistory([]);
      setActiveDagRunId(null);
      setSwarmRun(null);
      setSwarmHistory([]);
      setDiffFiles([]);
      setGovernanceRevision(null);
      setWorkspacePaneOpen(false);
      if (fallbackWorkspace !== null && props.skipInitialFetch !== true && gatewayHealth === 'online') {
        void refreshSkills(fallbackWorkspace.workspaceId);
        void loadWorkspaceDetail(fallbackWorkspace, profiles);
      }
    }

    if (activeThreadId !== null) {
      const deletedActiveThread = workspaces.some(
        (w) =>
          deleteSet.has(w.workspaceId) &&
          (threadsByWorkspace.get(w.workspaceId)?.some((t) => t.id === activeThreadId) === true ||
            draftThreads.some((d) => d.workspaceId === w.workspaceId && d.threadId === activeThreadId) ||
            discussionSessions.some(
              (s) => s.workspaceId === w.workspaceId && s.sessionId === activeThreadId,
            )),
      );
      if (deletedActiveThread) {
        setActiveThreadId(null);
        setDagStudioOpen(false);
        setSwarmStudioOpen(false);
        setWorkspacePaneOpen(false);
        if (centerView === 'thread') {
          setCenterView('empty');
        }
      }
    }
  };

  const handleSwitchMemberModel = async (
    memberId: string,
    newProfileId: string,
  ): Promise<void> => {
    if (swarmRun === null || activeWorkspace === null) {
      return;
    }
    realtimeStore.assertMutationsUnlocked();
    await client.switchSwarmMemberModel(
      activeWorkspace.workspaceId,
      parseSwarmRunId(swarmRun.swarmRunId),
      parseSwarmMemberId(memberId),
      {
        newProfileId: parseProfileId(newProfileId),
        requestId: null,
        profileId: null,
        expectedProfileRevision: null,
        newPreference: null,
      },
    );
    await loadWorkspaceDetail(activeWorkspace, profiles);
  };

  const handlePostBoardMessage = async (body: string): Promise<void> => {
    if (swarmRun === null || activeWorkspace === null) {
      return;
    }
    realtimeStore.assertMutationsUnlocked();
    await client.postSwarmMessage(
      activeWorkspace.workspaceId,
      parseSwarmRunId(swarmRun.swarmRunId),
      {
        messageId: parseSwarmMessageId(globalThis.crypto.randomUUID()),
        channelId: null,
        authorMemberId: null,
        body,
      },
    );
    await loadWorkspaceDetail(activeWorkspace, profiles);
  };

  const handleConvergeCandidate = async (): Promise<void> => {
    if (swarmRun === null || activeWorkspace === null) {
      return;
    }
    realtimeStore.assertMutationsUnlocked();
    setGateError(null);
    setIsConverging(true);
    try {
      if (
        swarmRun.convergedCommitOid === null ||
        swarmRun.convergedTreeBlake3Hex === null ||
        swarmRun.convergedDiffDigestHex === null
      ) {
        setGateError(t('errors.convergeMissingDigests'));
        return;
      }
      await client.convergeSwarmRun(
        activeWorkspace.workspaceId,
        parseSwarmRunId(swarmRun.swarmRunId),
        {
          requestId: createRequestId(),
          convergedCommitOid: swarmRun.convergedCommitOid,
          convergedTreeBlake3Hex: swarmRun.convergedTreeBlake3Hex,
          convergedDiffDigestHex: swarmRun.convergedDiffDigestHex,
          targetState: 'CANDIDATE_READY',
          stageCandidateOnly: true,
        },
      );
      await loadWorkspaceDetail(activeWorkspace, profiles);
    } catch (error: unknown) {
      setGateError(error instanceof Error ? error.message : t('errors.converge'));
    } finally {
      setIsConverging(false);
    }
  };

  const handleForgeSettle = async (): Promise<void> => {
    if (swarmRun === null || activeWorkspace === null) {
      return;
    }
    realtimeStore.assertMutationsUnlocked();
    setGateError(null);
    setIsSettling(true);
    try {
      await client.settleSwarmRun(
        activeWorkspace.workspaceId,
        parseSwarmRunId(swarmRun.swarmRunId),
        createRequestId(),
      );
      await loadWorkspaceDetail(activeWorkspace, profiles);
    } catch (error: unknown) {
      setGateError(error instanceof Error ? error.message : t('errors.settle'));
    } finally {
      setIsSettling(false);
    }
  };

  const planExecutionStatusIndex = useMemo(
    () =>
      buildPlanExecutionStatusIndex({
        swarmHistory,
        swarmRun,
        draftThreads,
        threadsByWorkspace,
        pausedRunIds,
      }),
    [swarmHistory, swarmRun, draftThreads, threadsByWorkspace, pausedRunIds],
  );

  const listedWorkspaceIdSet = useMemo(
    () => new Set(workspaces.map((w) => w.workspaceId)),
    [workspaces],
  );

  const matchedDiscussionSessionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const w of workspaces) {
      for (const s of discussionSessions) {
        if (discussionBelongsToWorkspace(s, w, listedWorkspaceIdSet)) {
          ids.add(s.sessionId);
        }
      }
    }
    return ids;
  }, [workspaces, discussionSessions, listedWorkspaceIdSet]);

  const allLocalSwarmRunIds = useMemo(() => {
    const ids = new Set<string>();
    for (const d of draftThreads) {
      if (d.swarmRunId !== undefined && d.swarmRunId !== null && d.swarmRunId.length > 0) {
        ids.add(d.swarmRunId);
      }
    }
    return ids;
  }, [draftThreads]);

  const projectViews: readonly ProjectWorkspaceView[] = useMemo(
    () =>
      workspaces.map((w) => {
        const wsThreads = threadsByWorkspace.get(w.workspaceId) ?? [];
        const wsThreadBySwarmRunId = new Map<string, ThreadSummary>();
        for (const t of wsThreads) {
          if (
            t.kind === 'execution' &&
            t.swarmRunId !== null &&
            !wsThreadBySwarmRunId.has(t.swarmRunId)
          ) {
            wsThreadBySwarmRunId.set(t.swarmRunId, t);
          }
        }
        const discussionThreads: ThreadSummary[] = discussionSessions
          .filter((s) => discussionBelongsToWorkspace(s, w, listedWorkspaceIdSet))
          .map((s) => discussionSnapshotToThreadSummary(s, w.workspaceId));
        const discussionIdsInProject = new Set(discussionThreads.map((t) => t.id));
        const localThreads: ThreadSummary[] = draftThreads
          .filter((d) => d.workspaceId === w.workspaceId)
          .map((d) => {
            const matchedWs =
              d.swarmRunId !== undefined && d.swarmRunId !== null
                ? wsThreadBySwarmRunId.get(d.swarmRunId)
                : undefined;
            const preserveId =
              matchedWs !== undefined && activeThreadId === matchedWs.id
                ? matchedWs.id
                : undefined;
            return draftTurnToThreadSummary(d, w.workspaceId, matchedWs, preserveId);
          });
        const dedupedWsThreads = wsThreads.filter((t) => {
          if (
            t.kind === 'execution' &&
            t.swarmRunId !== null &&
            allLocalSwarmRunIds.has(t.swarmRunId)
          ) {
            return false;
          }
          if (
            t.kind === 'execution' &&
            t.parentThreadId !== undefined &&
            !discussionIdsInProject.has(t.parentThreadId) &&
            discussionSessions.some(
              (s) =>
                s.sessionId === t.parentThreadId &&
                !matchedDiscussionSessionIds.has(s.sessionId),
            )
          ) {
            return false;
          }
          return true;
        });
        return {
          workspaceId: w.workspaceId,
          locationId: w.scope?.locator.location_id ?? null,
          displayName: w.displayName,
          locator: w.locator,
          workspaceRevision: w.scope?.workspace_revision ?? 0,
          locationRevision: w.scope?.locator.expected_revision ?? 0,
          isLocalDraft: w.isLocalDraft,
          threads: [...discussionThreads, ...localThreads, ...dedupedWsThreads],
        };
      }),
    [
      workspaces,
      threadsByWorkspace,
      discussionSessions,
      draftThreads,
      listedWorkspaceIdSet,
      allLocalSwarmRunIds,
      matchedDiscussionSessionIds,
      activeThreadId,
    ],
  );

  const unscopedDiscussionSummaries: readonly ThreadSummary[] = useMemo(
    () =>
      discussionSessions
        .filter((s) => s.workspaceId === null && !matchedDiscussionSessionIds.has(s.sessionId))
        .map((s) => discussionSnapshotToThreadSummary(s, '')),
    [discussionSessions, matchedDiscussionSessionIds],
  );

  const unscopedDraftSummaries: readonly ThreadSummary[] = useMemo(
    () =>
      draftThreads
        .filter((d) => d.workspaceId === null)
        .map((d) => draftTurnToThreadSummary(d, '')),
    [draftThreads],
  );

  const listedProjectIds = useMemo(
    () => new Set(projectViews.map((p) => p.workspaceId)),
    [projectViews],
  );

  const recentThreads: readonly ThreadSummary[] = useMemo(() => {
    const unscopedExecutionChildren: ThreadSummary[] = [];
    for (const list of threadsByWorkspace.values()) {
      for (const t of list) {
        if (
          t.kind === 'execution' &&
          t.parentThreadId !== undefined &&
          (t.swarmRunId === null || !allLocalSwarmRunIds.has(t.swarmRunId)) &&
          discussionSessions.some(
            (s) =>
              s.sessionId === t.parentThreadId &&
              !matchedDiscussionSessionIds.has(s.sessionId),
          )
        ) {
          unscopedExecutionChildren.push(t);
        }
      }
    }
    return [
      ...unscopedDiscussionSummaries,
      ...unscopedDraftSummaries,
      ...unscopedExecutionChildren,
      ...discussionSessions
        .filter(
          (s) =>
            s.workspaceId !== null &&
            s.workspaceId.length > 0 &&
            !listedProjectIds.has(s.workspaceId) &&
            !matchedDiscussionSessionIds.has(s.sessionId),
        )
        .map((s): ThreadSummary => discussionSnapshotToThreadSummary(s)),
      ...draftThreads
        .filter(
          (d) =>
            d.workspaceId !== null &&
            d.workspaceId.length > 0 &&
            !listedProjectIds.has(d.workspaceId),
        )
        .map((d): ThreadSummary => draftTurnToThreadSummary(d, d.workspaceId ?? '')),
    ].slice(0, 8);
  }, [
    unscopedDiscussionSummaries,
    unscopedDraftSummaries,
    threadsByWorkspace,
    allLocalSwarmRunIds,
    discussionSessions,
    draftThreads,
    listedProjectIds,
    matchedDiscussionSessionIds,
  ]);

  const selectedDagNode =
    dagState.kind === 'found'
      ? (dagState.nodes.find((n) => n.nodeId === selectedNodeId) ?? dagState.nodes.at(0) ?? null)
      : null;

  const parsedSelectedNodeId =
    selectedDagNode !== null ? safeParseNodeId(selectedDagNode.nodeId) : null;

  const activeBufferEntry =
    selectedSnapshotId !== null
      ? streamSnapshot.entries.get(selectedSnapshotId)
      : readBufferForNodeFromSnapshot(streamSnapshot, parsedSelectedNodeId);

  const allVisibleThreads = [
    ...projectViews.flatMap((p) => p.threads),
    ...recentThreads,
  ];
  const activeThreadSummary =
    activeThreadId !== null
      ? (allVisibleThreads.find((t) => t.id === activeThreadId) ?? null)
      : null;

  const activeDraftTurn =
    draftThreads.find(
      (d) =>
        d.threadId === activeThreadId ||
        (activeThreadSummary?.swarmRunId != null && d.swarmRunId === activeThreadSummary.swarmRunId),
    ) ?? null;

  const getSwarmExecutionMode = (runId: string): 'dag' | 'swarm' | null => {
    const matchedThread = allVisibleThreads.find((t) => t.swarmRunId === runId);
    if (matchedThread?.executionMode !== undefined) {
      return matchedThread.executionMode;
    }
    const matchedDraft = draftThreads.find((d) => d.swarmRunId === runId);
    return matchedDraft?.executionMode ?? null;
  };

  const resolvedActiveThread: ActiveThreadView | null = (() => {
    if (props.initialThread !== undefined && activeThreadId === props.initialThread.threadId) {
      const nodeBuffer = readBufferForNodeFromSnapshot(streamSnapshot, parsedSelectedNodeId);
      const streamOverride =
        selectedDagNode !== null
          ? mapStreamBufferToDisplay(
              selectedDagNode.nodeId,
              nodeBuffer,
              props.initialThread.stream.text,
              selectedDagNode.lifecycle === 'completed',
            )
          : props.initialThread.stream;
      return {
        ...props.initialThread,
        stream: streamOverride,
      };
    }

    if (activeDraftTurn !== null) {
      return resolveActiveDraftThreadView({
        draft: activeDraftTurn,
        streamEntries: streamSnapshot.entries,
        activeBufferEntry,
        selectedDagNode,
        dagState,
        swarmRun,
        liveChatStatus,
        mapBufferToDisplay: mapStreamBufferToDisplay,
      });
    }

    if (swarmRun !== null || dagState.kind === 'found') {
      const streamKey = selectedDagNode?.nodeId ?? swarmRun?.swarmRunId ?? 'active-stream';
      return buildFallbackExecutionActiveThread({
        swarmRun,
        dagState,
        selectedDagNode,
        diffFiles,
        stream: mapStreamBufferToDisplay(
          streamKey,
          activeBufferEntry,
          '',
          selectedDagNode?.lifecycle === 'completed',
        ),
        getSwarmExecutionMode,
      });
    }

    return null;
  })();

  const headerTitle =
    centerView === 'thread'
      ? (resolvedActiveThread?.title ?? activeWorkspace?.displayName ?? t('rail.newChat'))
      : t(CENTER_VIEW_TITLE_KEYS[centerView]);

  const activeDiscussionSession: DiscussionSessionSnapshot | null = useMemo(
    () =>
      centerView === 'discussion' && activeThreadId !== null
        ? (discussionSessions.find((item) => item.sessionId === activeThreadId) ?? null)
        : null,
    [centerView, activeThreadId, discussionSessions],
  );

  const activeDiscussionCompactionCount: number = useMemo(() => {
    if (centerView !== 'discussion' || activeDiscussionSession === null) {
      return 0;
    }
    if (
      activeDiscussionSession.compactions !== undefined &&
      activeDiscussionSession.compactions.length > 0
    ) {
      return activeDiscussionSession.compactions.length;
    }
    return deriveClientFallbackCompactions(
      activeDiscussionSession.goal,
      activeDiscussionSession.turns,
    ).length;
  }, [centerView, activeDiscussionSession]);

  const handleSelectDiscussionSessionById = (
    sessionId: string,
    targetTurnSeq?: number,
  ): void => {
    const trimmed = sessionId.trim();
    if (trimmed.length === 0) {
      return;
    }
    if (targetTurnSeq !== undefined && Number.isInteger(targetTurnSeq) && targetTurnSeq >= 1) {
      setFocusDiscussionTurn((prev) => ({
        sessionId: trimmed,
        turnSeq: targetTurnSeq,
        nonce: (prev?.nonce ?? 0) + 1,
      }));
      discussionRoomRef.current?.scrollToTurnSeq?.(targetTurnSeq);
    }
    const matched = discussionSessions.find((item) => item.sessionId === trimmed);
    if (matched !== undefined) {
      handleSelectThread(discussionSnapshotToThreadSummary(matched));
      return;
    }
    handleSelectThread({
      id: trimmed,
      workspaceId: '',
      goalId: null,
      swarmRunId: null,
      kind: 'discussion',
      title: trimmed,
      relativeAge: t('time.now'),
      unread: false,
      branchName: 'main',
    });
  };

  const handleCreateDiscussionCompaction = async (
    sessionId: string,
    focusNote?: string | null,
  ): Promise<void> => {
    if (discussionRoomClient?.createCompaction === undefined || discussionCompactionBusy) {
      return;
    }
    setDiscussionCompactionBusy(true);
    try {
      const updated = await discussionRoomClient.createCompaction(sessionId, focusNote);
      const snapshot = discussionResponseToSnapshot(updated);
      handleDiscussionSessionChange(snapshot);
      discussionRoomRef.current?.updateCompactions?.(
        snapshot.sessionId,
        snapshot.compactions ?? [],
      );
    } finally {
      setDiscussionCompactionBusy(false);
    }
  };

  const resyncBanner = realtimeState.mutationsLocked
    ? {
        reason:
          typeof realtimeState.resyncNotice?.reason === 'string'
            ? realtimeState.resyncNotice.reason
            : realtimeState.resyncNotice?.reason !== undefined
              ? `lag(${String(realtimeState.resyncNotice.reason.lag.missedEvents)})`
              : 'observation_gap',
        currentEpoch: realtimeState.resyncNotice?.currentEpoch ?? 0,
        lastDeliveredSequence: realtimeState.resyncNotice?.lastDeliveredSequence ?? 0,
      }
    : null;

  const resolvedGatewayUrl = appInfo?.gatewayUrl ?? client.displayUrl;

  const projectedWaveDag = resolveSelectedProjectedWaveDag({
    primaryProjected: projectOrchestrationWaveToDagState({
      dagState,
      activeThreadSummary,
      activeDraftTurn,
      resolvedActiveThread,
      swarmRun,
      swarmHistory,
      getSwarmExecutionMode,
      activeWorkspaceId,
    }),
    activeDagRunId,
    swarmHistory,
    activeThreadSummary,
    getSwarmExecutionMode,
    activeWorkspaceId,
  });

  const nativeSwarmHistory = filterNativeSwarmRunsOnly(swarmHistory, getSwarmExecutionMode);
  const nativeSwarmRun: SwarmRunView | null =
    swarmRun !== null && !isDagExecutionSwarmRun(swarmRun, getSwarmExecutionMode)
      ? swarmRun
      : (nativeSwarmHistory.at(0) ?? null);

  const effectiveDagState: DagStateView = projectedWaveDag?.dagState ?? dagState;
  const effectiveDagProgress: ForgeDagProgressResponse | null =
    projectedWaveDag?.dagProgress ?? (dagState.kind === 'found' ? dagProgress : null);
  const effectiveDagHistory: readonly DagRunHistoryItem[] = buildEffectiveDagHistory({
    projectedWaveDag,
    swarmHistory,
    dagHistory,
    getSwarmExecutionMode,
    activeWorkspaceId,
  });
  const effectiveActiveDagRunId: string | null =
    projectedWaveDag !== null ? projectedWaveDag.dagRunItem.dagRunId : activeDagRunId;

  const currentStudioNodes = effectiveDagState.kind === 'found' ? effectiveDagState.nodes : [];
  const headerStudioToggles = resolveHeaderStudioToggleVisibility({
    centerView,
    dagStudioOpen,
    swarmStudioOpen,
    activeThreadExecutionMode: activeThreadSummary?.executionMode,
    activeDraftExecutionMode: activeDraftTurn?.executionMode,
    hasActiveDagContext: effectiveDagState.kind === 'found',
    hasActiveNativeSwarmContext: nativeSwarmRun !== null,
  });
  const studioSelectedNode =
    currentStudioNodes.find((n) => n.nodeId === selectedNodeId) ??
    currentStudioNodes.find((n) => n.lifecycle === 'active') ??
    currentStudioNodes.at(0) ??
    null;

  useEffect(() => {
    restoreStudioSnapshotIfMissing({
      dagStudioOpen,
      swarmStudioOpen,
      gatewayOnline: gatewayHealth === 'online',
      studioSelectedNode,
      projectedWaveDag,
      swarmRun,
      swarmHistory,
      nativeSwarmRun,
      selectedSwarmMemberId,
      activeWorkspaceId,
      streamStore,
      client,
    });
  }, [
    dagStudioOpen,
    swarmStudioOpen,
    gatewayHealth,
    studioSelectedNode,
    projectedWaveDag,
    swarmRun,
    swarmHistory,
    nativeSwarmRun,
    selectedSwarmMemberId,
    activeWorkspaceId,
    streamStore,
    client,
  ]);

  const studioNodeStream: StreamDisplayState | null = (() => {
    if (studioSelectedNode === null) {
      return resolvedActiveThread?.stream ?? null;
    }
    const directSnapshotId =
      studioSelectedNode.snapshotId !== null
        ? safeParseSnapshotId(studioSelectedNode.snapshotId)
        : null;
    const parsedId = safeParseNodeId(studioSelectedNode.nodeId);
    const bufferEntry =
      (directSnapshotId !== null ? streamSnapshot.entries.get(directSnapshotId) : undefined) ??
      (parsedId !== null ? readBufferForNodeFromSnapshot(streamSnapshot, parsedId) : undefined) ??
      resolveIsolatedSelectedSnapshotEntry({
        selectedNodeId,
        studioSelectedNodeId: studioSelectedNode.nodeId,
        selectedSnapshotId,
        currentStudioNodes,
        streamEntries: streamSnapshot.entries,
      });
    if (bufferEntry !== undefined) {
      return mapStreamBufferToDisplay(
        studioSelectedNode.nodeId,
        bufferEntry,
        '',
        studioSelectedNode.lifecycle === 'completed',
      );
    }
    if (projectedWaveDag !== null) {
      const waveMember = projectedWaveDag.memberByNodeId.get(studioSelectedNode.nodeId);
      if (
        waveMember !== undefined &&
        (waveMember.output !== undefined || waveMember.detail !== undefined)
      ) {
        const fallbackText = waveMember.output ?? '';
        return {
          streamKey: studioSelectedNode.nodeId,
          snapshotId: waveMember.snapshotId,
          text: fallbackText,
          offset: fallbackText.length,
          isCompleted:
            studioSelectedNode.lifecycle === 'completed' ||
            studioSelectedNode.lifecycle === 'failed',
          isStreaming: studioSelectedNode.lifecycle === 'active',
          statusLabel:
            studioSelectedNode.lifecycle === 'failed'
              ? 'FAILED'
              : studioSelectedNode.lifecycle === 'completed'
                ? 'COMPLETED'
                : 'ACTIVE',
          errorMessage: waveMember.detail ?? null,
        };
      }
    }

    return null;
  })();

  const swarmMemberStream: StreamDisplayState | null = (() => {
    if (nativeSwarmRun === null) {
      return null;
    }
    const member =
      pickPreferredObservableMember(
        nativeSwarmRun.members,
        (m) => resolveObservableMemberSnapshotId(m) !== null,
        selectedSwarmMemberId,
      ) ?? null;
    if (member === null) {
      return null;
    }
    const rawSnapshotId = resolveObservableMemberSnapshotId(member);
    const snapshotId = rawSnapshotId === null ? null : safeParseSnapshotId(rawSnapshotId);
    const buffer = snapshotId === null ? undefined : streamSnapshot.entries.get(snapshotId);
    if (buffer !== undefined) {
      return mapStreamBufferToDisplay(member.memberId, buffer, '', false);
    }
    return null;
  })();

  const activeDagSwarmRunId = resolveActiveDagSwarmRunId({
    projectedWaveDag,
    effectiveActiveDagRunId,
    activeDraftTurn,
    activeThreadSummary,
  });
  const activeDagPauseKey = projectedWaveDag?.swarmRunId ?? effectiveActiveDagRunId;
  const isDagRunPaused =
    activeDagPauseKey !== null && pausedRunIds.includes(activeDagPauseKey);
  const isSwarmRunPaused =
    nativeSwarmRun !== null && pausedRunIds.includes(nativeSwarmRun.swarmRunId);

  const handlePauseDagRun = async (): Promise<void> => {
    if (activeChatController.current !== null) {
      activeChatController.current.abort();
      activeChatController.current = null;
      setIsSubmittingPrompt(false);
    }
    if (activeDagPauseKey !== null) {
      setPausedRunIds((prev) =>
        prev.includes(activeDagPauseKey) ? prev : [...prev, activeDagPauseKey],
      );
    }
    if (
      activeDagSwarmRunId !== null &&
      safeParseSwarmRunId(activeDagSwarmRunId) !== null &&
      activeWorkspace !== null &&
      !activeWorkspace.isLocalDraft &&
      gatewayHealth === 'online'
    ) {
      await handleShutdownSwarmRun(activeDagSwarmRunId);
    }
  };

  const handlePauseSwarmRun = (): void => {
    if (activeChatController.current !== null) {
      activeChatController.current.abort();
      activeChatController.current = null;
      setIsSubmittingPrompt(false);
    }
    if (nativeSwarmRun !== null) {
      const targetId = nativeSwarmRun.swarmRunId;
      setPausedRunIds((prev) => (prev.includes(targetId) ? prev : [...prev, targetId]));
    }
  };

  const handleResumeSwarmRun = async (runId: string): Promise<void> => {
    activeChatController.current?.abort();
    const ws = activeWorkspace !== null && !activeWorkspace.isLocalDraft ? activeWorkspace : null;
    await executeStudioSwarmResume({
      rawSwarmRunId: runId,
      client,
      scope: ws?.scope,
      workspaceHostPath: ws === null ? null : resolveWorkspaceHostPath(ws),
      approvalMode: resolveRunApprovalMode(runId, approvalMode),
      excludedModelIds: swarmExcludedModelIds,
      replaceController: (next) => { activeChatController.current = next; },
      setIsSubmitting: setIsSubmittingPrompt,
      clearPausedRunId: (id) => { setPausedRunIds((prev) => prev.filter((item) => item !== id)); },
      onRefreshRun: (id) => { if (ws !== null) void refreshSwarmRunForDagThread(ws, id, false, true); },
      onFocusMemberSnapshot: (memberId, snapshotId) => {
        setSelectedSwarmMemberId(memberId);
        setSelectedSnapshotId(snapshotId);
      },
      onOpenSnapshotStream: (snapshotId, filter) => {
        if (ws?.scope !== undefined && ws.scope !== null) {
          streamStore.openStream({ client, workspaceId: ws.scope.workspace_id, snapshotId, filter });
        }
      },
      onError: setGateError,
    });
  };

  const handleRetryFromStage = async (waveIndex: number): Promise<void> => {
    if (activeChatController.current !== null) {
      activeChatController.current.abort();
      activeChatController.current = null;
      setIsSubmittingPrompt(false);
    }
    setGateError(null);
    const clearDagPause = (): void => {
      if (activeDagPauseKey !== null) {
        setPausedRunIds((prev) => prev.filter((id) => id !== activeDagPauseKey));
      }
    };

    const targetRunId = activeDagSwarmRunId;
    if (targetRunId === null) {
      const priorWaveContext = buildInMemoryPriorWaveContext({
        dagState: effectiveDagState,
        projectedWaveDag,
        streamSnapshot,
        waveIndex,
      });
      const fallbackPrompt = activeDraftTurn?.promptText ?? resolvedActiveThread?.promptText ?? '';
      if (fallbackPrompt.trim().length === 0) {
        setGateError(t('errors.rerunPromptMissing'));
        return;
      }
      clearDagPause();
      void handleSubmitChatTurn(
        fallbackPrompt,
        { kind: 'native', mode: 'dag', count: dagAgentCount },
        {
          modelMode: dagModelMode,
          excludedModelIds: dagExcludedModelIds,
          agentSlots: dagAgentSlots,
          selection: composerSelection,
          approvalMode,
          preferredTitle: activeThreadSummary?.title ?? headerTitle,
          targetWorkspace: activeWorkspace,
          forceNewThread: true,
          openStudio: true,
          startFromWaveIndex: waveIndex,
          ...(priorWaveContext.length > 0 ? { priorWaveContext } : {}),
        },
      );
      return;
    }

    const cachedSwarmRun =
      swarmRun?.swarmRunId === targetRunId
        ? swarmRun
        : (swarmHistory.find((item) => item.swarmRunId === targetRunId) ?? null);
    const targetWorkspace =
      cachedSwarmRun !== null
        ? (workspaces.find((w) => w.workspaceId === cachedSwarmRun.workspaceId) ?? activeWorkspace)
        : activeWorkspace;
    const parsedRunId = safeParseSwarmRunId(targetRunId);
    if (
      parsedRunId === null ||
      targetWorkspace === null ||
      targetWorkspace.isLocalDraft ||
      gatewayHealth !== 'online'
    ) {
      setGateError(t('errors.rerunRunMissing'));
      return;
    }

    const syncSwarmState = (nextRun: SwarmRunView): void => {
      setSwarmHistory((prev) => upsertSwarmRunInHistory(prev, nextRun));
      setSwarmRun((prev) => (prev === null || prev.swarmRunId === nextRun.swarmRunId ? nextRun : prev));
    };
    const authResult = await loadAuthoritativeDagRetryContext({
      client,
      workspaceId: targetWorkspace.workspaceId,
      swarmRunId: parsedRunId,
      knownProfiles: profilesRef.current,
      refreshProfiles: () => refreshProfiles(),
      mapInspection: (insp, msgs, profs) =>
        applySwarmConsoleMeta(
          mapSwarmInspection(insp, msgs, profs, null),
          consoleItemMetaByKeyRef.current.get(`swarm:${insp.run.swarmRunId}`),
        ),
    });
    if (authResult.kind === 'error') {
      if (authResult.swarmRun !== undefined) {
        syncSwarmState(authResult.swarmRun);
      }
      setGateError(authResult.message);
      return;
    }

    const authoritativeSwarm = authResult.swarmRun;
    syncSwarmState(authoritativeSwarm);

    const priorWaveContext = await fetchAndBuildPriorWaveContextForRetry({
      client,
      workspaceId: targetWorkspace.workspaceId,
      authoritativeSwarm,
      effectiveDagState,
      projectedWaveDag,
      streamSnapshot,
      waveIndex,
      seedCompletedBuffer: (seed) => {
        streamStore.seedCompletedBuffer(seed);
      },
    });

    const planResult = buildDagRetryLaunchPlan({
      targetRunId,
      authoritativeSwarm,
      slots: authResult.slots,
      boardPrompt: authResult.boardPrompt,
      existingSwarmMeta: consoleItemMetaByKeyRef.current.get(`swarm:${targetRunId}`),
      existingExecMeta: consoleItemMetaByKeyRef.current.get(`thread:exec-${targetRunId}`),
      discussionSessions,
      activeThreadParentId: activeThreadSummary?.parentThreadId,
      activeDraftParentId: activeDraftTurn?.parentThreadId,
      activeDraftPrompt: activeDraftTurn?.promptText,
      activeThreadPrompt: resolvedActiveThread?.promptText,
      activeThreadTitle: activeThreadSummary?.title,
      activeThreadFavorite: activeThreadSummary?.favorite,
      defaultExcludedModelIds: dagExcludedModelIds,
      defaultApprovalMode: approvalMode,
    });
    if (planResult.kind === 'error') {
      setGateError(planResult.message);
      return;
    }

    clearDagPause();
    void handleSubmitChatTurn(
      planResult.prompt,
      { kind: 'native', mode: 'dag', count: planResult.count },
      {
        modelMode: 'mixed',
        excludedModelIds: planResult.excludedModelIds,
        agentSlots: mergeDagSlotSubagentPreferences(authResult.slots, dagAgentSlots),
        selection: planResult.selection,
        approvalMode: planResult.approvalMode,
        preferredTitle: planResult.preferredTitle,
        targetWorkspace,
        inheritedFavorite: planResult.inheritedFavorite,
        ...(planResult.parentThreadId !== undefined ? { parentThreadId: planResult.parentThreadId } : {}),
        ...(planResult.planId !== undefined ? { planId: planResult.planId } : {}),
        replacesSwarmRunId: targetRunId,
        forceNewThread: true,
        openStudio: true,
        startFromWaveIndex: waveIndex, autonomousCoordinator: planResult.autonomousCoordinator,
        ...(priorWaveContext.length > 0 ? { priorWaveContext } : {}),
      },
    );
  };

  const mergedComposerSkills: readonly WorkspaceSkillView[] = useMemo(() => {
    const byId = new Map<string, WorkspaceSkillView>();
    for (const sk of skills) {
      byId.set(sk.id, sk);
    }
    for (const sk of skillPackagesMeta?.codexSkills ?? []) {
      if (!byId.has(sk.id)) {
        byId.set(sk.id, {
          id: sk.id,
          name: sk.name,
          description: sk.description,
          scope: 'global',
          relativePath: sk.sourcePath,
        });
      }
    }
    for (const sk of skillPackagesMeta?.antigravitySkills ?? []) {
      if (!byId.has(sk.id)) {
        byId.set(sk.id, {
          id: sk.id,
          name: sk.name,
          description: sk.description,
          scope: 'global',
          relativePath: sk.sourcePath,
        });
      }
    }
    return Array.from(byId.values());
  }, [skills, skillPackagesMeta]);

  const modelAvailability = useMemo(
    () => buildModelAvailabilityMap(BENCHMARK_MODELS, quotaUsage.data, cliSettings, uiLocale),
    [quotaUsage.data, cliSettings, uiLocale],
  );

  const rightPaneFooterMeta = useMemo(
    () => ({
      forgeDagRevision: dagState.kind === 'found' ? dagState.dagRevision : null,
      governanceRevision,
      sseEpoch: realtimeState.lastCursor?.epoch ?? null,
      sseSequence: realtimeState.lastCursor?.sequence ?? null,
    }),
    [dagState, governanceRevision, realtimeState.lastCursor?.epoch, realtimeState.lastCursor?.sequence],
  );

  const stableHandlersRef = useRef({
    onNavigateBack: handleNavigateBack,
    onNavigateForward: handleNavigateForward,
    onNewChat: handleNewChat,
    onStartWorkspaceChat: handleStartWorkspaceChat,
    onDeleteProjects: handleDeleteProjects,
    onSelectThread: handleSelectThread,
    onToggleFavoriteThread: handleToggleFavoriteThread,
    onRenameThread: handleRenameThread,
    onDeleteThread: handleDeleteThread,
    onSubmitPrompt: handleSubmitPrompt,
    onRunSlashAction: handleRunSlashAction,
    onCreateProject: handleCreateProject,
    onDiscussionSessionChange: handleDiscussionSessionChange,
    onSelectDiscussionSessionById: handleSelectDiscussionSessionById,
    onCreateDiscussionCompaction: handleCreateDiscussionCompaction,
    onOpenPersonaSettings: handleOpenPersonaSettings,
    onLaunchPlannedExecution: handleLaunchPlannedExecution,
    onSelectWorkspaceById: (wsId: string): void => {
      const parsedId = parseWorkspaceId(wsId);
      setActiveWorkspaceId(parsedId);
      if (
        (centerView === 'organization' || centerView === 'profiles') &&
        props.skipInitialFetch !== true &&
        gatewayHealth === 'online'
      ) {
        void refreshGovernance(parsedId);
      }
      const found = workspaces.find((w) => w.workspaceId === parsedId);
      if (found !== undefined && gatewayHealth === 'online') {
        void refreshSkills(parsedId);
        void loadWorkspaceDetail(found, profiles);
      }
    },
    onRefreshDiscussionAvailability: (): void => {
      quotaUsage.refresh(true);
      void refreshCliSettings();
    },
    onOpenHealthPanel: (): void => {
      setCenterView('settings');
      setWorkspacePaneOpen(false);
      void bootstrapGateway();
    },
  });

  useEffect(() => {
    stableHandlersRef.current = {
      onNavigateBack: handleNavigateBack,
      onNavigateForward: handleNavigateForward,
      onNewChat: handleNewChat,
      onStartWorkspaceChat: handleStartWorkspaceChat,
      onDeleteProjects: handleDeleteProjects,
      onSelectThread: handleSelectThread,
      onToggleFavoriteThread: handleToggleFavoriteThread,
      onRenameThread: handleRenameThread,
      onDeleteThread: handleDeleteThread,
      onSubmitPrompt: handleSubmitPrompt,
      onRunSlashAction: handleRunSlashAction,
      onCreateProject: handleCreateProject,
      onDiscussionSessionChange: handleDiscussionSessionChange,
      onSelectDiscussionSessionById: handleSelectDiscussionSessionById,
      onCreateDiscussionCompaction: handleCreateDiscussionCompaction,
      onOpenPersonaSettings: handleOpenPersonaSettings,
      onLaunchPlannedExecution: handleLaunchPlannedExecution,
      onSelectWorkspaceById: (wsId: string): void => {
        const parsedId = parseWorkspaceId(wsId);
        setActiveWorkspaceId(parsedId);
        if (
          (centerView === 'organization' || centerView === 'profiles') &&
          props.skipInitialFetch !== true &&
          gatewayHealth === 'online'
        ) {
          void refreshGovernance(parsedId);
        }
        const found = workspaces.find((w) => w.workspaceId === parsedId);
        if (found !== undefined && gatewayHealth === 'online') {
          void refreshSkills(parsedId);
          void loadWorkspaceDetail(found, profiles);
        }
      },
      onRefreshDiscussionAvailability: (): void => {
        quotaUsage.refresh(true);
        void refreshCliSettings();
      },
      onOpenHealthPanel: (): void => {
        setCenterView('settings');
        setWorkspacePaneOpen(false);
        void bootstrapGateway();
      },
    };
  });

  const handleToggleSidebar = useCallback((): void => {
    setSidebarOpen((prev) => !prev);
  }, [setSidebarOpen]);
  const sidebarChrome = scheduledSidebarChrome(centerView, sidebarOpen, handleToggleSidebar);

  const handleOpenHealthPanel = useCallback((): void => {
    stableHandlersRef.current.onOpenHealthPanel();
  }, []);

  const handleOpenCreateProject = useCallback((): void => {
    setCreateProjectError(null);
    setCreateProjectOpen(true);
  }, [setCreateProjectError, setCreateProjectOpen]);

  const handleCloseCreateProject = useCallback((): void => {
    setCreateProjectError(null);
    setCreateProjectOpen(false);
  }, [setCreateProjectError, setCreateProjectOpen]);

  const handleToggleWorkspaceExpand = useCallback((wsId: string): void => {
    setExpandedWorkspaceIds((prev) =>
      prev.includes(wsId) ? prev.filter((id) => id !== wsId) : [...prev, wsId],
    );
  }, [setExpandedWorkspaceIds]);

  const handleSelectWorkspaceStable = useCallback((wsId: string): void => {
    stableHandlersRef.current.onSelectWorkspaceById(wsId);
  }, []);

  const handleNavigateBackStable = useCallback((): void => {
    stableHandlersRef.current.onNavigateBack();
  }, []);

  const handleNavigateForwardStable = useCallback((): void => {
    stableHandlersRef.current.onNavigateForward();
  }, []);

  const handleNewChatStable = useCallback((): void => {
    stableHandlersRef.current.onNewChat();
  }, []);

  const handleStartWorkspaceChatStable = useCallback((wsId: string): void => {
    stableHandlersRef.current.onStartWorkspaceChat(wsId);
  }, []);

  const handleDeleteProjectsStable = useCallback(
    async (ids: readonly string[]): Promise<void> => {
      await stableHandlersRef.current.onDeleteProjects(ids);
    },
    [],
  );

  const handleSelectThreadStable = useCallback((thread: ThreadSummary): void => {
    stableHandlersRef.current.onSelectThread(thread);
  }, []);

  const handleToggleFavoriteThreadStable = useCallback((thread: ThreadSummary): void => {
    stableHandlersRef.current.onToggleFavoriteThread(thread);
  }, []);

  const handleRenameThreadStable = useCallback((thread: ThreadSummary, newTitle: string): void => {
    stableHandlersRef.current.onRenameThread(thread, newTitle);
  }, []);

  const handleDeleteThreadStable = useCallback((thread: ThreadSummary): void => {
    stableHandlersRef.current.onDeleteThread(thread);
  }, []);

  const handlePickStarterPrompt = useCallback((prompt: string): void => {
    composerBridgeRef.current?.setText(prompt);
  }, []);

  const handleSubmitPromptStable = useCallback(
    async (draft: string, meta?: ComposerSubmitMeta): Promise<void> => {
      await stableHandlersRef.current.onSubmitPrompt(draft, meta);
    },
    [],
  );

  const handleUploadConsoleMediaStable = useMemo<ConsoleMediaUploader | undefined>(
    () =>
      typeof client.uploadConsoleMedia === 'function'
        ? (images, signal) => client.uploadConsoleMedia(images, signal)
        : undefined,
    [client],
  );

  const handleRunSlashActionStable = useCallback((actionId: string): void => {
    stableHandlersRef.current.onRunSlashAction(actionId);
  }, []);

  const handleDiscussionSessionChangeStable = useCallback((snapshot: DiscussionSessionSnapshot): void => {
    stableHandlersRef.current.onDiscussionSessionChange(snapshot);
  }, []);

  const handleOpenPersonaSettingsStable = useCallback((): void => {
    stableHandlersRef.current.onOpenPersonaSettings();
  }, []);

  const handleLaunchPlannedExecutionStable = useCallback(
    async (payload: DiscussionPlannedExecutionPayload): Promise<void> => {
      await stableHandlersRef.current.onLaunchPlannedExecution(payload);
    },
    [],
  );

  const handleRefreshDiscussionAvailability = useCallback((): void => {
    stableHandlersRef.current.onRefreshDiscussionAvailability();
  }, []);

  const handleAttachSkillStable = useCallback(
    (skillId: string): void => {
      setEquippedSkillIds((prev) => (prev.includes(skillId) ? prev : [...prev, skillId]));
    },
    [setEquippedSkillIds],
  );

  const handleRemoveSkillStable = useCallback(
    (skillId: string): void => {
      setEquippedSkillIds((prev) => prev.filter((id) => id !== skillId));
    },
    [setEquippedSkillIds],
  );

  const handleSelectProfileStable = useCallback((pid: string): void => {
    setSelectedProfileId(pid);
  }, [setSelectedProfileId]);

  const handleCycleApprovalModeStable = useCallback((): void => {
    setApprovalMode(nextCycledApprovalMode);
  }, [setApprovalMode]);

  const handleDelegateFullAccessStable = useCallback((): void => {
    setApprovalMode('full_access');
  }, [setApprovalMode]);

  const handleCloseWorkspacePaneStable = useCallback((): void => {
    setWorkspacePaneOpen(false);
  }, [setWorkspacePaneOpen]);

  const handleCloseDiscussionPaneStable = useCallback((): void => {
    setDiscussionPaneOpen(false);
  }, [setDiscussionPaneOpen]);

  const handleClearActiveDiscussionSessionStable = useCallback((): void => {
    selectedDiscussionIdRef.current = null;
    setActiveThreadId(null);
  }, []);

  const handleSelectDiscussionSessionByIdStable = useCallback(
    (sessionId: string, targetTurnSeq?: number): void => {
      stableHandlersRef.current.onSelectDiscussionSessionById(sessionId, targetTurnSeq);
    },
    [],
  );

  const handleCreateDiscussionCompactionStable = useCallback(
    async (sessionId: string, focusNote?: string | null): Promise<void> => {
      await stableHandlersRef.current.onCreateDiscussionCompaction(sessionId, focusNote);
    },
    [],
  );

  const handleOpenDiscussionCitationPreviewStable = useCallback(
    (params: {
      readonly targetLabel: string;
      readonly relativePath: string;
      readonly startLine: number | null;
      readonly endLine: number | null;
    }): void => {
      discussionRoomRef.current?.openCitationPreview?.(params);
    },
    [],
  );

  const handleScrollToDiscussionTurnSeqStable = useCallback((turnSeq: number): void => {
    discussionRoomRef.current?.scrollToTurnSeq?.(turnSeq);
  }, []);

  const handleTriggerDiscussionAdrDraftStable = useCallback((): void => {
    discussionRoomRef.current?.triggerAdrDraft?.();
  }, []);

  const handleOpenDiscussionSourcesSidebarStable = useCallback((): void => {
    setDiscussionPaneOpen(true);
    setDiscussionPaneTabRequest((prev) => ({
      tab: 'artifacts',
      nonce: (prev?.nonce ?? 0) + 1,
    }));
  }, [setDiscussionPaneOpen, setDiscussionPaneTabRequest]);

  const handleSelectDiffFileStable = useCallback((path: string): void => {
    setSelectedDiffFilePath(path);
  }, [setSelectedDiffFilePath]);

  const handlePickDirectoryStable = useCallback(async (): Promise<string | null> => {
    if (desktopBridge === undefined) {
      return null;
    }
    return desktopBridge.pickDirectory();
  }, [desktopBridge]);

  const handleSelectExistingProjectStable = useCallback((wsId: string): void => {
    const parsedId = parseWorkspaceId(wsId);
    setActiveWorkspaceId(parsedId);
    setExpandedWorkspaceIds((prev) => (prev.includes(wsId) ? prev : [...prev, wsId]));
    setCreateProjectError(null);
  }, [setActiveWorkspaceId, setExpandedWorkspaceIds, setCreateProjectError]);

  const handleSubmitCreateProjectStable = useCallback(
    async (input: { readonly displayName: string; readonly hostPath: string }): Promise<void> => {
      await stableHandlersRef.current.onCreateProject(input);
    },
    [],
  );

  const discussionChrome = resolveDiscussionChromeState({
    centerView,
    hasActiveDiscussionSession: activeDiscussionSession !== null,
    discussionPaneOpen,
    workspacePaneOpen,
    activeDiscussionCompactionCount,
  });
  const handleToggleHeaderWorkspacePane = (): void => {
    if (centerView === 'discussion') {
      setDiscussionPaneOpen((prev) => !prev);
      return;
    }
    setWorkspacePaneOpen((prev) => !prev);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[var(--background)] text-[var(--foreground)]">
      <LeftIconRail
        activeView={centerView}
        sidebarOpen={sidebarChrome.sidebarOpen}
        gatewayHealth={gatewayHealth}
        gatewayUrl={resolvedGatewayUrl}
        quotaUsage={quotaUsage}
        onToggleSidebar={sidebarChrome.onToggleSidebar}
        onSelectView={handleSelectRailView}
        onOpenHealthPanel={handleOpenHealthPanel}
      />

      <ProjectSidebar
        open={sidebarChrome.sidebarOpen}
        discussionMode={centerView === 'discussion'}
        projects={projectViews}
        expandedWorkspaceIds={expandedWorkspaceIds}
        activeWorkspaceId={activeWorkspaceId}
        activeThreadId={activeThreadId}
        recentThreads={recentThreads}
        gatewayHealth={gatewayHealth}
        gatewayUrl={resolvedGatewayUrl}
        canNavigateBack={viewHistoryIndex > 0}
        canNavigateForward={viewHistoryIndex < viewHistory.length - 1}
        onNavigateBack={handleNavigateBackStable}
        onNavigateForward={handleNavigateForwardStable}
        onNewChat={handleNewChatStable}
        onStartWorkspaceChat={handleStartWorkspaceChatStable}
        onOpenCreateProject={handleOpenCreateProject}
        onToggleWorkspaceExpand={handleToggleWorkspaceExpand}
        onSelectWorkspace={handleSelectWorkspaceStable}
        onDeleteProjects={handleDeleteProjectsStable}
        onSelectThread={handleSelectThreadStable}
        onToggleFavoriteThread={handleToggleFavoriteThreadStable}
        onRenameThread={handleRenameThreadStable}
        onDeleteThread={handleDeleteThreadStable}
        onSelectNotificationSession={handleSelectDiscussionSessionByIdStable}
      />

      <main className="flex-1 min-w-0 flex flex-col justify-between bg-[var(--background)]">
        <div className="flex-1 flex flex-col min-h-0">
          <ThreadHeader
            title={
              dagStudioOpen
                ? t('header.dagStudioTitle', { title: headerTitle })
                : swarmStudioOpen
                  ? t('header.swarmStudioTitle', { title: headerTitle })
                  : headerTitle
            }
            sidebarOpen={sidebarChrome.sidebarOpen}
            workspacePaneOpen={discussionChrome.workspacePaneOpen}
            dagStudioOpen={dagStudioOpen}
            swarmStudioOpen={swarmStudioOpen}
            workspaceToggleLabel={discussionChrome.workspaceToggleLabel}
            workspaceBadgeCount={discussionChrome.workspaceBadgeCount}
              onToggleSidebar={sidebarChrome.onToggleSidebar}
            onSelectNotificationSession={handleSelectDiscussionSessionByIdStable}
            onToggleDagStudio={
              headerStudioToggles.showDagToggle
                ? () => {
                    const nextOpen = !dagStudioOpen;
                    setSwarmStudioOpen(false);
                    setDagStudioOpen(nextOpen);
                    if (nextOpen) {
                      setExecutionMode('dag');
                      setWorkspacePaneOpen(false);
                      if (activeWorkspace !== null && gatewayHealth === 'online') {
                        const targetGoalId = dagState.kind === 'found' ? dagState.goalId : null;
                        if (!activeWorkspace.isLocalDraft) {
                          void loadForgeDagForWorkspace(activeWorkspace, targetGoalId);
                        } else {
                          void ensureWorkspaceScopeReady(activeWorkspace, undefined, client, {
                            swallowErrors: true,
                          }).then((ready) => {
                            if (ready !== null && !ready.isLocalDraft) {
                              void loadForgeDagForWorkspace(ready, targetGoalId);
                            }
                          });
                        }
                      }
                    }
                  }
                : undefined
            }
            onToggleSwarmStudio={
              headerStudioToggles.showSwarmToggle
                ? () => {
                    const nextOpen = !swarmStudioOpen;
                    setDagStudioOpen(false);
                    setSwarmStudioOpen(nextOpen);
                    if (nextOpen) {
                      setExecutionMode('swarm');
                      setWorkspacePaneOpen(false);
                    }
                  }
                : undefined
            }
            onToggleWorkspacePane={discussionChrome.hideWorkspaceToggle ? undefined : handleToggleHeaderWorkspacePane}
          />

          <GatewayBanner
            gatewayUrl={resolvedGatewayUrl}
            gatewayOfflineMessage={gatewayOfflineMessage}
            isRetryingGateway={isRetryingGateway}
            onRetryGateway={() => {
              void bootstrapGateway();
            }}
            resyncBanner={resyncBanner}
            isResyncing={realtimeState.status === 'connecting'}
            onTriggerResync={() => {
              void realtimeStore.triggerCanonicalResync();
            }}
          />

          {centerView === 'skills' ? (
            <SkillsDirectoryView
              skills={skills}
              equippedSkillIds={equippedSkillIds}
              skillPackages={skillPackagesMeta !== null ? skillPackages : undefined}
              skillPackagesMeta={skillPackagesMeta}
              mcpConnections={mcpConnections}
              isLoading={skillsLoading}
              gatewayOnline={gatewayHealth === 'online'}
              gatewayUrl={resolvedGatewayUrl}
              truncated={skillsTruncated}
              errorMessage={skillsError}
              onToggleEquipSkill={handleToggleEquipSkill}
              onApplySkillPackage={(pkg: SkillPackageItem) => {
                setEquippedSkillIds((prev) => {
                  const merged = new Set([...prev, ...pkg.skillIds]);
                  return Array.from(merged);
                });
              }}
              onUpsertSkillPackage={async (req: UpsertSkillPackageRequest) => {
                const res = await client.upsertSkillPackage(req);
                setSkillPackages(res.packages);
                setSkillPackagesMeta(res);
              }}
              onDeleteSkillPackage={async (packageId: string) => {
                const res = await client.deleteSkillPackage(packageId);
                setSkillPackages(res.packages);
                setSkillPackagesMeta(res);
              }}
              onUpsertMcpConnection={async (req: UpsertMcpConnectionRequest) => {
                const res = await client.upsertMcpConnection(req);
                setMcpConnections(res);
              }}
              onRefreshSkills={() => {
                void refreshSkills(activeWorkspaceId);
                void refreshConsoleHub();
              }}
            />
          ) : null}

          {centerView === 'profiles' ? (
            <AgentProfilesView
              profiles={profiles}
              selectedProfileId={selectedProfileId}
              isLoading={profilesLoading}
              gatewayOnline={gatewayHealth === 'online'}
              gatewayUrl={resolvedGatewayUrl}
              errorMessage={profilesError}
              onSelectProfile={(pid) => {
                setSelectedProfileId(pid);
              }}
              onRefreshProfiles={() => {
                void refreshProfiles();
              }}
              onCreateProfile={handleCreateProfile}
              onRetireProfile={handleRetireProfile}
              onRetireProfiles={handleRetireProfiles}
              onRecoverBrokerOwner={handleRecoverBrokerOwner}
              governance={governance}
              onCreateTeam={handleCreateTeam}
              onDeleteTeam={handleDeleteTeam}
            />
          ) : null}

          {centerView === 'organization' ? (
            <OrganizationModeView
              client={client}
              realtimeStore={realtimeStore}
              workspaceName={activeWorkspace?.displayName ?? ''}
              workspaceId={activeWorkspace?.workspaceId ?? null}
              governance={governance}
              loading={governanceLoading}
              error={governanceError}
              profiles={profiles}
              onRefresh={() => {
                void refreshGovernance(activeWorkspaceId);
              }}
              onCreateTeam={handleCreateTeam}
              onDeleteTeam={handleDeleteTeam}
              onStartElection={handleStartElection}
              onCastElectionVote={handleCastElectionVote}
              onAutoSimulate={handleAutoSimulateElection}
              onCreateProposal={handleCreateProposal}
              onCastProposalVote={handleCastProposalVote}
              workspaces={workspaces.map((ws) => ({
                workspaceId: ws.workspaceId,
                displayName: ws.displayName,
                locator: ws.locator,
                isLocalDraft: ws.isLocalDraft,
              }))}
              excludedModelIds={excludedModelIds}
              onChangeExcludedModelIds={setExcludedModelIds}
              permissionLevel={
                approvalMode === 'full_access'
                  ? 'full-access'
                  : approvalMode === 'ask_for_approval'
                    ? 'read-only'
                    : 'workspace-write'
              }
              onChangePermissionLevel={(nextLevel) => {
                setApprovalMode(
                  nextLevel === 'full-access'
                    ? 'full_access'
                    : nextLevel === 'read-only'
                      ? 'ask_for_approval'
                      : 'approve_for_me',
                );
              }}
              executionMode={executionMode === 'dag' ? 'dag' : 'swarm'}
              nativePickerAvailable={desktopBridge !== undefined}
              onSelectWorkspace={(wsId) => {
                const parsedId = parseWorkspaceId(wsId);
                setActiveWorkspaceId(parsedId);
                if (props.skipInitialFetch !== true && gatewayHealth === 'online') {
                  void refreshGovernance(parsedId);
                }
              }}
              onPickDirectory={async () => {
                if (desktopBridge === undefined) {
                  return null;
                }
                return desktopBridge.pickDirectory();
              }}
              onCreateProject={handleCreateProject}
              onLaunchMission={(payload) => {
                setExcludedModelIds(payload.excludedModelIds);
                setExecutionMode(payload.executionMode);
                if (payload.executionMode === 'dag') {
                  setDagAgentCount(payload.agentCount);
                  setDagExcludedModelIds(payload.excludedModelIds);
                } else {
                  setSwarmAgentCount(payload.agentCount);
                  setSwarmExcludedModelIds(payload.excludedModelIds);
                }
                const setSlots = payload.executionMode === 'dag' ? setDagAgentSlots : setSwarmAgentSlots;
                setSlots(
                  payload.agentSlots.map((slot) => ({
                    slotIndex: slot.slotIndex,
                    rosterName: slot.rosterName,
                    role: slot.role,
                    provider: slot.provider,
                    modelId: slot.modelId,
                    effect: slot.effect,
                    ...(slot.selectionMode !== undefined
                      ? { selectionMode: slot.selectionMode }
                      : {}),
                    ...(slot.selectionReason !== undefined
                      ? { selectionReason: slot.selectionReason }
                      : {}),
                    objective: slot.objective,
                  })),
                );
              }}
            />
          ) : null}

          <DiscussionRoom
            active={centerView === 'discussion'}
            activeWorkspaceId={activeWorkspace?.workspaceId ?? null}
            activeWorkspaceName={activeWorkspace?.displayName ?? null}
            activeWorkspacePath={resolveWorkspaceHostPath(activeWorkspace)}
            newSessionNonce={discussionSessionNonce}
            controllerRef={discussionRoomRef}
            onSessionChange={handleDiscussionSessionChangeStable}
            onClearActiveSession={handleClearActiveDiscussionSessionStable}
            skills={mergedComposerSkills}
            skillPackages={skillPackages}
            profiles={profiles}
            discussionPersonas={discussionPersonas}
            moderatorSystemPrompts={moderatorPrompts.prompts}
            onUpsertPersona={handleUpsertDiscussionPersona}
            onDeletePersona={handleDeleteDiscussionPersona}
            onOpenPersonaSettings={handleOpenPersonaSettingsStable}
            onOpenSourcesSidebar={handleOpenDiscussionSourcesSidebarStable}
            handoffDefaults={discussionHandoffDefaults}
            planExecutionStatusIndex={planExecutionStatusIndex}
            onLaunchPlannedExecution={handleLaunchPlannedExecutionStable}
            quotaUsage={quotaUsage}
            cliSettings={cliSettings}
            modelAvailability={modelAvailability}
            onRefreshAvailability={
              gatewayHealth === 'online' ? handleRefreshDiscussionAvailability : undefined
            }
            discussionClient={discussionRoomClient}
            focusTurnSeq={
              focusDiscussionTurn !== null && focusDiscussionTurn.sessionId === activeThreadId
                ? focusDiscussionTurn.turnSeq
                : null
            }
            focusTurnNonce={focusDiscussionTurn?.nonce ?? 0}
            allSessions={discussionSessions}
            compactionBusy={discussionCompactionBusy}
            externalRightTabRequest={discussionPaneTabRequest}
            onSelectSession={handleSelectDiscussionSessionByIdStable}
            onCreateCompaction={handleCreateDiscussionCompactionStable}
            onOpenCitationPreview={handleOpenDiscussionCitationPreviewStable}
          />

          {centerView === 'scheduled' ? (
            <ScheduledView
              gatewayOnline={gatewayHealth === 'online'}
              activeWorkspaceId={activeWorkspace?.workspaceId ?? null}
              activeWorkspaceName={activeWorkspace?.displayName ?? ''}
              activeWorkspacePath={resolveWorkspaceHostPath(activeWorkspace)}
              activeWorkspaceScope={scheduledWorkspaceScope(activeWorkspace)}
              schedules={schedules}
              skillPackages={skillPackages}
              defaultSelection={composerSelection}
              defaultChatApprovalMode={approvalMode}
              defaultSwarmApprovalMode={approvalMode}
              defaultSwarmCount={swarmAgentCount}
              defaultSwarmSlots={swarmAgentSlots}
              excludedModelIds={swarmExcludedModelIds}
              onRefreshSchedules={async () => { setSchedules((await client.fetchSchedules()).schedules); }}
              onCreateSchedule={async (req: CreateScheduleRequest) => { setSchedules((await client.createSchedule(req)).schedules); }}
              onToggleSchedule={async (scheduleId: string, enabled: boolean) => { setSchedules((await client.toggleSchedule(scheduleId, enabled)).schedules); }}
              onRunScheduleNow={async (scheduleId: string, requestId: string) => { setSchedules((await client.runScheduleNow(scheduleId, requestId)).schedules); }}
              onDeleteSchedule={async (scheduleId: string) => { setSchedules((await client.deleteSchedule(scheduleId)).schedules); }}
              onOpenOccurrence={(job, occurrence) => openScheduledOccurrence(job, occurrence, {
                client,
                refreshDiscussionSessions,
                onDraftLoaded: (draft) => setDraftThreads((prev) => [...prev.filter((item) => item.threadId !== draft.threadId), draft]),
                onSelectThread: handleSelectThread,
              })}
            />
          ) : null}

          {centerView === 'settings' ? (
            <SettingsView
              quotaUsage={quotaUsage}
              gatewayHealth={gatewayHealth}
              gatewayUrl={resolvedGatewayUrl}
              daemonLogs={daemonLogs}
              isLoadingLogs={daemonLogsLoading}
              logsError={daemonLogsError}
              onRefreshLogs={() => {
                void refreshDaemonLogs();
              }}
              onRetryGateway={() => {
                void bootstrapGateway();
              }}
              broker={broker}
              brokerBusy={brokerBusy}
              brokerError={brokerError}
              onProbeBroker={handleProbeBroker}
              onRecoverBrokerOwner={handleRecoverBrokerOwner}
              onSaveBroker={handleSaveBroker}
              oauthMcpStatus={oauthMcpStatus}
              oauthMcpError={oauthMcpError}
              onRefreshOAuthMcpStatus={() => refreshOAuthMcpStatus()}
              runtimeSettings={runtimeSettingsState.settings}
              runtimeSettingsBusy={runtimeSettingsState.busy}
              runtimeSettingsError={runtimeSettingsState.error}
              onRefreshRuntimeSettings={() => runtimeSettingsState.refresh()}
              onSaveRuntimeSettings={runtimeSettingsState.save}
              onPickDirectory={runtimeSettingsState.pickDirectory}
              cliSettings={cliSettings}
              cliBusy={cliBusy}
              cliError={cliError}
              onRefreshCli={() => {
                void refreshCliSettings();
              }}
              onSaveCliPath={handleSaveCliPath}
              initialSection={settingsInitialSection}
              sectionNonce={settingsSectionNonce}
              profiles={profiles}
              discussionPersonas={discussionPersonas}
              moderatorSystemPrompts={moderatorPrompts.prompts}
              availableSkills={mergedComposerSkills}
              skillPackages={skillPackages}
              onUpsertDiscussionPersona={handleUpsertDiscussionPersona}
              onDeleteDiscussionPersona={handleDeleteDiscussionPersona}
              onUpsertModeratorSystemPrompt={moderatorPrompts.upsert}
              onDeleteModeratorSystemPrompt={moderatorPrompts.remove}
              onRefreshModeratorSystemPrompts={() => { void moderatorPrompts.refresh(); }}
              onRefreshDiscussionPersonas={() => {
                void refreshDiscussionPersonas();
                void refreshConsoleHub();
              }}
            />
          ) : null}

          {dagStudioOpen && (centerView === 'empty' || centerView === 'thread') ? (
            <DagStudioCanvasView
              dagState={effectiveDagState}
              dagHistory={effectiveDagHistory}
              activeDagRunId={effectiveActiveDagRunId}
              selectedNodeId={selectedNodeId}
              dagProgress={effectiveDagProgress}
              dagProgressLoading={dagProgressLoading}
              dagProgressError={dagProgressError}
              gateError={gateError}
              linkedSwarm={resolveLinkedSwarmForDagStudio({ projectedWaveDag, activeDagRunId: effectiveActiveDagRunId, swarmRun, swarmHistory })}
              onRefreshDagProgress={() => {
                if (activeWorkspace !== null && gatewayHealth === 'online') {
                  if (projectedWaveDag !== null && !activeWorkspace.isLocalDraft) {
                    void refreshSwarmRunForDagThread(
                      activeWorkspace,
                      projectedWaveDag.swarmRunId,
                      true,
                    );
                  }
                  const targetGoalId = dagState.kind === 'found' ? dagState.goalId : null;
                  if (!activeWorkspace.isLocalDraft) {
                    void loadForgeDagForWorkspace(activeWorkspace, targetGoalId);
                  } else {
                    void ensureWorkspaceScopeReady(activeWorkspace, undefined, client, {
                      swallowErrors: true,
                    }).then((ready) => {
                      if (ready !== null && !ready.isLocalDraft) {
                        void loadForgeDagForWorkspace(ready, targetGoalId);
                      }
                    });
                  }
                }
              }}
              stream={studioNodeStream}
              dagAgentCount={dagAgentCount}
              onChangeDagAgentCount={setDagAgentCount}
              modelMode={{ value: dagModelMode, onChange: setDagModelMode }}
              excludedModelIds={dagExcludedModelIds}
              onChangeExcludedModelIds={setDagExcludedModelIds}
              agentSlots={dagAgentSlots}
              onChangeAgentSlots={setDagAgentSlots}
              onToggleNodeSubagents={(nodeId) => {
                setDagAgentSlots((prev) =>
                  toggleDagNodeSubagentsInSlots({
                    slots: prev,
                    nodes: extractDagStateNodes(effectiveDagState),
                    nodeId,
                  }),
                );
              }}
              onSelectDagRun={handleOpenDagStudioForGoal}
              onSelectNode={handleSelectDagNode}
              isProjectedWaveRun={projectedWaveDag !== null}
              isDispatchingWave={isSubmittingPrompt}
              isPaused={isDagRunPaused}
              onPauseDagRun={handlePauseDagRun}
              onRetryFromStage={handleRetryFromStage}
              mutationsLocked={realtimeState.mutationsLocked}
              isConverging={isConverging}
              isSettling={isSettling}
              onConvergeCandidate={handleConvergeCandidate}
              onForgeSettle={handleForgeSettle}
              onShutdownDagRun={
                projectedWaveDag !== null
                  ? async (dagOrRunId) => {
                      const runId = dagOrRunId.startsWith('swarm-dag-')
                        ? dagOrRunId.slice('swarm-dag-'.length)
                        : dagOrRunId;
                      setPausedRunIds((prev) => prev.filter((id) => id !== runId));
                      const outcome = await handleShutdownSwarmRun(runId);
                      if (outcome.kind !== 'confirmed_aborted') {
                        throw new Error(outcome.message);
                      }
                    }
                  : undefined
              }
              onDeleteDagRun={handleDeleteDagRun}
              approvalMode={resolveRunApprovalMode(activeDagSwarmRunId, approvalMode)}
              onChangeApprovalMode={(next) => {
                setApprovalMode(next);
                saveRunApprovalMode(activeDagSwarmRunId, next);
              }}
              onBackToConversation={() => {
                setDagStudioOpen(false);
              }}
            />
          ) : null}

          {swarmStudioOpen &&
          !dagStudioOpen &&
          (centerView === 'empty' || centerView === 'thread') ? (
            <SwarmStudioCanvasView
              swarm={nativeSwarmRun}
              swarmHistory={nativeSwarmHistory}
              profiles={profiles}
              mutationsLocked={realtimeState.mutationsLocked}
              isPaused={isSwarmRunPaused}
              isLocallyDriving={isSubmittingPrompt}
              selectedMemberName={
                nativeSwarmRun?.members.find((m) => m.memberId === selectedSwarmMemberId)
                  ?.rosterName ?? null
              }
              memberStream={swarmMemberStream}
              swarmAgentCount={swarmAgentCount}
              onChangeSwarmAgentCount={setSwarmAgentCount}
              modelMode={{ value: swarmModelMode, onChange: setSwarmModelMode }}
              excludedModelIds={swarmExcludedModelIds}
              onChangeExcludedModelIds={setSwarmExcludedModelIds}
              agentSlots={swarmAgentSlots}
              onChangeAgentSlots={setSwarmAgentSlots}
              onSelectSwarmRun={handleSelectSwarmRun}
              onSelectMember={handleSelectMemberSnapshot}
              onSwitchMemberModel={handleSwitchMemberModel}
              onPostBoardMessage={handlePostBoardMessage}
              onPauseSwarmRun={handlePauseSwarmRun}
              onResumeSwarmRun={handleResumeSwarmRun}
              onRefreshSwarmRun={() => {
                if (nativeSwarmRun !== null && activeWorkspace !== null && !activeWorkspace.isLocalDraft) {
                  void refreshSwarmRunForDagThread(activeWorkspace, nativeSwarmRun.swarmRunId, false, true);
                }
              }}
              onShutdownSwarmRun={async (runId) => {
                setPausedRunIds((prev) => prev.filter((id) => id !== runId));
                return handleShutdownSwarmRun(runId);
              }}
              onDeleteSwarmRun={handleDeleteSwarmRun}
              approvalMode={resolveRunApprovalMode(nativeSwarmRun?.swarmRunId, approvalMode)}
              onChangeApprovalMode={(next) => {
                setApprovalMode(next);
                saveRunApprovalMode(nativeSwarmRun?.swarmRunId, next);
              }}
              onBackToConversation={() => {
                setSwarmStudioOpen(false);
              }}
            />
          ) : null}

          {!dagStudioOpen &&
          !swarmStudioOpen &&
          (centerView === 'empty' ||
            (centerView === 'thread' && resolvedActiveThread === null)) ? (
            <EmptyStarterCanvas
              activeWorkspaceName={activeWorkspace?.displayName ?? null}
              onPickStarterPrompt={handlePickStarterPrompt}
            />
          ) : null}

          {!dagStudioOpen &&
          !swarmStudioOpen &&
          centerView === 'thread' &&
          resolvedActiveThread !== null ? (
            <motion.div
              key={`thread-stage-${resolvedActiveThread.threadId}`}
              initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.992 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="flex min-h-0 flex-1 flex-col"
            >
              <ActiveThreadStream
                thread={resolvedActiveThread}
                onOpenFileDiff={handleOpenFileDiff}
                onOpenDagTab={handleOpenDagTab}
                onOpenSwarmTab={handleOpenSwarmTab}
                onOpenDagStudioForRun={handleOpenDagStudioForGoal}
                onOpenSwarmStudioForRun={handleOpenSwarmStudioForRun}
                onShutdownDagRun={(runId) => {
                  void handleShutdownSwarmRun(runId);
                }}
                onShutdownSwarmRun={(runId) => {
                  void handleShutdownSwarmRun(runId);
                }}
              />
            </motion.div>
          ) : null}
        </div>

        {!dagStudioOpen && !swarmStudioOpen && (centerView === 'empty' || centerView === 'thread') ? (
          <IsolatedFloatingComposer
            controllerRef={composerBridgeRef}
            activeWorkspaceName={activeWorkspace?.displayName ?? null}
            branchName="main"
            modelAvailability={modelAvailability}
            worktreeIsolated={worktreeIsolated}
            approvalMode={approvalMode}
            executionMode={executionMode}
            dagAgentCount={dagAgentCount}
            swarmAgentCount={swarmAgentCount}
            swarmAuthority={swarmAuthority}
            onSwarmAuthorityChange={setSwarmAuthority}
            dagTarget={dagTarget}
            onDagTargetChange={setDagTarget}
            modelMode={executionMode === 'dag' ? { value: dagModelMode, onChange: setDagModelMode }
              : executionMode === 'swarm' ? { value: swarmModelMode, onChange: setSwarmModelMode } : undefined}
            excludedModelIds={executionMode === 'dag' ? dagExcludedModelIds
              : executionMode === 'swarm' ? swarmExcludedModelIds : excludedModelIds}
            onChangeExcludedModelIds={executionMode === 'dag' ? setDagExcludedModelIds
              : executionMode === 'swarm' ? setSwarmExcludedModelIds : setExcludedModelIds}
            agentSlots={executionMode === 'dag' ? dagAgentSlots : executionMode === 'swarm' ? swarmAgentSlots : undefined}
            onChangeAgentSlots={executionMode === 'dag' ? setDagAgentSlots
              : executionMode === 'swarm' ? setSwarmAgentSlots : undefined}
            equippedSkillIds={equippedSkillIds}
            skills={mergedComposerSkills}
            skillPackages={skillPackages}
            profiles={profiles}
            selectedProfileId={selectedProfileId}
            isSubmitting={isSubmittingPrompt}
            mutationsLocked={realtimeState.mutationsLocked}
            onToggleWorktree={setWorktreeIsolated}
            onCycleApprovalMode={handleCycleApprovalModeStable}
            onDelegateFullAccess={handleDelegateFullAccessStable}
            onChangeExecutionMode={(mode) => {
              setExecutionMode(mode);
            }}
            onChangeDagAgentCount={setDagAgentCount}
            onChangeSwarmAgentCount={setSwarmAgentCount}
            onOpenDagStudio={() => {
              setCenterView('thread');
              setSwarmStudioOpen(false);
              setDagStudioOpen(true);
              setWorkspacePaneOpen(false);
            }}
            onOpenSwarmPane={() => {
              setCenterView('thread');
              setDagStudioOpen(false);
              setSwarmStudioOpen(true);
              setWorkspacePaneOpen(false);
            }}
            onSelectProfile={handleSelectProfileStable}
            onAttachSkill={handleAttachSkillStable}
            onRemoveSkill={handleRemoveSkillStable}
            onRunSlashAction={handleRunSlashActionStable}
            onUploadMedia={handleUploadConsoleMediaStable}
            onSubmitDraft={handleSubmitPromptStable}
            onSelectionChange={setComposerSelection}
          />
        ) : null}
      </main>

      <RightWorkspacePane
        open={workspacePaneOpen}
        activeTab={workspaceTab}
        dagState={effectiveDagState}
        dagHistory={effectiveDagHistory}
        activeDagRunId={effectiveActiveDagRunId}
        selectedNodeId={selectedNodeId}
        swarm={nativeSwarmRun}
        swarmHistory={nativeSwarmHistory}
        profiles={profiles}
        diffFiles={diffFiles}
        selectedDiffFilePath={selectedDiffFilePath}
        branchLabel={worktreeIsolated ? 'worktree/isolated' : 'main'}
        mutationsLocked={realtimeState.mutationsLocked}
        isConverging={isConverging}
        isSettling={isSettling}
        gateError={gateError}
        footerMeta={rightPaneFooterMeta}
        onClose={handleCloseWorkspacePaneStable}
        onSelectTab={setWorkspaceTab}
        onSelectDagNode={handleSelectDagNode}
        onSelectSwarmRun={handleSelectSwarmRun}
        onOpenSwarmStudioForRun={handleOpenSwarmStudioForRun}
        onOpenDagStudioForSwarm={handleOpenDagStudioForGoal}
        onOpenDagRun={handleOpenDagStudioForGoal}
        onToggleFavoriteDagRun={handleToggleFavoriteDagRun}
        onRenameDagRun={handleRenameDagRun}
        onDeleteDagRun={handleDeleteDagRun}
        onToggleFavoriteSwarmRun={handleToggleFavoriteSwarmRun}
        onRenameSwarmRun={handleRenameSwarmRun}
        onDeleteSwarmRun={handleDeleteSwarmRun}
        onSelectMemberSnapshot={handleSelectMemberSnapshot}
        onSwitchMemberModel={handleSwitchMemberModel}
        onPostBoardMessage={handlePostBoardMessage}
        onSelectDiffFile={handleSelectDiffFileStable}
        onConvergeCandidate={handleConvergeCandidate}
        onForgeSettle={handleForgeSettle}
      />

      <DiscussionRightPane
        open={discussionChrome.showOuterDiscussionPane}
        session={activeDiscussionSession}
        allSessions={discussionSessions}
        activeWorkspacePath={resolveWorkspaceHostPath(activeWorkspace)}
        compactionBusy={discussionCompactionBusy}
        externalTabRequest={discussionPaneTabRequest}
        onClose={handleCloseDiscussionPaneStable}
        onSelectSession={handleSelectDiscussionSessionByIdStable}
        onScrollToTurnSeq={handleScrollToDiscussionTurnSeqStable}
        onCreateCompaction={discussionRoomClient?.createCompaction !== undefined ? handleCreateDiscussionCompactionStable : undefined}
        onRequestAdrDraft={discussionRoomClient?.createAdrDraft !== undefined ? handleTriggerDiscussionAdrDraftStable : undefined}
        onVerifyCitations={discussionRoomClient?.verifyCitations}
        onOpenCitationPreview={discussionRoomClient?.readSourceSnippet !== undefined ? handleOpenDiscussionCitationPreviewStable : undefined}
      />

      <CreateProjectModal
        open={createProjectOpen}
        isSubmitting={createProjectBusy}
        errorMessage={createProjectError}
        existingProjects={existingProjectSummaries}
        nativePickerAvailable={desktopBridge !== undefined}
        onPickDirectory={handlePickDirectoryStable}
        onSelectExistingProject={handleSelectExistingProjectStable}
        onSubmit={handleSubmitCreateProjectStable}
        onClose={handleCloseCreateProject}
      />

      <NotificationToastViewport onSelectSession={handleSelectDiscussionSessionByIdStable} />
    </div>
  );
}
