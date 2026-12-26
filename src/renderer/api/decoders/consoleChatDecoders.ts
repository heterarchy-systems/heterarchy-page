// Domain decoders (consoleChatDecoders) — split from src/renderer/api/decoders.ts.

import { WireDecodeError, decodeArray, expectArray, expectBoolean, expectEnum, expectInteger, expectNonEmptyString, expectNullable, expectNumber, expectOptionalField, expectRecord, expectString, parseJsonText, requireField } from '../../../shared/decode';
import { parseLocationId, parseLocationRevision, parseScopeRevision, parseWorkspaceId, parseWorkspaceRevision } from '../../../shared/ids';
import type { WorkspaceId } from '../../../shared/ids';
import type { RawSseFrame } from '../sseParser';
import {
  decodeOptionalMountedMcpReceiptList,
  decodeOptionalRunMcpExecutionReceipt,
} from './mcpReceiptDecoders';
import type { BatchDeleteConsoleProjectsResponse, ConsoleChatActionKind, ConsoleChatDeleteResponse, ConsoleChatEvent, ConsoleChatExecutionStatus, ConsoleChatLiveEvent, ConsoleChatMessage, ConsoleChatResponse, ConsoleChatStreamFrame, ConsoleChatStreamStartedEvent, ConsoleItemMeta, ConsoleItemMetaListResponse, ConsoleProjectItem, ConsoleProjectsResponse, EnsureConsoleProjectScopeResponse } from '../types';

export function decodeStringList(value: unknown, path: string): readonly string[] {
  return decodeArray(value, path, expectString);
}

export function requireNullableField<T>(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  decoder: (inner: unknown, innerPath: string) => T,
): T | null {
  return expectNullable(requireField(rec, key, path), `${path}.${key}`, decoder);
}

export function optionalNullableField<T>(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  decoder: (inner: unknown, innerPath: string) => T,
): T | null {
  const decoded = expectOptionalField(rec, key, path, (inner, innerPath) =>
    expectNullable(inner, innerPath, decoder),
  );
  return decoded ?? null;
}

function decodeConsoleChatMessage(value: unknown, path: string): ConsoleChatMessage {
  const rec = expectRecord(value, path);
  return {
    messageId: expectString(requireField(rec, 'message_id', path), `${path}.message_id`),
    role: expectEnum(requireField(rec, 'role', path), `${path}.role`, ['user', 'assistant'] as const),
    content: expectString(requireField(rec, 'content', path), `${path}.content`),
    modelId: expectString(requireField(rec, 'model_id', path), `${path}.model_id`),
    effect: expectString(requireField(rec, 'effect', path), `${path}.effect`),
    fastMode: expectBoolean(requireField(rec, 'fast_mode', path), `${path}.fast_mode`),
    attachedSkills: decodeStringList(
      requireField(rec, 'attached_skills', path),
      `${path}.attached_skills`,
    ),
    createdAtMs: expectNumber(requireField(rec, 'created_at_ms', path), `${path}.created_at_ms`),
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
    threadId: expectString(requireField(rec, 'thread_id', path), `${path}.thread_id`),
    provider: expectString(requireField(rec, 'provider', path), `${path}.provider`),
    modelId: expectString(requireField(rec, 'model_id', path), `${path}.model_id`),
    effect: expectString(requireField(rec, 'effect', path), `${path}.effect`),
    workspaceBound: expectBoolean(
      requireField(rec, 'workspace_bound', path),
      `${path}.workspace_bound`,
    ),
    webSearchEnabled: expectBoolean(
      requireField(rec, 'web_search_enabled', path),
      `${path}.web_search_enabled`,
    ),
    mountedMcpServers: decodeOptionalMountedMcpReceiptList(rec, 'mounted_mcp_servers', path),
  };
}

export function decodeConsoleChatLiveEvent(value: unknown, path: string): ConsoleChatLiveEvent {
  const rec = expectRecord(value, path);
  return {
    sequence: expectInteger(requireField(rec, 'sequence', path), `${path}.sequence`, { min: 1 }),
    eventType: expectString(requireField(rec, 'event_type', path), `${path}.event_type`),
    itemType: requireNullableField(rec, 'item_type', path, expectString),
    status: requireNullableField(rec, 'status', path, expectString),
    actionKind: expectEnum(
      requireField(rec, 'action_kind', path),
      `${path}.action_kind`,
      CONSOLE_CHAT_ACTION_KINDS,
    ),
    actionLabel: expectString(requireField(rec, 'action_label', path), `${path}.action_label`),
    detail: requireNullableField(rec, 'detail', path, expectString),
    reasoningSummary: requireNullableField(rec, 'reasoning_summary', path, expectString),
    textPreview: requireNullableField(rec, 'text_preview', path, expectString),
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
    sequence: expectInteger(requireField(rec, 'sequence', path), `${path}.sequence`, { min: 0 }),
    eventType: expectString(requireField(rec, 'event_type', path), `${path}.event_type`),
    itemType: requireNullableField(rec, 'item_type', path, expectString),
    status: requireNullableField(rec, 'status', path, expectString),
  };
}

