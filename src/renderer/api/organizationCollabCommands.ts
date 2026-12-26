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

export type OrganizationCollabRequestJsonFn = (
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  authMode: 'orchestration',
  body: unknown,
  signal?: AbortSignal,
) => Promise<unknown>;

export async function postOrganizationCollaborationLaunch(
  requestJson: OrganizationCollabRequestJsonFn,
  organizationId: string,
  request: OrganizationCollabLaunchRequest,
  signal?: AbortSignal,
): Promise<OrganizationCollabInspection> {
  const path = organizationCollaborationLaunchPath(organizationId);
  const body = buildOrganizationCollabLaunchWireBody(request);
  const raw = await requestJson('POST', path, 'orchestration', body, signal);
  return decodeOrganizationCollabInspection(raw, { organizationId });
}

export async function fetchOrganizationCollaborations(
  requestJson: OrganizationCollabRequestJsonFn,
  organizationId: string,
  limit?: number,
  signal?: AbortSignal,
): Promise<OrganizationCollabListResponse> {
  const path = organizationCollaborationsPath(organizationId, limit);
  const raw = await requestJson('GET', path, 'orchestration', undefined, signal);
  return decodeOrganizationCollabListResponse(raw, organizationId);
}

export async function fetchOrganizationCollaborationDetail(
  requestJson: OrganizationCollabRequestJsonFn,
  organizationId: string,
  collabSessionId: string,
  signal?: AbortSignal,
): Promise<OrganizationCollabInspection> {
  const path = organizationCollaborationDetailPath(organizationId, collabSessionId);
  const raw = await requestJson('GET', path, 'orchestration', undefined, signal);
  return decodeOrganizationCollabInspection(raw, { organizationId, collabSessionId });
}

export async function deleteOrganizationCollaborationCommand(
  requestJson: OrganizationCollabRequestJsonFn,
  organizationId: string,
  collabSessionId: string,
  signal?: AbortSignal,
): Promise<DeleteOrganizationCollabResponse> {
  const path = organizationCollaborationDetailPath(organizationId, collabSessionId);
  const raw = await requestJson('DELETE', path, 'orchestration', undefined, signal);
  return decodeDeleteOrganizationCollabResponse(raw, { organizationId, collabSessionId });
}
