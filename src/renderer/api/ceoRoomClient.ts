import {
  decodeArray,
  expectBoolean,
  expectEnum,
  expectNonEmptyString,
  expectNullable,
  expectNumber,
  expectRecord,
  expectString,
  parseJsonText,
  requireField,
  WireDecodeError,
} from '../../shared/decode';
import {
  requestConsoleJson,
  resolveConsoleBaseUrl,
  type ConsoleRequestOptions,
} from './consoleJsonRequest';
import { decodeConsoleChatLiveEvent } from './decoders/consoleChatDecoders';
import {
  decodeOptionalMountedMcpReceiptList,
  decodeOptionalRunMcpExecutionReceipt,
} from './decoders/mcpReceiptDecoders';
import {
  extractGatewayError,
  GatewayHttpError,
  GatewayOfflineError,
  isAbortError,
} from './gatewayErrors';
import { readSseFrames, type RawSseFrame } from './sseParser';
import type { ConsoleChatLiveEvent } from './types/consoleChat';
import type { MountedMcpReceiptItem, RunMcpExecutionReceipt } from './types/mcpReceipt';

export interface CeoOrchestratorSummary {
  readonly profile_id: string;
  readonly display_name: string;
  readonly cli_engine: string;
  readonly model_id: string;
  readonly reasoning_effort: string;
  readonly persona_skill_id: string | null;
}

export interface CeoExecutiveReportItem {
  readonly report_id: string;
  readonly kind: string;
  readonly team_id: string | null;
  readonly team_name: string;
  readonly dag_run_id: string | null;
  readonly title: string;
  readonly summary: string;
  readonly body_markdown: string;
  readonly status: string;
  readonly created_at_ms: number;
}

export interface CeoChatMessageItem {
  readonly message_id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly author_label: string;
  readonly model_receipt: string | null;
  readonly mcp_receipt: RunMcpExecutionReceipt | null;
  readonly created_at_ms: number;
}

export interface CeoRoomResponse {
  readonly organization_id: string;
  readonly orchestrator: CeoOrchestratorSummary;
  readonly reports: readonly CeoExecutiveReportItem[];
  readonly messages: readonly CeoChatMessageItem[];
}

export interface CeoRoomStreamStartedEvent {
  readonly organization_id: string;
  readonly run_id: string;
  readonly provider: string;
  readonly model_id: string;
  readonly effect: string;
  readonly workspace_bound: boolean;
  readonly mounted_mcp_servers: readonly MountedMcpReceiptItem[];
}

export interface CeoRoomStreamCallbacks {
  readonly onStarted?: ((started: CeoRoomStreamStartedEvent) => void) | undefined;
  readonly onLiveEvent?: ((event: ConsoleChatLiveEvent) => void) | undefined;
}

export interface CeoClearMessagesResponse {
  readonly organization_id: string;
  readonly cleared_count: number;
}

export interface SendCeoRoomMessageBody {
  readonly workspace_id: string;
  readonly workspace_path?: string | null | undefined;
  readonly content: string;
}

export type CeoRoomClientOptions = ConsoleRequestOptions;

type DecodedCeoStreamFrame =
  | { readonly kind: 'started'; readonly started: CeoRoomStreamStartedEvent }
  | { readonly kind: 'cli_event'; readonly event: ConsoleChatLiveEvent }
  | { readonly kind: 'final'; readonly response: CeoRoomResponse }
  | { readonly kind: 'keepalive' };

const CHAT_ROLES = ['user', 'assistant'] as const;

function decodeOrchestratorSummary(value: unknown, path: string): CeoOrchestratorSummary {
  const rec = expectRecord(value, path);
  return {
    profile_id: expectString(requireField(rec, 'profile_id', path), `${path}.profile_id`),
    display_name: expectString(requireField(rec, 'display_name', path), `${path}.display_name`),
    cli_engine: expectString(requireField(rec, 'cli_engine', path), `${path}.cli_engine`),
    model_id: expectString(requireField(rec, 'model_id', path), `${path}.model_id`),
    reasoning_effort: expectString(
      requireField(rec, 'reasoning_effort', path),
      `${path}.reasoning_effort`,
    ),
    persona_skill_id: expectNullable(
      requireField(rec, 'persona_skill_id', path),
      `${path}.persona_skill_id`,
      expectString,
    ),
  };
}

