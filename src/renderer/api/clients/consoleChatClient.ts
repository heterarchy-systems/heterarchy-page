// Domain client (consoleChatClient) — split from src/renderer/api/gatewayClient.ts.

import { WireDecodeError } from '../../../shared/decode';
import { decodeBatchDeleteConsoleProjectsResponse, decodeConsoleChatDeleteResponse, decodeConsoleChatResponse, decodeConsoleChatStreamFrame, decodeConsoleItemMetaListResponse, decodeConsoleNotificationItem, decodeConsoleNotificationListResponse, decodeConsoleNotificationMutationResponse, decodeConsoleNotificationStreamFrame, decodeConsoleNotificationTriageResponse, decodeConsoleProjectsResponse, decodeEnsureConsoleProjectScopeResponse } from '../decoders';
import { GatewayHttpError, extractGatewayError } from '../gatewayErrors';
import { decodeConsoleMediaUploadResponse } from '../mediaClientHelpers';
import { buildPublishNotificationWireBody, toWireNotificationCategory } from '../notificationTypes';
import { decodeScopeReadback } from '../projectScopeReadback';
import { readSseFrames } from '../sseParser';
import type { ScopeReadback } from '../projectScopeReadback';
import type { BatchDeleteConsoleProjectsResponse, ConsoleChatDeleteResponse, ConsoleChatLiveEvent, ConsoleChatRequest, ConsoleChatResponse, ConsoleChatStreamStartedEvent, ConsoleItemMetaListResponse, ConsoleMediaUploadItemRequest, ConsoleMediaUploadResponse, ConsoleNotificationItem, ConsoleNotificationListResponse, ConsoleNotificationMutationResponse, ConsoleNotificationPubSubEvent, ConsoleNotificationTriageResponse, ConsoleProjectItem, ConsoleProjectsResponse, EnsureConsoleProjectScopeResponse, PublishConsoleNotificationRequest, TriageConsoleNotificationsRequest, UpsertConsoleItemMetaRequest, UpsertConsoleProjectRequest } from '../types';
import type { GatewayClientContext } from './clientContext';

function buildConsoleChatWireBody(request: ConsoleChatRequest): Record<string, unknown> {
    return {
      thread_id: request.threadId,
      workspace_id: request.workspaceId,
      workspace_name: request.workspaceName,
      ...(request.workspacePath !== undefined && request.workspacePath !== null
        ? { workspace_path: request.workspacePath }
        : {}),
      message: request.message,
      model_id: request.modelId,
      provider: request.provider,
      effect: request.effect,
      fast_mode: request.fastMode,
      ...(request.enableWebSearch !== undefined
        ? { enable_web_search: request.enableWebSearch }
        : {}),
      attached_skills: request.attachedSkills,
      ...(request.imagePaths !== undefined && request.imagePaths.length > 0
        ? { image_paths: request.imagePaths }
        : {}),
      approval_mode: request.approvalMode,
    };
  }

export async function uploadConsoleMedia(ctx: GatewayClientContext, images: readonly ConsoleMediaUploadItemRequest[], signal?: AbortSignal): Promise<ConsoleMediaUploadResponse> {
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/media',
      'none',
      { images },
      signal,
    );
    return decodeConsoleMediaUploadResponse(raw, ctx.baseUrl);
  }

export async function sendConsoleChat(ctx: GatewayClientContext, request: ConsoleChatRequest, signal?: AbortSignal): Promise<ConsoleChatResponse> {
    const wireBody = buildConsoleChatWireBody(request);
    const raw = await ctx.requestJson('POST', '/diagnostics/console/chat', 'none', wireBody, signal);
    return decodeConsoleChatResponse(raw);
  }

