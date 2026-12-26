import { decodeArray, decodeStringList, enumOf, expectArray, expectBoolean, expectNonEmptyString, expectNumber, expectOptionalField, expectRecord, expectString, field, listOf, nonNegativeInt, nullableField, optionalNullableField, parseJsonText, positiveInt, WireDecodeError } from '../../../shared/decode';
import { parseLocationId, parseLocationRevision, parseScopeRevision, parseWorkspaceId, parseWorkspaceRevision } from '../../../shared/ids';
import type { WorkspaceId } from '../../../shared/ids';
import type { RawSseFrame } from '../sseParser';
import {
  decodeOptionalMountedMcpReceiptList,
  decodeOptionalRunMcpExecutionReceipt,
} from './mcpReceiptDecoders';
import type { BatchDeleteConsoleProjectsResponse, ConsoleChatActionKind, ConsoleChatDeleteResponse, ConsoleChatEvent, ConsoleChatExecutionStatus, ConsoleChatLiveEvent, ConsoleChatMessage, ConsoleChatResponse, ConsoleChatStreamFrame, ConsoleChatStreamStartedEvent, ConsoleItemMeta, ConsoleItemMetaListResponse, ConsoleProjectItem, ConsoleProjectsResponse, EnsureConsoleProjectScopeResponse } from '../types';

function decodeConsoleChatMessage(value: unknown, path: string): ConsoleChatMessage {
  const rec = expectRecord(value, path);
  return {
    messageId: field(rec, 'message_id', path, expectString),
    role: field(rec, 'role', path, enumOf(['user', 'assistant'] as const)),
    content: field(rec, 'content', path, expectString),
    modelId: field(rec, 'model_id', path, expectString),
    effect: field(rec, 'effect', path, expectString),
    fastMode: field(rec, 'fast_mode', path, expectBoolean),
    attachedSkills: field(rec, 'attached_skills', path, decodeStringList),
    createdAtMs: field(rec, 'created_at_ms', path, expectNumber),
  };
}

const CONSOLE_CHAT_EXECUTION_STATUSES: readonly ('completed' | 'unavailable' | 'failed')[] = [
  'completed',
  'unavailable',
  'failed',
];

const CONSOLE_CHAT_ERROR_CODES: readonly Exclude<ConsoleChatResponse['errorCode'], null>[] = [
  'cli_not_found',
  'cli_auth_required',
  'cli_route_unavailable',
  'cli_timeout',
  'cli_failed',
  'cli_output_missing',
  'cli_output_limit',
  'cli_busy',
];

export const CONSOLE_CHAT_ACTION_KINDS: readonly ConsoleChatActionKind[] = [
  'search',
  'files',
  'thinking',
  'writing',
  'tool',
  'lifecycle',
];

function decodeConsoleChatStreamStartedEvent(
  value: unknown,
  path: string,
): ConsoleChatStreamStartedEvent {
  const rec = expectRecord(value, path);
  return {
    threadId: field(rec, 'thread_id', path, expectString),
    provider: field(rec, 'provider', path, expectString),
    modelId: field(rec, 'model_id', path, expectString),
    effect: field(rec, 'effect', path, expectString),
    workspaceBound: field(rec, 'workspace_bound', path, expectBoolean),
    webSearchEnabled: field(rec, 'web_search_enabled', path, expectBoolean),
    mountedMcpServers: decodeOptionalMountedMcpReceiptList(rec, 'mounted_mcp_servers', path),
  };
}

export function decodeConsoleChatLiveEvent(value: unknown, path: string): ConsoleChatLiveEvent {
  const rec = expectRecord(value, path);
  return {
    sequence: field(rec, 'sequence', path, positiveInt),
    eventType: field(rec, 'event_type', path, expectString),
    itemType: nullableField(rec, 'item_type', path, expectString),
    status: nullableField(rec, 'status', path, expectString),
    actionKind: field(rec, 'action_kind', path, enumOf(CONSOLE_CHAT_ACTION_KINDS)),
    actionLabel: field(rec, 'action_label', path, expectString),
    detail: nullableField(rec, 'detail', path, expectString),
    reasoningSummary: nullableField(rec, 'reasoning_summary', path, expectString),
    textPreview: nullableField(rec, 'text_preview', path, expectString),
  };
}

