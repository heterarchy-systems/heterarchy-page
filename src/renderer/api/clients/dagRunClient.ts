// Domain client (dagRunClient) — split from src/renderer/api/gatewayClient.ts.

import { WireDecodeError } from '../../../shared/decode';
import { createRequestId } from '../../../shared/ids';
import { decodeConsoleLaunchDagRunResponse } from '../consoleDagRunLaunchDecoders';
import { fetchDagRunConvergence, fetchEdgeDispatchedPromptReceipt } from '../dagConvergenceClient';
import { scopedEvents, scopedInspection, scopedRunList } from '../dagRunScope';
import { decodeDagRunUsage } from '../dagRunUsage';
import { decodeAgentProfileById, decodeAgentProfileList, decodeConvergeDagRunResponse, decodeDagRun, decodeDagRunDriverControlResponse, decodeDagRunEventsPage, decodeDagRunInspection, decodeDagRunList, decodeDeleteDagRunResponse, decodeLaunchDagRunResponse, decodeMixedDagRunOverviewResponse, decodeOrchestrationSseFrame, decodeOutputStreamFrame, decodePostDagRunEventResponse, decodeRegisteredWorkspaceScope, decodeWorkspaceScopeList, decodeWorkspaceSkillsResponse } from '../decoders';
import { GatewayHttpError, extractGatewayError } from '../gatewayErrors';
import { decodePurgeExecutionSnapshotsResponse } from '../snapshotOutputHelpers';
import { readSseFrames } from '../sseParser';
import type { DagRunId, LocationId, ProfileId, SnapshotId, WorkspaceId } from '../../../shared/ids';
import type { DagRunUsage } from '../dagRunUsage';
import type { PurgeExecutionSnapshotsRequest, PurgeExecutionSnapshotsResponse } from '../snapshotOutputHelpers';
import type { AgentProfile, ConsoleDagRunConvergenceResponse, ConsoleLaunchDagRunRequest, ConsoleLaunchDagRunResponse, ConvergeDagRunResponse, DagRun, DagRunDriverControlResponse, DagRunEventsPage, DagRunInspection, DeleteDagRunResponse, EdgeDispatchedPromptReceipt, ExecutionSnapshotFilterParams, LaunchDagRunRequest, LaunchDagRunResponse, MixedDagRunOverviewResponse, OrchestrationSseMessage, OutputStreamFrame, PauseDagRunRequest, PostDagRunEventRequest, PostDagRunEventResponse, RegisterWorkspaceScopeRequest, RegisteredWorkspaceScope, ResumeDagRunRequest, WorkspaceSkillsResponse } from '../types';
import type { GatewayClientContext } from './clientContext';

export async function listProfiles(ctx: GatewayClientContext, limit?: number, signal?: AbortSignal): Promise<readonly AgentProfile[]> {
    const query = limit !== undefined ? `?limit=${String(limit)}` : '';
    const raw = await ctx.requestJson(
      'GET',
      `/orchestrations/profiles${query}`,
      'orchestration',
      undefined,
      signal,
    );
    return decodeAgentProfileList(raw);
  }

export async function getProfile(ctx: GatewayClientContext, profileId: ProfileId, signal?: AbortSignal): Promise<AgentProfile> {
    const raw = await ctx.requestJson(
      'GET',
      `/orchestrations/profiles/${profileId}`,
      'orchestration',
      undefined,
      signal,
    );
    return decodeAgentProfileById(raw, profileId);
  }

export async function listWorkspaceScopes(ctx: GatewayClientContext, signal?: AbortSignal): Promise<readonly RegisteredWorkspaceScope[]> {
    const raw = await ctx.requestJson(
      'GET',
      '/orchestrations/workspaces/scopes',
      'orchestration',
      undefined,
      signal,
    );
    return decodeWorkspaceScopeList(raw);
  }

