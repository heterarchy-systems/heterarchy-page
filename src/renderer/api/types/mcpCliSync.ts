import type { ConsoleMcpRegistryProbeStatus } from '../wave2ConsoleTypes';

export type McpCliEngineTarget = 'codex' | 'claude' | 'gemini';

export const ALL_MCP_CLI_TARGETS: readonly McpCliEngineTarget[] = [
  'codex',
  'claude',
  'gemini',
];

export interface McpCliConfigPaths {
  readonly codex: string;
  readonly claude: string;
  readonly gemini: string;
}

export interface McpServerCliSyncStatusItem {
  readonly serverId: string;
  readonly codex: boolean;
  readonly claude: boolean;
  readonly gemini: boolean;
}

export interface McpCliSyncOverviewResponse {
  readonly cliConfigPaths: McpCliConfigPaths;
  readonly servers: readonly McpServerCliSyncStatusItem[];
}

export interface SyncMcpServerCliTargetsRequest {
  readonly connectClis: readonly McpCliEngineTarget[];
  readonly disconnectClis?: readonly McpCliEngineTarget[] | undefined;
  readonly workspaceId?: string | null | undefined;
}

export type McpPreflightRunnerSyncStatus = 'not_checked' | 'applied' | 'pending';

export interface McpServerPreflightItem {
  readonly serverId: string;
  readonly status: ConsoleMcpRegistryProbeStatus;
  readonly toolsCount: number | null;
  readonly toolNames: readonly string[];
  readonly detail: string | null;
}

export interface McpRegistryPreflightResponse {
  readonly runnerSyncStatus: McpPreflightRunnerSyncStatus;
  readonly items: readonly McpServerPreflightItem[];
}

export interface PreflightMcpRegistryRequest {
  readonly workspaceId?: string | null | undefined;
  readonly serverIds?: readonly string[] | null | undefined;
}
