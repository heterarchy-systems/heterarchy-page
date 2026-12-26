import {
  decodeStringList,
  expectNonEmptyString,
  expectRecord,
  field,
} from '../../shared/decode';
import {
  normalizeBaseUrl,
  resolveBrowserGatewayClientOptions,
} from './gatewayErrors';
import { requestJsonFrom } from './consoleJsonRequest';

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

function decodeStopOrganizationTeamResponse(value: unknown): StopOrganizationTeamResponse {
  const path = 'organizationControl.stopTeam';
  const rec = expectRecord(value, path);
  return {
    organization_id: field(rec, 'organization_id', path, expectNonEmptyString),
    team_id: field(rec, 'team_id', path, expectNonEmptyString),
    aborted_dag_run_ids: field(rec, 'aborted_dag_run_ids', path, decodeStringList),
    paused_schedule_ids: field(rec, 'paused_schedule_ids', path, decodeStringList),
  };
}

function decodeStopEntireOrganizationResponse(value: unknown): StopEntireOrganizationResponse {
  const path = 'organizationControl.stopOrganization';
  const rec = expectRecord(value, path);
  return {
    organization_id: field(rec, 'organization_id', path, expectNonEmptyString),
    aborted_dag_run_ids: field(rec, 'aborted_dag_run_ids', path, decodeStringList),
    paused_schedule_ids: field(rec, 'paused_schedule_ids', path, decodeStringList),
  };
}

function requestStop(
  gatewayUrl: string,
  path: string,
  pauseSchedules: boolean,
): Promise<unknown> {
  return requestJsonFrom(
    normalizeBaseUrl(resolveBrowserGatewayClientOptions(gatewayUrl).baseUrl),
    'POST',
    path,
    { pause_schedules: pauseSchedules },
    undefined,
  );
}

/** Stops all open DAG runs for a single organization team and optionally pauses its schedules. */
export async function stopOrganizationTeam(
  gatewayUrl: string,
  organizationId: string,
  teamId: string,
  pauseSchedules = false,
): Promise<StopOrganizationTeamResponse> {
  const raw = await requestStop(
    gatewayUrl,
    `/diagnostics/console/organizations/${encodeURIComponent(organizationId)}/teams/${encodeURIComponent(teamId)}/stop`,
    pauseSchedules,
  );
  return decodeStopOrganizationTeamResponse(raw);
}

/** Emergency stop for all open DAG runs and schedules across an entire organization. */
export async function stopEntireOrganization(
  gatewayUrl: string,
  organizationId: string,
  pauseSchedules = true,
): Promise<StopEntireOrganizationResponse> {
  const raw = await requestStop(
    gatewayUrl,
    `/diagnostics/console/organizations/${encodeURIComponent(organizationId)}/stop`,
    pauseSchedules,
  );
  return decodeStopEntireOrganizationResponse(raw);
}