export async function registerWorkspaceScope(ctx: GatewayClientContext, request: RegisterWorkspaceScopeRequest, signal?: AbortSignal): Promise<RegisteredWorkspaceScope> {
    const raw = await ctx.requestJson(
      'POST',
      '/orchestrations/workspaces/scopes',
      'orchestration',
      request,
      signal,
    );
    return decodeRegisteredWorkspaceScope(raw, 'orchestration.registerScope');
  }

export async function launchConsoleDagRun(ctx: GatewayClientContext, workspaceId: WorkspaceId, request: ConsoleLaunchDagRunRequest, signal?: AbortSignal): Promise<ConsoleLaunchDagRunResponse> {
    if (request.scope.workspace_id !== workspaceId) {
      throw new WireDecodeError('console.dagRun.launch.scope.workspace_id', 'does not match the requested Workspace path');
    }
    const { teamId, organizationId, ...restRequest } = request;
    const trimmedTeamId = typeof teamId === 'string' ? teamId.trim() : '';
    const rawOrganizationId = typeof organizationId === 'string' ? organizationId.trim() : '';
    if (rawOrganizationId.length > 0 && trimmedTeamId.length === 0) {
      throw new RangeError('organizationId requires an explicit teamId on DAG run launch');
    }
    const trimmedOrganizationId = rawOrganizationId;
    const wireRequest = {
      ...restRequest,
      ...(trimmedTeamId.length > 0 ? { teamId: trimmedTeamId } : {}),
      ...(trimmedOrganizationId.length > 0 ? { organizationId: trimmedOrganizationId } : {}),
    };
    const raw = await ctx.requestJson('POST', `/diagnostics/console/workspaces/${workspaceId}/dag-runs/launch`, 'none', wireRequest, signal);
    return decodeConsoleLaunchDagRunResponse(raw, workspaceId);
  }

export async function launchDagRun(ctx: GatewayClientContext, workspaceId: WorkspaceId, request: LaunchDagRunRequest, signal?: AbortSignal): Promise<LaunchDagRunResponse> {
    if (request.scope !== undefined && request.scope.workspaceId !== workspaceId) {
      throw new WireDecodeError('orchestration.dagRun.launch.scope.workspaceId', 'does not match the requested Workspace path');
    }
    const raw = await ctx.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/dag-runs/launch`, 'orchestration', request, signal);
    return decodeLaunchDagRunResponse(raw, workspaceId);
  }

export async function pauseDagRun(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, request: PauseDagRunRequest = {}, signal?: AbortSignal): Promise<DagRunDriverControlResponse> {
    const raw = await ctx.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/pause`, 'orchestration', request, signal);
    return decodeDagRunDriverControlResponse(raw, { workspaceId, dagRunId, path: 'orchestration.dagRun.pause' });
  }

export async function resumeDagRun(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, request: ResumeDagRunRequest, signal?: AbortSignal): Promise<DagRunDriverControlResponse> {
    const raw = await ctx.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/resume`, 'orchestration', request, signal);
    return decodeDagRunDriverControlResponse(raw, { workspaceId, dagRunId, path: 'orchestration.dagRun.resume' });
  }

export async function listDagRuns(ctx: GatewayClientContext, workspaceId: WorkspaceId, limit?: number, signal?: AbortSignal): Promise<readonly DagRun[]> {
    const query = limit !== undefined ? `?limit=${String(limit)}` : '';
    const raw = await ctx.requestJson(
      'GET',
      `/orchestrations/workspaces/${workspaceId}/dag-runs${query}`,
      'orchestration',
      undefined,
      signal,
    );
    return scopedRunList(decodeDagRunList(raw), workspaceId);
  }

export async function inspectDagRun(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, signal?: AbortSignal): Promise<DagRunInspection> {
    const raw = await ctx.requestJson(
      'GET',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}`,
      'orchestration',
      undefined,
      signal,
    );
    return scopedInspection(decodeDagRunInspection(raw), workspaceId, dagRunId);
  }

export async function getDagRunUsage(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, signal?: AbortSignal): Promise<DagRunUsage> {
  const raw = await ctx.requestJson(
    'GET',
    `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/usage`,
    'orchestration',
    undefined,
    signal,
  );
  return decodeDagRunUsage(raw, { workspaceId, dagRunId });
}

