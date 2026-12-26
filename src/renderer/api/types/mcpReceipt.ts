// Verified per-run Runner MCP mount & execution receipt wire contracts.

export type MountedMcpAccessClass = 'read_only' | 'write_capable';

export interface MountedMcpReceiptItem {
  readonly serverId: string;
  readonly transport: string;
  readonly accessClass: MountedMcpAccessClass;
  readonly readOnlyTools: boolean;
  readonly bridged: boolean;
  readonly warmRunning: boolean;
  readonly initialized: boolean;
  readonly toolsCount: number | null;
  readonly availableTools: readonly string[];
  readonly lastError: string | null;
}

export interface MountedMcpExecutionSummary extends MountedMcpReceiptItem {
  readonly toolCallsOk: number;
  readonly toolCallsFailed: number;
  readonly toolsCalled: readonly string[];
}

export interface RunMcpExecutionReceipt {
  readonly servers: readonly MountedMcpExecutionSummary[];
}

export interface McpLiveCallEntry {
  readonly sequence: number | null;
  readonly eventType: string;
  readonly itemType: string | null;
  readonly status: string | null;
  readonly actionLabel: string | null;
  readonly detail: string | null;
}
