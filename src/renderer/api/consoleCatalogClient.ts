import {
  decodeMcpConnectionsResponse,
  decodeSchedulesResponse,
  decodeSkillPackagesResponse,
} from './decoders';
import { buildCreateScheduleWireBody } from './scheduledWireHelpers';
import type {
  CreateScheduleRequest,
  McpConnectionsResponse,
  SchedulesResponse,
  SkillPackagesResponse,
  UpsertMcpConnectionRequest,
  UpsertSkillPackageRequest,
} from './types';

export type ConsoleCatalogRequestJsonFn = (
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  authMode: 'none',
  body: unknown,
  signal?: AbortSignal,
) => Promise<unknown>;

export async function fetchConsoleMcpConnections(
  req: ConsoleCatalogRequestJsonFn,
  signal?: AbortSignal,
): Promise<McpConnectionsResponse> {
  return decodeMcpConnectionsResponse(
    await req('GET', '/diagnostics/console/mcp-connections', 'none', undefined, signal),
  );
}

export async function upsertConsoleMcpConnection(
  req: ConsoleCatalogRequestJsonFn,
  request: UpsertMcpConnectionRequest,
  signal?: AbortSignal,
): Promise<McpConnectionsResponse> {
  return decodeMcpConnectionsResponse(
    await req(
      'POST',
      '/diagnostics/console/mcp-connections',
      'none',
      {
        id: request.id,
        name: request.name,
        description: request.description,
        transport: request.transport,
        endpoint: request.endpoint,
        auth_kind: request.authKind,
        target: request.target,
      },
      signal,
    ),
  );
}

export async function fetchConsoleSkillPackages(
  req: ConsoleCatalogRequestJsonFn,
  signal?: AbortSignal,
): Promise<SkillPackagesResponse> {
  return decodeSkillPackagesResponse(
    await req('GET', '/diagnostics/console/skill-packages', 'none', undefined, signal),
  );
}

export async function upsertConsoleSkillPackage(
  req: ConsoleCatalogRequestJsonFn,
  request: UpsertSkillPackageRequest,
  signal?: AbortSignal,
): Promise<SkillPackagesResponse> {
  return decodeSkillPackagesResponse(
    await req(
      'POST',
      '/diagnostics/console/skill-packages',
      'none',
      {
        package_id: request.packageId,
        display_name: request.displayName,
        description: request.description,
        skill_ids: request.skillIds,
      },
      signal,
    ),
  );
}

export async function deleteConsoleSkillPackage(
  req: ConsoleCatalogRequestJsonFn,
  packageId: string,
  signal?: AbortSignal,
): Promise<SkillPackagesResponse> {
  return decodeSkillPackagesResponse(
    await req(
      'DELETE',
      `/diagnostics/console/skill-packages/${encodeURIComponent(packageId)}`,
      'none',
      undefined,
      signal,
    ),
  );
}

export async function fetchConsoleSchedules(
  req: ConsoleCatalogRequestJsonFn,
  signal?: AbortSignal,
): Promise<SchedulesResponse> {
  return decodeSchedulesResponse(
    await req('GET', '/diagnostics/console/schedules', 'none', undefined, signal),
  );
}

export async function createConsoleSchedule(
  req: ConsoleCatalogRequestJsonFn,
  request: CreateScheduleRequest,
  signal?: AbortSignal,
): Promise<SchedulesResponse> {
  return decodeSchedulesResponse(
    await req(
      'POST',
      '/diagnostics/console/schedules',
      'none',
      buildCreateScheduleWireBody(request),
      signal,
    ),
  );
}

export async function toggleConsoleSchedule(
  req: ConsoleCatalogRequestJsonFn,
  scheduleId: string,
  enabled: boolean,
  signal?: AbortSignal,
): Promise<SchedulesResponse> {
  return decodeSchedulesResponse(
    await req(
      'PATCH',
      `/diagnostics/console/schedules/${encodeURIComponent(scheduleId)}`,
      'none',
      { enabled },
      signal,
    ),
  );
}
