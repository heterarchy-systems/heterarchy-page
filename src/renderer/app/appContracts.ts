import {
  parseDagRunId,
  parseNodeId,
  parseSnapshotId,
  type DagRunId,
  type SnapshotId,
  type WorkspaceId,
} from '../../shared/ids';
import { GatewayHttpError } from '../api/gatewayClient';
import type { ComposerAgentSlotSpec } from '../api/runComposerDag';
import type {
  DagRun,
  DagRunLaunchAcceptance,
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
} from '../api/types';
import type { ComposerSubmitMeta } from '../components/center/composerDocumentAttachments';
import type { RailDestination } from '../components/rail/LeftIconRail';
import type { ApprovalMode, ThreadSummary } from '../components/types/uiModels';
import type { ExecutionModelMode } from '../config/executionModelMode';
import type { StreamBufferEntry, StreamStoreSnapshot } from '../stores/streamBufferStore';

export interface WorkspaceRecord {
  readonly workspaceId: WorkspaceId;
  readonly projectId?: string | undefined;
  readonly displayName: string;
  readonly locator: string;
  readonly hostPath?: string | null | undefined;
  readonly scope: ForgeWorkspaceScope | null;
  readonly registeredScope: RegisteredWorkspaceScope | null;
  readonly isLocalDraft: boolean;
}

export interface ComposerSelectionState {
  readonly modelId: string;
  readonly provider: string;
  readonly effect: string;
  readonly fastMode: boolean;
}

export type ChatTurnSubmission =
  | { readonly kind: 'chat' }
  | { readonly kind: 'native'; readonly mode: 'dag'; readonly count: number };

export interface ChatTurnSubmissionOverrides {
  readonly forceNewThread?: boolean | undefined;
  readonly replacesDagRunId?: string | undefined;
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
  readonly reusedRosterNames?: ReadonlySet<string> | undefined;
  readonly reusedOutputsByRosterName?: ReadonlyMap<string, string> | undefined;
  readonly autonomousCoordinator?: boolean | undefined;
  readonly inheritedFavorite?: boolean | undefined;
  readonly planId?: string | undefined;
  readonly teamId?: string | null | undefined;
  readonly organizationId?: string | null | undefined;
  readonly imagePaths?: readonly string[] | undefined;
  /** Validated acceptance criteria for a DAG launch; omitted means the launch carries none. */
  readonly launchAcceptance?: DagRunLaunchAcceptance | undefined;
}

/** Maps composer submit meta (images, DAG launch acceptance) to submission overrides. */
export function buildComposerSubmitOverrides(
  meta: ComposerSubmitMeta | undefined,
): ChatTurnSubmissionOverrides | undefined {
  const imagePaths = meta?.imagePaths ?? [];
  const launchAcceptance = meta?.launchAcceptance;
  if (imagePaths.length === 0 && launchAcceptance === undefined) {
    return undefined;
  }
  return {
    ...(imagePaths.length > 0 ? { imagePaths } : {}),
    ...(launchAcceptance !== undefined ? { launchAcceptance } : {}),
  };
}

export const DEFAULT_COMPOSER_SELECTION: ComposerSelectionState = {
  modelId: 'claude-sonnet-5-5',
  provider: 'claude',
  effect: 'high',
  fastMode: false,
};

export type RawWorkspaceDagRunsState =
  | { readonly status: 'idle'; readonly workspaceId: null; readonly runs: readonly DagRun[]; readonly error: null }
  | { readonly status: 'loading'; readonly workspaceId: WorkspaceId; readonly runs: readonly DagRun[]; readonly error: null }
  | { readonly status: 'loaded'; readonly workspaceId: WorkspaceId; readonly runs: readonly DagRun[]; readonly error: null }
  | { readonly status: 'error'; readonly workspaceId: WorkspaceId; readonly runs: readonly DagRun[]; readonly error: string };

export const CENTER_VIEW_TITLE_KEYS = {
  workspaces: 'rail.workspaces',
  home: 'rail.home',
  executions: 'rail.executions',
  inbox: 'rail.inbox',
  notifications: 'rail.notifications',
  empty: 'rail.newChat',
  discussion: 'rail.discussion',
  skills: 'rail.skills',
  profiles: 'rail.profiles',
  organization: 'rail.organization',
  scheduled: 'rail.scheduled',
  project_settings: 'rail.projectSettings',
  settings: 'rail.settings',
} as const satisfies Readonly<Record<Exclude<RailDestination, 'thread'>, string>>;

export function resolveProjectGateActive(params: {
  readonly selectedProjectPresent: boolean;
  readonly dagStudioOpen: boolean;
  readonly centerView: RailDestination;
  readonly hasActiveThread: boolean;
  readonly hasActiveDiscussion: boolean;
}): boolean {
  if (params.selectedProjectPresent || params.dagStudioOpen) return false;
  return (
    params.centerView === 'empty' ||
    params.centerView === 'home' ||
    params.centerView === 'executions' ||
    params.centerView === 'scheduled' ||
    params.centerView === 'organization' ||
    params.centerView === 'project_settings' ||
    (params.centerView === 'thread' && !params.hasActiveThread) ||
    (params.centerView === 'discussion' && !params.hasActiveDiscussion)
  );
}

export function isRightPaneEligibleView(view: RailDestination): boolean {
  return view === 'thread';
}

export function currentTimeMs(): number {
  return Date.now();
}

export function isAbortError(error: unknown, signal: AbortSignal): boolean {
  return (
    signal.aborted ||
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

export function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

export function isCliAvailabilityError(error: unknown, reason: string): boolean {
  if (
    error instanceof GatewayHttpError &&
    /^(INVALID_CLI_EXECUTABLE|CLI_UNAVAILABLE|CLI_NOT_FOUND|CLI_AUTH_REQUIRED|CLI_LOGIN_REQUIRED|CLI_PROVIDER_NOT_READY|CLI_PROVIDER_DISABLED)$/i.test(
      error.code,
    )
  ) {
    return true;
  }
  return /CLI\s*연결|실행\s*경로와\s*로그인|실행\s*파일을\s*확인|CLI_UNAVAILABLE|INVALID_CLI_EXECUTABLE|CLI_PROVIDER_NOT_READY|CLI_PROVIDER_DISABLED/i.test(
    reason,
  );
}

export function readBufferForNodeFromSnapshot(
  snapshot: StreamStoreSnapshot,
  nodeId: ReturnType<typeof parseNodeId> | null,
): StreamBufferEntry | undefined {
  if (nodeId === null) {
    return undefined;
  }
  const boundSnapshotId = snapshot.nodeBindings.get(nodeId);
  return boundSnapshotId !== undefined ? snapshot.entries.get(boundSnapshotId) : undefined;
}

export function safeParseNodeId(raw: string): ReturnType<typeof parseNodeId> | null {
  try {
    return parseNodeId(raw);
  } catch {
    return null;
  }
}

export function safeParseSnapshotId(raw: string): SnapshotId | null {
  try {
    return parseSnapshotId(raw);
  } catch {
    return null;
  }
}

export function safeParseDagRunId(raw: string): DagRunId | null {
  try {
    return parseDagRunId(raw);
  } catch {
    return null;
  }
}

export function isExecutionThread(thread: ThreadSummary): boolean {
  return (
    thread.kind === 'execution' ||
    thread.executionMode !== undefined ||
    thread.id.startsWith('exec-')
  );
}
