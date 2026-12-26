import { createRequestId, parseDagRunId, parseWorkspaceId } from '../../shared/ids';
import type { GatewayClient } from '../api/gatewayClient';
import {
  mapApprovalModeToWire,
  resolveDagRunExecutionPermissions,
} from '../api/runComposerDag';
import type { ComposerApprovalMode, ConsoleProjectItem } from '../api/types';
import { i18n } from '../i18n';

function findProjectForEscalation(
  projects: readonly ConsoleProjectItem[],
  workspaceId: string,
  projectId: string | null,
): ConsoleProjectItem | undefined {
  if (projectId !== null) {
    const byId = projects.find((p) => p.projectId === projectId);
    if (byId !== undefined) {
      return byId;
    }
  }
  return projects.find(
    (p) => p.workspaceId.toLowerCase() === workspaceId.toLowerCase(),
  );
}

export function canResumeEscalatedProject(
  projects: readonly ConsoleProjectItem[],
  workspaceId: string,
  projectId: string | null,
): boolean {
  const matched = findProjectForEscalation(projects, workspaceId, projectId);
  return matched !== undefined && matched.hostPath.trim().length > 0;
}

export async function resumeEscalatedDagRun(params: {
  readonly client: Pick<GatewayClient, 'resumeDagRun'>;
  readonly projects: readonly ConsoleProjectItem[];
  readonly workspaceId: string;
  readonly dagRunId: string;
  readonly projectId?: string | null | undefined;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly signal?: AbortSignal | undefined;
}): Promise<void> {
  const matched = findProjectForEscalation(
    params.projects,
    params.workspaceId,
    params.projectId ?? null,
  );
  if (matched === undefined || matched.hostPath.trim().length === 0) {
    throw new Error(i18n.t('inbox.escalations.hostPathUnavailable'));
  }
  const effectiveApprovalMode: ComposerApprovalMode = params.approvalMode ?? 'ask_for_approval';
  await params.client.resumeDagRun(
    parseWorkspaceId(params.workspaceId),
    parseDagRunId(params.dagRunId),
    {
      requestId: createRequestId(),
      defaultWorktreePath: matched.hostPath,
      approvalMode: mapApprovalModeToWire(effectiveApprovalMode),
      permissions: resolveDagRunExecutionPermissions(effectiveApprovalMode),
    },
    params.signal,
  );
}

export async function abortEscalatedDagRun(params: {
  readonly client: Pick<GatewayClient, 'abortDagRun'>;
  readonly workspaceId: string;
  readonly dagRunId: string;
  readonly signal?: AbortSignal | undefined;
}): Promise<void> {
  await params.client.abortDagRun(
    parseWorkspaceId(params.workspaceId),
    parseDagRunId(params.dagRunId),
    params.signal,
  );
}

export function refreshEscalationState(params: {
  readonly refreshConsoleHub: () => Promise<void> | void;
  readonly notifyInboxSettled: () => void;
  readonly refreshActiveWorkspace?: (() => Promise<void> | void) | undefined;
}): void {
  params.notifyInboxSettled();
  void params.refreshConsoleHub();
  if (params.refreshActiveWorkspace !== undefined) {
    void params.refreshActiveWorkspace();
  }
}
