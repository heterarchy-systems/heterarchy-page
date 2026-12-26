// Domain API types (brokerAndCli) — split from src/renderer/api/types.ts.


import type { AgentProfile, ExecutionPreference } from '../profileTypes';

export type { RuntimeSettingsView, UpdateConsoleRuntimeSettingsRequest } from '../runtimeSettingsHelpers';

export interface CreateProfileRequest {
  readonly stableName: string;
  readonly displayName: string;
  readonly preferredModel: string | null;
  readonly preferredReasoning: string | null;
  readonly baseCapabilities: readonly string[];
  readonly executionPreference?: ExecutionPreference | null;
  readonly personaSkillId?: string | null | undefined;
}

export interface CreateProfileResponse {
  readonly profile: AgentProfile;
  readonly created: boolean;
}

export interface RetireProfileResponse {
  readonly profile: AgentProfile;
}

export type BrokerMode = 'single' | 'cluster';

export interface BrokerClusterNodeSpec {
  readonly nodeId: string;
  readonly brokerAddress: string;
  readonly operationsAddress: string;
}

export interface BrokerSettingsRequest {
  readonly mode: BrokerMode;
  readonly brokerAddress: string;
  readonly operationsAddress: string;
  readonly clusterNodes: readonly BrokerClusterNodeSpec[];
  readonly tlsEnabled: boolean;
  readonly quorumSize: number;
  readonly fencingEpoch: number;
}

export interface BrokerNodeStatus {
  readonly nodeId: string;
  readonly brokerAddress: string;
  readonly operationsAddress: string;
  readonly brokerReachable: boolean;
  readonly operationsReachable: boolean;
  readonly healthOk: boolean;
}

export interface BrokerSettingsResponse {
  readonly mode: BrokerMode;
  readonly brokerAddress: string;
  readonly operationsAddress: string;
  readonly tlsEnabled: boolean;
  readonly quorumSize: number;
  readonly fencingEpoch: number;
  readonly healthy: boolean;
  readonly probedAtMs: number;
  readonly nodes: readonly BrokerNodeStatus[];
  readonly updatedAtMs: number;
  readonly lastProbeDetail: string;
}

export type CliToolKey = 'codex' | 'agy' | 'claude';

export type CliPathSource =
  | 'configured'
  | 'path'
  | 'login_shell'
  | 'known_dir'
  | 'configured_invalid'
  | 'not_found';

export type CliLoginState = 'logged_in' | 'logged_out' | 'unknown';

export interface CliToolStatus {
  readonly tool: CliToolKey;
  readonly displayName: string;
  readonly enabled: boolean;
  readonly configuredPath: string | null;
  readonly effectivePath: string | null;
  readonly source: CliPathSource;
  readonly detectedCandidates: readonly string[];
  readonly executableValid: boolean;
  readonly version: string | null;
  readonly loginState: CliLoginState;
  readonly loginDetail: string;
  readonly jsonStreamMode: string;
  readonly notes: readonly string[];
}

export interface CliSettingsResponse {
  readonly tools: readonly CliToolStatus[];
  readonly detectedAtMs: number;
}

export interface CodexQuotaWindow {
  readonly usedPercent: number;
  readonly durationMinutes: number | null;
  readonly resetsAtSec: number | null;
}

export type CliQuotaState = 'available' | 'unavailable' | 'not_configured';

export type CliQuotaIssue = 'unreported' | 'limited' | 'error' | 'invalid';

export type CliErrorCode =
  | 'CLI_BUSY'
  | 'CLI_NOT_FOUND'
  | 'CLI_AUTH_REQUIRED'
  | 'CLI_ROUTE_UNAVAILABLE'
  | 'CLI_RATE_LIMITED'
  | 'CLI_QUOTA_EXHAUSTED'
  | 'CLI_TIMEOUT'
  | 'CLI_OUTPUT_LIMIT'
  | 'CLI_OUTPUT_MISSING'
  | 'CLI_CANCELLED'
  | 'CLI_INVALID_WORKSPACE'
  | 'CLI_FAILED';

export interface CliRateLimitDetail {
  readonly retryAfterSec: number | null;
  readonly resetsAtSec: number | null;
  readonly windowKind: string | null;
}

export interface AntigravityQuotaWindow {
  readonly group: 'gemini' | 'claude_gpt_oss';
  readonly durationMinutes: number;
  readonly remainingFraction: number | null;
  readonly resetsAtSec: number | null;
}

export interface AntigravityQuotas {
  readonly state: CliQuotaState;
  readonly windows: readonly AntigravityQuotaWindow[];
  readonly observedAtMs?: number | null | undefined;
  readonly rateLimit?: CliRateLimitDetail | null | undefined;
  readonly errorCode?: CliErrorCode | null | undefined;
  readonly issue?: CliQuotaIssue | null | undefined;
}

export type ClaudeQuotaBucket = 'all_models' | 'fable' | 'sonnet' | 'opus';

export interface ClaudeQuotaWindow {
  readonly bucket: ClaudeQuotaBucket;
  readonly durationMinutes: number;
  readonly usedPercent: number;
  readonly resetsAtSec: number | null;
}

export interface ClaudeQuotas {
  readonly state: CliQuotaState;
  readonly windows: readonly ClaudeQuotaWindow[];
  readonly observedAtMs?: number | null | undefined;
  readonly rateLimit?: CliRateLimitDetail | null | undefined;
  readonly errorCode?: CliErrorCode | null | undefined;
  readonly issue?: CliQuotaIssue | null | undefined;
}

export interface CliQuotasResponse {
  readonly codexState: CliQuotaState;
  readonly primary: CodexQuotaWindow | null;
  readonly secondary: CodexQuotaWindow | null;
  readonly codexObservedAtMs?: number | null | undefined;
  readonly codexAccountObservedAtMs?: number | null | undefined;
  readonly codexRateLimit?: CliRateLimitDetail | null | undefined;
  readonly codexErrorCode?: CliErrorCode | null | undefined;
  readonly codexIssue?: CliQuotaIssue | null | undefined;
  readonly antigravity: AntigravityQuotas | null;
  readonly claude: ClaudeQuotas | null;
  readonly observedAtMs: number | null;
}

/** The value, its default and its bounds are decided by Orchestration. */
export interface TurnLimitsResponse {
  readonly verdictTurnMinutes: number;
  readonly defaultVerdictTurnMinutes: number;
  readonly minMinutes: number;
  readonly maxMinutes: number;
}

export interface OAuthMcpStatusResponse {
  readonly protectedResourceUrl: string;
  readonly authorizationServerUrl: string;
  readonly mcpEndpointUrl: string;
  readonly oauthEnabled: boolean;
  readonly registeredClientsCount: number;
  readonly activeTokensCount: number;
  readonly supportedScopes: readonly string[];
  readonly mcpTools: readonly string[];
}
