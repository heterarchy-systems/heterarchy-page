import {
  decodeArray,
  expectNonEmptyString,
  expectRecord,
  expectString,
  parseJsonText,
  requireField,
} from '../../shared/decode';
import type { DagRunId, WorkspaceId } from '../../shared/ids';
import { DEFAULT_GATEWAY_URL } from '../../shared/ipc';
import { decodeConsoleDagRunConvergenceResponse } from './dagConvergenceDecoders';
import type { ConsoleDagRunConvergenceResponse } from './dagConvergenceTypes';
import {
  decodeDagRunEventsPage,
  decodeDagRunInspection,
  decodeDagRunList,
} from './decoders';
import {
  extractGatewayError,
  GatewayOfflineError,
  isAbortError,
  normalizeBaseUrl,
  resolveBrowserGatewayClientOptions,
} from './gatewayErrors';
import {
  decodeDeleteOrganizationCollabResponse,
  decodeOrganizationCollabInspection,
  decodeOrganizationCollabListResponse,
} from './organizationCollabDecoders';
import type {
  DeleteOrganizationCollabResponse,
  OrganizationCollabInspection,
  OrganizationCollabListResponse,
} from './organizationCollabTypes';
import {
  organizationCollaborationDetailPath,
  organizationCollaborationsPath,
} from './organizationCollabWire';
import type { DagRun, DagRunEventsPage, DagRunInspection } from './types';

export interface StopOrganizationTeamResponse {
  readonly organization_id: string;
  readonly team_id: string;
  readonly aborted_dag_run_ids: readonly string[];
  readonly paused_schedule_ids: readonly string[];
}

export interface StopEntireOrganizationResponse {
  readonly organization_id: string;
  readonly aborted_dag_run_ids: readonly string[];
  readonly paused_schedule_ids: readonly string[];
}

export interface OrganizationControlRequestOptions {
  readonly signal?: AbortSignal | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
}

export function resolveOrganizationGatewayBaseUrl(gatewayUrl?: string): string {
  const effective =
    gatewayUrl !== undefined && gatewayUrl.trim().length > 0
      ? gatewayUrl
      : DEFAULT_GATEWAY_URL;
  const resolved = resolveBrowserGatewayClientOptions(effective);
  return normalizeBaseUrl(resolved.baseUrl);
}

function decodeStringIdArray(value: unknown, path: string): readonly string[] {
  return decodeArray(value, path, expectString);
}

function decodeStopOrganizationTeamResponse(value: unknown): StopOrganizationTeamResponse {
  const path = 'organizationControl.stopTeam';
  const rec = expectRecord(value, path);
  return {
    organization_id: expectNonEmptyString(
      requireField(rec, 'organization_id', path),
      `${path}.organization_id`,
    ),
    team_id: expectNonEmptyString(requireField(rec, 'team_id', path), `${path}.team_id`),
    aborted_dag_run_ids: decodeStringIdArray(
      requireField(rec, 'aborted_dag_run_ids', path),
      `${path}.aborted_dag_run_ids`,
    ),
    paused_schedule_ids: decodeStringIdArray(
      requireField(rec, 'paused_schedule_ids', path),
      `${path}.paused_schedule_ids`,
    ),
  };
}

function decodeStopEntireOrganizationResponse(value: unknown): StopEntireOrganizationResponse {
  const path = 'organizationControl.stopOrganization';
  const rec = expectRecord(value, path);
  return {
    organization_id: expectNonEmptyString(
      requireField(rec, 'organization_id', path),
      `${path}.organization_id`,
    ),
    aborted_dag_run_ids: decodeStringIdArray(
      requireField(rec, 'aborted_dag_run_ids', path),
      `${path}.aborted_dag_run_ids`,
    ),
    paused_schedule_ids: decodeStringIdArray(
      requireField(rec, 'paused_schedule_ids', path),
      `${path}.paused_schedule_ids`,
    ),
  };
}

async function requestControlJson(params: {
  readonly gatewayUrl: string;
  readonly method: 'GET' | 'POST' | 'DELETE';
  readonly path: string;
  readonly body?: Record<string, unknown> | undefined;
  readonly options?: OrganizationControlRequestOptions | undefined;
}): Promise<unknown> {
  const baseUrl = resolveOrganizationGatewayBaseUrl(params.gatewayUrl);
  const url = `${baseUrl}${params.path}`;
  const fetchFn = params.options?.fetchImpl ?? globalThis.fetch;
  const signal = params.options?.signal;
  const headers: Record<string, string> = { Accept: 'application/json' };
  const init: RequestInit = {
    method: params.method,
    headers,
    ...(signal !== undefined ? { signal } : {}),
  };
  if (params.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(params.body);
  }

  let response: Response;
  try {
    response = await fetchFn(url, init);
  } catch (error: unknown) {
    if (isAbortError(error, signal)) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new GatewayOfflineError(url, message);
  }

  const rawText = await response.text();
  if (!response.ok) {
    throw extractGatewayError(response.status, rawText);
  }
  return parseJsonText(rawText, `organizationControl:${params.path}`);
}