export async function sendConsoleChatStream(
  ctx: GatewayClientContext,
  request: ConsoleChatRequest,
  onLiveEvent?: (event: ConsoleChatLiveEvent) => void,
  signal?: AbortSignal,
  onStarted?: (started: ConsoleChatStreamStartedEvent) => void,
): Promise<ConsoleChatResponse> {
    const wireBody = buildConsoleChatWireBody(request);
    const url = `${ctx.baseUrl}/diagnostics/console/chat/stream`;
    const response = await ctx.performFetch(
      url,
      {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(wireBody),
      },
      signal,
    );
    if (response.status === 404 || response.status === 405) {
      return sendConsoleChat(ctx, request, signal);
    }
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(response.status, 'EMPTY_STREAM', 'SSE response body was null');
    }
    let finalResponse: ConsoleChatResponse | null = null;
    for await (const rawFrame of readSseFrames(response.body, signal)) {
      const decoded = decodeConsoleChatStreamFrame(rawFrame);
      if (decoded === null) {
        continue;
      }
      if (decoded.kind === 'started') {
        onStarted?.(decoded.started);
      } else if (decoded.kind === 'cli_event') {
        onLiveEvent?.(decoded.event);
      } else {
        finalResponse = decoded.response;
      }
    }
    if (signal?.aborted === true) {
      throw new DOMException('The operation was aborted.', 'AbortError');
    }
    if (finalResponse === null) {
      throw new GatewayHttpError(
        502,
        'STREAM_ENDED_WITHOUT_FINAL',
        'Console chat SSE stream closed without emitting a final response',
      );
    }
    return finalResponse;
  }

export async function getConsoleChat(ctx: GatewayClientContext, threadId: string, signal?: AbortSignal): Promise<ConsoleChatResponse> {
    const raw = await ctx.requestJson(
      'GET',
      `/diagnostics/console/chat/${encodeURIComponent(threadId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeConsoleChatResponse(raw);
  }

export async function deleteConsoleChatThread(ctx: GatewayClientContext, threadId: string, signal?: AbortSignal): Promise<ConsoleChatDeleteResponse> {
    const raw = await ctx.requestJson(
      'DELETE',
      `/diagnostics/console/chat/${encodeURIComponent(threadId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeConsoleChatDeleteResponse(raw);
  }

export async function fetchConsoleItemMetadata(ctx: GatewayClientContext, signal?: AbortSignal): Promise<ConsoleItemMetaListResponse> {
    const raw = await ctx.requestJson(
      'GET',
      '/diagnostics/console/item-metadata',
      'none',
      undefined,
      signal,
    );
    return decodeConsoleItemMetaListResponse(raw);
  }

export async function upsertConsoleItemMetadata(ctx: GatewayClientContext, request: UpsertConsoleItemMetaRequest, signal?: AbortSignal): Promise<ConsoleItemMetaListResponse> {
    const wireBody: Record<string, unknown> = {
      item_kind: request.itemKind,
      item_id: request.itemId,
      ...(request.workspaceId !== undefined ? { workspace_id: request.workspaceId } : {}),
      ...(request.customTitle !== undefined ? { custom_title: request.customTitle } : {}),
      ...(request.isFavorite !== undefined ? { is_favorite: request.isFavorite } : {}),
      ...(request.parent_item_id !== undefined ? { parent_item_id: request.parent_item_id } : {}),
      ...(request.execution_mode !== undefined ? { execution_mode: request.execution_mode } : {}),
    };
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/item-metadata',
      'none',
      wireBody,
      signal,
    );
    return decodeConsoleItemMetaListResponse(raw);
  }

export async function fetchConsoleProjects(ctx: GatewayClientContext, signal?: AbortSignal): Promise<ConsoleProjectsResponse> {
    const raw = await ctx.requestJson(
      'GET',
      '/diagnostics/console/projects',
      'none',
      undefined,
      signal,
    );
    return decodeConsoleProjectsResponse(raw);
  }

export async function upsertConsoleProject(ctx: GatewayClientContext, request: UpsertConsoleProjectRequest, signal?: AbortSignal): Promise<ConsoleProjectsResponse> {
    const wireBody: Record<string, unknown> = {
      ...(request.projectId !== undefined ? { project_id: request.projectId } : {}),
      display_name: request.displayName,
      host_path: request.hostPath,
    };
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/projects',
      'none',
      wireBody,
      signal,
    );
    return decodeConsoleProjectsResponse(raw);
  }

export async function batchDeleteConsoleProjects(ctx: GatewayClientContext, projectIds: readonly string[], signal?: AbortSignal, expected?: ConsoleProjectItem): Promise<BatchDeleteConsoleProjectsResponse> {
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/projects/batch-delete',
      'none',
      {
        project_ids: projectIds,
        ...(expected === undefined ? {} : {
          expected_project: {
            project_id: expected.projectId,
            workspace_id: expected.workspaceId,
            display_name: expected.displayName,
            host_path: expected.hostPath,
          },
        }),
      },
      signal,
    );
    return decodeBatchDeleteConsoleProjectsResponse(raw);
  }

