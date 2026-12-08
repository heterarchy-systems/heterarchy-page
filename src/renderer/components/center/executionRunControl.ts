import { isDagRunInProgressState } from '../../../shared/executionContracts';
import { createRequestId, parseDagRunId, type SnapshotId, type WorkspaceId } from '../../../shared/ids';
import type { GatewayClient } from '../../api/gatewayClient';
import { tryParseSnapshotId } from '../../api/snapshotOutputHelpers';
import { resolveObservableMemberSnapshotId } from '../../api/dagRunSnapshot';
import type {
  DagRunEvent,
  DagRunInspection,
  SkillPackagesResponse,
} from '../../api/types';
import { i18n } from '../../i18n';
import type {
  AgentProfileView,
  ChatOrchestrationCardView,
  DagRunMemberView,
  DagRunView,
  WorkspaceSkillView,
} from '../types/uiModels';
import { resolveAuthoritativeProfilesForMembers } from './dagRunAuthority';
import type { DraftThreadTurn } from './scheduledNavigation';
import type { ThreadSubmissionRegistry } from './threadSubmissionRegistry';

export type DagRunShutdownOutcome =
  | { readonly kind: 'confirmed_aborted' }
  | { readonly kind: 'still_active'; readonly message: string }
  | { readonly kind: 'unconfirmed'; readonly message: string };

export function markAbortedThreadsInDrafts(
  prev: readonly DraftThreadTurn[],
  targetThreadIds: ReadonlySet<string>,
  targetRunId?: string | null,
): readonly DraftThreadTurn[] {
  if (targetThreadIds.size === 0 && (targetRunId === undefined || targetRunId === null)) {
    return prev;
  }
  return prev.map((draft) => {
    const matchesThread = targetThreadIds.has(draft.threadId);
    const matchesRun =
      targetRunId !== undefined && targetRunId !== null && draft.dagRunId === targetRunId;
    if (!matchesThread && !matchesRun) {
      return draft;
    }
    const nextMessages = draft.messages?.map((msg) => {
      if (msg.orchestrationCard === undefined) {
        return msg;
      }
      const isTargetCard =
        (targetRunId !== undefined &&
          targetRunId !== null &&
          msg.orchestrationCard.runId === targetRunId) ||
        (matchesThread && msg.orchestrationCard.state === 'ACTIVE');
      if (!isTargetCard) {
        return msg;
      }
      const abortedCard: ChatOrchestrationCardView = {
        ...msg.orchestrationCard,
        state: 'ABORTED',
      };
      return { ...msg, orchestrationCard: abortedCard };
    });
    return {
      ...draft,
      ...(nextMessages !== undefined ? { messages: nextMessages } : {}),
      awaitingReply: false,
    };
  });
}

export function cancelActiveSubmissionRun(params: {
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly targetThreadId: string | null;
  readonly setDraftThreads: (
    updater: (prev: readonly DraftThreadTurn[]) => readonly DraftThreadTurn[],
  ) => void;
  readonly onShutdownDagRun: (runId: string) => void;
}): void {
  const threadId = params.targetThreadId;
  if (threadId === null) {
    return;
  }
  const removed = params.submissionRegistry.abortThread(threadId);
  params.submissionRegistry.clearLiveChatStatus(threadId);
  params.setDraftThreads((prev) =>
    markAbortedThreadsInDrafts(
      prev,
      new Set([threadId]),
      removed?.dagRunId ?? null,
    ),
  );
  if (removed?.dagRunId !== undefined && removed.dagRunId !== null) {
    params.onShutdownDagRun(removed.dagRunId);
  }
}

export function collectDagRunSnapshotIds(run: DagRunView | undefined): readonly SnapshotId[] {
  if (run === undefined) {
    return [];
  }
  const ids: SnapshotId[] = [];
  for (const member of run.members) {
    const raw = resolveObservableMemberSnapshotId(member);
    const parsed = tryParseSnapshotId(raw);
    if (parsed !== null) {
      ids.push(parsed);
    }
  }
  return ids;
}

