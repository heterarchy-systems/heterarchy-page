import type { ExecutionPlanKind } from '../../shared/executionContracts';
import {
  createRequestId,
  parseDagRunId,
  type DagRunId,
  type SnapshotId,
} from '../../shared/ids';
import type { DagRunView } from '../components/types/uiModels';
import { i18n } from '../i18n';
import type { GatewayClient } from './gatewayClient';
import {
  mapApprovalModeToWire,
  mapDagRunContractError,
  resolveDagRunExecutionPermissions,
  resolveDefaultWorktreePath,
  type ComposerApprovalMode,
  type ComposerDagRunObserver,
} from './runComposerDag';
import { createDagRunLiveSyncController } from './dagRunLiveSyncHelpers';
import {
  mapWireMemberToComposerMember,
  watchDagRunUntilSettled,
} from './dagRunObserver';
import type { ExecutionSnapshotFilterParams, ForgeWorkspaceScope } from './types';

export interface ResumeComposerDagParams {
  readonly client: GatewayClient;
  readonly scope: ForgeWorkspaceScope;
  readonly dagRunId: DagRunId;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly workspaceHostPath?: string | null | undefined;
  readonly forgeSessionId?: string | undefined;
  readonly observer: ComposerDagRunObserver;
  readonly signal: AbortSignal;
  readonly pollIntervalMs?: number | undefined;
}

function tryParseDagRunId(raw: string | undefined): DagRunId | null {
  if (raw === undefined || raw.trim().length === 0) {
    return null;
  }
  try {
    return parseDagRunId(raw);
  } catch {
    return null;
  }
}

/**
 * Determines whether a DAG run can be resumed by the backend Autonomous DAG-Run Driver.
 */
export function canResumeDagRun(params: {
  readonly dagRun: Pick<DagRunView, 'state' | 'members' | 'driverStatus'> | null | undefined;
  readonly isPaused: boolean;
  readonly isLocallyDriving: boolean;
}): boolean {
  const { dagRun, isPaused, isLocallyDriving } = params;
  if (dagRun === null || dagRun === undefined) {
    return false;
  }
  if (dagRun.state === 'HUMAN_REVIEW') {
    return dagRun.driverStatus !== 'RUNNING';
  }
  if (dagRun.state !== 'ACTIVE' && dagRun.state !== 'REPLAN_REQUESTED') {
    return false;
  }
  if (isPaused || dagRun.driverStatus === 'PAUSED') {
    return true;
  }
  if (dagRun.driverStatus === 'RUNNING') {
    return false;
  }
  if (dagRun.driverStatus === 'IDLE') {
    return !isLocallyDriving;
  }
  if (isLocallyDriving || dagRun.members.some((m) => m.memberState === 'WORKING')) {
    return false;
  }
  return dagRun.members.some((m) => m.memberState === 'WAKE_QUEUED');
}

/**
 * Resumes an existing `ACTIVE` DAG run on the backend Autonomous DAG-Run Driver
 * (`POST .../dag-runs/${dagRunId}/resume`) and passively watches progress until completion or pause.
 */
export async function resumeComposerDagRun(params: ResumeComposerDagParams): Promise<void> {
  const {
    client,
    scope,
    dagRunId,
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

  let resumed;
  try {
    resumed = await client.resumeDagRun(
      workspaceId,
      dagRunId,
      {
        requestId: createRequestId(),
        defaultWorktreePath: resolveDefaultWorktreePath(workspaceHostPath, scope),
        ...(wireApprovalMode !== undefined ? { approvalMode: wireApprovalMode } : {}),
        permissions: resolveDagRunExecutionPermissions(approvalMode),
        ...(normalizedExcluded.length > 0 ? { excludedModels: normalizedExcluded } : {}),
        ...(forgeSessionId !== undefined && forgeSessionId.trim().length > 0
          ? { forgeSessionId: forgeSessionId.trim() }
          : {}),
      },
      signal,
    );
  } catch (error: unknown) {
    mapDagRunContractError(error);
  }

  const initialComposerMembers = resumed.members.map((member) =>
    mapWireMemberToComposerMember(member),
  );
  observer.onRun(resumed.run, initialComposerMembers);

  await watchDagRunUntilSettled({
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

export interface ExecuteStudioDagResumeOptions {
  readonly rawDagRunId: string | undefined;
  readonly executionPlan?: ExecutionPlanKind | undefined;
  readonly client: GatewayClient;
  readonly scope: ForgeWorkspaceScope | null | undefined;
  readonly workspaceHostPath: string | null | undefined;
  readonly approvalMode: ComposerApprovalMode | undefined;
  readonly excludedModelIds: readonly string[] | undefined;
  readonly acquireController: (runId: DagRunId) => AbortController;
  readonly releaseController: (runId: DagRunId, controller: AbortController) => void;
  readonly clearPausedRunId: (runId: string) => void;
  readonly onRefreshRun: (runId: string) => void;
  readonly onFocusMemberSnapshot?: ((memberId: string, snapshotId: SnapshotId) => void) | undefined;
  readonly onOpenSnapshotStream: (
    snapshotId: SnapshotId,
    filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>,
  ) => void;
  readonly onError: (message: string) => void;
}

export async function executeStudioDagResume(
  options: ExecuteStudioDagResumeOptions,
): Promise<void> {
  const parsedRunId = tryParseDagRunId(options.rawDagRunId);
  if (parsedRunId === null || options.scope === null || options.scope === undefined) {
    options.onError(i18n.t('dag.resume.scopeMissing'));
    return;
  }
  const controller = options.acquireController(parsedRunId);
  options.clearPausedRunId(parsedRunId);

  const liveSync = createDagRunLiveSyncController({
    expectedDagMemberCount: 1,
    refreshRun: options.onRefreshRun,
    onAutoFocusDagMember: options.onFocusMemberSnapshot,
  });

  try {
    await resumeComposerDagRun({
      client: options.client,
      scope: options.scope,
      dagRunId: parsedRunId,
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
      options.onError(error instanceof Error ? error.message : i18n.t('dag.resume.failed'));
    }
  } finally {
    liveSync.handleFinally(parsedRunId);
    options.releaseController(parsedRunId, controller);
  }
}
