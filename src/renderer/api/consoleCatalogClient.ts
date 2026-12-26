import {
  decodeSchedulesResponse,
  decodeSkillPackagesResponse,
} from './decoders';
import { buildCreateScheduleWireBody } from './scheduledWireHelpers';
import type {
  CreateScheduleRequest,
  SchedulesResponse,
  SkillPackagesResponse,
  UpsertSkillPackageRequest,
} from './types';
import { type GatewayRequestJsonFn } from './clients/clientContext';

export async function fetchConsoleSkillPackages(
  req: GatewayRequestJsonFn,
  signal?: AbortSignal,
): Promise<SkillPackagesResponse> {
  return decodeSkillPackagesResponse(
    await req('GET', '/diagnostics/console/skill-packages', undefined, signal),
  );
}

export async function upsertConsoleSkillPackage(
  req: GatewayRequestJsonFn,
  request: UpsertSkillPackageRequest,
  signal?: AbortSignal,
): Promise<SkillPackagesResponse> {
  return decodeSkillPackagesResponse(
    await req(
      'POST',
      '/diagnostics/console/skill-packages',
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
  req: GatewayRequestJsonFn,
  packageId: string,
  signal?: AbortSignal,
): Promise<SkillPackagesResponse> {
  return decodeSkillPackagesResponse(
    await req(
      'DELETE',
      `/diagnostics/console/skill-packages/${encodeURIComponent(packageId)}`,
      undefined,
      signal,
    ),
  );
}

export async function fetchConsoleSchedules(
  req: GatewayRequestJsonFn,
  signal?: AbortSignal,
): Promise<SchedulesResponse> {
  return decodeSchedulesResponse(
    await req('GET', '/diagnostics/console/schedules', undefined, signal),
  );
}

export async function createConsoleSchedule(
  req: GatewayRequestJsonFn,
  request: CreateScheduleRequest,
  signal?: AbortSignal,
): Promise<SchedulesResponse> {
  return decodeSchedulesResponse(
    await req(
      'POST',
      '/diagnostics/console/schedules',
      buildCreateScheduleWireBody(request),
      signal,
    ),
  );
}

export async function toggleConsoleSchedule(
  req: GatewayRequestJsonFn,
  scheduleId: string,
  enabled: boolean,
  signal?: AbortSignal,
): Promise<SchedulesResponse> {
  return decodeSchedulesResponse(
    await req(
      'PATCH',
      `/diagnostics/console/schedules/${encodeURIComponent(scheduleId)}`,
      { enabled },
      signal,
    ),
  );
}