export function decodeConsoleChatStreamFrame(frame: RawSseFrame): ConsoleChatStreamFrame | null {
  if (frame.event === 'keepalive' || frame.event === '') {
    return null;
  }
  if (frame.event === 'started') {
    const parsed = parseJsonText(frame.data, 'diagnostics.consoleChatStream.started');
    return {
      kind: 'started',
      started: decodeConsoleChatStreamStartedEvent(parsed, 'diagnostics.consoleChatStream.started'),
    };
  }
  if (frame.event === 'cli_event') {
    const parsed = parseJsonText(frame.data, 'diagnostics.consoleChatStream.cli_event');
    return {
      kind: 'cli_event',
      event: decodeConsoleChatLiveEvent(parsed, 'diagnostics.consoleChatStream.cli_event'),
    };
  }
  if (frame.event === 'final') {
    const parsed = parseJsonText(frame.data, 'diagnostics.consoleChatStream.final');
    return {
      kind: 'final',
      response: decodeConsoleChatResponse(parsed),
    };
  }
  throw new WireDecodeError(
    'diagnostics.consoleChatStream',
    `unexpected SSE event "${String(frame.event)}"`,
  );
}

export function decodeConsoleChatEvent(value: unknown, path: string): ConsoleChatEvent {
  const rec = expectRecord(value, path);
  return {
    sequence: field(rec, 'sequence', path, nonNegativeInt),
    eventType: field(rec, 'event_type', path, expectString),
    itemType: nullableField(rec, 'item_type', path, expectString),
    status: nullableField(rec, 'status', path, expectString),
  };
}

export function decodeConsoleChatResponse(value: unknown): ConsoleChatResponse {
  const path = 'diagnostics.consoleChat';
  const rec = expectRecord(value, path);
  const executionStatus: ConsoleChatExecutionStatus = expectOptionalField(rec, 'execution_status', path, enumOf(CONSOLE_CHAT_EXECUTION_STATUSES)) ?? 'unknown';
  return {
    threadId: field(rec, 'thread_id', path, expectString),
    turnId: field(rec, 'turn_id', path, expectString),
    reply: field(rec, 'reply', path, expectString),
    modelId: field(rec, 'model_id', path, expectString),
    provider: field(rec, 'provider', path, expectString),
    effect: field(rec, 'effect', path, expectString),
    fastMode: field(rec, 'fast_mode', path, expectBoolean),
    latencyMs: field(rec, 'latency_ms', path, expectNumber),
    createdAtMs: field(rec, 'created_at_ms', path, expectNumber),
    executionStatus,
    reasoningSummary: optionalNullableField(rec, 'reasoning_summary', path, expectString),
    events:
      expectOptionalField(rec, 'events', path, (inner, innerPath) =>
        decodeArray(
          expectArray(inner, innerPath),
          innerPath,
          decodeConsoleChatEvent,
        ),
      ) ?? [],
    errorCode: optionalNullableField(rec, 'error_code', path, enumOf(CONSOLE_CHAT_ERROR_CODES)),
    messages: field(rec, 'messages', path, listOf(decodeConsoleChatMessage)),
    mcpReceipt: decodeOptionalRunMcpExecutionReceipt(rec, 'mcp_receipt', path),
  };
}

export function decodeConsoleChatDeleteResponse(value: unknown): ConsoleChatDeleteResponse {
  const path = 'diagnostics.consoleChatDelete';
  const rec = expectRecord(value, path);
  return {
    threadId: field(rec, 'thread_id', path, expectString),
    deletedMessages: field(rec, 'deleted_messages', path, nonNegativeInt),
  };
}

