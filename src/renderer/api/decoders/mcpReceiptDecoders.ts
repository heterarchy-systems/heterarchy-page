import {
  decodeArray,
  enumOf,
  expectArray,
  expectBoolean,
  expectNonEmptyString,
  expectNullable,
  expectOptionalField,
  expectRecord,
  expectString,
  field,
  nonNegativeInt,
  nullableField,
  optionalNullableField,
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
    serverId: field(rec, 'server_id', path, expectNonEmptyString),
    transport: field(rec, 'transport', path, expectNonEmptyString),
    accessClass: field(rec, 'access_class', path, enumOf(MCP_ACCESS_CLASSES)),
    readOnlyTools: field(rec, 'read_only_tools', path, expectBoolean),
    bridged: field(rec, 'bridged', path, expectBoolean),
    warmRunning: field(rec, 'warm_running', path, expectBoolean),
    initialized: field(rec, 'initialized', path, expectBoolean),
    toolsCount: nullableField(rec, 'tools_count', path, nonNegativeInt),
    availableTools:
      expectOptionalField(rec, 'available_tools', path, (inner, innerPath) =>
        expectNullable(inner, innerPath, (arr, arrPath) =>
          decodeArray(expectArray(arr, arrPath), arrPath, expectString),
        ),
      ) ?? [],
    lastError: nullableField(rec, 'last_error', path, expectString),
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
    toolCallsOk: field(rec, 'tool_calls_ok', path, nonNegativeInt),
    toolCallsFailed: field(rec, 'tool_calls_failed', path, nonNegativeInt),
    toolsCalled: decodeArray(
      field(rec, 'tools_called', path, expectArray),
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
      field(rec, 'servers', path, expectArray),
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
    expectOptionalField(rec, key, path, decodeMountedMcpReceiptList) ?? []
  );
}

export function decodeOptionalRunMcpExecutionReceipt(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): RunMcpExecutionReceipt | null {
  return (
    optionalNullableField(rec, key, path, decodeRunMcpExecutionReceipt)
  );
}
