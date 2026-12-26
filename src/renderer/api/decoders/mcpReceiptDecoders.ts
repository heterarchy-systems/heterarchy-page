import {
  decodeArray,
  expectArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectNullable,
  expectOptionalField,
  expectRecord,
  expectString,
  requireField,
} from '../../../shared/decode';
import type {
  MountedMcpAccessClass,
  MountedMcpExecutionSummary,
  MountedMcpReceiptItem,
  RunMcpExecutionReceipt,
} from '../types/mcpReceipt';

const MCP_ACCESS_CLASSES: readonly MountedMcpAccessClass[] = ['read_only', 'write_capable'];

export function decodeMountedMcpReceiptItem(
  value: unknown,
  path: string,
): MountedMcpReceiptItem {
  const rec = expectRecord(value, path);
  return {
    serverId: expectNonEmptyString(requireField(rec, 'server_id', path), `${path}.server_id`),
    transport: expectNonEmptyString(requireField(rec, 'transport', path), `${path}.transport`),
    accessClass: expectEnum(
      requireField(rec, 'access_class', path),
      `${path}.access_class`,
      MCP_ACCESS_CLASSES,
    ),
    readOnlyTools: expectBoolean(
      requireField(rec, 'read_only_tools', path),
      `${path}.read_only_tools`,
    ),
    bridged: expectBoolean(requireField(rec, 'bridged', path), `${path}.bridged`),
    warmRunning: expectBoolean(requireField(rec, 'warm_running', path), `${path}.warm_running`),
    initialized: expectBoolean(requireField(rec, 'initialized', path), `${path}.initialized`),
    toolsCount: expectNullable(
      requireField(rec, 'tools_count', path),
      `${path}.tools_count`,
      (inner, innerPath) => expectInteger(inner, innerPath, { min: 0 }),
    ),
    availableTools:
      expectOptionalField(rec, 'available_tools', path, (inner, innerPath) =>
        expectNullable(inner, innerPath, (arr, arrPath) =>
          decodeArray(expectArray(arr, arrPath), arrPath, expectString),
        ),
      ) ?? [],
    lastError: expectNullable(
      requireField(rec, 'last_error', path),
      `${path}.last_error`,
      expectString,
    ),
  };
}

export function decodeMountedMcpReceiptList(
  value: unknown,
  path: string,
): readonly MountedMcpReceiptItem[] {
  return decodeArray(expectArray(value, path), path, decodeMountedMcpReceiptItem);
}

export function decodeMountedMcpExecutionSummary(
  value: unknown,
  path: string,
): MountedMcpExecutionSummary {
  const rec = expectRecord(value, path);
  const base = decodeMountedMcpReceiptItem(rec, path);
  return {
    ...base,
    toolCallsOk: expectInteger(
      requireField(rec, 'tool_calls_ok', path),
      `${path}.tool_calls_ok`,
      { min: 0 },
    ),
    toolCallsFailed: expectInteger(
      requireField(rec, 'tool_calls_failed', path),
      `${path}.tool_calls_failed`,
      { min: 0 },
    ),
    toolsCalled: decodeArray(
      expectArray(requireField(rec, 'tools_called', path), `${path}.tools_called`),
      `${path}.tools_called`,
      expectString,
    ),
  };
}

export function decodeRunMcpExecutionReceipt(
  value: unknown,
  path: string,
): RunMcpExecutionReceipt {
  const rec = expectRecord(value, path);
  return {
    servers: decodeArray(
      expectArray(requireField(rec, 'servers', path), `${path}.servers`),
      `${path}.servers`,
      decodeMountedMcpExecutionSummary,
    ),
  };
}

export function decodeOptionalMountedMcpReceiptList(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): readonly MountedMcpReceiptItem[] {
  return (
    expectOptionalField(rec, key, path, (inner, innerPath) =>
      decodeMountedMcpReceiptList(inner, innerPath),
    ) ?? []
  );
}

export function decodeOptionalRunMcpExecutionReceipt(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): RunMcpExecutionReceipt | null {
  return (
    expectOptionalField(rec, key, path, (inner, innerPath) =>
      expectNullable(inner, innerPath, decodeRunMcpExecutionReceipt),
    ) ?? null
  );
}
