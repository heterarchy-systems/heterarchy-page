// Domain client (forgeClient) — split from src/renderer/api/gatewayClient.ts.

import { CanonicalRpcMethod } from '../../../shared/executionContracts';
import { createRequestId } from '../../../shared/ids';
import { decodeForgeActivityListEnvelope, decodeForgeDagCurrentEnvelope, decodeForgeDagProgressResponse, decodeForgeGoalListResponse, decodeForgeLocationList, decodeForgeWorkspaceList, decodeForgeWriterLeaseGetEnvelope } from '../decoders';
import type { GoalId, LocationId, LocationRevision } from '../../../shared/ids';
import type { ForgeActivityListPayload, ForgeActivityListResult, ForgeDagCurrentResult, ForgeDagProgressRequest, ForgeDagProgressResponse, ForgeDashboardScope, ForgeGoalListRequest, ForgeGoalListResponse, ForgeLocationEntry, ForgeWorkspaceEntry, ForgeWorkspaceScope, ForgeWriterLeaseGetRequest, ForgeWriterLeaseGetResult } from '../types';
import type { GatewayClientContext } from './clientContext';

export async function listForgeLocations(ctx: GatewayClientContext, signal?: AbortSignal): Promise<readonly ForgeLocationEntry[]> {
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: CanonicalRpcMethod.LOCATION_LIST,
      payload: {},
    };
    const raw = await ctx.requestJson('POST', '/forges/locations/list', 'forge', body, signal);
    return decodeForgeLocationList(raw);
  }

export async function listForgeWorkspaceScopeSnapshot(ctx: GatewayClientContext, locationId: LocationId, expectedRevision: LocationRevision, signal?: AbortSignal): Promise<readonly ForgeWorkspaceEntry[]> {
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: CanonicalRpcMethod.WORKSPACE_SCOPE_SNAPSHOT,
      payload: {
        location_id: locationId,
        expected_revision: expectedRevision,
      },
    };
    const raw = await ctx.requestJson(
      'POST',
      '/forges/workspaces/scope-snapshot',
      'forge',
      body,
      signal,
    );
    return decodeForgeWorkspaceList(raw);
  }

export async function listForgeWorkspaces(ctx: GatewayClientContext, locationId: LocationId, expectedRevision: LocationRevision, signal?: AbortSignal): Promise<readonly ForgeWorkspaceEntry[]> {
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: CanonicalRpcMethod.WORKSPACE_LIST_LEGACY,
      payload: {
        location_id: locationId,
        expected_revision: expectedRevision,
      },
    };
    const raw = await ctx.requestJson('POST', '/forges/workspaces/list', 'forge', body, signal);
    return decodeForgeWorkspaceList(raw);
  }

export async function listForgeActivities(ctx: GatewayClientContext, payload: ForgeActivityListPayload, signal?: AbortSignal): Promise<ForgeActivityListResult> {
    const boundedLimit =
      payload.limit !== undefined && Number.isSafeInteger(payload.limit) && payload.limit > 0
        ? Math.min(256, payload.limit)
        : 32;
    const requestPayload = {
      locator: payload.locator,
      workspace_id: payload.workspace_id,
      workspace_revision: Number(payload.workspace_revision),
      limit: boundedLimit,
    };
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: CanonicalRpcMethod.ACTIVITY_LIST,
      payload: requestPayload,
    };
    const raw = await ctx.requestJson('POST', '/forges/activities/list', 'forge', body, signal);
    return decodeForgeActivityListEnvelope(raw, requestPayload);
  }

export async function listForgeGoals(ctx: GatewayClientContext, request: ForgeGoalListRequest, signal?: AbortSignal): Promise<ForgeGoalListResponse> {
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 100) {
      throw new RangeError('Forge Goal list limit must be a safe integer between 1 and 100');
    }
    const scope: ForgeDashboardScope = {
      workspaceId: request.scope.workspaceId,
      locationId: request.scope.locationId,
      locationRevision: request.scope.locationRevision,
      workspaceRevision: request.scope.workspaceRevision,
      locator: request.scope.locator,
    };
    const raw = await ctx.requestJson(
      'POST',
      `/orchestrations/workspaces/${request.scope.workspaceId}/forge/goal-list`,
      'orchestration',
      {
        scope,
        sessionId: request.sessionId,
        activityId: request.activityId,
        limit: request.limit,
      },
      signal,
    );
    return decodeForgeGoalListResponse(raw, request.scope.workspaceId);
  }

export async function readForgeDagProgress(ctx: GatewayClientContext, request: ForgeDagProgressRequest, signal?: AbortSignal): Promise<ForgeDagProgressResponse> {
    const scope: ForgeDashboardScope = {
      workspaceId: request.scope.workspaceId,
      locationId: request.scope.locationId,
      locationRevision: request.scope.locationRevision,
      workspaceRevision: request.scope.workspaceRevision,
      locator: request.scope.locator,
    };
    const raw = await ctx.requestJson(
      'POST',
      `/orchestrations/workspaces/${request.scope.workspaceId}/forge/dag-progress`,
      'orchestration',
      {
        scope,
        sessionId: request.sessionId,
        activityId: request.activityId,
        goalId: request.goalId,
      },
      signal,
    );
    return decodeForgeDagProgressResponse(raw, {
      workspaceId: request.scope.workspaceId,
      activityId: request.activityId,
      goalId: request.goalId,
    });
  }

export async function readCurrentDag(ctx: GatewayClientContext, scope: ForgeWorkspaceScope, goalId: GoalId, signal?: AbortSignal): Promise<ForgeDagCurrentResult> {
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: 'dag.read_current',
      payload: {
        scope,
        goal_id: goalId,
      },
    };
    const raw = await ctx.requestJson('POST', '/forges/dags/current', 'forge', body, signal);
    return decodeForgeDagCurrentEnvelope(raw);
  }

export async function readForgeWriterLease(ctx: GatewayClientContext, request: ForgeWriterLeaseGetRequest, signal?: AbortSignal): Promise<ForgeWriterLeaseGetResult> {
    if (!Number.isSafeInteger(request.expectedRevision) || request.expectedRevision <= 0) {
      throw new RangeError('Writer lease expected revision must be a positive safe integer');
    }
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: CanonicalRpcMethod.WRITER_LEASE_GET,
      payload: {
        scope: request.scope,
        writer_lease_id: request.writerLeaseId,
        expected_revision: request.expectedRevision,
      },
    };
    const raw = await ctx.requestJson(
      'POST',
      '/forges/writer-leases/get',
      'forge',
      body,
      signal,
    );
    return decodeForgeWriterLeaseGetEnvelope(raw, request);
  }