export function decodeConsoleChatResponse(value: unknown): ConsoleChatResponse {
  const path = 'diagnostics.consoleChat';
  const rec = expectRecord(value, path);
  const executionStatus: ConsoleChatExecutionStatus =
    expectOptionalField(rec, 'execution_status', path, (inner, innerPath) =>
      expectEnum(inner, innerPath, CONSOLE_CHAT_EXECUTION_STATUSES),
    ) ?? 'unknown';
  return {
    threadId: expectString(requireField(rec, 'thread_id', path), `${path}.thread_id`),
    turnId: expectString(requireField(rec, 'turn_id', path), `${path}.turn_id`),
    reply: expectString(requireField(rec, 'reply', path), `${path}.reply`),
    modelId: expectString(requireField(rec, 'model_id', path), `${path}.model_id`),
    provider: expectString(requireField(rec, 'provider', path), `${path}.provider`),
    effect: expectString(requireField(rec, 'effect', path), `${path}.effect`),
    fastMode: expectBoolean(requireField(rec, 'fast_mode', path), `${path}.fast_mode`),
    latencyMs: expectNumber(requireField(rec, 'latency_ms', path), `${path}.latency_ms`),
    createdAtMs: expectNumber(requireField(rec, 'created_at_ms', path), `${path}.created_at_ms`),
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
    errorCode: optionalNullableField(rec, 'error_code', path, (inner, innerPath) =>
      expectEnum(inner, innerPath, CONSOLE_CHAT_ERROR_CODES),
    ),
    messages: decodeArray(
      requireField(rec, 'messages', path),
      `${path}.messages`,
      decodeConsoleChatMessage,
    ),
    mcpReceipt: decodeOptionalRunMcpExecutionReceipt(rec, 'mcp_receipt', path),
  };
}

export function decodeConsoleChatDeleteResponse(value: unknown): ConsoleChatDeleteResponse {
  const path = 'diagnostics.consoleChatDelete';
  const rec = expectRecord(value, path);
  return {
    threadId: expectString(requireField(rec, 'thread_id', path), `${path}.thread_id`),
    deletedMessages: expectInteger(
      requireField(rec, 'deleted_messages', path),
      `${path}.deleted_messages`,
      { min: 0 },
    ),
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
    itemKind: expectEnum(
      requireField(rec, 'item_kind', path),
      `${path}.item_kind`,
      CONSOLE_ITEM_META_KINDS,
    ),
    itemId: expectString(requireField(rec, 'item_id', path), `${path}.item_id`),
    workspaceId: requireNullableField(rec, 'workspace_id', path, expectString),
    customTitle: requireNullableField(rec, 'custom_title', path, expectString),
    isFavorite: expectBoolean(requireField(rec, 'is_favorite', path), `${path}.is_favorite`),
    updatedAtMs: expectInteger(requireField(rec, 'updated_at_ms', path), `${path}.updated_at_ms`, {
      min: 0,
    }),
    parent_item_id: optionalNullableField(rec, 'parent_item_id', path, expectString),
    execution_mode: optionalNullableField(rec, 'execution_mode', path, expectString),
  };
}

export function decodeConsoleItemMetaListResponse(value: unknown): ConsoleItemMetaListResponse {
  const path = 'diagnostics.consoleItemMetadata';
  const rec = expectRecord(value, path);
  return {
    items: decodeArray(
      expectArray(requireField(rec, 'items', path), `${path}.items`),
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
    projectId: parseWorkspaceId(requireField(rec, 'project_id', path), `${path}.project_id`),
    workspaceId: decodeLowercaseWorkspaceId(requireField(rec, 'workspace_id', path), `${path}.workspace_id`),
    displayName: expectString(requireField(rec, 'display_name', path), `${path}.display_name`),
    hostPath: expectString(requireField(rec, 'host_path', path), `${path}.host_path`),
    createdAtMs: expectInteger(requireField(rec, 'created_at_ms', path), `${path}.created_at_ms`, {
      min: 0,
    }),
    updatedAtMs: expectInteger(requireField(rec, 'updated_at_ms', path), `${path}.updated_at_ms`, {
      min: 0,
    }),
  };
}

export function decodeConsoleProjectsResponse(value: unknown): ConsoleProjectsResponse {
  const path = 'diagnostics.consoleProjects';
  const rec = expectRecord(value, path);
  return {
    projects: decodeArray(
      expectArray(requireField(rec, 'projects', path), `${path}.projects`),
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
      expectArray(requireField(rec, 'projects', path), `${path}.projects`),
      `${path}.projects`,
      decodeConsoleProjectItem,
    ),
  };
}

export function decodeEnsureConsoleProjectScopeResponse(
  value: unknown,
  path = 'diagnostics.ensureConsoleProjectScope',
): EnsureConsoleProjectScopeResponse {
  const rec = expectRecord(value, path);
  return {
    projectId: expectNonEmptyString(requireField(rec, 'projectId', path), `${path}.projectId`),
    workspaceId: parseWorkspaceId(requireField(rec, 'workspaceId', path), `${path}.workspaceId`),
    displayName: expectString(requireField(rec, 'displayName', path), `${path}.displayName`),
    hostPath: expectNonEmptyString(requireField(rec, 'hostPath', path), `${path}.hostPath`),
    locationId: parseLocationId(requireField(rec, 'locationId', path), `${path}.locationId`),
    locationRevision: parseLocationRevision(
      requireField(rec, 'locationRevision', path),
      `${path}.locationRevision`,
    ),
    workspaceRevision: parseWorkspaceRevision(
      requireField(rec, 'workspaceRevision', path),
      `${path}.workspaceRevision`,
    ),
    locator: expectNonEmptyString(requireField(rec, 'locator', path), `${path}.locator`),
    scopeRevision: parseScopeRevision(
      requireField(rec, 'scopeRevision', path),
      `${path}.scopeRevision`,
    ),
    generation: expectInteger(requireField(rec, 'generation', path), `${path}.generation`, {
      min: 0,
    }),
    active: expectBoolean(requireField(rec, 'active', path), `${path}.active`),
  };
}