function decodeExecutiveReportItem(value: unknown, path: string): CeoExecutiveReportItem {
  const rec = expectRecord(value, path);
  return {
    report_id: expectNonEmptyString(requireField(rec, 'report_id', path), `${path}.report_id`),
    kind: expectString(requireField(rec, 'kind', path), `${path}.kind`),
    team_id: expectNullable(requireField(rec, 'team_id', path), `${path}.team_id`, expectString),
    team_name: expectString(requireField(rec, 'team_name', path), `${path}.team_name`),
    dag_run_id: expectNullable(
      requireField(rec, 'dag_run_id', path),
      `${path}.dag_run_id`,
      expectString,
    ),
    title: expectString(requireField(rec, 'title', path), `${path}.title`),
    summary: expectString(requireField(rec, 'summary', path), `${path}.summary`),
    body_markdown: expectString(requireField(rec, 'body_markdown', path), `${path}.body_markdown`),
    status: expectString(requireField(rec, 'status', path), `${path}.status`),
    created_at_ms: expectNumber(requireField(rec, 'created_at_ms', path), `${path}.created_at_ms`),
  };
}

function decodeChatMessageItem(value: unknown, path: string): CeoChatMessageItem {
  const rec = expectRecord(value, path);
  return {
    message_id: expectNonEmptyString(requireField(rec, 'message_id', path), `${path}.message_id`),
    role: expectEnum(requireField(rec, 'role', path), `${path}.role`, CHAT_ROLES),
    content: expectString(requireField(rec, 'content', path), `${path}.content`),
    author_label: expectString(requireField(rec, 'author_label', path), `${path}.author_label`),
    model_receipt: expectNullable(
      requireField(rec, 'model_receipt', path),
      `${path}.model_receipt`,
      expectString,
    ),
    mcp_receipt: decodeOptionalRunMcpExecutionReceipt(rec, 'mcp_receipt', path),
    created_at_ms: expectNumber(requireField(rec, 'created_at_ms', path), `${path}.created_at_ms`),
  };
}

export function decodeCeoRoomResponse(value: unknown, path = 'console.ceoRoom'): CeoRoomResponse {
  const rec = expectRecord(value, path);
  return {
    organization_id: expectNonEmptyString(
      requireField(rec, 'organization_id', path),
      `${path}.organization_id`,
    ),
    orchestrator: decodeOrchestratorSummary(
      requireField(rec, 'orchestrator', path),
      `${path}.orchestrator`,
    ),
    reports: decodeArray(
      requireField(rec, 'reports', path),
      `${path}.reports`,
      decodeExecutiveReportItem,
    ),
    messages: decodeArray(
      requireField(rec, 'messages', path),
      `${path}.messages`,
      decodeChatMessageItem,
    ),
  };
}

export function decodeCeoRoomStreamStartedEvent(
  value: unknown,
  path = 'console.ceoRoomStream.started',
): CeoRoomStreamStartedEvent {
  const rec = expectRecord(value, path);
  return {
    organization_id: expectNonEmptyString(
      requireField(rec, 'organization_id', path),
      `${path}.organization_id`,
    ),
    run_id: expectNonEmptyString(requireField(rec, 'run_id', path), `${path}.run_id`),
    provider: expectString(requireField(rec, 'provider', path), `${path}.provider`),
    model_id: expectString(requireField(rec, 'model_id', path), `${path}.model_id`),
    effect: expectString(requireField(rec, 'effect', path), `${path}.effect`),
    workspace_bound: expectBoolean(
      requireField(rec, 'workspace_bound', path),
      `${path}.workspace_bound`,
    ),
    mounted_mcp_servers: decodeOptionalMountedMcpReceiptList(rec, 'mounted_mcp_servers', path),
  };
}

function decodeCeoRoomStreamFrame(frame: RawSseFrame): DecodedCeoStreamFrame {
  if (frame.event === 'keepalive' || frame.event === '') {
    return { kind: 'keepalive' };
  }
  if (frame.event === 'started') {
    const parsed = parseJsonText(frame.data, 'console.ceoRoomStream.started');
    return { kind: 'started', started: decodeCeoRoomStreamStartedEvent(parsed) };
  }
  if (frame.event === 'cli_event') {
    const parsed = parseJsonText(frame.data, 'console.ceoRoomStream.cli_event');
    return {
      kind: 'cli_event',
      event: decodeConsoleChatLiveEvent(parsed, 'console.ceoRoomStream.cli_event'),
    };
  }
  if (frame.event === 'final') {
    const parsed = parseJsonText(frame.data, 'console.ceoRoomStream.final');
    return { kind: 'final', response: decodeCeoRoomResponse(parsed, 'console.ceoRoomStream.final') };
  }
  throw new WireDecodeError('console.ceoRoomStream', `unexpected SSE event "${String(frame.event)}"`);
}

export function decodeCeoClearMessagesResponse(
  value: unknown,
  path = 'console.ceoRoomClear',
): CeoClearMessagesResponse {
  const rec = expectRecord(value, path);
  return {
    organization_id: expectNonEmptyString(
      requireField(rec, 'organization_id', path),
      `${path}.organization_id`,
    ),
    cleared_count: expectNumber(requireField(rec, 'cleared_count', path), `${path}.cleared_count`),
  };
}