export async function getDagRunConvergence(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, signal?: AbortSignal): Promise<ConsoleDagRunConvergenceResponse> {
    return fetchDagRunConvergence(
      (method, path, authMode, body, sig) =>
        ctx.requestJson(method, path, authMode, body, sig),
      workspaceId,
      dagRunId,
      signal,
    );
  }

export async function getEdgeDispatchedPromptReceipt(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, eventSeq: number, signal?: AbortSignal): Promise<EdgeDispatchedPromptReceipt> {
    return fetchEdgeDispatchedPromptReceipt(
      (method, path, authMode, body, sig) =>
        ctx.requestJson(method, path, authMode, body, sig),
      workspaceId,
      dagRunId,
      eventSeq,
      signal,
    );
  }

export async function listDagRunEvents(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, params: { readonly afterSeq?: number; readonly limit?: number } = {}, signal?: AbortSignal): Promise<DagRunEventsPage> {
    const search = new URLSearchParams();
    if (params.afterSeq !== undefined) {
      search.set('afterSeq', String(params.afterSeq));
    }
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    const qs = search.toString();
    const path = `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/events${qs.length > 0 ? `?${qs}` : ''}`;
    const raw = await ctx.requestJson('GET', path, 'orchestration', undefined, signal);
    return scopedEvents(decodeDagRunEventsPage(raw), workspaceId, dagRunId);
  }

export async function postDagRunEvent(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, request: PostDagRunEventRequest, signal?: AbortSignal): Promise<PostDagRunEventResponse> {
    const raw = await ctx.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/events`,
      'orchestration',
      request,
      signal,
    );
    return decodePostDagRunEventResponse(raw);
  }

export async function convergeDagRun(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, request: {
      readonly requestId: string;
      readonly convergedCommitOid: string;
      readonly convergedTreeBlake3Hex: string;
      readonly convergedDiffDigestHex: string;
      readonly targetState: 'CANDIDATE_READY' | 'SETTLED' | null;
      readonly stageCandidateOnly: boolean;
    }, signal?: AbortSignal): Promise<ConvergeDagRunResponse> {
    const raw = await ctx.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/converge`,
      'orchestration',
      request,
      signal,
    );
    return decodeConvergeDagRunResponse(raw);
  }

export async function settleDagRun(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, requestId: string, signal?: AbortSignal): Promise<ConvergeDagRunResponse> {
    const raw = await ctx.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/settle`,
      'orchestration',
      { requestId },
      signal,
    );
    return decodeConvergeDagRunResponse(raw);
  }

export async function abortDagRun(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, signal?: AbortSignal): Promise<DagRun> {
    const raw = await ctx.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/abort`,
      'orchestration',
      {},
      signal,
    );
    return decodeDagRun(raw, 'orchestration.dagRun.abort');
  }

