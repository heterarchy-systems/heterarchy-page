import {
  createRequestId,
  parseSwarmRunId,
  type SnapshotId,
  type SwarmRunId,
} from '../../shared/ids';
import type { SwarmRunView } from '../components/types/uiModels';
import { i18n } from '../i18n';
import type { GatewayClient } from './gatewayClient';
import {
  mapApprovalModeToWire,
  resolveDefaultWorktreePath,
  resolveSwarmExecutionPermissions,
  type ComposerApprovalMode,
  type ComposerSwarmObserver,
} from './runComposerSwarm';
import { createSwarmRunLiveSyncController } from './swarmLiveSyncHelpers';
import {
  mapWireMemberToComposerMember,
  watchSwarmRunUntilSettled,
} from './swarmRunObserver';
import type { ExecutionSnapshotFilterParams, ForgeWorkspaceScope } from './types';

export interface ResumeComposerSwarmParams {
  readonly client: GatewayClient;
  readonly scope: ForgeWorkspaceScope;
  readonly swarmRunId: SwarmRunId;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly workspaceHostPath?: string | null | undefined;
  readonly forgeSessionId?: string | undefined;
  readonly observer: ComposerSwarmObserver;
  readonly signal: AbortSignal;
  readonly pollIntervalMs?: number | undefined;
}

function tryParseSwarmRunId(raw: string | undefined): SwarmRunId | null {
  if (raw === undefined || raw.trim().length === 0) {
    return null;
  }
  try {
    return parseSwarmRunId(raw);
  } catch {
    return null;
  }
}

/**
 * Determines whether a Swarm run can be resumed by the backend Autonomous Swarm Driver.
 */
export function canResumeSwarmRun(params: {
  readonly swarm: Pick<SwarmRunView, 'state' | 'members' | 'driverStatus'> | null | undefined;
  readonly isPaused: boolean;
  readonly isLocallyDriving: boolean;
}): boolean {
  const { swarm, isPaused, isLocallyDriving } = params;
  if (swarm === null || swarm === undefined || swarm.state !== 'ACTIVE') {
    return false;
  }
  if (isPaused || swarm.driverStatus === 'PAUSED') {
    return true;
  }
  if (swarm.driverStatus === 'RUNNING') {
    return false;
  }
  if (swarm.driverStatus === 'IDLE') {
    return !isLocallyDriving;
  }
  if (isLocallyDriving || swarm.members.some((m) => m.memberState === 'WORKING')) {
    return false;
  }
  return swarm.members.some((m) => m.memberState === 'WAKE_QUEUED');
}

/**
 * Resumes an existing `ACTIVE` Swarm run on the backend Autonomous Swarm Driver
 * (`POST .../swarms/${swarmRunId}/resume`) and passively watches progress until completion or pause.
 */
export async function resumeComposerSwarmRun(params: ResumeComposerSwarmParams): Promise<void> {
  const {
    client,
    scope,
    swarmRunId,
    approvalMode,
    excludedModelIds,
    workspaceHostPath,
    forgeSessionId,
    observer,
    signal,
    pollIntervalMs,
  } = params;
  const workspaceId = scope.workspace_id;
  const wireApprovalMode = mapApprovalModeToWire(approvalMode);
  const normalizedExcluded = (excludedModelIds ?? [])
    .map((id) => id.trim())
    .filter((id) => id.length > 0);

  const resumed = await client.resumeSwarmRun(
    workspaceId,
    swarmRunId,
    {
      requestId: createRequestId(),
      defaultWorktreePath: resolveDefaultWorktreePath(workspaceHostPath, scope),
      ...(wireApprovalMode !== undefined ? { approvalMode: wireApprovalMode } : {}),
      permissions: resolveSwarmExecutionPermissions(approvalMode),
      ...(normalizedExcluded.length > 0 ? { excludedModels: normalizedExcluded } : {}),
      ...(forgeSessionId !== undefined && forgeSessionId.trim().length > 0
        ? { forgeSessionId: forgeSessionId.trim() }
        : {}),
    },
    signal,
  );

  const initialComposerMembers = resumed.members.map((member) =>
    mapWireMemberToComposerMember(member),
  );
  observer.onRun(resumed.run, initialComposerMembers);

  await watchSwarmRunUntilSettled({
    client,
    workspaceId,
    initialRun: resumed.run,
    initialMembers: resumed.members,
    initialComposerMembers,
    initialDriverStatus: resumed.driverStatus,
    initialTerminalDisposition: resumed.terminalDisposition,
    initialTerminalSummary: resumed.terminalSummary,
    observer,
    signal,
    pollIntervalMs,
  });
}

export interface ExecuteStudioSwarmResumeOptions {
  readonly rawSwarmRunId: string | undefined;
  readonly client: GatewayClient;
  readonly scope: ForgeWorkspaceScope | null | undefined;
  readonly workspaceHostPath: string | null | undefined;
  readonly approvalMode: ComposerApprovalMode | undefined;
  readonly excludedModelIds: readonly string[] | undefined;
  readonly acquireController: (runId: SwarmRunId) => AbortController;
  readonly releaseController: (runId: SwarmRunId, controller: AbortController) => void;
  readonly clearPausedRunId: (runId: string) => void;
  readonly onRefreshRun: (runId: string) => void;
  readonly onFocusMemberSnapshot: (memberId: string, snapshotId: SnapshotId) => void;
  readonly onOpenSnapshotStream: (
    snapshotId: SnapshotId,
    filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>,
  ) => void;
  readonly onError: (message: string) => void;
}

export async function executeStudioSwarmResume(
  options: ExecuteStudioSwarmResumeOptions,
): Promise<void> {
  const parsedRunId = tryParseSwarmRunId(options.rawSwarmRunId);
  if (parsedRunId === null || options.scope === null || options.scope === undefined) {
    options.onError(i18n.t('swarm.resume.scopeMissing'));
    return;
  }
  const controller = options.acquireController(parsedRunId);
  options.clearPausedRunId(parsedRunId);

  const liveSync = createSwarmRunLiveSyncController({
    mode: 'swarm',
    expectedDagMemberCount: 1,
    refreshRun: options.onRefreshRun,
    onAutoFocusSwarmMember: options.onFocusMemberSnapshot,
  });

  try {
    await resumeComposerSwarmRun({
      client: options.client,
      scope: options.scope,
      swarmRunId: parsedRunId,
      approvalMode: options.approvalMode,
      excludedModelIds: options.excludedModelIds,
      workspaceHostPath: options.workspaceHostPath,
      signal: controller.signal,
      observer: {
        onCreateRequested: () => undefined,
        onRun: (run, members) => {
          liveSync.handleRun(run, members);
        },
        onSnapshot: (member, snapshotId, filter) => {
          options.onOpenSnapshotStream(snapshotId, filter);
          liveSync.handleSnapshot(member, snapshotId);
        },
        onOutcome: (member) => {
          liveSync.handleOutcome(member);
        },
      },
    });
  } catch (error: unknown) {
    if (!controller.signal.aborted) {
      options.onError(error instanceof Error ? error.message : i18n.t('swarm.resume.failed'));
    }
  } finally {
    liveSync.handleFinally(parsedRunId);
    options.releaseController(parsedRunId, controller);
  }
}
