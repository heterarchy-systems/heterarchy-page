import { isPlainRecord, parseJsonText } from '../../shared/decode';
import {
  decodeMountedMcpReceiptList,
  decodeRunMcpExecutionReceipt,
} from '../api/decoders/mcpReceiptDecoders';
import type {
  McpLiveCallEntry,
  MountedMcpExecutionSummary,
  MountedMcpReceiptItem,
  RunMcpExecutionReceipt,
} from '../api/types/mcpReceipt';
import { type ConsoleChatLiveEvent } from '../api/types/consoleChat';

export type McpServerProofStatus = 'connected' | 'unverified' | 'error';

export interface ReconciledMcpServerProof extends MountedMcpExecutionSummary {
  readonly proofStatus: McpServerProofStatus;
}

export interface ParsedMcpProofState {
  readonly servers: readonly ReconciledMcpServerProof[];
  readonly liveCalls: readonly McpLiveCallEntry[];
  readonly hasAnyEvidence: boolean;
}

const MCP_LINE_RE = /^\[(MCP_MOUNT|MCP_CALL|MCP_RECEIPT):([a-z0-9_-]+)\]\s*(.+)$/i;
const MCP_TOOL_PREFIX_RE = /^mcp__([a-z0-9][a-z0-9_-]*)__(.+)$/i;