export async function deleteDagRun(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, signal?: AbortSignal): Promise<DeleteDagRunResponse> {
    const raw = await ctx.requestJson(
      'DELETE',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}`,
      'orchestration',
      undefined,
      signal,
    );
    return decodeDeleteDagRunResponse(raw, { workspaceId, dagRunId });
  }

export async function fetchDagRunOverview(ctx: GatewayClientContext, workspaceId: WorkspaceId, dagRunId: DagRunId, scope: {
      readonly workspaceRevision: number;
      readonly locationId: LocationId;
      readonly expectedRevision: number;
      readonly relativeRoot: string;
      readonly runState?: DagRun['state'];
      readonly settledOnly?: boolean;
    }, signal?: AbortSignal): Promise<MixedDagRunOverviewResponse> {
    const search = new URLSearchParams({
      forge_request_id: createRequestId(),
      workspace_revision: String(scope.workspaceRevision),
      location_id: scope.locationId,
      expected_revision: String(scope.expectedRevision),
      relative_root: scope.relativeRoot,
    });
    if (scope.runState !== undefined) {
      search.set('run_state', scope.runState);
    }
    if (scope.settledOnly !== undefined) {
      search.set('settled_only', String(scope.settledOnly));
    }
    const raw = await ctx.requestJson(
      'GET',
      `/mixed/workspaces/${workspaceId}/dag-runs/${dagRunId}/overview?${search.toString()}`,
      'mixed',
      undefined,
      signal,
    );
    return decodeMixedDagRunOverviewResponse(raw);
  }

export async function fetchWorkspaceSkills(ctx: GatewayClientContext, workspaceId?: WorkspaceId, signal?: AbortSignal): Promise<WorkspaceSkillsResponse> {
    const search = new URLSearchParams();
    if (workspaceId !== undefined) {
      search.set('workspaceId', workspaceId);
    }
    const qs = search.toString();
    const path = `/mixed/workspace-skills${qs.length > 0 ? `?${qs}` : ''}`;
    const authMode = workspaceId !== undefined ? 'mixed-optional-orch' : 'none';
    const raw = await ctx.requestJson('GET', path, authMode, undefined, signal);
    return decodeWorkspaceSkillsResponse(raw);
  }

export async function* streamWorkspaceEvents(ctx: GatewayClientContext, workspaceId: WorkspaceId, options: { readonly lastEventId?: string; readonly sessionId?: string } = {}, signal?: AbortSignal): AsyncGenerator<OrchestrationSseMessage> {
    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
    };
    const auth = ctx.getAuth();
    if (auth.orchestrationToken !== undefined && auth.orchestrationToken.length > 0) {
      headers.Authorization = `Bearer ${auth.orchestrationToken}`;
    }
    if (options.lastEventId !== undefined) {
      headers['Last-Event-ID'] = options.lastEventId;
    }
    if (options.sessionId !== undefined) {
      headers['X-Orchestration-Session-Id'] = options.sessionId;
    }

    const url = `${ctx.baseUrl}/orchestrations/workspaces/${workspaceId}/events`;
    const response = await ctx.performFetch(url, { method: 'GET', headers }, signal);
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(response.status, 'EMPTY_STREAM', 'SSE response body was null');
    }
    for await (const frame of readSseFrames(response.body, signal)) {
      yield decodeOrchestrationSseFrame(frame);
    }
  }

export async function* streamSnapshotOutput(ctx: GatewayClientContext, workspaceId: WorkspaceId, snapshotId: SnapshotId, filter: ExecutionSnapshotFilterParams, signal?: AbortSignal): AsyncGenerator<OutputStreamFrame> {
    const search = new URLSearchParams({
      goalId: filter.goalId,
      dagRevision: String(filter.dagRevision),
      nodeId: filter.nodeId,
      assignmentId: filter.assignmentId,
      attempt: String(filter.attempt),
    });
    if (filter.fromOffset !== undefined) {
      search.set('fromOffset', String(filter.fromOffset));
    }

    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
    };
    const auth = ctx.getAuth();
    if (auth.orchestrationToken !== undefined && auth.orchestrationToken.length > 0) {
      headers.Authorization = `Bearer ${auth.orchestrationToken}`;
    }

    const url = `${ctx.baseUrl}/orchestrations/workspaces/${workspaceId}/execution-snapshots/${snapshotId}/output-stream?${search.toString()}`;
    const response = await ctx.performFetch(url, { method: 'GET', headers }, signal);
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(
        response.status,
        'EMPTY_STREAM',
        'Output-stream response body was null',
      );
    }
    for await (const frame of readSseFrames(response.body, signal)) {
      yield decodeOutputStreamFrame(frame);
    }
  }

export async function purgeExecutionSnapshots(ctx: GatewayClientContext, workspaceId: WorkspaceId, request: PurgeExecutionSnapshotsRequest, signal?: AbortSignal): Promise<PurgeExecutionSnapshotsResponse> {
    const raw = await ctx.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/execution-snapshots/purge`,
      'orchestration',
      request,
      signal,
    );
    return decodePurgeExecutionSnapshotsResponse(raw);
  }
