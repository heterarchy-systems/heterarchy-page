import {
  decodeDeleteOrganizationCollabResponse,
  decodeOrganizationCollabInspection,
  decodeOrganizationCollabListResponse,
} from './organizationCollabDecoders';
import type {
  DeleteOrganizationCollabResponse,
  OrganizationCollabInspection,
  OrganizationCollabLaunchRequest,
  OrganizationCollabListResponse,
} from './organizationCollabTypes';
import {
  buildOrganizationCollabLaunchWireBody,
  organizationCollaborationDetailPath,
  organizationCollaborationLaunchPath,
  organizationCollaborationsPath,
} from './organizationCollabWire';
import { type GatewayRequestJsonFn } from './clients/clientContext';

export async function postOrganizationCollaborationLaunch(
  requestJson: GatewayRequestJsonFn,
  organizationId: string,
  request: OrganizationCollabLaunchRequest,
  signal?: AbortSignal,
): Promise<OrganizationCollabInspection> {
  const path = organizationCollaborationLaunchPath(organizationId);
  const body = buildOrganizationCollabLaunchWireBody(request);
  const raw = await requestJson('POST', path, body, signal);
  return decodeOrganizationCollabInspection(raw, { organizationId });
}

export async function fetchOrganizationCollaborations(
  requestJson: GatewayRequestJsonFn,
  organizationId: string,
  limit?: number,
  signal?: AbortSignal,
): Promise<OrganizationCollabListResponse> {
  const path = organizationCollaborationsPath(organizationId, limit);
  const raw = await requestJson('GET', path, undefined, signal);
  return decodeOrganizationCollabListResponse(raw, organizationId);
}

export async function fetchOrganizationCollaborationDetail(
  requestJson: GatewayRequestJsonFn,
  organizationId: string,
  collabSessionId: string,
  signal?: AbortSignal,
): Promise<OrganizationCollabInspection> {
  const path = organizationCollaborationDetailPath(organizationId, collabSessionId);
  const raw = await requestJson('GET', path, undefined, signal);
  return decodeOrganizationCollabInspection(raw, { organizationId, collabSessionId });
}

export async function deleteOrganizationCollaborationCommand(
  requestJson: GatewayRequestJsonFn,
  organizationId: string,
  collabSessionId: string,
  signal?: AbortSignal,
): Promise<DeleteOrganizationCollabResponse> {
  const path = organizationCollaborationDetailPath(organizationId, collabSessionId);
  const raw = await requestJson('DELETE', path, undefined, signal);
  return decodeDeleteOrganizationCollabResponse(raw, { organizationId, collabSessionId });
}
