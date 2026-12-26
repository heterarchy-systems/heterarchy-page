// Domain client (forgeClient) — split from src/renderer/api/gatewayClient.ts.

import { CanonicalRpcMethod } from '../../../shared/executionContracts';
import { createRequestId } from '../../../shared/ids';
import { decodeForgeLocationList, decodeForgeWorkspaceList } from '../decoders';
import type { LocationId, LocationRevision } from '../../../shared/ids';
import type { ForgeLocationEntry, ForgeWorkspaceEntry } from '../types';
import type { GatewayClientContext } from './clientContext';

export async function listForgeLocations(ctx: GatewayClientContext, signal?: AbortSignal): Promise<readonly ForgeLocationEntry[]> {
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: CanonicalRpcMethod.LOCATION_LIST,
      payload: {},
    };
    const raw = await ctx.requestJson('POST', '/forges/locations/list', body, signal);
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
      body,
      signal,
    );
    return decodeForgeWorkspaceList(raw);
  }