function buildSendMessageWirePayload(body: SendCeoRoomMessageBody): Record<string, unknown> {
  return {
    workspace_id: body.workspace_id,
    ...(body.workspace_path !== undefined ? { workspace_path: body.workspace_path } : {}),
    content: body.content,
  };
}

export async function fetchCeoRoom(
  organizationId: string,
  options: CeoRoomClientOptions = {},
): Promise<CeoRoomResponse> {
  const path = `/diagnostics/console/organizations/${encodeURIComponent(organizationId)}/ceo-room`;
  const raw = await requestConsoleJson('GET', path, undefined, options);
  return decodeCeoRoomResponse(raw);
}

export async function sendCeoRoomMessage(
  organizationId: string,
  body: SendCeoRoomMessageBody,
  options: CeoRoomClientOptions = {},
): Promise<CeoRoomResponse> {
  const path = `/diagnostics/console/organizations/${encodeURIComponent(organizationId)}/ceo-room/messages`;
  const raw = await requestConsoleJson('POST', path, buildSendMessageWirePayload(body), options);
  return decodeCeoRoomResponse(raw);
}

async function openCeoRoomStreamResponse(
  url: string,
  payload: Record<string, unknown>,
  options: CeoRoomClientOptions,
): Promise<Response> {
  const fetchFn =
    options.fetchImpl ?? ((input: string, init: RequestInit) => globalThis.fetch(input, init));
  try {
    return await fetchFn(url, {
      method: 'POST',
      headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      ...(options.signal !== undefined ? { signal: options.signal } : {}),
    });
  } catch (error: unknown) {
    if (isAbortError(error, options.signal)) throw error;
    const detail = error instanceof Error ? error.message : 'Network connection failed';
    throw new GatewayOfflineError(url, detail);
  }
}

export async function streamCeoRoomMessage(
  organizationId: string,
  body: SendCeoRoomMessageBody,
  callbacks: CeoRoomStreamCallbacks = {},
  options: CeoRoomClientOptions = {},
): Promise<CeoRoomResponse> {
  const baseUrl = await resolveConsoleBaseUrl(options.gatewayUrl);
  const path = `/diagnostics/console/organizations/${encodeURIComponent(organizationId)}/ceo-room/messages/stream`;
  const response = await openCeoRoomStreamResponse(
    `${baseUrl}${path}`,
    buildSendMessageWirePayload(body),
    options,
  );
  if (response.status === 404 || response.status === 405) {
    return sendCeoRoomMessage(organizationId, body, options);
  }
  if (!response.ok) {
    throw extractGatewayError(response.status, await response.text());
  }
  if (response.body === null) {
    throw new GatewayHttpError(response.status, 'EMPTY_STREAM', 'SSE response body was null');
  }
  let finalResponse: CeoRoomResponse | null = null;
  for await (const rawFrame of readSseFrames(response.body, options.signal)) {
    const decoded = decodeCeoRoomStreamFrame(rawFrame);
    if (decoded.kind === 'started') {
      callbacks.onStarted?.(decoded.started);
    } else if (decoded.kind === 'cli_event') {
      callbacks.onLiveEvent?.(decoded.event);
    } else if (decoded.kind === 'final') {
      finalResponse = decoded.response;
    }
  }
  if (options.signal?.aborted === true) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }
  if (finalResponse === null) {
    throw new GatewayHttpError(
      502,
      'STREAM_ENDED_WITHOUT_FINAL',
      'CEO room SSE stream closed without emitting a final response',
    );
  }
  return finalResponse;
}

export async function clearCeoRoomMessages(
  organizationId: string,
  options: CeoRoomClientOptions = {},
): Promise<CeoClearMessagesResponse> {
  const path = `/diagnostics/console/organizations/${encodeURIComponent(organizationId)}/ceo-room/messages`;
  const raw = await requestConsoleJson('DELETE', path, undefined, options);
  return decodeCeoClearMessagesResponse(raw);
}

export function describeCeoRoomError(error: unknown): string {
  if (error instanceof GatewayOfflineError) {
    return `Gateway(${error.url})에 연결할 수 없습니다. 백엔드 데몬 상태를 확인해 주세요.`;
  }
  if (error instanceof GatewayHttpError) {
    return error.message.trim().length > 0
      ? error.message
      : `Gateway 요청이 거부되었습니다 (HTTP ${String(error.status)}).`;
  }
  if (error instanceof WireDecodeError) {
    return `CEO 룸 응답 형식이 올바르지 않습니다 (${error.path}).`;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return 'CEO 집무실 요청을 처리하지 못했습니다.';
}