function readOptString(rec: Record<string, unknown>, key: string): string | null {
  const val = rec[key];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

function readOptInt(rec: Record<string, unknown>, key: string): number | null {
  const val = rec[key];
  return typeof val === 'number' && Number.isSafeInteger(val) ? val : null;
}

export function parseMcpCallLinePayload(rawJson: string): McpLiveCallEntry | null {
  try {
    const parsed = parseJsonText(rawJson, 'stream.mcp_call');
    if (!isPlainRecord(parsed)) return null;
    return {
      sequence: readOptInt(parsed, 'sequence'),
      eventType: readOptString(parsed, 'event_type') ?? 'mcp_bridge',
      itemType: readOptString(parsed, 'item_type'),
      status: readOptString(parsed, 'status'),
      actionLabel: readOptString(parsed, 'action_label'),
      detail: readOptString(parsed, 'detail'),
    };
  } catch {
    return null;
  }
}

export function extractServerIdFromMcpToolName(toolName: string | null): string | null {
  if (toolName === null) return null;
  const match = MCP_TOOL_PREFIX_RE.exec(toolName.trim());
  return match?.[1] ?? null;
}

function isCallFailureStatus(status: string | null): boolean {
  if (status === null) return false;
  const lower = status.toLowerCase();
  return lower.includes('fail') || lower.includes('error') || lower.includes('denied');
}

function isCallSuccessStatus(status: string | null): boolean {
  if (status === null) return false;
  const lower = status.toLowerCase();
  return lower === 'completed' || lower === 'ok' || lower === 'succeeded' || lower === 'success';
}

const ZERO_TOOLS_FALLBACK_ERROR = '도구 0개 — 대상 앱/백엔드가 실행 중인지 확인하세요';

function hasErrorText(lastError: string | null): boolean {
  return lastError !== null && lastError.trim().length > 0;
}

function isZeroToolBridgedServer(summary: MountedMcpExecutionSummary): boolean {
  return summary.bridged && summary.initialized && summary.toolsCount === 0;
}

function resolveEffectiveLastError(summary: MountedMcpExecutionSummary): string | null {
  if (hasErrorText(summary.lastError)) {
    return summary.lastError;
  }
  if (isZeroToolBridgedServer(summary)) {
    return ZERO_TOOLS_FALLBACK_ERROR;
  }
  return summary.lastError;
}

function resolveProofStatus(summary: MountedMcpExecutionSummary): McpServerProofStatus {
  if (hasErrorText(summary.lastError) || summary.toolCallsFailed > 0) {
    return 'error';
  }
  if (isZeroToolBridgedServer(summary)) {
    return 'error';
  }
  if (
    summary.bridged &&
    summary.initialized &&
    ((summary.toolsCount !== null && summary.toolsCount > 0) || summary.toolCallsOk > 0)
  ) {
    return 'connected';
  }
  return 'unverified';
}

function toExecutionSummary(item: MountedMcpReceiptItem): MountedMcpExecutionSummary {
  return {
    ...item,
    toolCallsOk: 0,
    toolCallsFailed: 0,
    toolsCalled: [],
  };
}

function applyLiveCallsToServerMap(
  serverMap: Map<string, MountedMcpExecutionSummary>,
  liveCalls: readonly McpLiveCallEntry[],
): void {
  for (const call of liveCalls) {
    const serverId = extractServerIdFromMcpToolName(call.itemType);
    if (serverId === null) continue;
    const existing = serverMap.get(serverId);
    if (existing === undefined) continue;
    const nextTools =
      call.itemType !== null && !existing.toolsCalled.includes(call.itemType)
        ? [...existing.toolsCalled, call.itemType]
        : existing.toolsCalled;
    const failed = isCallFailureStatus(call.status);
    const succeeded = isCallSuccessStatus(call.status);
    serverMap.set(serverId, {
      ...existing,
      toolCallsOk: existing.toolCallsOk + (succeeded ? 1 : 0),
      toolCallsFailed: existing.toolCallsFailed + (failed ? 1 : 0),
      toolsCalled: nextTools,
      lastError: failed && call.detail !== null ? call.detail : existing.lastError,
    });
  }
}

export function reconcileMcpProofState(input: {
  readonly mountedServers?: readonly MountedMcpReceiptItem[] | undefined;
  readonly receipt?: RunMcpExecutionReceipt | null | undefined;
  readonly liveCalls?: readonly McpLiveCallEntry[] | undefined;
}): ParsedMcpProofState {
  const mounted = input.mountedServers ?? [];
  const receipt = input.receipt ?? null;
  const liveCalls = input.liveCalls ?? [];

  const serverMap = new Map<string, MountedMcpExecutionSummary>();
  for (const item of mounted) {
    serverMap.set(item.serverId, toExecutionSummary(item));
  }
  if (receipt !== null) {
    for (const summary of receipt.servers) {
      const existing = serverMap.get(summary.serverId);
      const availableTools =
        summary.availableTools.length > 0
          ? summary.availableTools
          : (existing?.availableTools ?? []);
      serverMap.set(summary.serverId, {
        ...summary,
        availableTools,
      });
    }
  } else {
    applyLiveCallsToServerMap(serverMap, liveCalls);
  }

  const servers: ReconciledMcpServerProof[] = [...serverMap.values()].map((summary) => ({
    ...summary,
    lastError: resolveEffectiveLastError(summary),
    proofStatus: resolveProofStatus(summary),
  }));

  return {
    servers,
    liveCalls,
    hasAnyEvidence: servers.length > 0 || liveCalls.length > 0,
  };
}

export function parseMcpProofFromStreamText(rawText: string | null | undefined): ParsedMcpProofState {
  if (rawText === undefined || rawText === null || rawText.trim().length === 0) {
    return { servers: [], liveCalls: [], hasAnyEvidence: false };
  }
  let mountedServers: readonly MountedMcpReceiptItem[] = [];
  let finalReceipt: RunMcpExecutionReceipt | null = null;
  const liveCalls: McpLiveCallEntry[] = [];

  for (const rawLine of rawText.split(/\r?\n/)) {
    const match = MCP_LINE_RE.exec(rawLine.trim());
    if (match === null) continue;
    const tag = (match[1] ?? '').toUpperCase();
    const payload = (match[3] ?? '').trim();
    if (payload.length === 0) continue;

    if (tag === 'MCP_MOUNT') {
      try {
        mountedServers = decodeMountedMcpReceiptList(
          parseJsonText(payload, 'stream.mcp_mount'),
          'stream.mcp_mount',
        );
      } catch {
        // Ignore malformed partial line while streaming.
      }
    } else if (tag === 'MCP_CALL') {
      const parsedCall = parseMcpCallLinePayload(payload);
      if (parsedCall !== null) liveCalls.push(parsedCall);
    } else if (tag === 'MCP_RECEIPT') {
      try {
        finalReceipt = decodeRunMcpExecutionReceipt(
          parseJsonText(payload, 'stream.mcp_receipt'),
          'stream.mcp_receipt',
        );
      } catch {
        // Ignore malformed partial line while streaming.
      }
    }
  }

  return reconcileMcpProofState({ mountedServers, receipt: finalReceipt, liveCalls });
}

export function toLiveMcpCall(event: ConsoleChatLiveEvent): McpLiveCallEntry {
  return {
    sequence: event.sequence,
    eventType: event.eventType,
    itemType: event.itemType,
    status: event.status,
    actionLabel: event.actionLabel,
    detail: event.detail,
  };
}