const CONSOLE_ITEM_META_KINDS = [
  'thread',
  'dag',
  'discussion',
  'workspace',
  'organization',
] as const;

function decodeConsoleItemMeta(value: unknown, path: string): ConsoleItemMeta {
  const rec = expectRecord(value, path);
  return {
    itemKind: field(rec, 'item_kind', path, enumOf(CONSOLE_ITEM_META_KINDS)),
    itemId: field(rec, 'item_id', path, expectString),
    workspaceId: nullableField(rec, 'workspace_id', path, expectString),
    customTitle: nullableField(rec, 'custom_title', path, expectString),
    isFavorite: field(rec, 'is_favorite', path, expectBoolean),
    updatedAtMs: field(rec, 'updated_at_ms', path, nonNegativeInt),
    parent_item_id: optionalNullableField(rec, 'parent_item_id', path, expectString),
    execution_mode: optionalNullableField(rec, 'execution_mode', path, expectString),
  };
}

export function decodeConsoleItemMetaListResponse(value: unknown): ConsoleItemMetaListResponse {
  const path = 'diagnostics.consoleItemMetadata';
  const rec = expectRecord(value, path);
  return {
    items: decodeArray(
      field(rec, 'items', path, expectArray),
      `${path}.items`,
      decodeConsoleItemMeta,
    ),
  };
}

function decodeLowercaseWorkspaceId(value: unknown, path: string): WorkspaceId {
  const id = parseWorkspaceId(value, path);
  if (id !== value) throw new WireDecodeError(path, 'expected lowercase UUID');
  return id;
}

function decodeConsoleProjectItem(value: unknown, path: string): ConsoleProjectItem {
  const rec = expectRecord(value, path);
  return {
    projectId: field(rec, 'project_id', path, parseWorkspaceId),
    workspaceId: field(rec, 'workspace_id', path, decodeLowercaseWorkspaceId),
    displayName: field(rec, 'display_name', path, expectString),
    hostPath: field(rec, 'host_path', path, expectString),
    createdAtMs: field(rec, 'created_at_ms', path, nonNegativeInt),
    updatedAtMs: field(rec, 'updated_at_ms', path, nonNegativeInt),
  };
}

export function decodeConsoleProjectsResponse(value: unknown): ConsoleProjectsResponse {
  const path = 'diagnostics.consoleProjects';
  const rec = expectRecord(value, path);
  return {
    projects: decodeArray(
      field(rec, 'projects', path, expectArray),
      `${path}.projects`,
      decodeConsoleProjectItem,
    ),
  };
}

export function decodeBatchDeleteConsoleProjectsResponse(
  value: unknown,
): BatchDeleteConsoleProjectsResponse {
  const path = 'diagnostics.consoleProjectsBatchDelete';
  const rec = expectRecord(value, path);
  return {
    projects: decodeArray(
      field(rec, 'projects', path, expectArray),
      `${path}.projects`,
      decodeConsoleProjectItem,
    ),
  };
}

export function decodeEnsureConsoleProjectScopeResponse(value: unknown): EnsureConsoleProjectScopeResponse {
  const path = 'diagnostics.ensureConsoleProjectScope';
  const rec = expectRecord(value, path);
  return {
    projectId: field(rec, 'projectId', path, expectNonEmptyString),
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    displayName: field(rec, 'displayName', path, expectString),
    hostPath: field(rec, 'hostPath', path, expectNonEmptyString),
    locationId: field(rec, 'locationId', path, parseLocationId),
    locationRevision: field(rec, 'locationRevision', path, parseLocationRevision),
    workspaceRevision: field(rec, 'workspaceRevision', path, parseWorkspaceRevision),
    locator: field(rec, 'locator', path, expectNonEmptyString),
    scopeRevision: field(rec, 'scopeRevision', path, parseScopeRevision),
    generation: field(rec, 'generation', path, nonNegativeInt),
    active: field(rec, 'active', path, expectBoolean),
  };
}