/** Stops all open DAG runs for a single organization team and optionally pauses its schedules. */
export async function stopOrganizationTeam(
  gatewayUrl: string,
  organizationId: string,
  teamId: string,
  pauseSchedules = false,
  options?: OrganizationControlRequestOptions,
): Promise<StopOrganizationTeamResponse> {
  const raw = await requestControlJson({
    gatewayUrl,
    method: 'POST',
    path: `/diagnostics/console/organizations/${encodeURIComponent(organizationId)}/teams/${encodeURIComponent(teamId)}/stop`,
    body: { pause_schedules: pauseSchedules },
    options,
  });
  return decodeStopOrganizationTeamResponse(raw);
}

/** Emergency stop for all open DAG runs and schedules across an entire organization. */
export async function stopEntireOrganization(
  gatewayUrl: string,
  organizationId: string,
  pauseSchedules = true,
  options?: OrganizationControlRequestOptions,
): Promise<StopEntireOrganizationResponse> {
  const raw = await requestControlJson({
    gatewayUrl,
    method: 'POST',
    path: `/diagnostics/console/organizations/${encodeURIComponent(organizationId)}/stop`,
    body: { pause_schedules: pauseSchedules },
    options,
  });
  return decodeStopEntireOrganizationResponse(raw);
}

export async function fetchWorkspaceDagRunsLive(
  gatewayUrl: string,
  workspaceId: WorkspaceId,
  limit: number,
  options?: OrganizationControlRequestOptions,
): Promise<readonly DagRun[]> {
  const raw = await requestControlJson({
    gatewayUrl,
    method: 'GET',
    path: `/orchestrations/workspaces/${encodeURIComponent(workspaceId)}/dag-runs?limit=${String(limit)}`,
    options,
  });
  return decodeDagRunList(raw);
}

export async function fetchDagRunInspectionLive(
  gatewayUrl: string,
  workspaceId: WorkspaceId,
  dagRunId: DagRunId,
  options?: OrganizationControlRequestOptions,
): Promise<DagRunInspection> {
  const raw = await requestControlJson({
    gatewayUrl,
    method: 'GET',
    path: `/orchestrations/workspaces/${encodeURIComponent(workspaceId)}/dag-runs/${encodeURIComponent(dagRunId)}`,
    options,
  });
  return decodeDagRunInspection(raw);
}

export async function fetchDagRunEventsLive(
  gatewayUrl: string,
  workspaceId: WorkspaceId,
  dagRunId: DagRunId,
  limit: number,
  options?: OrganizationControlRequestOptions,
): Promise<DagRunEventsPage> {
  const raw = await requestControlJson({
    gatewayUrl,
    method: 'GET',
    path: `/orchestrations/workspaces/${encodeURIComponent(workspaceId)}/dag-runs/${encodeURIComponent(dagRunId)}/events?limit=${String(limit)}`,
    options,
  });
  return decodeDagRunEventsPage(raw);
}

export async function fetchDagRunConvergenceLive(
  gatewayUrl: string,
  workspaceId: WorkspaceId,
  dagRunId: DagRunId,
  options?: OrganizationControlRequestOptions,
): Promise<ConsoleDagRunConvergenceResponse> {
  const raw = await requestControlJson({
    gatewayUrl,
    method: 'GET',
    path: `/diagnostics/console/workspaces/${encodeURIComponent(workspaceId)}/dag-runs/${encodeURIComponent(dagRunId)}/convergence`,
    options,
  });
  return decodeConsoleDagRunConvergenceResponse(raw);
}

export async function fetchOrganizationCollaborationsLive(
  gatewayUrl: string,
  organizationId: string,
  limit: number,
  options?: OrganizationControlRequestOptions,
): Promise<OrganizationCollabListResponse> {
  const raw = await requestControlJson({
    gatewayUrl,
    method: 'GET',
    path: organizationCollaborationsPath(organizationId, limit),
    options,
  });
  return decodeOrganizationCollabListResponse(raw, organizationId);
}

export async function fetchOrganizationCollaborationDetailLive(
  gatewayUrl: string,
  organizationId: string,
  collabSessionId: string,
  options?: OrganizationControlRequestOptions,
): Promise<OrganizationCollabInspection> {
  const raw = await requestControlJson({
    gatewayUrl,
    method: 'GET',
    path: organizationCollaborationDetailPath(organizationId, collabSessionId),
    options,
  });
  return decodeOrganizationCollabInspection(raw, { organizationId, collabSessionId });
}

export async function deleteOrganizationCollaborationLive(
  gatewayUrl: string,
  organizationId: string,
  collabSessionId: string,
  options?: OrganizationControlRequestOptions,
): Promise<DeleteOrganizationCollabResponse> {
  const raw = await requestControlJson({
    gatewayUrl,
    method: 'DELETE',
    path: organizationCollaborationDetailPath(organizationId, collabSessionId),
    options,
  });
  return decodeDeleteOrganizationCollabResponse(raw, { organizationId, collabSessionId });
}