export async function readProjectScopeAttempt(ctx: GatewayClientContext, project: ConsoleProjectItem, signal: AbortSignal): Promise<ScopeReadback | null> {
    const query = new URLSearchParams({ project_id: project.projectId, limit: '1' });
    const raw = await ctx.requestJson(
      'GET', `/diagnostics/console/projects/scope-intents?${query.toString()}`, 'orchestration', undefined, signal,
    );
    return decodeScopeReadback(raw, project);
  }

export async function ensureConsoleProjectScope(ctx: GatewayClientContext, projectId: string, signal?: AbortSignal): Promise<EnsureConsoleProjectScopeResponse> {
    const raw = await ctx.requestJson(
      'POST',
      `/diagnostics/console/projects/${encodeURIComponent(projectId)}/ensure-scope`,
      'none',
      undefined,
      signal,
    );
    const scope = decodeEnsureConsoleProjectScopeResponse(raw);
    if (scope.projectId !== projectId) throw new WireDecodeError('projectScope.projectId', 'unexpected project');
    return scope;
  }

export async function listConsoleNotifications(ctx: GatewayClientContext, signal?: AbortSignal): Promise<ConsoleNotificationListResponse> {
    const raw = await ctx.requestJson(
      'GET',
      '/diagnostics/console/notifications',
      'none',
      undefined,
      signal,
    );
    return decodeConsoleNotificationListResponse(raw);
  }

export async function publishConsoleNotification(ctx: GatewayClientContext, request: PublishConsoleNotificationRequest, signal?: AbortSignal): Promise<ConsoleNotificationItem> {
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/notifications',
      'none',
      buildPublishNotificationWireBody(request),
      signal,
    );
    return decodeConsoleNotificationItem(raw);
  }

export async function triageConsoleNotifications(ctx: GatewayClientContext, request: TriageConsoleNotificationsRequest, signal?: AbortSignal): Promise<ConsoleNotificationTriageResponse> {
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/notifications/triage',
      'none',
      {
        action: request.action,
        ...(request.notificationIds !== undefined
          ? { notificationIds: request.notificationIds }
          : {}),
        ...(request.category !== undefined
          ? { category: toWireNotificationCategory(request.category) }
          : {}),
        ...(request.projectId !== undefined ? { projectId: request.projectId } : {}),
      },
      signal,
    );
    return decodeConsoleNotificationTriageResponse(raw);
  }

export async function markConsoleNotificationRead(ctx: GatewayClientContext, notificationId: string, signal?: AbortSignal): Promise<ConsoleNotificationMutationResponse> {
    const raw = await ctx.requestJson(
      'POST',
      `/diagnostics/console/notifications/${encodeURIComponent(notificationId)}/read`,
      'none',
      {},
      signal,
    );
    return decodeConsoleNotificationMutationResponse(raw);
  }

export async function markAllConsoleNotificationsRead(ctx: GatewayClientContext, signal?: AbortSignal): Promise<ConsoleNotificationMutationResponse> {
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/notifications/read-all',
      'none',
      {},
      signal,
    );
    return decodeConsoleNotificationMutationResponse(raw);
  }

export async function deleteConsoleNotification(ctx: GatewayClientContext, notificationId: string, signal?: AbortSignal): Promise<ConsoleNotificationMutationResponse> {
    const raw = await ctx.requestJson(
      'DELETE',
      `/diagnostics/console/notifications/${encodeURIComponent(notificationId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeConsoleNotificationMutationResponse(raw);
  }

export async function clearConsoleNotifications(ctx: GatewayClientContext, signal?: AbortSignal): Promise<ConsoleNotificationMutationResponse> {
    const raw = await ctx.requestJson(
      'DELETE',
      '/diagnostics/console/notifications',
      'none',
      undefined,
      signal,
    );
    return decodeConsoleNotificationMutationResponse(raw);
  }

export async function streamConsoleNotifications(ctx: GatewayClientContext, onEvent: (event: ConsoleNotificationPubSubEvent) => void, signal?: AbortSignal): Promise<void> {
    const url = `${ctx.baseUrl}/diagnostics/console/notifications/stream`;
    const response = await ctx.performFetch(
      url,
      {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
        },
      },
      signal,
    );
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(response.status, 'EMPTY_STREAM', 'SSE response body was null');
    }
    for await (const rawFrame of readSseFrames(response.body, signal)) {
      const decoded = decodeConsoleNotificationStreamFrame(rawFrame);
      if (decoded !== null) {
        onEvent(decoded);
      }
    }
  }