export function mergeComposerSkillDirectory(
  skills: readonly WorkspaceSkillView[],
  skillPackagesMeta: SkillPackagesResponse | null,
): readonly WorkspaceSkillView[] {
  const byId = new Map<string, WorkspaceSkillView>();
  for (const sk of skills) {
    byId.set(sk.id, sk);
  }
  const extraLists = [
    skillPackagesMeta?.codexSkills ?? [],
    skillPackagesMeta?.antigravitySkills ?? [],
  ];
  for (const list of extraLists) {
    for (const sk of list) {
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
  }
  return Array.from(byId.values());
}

export function pauseScopedSubmissionRuns(params: {
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly target: {
    readonly dagRunId?: string | null | undefined;
    readonly goalId?: string | null | undefined;
    readonly threadId?: string | null | undefined;
  };
  readonly setDraftThreads: (
    updater: (prev: readonly DraftThreadTurn[]) => readonly DraftThreadTurn[],
  ) => void;
}): void {
  const abortedEntries = params.submissionRegistry.abortMatching(params.target);
  if (abortedEntries.length === 0) {
    return;
  }
  const abortedThreadIds = new Set(abortedEntries.map((entry) => entry.threadId));
  params.setDraftThreads((prev) =>
    markAbortedThreadsInDrafts(prev, abortedThreadIds, params.target.dagRunId ?? null),
  );
}

/**
 * Auto-binds live snapshot output streams for every `WORKING` member of active DAG runs,
 * so live streaming resumes seamlessly across SSE updates and app reload/reopen mid-run.
 */
export function bindWorkingDagRunMemberStreams(
  runs: readonly (DagRunView | null | undefined)[],
  openMemberStream: (member: DagRunMemberView) => void,
): void {
  for (const run of runs) {
    if (run === null || run === undefined || !isDagRunInProgressState(run.state)) {
      continue;
    }
    for (const member of run.members) {
      if (
        member.memberState === 'WORKING' &&
        member.activeSnapshotId !== null &&
        member.snapshotFilter !== undefined
      ) {
        openMemberStream(member);
      }
    }
  }
}

export interface ExecuteDagRunPauseParams {
  readonly targetDagRunId: string | null;
  readonly pauseTarget: {
    readonly dagRunId?: string | null | undefined;
    readonly goalId?: string | null | undefined;
    readonly threadId?: string | null | undefined;
  };
  readonly pauseKey: string | null;
  readonly workspaceId: WorkspaceId | null;
  readonly gatewayOnline: boolean;
  readonly client: GatewayClient;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly setDraftThreads: (
    updater: (prev: readonly DraftThreadTurn[]) => readonly DraftThreadTurn[],
  ) => void;
  readonly setPausedRunIds: (
    updater: (prev: readonly string[]) => readonly string[],
  ) => void;
  readonly onRefreshRun: (runId: string) => void;
  readonly onGateError: (message: string | null) => void;
}

/**
 * Detaches any local passive watcher for the target run and sends `pauseDagRun`
 * to the backend Autonomous DAG-Run Driver so the run stays `ACTIVE` with `driverStatus: 'PAUSED'`.
 */
export async function executeDagRunPause(params: ExecuteDagRunPauseParams): Promise<void> {
  pauseScopedSubmissionRuns({
    submissionRegistry: params.submissionRegistry,
    target: params.pauseTarget,
    setDraftThreads: params.setDraftThreads,
  });
  const pauseKey = params.pauseKey;
  if (pauseKey !== null) {
    params.setPausedRunIds((prev) => (prev.includes(pauseKey) ? prev : [...prev, pauseKey]));
  }
  if (params.targetDagRunId === null || params.workspaceId === null || !params.gatewayOnline) {
    return;
  }
  let parsedRunId: ReturnType<typeof parseDagRunId>;
  try {
    parsedRunId = parseDagRunId(params.targetDagRunId);
  } catch {
    return;
  }
  if (typeof params.client.pauseDagRun !== 'function') {
    return;
  }
  try {
    await params.client.pauseDagRun(params.workspaceId, parsedRunId, {
      requestId: createRequestId(),
    });
    params.onRefreshRun(parsedRunId);
  } catch (error: unknown) {
    const message =
      error instanceof Error && error.message.trim().length > 0
        ? error.message
        : i18n.t('errors.unknownGateway');
    params.onGateError(message);
  }
}

export interface ExecuteDagRunShutdownParams {
  readonly targetDagRunId: string;
  readonly workspaceId: WorkspaceId | null;
  readonly gatewayOnline: boolean;
  readonly client: GatewayClient;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly knownProfiles: () => readonly AgentProfileView[];
  readonly refreshProfiles: () => Promise<readonly AgentProfileView[]>;
  readonly mapInspection: (
    inspection: DagRunInspection,
    events: readonly DagRunEvent[],
    profiles: readonly AgentProfileView[],
  ) => DagRunView;
  readonly setDraftThreads: (
    updater: (prev: readonly DraftThreadTurn[]) => readonly DraftThreadTurn[],
  ) => void;
  readonly onUpsertDagRun: (mapped: DagRunView) => void;
  readonly onGateError: (message: string | null) => void;
  readonly onReloadWorkspace: () => void;
}

/**
 * Synchronously aborts any local submission controller driving `targetDagRunId`,
 * sends backend `abortDagRun`, and reconciles against authoritative server readback.
 */
export async function executeDagRunShutdown(
  params: ExecuteDagRunShutdownParams,
): Promise<DagRunShutdownOutcome> {
  const abortedEntries = params.submissionRegistry.abortMatching({
    dagRunId: params.targetDagRunId,
  });
  if (abortedEntries.length > 0) {
    const abortedThreadIds = new Set(abortedEntries.map((entry) => entry.threadId));
    params.setDraftThreads((prev) =>
      markAbortedThreadsInDrafts(prev, abortedThreadIds, params.targetDagRunId),
    );
  }

  if (params.workspaceId === null || !params.gatewayOnline) {
    return {
      kind: 'unconfirmed',
      message: i18n.t('errors.shutdownUnavailable'),
    };
  }

  const parsedRunId = parseDagRunId(params.targetDagRunId);
  let abortErrorMessage: string | null = null;
  try {
    await params.client.abortDagRun(params.workspaceId, parsedRunId);
  } catch (error: unknown) {
    abortErrorMessage =
      error instanceof Error && error.message.trim().length > 0
        ? error.message
        : i18n.t('errors.shutdownNoResponse');
  }

  return reconcileShutdownReadback({
    ...params,
    workspaceId: params.workspaceId,
    parsedRunId,
    abortErrorMessage,
  });
}

async function reconcileShutdownReadback(
  params: ExecuteDagRunShutdownParams & {
    readonly workspaceId: WorkspaceId;
    readonly parsedRunId: ReturnType<typeof parseDagRunId>;
    readonly abortErrorMessage: string | null;
  },
): Promise<DagRunShutdownOutcome> {
  try {
    const [inspection, eventsPage] = await Promise.all([
      params.client.inspectDagRun(params.workspaceId, params.parsedRunId),
      params.client
        .listDagRunEvents(params.workspaceId, params.parsedRunId, { limit: 128 })
        .catch(() => ({ events: [], nextAfterSeq: null, hasMore: false })),
    ]);
    const effectiveProfiles = await resolveAuthoritativeProfilesForMembers({
      client: params.client,
      members: inspection.members,
      knownProfiles: params.knownProfiles(),
      refreshProfiles: params.refreshProfiles,
    });
    const mapped = params.mapInspection(inspection, eventsPage.events, effectiveProfiles);
    params.onUpsertDagRun(mapped);

    const confirmed =
      inspection.run.state === 'ABORTED' &&
      inspection.run.dagRunId === params.targetDagRunId &&
      inspection.run.workspaceId === params.workspaceId;
    if (confirmed) {
      params.setDraftThreads((prev) =>
        markAbortedThreadsInDrafts(prev, new Set(), params.targetDagRunId),
      );
      params.onGateError(null);
      params.onReloadWorkspace();
      return { kind: 'confirmed_aborted' };
    }

    const detailMessage =
      params.abortErrorMessage !== null
        ? i18n.t('errors.shutdownFailedState', {
            message: params.abortErrorMessage,
            state: inspection.run.state,
          })
        : i18n.t('errors.shutdownStillActive', { state: inspection.run.state });
    params.onGateError(detailMessage);
    params.onReloadWorkspace();
    return { kind: 'still_active', message: detailMessage };
  } catch (readbackError: unknown) {
    const readbackMsg =
      readbackError instanceof Error && readbackError.message.trim().length > 0
        ? readbackError.message
        : i18n.t('errors.readbackFailed');
    const combined =
      params.abortErrorMessage !== null
        ? i18n.t('errors.shutdownAndReadbackFailed', {
            message: params.abortErrorMessage,
            readback: readbackMsg,
          })
        : i18n.t('errors.shutdownUnconfirmed', { readback: readbackMsg });
    params.onGateError(combined);
    return { kind: 'unconfirmed', message: combined };
  }
}

export async function dispatchDagUserDecision(params: {
  readonly formattedMessage: string;
  readonly dagRun: DagRunView | null;
  readonly canResumeWorkspaceDagRun: boolean;
  readonly postDagRunEvent: (body: string) => Promise<void>;
  readonly resumeDagRun: (runId: string) => Promise<void>;
  readonly submitChatFollowup: (message: string) => Promise<void>;
}): Promise<void> {
  const run = params.dagRun;
  const hasWorkingMember =
    run !== null &&
    run.members.some((m) => m.memberState === 'WORKING' || m.memberState === 'WAKE_QUEUED');
  if (
    params.canResumeWorkspaceDagRun &&
    run !== null &&
    (run.state === 'ACTIVE' || run.state === 'HUMAN_REVIEW' || run.state === 'REPLAN_REQUESTED') &&
    !hasWorkingMember
  ) {
    await params.postDagRunEvent(params.formattedMessage);
    await params.resumeDagRun(run.dagRunId);
    return;
  }
  await params.submitChatFollowup(params.formattedMessage);
}
