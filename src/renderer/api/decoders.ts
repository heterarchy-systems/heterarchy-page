/**
 * Explicit runtime `unknown` decoders for every `heterarchy-gateway` contract.
 *
 * Zero `any`, zero unsafe validation casts, zero non-null assertions.
 */

import {
  decodeArray,
  expectArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectLiteralFalse,
  expectLiteralTrue,
  expectNonEmptyString,
  expectNullable,
  expectNumber,
  expectOptionalField,
  expectRecord,
  expectString,
  parseJsonText,
  requireField,
  WireDecodeError,
} from '../../shared/decode';
import {
  parseActivityId,
  parseAssignmentId,
  parseCommitOid,
  parseDagRevision,
  parseForgeOutboxSequence,
  parseGoalId,
  parseLocationId,
  parseLocationRevision,
  parseMigrationId,
  parseNodeId,
  parsePositiveSseSequence,
  parseProfileId,
  parseProfileRevision,
  parseRequestId,
  parseScopeRevision,
  parseSettlementId,
  parseSha256Hex,
  parseSnapshotId,
  parseSseCursorString,
  parseSseEpoch,
  parseSseSequence,
  parseSwarmBoardSeq,
  parseSwarmChannelId,
  parseSwarmMemberId,
  parseSwarmMessageId,
  parseSwarmPanelId,
  parseSwarmRevision,
  parseSwarmRunId,
  parseSwarmVerdictId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../shared/ids';
import type {
  ActivityId,
  GoalId,
  SnapshotId,
  SwarmMemberId,
  SwarmRunId,
  WorkspaceId,
} from '../../shared/ids';
import type { RawSseFrame } from './sseParser';
import {
  decodeAgentProfile,
  decodeAgentProfileById,
  decodeAgentProfileList,
  decodeExecutionPreference,
} from './profileDecoders';
export {
  decodeAgentProfile,
  decodeAgentProfileById,
  decodeAgentProfileList,
  decodeExecutionPreference,
};
import { decodeOptionalExtraSeatFields } from './discussionCatalogDecoders';
export {
  decodeDiscussionPersonaDeleteResponse,
  decodeDiscussionPersonaItem,
  decodeDiscussionPersonaListResponse,
  decodeModeratorSystemPromptDeleteResponse,
  decodeModeratorSystemPromptItem,
  decodeModeratorSystemPromptListResponse,
} from './discussionCatalogDecoders';
import {
  decodeDiscussionActiveStepMultipartyFields,
  decodeDiscussionInterventionReceiptMultipartyFields,
  decodeDiscussionMultipartySessionFields,
  decodeOptionalDiscussionContextPreset,
  decodeOptionalDiscussionHarnessContextBudgets,
} from './discussionMultipartyDecoders';
import type {
  BatchDeleteConsoleProjectsResponse,
  BrokerMode,
  BrokerNodeStatus,
  BrokerSettingsResponse,
  ClaudeQuotaBucket,
  ClaudeQuotas,
  ClaudeQuotaWindow,
  CliLoginState,
  CliPathSource,
  CliSettingsResponse,
  CliQuotasResponse,
  AntigravityQuotas,
  AntigravityQuotaWindow,
  CodexQuotaWindow,
  CliToolKey,
  CliToolStatus,
  ConsoleChatDeleteResponse,
  ConsoleItemMeta,
  ConsoleItemMetaListResponse,
  ConsoleProjectItem,
  ConsoleProjectsResponse,
  ConsoleChatActionKind,
  ConsoleChatLiveEvent,
  ConsoleChatMessage,
  ConsoleChatEvent,
  ConsoleChatExecutionStatus,
  ConsoleChatResponse,
  ConsoleChatStreamFrame,
  ConsoleChatStreamStartedEvent,
  ConsoleNotificationCategory,
  ConsoleNotificationEventKind,
  ConsoleNotificationItem,
  ConsoleNotificationListResponse,
  ConsoleNotificationMutationResponse,
  ConsoleNotificationPubSubEvent,
  ConsoleNotificationTone,
  CommitDiscussionAdrResponse,
  CreateProfileResponse,
  CreateSwarmRunResponse,
  DiscussionActiveStepRecord,
  DiscussionAdaptiveStepTemplate,
  DiscussionAdrDraftResponse,
  DiscussionAdrReceipt,
  DiscussionAppliedPersona,
  DiscussionAppliedPersonas,
  DiscussionCitationCheckItem,
  DiscussionCitationKind,
  DiscussionCompactionItem,
  DiscussionCompactionSource,
  DiscussionConsensusOutcome,
  DiscussionConvergenceGateHarness,
  DiscussionDeleteResponse,
  DiscussionEpochCompletion,
  DiscussionEpochTerminationReason,
  DiscussionFollowupStepTemplate,
  DiscussionHandoffRecommendedMode,
  DiscussionHarnessPresetSummary,
  DiscussionHarnessRole,
  DiscussionHarnessTemplate,
  DiscussionInitialStepTemplate,
  DiscussionInjectedSteeringStep,
  DiscussionInterventionDisposition,
  DiscussionInterventionReceipt,
  DiscussionListResponse,
  DiscussionModelsSpec,
  DiscussionPendingExtension,
  DiscussionPlanHandoffErrorEvent,
  DiscussionPlanHandoffLiveEvent,
  DiscussionPlanHandoffResponse,
  DiscussionPlanHandoffStartedEvent,
  DiscussionPlanHandoffStreamFrame,
  DiscussionPlanHistoryItem,
  DiscussionPlanLaunchRecord,
  DiscussionRole,
  DiscussionSeatProvider,
  DiscussionSeatSpec,
  DiscussionSessionResponse,
  DiscussionSessionStatus,
  DiscussionSessionSummary,
  DiscussionSourceSnippetLine,
  DiscussionSourceSnippetResponse,
  DiscussionStepRecord,
  DiscussionStepStatus,
  DiscussionStreamDone,
  DiscussionStreamFrame,
  DiscussionStreamLiveEvent,
  DiscussionSystemHarness,
  DiscussionTurnRecord,
  EnsureConsoleProjectScopeResponse,
  VerifyDiscussionCitationsResponse,
  GovernanceBallot,
  GovernanceCandidate,
  GovernanceElection,
  GovernanceMember,
  GovernanceProposal,
  GovernanceProposalVote,
  GovernanceTeam,
  OAuthMcpStatusResponse,
  OrganizationGovernanceResponse,
  RetireProfileResponse,
  ClientSkillItem,
  ConvergeSwarmResponse,
  DaemonLogFileSnapshot,
  DaemonLogsResponse,
  DaemonTraceEvent,
  DaemonTraceSnapshot,
  McpCatalogTemplate,
  McpConnectionItem,
  McpConnectionsResponse,
  SkillPackageItem,
  SkillPackagesResponse,
  DagLineageKind,
  DagNodeLifecycle,
  DagNodeStatus,
  DagSettlementGovernance,
  ForgeActivityListResult,
  ForgeActivityLiveness,
  ForgeActivityProjection,
  ForgeActivityState,
  ForgeCanonicalDagStatus,
  ForgeConvergeSwarmResponse,
  ForgeDagCurrentResult,
  ForgeDagEdge,
  ForgeDagLineage,
  ForgeDagNode,
  ForgeDagProgressResponse,
  ForgeDagSettleResult,
  ForgeDashboardDagNodeStatus,
  ForgeDashboardDagSourceState,
  ForgeGoal,
  ForgeGoalListResponse,
  ForgeGoalStatusKind,
  ForgeGoalVerificationKind,
  ForgeErrorDetails,
  ForgeLocationEntry,
  ForgePrincipalKind,
  ForgeCreateSwarmRunResponse,
  ForgeWriterLeaseBlockingReason,
  ForgeWriterLeaseGetRequest,
  ForgeWriterLeaseGetResult,
  ForgeWriterLeaseRecoveryAction,
  ForgeWriterLeaseScopeEntry,
  ForgeWriterLeaseScopeKind,
  ForgeWriterLeaseState,
  ForgeWriterLeaseStatus,
  ForgeSettleSwarmResponse,
  ForgeSwarmSettledOutboxEntry,
  ForgeSwarmSettlementGetResult,
  ForgeSwarmSettlementReceipt,
  ForgeWorkspaceEntry,
  ForgeWorkspaceScope,
  HealthzResponse,
  LaunchLedgerStatus,
  LaunchUnknownReason,
  LocationState,
  MixedDagGovernanceResponse,
  MixedSwarmOverviewResponse,
  LaunchSwarmRunResponse,
  OrchestrationRealtimeEvent,
  OrchestrationResyncNotice,
  OrchestrationSseMessage,
  OutputStreamFrame,
  PostSwarmMessageResponse,
  RealtimeEventKind,
  RealtimeResyncReason,
  RealtimeResyncUnitReason,
  RegisteredWorkspaceScope,
  SettlementJournalState,
  SwarmBoardMessage,
  SwarmBoardPage,
  SwarmChannel,
  SwarmConvergenceGate,
  SwarmDispatchDisposition,
  SwarmDispatchTurnResponse,
  SwarmDispatchSupervision,
  SwarmDoorbellReason,
  SwarmDriverControlResponse,
  SwarmDriverStatus,
  SwarmExecutionPermissions,
  SwarmExecutionSnapshot,
  SwarmExecutionTimeouts,
  SwarmLaunchLedgerRecord,
  SwarmLaunchLedgerState,
  SwarmMember,
  SwarmMemberState,
  SwarmMcpGrant,
  SwarmModelSwitchResponse,
  SwarmPanelSeatKind,
  SwarmPrincipalIdentity,
  SwarmProcessOwnership,
  SwarmRoleKind,
  SwarmRun,
  SwarmWakeupBatch,
  SwarmRunInspection,
  SwarmRunModeKind,
  SwarmRunState,
  SwarmTerminalDisposition,
  SwarmVerdict,
  SwarmVerdictOutcome,
  SwarmVerificationPanel,
  SwarmWorkspaceMode,
  SyncAutonomyOutboxResponse,
  WorkspaceSkillMetadata,
  WorkspaceSkillScope,
  WorkspaceSkillsResponse,
} from './types';

// --- Enum Vocabularies ---

const LOCATION_STATES: readonly LocationState[] = ['enabled', 'disabled'];
const FORGE_ACTIVITY_STATES: readonly ForgeActivityState[] = ['open', 'closed', 'interrupted'];
const FORGE_ACTIVITY_LIVENESSES: readonly ForgeActivityLiveness[] = [
  'available',
  'live',
  'expired',
  'closed',
  'interrupted',
];
const FORGE_GOAL_STATUS_KINDS: readonly ForgeGoalStatusKind[] = [
  'active',
  'paused',
  'blocked',
  'completed',
  'failed',
  'cancelled',
];
const FORGE_GOAL_VERIFICATION_KINDS: readonly ForgeGoalVerificationKind[] = [
  'execution_succeeded',
  'file_present',
  'change_set_sealed',
  'checkpoint_ready',
];
const DASHBOARD_DAG_SOURCE_STATES: readonly ForgeDashboardDagSourceState[] = [
  'current',
  'unknown',
  'stale',
];
const DASHBOARD_DAG_NODE_STATUSES: readonly ForgeDashboardDagNodeStatus[] = [
  'pending',
  'running',
  'stopped',
  'verified',
  'failed',
  'unknown',
];
const CANONICAL_DAG_STATUSES: readonly ForgeCanonicalDagStatus[] = [
  'pending',
  'settled',
  'unknown',
];
const DAG_NODE_LIFECYCLES: readonly DagNodeLifecycle[] = [
  'pending',
  'active',
  'blocked',
  'completed',
  'failed',
  'skipped',
  'cancelled',
];
const DAG_NODE_STATUSES: readonly DagNodeStatus[] = [
  'pending',
  'ready',
  'active',
  'blocked',
  'completed',
  'failed',
  'skipped',
  'cancelled',
];
const DAG_LINEAGE_KINDS: readonly DagLineageKind[] = ['split', 'replace', 'merge'];
const SETTLEMENT_JOURNAL_STATES: readonly SettlementJournalState[] = [
  'prepared',
  'applied',
  'recovery_required',
];
const FORGE_PRINCIPAL_KINDS: readonly ForgePrincipalKind[] = [
  'trusted_stdio',
  'direct_token',
  'oauth_grant',
];
const LAUNCH_LEDGER_STATUSES: readonly LaunchLedgerStatus[] = [
  'PREPARED',
  'NOT_STARTED',
  'SPAWNED',
  'EXITED',
  'UNKNOWN',
];
const LAUNCH_UNKNOWN_REASONS: readonly LaunchUnknownReason[] = [
  'BOOT_RECOVERY_AFTER_SPAWN',
  'EXECUTION_TIMED_OUT',
  'OWNERSHIP_MISMATCH',
  'FORCED_TERMINATION',
];
const SWARM_RUN_MODE_KINDS: readonly SwarmRunModeKind[] = ['STANDALONE', 'DAG_NODE_HYBRID'];
const SWARM_RUN_STATES: readonly SwarmRunState[] = [
  'ACTIVE',
  'CONVERGING',
  'CANDIDATE_READY',
  'SETTLED',
  'ABORTED',
];
const SWARM_ROLE_KINDS: readonly SwarmRoleKind[] = [
  'COORDINATOR',
  'WORKER',
  'HELPER',
  'VERIFIER',
  'MONITOR',
];
const SWARM_WORKSPACE_MODES: readonly SwarmWorkspaceMode[] = ['INHERIT', 'SHARE', 'BRANCH'];
const SWARM_MEMBER_STATES: readonly SwarmMemberState[] = [
  'WAITING',
  'WAKE_QUEUED',
  'WORKING',
  'SUSPENDED_QUOTA',
  'STOPPED',
  'KILLED',
];
const SWARM_DOORBELL_REASONS: readonly SwarmDoorbellReason[] = [
  'DIRECT_MENTION',
  'CHANNEL_MENTION',
  'ALL_MENTION',
  'SYSTEM_STALL',
  'SYSTEM_LIVELOCK',
  'MANUAL_WAKE',
];
const SWARM_PANEL_SEAT_KINDS: readonly SwarmPanelSeatKind[] = ['AUTHOR', 'VERIFIER'];
const SWARM_VERDICT_OUTCOMES: readonly SwarmVerdictOutcome[] = [
  'ACCEPTED',
  'REJECTED',
  'NEEDS_CHANGES',
];
const SWARM_DRIVER_STATUSES: readonly SwarmDriverStatus[] = ['RUNNING', 'PAUSED', 'IDLE'];
const SWARM_TERMINAL_DISPOSITIONS: readonly SwarmTerminalDisposition[] = [
  'DELIVERED',
  'NEEDS_USER_DECISION',
  'HOLD_UNRESOLVED',
];
const REALTIME_EVENT_KINDS: readonly RealtimeEventKind[] = [
  'agent_state_changed',
  'agent_profile_state_changed',
  'logical_session_changed',
  'team_changed',
  'membership_changed',
  'leadership_changed',
  'provisioning_state_changed',
  'approval_request_changed',
  'approval_decision_changed',
  'approval_policy_changed',
  'agent_request_state_changed',
  'scheduling_changed',
  'workspace_scope_changed',
  'reviewer_assignment_changed',
  'reviewer_verdict_recorded',
  'execution_snapshot_committed',
  'swarm_run_changed',
  'swarm_channel_changed',
  'swarm_member_state_changed',
  'swarm_board_message_posted',
  'swarm_verdict_recorded',
  'swarm_stall_evaluated',
  'settlement_projected',
];
const REALTIME_RESYNC_REASONS: readonly RealtimeResyncUnitReason[] = [
  'hub_closed',
  'server_shutdown',
  'access_revoked',
  'authority_unavailable',
  'observation_gap',
];
const WORKSPACE_SKILL_SCOPES: readonly WorkspaceSkillScope[] = ['workspace', 'global', 'plugin'];

// --- Envelope & Error Helpers ---

export function decodeForgeErrorDetails(value: unknown, path: string): ForgeErrorDetails {
  const rec = expectRecord(value, path);
  return {
    code: expectNonEmptyString(requireField(rec, 'code', path), `${path}.code`),
    message: expectString(requireField(rec, 'message', path), `${path}.message`),
    category: expectString(requireField(rec, 'category', path), `${path}.category`),
    retryable: expectBoolean(requireField(rec, 'retryable', path), `${path}.retryable`),
    recovery_action: expectString(
      requireField(rec, 'recovery_action', path),
      `${path}.recovery_action`,
    ),
    recovery_hint: expectString(requireField(rec, 'recovery_hint', path), `${path}.recovery_hint`),
  };
}

export class ForgeEnvelopeFailure extends Error {
  public readonly requestId: string;
  public readonly details: ForgeErrorDetails;

  public constructor(requestId: string, details: ForgeErrorDetails) {
    super(`${details.code}: ${details.message}`);
    this.name = 'ForgeEnvelopeFailure';
    this.requestId = requestId;
    this.details = details;
  }
}

export function decodeForgeEnvelope<T>(
  value: unknown,
  path: string,
  decodeResult: (raw: unknown, resultPath: string) => T,
): T {
  const rec = expectRecord(value, path);
  const apiVersion = expectInteger(requireField(rec, 'forge_api', path), `${path}.forge_api`, {
    min: 1,
    max: 1,
  });
  if (apiVersion !== 1) {
    throw new WireDecodeError(`${path}.forge_api`, 'unsupported forge_api version');
  }
  const requestId = expectNonEmptyString(
    requireField(rec, 'request_id', path),
    `${path}.request_id`,
  );
  const ok = expectBoolean(requireField(rec, 'ok', path), `${path}.ok`);
  if (!ok) {
    const details = decodeForgeErrorDetails(requireField(rec, 'error', path), `${path}.error`);
    throw new ForgeEnvelopeFailure(requestId, details);
  }
  return decodeResult(requireField(rec, 'result', path), `${path}.result`);
}

// --- Diagnostics & Health ---

export function decodeHealthzResponse(value: unknown): HealthzResponse {
  const rec = expectRecord(value, 'healthz');
  const statusVal = expectString(requireField(rec, 'status', 'healthz'), 'healthz.status');
  if (statusVal !== 'alive') {
    throw new WireDecodeError('healthz.status', `expected "alive", got "${statusVal}"`);
  }
  return {
    status: 'alive',
    requestId: expectNonEmptyString(
      requireField(rec, 'request_id', 'healthz'),
      'healthz.request_id',
    ),
  };
}

// --- Forge Decoders ---

export function decodeForgeLocationList(value: unknown): readonly ForgeLocationEntry[] {
  return decodeForgeEnvelope(value, 'forge.locations', (res, path) => {
    const rec = expectRecord(res, path);
    return decodeArray(requireField(rec, 'entries', path), `${path}.entries`, (item, itemPath) => {
      const entry = expectRecord(item, itemPath);
      return {
        location_id: parseLocationId(
          requireField(entry, 'location_id', itemPath),
          `${itemPath}.location_id`,
        ),
        display_name: expectString(
          requireField(entry, 'display_name', itemPath),
          `${itemPath}.display_name`,
        ),
        revision: parseLocationRevision(
          requireField(entry, 'revision', itemPath),
          `${itemPath}.revision`,
        ),
        state: expectEnum(
          requireField(entry, 'state', itemPath),
          `${itemPath}.state`,
          LOCATION_STATES,
        ),
      };
    });
  });
}

export function decodeForgeWorkspaceList(value: unknown): readonly ForgeWorkspaceEntry[] {
  return decodeForgeEnvelope(value, 'forge.workspaces', (res, path) => {
    const rec = expectRecord(res, path);
    return decodeArray(requireField(rec, 'entries', path), `${path}.entries`, (item, itemPath) => {
      const entry = expectRecord(item, itemPath);
      return {
        locator: expectString(requireField(entry, 'locator', itemPath), `${itemPath}.locator`),
        display_name: expectString(
          requireField(entry, 'display_name', itemPath),
          `${itemPath}.display_name`,
        ),
        workspace_id: parseWorkspaceId(
          requireField(entry, 'workspace_id', itemPath),
          `${itemPath}.workspace_id`,
        ),
        workspace_revision: parseWorkspaceRevision(
          requireField(entry, 'workspace_revision', itemPath),
          `${itemPath}.workspace_revision`,
        ),
      };
    });
  });
}

function decodeForgeActivityProjection(value: unknown, path: string): ForgeActivityProjection {
  const rec = expectRecord(value, path);
  return {
    activity_id: parseActivityId(requireField(rec, 'activity_id', path), `${path}.activity_id`),
    workspace_id: parseWorkspaceId(
      requireField(rec, 'workspace_id', path),
      `${path}.workspace_id`,
    ),
    state: expectEnum(requireField(rec, 'state', path), `${path}.state`, FORGE_ACTIVITY_STATES),
    liveness: expectEnum(
      requireField(rec, 'liveness', path),
      `${path}.liveness`,
      FORGE_ACTIVITY_LIVENESSES,
    ),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 0 }),
    created_at_ms: expectInteger(
      requireField(rec, 'created_at_ms', path),
      `${path}.created_at_ms`,
      { min: 0 },
    ),
    updated_at_ms: expectInteger(
      requireField(rec, 'updated_at_ms', path),
      `${path}.updated_at_ms`,
      { min: 0 },
    ),
    lease_owner_id: expectNullable(
      requireField(rec, 'lease_owner_id', path),
      `${path}.lease_owner_id`,
      expectNonEmptyString,
    ),
    lease_until_ms: expectNullable(
      requireField(rec, 'lease_until_ms', path),
      `${path}.lease_until_ms`,
      (raw, p) => expectInteger(raw, p, { min: 0 }),
    ),
    lease_revision: expectInteger(
      requireField(rec, 'lease_revision', path),
      `${path}.lease_revision`,
      { min: 0 },
    ),
  };
}

export function decodeForgeActivityListEnvelope(
  value: unknown,
  expected?: {
    readonly locator: string;
    readonly workspace_id: WorkspaceId;
    readonly workspace_revision: number;
  },
): ForgeActivityListResult {
  return decodeForgeEnvelope(value, 'forge.activities.list', (res, path) => {
    const rec = expectRecord(res, path);
    const scopeRec = expectRecord(requireField(rec, 'scope', path), `${path}.scope`);
    const scope = {
      workspace_id: parseWorkspaceId(
        requireField(scopeRec, 'workspace_id', `${path}.scope`),
        `${path}.scope.workspace_id`,
      ),
      workspace_revision: parseWorkspaceRevision(
        requireField(scopeRec, 'workspace_revision', `${path}.scope`),
        `${path}.scope.workspace_revision`,
      ),
      locator: expectString(
        requireField(scopeRec, 'locator', `${path}.scope`),
        `${path}.scope.locator`,
      ),
    };
    const activities = decodeArray(
      requireField(rec, 'activities', path),
      `${path}.activities`,
      decodeForgeActivityProjection,
    );
    if (expected !== undefined) {
      requireCorrelation(scope.workspace_id, expected.workspace_id, `${path}.scope.workspace_id`);
      requireCorrelation(
        scope.workspace_revision,
        expected.workspace_revision,
        `${path}.scope.workspace_revision`,
      );
      requireCorrelation(scope.locator, expected.locator, `${path}.scope.locator`);
    }
    for (let idx = 0; idx < activities.length; idx += 1) {
      const activity = activities[idx];
      if (activity !== undefined) {
        requireCorrelation(
          activity.workspace_id,
          scope.workspace_id,
          `${path}.activities[${String(idx)}].workspace_id`,
        );
      }
    }
    return { scope, activities };
  });
}

function decodeForgeGoal(value: unknown, path: string): ForgeGoal {
  const rec = expectRecord(value, path);
  const statusPath = `${path}.status`;
  const statusRec = expectRecord(requireField(rec, 'status', path), statusPath);
  const verificationRequirements = decodeArray(
    requireField(rec, 'verificationRequirements', path),
    `${path}.verificationRequirements`,
    (raw, itemPath) => {
      const verificationRec = expectRecord(raw, itemPath);
      return {
        kind: expectEnum(
          requireField(verificationRec, 'kind', itemPath),
          `${itemPath}.kind`,
          FORGE_GOAL_VERIFICATION_KINDS,
        ),
        description: expectString(
          requireField(verificationRec, 'description', itemPath),
          `${itemPath}.description`,
        ),
      };
    },
  );
  return {
    goalId: parseGoalId(requireField(rec, 'goalId', path), `${path}.goalId`),
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 0 }),
    status: {
      kind: expectEnum(
        requireField(statusRec, 'kind', statusPath),
        `${statusPath}.kind`,
        FORGE_GOAL_STATUS_KINDS,
      ),
      reason: expectNullable(
        requireField(statusRec, 'reason', statusPath),
        `${statusPath}.reason`,
        expectString,
      ),
    },
    objective: expectString(requireField(rec, 'objective', path), `${path}.objective`),
    successCriteria: decodeArray(
      requireField(rec, 'successCriteria', path),
      `${path}.successCriteria`,
      expectString,
    ),
    constraints: decodeArray(
      requireField(rec, 'constraints', path),
      `${path}.constraints`,
      expectString,
    ),
    outOfScope: decodeArray(
      requireField(rec, 'outOfScope', path),
      `${path}.outOfScope`,
      expectString,
    ),
    verificationRequirements,
    stopConditions: decodeArray(
      requireField(rec, 'stopConditions', path),
      `${path}.stopConditions`,
      expectString,
    ),
    createdAtMs: expectInteger(
      requireField(rec, 'createdAtMs', path),
      `${path}.createdAtMs`,
      { min: 0 },
    ),
    updatedAtMs: expectInteger(
      requireField(rec, 'updatedAtMs', path),
      `${path}.updatedAtMs`,
      { min: 0 },
    ),
  };
}

export function decodeForgeGoalListResponse(
  value: unknown,
  expectedWorkspaceId: WorkspaceId,
): ForgeGoalListResponse {
  const path = 'orchestration.forge.goalList';
  const rec = expectRecord(value, path);
  const goals = decodeArray(requireField(rec, 'goals', path), `${path}.goals`, decodeForgeGoal);
  if (goals.length > 100) {
    throw new WireDecodeError(`${path}.goals`, 'exceeds the source result bound');
  }
  const seenGoalIds = new Set<string>();
  goals.forEach((goal, index) => {
    const goalPath = `${path}.goals[${String(index)}]`;
    requireCorrelation(goal.workspaceId, expectedWorkspaceId, `${goalPath}.workspaceId`);
    if (seenGoalIds.has(goal.goalId)) {
      throw new WireDecodeError(`${goalPath}.goalId`, 'duplicates a Goal identity');
    }
    seenGoalIds.add(goal.goalId);
  });
  return { goals };
}

export function decodeForgeDagProgressResponse(
  value: unknown,
  expected: {
    readonly workspaceId: WorkspaceId;
    readonly activityId: ActivityId;
    readonly goalId: GoalId;
  },
): ForgeDagProgressResponse {
  const path = 'orchestration.forge.dagProgress';
  const rec = expectRecord(value, path);
  const countsPath = `${path}.counts`;
  const countsRec = expectRecord(requireField(rec, 'counts', path), countsPath);
  const nodes = decodeArray(
    requireField(rec, 'nodes', path),
    `${path}.nodes`,
    (raw, nodePath) => {
      const nodeRec = expectRecord(raw, nodePath);
      return {
        nodeId: parseNodeId(requireField(nodeRec, 'nodeId', nodePath), `${nodePath}.nodeId`),
        title: expectString(requireField(nodeRec, 'title', nodePath), `${nodePath}.title`),
        nodeRevision: expectInteger(
          requireField(nodeRec, 'nodeRevision', nodePath),
          `${nodePath}.nodeRevision`,
          { min: 0 },
        ),
        status: expectEnum(
          requireField(nodeRec, 'status', nodePath),
          `${nodePath}.status`,
          DASHBOARD_DAG_NODE_STATUSES,
        ),
      };
    },
  );
  const counts = {
    pending: expectInteger(requireField(countsRec, 'pending', countsPath), `${countsPath}.pending`, {
      min: 0,
    }),
    running: expectInteger(requireField(countsRec, 'running', countsPath), `${countsPath}.running`, {
      min: 0,
    }),
    stopped: expectInteger(requireField(countsRec, 'stopped', countsPath), `${countsPath}.stopped`, {
      min: 0,
    }),
    verified: expectInteger(
      requireField(countsRec, 'verified', countsPath),
      `${countsPath}.verified`,
      { min: 0 },
    ),
    failed: expectInteger(requireField(countsRec, 'failed', countsPath), `${countsPath}.failed`, {
      min: 0,
    }),
    unknown: expectInteger(requireField(countsRec, 'unknown', countsPath), `${countsPath}.unknown`, {
      min: 0,
    }),
  };
  requireCorrelation(
    counts.pending,
    nodes.filter((node) => node.status === 'pending').length,
    `${countsPath}.pending`,
  );
  requireCorrelation(
    counts.running,
    nodes.filter((node) => node.status === 'running').length,
    `${countsPath}.running`,
  );
  requireCorrelation(
    counts.stopped,
    nodes.filter((node) => node.status === 'stopped').length,
    `${countsPath}.stopped`,
  );
  requireCorrelation(
    counts.verified,
    nodes.filter((node) => node.status === 'verified').length,
    `${countsPath}.verified`,
  );
  requireCorrelation(
    counts.failed,
    nodes.filter((node) => node.status === 'failed').length,
    `${countsPath}.failed`,
  );
  requireCorrelation(
    counts.unknown,
    nodes.filter((node) => node.status === 'unknown').length,
    `${countsPath}.unknown`,
  );
  const canonicalPath = `${path}.canonical`;
  const canonicalRec = expectRecord(requireField(rec, 'canonical', path), canonicalPath);
  const workspaceId = parseWorkspaceId(
    requireField(rec, 'workspaceId', path),
    `${path}.workspaceId`,
  );
  const activityId = parseActivityId(
    requireField(rec, 'activityId', path),
    `${path}.activityId`,
  );
  const goalId = parseGoalId(requireField(rec, 'goalId', path), `${path}.goalId`);
  requireCorrelation(workspaceId, expected.workspaceId, `${path}.workspaceId`);
  requireCorrelation(activityId, expected.activityId, `${path}.activityId`);
  requireCorrelation(goalId, expected.goalId, `${path}.goalId`);
  return {
    workspaceId,
    activityId,
    goalId,
    goalRevision: expectNullable(
      requireField(rec, 'goalRevision', path),
      `${path}.goalRevision`,
      (raw, revisionPath) => expectInteger(raw, revisionPath, { min: 0 }),
    ),
    dagRevision: expectNullable(
      requireField(rec, 'dagRevision', path),
      `${path}.dagRevision`,
      (raw, revisionPath) => expectInteger(raw, revisionPath, { min: 0 }),
    ),
    revisionId: expectNullable(
      requireField(rec, 'revisionId', path),
      `${path}.revisionId`,
      expectNonEmptyString,
    ),
    sourceState: expectEnum(
      requireField(rec, 'sourceState', path),
      `${path}.sourceState`,
      DASHBOARD_DAG_SOURCE_STATES,
    ),
    nodes,
    counts,
    canonical: {
      status: expectEnum(
        requireField(canonicalRec, 'status', canonicalPath),
        `${canonicalPath}.status`,
        CANONICAL_DAG_STATUSES,
      ),
    },
  };
}

function decodeForgeDagNode(value: unknown, path: string): ForgeDagNode {
  const rec = expectRecord(value, path);
  return {
    node_id: parseNodeId(requireField(rec, 'node_id', path), `${path}.node_id`),
    ordinal: expectInteger(requireField(rec, 'ordinal', path), `${path}.ordinal`, { min: 0 }),
    title: expectString(requireField(rec, 'title', path), `${path}.title`),
    objective: expectString(requireField(rec, 'objective', path), `${path}.objective`),
    acceptance: decodeArray(
      requireField(rec, 'acceptance', path),
      `${path}.acceptance`,
      expectString,
    ),
    lifecycle: expectEnum(
      requireField(rec, 'lifecycle', path),
      `${path}.lifecycle`,
      DAG_NODE_LIFECYCLES,
    ),
    lifecycle_reason: expectNullable(
      requireField(rec, 'lifecycle_reason', path),
      `${path}.lifecycle_reason`,
      expectString,
    ),
    status: expectEnum(requireField(rec, 'status', path), `${path}.status`, DAG_NODE_STATUSES),
    waiting_on: decodeArray(requireField(rec, 'waiting_on', path), `${path}.waiting_on`, (v, p) =>
      parseNodeId(v, p),
    ),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 0 }),
    evidence_count: expectInteger(
      requireField(rec, 'evidence_count', path),
      `${path}.evidence_count`,
      { min: 0 },
    ),
    created_at_ms: expectInteger(
      requireField(rec, 'created_at_ms', path),
      `${path}.created_at_ms`,
    ),
    updated_at_ms: expectInteger(
      requireField(rec, 'updated_at_ms', path),
      `${path}.updated_at_ms`,
    ),
  };
}

function decodeForgeDagEdge(value: unknown, path: string): ForgeDagEdge {
  const rec = expectRecord(value, path);
  return {
    upstream: parseNodeId(requireField(rec, 'upstream', path), `${path}.upstream`),
    downstream: parseNodeId(requireField(rec, 'downstream', path), `${path}.downstream`),
  };
}

function decodeForgeDagLineage(value: unknown, path: string): ForgeDagLineage {
  const rec = expectRecord(value, path);
  return {
    prior_node_id: parseNodeId(requireField(rec, 'prior_node_id', path), `${path}.prior_node_id`),
    successor_node_id: parseNodeId(
      requireField(rec, 'successor_node_id', path),
      `${path}.successor_node_id`,
    ),
    kind: expectEnum(requireField(rec, 'kind', path), `${path}.kind`, DAG_LINEAGE_KINDS),
  };
}

export function decodeForgeDagCurrentResult(value: unknown, path: string): ForgeDagCurrentResult {
  const rec = expectRecord(value, path);
  const found = expectBoolean(requireField(rec, 'found', path), `${path}.found`);
  if (!found) {
    return { found: expectLiteralFalse(found, `${path}.found`) };
  }
  return {
    found: expectLiteralTrue(found, `${path}.found`),
    goal_id: parseGoalId(requireField(rec, 'goal_id', path), `${path}.goal_id`),
    revision_id: expectNonEmptyString(
      requireField(rec, 'revision_id', path),
      `${path}.revision_id`,
    ),
    base_goal_revision: expectInteger(
      requireField(rec, 'base_goal_revision', path),
      `${path}.base_goal_revision`,
      { min: 0 },
    ),
    dag_revision: parseDagRevision(
      requireField(rec, 'dag_revision', path),
      `${path}.dag_revision`,
    ),
    parent_revision: expectNullable(
      requireField(rec, 'parent_revision', path),
      `${path}.parent_revision`,
      (v, p) => parseDagRevision(v, p),
    ),
    created_at_ms: expectInteger(
      requireField(rec, 'created_at_ms', path),
      `${path}.created_at_ms`,
    ),
    head_revision: parseDagRevision(
      requireField(rec, 'head_revision', path),
      `${path}.head_revision`,
    ),
    head_updated_at_ms: expectInteger(
      requireField(rec, 'head_updated_at_ms', path),
      `${path}.head_updated_at_ms`,
    ),
    node_count: expectInteger(requireField(rec, 'node_count', path), `${path}.node_count`, {
      min: 0,
    }),
    nodes: decodeArray(requireField(rec, 'nodes', path), `${path}.nodes`, decodeForgeDagNode),
    edges: decodeArray(requireField(rec, 'edges', path), `${path}.edges`, decodeForgeDagEdge),
    lineage: decodeArray(
      requireField(rec, 'lineage', path),
      `${path}.lineage`,
      decodeForgeDagLineage,
    ),
  };
}

export function decodeForgeDagCurrentEnvelope(value: unknown): ForgeDagCurrentResult {
  return decodeForgeEnvelope(value, 'forge.dag.current', decodeForgeDagCurrentResult);
}

function decodeForgeWriterLeaseScope(value: unknown, path: string): ForgeWorkspaceScope {
  const rec = expectRecord(value, path);
  const locatorRec = expectRecord(requireField(rec, 'locator', path), `${path}.locator`);
  return {
    workspace_id: parseWorkspaceId(
      requireField(rec, 'workspace_id', path),
      `${path}.workspace_id`,
    ),
    workspace_revision: parseWorkspaceRevision(
      requireField(rec, 'workspace_revision', path),
      `${path}.workspace_revision`,
    ),
    locator: {
      location_id: parseLocationId(
        requireField(locatorRec, 'location_id', `${path}.locator`),
        `${path}.locator.location_id`,
      ),
      expected_revision: parseLocationRevision(
        requireField(locatorRec, 'expected_revision', `${path}.locator`),
        `${path}.locator.expected_revision`,
      ),
      relative_root: expectString(
        requireField(locatorRec, 'relative_root', `${path}.locator`),
        `${path}.locator.relative_root`,
      ),
    },
  };
}

function decodeForgeWriterLeaseScopeEntry(value: unknown, path: string): ForgeWriterLeaseScopeEntry {
  const rec = expectRecord(value, path);
  const kind: ForgeWriterLeaseScopeKind = expectEnum(
    requireField(rec, 'kind', path),
    `${path}.kind`,
    ['exact_path', 'directory_subtree'] as const,
  );
  return {
    kind,
    pathBase64: expectString(requireField(rec, 'path_base64', path), `${path}.path_base64`),
  };
}

function decodeForgeWriterLeaseGetResult(value: unknown, path: string): ForgeWriterLeaseGetResult {
  const rec = expectRecord(value, path);
  const found = expectBoolean(requireField(rec, 'found', path), `${path}.found`);
  if (!found) {
    return { found: expectLiteralFalse(found, `${path}.found`) };
  }

  const state: ForgeWriterLeaseState = expectEnum(
    requireField(rec, 'state', path),
    `${path}.state`,
    ['active', 'released'] as const,
  );
  const status: ForgeWriterLeaseStatus = expectEnum(
    requireField(rec, 'status', path),
    `${path}.status`,
    ['active', 'expired_recovery_required', 'released'] as const,
  );
  const blockingReason: ForgeWriterLeaseBlockingReason = expectNullable(
    requireField(rec, 'blocking_reason', path),
    `${path}.blocking_reason`,
    (raw, p) => expectEnum(raw, p, ['expired_writer_lease'] as const),
  );
  const recoveryAction: ForgeWriterLeaseRecoveryAction = expectEnum(
    requireField(rec, 'recovery_action', path),
    `${path}.recovery_action`,
    ['none', 'writer_lease_recovery_release'] as const,
  );
  return {
    found: expectLiteralTrue(found, `${path}.found`),
    scope: decodeForgeWriterLeaseScope(requireField(rec, 'scope', path), `${path}.scope`),
    writer_lease_id: expectNonEmptyString(
      requireField(rec, 'writer_lease_id', path),
      `${path}.writer_lease_id`,
    ),
    workspace_id: parseWorkspaceId(
      requireField(rec, 'workspace_id', path),
      `${path}.workspace_id`,
    ),
    activity_id: parseActivityId(requireField(rec, 'activity_id', path), `${path}.activity_id`),
    owner_activity_id: parseActivityId(
      requireField(rec, 'owner_activity_id', path),
      `${path}.owner_activity_id`,
    ),
    agent_id: expectNonEmptyString(requireField(rec, 'agent_id', path), `${path}.agent_id`),
    session_id: expectNullable(
      requireField(rec, 'session_id', path),
      `${path}.session_id`,
      expectNonEmptyString,
    ),
    owner_session_id: expectNullable(
      requireField(rec, 'owner_session_id', path),
      `${path}.owner_session_id`,
      expectNonEmptyString,
    ),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    state,
    observed_at_ms: expectInteger(
      requireField(rec, 'observed_at_ms', path),
      `${path}.observed_at_ms`,
      { min: 0 },
    ),
    status,
    blocking_reason: blockingReason,
    recovery_action: recoveryAction,
    acquired_at_ms: expectInteger(
      requireField(rec, 'acquired_at_ms', path),
      `${path}.acquired_at_ms`,
      { min: 0 },
    ),
    updated_at_ms: expectInteger(
      requireField(rec, 'updated_at_ms', path),
      `${path}.updated_at_ms`,
      { min: 0 },
    ),
    lease_until_ms: expectInteger(
      requireField(rec, 'lease_until_ms', path),
      `${path}.lease_until_ms`,
      { min: 0 },
    ),
    scopes: decodeArray(
      requireField(rec, 'scopes', path),
      `${path}.scopes`,
      decodeForgeWriterLeaseScopeEntry,
    ),
    total_scope_count: expectInteger(
      requireField(rec, 'total_scope_count', path),
      `${path}.total_scope_count`,
      { min: 0 },
    ),
    scope_offset: expectInteger(
      requireField(rec, 'scope_offset', path),
      `${path}.scope_offset`,
      { min: 0 },
    ),
    next_scope_offset: expectNullable(
      requireField(rec, 'next_scope_offset', path),
      `${path}.next_scope_offset`,
      (raw, p) => expectInteger(raw, p, { min: 0 }),
    ),
    scope_page_limit: expectInteger(
      requireField(rec, 'scope_page_limit', path),
      `${path}.scope_page_limit`,
      { min: 1 },
    ),
  };
}

function requireCorrelation(actual: string | number, expected: string | number, path: string): void {
  if (actual !== expected) {
    throw new WireDecodeError(path, `does not match requested value ${String(expected)}`);
  }
}

function requireForgeWriterLeaseScopeMatch(
  actual: ForgeWorkspaceScope,
  expected: ForgeWorkspaceScope,
  path: string,
): void {
  requireCorrelation(actual.workspace_id, expected.workspace_id, `${path}.workspace_id`);
  requireCorrelation(
    actual.workspace_revision,
    expected.workspace_revision,
    `${path}.workspace_revision`,
  );
  requireCorrelation(actual.locator.location_id, expected.locator.location_id, `${path}.locator.location_id`);
  requireCorrelation(
    actual.locator.expected_revision,
    expected.locator.expected_revision,
    `${path}.locator.expected_revision`,
  );
  requireCorrelation(actual.locator.relative_root, expected.locator.relative_root, `${path}.locator.relative_root`);
}

export function decodeForgeWriterLeaseGetEnvelope(
  value: unknown,
  request: ForgeWriterLeaseGetRequest,
): ForgeWriterLeaseGetResult {
  return decodeForgeEnvelope(value, 'forge.writerLease.get', (raw, path) => {
    const result = decodeForgeWriterLeaseGetResult(raw, path);
    if (result.found) {
      requireForgeWriterLeaseScopeMatch(result.scope, request.scope, `${path}.scope`);
      requireCorrelation(result.workspace_id, request.scope.workspace_id, `${path}.workspace_id`);
      requireCorrelation(result.writer_lease_id, request.writerLeaseId, `${path}.writer_lease_id`);
      requireCorrelation(result.revision, request.expectedRevision, `${path}.revision`);
      requireCorrelation(result.owner_activity_id, result.activity_id, `${path}.owner_activity_id`);
      requireCorrelation(
        result.owner_session_id ?? '',
        result.session_id ?? '',
        `${path}.owner_session_id`,
      );
    }
    return result;
  });
}

export function decodeForgeDagSettleEnvelope(value: unknown): ForgeDagSettleResult {
  return decodeForgeEnvelope(value, 'forge.dag.settle', (res, path) => {
    const rec = expectRecord(res, path);
    return {
      settlement_id: parseSettlementId(
        requireField(rec, 'settlement_id', path),
        `${path}.settlement_id`,
      ),
      goal_id: parseGoalId(requireField(rec, 'goal_id', path), `${path}.goal_id`),
      dag_revision: parseDagRevision(
        requireField(rec, 'dag_revision', path),
        `${path}.dag_revision`,
      ),
      state: expectEnum(
        requireField(rec, 'state', path),
        `${path}.state`,
        SETTLEMENT_JOURNAL_STATES,
      ),
      settled_at_ms: expectInteger(
        requireField(rec, 'settled_at_ms', path),
        `${path}.settled_at_ms`,
      ),
      terminal_sink_node_ids: decodeArray(
        requireField(rec, 'terminal_sink_node_ids', path),
        `${path}.terminal_sink_node_ids`,
        (v, p) => parseNodeId(v, p),
      ),
      baseline_commit_oid: parseCommitOid(
        requireField(rec, 'baseline_commit_oid', path),
        `${path}.baseline_commit_oid`,
      ),
      candidate_commit_oid: parseCommitOid(
        requireField(rec, 'candidate_commit_oid', path),
        `${path}.candidate_commit_oid`,
      ),
      baseline_tree_blake3: parseSha256Hex(
        requireField(rec, 'baseline_tree_blake3', path),
        `${path}.baseline_tree_blake3`,
      ),
      settled_tree_blake3: parseSha256Hex(
        requireField(rec, 'settled_tree_blake3', path),
        `${path}.settled_tree_blake3`,
      ),
      settled_file_count: expectInteger(
        requireField(rec, 'settled_file_count', path),
        `${path}.settled_file_count`,
        { min: 0 },
      ),
      upserted_paths: decodeArray(
        requireField(rec, 'upserted_paths', path),
        `${path}.upserted_paths`,
        expectString,
      ),
      deleted_paths: decodeArray(
        requireField(rec, 'deleted_paths', path),
        `${path}.deleted_paths`,
        expectString,
      ),
    };
  });
}

// --- Orchestration Scope Decoders (Profile decoders live in ./profileDecoders) ---

export function decodeRegisteredWorkspaceScope(
  value: unknown,
  path: string,
): RegisteredWorkspaceScope {
  const rec = expectRecord(value, path);
  return {
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    locationId: parseLocationId(requireField(rec, 'locationId', path), `${path}.locationId`),
    locationRevision: parseLocationRevision(
      requireField(rec, 'locationRevision', path),
      `${path}.locationRevision`,
    ),
    workspaceRevision: parseWorkspaceRevision(
      requireField(rec, 'workspaceRevision', path),
      `${path}.workspaceRevision`,
    ),
    locator: expectString(requireField(rec, 'locator', path), `${path}.locator`),
    active: expectBoolean(requireField(rec, 'active', path), `${path}.active`),
    revision: parseScopeRevision(requireField(rec, 'revision', path), `${path}.revision`),
    generation: expectInteger(requireField(rec, 'generation', path), `${path}.generation`, {
      min: 0,
    }),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
  };
}

export function decodeWorkspaceScopeList(value: unknown): readonly RegisteredWorkspaceScope[] {
  return decodeArray(value, 'orchestration.scopes', decodeRegisteredWorkspaceScope);
}

// --- Swarm Decoders ---

export function decodeSwarmRun(value: unknown, path: string): SwarmRun {
  const rec = expectRecord(value, path);
  const modeRec = expectRecord(requireField(rec, 'mode', path), `${path}.mode`);
  const modeKind = expectEnum(
    requireField(modeRec, 'kind', `${path}.mode`),
    `${path}.mode.kind`,
    SWARM_RUN_MODE_KINDS,
  );
  const hybridTargetRaw = requireField(modeRec, 'hybridTarget', `${path}.mode`);
  const hybridTarget = expectNullable(hybridTargetRaw, `${path}.mode.hybridTarget`, (raw, p) => {
    const targetRec = expectRecord(raw, p);
    return {
      goalId: parseGoalId(requireField(targetRec, 'goalId', p), `${p}.goalId`),
      dagRevision: parseDagRevision(
        requireField(targetRec, 'dagRevision', p),
        `${p}.dagRevision`,
      ),
      nodeId: parseNodeId(requireField(targetRec, 'nodeId', p), `${p}.nodeId`),
      declaredWriteManifestBlake3Hex: parseSha256Hex(
        requireField(targetRec, 'declaredWriteManifestBlake3Hex', p),
        `${p}.declaredWriteManifestBlake3Hex`,
      ),
    };
  });

  return {
    swarmRunId: parseSwarmRunId(requireField(rec, 'swarmRunId', path), `${path}.swarmRunId`),
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    title: expectString(requireField(rec, 'title', path), `${path}.title`),
    mode: { kind: modeKind, hybridTarget },
    state: expectEnum(requireField(rec, 'state', path), `${path}.state`, SWARM_RUN_STATES),
    maxMembers: expectInteger(requireField(rec, 'maxMembers', path), `${path}.maxMembers`, {
      min: 1,
    }),
    maxSpawnDepth: expectInteger(
      requireField(rec, 'maxSpawnDepth', path),
      `${path}.maxSpawnDepth`,
      { min: 0, max: 255 },
    ),
    maxTotalTurns: expectInteger(
      requireField(rec, 'maxTotalTurns', path),
      `${path}.maxTotalTurns`,
      { min: 1 },
    ),
    totalTurnsUsed: expectInteger(
      requireField(rec, 'totalTurnsUsed', path),
      `${path}.totalTurnsUsed`,
      { min: 0 },
    ),
    requiredVerifierQuorum: expectInteger(
      requireField(rec, 'requiredVerifierQuorum', path),
      `${path}.requiredVerifierQuorum`,
      { min: 1 },
    ),
    allowWorkerAllMention: expectBoolean(
      requireField(rec, 'allowWorkerAllMention', path),
      `${path}.allowWorkerAllMention`,
    ),
    baselineCommitOid: expectString(
      requireField(rec, 'baselineCommitOid', path),
      `${path}.baselineCommitOid`,
    ),
    baselineTreeBlake3Hex: expectString(
      requireField(rec, 'baselineTreeBlake3Hex', path),
      `${path}.baselineTreeBlake3Hex`,
    ),
    convergedCommitOid: expectNullable(
      requireField(rec, 'convergedCommitOid', path),
      `${path}.convergedCommitOid`,
      expectString,
    ),
    convergedTreeBlake3Hex: expectNullable(
      requireField(rec, 'convergedTreeBlake3Hex', path),
      `${path}.convergedTreeBlake3Hex`,
      expectString,
    ),
    convergedDiffDigestHex: expectNullable(
      requireField(rec, 'convergedDiffDigestHex', path),
      `${path}.convergedDiffDigestHex`,
      expectString,
    ),
    stallNudgeCount: expectInteger(
      requireField(rec, 'stallNudgeCount', path),
      `${path}.stallNudgeCount`,
      { min: 0 },
    ),
    settlementRequestId: expectNullable(
      requireField(rec, 'settlementRequestId', path),
      `${path}.settlementRequestId`,
      (v, p) => parseRequestId(v, p),
    ),
    revision: parseSwarmRevision(requireField(rec, 'revision', path), `${path}.revision`),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`),
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
    ...(() => {
      const excludedModels = expectOptionalField(rec, 'excludedModels', path, (v, p) =>
        decodeArray(v, p, expectString),
      );
      return excludedModels !== undefined ? { excludedModels } : {};
    })(),
  };
}

export function decodeSwarmRunList(value: unknown): readonly SwarmRun[] {
  const rec = expectRecord(value, 'swarm.runs');
  return decodeArray(requireField(rec, 'runs', 'swarm.runs'), 'swarm.runs.runs', decodeSwarmRun);
}

function decodeSwarmMember(value: unknown, path: string): SwarmMember {
  const rec = expectRecord(value, path);
  const idRec = expectRecord(requireField(rec, 'identity', path), `${path}.identity`);
  const principalRec = expectRecord(
    requireField(idRec, 'principal', `${path}.identity`),
    `${path}.identity.principal`,
  );
  const executionPreference = expectOptionalField(rec, 'executionPreference', path, (v, p) =>
    expectNullable(v, p, decodeExecutionPreference),
  );
  const latestSnapshotId = expectOptionalField(rec, 'latestSnapshotId', path, (v, p) =>
    expectNullable(v, p, (sv, sp) => parseSnapshotId(sv, sp)),
  );
  const latestSnapshotAttempt = expectOptionalField(rec, 'latestSnapshotAttempt', path, (v, p) =>
    expectNullable(v, p, (nv, np) => expectInteger(nv, np, { min: 1 })),
  );

  return {
    memberId: parseSwarmMemberId(requireField(rec, 'memberId', path), `${path}.memberId`),
    swarmRunId: parseSwarmRunId(requireField(rec, 'swarmRunId', path), `${path}.swarmRunId`),
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    rosterName: expectString(requireField(rec, 'rosterName', path), `${path}.rosterName`),
    roleKind: expectEnum(
      requireField(rec, 'roleKind', path),
      `${path}.roleKind`,
      SWARM_ROLE_KINDS,
    ),
    parentMemberId: expectNullable(
      requireField(rec, 'parentMemberId', path),
      `${path}.parentMemberId`,
      (v, p) => parseSwarmMemberId(v, p),
    ),
    spawnDepth: expectInteger(requireField(rec, 'spawnDepth', path), `${path}.spawnDepth`, {
      min: 0,
      max: 255,
    }),
    workspaceMode: expectEnum(
      requireField(rec, 'workspaceMode', path),
      `${path}.workspaceMode`,
      SWARM_WORKSPACE_MODES,
    ),
    worktreePath: expectNullable(
      requireField(rec, 'worktreePath', path),
      `${path}.worktreePath`,
      expectString,
    ),
    memberState: expectEnum(
      requireField(rec, 'memberState', path),
      `${path}.memberState`,
      SWARM_MEMBER_STATES,
    ),
    identity: {
      profileId: parseProfileId(
        requireField(idRec, 'profileId', `${path}.identity`),
        `${path}.identity.profileId`,
      ),
      participantId: expectNonEmptyString(
        requireField(idRec, 'participantId', `${path}.identity`),
        `${path}.identity.participantId`,
      ),
      principal: {
        kind: expectEnum(
          requireField(principalRec, 'kind', `${path}.identity.principal`),
          `${path}.identity.principal.kind`,
          FORGE_PRINCIPAL_KINDS,
        ),
        id: expectString(
          requireField(principalRec, 'id', `${path}.identity.principal`),
          `${path}.identity.principal.id`,
        ),
      },
    },
    ...(executionPreference !== undefined ? { executionPreference } : {}),
    committedSeenSeq: parseSwarmBoardSeq(
      requireField(rec, 'committedSeenSeq', path),
      `${path}.committedSeenSeq`,
    ),
    inflightTargetSeq: parseSwarmBoardSeq(
      requireField(rec, 'inflightTargetSeq', path),
      `${path}.inflightTargetSeq`,
    ),
    activeSnapshotId: expectNullable(
      requireField(rec, 'activeSnapshotId', path),
      `${path}.activeSnapshotId`,
      (v, p) => parseSnapshotId(v, p),
    ),
    ...(latestSnapshotId !== undefined ? { latestSnapshotId } : {}),
    ...(latestSnapshotAttempt !== undefined ? { latestSnapshotAttempt } : {}),
    attemptEpoch: expectInteger(requireField(rec, 'attemptEpoch', path), `${path}.attemptEpoch`, {
      min: 0,
    }),
    turnsUsed: expectInteger(requireField(rec, 'turnsUsed', path), `${path}.turnsUsed`, {
      min: 0,
    }),
    pingPongPeerId: expectNullable(
      requireField(rec, 'pingPongPeerId', path),
      `${path}.pingPongPeerId`,
      (v, p) => parseSwarmMemberId(v, p),
    ),
    pingPongStreak: expectInteger(
      requireField(rec, 'pingPongStreak', path),
      `${path}.pingPongStreak`,
      { min: 0 },
    ),
    lastOutputCommitOid: expectNullable(
      requireField(rec, 'lastOutputCommitOid', path),
      `${path}.lastOutputCommitOid`,
      expectString,
    ),
    lastOutputTreeBlake3Hex: expectNullable(
      requireField(rec, 'lastOutputTreeBlake3Hex', path),
      `${path}.lastOutputTreeBlake3Hex`,
      expectString,
    ),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`),
  };
}

function decodeSwarmChannel(value: unknown, path: string): SwarmChannel {
  const rec = expectRecord(value, path);
  return {
    channelId: parseSwarmChannelId(requireField(rec, 'channelId', path), `${path}.channelId`),
    swarmRunId: parseSwarmRunId(requireField(rec, 'swarmRunId', path), `${path}.swarmRunId`),
    workspaceId: parseWorkspaceId(requireField(rec, 'workspaceId', path), `${path}.workspaceId`),
    name: expectString(requireField(rec, 'name', path), `${path}.name`),
    purpose: expectNullable(requireField(rec, 'purpose', path), `${path}.purpose`, expectString),
    createdByMemberId: expectNullable(
      requireField(rec, 'createdByMemberId', path),
      `${path}.createdByMemberId`,
      (raw, p) => parseSwarmMemberId(raw, p),
    ),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`),
  };
}

function decodeSwarmPrincipalIdentity(value: unknown, path: string): SwarmPrincipalIdentity {
  const rec = expectRecord(value, path);
  return {
    kind: expectEnum(
      requireField(rec, 'kind', path),
      `${path}.kind`,
      FORGE_PRINCIPAL_KINDS,
    ),
    id: expectString(requireField(rec, 'id', path), `${path}.id`),
  };
}

export function decodeCreateSwarmRunResponse(
  value: unknown,
  expectedWorkspaceId?: WorkspaceId,
): CreateSwarmRunResponse {
  const path = 'orchestration.swarm.create';
  const rec = expectRecord(value, path);
  const run = decodeSwarmRun(requireField(rec, 'run', path), `${path}.run`);
  const mainChannel = decodeSwarmChannel(
    requireField(rec, 'mainChannel', path),
    `${path}.mainChannel`,
  );
  if (expectedWorkspaceId !== undefined) {
    requireCorrelation(run.workspaceId, expectedWorkspaceId, `${path}.run.workspaceId`);
    requireCorrelation(
      mainChannel.workspaceId,
      expectedWorkspaceId,
      `${path}.mainChannel.workspaceId`,
    );
  }
  requireCorrelation(mainChannel.swarmRunId, run.swarmRunId, `${path}.mainChannel.swarmRunId`);
  return { run, mainChannel };
}

export function decodeForgeCreateSwarmRunResponse(
  value: unknown,
  expectedWorkspaceId: WorkspaceId,
): ForgeCreateSwarmRunResponse {
  const path = 'orchestration.swarm.forgeCreate';
  const rec = expectRecord(value, path);
  const run = decodeSwarmRun(requireField(rec, 'run', path), `${path}.run`);
  const mainChannel = decodeSwarmChannel(
    requireField(rec, 'mainChannel', path),
    `${path}.mainChannel`,
  );
  const principal = decodeSwarmPrincipalIdentity(
    requireField(rec, 'principal', path),
    `${path}.principal`,
  );
  requireCorrelation(run.workspaceId, expectedWorkspaceId, `${path}.run.workspaceId`);
  requireCorrelation(mainChannel.workspaceId, expectedWorkspaceId, `${path}.mainChannel.workspaceId`);
  requireCorrelation(mainChannel.swarmRunId, run.swarmRunId, `${path}.mainChannel.swarmRunId`);
  return { run, mainChannel, principal };
}

export function decodeAddSwarmMemberResponse(
  value: unknown,
  expected: {
    readonly workspaceId: WorkspaceId;
    readonly swarmRunId: SwarmRunId;
    readonly memberId: SwarmMemberId;
  },
): SwarmMember {
  const path = 'orchestration.swarm.addMember';
  const member = decodeSwarmMember(value, path);
  requireCorrelation(member.workspaceId, expected.workspaceId, `${path}.workspaceId`);
  requireCorrelation(member.swarmRunId, expected.swarmRunId, `${path}.swarmRunId`);
  requireCorrelation(member.memberId, expected.memberId, `${path}.memberId`);
  return member;
}

export function decodeSwarmBoardMessage(value: unknown, path: string): SwarmBoardMessage {
  const rec = expectRecord(value, path);
  return {
    messageId: parseSwarmMessageId(requireField(rec, 'messageId', path), `${path}.messageId`),
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    sequence: parseSwarmBoardSeq(requireField(rec, 'sequence', path), `${path}.sequence`),
    swarmRunId: parseSwarmRunId(requireField(rec, 'swarmRunId', path), `${path}.swarmRunId`),
    channelId: parseSwarmChannelId(requireField(rec, 'channelId', path), `${path}.channelId`),
    channelName: expectString(requireField(rec, 'channelName', path), `${path}.channelName`),
    authorMemberId: expectNullable(
      requireField(rec, 'authorMemberId', path),
      `${path}.authorMemberId`,
      (v, p) => parseSwarmMemberId(v, p),
    ),
    authorRosterName: expectString(
      requireField(rec, 'authorRosterName', path),
      `${path}.authorRosterName`,
    ),
    authorEpoch: expectNullable(
      requireField(rec, 'authorEpoch', path),
      `${path}.authorEpoch`,
      (v, p) => expectInteger(v, p, { min: 0 }),
    ),
    body: expectString(requireField(rec, 'body', path), `${path}.body`),
    submittedAtMs: expectInteger(
      requireField(rec, 'submittedAtMs', path),
      `${path}.submittedAtMs`,
    ),
  };
}

export function decodeSwarmVerdict(value: unknown, path: string): SwarmVerdict {
  const rec = expectRecord(value, path);
  return {
    verdictId: parseSwarmVerdictId(requireField(rec, 'verdictId', path), `${path}.verdictId`),
    requestId: parseRequestId(requireField(rec, 'requestId', path), `${path}.requestId`),
    panelId: parseSwarmPanelId(requireField(rec, 'panelId', path), `${path}.panelId`),
    swarmRunId: parseSwarmRunId(requireField(rec, 'swarmRunId', path), `${path}.swarmRunId`),
    verifierMemberId: parseSwarmMemberId(
      requireField(rec, 'verifierMemberId', path),
      `${path}.verifierMemberId`,
    ),
    outcome: expectEnum(
      requireField(rec, 'outcome', path),
      `${path}.outcome`,
      SWARM_VERDICT_OUTCOMES,
    ),
    reviewedDiffDigestHex: expectString(
      requireField(rec, 'reviewedDiffDigestHex', path),
      `${path}.reviewedDiffDigestHex`,
    ),
    rationale: expectString(requireField(rec, 'rationale', path), `${path}.rationale`),
    recordedAtMs: expectInteger(requireField(rec, 'recordedAtMs', path), `${path}.recordedAtMs`),
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
  };
}

function decodeSwarmVerificationPanel(value: unknown, path: string): SwarmVerificationPanel {
  const rec = expectRecord(value, path);
  return {
    panelId: parseSwarmPanelId(requireField(rec, 'panelId', path), `${path}.panelId`),
    swarmRunId: parseSwarmRunId(requireField(rec, 'swarmRunId', path), `${path}.swarmRunId`),
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    requiredQuorum: expectInteger(
      requireField(rec, 'requiredQuorum', path),
      `${path}.requiredQuorum`,
      { min: 1 },
    ),
    autoCreated: expectBoolean(requireField(rec, 'autoCreated', path), `${path}.autoCreated`),
    seats: decodeArray(requireField(rec, 'seats', path), `${path}.seats`, (raw, p) => {
      const seat = expectRecord(raw, p);
      return {
        memberId: parseSwarmMemberId(requireField(seat, 'memberId', p), `${p}.memberId`),
        seatKind: expectEnum(
          requireField(seat, 'seatKind', p),
          `${p}.seatKind`,
          SWARM_PANEL_SEAT_KINDS,
        ),
        assignedAtMs: expectInteger(
          requireField(seat, 'assignedAtMs', p),
          `${p}.assignedAtMs`,
        ),
      };
    }),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`),
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
  };
}

function decodeSwarmConvergenceGate(value: unknown, path: string): SwarmConvergenceGate {
  const rec = expectRecord(value, path);
  return {
    panelId: parseSwarmPanelId(requireField(rec, 'panelId', path), `${path}.panelId`),
    swarmRunId: parseSwarmRunId(requireField(rec, 'swarmRunId', path), `${path}.swarmRunId`),
    convergedDiffDigestHex: expectString(
      requireField(rec, 'convergedDiffDigestHex', path),
      `${path}.convergedDiffDigestHex`,
    ),
    requiredQuorum: expectInteger(
      requireField(rec, 'requiredQuorum', path),
      `${path}.requiredQuorum`,
      { min: 1 },
    ),
    acceptedVerdicts: decodeArray(
      requireField(rec, 'acceptedVerdicts', path),
      `${path}.acceptedVerdicts`,
      decodeSwarmVerdict,
    ),
  };
}

function decodeOptionalDriverStatus(
  rec: Record<string, unknown>,
  path: string,
): SwarmDriverStatus | undefined {
  const raw = expectOptionalField(rec, 'driverStatus', path, (v, p) =>
    expectNullable(v, p, (sv, sp) => expectEnum(sv, sp, SWARM_DRIVER_STATUSES)),
  );
  return raw ?? undefined;
}

function decodeOptionalTerminalDisposition(
  rec: Record<string, unknown>,
  path: string,
): SwarmTerminalDisposition | null | undefined {
  return expectOptionalField(rec, 'terminalDisposition', path, (v, p) =>
    expectNullable(v, p, (sv, sp) => expectEnum(sv, sp, SWARM_TERMINAL_DISPOSITIONS)),
  );
}

function decodeOptionalTerminalSummary(
  rec: Record<string, unknown>,
  path: string,
): string | null | undefined {
  return expectOptionalField(rec, 'terminalSummary', path, (v, p) =>
    expectNullable(v, p, expectString),
  );
}

export function decodeLaunchSwarmRunResponse(
  value: unknown,
  expectedWorkspaceId?: WorkspaceId,
): LaunchSwarmRunResponse {
  const path = 'orchestration.swarm.launch';
  const rec = expectRecord(value, path);
  const run = decodeSwarmRun(requireField(rec, 'run', path), `${path}.run`);
  const mainChannel = decodeSwarmChannel(requireField(rec, 'mainChannel', path), `${path}.mainChannel`);
  const members = decodeArray(requireField(rec, 'members', path), `${path}.members`, decodeSwarmMember);
  const driverStatus = expectEnum(requireField(rec, 'driverStatus', path), `${path}.driverStatus`, SWARM_DRIVER_STATUSES);
  const replayed = expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`);
  if (expectedWorkspaceId !== undefined) {
    requireCorrelation(run.workspaceId, expectedWorkspaceId, `${path}.run.workspaceId`);
    requireCorrelation(mainChannel.workspaceId, expectedWorkspaceId, `${path}.mainChannel.workspaceId`);
  }
  requireCorrelation(mainChannel.swarmRunId, run.swarmRunId, `${path}.mainChannel.swarmRunId`);
  for (let i = 0; i < members.length; i += 1) {
    const member = members[i];
    if (member !== undefined) {
      requireCorrelation(member.swarmRunId, run.swarmRunId, `${path}.members[${String(i)}].swarmRunId`);
      requireCorrelation(member.workspaceId, run.workspaceId, `${path}.members[${String(i)}].workspaceId`);
    }
  }
  return { run, mainChannel, members, driverStatus, replayed };
}

export function decodeSwarmDriverControlResponse(
  value: unknown,
  expected: { readonly workspaceId: WorkspaceId; readonly swarmRunId: SwarmRunId; readonly path: string },
): SwarmDriverControlResponse {
  const { workspaceId, swarmRunId, path } = expected;
  const rec = expectRecord(value, path);
  const run = decodeSwarmRun(requireField(rec, 'run', path), `${path}.run`);
  const members = decodeArray(requireField(rec, 'members', path), `${path}.members`, decodeSwarmMember);
  const driverStatus = expectEnum(requireField(rec, 'driverStatus', path), `${path}.driverStatus`, SWARM_DRIVER_STATUSES);
  const terminalDisposition = decodeOptionalTerminalDisposition(rec, path);
  const terminalSummary = decodeOptionalTerminalSummary(rec, path);
  requireCorrelation(run.workspaceId, workspaceId, `${path}.run.workspaceId`);
  requireCorrelation(run.swarmRunId, swarmRunId, `${path}.run.swarmRunId`);
  for (let i = 0; i < members.length; i += 1) {
    const member = members[i];
    if (member !== undefined) {
      requireCorrelation(member.swarmRunId, swarmRunId, `${path}.members[${String(i)}].swarmRunId`);
    }
  }
  return {
    run,
    members,
    driverStatus,
    ...(terminalDisposition !== undefined ? { terminalDisposition } : {}),
    ...(terminalSummary !== undefined ? { terminalSummary } : {}),
  };
}

export function decodeSwarmRunInspection(value: unknown, path = 'swarm.inspection'): SwarmRunInspection {
  const rec = expectRecord(value, path);
  const driverStatus = decodeOptionalDriverStatus(rec, path);
  const terminalDisposition = decodeOptionalTerminalDisposition(rec, path);
  const terminalSummary = decodeOptionalTerminalSummary(rec, path);
  return {
    run: decodeSwarmRun(requireField(rec, 'run', path), `${path}.run`),
    channels: decodeArray(
      requireField(rec, 'channels', path),
      `${path}.channels`,
      decodeSwarmChannel,
    ),
    members: decodeArray(requireField(rec, 'members', path), `${path}.members`, decodeSwarmMember),
    subscriptions: decodeArray(
      requireField(rec, 'subscriptions', path),
      `${path}.subscriptions`,
      (raw, p) => {
        const sub = expectRecord(raw, p);
        return {
          channelId: parseSwarmChannelId(requireField(sub, 'channelId', p), `${p}.channelId`),
          memberId: parseSwarmMemberId(requireField(sub, 'memberId', p), `${p}.memberId`),
        };
      },
    ),
    pendingDoorbells: decodeArray(
      requireField(rec, 'pendingDoorbells', path),
      `${path}.pendingDoorbells`,
      (raw, p) => {
        const db = expectRecord(raw, p);
        return {
          swarmRunId: parseSwarmRunId(requireField(db, 'swarmRunId', p), `${p}.swarmRunId`),
          targetMemberId: parseSwarmMemberId(
            requireField(db, 'targetMemberId', p),
            `${p}.targetMemberId`,
          ),
          sequence: expectInteger(requireField(db, 'sequence', p), `${p}.sequence`, { min: 0 }),
          reason: expectEnum(
            requireField(db, 'reason', p),
            `${p}.reason`,
            SWARM_DOORBELL_REASONS,
          ),
          enqueuedAtMs: expectInteger(requireField(db, 'enqueuedAtMs', p), `${p}.enqueuedAtMs`),
        };
      },
    ),
    verificationPanel: expectNullable(
      requireField(rec, 'verificationPanel', path),
      `${path}.verificationPanel`,
      decodeSwarmVerificationPanel,
    ),
    verdicts: decodeArray(
      requireField(rec, 'verdicts', path),
      `${path}.verdicts`,
      decodeSwarmVerdict,
    ),
    ...(driverStatus !== undefined ? { driverStatus } : {}),
    ...(terminalDisposition !== undefined ? { terminalDisposition } : {}),
    ...(terminalSummary !== undefined ? { terminalSummary } : {}),
  };
}

function decodeSwarmExecutionPermissions(
  value: unknown,
  path: string,
): SwarmExecutionPermissions {
  const rec = expectRecord(value, path);
  return {
    allowWorkspaceWrite: expectBoolean(
      requireField(rec, 'allowWorkspaceWrite', path),
      `${path}.allowWorkspaceWrite`,
    ),
    allowLocalShell: expectBoolean(
      requireField(rec, 'allowLocalShell', path),
      `${path}.allowLocalShell`,
    ),
    allowNetwork: expectBoolean(
      requireField(rec, 'allowNetwork', path),
      `${path}.allowNetwork`,
    ),
  };
}

function decodeSwarmExecutionTimeouts(value: unknown, path: string): SwarmExecutionTimeouts {
  const rec = expectRecord(value, path);
  return {
    startupTimeoutMs: expectInteger(
      requireField(rec, 'startupTimeoutMs', path),
      `${path}.startupTimeoutMs`,
      { min: 1 },
    ),
    executionTimeoutMs: expectInteger(
      requireField(rec, 'executionTimeoutMs', path),
      `${path}.executionTimeoutMs`,
      { min: 1 },
    ),
    terminationGraceMs: expectInteger(
      requireField(rec, 'terminationGraceMs', path),
      `${path}.terminationGraceMs`,
      { min: 1 },
    ),
  };
}

function decodeSwarmMcpGrant(value: unknown, path: string): SwarmMcpGrant {
  const rec = expectRecord(value, path);
  return {
    tokenId: expectNonEmptyString(requireField(rec, 'tokenId', path), `${path}.tokenId`),
    issuedAtMs: expectInteger(requireField(rec, 'issuedAtMs', path), `${path}.issuedAtMs`, {
      min: 0,
    }),
    expiresAtMs: expectInteger(requireField(rec, 'expiresAtMs', path), `${path}.expiresAtMs`, {
      min: 0,
    }),
  };
}

function decodeSwarmExecutionSnapshot(value: unknown, path: string): SwarmExecutionSnapshot {
  const rec = expectRecord(value, path);
  return {
    snapshotId: parseSnapshotId(requireField(rec, 'snapshotId', path), `${path}.snapshotId`),
    workspaceId: parseWorkspaceId(requireField(rec, 'workspaceId', path), `${path}.workspaceId`),
    goalId: parseGoalId(requireField(rec, 'goalId', path), `${path}.goalId`),
    dagRevision: parseDagRevision(
      requireField(rec, 'dagRevision', path),
      `${path}.dagRevision`,
    ),
    nodeId: parseNodeId(requireField(rec, 'nodeId', path), `${path}.nodeId`),
    assignmentId: parseAssignmentId(
      requireField(rec, 'assignmentId', path),
      `${path}.assignmentId`,
    ),
    attempt: expectInteger(requireField(rec, 'attempt', path), `${path}.attempt`, { min: 0 }),
    activityId: parseActivityId(requireField(rec, 'activityId', path), `${path}.activityId`),
    profileId: parseProfileId(requireField(rec, 'profileId', path), `${path}.profileId`),
    profileRevision: parseProfileRevision(
      requireField(rec, 'profileRevision', path),
      `${path}.profileRevision`,
    ),
    resolvedEngine: expectNonEmptyString(
      requireField(rec, 'resolvedEngine', path),
      `${path}.resolvedEngine`,
    ),
    resolvedModel: expectNonEmptyString(
      requireField(rec, 'resolvedModel', path),
      `${path}.resolvedModel`,
    ),
    resolvedReasoning: expectNullable(
      requireField(rec, 'resolvedReasoning', path),
      `${path}.resolvedReasoning`,
      expectString,
    ),
    rolePromptDigestHex: expectNullable(
      requireField(rec, 'rolePromptDigestHex', path),
      `${path}.rolePromptDigestHex`,
      expectString,
    ),
    worktreePath: expectString(requireField(rec, 'worktreePath', path), `${path}.worktreePath`),
    leaseId: expectNonEmptyString(requireField(rec, 'leaseId', path), `${path}.leaseId`),
    leaseRevision: expectInteger(
      requireField(rec, 'leaseRevision', path),
      `${path}.leaseRevision`,
      { min: 1 },
    ),
    leaseExpiresAtMs: expectInteger(
      requireField(rec, 'leaseExpiresAtMs', path),
      `${path}.leaseExpiresAtMs`,
      { min: 0 },
    ),
    mcpGrant: expectNullable(
      requireField(rec, 'mcpGrant', path),
      `${path}.mcpGrant`,
      decodeSwarmMcpGrant,
    ),
    permissions: decodeSwarmExecutionPermissions(
      requireField(rec, 'permissions', path),
      `${path}.permissions`,
    ),
    timeouts: decodeSwarmExecutionTimeouts(
      requireField(rec, 'timeouts', path),
      `${path}.timeouts`,
    ),
    committedAtMs: expectInteger(
      requireField(rec, 'committedAtMs', path),
      `${path}.committedAtMs`,
      { min: 0 },
    ),
  };
}

function decodeSwarmProcessOwnership(value: unknown, path: string): SwarmProcessOwnership {
  const rec = expectRecord(value, path);
  return {
    pid: expectInteger(requireField(rec, 'pid', path), `${path}.pid`, { min: 0 }),
    pgid: expectInteger(requireField(rec, 'pgid', path), `${path}.pgid`, { min: 0 }),
    startTime: expectNonEmptyString(requireField(rec, 'startTime', path), `${path}.startTime`),
    bootId: expectNonEmptyString(requireField(rec, 'bootId', path), `${path}.bootId`),
  };
}

function decodeSwarmLaunchLedgerState(value: unknown, path: string): SwarmLaunchLedgerState {
  const rec = expectRecord(value, path);
  return {
    status: expectEnum(requireField(rec, 'status', path), `${path}.status`, LAUNCH_LEDGER_STATUSES),
    ownership: expectNullable(
      requireField(rec, 'ownership', path),
      `${path}.ownership`,
      decodeSwarmProcessOwnership,
    ),
    exitCode: expectNullable(
      requireField(rec, 'exitCode', path),
      `${path}.exitCode`,
      (raw, p) => expectInteger(raw, p),
    ),
    unknownReason: expectNullable(
      requireField(rec, 'unknownReason', path),
      `${path}.unknownReason`,
      (raw, p) => expectEnum(raw, p, LAUNCH_UNKNOWN_REASONS),
    ),
    observedAtMs: expectNullable(
      requireField(rec, 'observedAtMs', path),
      `${path}.observedAtMs`,
      (raw, p) => expectInteger(raw, p, { min: 0 }),
    ),
  };
}

function decodeSwarmLaunchLedgerRecord(value: unknown, path: string): SwarmLaunchLedgerRecord {
  const rec = expectRecord(value, path);
  return {
    snapshotId: parseSnapshotId(requireField(rec, 'snapshotId', path), `${path}.snapshotId`),
    workspaceId: parseWorkspaceId(requireField(rec, 'workspaceId', path), `${path}.workspaceId`),
    goalId: parseGoalId(requireField(rec, 'goalId', path), `${path}.goalId`),
    dagRevision: parseDagRevision(
      requireField(rec, 'dagRevision', path),
      `${path}.dagRevision`,
    ),
    nodeId: parseNodeId(requireField(rec, 'nodeId', path), `${path}.nodeId`),
    assignmentId: parseAssignmentId(
      requireField(rec, 'assignmentId', path),
      `${path}.assignmentId`,
    ),
    attempt: expectInteger(requireField(rec, 'attempt', path), `${path}.attempt`, { min: 0 }),
    state: decodeSwarmLaunchLedgerState(requireField(rec, 'state', path), `${path}.state`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    updatedAtMs: expectInteger(
      requireField(rec, 'updatedAtMs', path),
      `${path}.updatedAtMs`,
      { min: 0 },
    ),
  };
}

function decodeSwarmDispatchSupervision(value: unknown, path: string): SwarmDispatchSupervision {
  const rec = expectRecord(value, path);
  return {
    status: expectNonEmptyString(requireField(rec, 'status', path), `${path}.status`),
    ledger: decodeSwarmLaunchLedgerRecord(requireField(rec, 'ledger', path), `${path}.ledger`),
    exitCode: expectNullable(
      requireField(rec, 'exitCode', path),
      `${path}.exitCode`,
      (raw, p) => expectInteger(raw, p),
    ),
    termination: expectNullable(
      requireField(rec, 'termination', path),
      `${path}.termination`,
      expectString,
    ),
    unknownReason: expectNullable(
      requireField(rec, 'unknownReason', path),
      `${path}.unknownReason`,
      (raw, p) => expectEnum(raw, p, LAUNCH_UNKNOWN_REASONS),
    ),
  };
}

function decodeSwarmDispatchDisposition(
  value: unknown,
  path: string,
): SwarmDispatchDisposition {
  const rec = expectRecord(value, path);
  return {
    kind: expectNonEmptyString(requireField(rec, 'kind', path), `${path}.kind`),
    member: decodeSwarmMember(requireField(rec, 'member', path), `${path}.member`),
    exitCode: expectNullable(
      requireField(rec, 'exitCode', path),
      `${path}.exitCode`,
      (raw, p) => expectInteger(raw, p),
    ),
    timedOut: expectBoolean(requireField(rec, 'timedOut', path), `${path}.timedOut`),
  };
}

function decodeSwarmWakeupBatch(value: unknown, path: string): SwarmWakeupBatch {
  const rec = expectRecord(value, path);
  return {
    swarmRunId: parseSwarmRunId(requireField(rec, 'swarmRunId', path), `${path}.swarmRunId`),
    member: decodeSwarmMember(requireField(rec, 'member', path), `${path}.member`),
    snapshotId: parseSnapshotId(requireField(rec, 'snapshotId', path), `${path}.snapshotId`),
    committedSeenSeq: parseSwarmBoardSeq(
      requireField(rec, 'committedSeenSeq', path),
      `${path}.committedSeenSeq`,
    ),
    inflightTargetSeq: parseSwarmBoardSeq(
      requireField(rec, 'inflightTargetSeq', path),
      `${path}.inflightTargetSeq`,
    ),
    messages: decodeArray(
      requireField(rec, 'messages', path),
      `${path}.messages`,
      decodeSwarmBoardMessage,
    ),
    totalBodyBytes: expectInteger(
      requireField(rec, 'totalBodyBytes', path),
      `${path}.totalBodyBytes`,
      { min: 0 },
    ),
  };
}

export function decodeSwarmDispatchReceipt(
  value: unknown,
  expected: {
    readonly workspaceId: WorkspaceId;
    readonly swarmRunId: SwarmRunId;
    readonly memberId: SwarmMemberId;
    readonly snapshotId: SnapshotId;
    readonly activityId: ActivityId | null;
  },
): SwarmDispatchTurnResponse {
  const path = 'orchestration.swarm.dispatch';
  const rec = expectRecord(value, path);
  const wakeupBatch = decodeSwarmWakeupBatch(
    requireField(rec, 'wakeupBatch', path),
    `${path}.wakeupBatch`,
  );
  const committedSnapshot = decodeSwarmExecutionSnapshot(
    requireField(rec, 'committedSnapshot', path),
    `${path}.committedSnapshot`,
  );
  const supervision = decodeSwarmDispatchSupervision(
    requireField(rec, 'supervision', path),
    `${path}.supervision`,
  );
  const disposition = decodeSwarmDispatchDisposition(
    requireField(rec, 'disposition', path),
    `${path}.disposition`,
  );
  const result = {
    wakeupBatch,
    committedSnapshot,
    supervision,
    disposition,
    usedParentSpawnerSlot: expectBoolean(
      requireField(rec, 'usedParentSpawnerSlot', path),
      `${path}.usedParentSpawnerSlot`,
    ),
  };

  requireCorrelation(wakeupBatch.swarmRunId, expected.swarmRunId, `${path}.wakeupBatch.swarmRunId`);
  requireCorrelation(wakeupBatch.snapshotId, expected.snapshotId, `${path}.wakeupBatch.snapshotId`);
  requireCorrelation(committedSnapshot.snapshotId, expected.snapshotId, `${path}.committedSnapshot.snapshotId`);
  requireCorrelation(committedSnapshot.workspaceId, expected.workspaceId, `${path}.committedSnapshot.workspaceId`);
  if (expected.activityId !== null) {
    requireCorrelation(
      committedSnapshot.activityId,
      expected.activityId,
      `${path}.committedSnapshot.activityId`,
    );
  }

  for (const [member, memberPath] of [
    [wakeupBatch.member, `${path}.wakeupBatch.member`],
    [disposition.member, `${path}.disposition.member`],
  ] as const) {
    requireCorrelation(member.workspaceId, expected.workspaceId, `${memberPath}.workspaceId`);
    requireCorrelation(member.swarmRunId, expected.swarmRunId, `${memberPath}.swarmRunId`);
    requireCorrelation(member.memberId, expected.memberId, `${memberPath}.memberId`);
  }
  for (const [index, message] of wakeupBatch.messages.entries()) {
    const messagePath = `${path}.wakeupBatch.messages[${String(index)}]`;
    requireCorrelation(message.workspaceId, expected.workspaceId, `${messagePath}.workspaceId`);
    requireCorrelation(message.swarmRunId, expected.swarmRunId, `${messagePath}.swarmRunId`);
  }

  const ledger = supervision.ledger;
  requireCorrelation(ledger.snapshotId, committedSnapshot.snapshotId, `${path}.supervision.ledger.snapshotId`);
  requireCorrelation(ledger.workspaceId, committedSnapshot.workspaceId, `${path}.supervision.ledger.workspaceId`);
  requireCorrelation(ledger.goalId, committedSnapshot.goalId, `${path}.supervision.ledger.goalId`);
  requireCorrelation(ledger.dagRevision, committedSnapshot.dagRevision, `${path}.supervision.ledger.dagRevision`);
  requireCorrelation(ledger.nodeId, committedSnapshot.nodeId, `${path}.supervision.ledger.nodeId`);
  requireCorrelation(ledger.assignmentId, committedSnapshot.assignmentId, `${path}.supervision.ledger.assignmentId`);
  requireCorrelation(ledger.attempt, committedSnapshot.attempt, `${path}.supervision.ledger.attempt`);
  return result;
}

export function decodeSwarmBoardPage(value: unknown): SwarmBoardPage {
  const path = 'swarm.boardPage';
  const rec = expectRecord(value, path);
  return {
    messages: decodeArray(
      requireField(rec, 'messages', path),
      `${path}.messages`,
      decodeSwarmBoardMessage,
    ),
    nextAfterSequence: expectNullable(
      requireField(rec, 'nextAfterSequence', path),
      `${path}.nextAfterSequence`,
      (v, p) => parseSwarmBoardSeq(v, p),
    ),
    hasMore: expectBoolean(requireField(rec, 'hasMore', path), `${path}.hasMore`),
  };
}

export function decodePostSwarmMessageResponse(value: unknown): PostSwarmMessageResponse {
  const path = 'swarm.postMessage';
  const rec = expectRecord(value, path);
  return {
    message: decodeSwarmBoardMessage(requireField(rec, 'message', path), `${path}.message`),
    wokenMemberIds: decodeArray(
      requireField(rec, 'wokenMemberIds', path),
      `${path}.wokenMemberIds`,
      (v, p) => parseSwarmMemberId(v, p),
    ),
    coalescedDoorbellMemberIds: decodeArray(
      requireField(rec, 'coalescedDoorbellMemberIds', path),
      `${path}.coalescedDoorbellMemberIds`,
      (v, p) => parseSwarmMemberId(v, p),
    ),
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
  };
}

export function decodeSwarmModelSwitchResponse(value: unknown): SwarmModelSwitchResponse {
  const path = 'swarm.modelSwitch';
  const rec = expectRecord(value, path);
  return {
    member: decodeSwarmMember(requireField(rec, 'member', path), `${path}.member`),
    profileId: parseProfileId(requireField(rec, 'profileId', path), `${path}.profileId`),
    profileRevision: parseProfileRevision(
      requireField(rec, 'profileRevision', path),
      `${path}.profileRevision`,
    ),
    resolvedPreference: decodeExecutionPreference(
      requireField(rec, 'resolvedPreference', path),
      `${path}.resolvedPreference`,
    ),
  };
}

export function decodeConvergeSwarmResponse(value: unknown): ConvergeSwarmResponse {
  const path = 'swarm.converge';
  const rec = expectRecord(value, path);
  return {
    run: decodeSwarmRun(requireField(rec, 'run', path), `${path}.run`),
    settled: expectBoolean(requireField(rec, 'settled', path), `${path}.settled`),
    gate: expectNullable(
      requireField(rec, 'gate', path),
      `${path}.gate`,
      decodeSwarmConvergenceGate,
    ),
  };
}

export function decodeForgeConvergeSwarmResponse(value: unknown): ForgeConvergeSwarmResponse {
  const path = 'swarm.forgeConverge';
  const rec = expectRecord(value, path);
  return {
    run: decodeSwarmRun(requireField(rec, 'run', path), `${path}.run`),
    changedFiles: decodeArray(
      requireField(rec, 'changedFiles', path),
      `${path}.changedFiles`,
      expectString,
    ),
    gate: expectNullable(
      requireField(rec, 'gate', path),
      `${path}.gate`,
      decodeSwarmConvergenceGate,
    ),
  };
}

function decodeSyncAutonomyOutboxResponse(value: unknown, path: string): SyncAutonomyOutboxResponse {
  const rec = expectRecord(value, path);
  return {
    appliedCount: expectInteger(requireField(rec, 'appliedCount', path), `${path}.appliedCount`, {
      min: 0,
    }),
    dagSettledCount: expectInteger(
      requireField(rec, 'dagSettledCount', path),
      `${path}.dagSettledCount`,
      { min: 0 },
    ),
    swarmSettledCount: expectInteger(
      requireField(rec, 'swarmSettledCount', path),
      `${path}.swarmSettledCount`,
      { min: 0 },
    ),
    lastSequence: parseForgeOutboxSequence(
      requireField(rec, 'lastSequence', path),
      `${path}.lastSequence`,
    ),
  };
}

export function decodeForgeSettleSwarmResponse(value: unknown): ForgeSettleSwarmResponse {
  const path = 'swarm.forgeSettle';
  const rec = expectRecord(value, path);
  return {
    run: decodeSwarmRun(requireField(rec, 'run', path), `${path}.run`),
    gate: decodeSwarmConvergenceGate(requireField(rec, 'gate', path), `${path}.gate`),
    settlementId: parseSettlementId(
      requireField(rec, 'settlementId', path),
      `${path}.settlementId`,
    ),
    settledFileCount: expectInteger(
      requireField(rec, 'settledFileCount', path),
      `${path}.settledFileCount`,
      { min: 0 },
    ),
    settledAtMs: expectInteger(requireField(rec, 'settledAtMs', path), `${path}.settledAtMs`),
    outboxSequence: expectNullable(
      requireField(rec, 'outboxSequence', path),
      `${path}.outboxSequence`,
      (v, p) => parseForgeOutboxSequence(v, p),
    ),
    outboxSync: expectNullable(
      requireField(rec, 'outboxSync', path),
      `${path}.outboxSync`,
      decodeSyncAutonomyOutboxResponse,
    ),
    purgedEphemeral: expectBoolean(
      requireField(rec, 'purgedEphemeral', path),
      `${path}.purgedEphemeral`,
    ),
  };
}

// --- Mixed Composition Decoders ---

function decodeDagSettlementGovernance(value: unknown, path: string): DagSettlementGovernance {
  const rec = expectRecord(value, path);
  return {
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    goalId: parseGoalId(requireField(rec, 'goalId', path), `${path}.goalId`),
    dagRevision: parseDagRevision(
      requireField(rec, 'dagRevision', path),
      `${path}.dagRevision`,
    ),
    migrationId: parseMigrationId(
      requireField(rec, 'migrationId', path),
      `${path}.migrationId`,
    ),
    sourceSequence: parseForgeOutboxSequence(
      requireField(rec, 'sourceSequence', path),
      `${path}.sourceSequence`,
    ),
    settlementId: parseSettlementId(
      requireField(rec, 'settlementId', path),
      `${path}.settlementId`,
    ),
    coordinatorAgentId: expectNonEmptyString(
      requireField(rec, 'coordinatorAgentId', path),
      `${path}.coordinatorAgentId`,
    ),
    coordinatorParticipantId: expectNullable(
      requireField(rec, 'coordinatorParticipantId', path),
      `${path}.coordinatorParticipantId`,
      expectString,
    ),
    workspaceLeadershipRevision: expectNullable(
      requireField(rec, 'workspaceLeadershipRevision', path),
      `${path}.workspaceLeadershipRevision`,
      (v, p) => expectInteger(v, p, { min: 0 }),
    ),
    acceptedWorkCreditCount: expectInteger(
      requireField(rec, 'acceptedWorkCreditCount', path),
      `${path}.acceptedWorkCreditCount`,
      { min: 0 },
    ),
    evaluatedAssignmentCount: expectInteger(
      requireField(rec, 'evaluatedAssignmentCount', path),
      `${path}.evaluatedAssignmentCount`,
      { min: 0 },
    ),
    startedMissionPlanId: expectNullable(
      requireField(rec, 'startedMissionPlanId', path),
      `${path}.startedMissionPlanId`,
      expectString,
    ),
    startedMissionPlanRevision: expectNullable(
      requireField(rec, 'startedMissionPlanRevision', path),
      `${path}.startedMissionPlanRevision`,
      (v, p) => expectInteger(v, p, { min: 0 }),
    ),
    settledAtMs: expectInteger(requireField(rec, 'settledAtMs', path), `${path}.settledAtMs`, {
      min: 0,
    }),
    recallVoterFulfillmentEligible: expectBoolean(
      requireField(rec, 'recallVoterFulfillmentEligible', path),
      `${path}.recallVoterFulfillmentEligible`,
    ),
  };
}

export function decodeMixedDagGovernanceResponse(value: unknown): MixedDagGovernanceResponse {
  const path = 'mixed.dagGovernance';
  const rec = expectRecord(value, path);
  return {
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    goalId: parseGoalId(requireField(rec, 'goalId', path), `${path}.goalId`),
    forgeRequestId: parseRequestId(
      requireField(rec, 'forgeRequestId', path),
      `${path}.forgeRequestId`,
    ),
    forgeDag: decodeForgeDagCurrentEnvelope(requireField(rec, 'forge', path)),
    governance: decodeDagSettlementGovernance(
      requireField(rec, 'governance', path),
      `${path}.governance`,
    ),
  };
}

function decodeForgeSwarmSettlementReceipt(
  value: unknown,
  path: string,
): ForgeSwarmSettlementReceipt {
  const rec = expectRecord(value, path);
  const targetRec = expectRecord(requireField(rec, 'target', path), `${path}.target`);
  const targetKind = expectEnum(
    requireField(targetRec, 'kind', `${path}.target`),
    `${path}.target.kind`,
    ['standalone_swarm', 'dag_node_hybrid'] as const,
  );
  const goalId = expectOptionalField(targetRec, 'goal_id', `${path}.target`, (v, p) =>
    parseGoalId(v, p),
  );
  const nodeId = expectOptionalField(targetRec, 'node_id', `${path}.target`, (v, p) =>
    parseNodeId(v, p),
  );

  return {
    settlement_id: parseSettlementId(
      requireField(rec, 'settlement_id', path),
      `${path}.settlement_id`,
    ),
    swarm_run_id: parseSwarmRunId(
      requireField(rec, 'swarm_run_id', path),
      `${path}.swarm_run_id`,
    ),
    target: {
      kind: targetKind,
      ...(goalId !== undefined ? { goal_id: goalId } : {}),
      ...(nodeId !== undefined ? { node_id: nodeId } : {}),
    },
    state: expectEnum(
      requireField(rec, 'state', path),
      `${path}.state`,
      SETTLEMENT_JOURNAL_STATES,
    ),
    settled_at_ms: expectInteger(requireField(rec, 'settled_at_ms', path), `${path}.settled_at_ms`),
    baseline_commit_oid: expectString(
      requireField(rec, 'baseline_commit_oid', path),
      `${path}.baseline_commit_oid`,
    ),
    converged_commit_oid: expectString(
      requireField(rec, 'converged_commit_oid', path),
      `${path}.converged_commit_oid`,
    ),
    baseline_tree_blake3: expectString(
      requireField(rec, 'baseline_tree_blake3', path),
      `${path}.baseline_tree_blake3`,
    ),
    settled_tree_blake3: expectString(
      requireField(rec, 'settled_tree_blake3', path),
      `${path}.settled_tree_blake3`,
    ),
    converged_diff_digest: expectString(
      requireField(rec, 'converged_diff_digest', path),
      `${path}.converged_diff_digest`,
    ),
    settled_file_count: expectInteger(
      requireField(rec, 'settled_file_count', path),
      `${path}.settled_file_count`,
      { min: 0 },
    ),
    upserted_paths: decodeArray(
      requireField(rec, 'upserted_paths', path),
      `${path}.upserted_paths`,
      expectString,
    ),
    deleted_paths: decodeArray(
      requireField(rec, 'deleted_paths', path),
      `${path}.deleted_paths`,
      expectString,
    ),
  };
}

function decodeForgeSwarmSettledOutboxEntry(
  value: unknown,
  path: string,
): ForgeSwarmSettledOutboxEntry {
  const rec = expectRecord(value, path);
  const factRec = expectRecord(requireField(rec, 'fact', path), `${path}.fact`);
  const factKind = expectString(requireField(factRec, 'kind', `${path}.fact`), `${path}.fact.kind`);
  if (factKind !== 'swarm_settled') {
    throw new WireDecodeError(`${path}.fact.kind`, `expected "swarm_settled", got "${factKind}"`);
  }

  return {
    sequence: parseForgeOutboxSequence(requireField(rec, 'sequence', path), `${path}.sequence`),
    migration_id: parseMigrationId(
      requireField(rec, 'migration_id', path),
      `${path}.migration_id`,
    ),
    destination_id: expectNonEmptyString(
      requireField(rec, 'destination_id', path),
      `${path}.destination_id`,
    ),
    workspace_id: parseWorkspaceId(
      requireField(rec, 'workspace_id', path),
      `${path}.workspace_id`,
    ),
    fact: {
      kind: 'swarm_settled',
      settlement_id: parseSettlementId(
        requireField(factRec, 'settlement_id', `${path}.fact`),
        `${path}.fact.settlement_id`,
      ),
      workspace_id: parseWorkspaceId(
        requireField(factRec, 'workspace_id', `${path}.fact`),
        `${path}.fact.workspace_id`,
      ),
      activity_id: expectNullable(
        requireField(factRec, 'activity_id', `${path}.fact`),
        `${path}.fact.activity_id`,
        (v, p) => parseActivityId(v, p),
      ),
      swarm_run_id: parseSwarmRunId(
        requireField(factRec, 'swarm_run_id', `${path}.fact`),
        `${path}.fact.swarm_run_id`,
      ),
      settled_file_count: expectInteger(
        requireField(factRec, 'settled_file_count', `${path}.fact`),
        `${path}.fact.settled_file_count`,
        { min: 0 },
      ),
      settled_tree_digest: expectString(
        requireField(factRec, 'settled_tree_digest', `${path}.fact`),
        `${path}.fact.settled_tree_digest`,
      ),
      converged_diff_digest: expectString(
        requireField(factRec, 'converged_diff_digest', `${path}.fact`),
        `${path}.fact.converged_diff_digest`,
      ),
      coordinator_agent_id: expectNonEmptyString(
        requireField(factRec, 'coordinator_agent_id', `${path}.fact`),
        `${path}.fact.coordinator_agent_id`,
      ),
      coordinator_session_id: expectNullable(
        requireField(factRec, 'coordinator_session_id', `${path}.fact`),
        `${path}.fact.coordinator_session_id`,
        expectString,
      ),
      settled_at_ms: expectInteger(
        requireField(factRec, 'settled_at_ms', `${path}.fact`),
        `${path}.fact.settled_at_ms`,
      ),
    },
  };
}

function decodeForgeSwarmSettlementGet(value: unknown, path: string): ForgeSwarmSettlementGetResult {
  return decodeForgeEnvelope(value, path, (res, resPath) => {
    const rec = expectRecord(res, resPath);
    return {
      workspace_id: parseWorkspaceId(
        requireField(rec, 'workspace_id', resPath),
        `${resPath}.workspace_id`,
      ),
      swarm_run_id: parseSwarmRunId(
        requireField(rec, 'swarm_run_id', resPath),
        `${resPath}.swarm_run_id`,
      ),
      receipt: expectNullable(
        requireField(rec, 'receipt', resPath),
        `${resPath}.receipt`,
        decodeForgeSwarmSettlementReceipt,
      ),
      outbox_entry: expectNullable(
        requireField(rec, 'outbox_entry', resPath),
        `${resPath}.outbox_entry`,
        decodeForgeSwarmSettledOutboxEntry,
      ),
    };
  });
}

export function decodeMixedSwarmOverviewResponse(value: unknown): MixedSwarmOverviewResponse {
  const path = 'mixed.swarmOverview';
  const rec = expectRecord(value, path);
  return {
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    swarmRunId: parseSwarmRunId(requireField(rec, 'swarmRunId', path), `${path}.swarmRunId`),
    forgeSettlement: decodeForgeSwarmSettlementGet(
      requireField(rec, 'forge', path),
      `${path}.forge`,
    ),
    orchestration: decodeSwarmRunInspection(
      requireField(rec, 'orchestration', path),
      `${path}.orchestration`,
    ),
  };
}

// --- Realtime SSE Decoders ---

function decodeResyncReason(value: unknown, path: string): RealtimeResyncReason {
  if (typeof value === 'string') {
    return expectEnum(value, path, REALTIME_RESYNC_REASONS);
  }
  const rec = expectRecord(value, path);
  const lagRec = expectRecord(requireField(rec, 'lag', path), `${path}.lag`);
  return {
    lag: {
      missedEvents: expectInteger(
        requireField(lagRec, 'missedEvents', `${path}.lag`),
        `${path}.lag.missedEvents`,
        { min: 0 },
      ),
    },
  };
}

export function decodeOrchestrationRealtimeEvent(
  value: unknown,
  path = 'sse.state_changed',
): OrchestrationRealtimeEvent {
  const rec = expectRecord(value, path);
  return {
    epoch: parseSseEpoch(requireField(rec, 'epoch', path), `${path}.epoch`),
    sequence: parsePositiveSseSequence(requireField(rec, 'sequence', path), `${path}.sequence`),
    kind: expectEnum(requireField(rec, 'kind', path), `${path}.kind`, REALTIME_EVENT_KINDS),
    resourceId: expectNonEmptyString(
      requireField(rec, 'resourceId', path),
      `${path}.resourceId`,
    ),
    resourceRevision: expectInteger(
      requireField(rec, 'resourceRevision', path),
      `${path}.resourceRevision`,
      { min: 0 },
    ),
    workspaceId: expectNullable(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
      (v, p) => parseWorkspaceId(v, p),
    ),
    occurredAtMs: expectInteger(requireField(rec, 'occurredAtMs', path), `${path}.occurredAtMs`, {
      min: 1,
    }),
  };
}

export function decodeOrchestrationResyncNotice(
  value: unknown,
  path = 'sse.resync_required',
): OrchestrationResyncNotice {
  const rec = expectRecord(value, path);
  return {
    reason: decodeResyncReason(requireField(rec, 'reason', path), `${path}.reason`),
    currentEpoch: parseSseEpoch(requireField(rec, 'currentEpoch', path), `${path}.currentEpoch`),
    lastDeliveredSequence: parseSseSequence(
      requireField(rec, 'lastDeliveredSequence', path),
      `${path}.lastDeliveredSequence`,
    ),
  };
}

export function decodeOrchestrationSseFrame(frame: RawSseFrame): OrchestrationSseMessage {
  const parsed = parseJsonText(frame.data, 'sse.data');
  if (frame.event === 'state_changed') {
    const event = decodeOrchestrationRealtimeEvent(parsed);
    if (frame.id === null) {
      throw new WireDecodeError('sse.id', 'state_changed frame requires id cursor');
    }
    const cursor = parseSseCursorString(frame.id, 'sse.id');
    if (cursor.epoch !== event.epoch || cursor.sequence !== event.sequence) {
      throw new WireDecodeError('sse.id', 'SSE id cursor disagrees with payload epoch/sequence');
    }
    return { type: 'state_changed', id: frame.id, event };
  }
  if (frame.event === 'resync_required') {
    const notice = decodeOrchestrationResyncNotice(parsed);
    const retryMs =
      frame.retry !== null && /^\d{1,10}$/.test(frame.retry) ? Number(frame.retry) : null;
    return { type: 'resync_required', retryMs, notice };
  }
  throw new WireDecodeError('sse.event', `unexpected SSE event name "${String(frame.event)}"`);
}

// --- Phase 2 Auxiliary Endpoint Decoders (#89 + #96) ---

export function decodeOutputStreamFrame(frame: RawSseFrame): OutputStreamFrame {
  const parsed = parseJsonText(frame.data, 'outputStream.data');
  if (frame.event === 'snapshot_prefix') {
    const path = 'outputStream.snapshot_prefix';
    const rec = expectRecord(parsed, path);
    return {
      type: 'snapshot_prefix',
      payload: {
        snapshotId: parseSnapshotId(requireField(rec, 'snapshotId', path), `${path}.snapshotId`),
        workspaceId: parseWorkspaceId(
          requireField(rec, 'workspaceId', path),
          `${path}.workspaceId`,
        ),
        offset: expectInteger(requireField(rec, 'offset', path), `${path}.offset`, { min: 0 }),
        text: expectString(requireField(rec, 'text', path), `${path}.text`),
        status: expectEnum(
          requireField(rec, 'status', path),
          `${path}.status`,
          LAUNCH_LEDGER_STATUSES,
        ),
      },
    };
  }
  if (frame.event === 'delta') {
    const path = 'outputStream.delta';
    const rec = expectRecord(parsed, path);
    return {
      type: 'delta',
      payload: {
        snapshotId: parseSnapshotId(requireField(rec, 'snapshotId', path), `${path}.snapshotId`),
        offset: expectInteger(requireField(rec, 'offset', path), `${path}.offset`, { min: 0 }),
        chunk: expectString(requireField(rec, 'chunk', path), `${path}.chunk`),
      },
    };
  }
  if (frame.event === 'completed') {
    const path = 'outputStream.completed';
    const rec = expectRecord(parsed, path);
    return {
      type: 'completed',
      payload: {
        snapshotId: parseSnapshotId(requireField(rec, 'snapshotId', path), `${path}.snapshotId`),
        totalBytes: expectInteger(requireField(rec, 'totalBytes', path), `${path}.totalBytes`, {
          min: 0,
        }),
        status: expectEnum(
          requireField(rec, 'status', path),
          `${path}.status`,
          LAUNCH_LEDGER_STATUSES,
        ),
        exitCode: expectNullable(requireField(rec, 'exitCode', path), `${path}.exitCode`, (v, p) =>
          expectInteger(v, p),
        ),
      },
    };
  }
  throw new WireDecodeError(
    'outputStream.event',
    `unexpected output-stream SSE event "${String(frame.event)}"`,
  );
}

function decodeWorkspaceSkillMetadata(value: unknown, path: string): WorkspaceSkillMetadata {
  const rec = expectRecord(value, path);
  const relativeId = expectNonEmptyString(
    requireField(rec, 'relativeId', path),
    `${path}.relativeId`,
  );
  return {
    name: expectNonEmptyString(requireField(rec, 'name', path), `${path}.name`),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    scope: expectEnum(requireField(rec, 'scope', path), `${path}.scope`, WORKSPACE_SKILL_SCOPES),
    relativeId,
    identifier: relativeId,
  };
}

export function decodeWorkspaceSkillsResponse(value: unknown): WorkspaceSkillsResponse {
  const path = 'mixed.workspaceSkills';
  const rec = expectRecord(value, path);
  const rawWsId = requireField(rec, 'workspaceId', path);
  const workspaceId = expectNullable(rawWsId, `${path}.workspaceId`, (v, p) =>
    parseWorkspaceId(v, p),
  );
  const rawSkills = expectArray(requireField(rec, 'skills', path), `${path}.skills`);
  const truncated = expectBoolean(requireField(rec, 'truncated', path), `${path}.truncated`);
  return {
    workspaceId,
    skills: decodeArray(rawSkills, `${path}.skills`, decodeWorkspaceSkillMetadata),
    truncated,
  };
}

function decodeDaemonLogFileSnapshot(value: unknown, path: string): DaemonLogFileSnapshot {
  const rec = expectRecord(value, path);
  return {
    service: expectNonEmptyString(requireField(rec, 'service', path), `${path}.service`),
    logPath: expectString(requireField(rec, 'log_path', path), `${path}.log_path`),
    available: expectBoolean(requireField(rec, 'available', path), `${path}.available`),
    sizeBytes: expectInteger(requireField(rec, 'size_bytes', path), `${path}.size_bytes`, {
      min: 0,
    }),
    lines: decodeArray(
      expectArray(requireField(rec, 'lines', path), `${path}.lines`),
      `${path}.lines`,
      expectString,
    ),
  };
}

function decodeDaemonTraceEvent(value: unknown, path: string): DaemonTraceEvent {
  const rec = expectRecord(value, path);
  const startRaw = requireField(rec, 'start_ms', path);
  const durationRaw = requireField(rec, 'duration_ms', path);
  return {
    name: expectString(requireField(rec, 'name', path), `${path}.name`),
    startMs: typeof startRaw === 'number' && Number.isFinite(startRaw) ? startRaw : 0,
    durationMs: typeof durationRaw === 'number' && Number.isFinite(durationRaw) ? durationRaw : 0,
    status: expectString(requireField(rec, 'status', path), `${path}.status`),
    httpStatus: expectNullable(
      requireField(rec, 'http_status', path),
      `${path}.http_status`,
      (v, p) => expectInteger(v, p),
    ),
    error: expectNullable(requireField(rec, 'error', path), `${path}.error`, expectString),
  };
}

function decodeDaemonTraceSnapshot(value: unknown, path: string): DaemonTraceSnapshot {
  const rec = expectRecord(value, path);
  const elapsedRaw = requireField(rec, 'elapsed_ms', path);
  return {
    traceId: expectNonEmptyString(requireField(rec, 'trace_id', path), `${path}.trace_id`),
    elapsedMs: typeof elapsedRaw === 'number' && Number.isFinite(elapsedRaw) ? elapsedRaw : 0,
    bffHttpStatus: expectInteger(
      requireField(rec, 'bff_http_status', path),
      `${path}.bff_http_status`,
    ),
    events: decodeArray(
      expectArray(requireField(rec, 'events', path), `${path}.events`),
      `${path}.events`,
      decodeDaemonTraceEvent,
    ),
  };
}

export function decodeDaemonLogsResponse(value: unknown): DaemonLogsResponse {
  const path = 'diagnostics.daemonLogs';
  const rec = expectRecord(value, path);
  return {
    logDirectory: expectString(requireField(rec, 'log_directory', path), `${path}.log_directory`),
    services: decodeArray(
      expectArray(requireField(rec, 'services', path), `${path}.services`),
      `${path}.services`,
      decodeDaemonLogFileSnapshot,
    ),
    recentTraces: decodeArray(
      expectArray(requireField(rec, 'recent_traces', path), `${path}.recent_traces`),
      `${path}.recent_traces`,
      decodeDaemonTraceSnapshot,
    ),
  };
}

function decodeMcpConnectionItem(value: unknown, path: string): McpConnectionItem {
  const rec = expectRecord(value, path);
  const clientRaw = expectString(requireField(rec, 'client', path), `${path}.client`);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    name: expectNonEmptyString(requireField(rec, 'name', path), `${path}.name`),
    client: clientRaw === 'antigravity' ? 'antigravity' : 'codex',
    transport: expectString(requireField(rec, 'transport', path), `${path}.transport`),
    endpoint: expectString(requireField(rec, 'endpoint', path), `${path}.endpoint`),
    enabled: expectBoolean(requireField(rec, 'enabled', path), `${path}.enabled`),
    sourcePath: expectString(requireField(rec, 'source_path', path), `${path}.source_path`),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
  };
}

function decodeMcpCatalogTemplate(value: unknown, path: string): McpCatalogTemplate {
  const rec = expectRecord(value, path);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    name: expectNonEmptyString(requireField(rec, 'name', path), `${path}.name`),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    transport: expectString(requireField(rec, 'transport', path), `${path}.transport`),
    endpoint: expectString(requireField(rec, 'endpoint', path), `${path}.endpoint`),
    authKind: expectString(requireField(rec, 'auth_kind', path), `${path}.auth_kind`),
    connectedCodex: expectBoolean(
      requireField(rec, 'connected_codex', path),
      `${path}.connected_codex`,
    ),
    connectedAntigravity: expectBoolean(
      requireField(rec, 'connected_antigravity', path),
      `${path}.connected_antigravity`,
    ),
  };
}

export function decodeMcpConnectionsResponse(value: unknown): McpConnectionsResponse {
  const path = 'console.mcpConnections';
  const rec = expectRecord(value, path);
  return {
    codexConfigPath: expectString(
      requireField(rec, 'codex_config_path', path),
      `${path}.codex_config_path`,
    ),
    antigravityConfigPath: expectString(
      requireField(rec, 'antigravity_config_path', path),
      `${path}.antigravity_config_path`,
    ),
    codexServers: decodeArray(
      expectArray(requireField(rec, 'codex_servers', path), `${path}.codex_servers`),
      `${path}.codex_servers`,
      decodeMcpConnectionItem,
    ),
    antigravityServers: decodeArray(
      expectArray(requireField(rec, 'antigravity_servers', path), `${path}.antigravity_servers`),
      `${path}.antigravity_servers`,
      decodeMcpConnectionItem,
    ),
    catalog: decodeArray(
      expectArray(requireField(rec, 'catalog', path), `${path}.catalog`),
      `${path}.catalog`,
      decodeMcpCatalogTemplate,
    ),
  };
}

function decodeClientSkillItem(value: unknown, path: string): ClientSkillItem {
  const rec = expectRecord(value, path);
  const rawClient = expectString(requireField(rec, 'client', path), `${path}.client`);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    name: expectNonEmptyString(requireField(rec, 'name', path), `${path}.name`),
    client: rawClient === 'codex' ? 'codex' : 'antigravity',
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    sourcePath: expectString(requireField(rec, 'source_path', path), `${path}.source_path`),
  };
}

function decodeSkillPackageItem(value: unknown, path: string): SkillPackageItem {
  const rec = expectRecord(value, path);
  return {
    packageId: expectNonEmptyString(
      requireField(rec, 'package_id', path),
      `${path}.package_id`,
    ),
    displayName: expectNonEmptyString(
      requireField(rec, 'display_name', path),
      `${path}.display_name`,
    ),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    skillIds: decodeArray(
      expectArray(requireField(rec, 'skill_ids', path), `${path}.skill_ids`),
      `${path}.skill_ids`,
      expectString,
    ),
    updatedAtMs: expectInteger(
      requireField(rec, 'updated_at_ms', path),
      `${path}.updated_at_ms`,
      { min: 0 },
    ),
  };
}

export function decodeSkillPackagesResponse(value: unknown): SkillPackagesResponse {
  const path = 'console.skillPackages';
  const rec = expectRecord(value, path);
  return {
    packages: decodeArray(
      expectArray(requireField(rec, 'packages', path), `${path}.packages`),
      `${path}.packages`,
      decodeSkillPackageItem,
    ),
    storageDbPath: expectOptionalField(rec, 'storage_db_path', path, expectString),
    codexSkillsPath: expectOptionalField(rec, 'codex_skills_path', path, expectString),
    antigravitySkillsPath: expectOptionalField(
      rec,
      'antigravity_skills_path',
      path,
      expectString,
    ),
    codexSkills: expectOptionalField(rec, 'codex_skills', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeClientSkillItem),
    ),
    antigravitySkills: expectOptionalField(rec, 'antigravity_skills', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeClientSkillItem),
    ),
  };
}

export { decodeSchedulesResponse } from './scheduledDecoders';

// --- Console Chat ---

function decodeStringList(value: unknown, path: string): readonly string[] {
  return decodeArray(value, path, expectString);
}

/** Reads a field that may be absent or `null` on the wire; both map to `null`. */
function readNullableField<T>(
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
const CONSOLE_CHAT_ACTION_KINDS: readonly ConsoleChatActionKind[] = [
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
  };
}

function decodeConsoleChatLiveEvent(value: unknown, path: string): ConsoleChatLiveEvent {
  const rec = expectRecord(value, path);
  return {
    sequence: expectInteger(requireField(rec, 'sequence', path), `${path}.sequence`, { min: 1 }),
    eventType: expectString(requireField(rec, 'event_type', path), `${path}.event_type`),
    itemType: readNullableField(rec, 'item_type', path, expectString),
    status: readNullableField(rec, 'status', path, expectString),
    actionKind: expectEnum(
      requireField(rec, 'action_kind', path),
      `${path}.action_kind`,
      CONSOLE_CHAT_ACTION_KINDS,
    ),
    actionLabel: expectString(requireField(rec, 'action_label', path), `${path}.action_label`),
    detail: readNullableField(rec, 'detail', path, expectString),
    reasoningSummary: readNullableField(rec, 'reasoning_summary', path, expectString),
    textPreview: readNullableField(rec, 'text_preview', path, expectString),
  };
}

export function decodeConsoleChatStreamFrame(frame: RawSseFrame): ConsoleChatStreamFrame | null {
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
  return null;
}

function decodeConsoleChatEvent(value: unknown, path: string): ConsoleChatEvent {
  const rec = expectRecord(value, path);
  return {
    sequence: expectInteger(requireField(rec, 'sequence', path), `${path}.sequence`, { min: 0 }),
    eventType: expectString(requireField(rec, 'event_type', path), `${path}.event_type`),
    itemType: readNullableField(rec, 'item_type', path, expectString),
    status: readNullableField(rec, 'status', path, expectString),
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
    reasoningSummary: readNullableField(rec, 'reasoning_summary', path, expectString),
    events:
      expectOptionalField(rec, 'events', path, (inner, innerPath) =>
        decodeArray(
          expectArray(inner, innerPath),
          innerPath,
          decodeConsoleChatEvent,
        ),
      ) ?? [],
    errorCode: readNullableField(rec, 'error_code', path, (inner, innerPath) =>
      expectEnum(inner, innerPath, CONSOLE_CHAT_ERROR_CODES),
    ),
    messages: decodeArray(
      requireField(rec, 'messages', path),
      `${path}.messages`,
      decodeConsoleChatMessage,
    ),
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

const CONSOLE_ITEM_META_KINDS = ['thread', 'dag', 'swarm', 'workspace'] as const;

function decodeConsoleItemMeta(value: unknown, path: string): ConsoleItemMeta {
  const rec = expectRecord(value, path);
  return {
    itemKind: expectEnum(
      requireField(rec, 'item_kind', path),
      `${path}.item_kind`,
      CONSOLE_ITEM_META_KINDS,
    ),
    itemId: expectString(requireField(rec, 'item_id', path), `${path}.item_id`),
    workspaceId: readNullableField(rec, 'workspace_id', path, expectString),
    customTitle: readNullableField(rec, 'custom_title', path, expectString),
    isFavorite: expectBoolean(requireField(rec, 'is_favorite', path), `${path}.is_favorite`),
    isDeleted: expectBoolean(requireField(rec, 'is_deleted', path), `${path}.is_deleted`),
    updatedAtMs: expectInteger(requireField(rec, 'updated_at_ms', path), `${path}.updated_at_ms`, {
      min: 0,
    }),
    parent_item_id: readNullableField(rec, 'parent_item_id', path, expectString),
    execution_mode: readNullableField(rec, 'execution_mode', path, expectString),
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

function decodeConsoleProjectItem(value: unknown, path: string): ConsoleProjectItem {
  const rec = expectRecord(value, path);
  return {
    projectId: parseWorkspaceId(requireField(rec, 'project_id', path), `${path}.project_id`),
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
    hiddenWorkspaceIds: decodeArray(
      expectArray(
        requireField(rec, 'hidden_workspace_ids', path),
        `${path}.hidden_workspace_ids`,
      ),
      `${path}.hidden_workspace_ids`,
      expectString,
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

// --- Agent profile mutations ---

export function decodeCreateProfileResponse(value: unknown): CreateProfileResponse {
  const path = 'orchestration.createProfile';
  const rec = expectRecord(value, path);
  return {
    profile: decodeAgentProfile(requireField(rec, 'profile', path), `${path}.profile`),
    created: expectBoolean(requireField(rec, 'created', path), `${path}.created`),
  };
}

export function decodeRetireProfileResponse(value: unknown): RetireProfileResponse {
  const path = 'orchestration.retireProfile';
  const rec = expectRecord(value, path);
  return {
    profile: decodeAgentProfile(requireField(rec, 'profile', path), `${path}.profile`),
  };
}

// --- Broker settings + OAuth/MCP status ---

const WIRE_BROKER_MODES = ['single', 'single_node', 'cluster'] as const;

function decodeBrokerMode(value: unknown, path: string): BrokerMode {
  const raw = expectEnum(value, path, WIRE_BROKER_MODES);
  return raw === 'cluster' ? 'cluster' : 'single';
}

function decodeBrokerNodeId(value: unknown, path: string): string {
  if (typeof value === 'number') {
    const num = expectNumber(value, path);
    return `node-${String(num)}`;
  }
  return expectString(value, path);
}

function decodeBrokerNodeStatus(value: unknown, path: string): BrokerNodeStatus {
  const rec = expectRecord(value, path);
  return {
    nodeId: decodeBrokerNodeId(requireField(rec, 'node_id', path), `${path}.node_id`),
    brokerAddress: expectString(requireField(rec, 'broker_address', path), `${path}.broker_address`),
    operationsAddress: expectString(
      requireField(rec, 'operations_address', path),
      `${path}.operations_address`,
    ),
    brokerReachable: expectBoolean(
      requireField(rec, 'broker_reachable', path),
      `${path}.broker_reachable`,
    ),
    operationsReachable: expectBoolean(
      requireField(rec, 'operations_reachable', path),
      `${path}.operations_reachable`,
    ),
    healthOk: expectBoolean(requireField(rec, 'health_ok', path), `${path}.health_ok`),
  };
}

export function decodeBrokerSettingsResponse(value: unknown): BrokerSettingsResponse {
  const path = 'diagnostics.broker';
  const rec = expectRecord(value, path);
  return {
    mode: decodeBrokerMode(requireField(rec, 'mode', path), `${path}.mode`),
    brokerAddress: expectString(requireField(rec, 'broker_address', path), `${path}.broker_address`),
    operationsAddress: expectString(
      requireField(rec, 'operations_address', path),
      `${path}.operations_address`,
    ),
    tlsEnabled: expectBoolean(requireField(rec, 'tls_enabled', path), `${path}.tls_enabled`),
    quorumSize: expectNumber(requireField(rec, 'quorum_size', path), `${path}.quorum_size`),
    fencingEpoch: expectNumber(requireField(rec, 'fencing_epoch', path), `${path}.fencing_epoch`),
    healthy: expectBoolean(requireField(rec, 'healthy', path), `${path}.healthy`),
    probedAtMs: expectNumber(requireField(rec, 'probed_at_ms', path), `${path}.probed_at_ms`),
    nodes: decodeArray(requireField(rec, 'nodes', path), `${path}.nodes`, decodeBrokerNodeStatus),
    updatedAtMs: expectNumber(requireField(rec, 'updated_at_ms', path), `${path}.updated_at_ms`),
    lastProbeDetail:
      typeof rec['last_probe_detail'] === 'string' ? rec['last_probe_detail'] : '',
  };
}

const WIRE_CLI_TOOLS: readonly CliToolKey[] = ['codex', 'agy', 'claude'];
const WIRE_CLI_SOURCES = [
  'configured',
  'path',
  'login_shell',
  'known_dir',
  'configured_invalid',
  'not_found',
] as const;
const WIRE_CLI_LOGIN_STATES = ['logged_in', 'logged_out', 'unknown'] as const;

function decodeCliToolStatus(value: unknown, path: string): CliToolStatus {
  const rec = expectRecord(value, path);
  const tool: CliToolKey = expectEnum(requireField(rec, 'tool', path), `${path}.tool`, WIRE_CLI_TOOLS);
  const source: CliPathSource = expectEnum(
    requireField(rec, 'source', path),
    `${path}.source`,
    WIRE_CLI_SOURCES,
  );
  const loginState: CliLoginState = expectEnum(
    requireField(rec, 'login_state', path),
    `${path}.login_state`,
    WIRE_CLI_LOGIN_STATES,
  );
  return {
    tool,
    displayName: expectString(requireField(rec, 'display_name', path), `${path}.display_name`),
    configuredPath: expectNullable(
      requireField(rec, 'configured_path', path),
      `${path}.configured_path`,
      expectString,
    ),
    effectivePath: expectNullable(
      requireField(rec, 'effective_path', path),
      `${path}.effective_path`,
      expectString,
    ),
    source,
    detectedCandidates: decodeArray(
      requireField(rec, 'detected_candidates', path),
      `${path}.detected_candidates`,
      expectString,
    ),
    executableValid: expectBoolean(
      requireField(rec, 'executable_valid', path),
      `${path}.executable_valid`,
    ),
    version: expectNullable(requireField(rec, 'version', path), `${path}.version`, expectString),
    loginState,
    loginDetail: expectString(requireField(rec, 'login_detail', path), `${path}.login_detail`),
    jsonStreamMode: expectString(
      requireField(rec, 'json_stream_mode', path),
      `${path}.json_stream_mode`,
    ),
    notes: decodeArray(requireField(rec, 'notes', path), `${path}.notes`, expectString),
  };
}

export function decodeCliSettingsResponse(value: unknown): CliSettingsResponse {
  const path = 'diagnostics.cli';
  const rec = expectRecord(value, path);
  return {
    tools: decodeArray(requireField(rec, 'tools', path), `${path}.tools`, decodeCliToolStatus),
    detectedAtMs: expectNumber(requireField(rec, 'detected_at_ms', path), `${path}.detected_at_ms`),
  };
}

function decodeCodexQuotaWindow(value: unknown, path: string): CodexQuotaWindow {
  const rec = expectRecord(value, path);
  return {
    usedPercent: expectInteger(requireField(rec, 'used_percent', path), path + '.used_percent', { min: 0, max: 100 }),
    durationMinutes: expectNullable(
      requireField(rec, 'duration_minutes', path),
      path + '.duration_minutes',
      (inner, innerPath) => expectInteger(inner, innerPath, { min: 1, max: 525_600 }),
    ),
    resetsAtSec: expectNullable(
      requireField(rec, 'resets_at_sec', path),
      path + '.resets_at_sec',
      (inner, innerPath) => expectInteger(inner, innerPath, { min: 0, max: 253_402_300_799 }),
    ),
  };
}

const CLI_QUOTA_STATES = ['available', 'unavailable', 'not_configured'] as const;

function decodeAntigravityQuotaWindow(value: unknown, path: string): AntigravityQuotaWindow {
  const rec = expectRecord(value, path);
  return {
    group: expectEnum(requireField(rec, 'group', path), path + '.group', ['gemini', 'claude_gpt_oss'] as const),
    durationMinutes: expectInteger(requireField(rec, 'duration_minutes', path), path + '.duration_minutes', { min: 1, max: 525_600 }),
    remainingFraction: expectNullable(requireField(rec, 'remaining_fraction', path), path + '.remaining_fraction', (inner, innerPath) => {
      const fraction = expectNumber(inner, innerPath);
      if (fraction < 0 || fraction > 1) throw new WireDecodeError(innerPath, 'expected a quota fraction between 0 and 1');
      return fraction;
    }),
    resetsAtSec: expectNullable(requireField(rec, 'resets_at_sec', path), path + '.resets_at_sec',
      (inner, innerPath) => expectInteger(inner, innerPath, { min: 0, max: 253_402_300_799 })),
  };
}

function decodeAntigravityQuotas(value: unknown, path: string): AntigravityQuotas {
  const rec = expectRecord(value, path);
  const state = expectEnum(requireField(rec, 'state', path), path + '.state', CLI_QUOTA_STATES);
  const windows = decodeArray(requireField(rec, 'windows', path), path + '.windows', decodeAntigravityQuotaWindow);
  const keys = new Set(windows.map(({ group, durationMinutes }) => group + ':' + String(durationMinutes)));
  if (windows.length > 4 || keys.size !== windows.length || (state === 'available') !== (windows.length > 0)) {
    throw new WireDecodeError(path, 'invalid Antigravity quota windows');
  }
  return { state, windows };
}

const CLAUDE_QUOTA_BUCKETS: readonly ClaudeQuotaBucket[] = ['all_models', 'fable', 'sonnet', 'opus'];

function decodeClaudeQuotaWindow(value: unknown, path: string): ClaudeQuotaWindow {
  const rec = expectRecord(value, path);
  return {
    bucket: expectEnum(requireField(rec, 'bucket', path), path + '.bucket', CLAUDE_QUOTA_BUCKETS),
    durationMinutes: expectInteger(
      requireField(rec, 'duration_minutes', path),
      path + '.duration_minutes',
      { min: 1, max: 525_600 },
    ),
    usedPercent: expectInteger(
      requireField(rec, 'used_percent', path),
      path + '.used_percent',
      { min: 0, max: 100 },
    ),
    resetsAtSec: expectNullable(
      requireField(rec, 'resets_at_sec', path),
      path + '.resets_at_sec',
      (inner, innerPath) => expectInteger(inner, innerPath, { min: 0, max: 253_402_300_799 }),
    ),
  };
}

function decodeClaudeQuotas(value: unknown, path: string): ClaudeQuotas {
  const rec = expectRecord(value, path);
  const state = expectEnum(requireField(rec, 'state', path), path + '.state', CLI_QUOTA_STATES);
  const windows = decodeArray(requireField(rec, 'windows', path), path + '.windows', decodeClaudeQuotaWindow);
  const keys = new Set(windows.map(({ bucket, durationMinutes }) => bucket + ':' + String(durationMinutes)));
  if (windows.length > 8 || keys.size !== windows.length || (state === 'available') !== (windows.length > 0)) {
    throw new WireDecodeError(path, 'invalid Claude quota windows');
  }
  return { state, windows };
}

export function decodeCliQuotasResponse(value: unknown): CliQuotasResponse {
  const path = 'diagnostics.cli.quotas';
  const rec = expectRecord(value, path);
  const codexState = expectEnum(requireField(rec, 'codex_state', path), path + '.codex_state', CLI_QUOTA_STATES);
  const primary = expectNullable(requireField(rec, 'primary', path), path + '.primary', decodeCodexQuotaWindow);
  const secondary = expectNullable(requireField(rec, 'secondary', path), path + '.secondary', decodeCodexQuotaWindow);
  if ((codexState === 'available') !== (primary !== null || secondary !== null)) {
    throw new WireDecodeError(path, 'Codex state does not match the reported limit windows');
  }
  return {
    codexState,
    primary,
    secondary,
    antigravity:
      expectOptionalField(rec, 'antigravity', path, (inner, innerPath) =>
        expectNullable(inner, innerPath, decodeAntigravityQuotas),
      ) ?? null,
    claude:
      expectOptionalField(rec, 'claude', path, (inner, innerPath) =>
        expectNullable(inner, innerPath, decodeClaudeQuotas),
      ) ?? null,
    observedAtMs: expectInteger(requireField(rec, 'observed_at_ms', path), path + '.observed_at_ms',
      { min: 0, max: 253_402_300_799_000 }),
  };
}

export function decodeOAuthMcpStatusResponse(value: unknown): OAuthMcpStatusResponse {
  const path = 'diagnostics.oauthMcpStatus';
  const rec = expectRecord(value, path);
  return {
    protectedResourceUrl: expectString(
      requireField(rec, 'protected_resource_url', path),
      `${path}.protected_resource_url`,
    ),
    authorizationServerUrl: expectString(
      requireField(rec, 'authorization_server_url', path),
      `${path}.authorization_server_url`,
    ),
    mcpEndpointUrl: expectString(
      requireField(rec, 'mcp_endpoint_url', path),
      `${path}.mcp_endpoint_url`,
    ),
    oauthEnabled: expectBoolean(requireField(rec, 'oauth_enabled', path), `${path}.oauth_enabled`),
    registeredClientsCount: expectNumber(
      requireField(rec, 'registered_clients_count', path),
      `${path}.registered_clients_count`,
    ),
    activeTokensCount: expectNumber(
      requireField(rec, 'active_tokens_count', path),
      `${path}.active_tokens_count`,
    ),
    supportedScopes: decodeStringList(
      requireField(rec, 'supported_scopes', path),
      `${path}.supported_scopes`,
    ),
    mcpTools: decodeStringList(requireField(rec, 'mcp_tools', path), `${path}.mcp_tools`),
  };
}

// --- Organization & Governance ---

function decodeGovernanceMember(value: unknown, path: string): GovernanceMember {
  const rec = expectRecord(value, path);
  return {
    agentId: expectString(requireField(rec, 'agent_id', path), `${path}.agent_id`),
    displayName: expectString(requireField(rec, 'display_name', path), `${path}.display_name`),
    model: expectString(requireField(rec, 'model', path), `${path}.model`),
    role: expectString(requireField(rec, 'role', path), `${path}.role`),
    tenureMinutes: expectNumber(
      requireField(rec, 'tenure_minutes', path),
      `${path}.tenure_minutes`,
    ),
    performancePct: expectNumber(
      requireField(rec, 'performance_pct', path),
      `${path}.performance_pct`,
    ),
    voterEligible: expectBoolean(
      requireField(rec, 'voter_eligible', path),
      `${path}.voter_eligible`,
    ),
    eligibilityReason: expectString(
      requireField(rec, 'eligibility_reason', path),
      `${path}.eligibility_reason`,
    ),
  };
}

function decodeGovernanceTeam(value: unknown, path: string): GovernanceTeam {
  const rec = expectRecord(value, path);
  return {
    teamId: expectString(requireField(rec, 'team_id', path), `${path}.team_id`),
    workspaceId: expectString(requireField(rec, 'workspace_id', path), `${path}.workspace_id`),
    name: expectString(requireField(rec, 'name', path), `${path}.name`),
    mission: expectString(requireField(rec, 'mission', path), `${path}.mission`),
    autoFormThresholdN: expectNumber(
      requireField(rec, 'auto_form_threshold_n', path),
      `${path}.auto_form_threshold_n`,
    ),
    orchestrationAgentId: expectString(
      requireField(rec, 'orchestration_agent_id', path),
      `${path}.orchestration_agent_id`,
    ),
    orchestrationAgentName: expectString(
      requireField(rec, 'orchestration_agent_name', path),
      `${path}.orchestration_agent_name`,
    ),
    leaderAgentId: readNullableField(rec, 'leader_agent_id', path, expectString),
    leaderAgentName: readNullableField(rec, 'leader_agent_name', path, expectString),
    leaderElectedAtMs: readNullableField(rec, 'leader_elected_at_ms', path, expectNumber),
    status: expectString(requireField(rec, 'status', path), `${path}.status`),
    members: decodeArray(
      requireField(rec, 'members', path),
      `${path}.members`,
      decodeGovernanceMember,
    ),
    createdAtMs: expectNumber(requireField(rec, 'created_at_ms', path), `${path}.created_at_ms`),
    updatedAtMs: expectNumber(requireField(rec, 'updated_at_ms', path), `${path}.updated_at_ms`),
  };
}

function decodeGovernanceCandidate(value: unknown, path: string): GovernanceCandidate {
  const rec = expectRecord(value, path);
  return {
    candidateId: expectString(requireField(rec, 'candidate_id', path), `${path}.candidate_id`),
    displayName: expectString(requireField(rec, 'display_name', path), `${path}.display_name`),
    model: expectString(requireField(rec, 'model', path), `${path}.model`),
    manifesto: expectString(requireField(rec, 'manifesto', path), `${path}.manifesto`),
    tenureMinutes: expectNumber(
      requireField(rec, 'tenure_minutes', path),
      `${path}.tenure_minutes`,
    ),
    performancePct: expectNumber(
      requireField(rec, 'performance_pct', path),
      `${path}.performance_pct`,
    ),
    yesVotes: expectNumber(requireField(rec, 'yes_votes', path), `${path}.yes_votes`),
    noVotes: expectNumber(requireField(rec, 'no_votes', path), `${path}.no_votes`),
    abstainVotes: expectNumber(requireField(rec, 'abstain_votes', path), `${path}.abstain_votes`),
  };
}

function decodeGovernanceBallot(value: unknown, path: string): GovernanceBallot {
  const rec = expectRecord(value, path);
  return {
    ballotId: expectString(requireField(rec, 'ballot_id', path), `${path}.ballot_id`),
    voterId: expectString(requireField(rec, 'voter_id', path), `${path}.voter_id`),
    voterName: expectString(requireField(rec, 'voter_name', path), `${path}.voter_name`),
    candidateId: expectString(requireField(rec, 'candidate_id', path), `${path}.candidate_id`),
    choice: expectString(requireField(rec, 'choice', path), `${path}.choice`),
    rationale: expectString(requireField(rec, 'rationale', path), `${path}.rationale`),
    castAtMs: expectNumber(requireField(rec, 'cast_at_ms', path), `${path}.cast_at_ms`),
  };
}

function decodeGovernanceElection(value: unknown, path: string): GovernanceElection {
  const rec = expectRecord(value, path);
  return {
    electionId: expectString(requireField(rec, 'election_id', path), `${path}.election_id`),
    teamId: expectString(requireField(rec, 'team_id', path), `${path}.team_id`),
    teamName: expectString(requireField(rec, 'team_name', path), `${path}.team_name`),
    workspaceId: expectString(requireField(rec, 'workspace_id', path), `${path}.workspace_id`),
    scopeKind: expectString(requireField(rec, 'scope_kind', path), `${path}.scope_kind`),
    state: expectString(requireField(rec, 'state', path), `${path}.state`),
    openedAtMs: expectNumber(requireField(rec, 'opened_at_ms', path), `${path}.opened_at_ms`),
    deadlineMs: expectNumber(requireField(rec, 'deadline_ms', path), `${path}.deadline_ms`),
    resolvedAtMs: readNullableField(rec, 'resolved_at_ms', path, expectNumber),
    slaWithin5mMet: readNullableField(rec, 'sla_within_5m_met', path, expectBoolean),
    electorateDigestSha256: expectString(
      requireField(rec, 'electorate_digest_sha256', path),
      `${path}.electorate_digest_sha256`,
    ),
    electorateSize: expectNumber(
      requireField(rec, 'electorate_size', path),
      `${path}.electorate_size`,
    ),
    quorumRequired: expectNumber(
      requireField(rec, 'quorum_required', path),
      `${path}.quorum_required`,
    ),
    candidates: decodeArray(
      requireField(rec, 'candidates', path),
      `${path}.candidates`,
      decodeGovernanceCandidate,
    ),
    ballots: decodeArray(
      requireField(rec, 'ballots', path),
      `${path}.ballots`,
      decodeGovernanceBallot,
    ),
    winnerAgentId: readNullableField(rec, 'winner_agent_id', path, expectString),
    winnerAgentName: readNullableField(rec, 'winner_agent_name', path, expectString),
  };
}

function decodeGovernanceProposalVote(value: unknown, path: string): GovernanceProposalVote {
  const rec = expectRecord(value, path);
  return {
    voteId: expectString(requireField(rec, 'vote_id', path), `${path}.vote_id`),
    voterId: expectString(requireField(rec, 'voter_id', path), `${path}.voter_id`),
    voterName: expectString(requireField(rec, 'voter_name', path), `${path}.voter_name`),
    verdict: expectString(requireField(rec, 'verdict', path), `${path}.verdict`),
    rationale: expectString(requireField(rec, 'rationale', path), `${path}.rationale`),
    castAtMs: expectNumber(requireField(rec, 'cast_at_ms', path), `${path}.cast_at_ms`),
  };
}

function decodeGovernanceProposal(value: unknown, path: string): GovernanceProposal {
  const rec = expectRecord(value, path);
  return {
    proposalId: expectString(requireField(rec, 'proposal_id', path), `${path}.proposal_id`),
    workspaceId: expectString(requireField(rec, 'workspace_id', path), `${path}.workspace_id`),
    teamId: readNullableField(rec, 'team_id', path, expectString),
    title: expectString(requireField(rec, 'title', path), `${path}.title`),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    category: expectString(requireField(rec, 'category', path), `${path}.category`),
    state: expectString(requireField(rec, 'state', path), `${path}.state`),
    quorumRequired: expectNumber(
      requireField(rec, 'quorum_required', path),
      `${path}.quorum_required`,
    ),
    passCount: expectNumber(requireField(rec, 'pass_count', path), `${path}.pass_count`),
    warnCount: expectNumber(requireField(rec, 'warn_count', path), `${path}.warn_count`),
    blockCount: expectNumber(requireField(rec, 'block_count', path), `${path}.block_count`),
    votes: decodeArray(
      requireField(rec, 'votes', path),
      `${path}.votes`,
      decodeGovernanceProposalVote,
    ),
    createdAtMs: expectNumber(requireField(rec, 'created_at_ms', path), `${path}.created_at_ms`),
  };
}

const DISCUSSION_HARNESS_ROLES: readonly DiscussionHarnessRole[] = ['a', 'moderator', 'b', 'c', 'd', 'e'];
const DISCUSSION_ROLES: readonly DiscussionRole[] = ['a', 'moderator', 'b', 'c', 'd', 'e', 'human'];
const DISCUSSION_SESSION_STATUSES: readonly DiscussionSessionStatus[] = [
  'running',
  'completed',
  'partial',
  'unavailable',
];
const DISCUSSION_STEP_STATUSES: readonly DiscussionStepStatus[] = [
  'pending',
  'running',
  'completed',
  'stopped',
  'failed',
];
const DISCUSSION_SEAT_PROVIDERS: readonly DiscussionSeatProvider[] = ['codex', 'agy', 'claude'];
const DISCUSSION_HANDOFF_MODES: readonly DiscussionHandoffRecommendedMode[] = ['dag', 'swarm'];
const DISCUSSION_CITATION_KINDS: readonly DiscussionCitationKind[] = ['file', 'url'];
const DISCUSSION_COMPACTION_SOURCES: readonly DiscussionCompactionSource[] = ['auto', 'moderator'];

function decodeDiscussionHarnessRole(value: unknown, path: string): DiscussionHarnessRole {
  return expectEnum(value, path, DISCUSSION_HARNESS_ROLES);
}

function decodeDiscussionHarnessPresetSummary(
  value: unknown,
  path: string,
): DiscussionHarnessPresetSummary {
  const rec = expectRecord(value, path);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    displayName: expectNonEmptyString(
      requireField(rec, 'displayName', path),
      `${path}.displayName`,
    ),
    description: expectNonEmptyString(
      requireField(rec, 'description', path),
      `${path}.description`,
    ),
    defaultMaxRounds: expectInteger(
      requireField(rec, 'defaultMaxRounds', path),
      `${path}.defaultMaxRounds`,
      { min: 2 },
    ),
  };
}

function decodeDiscussionSystemHarness(value: unknown, path: string): DiscussionSystemHarness {
  const rec = expectRecord(value, path);
  const debaterConstitution = expectOptionalField(rec, 'debaterConstitution', path, expectString);
  const moderatorConstitution = expectOptionalField(
    rec,
    'moderatorConstitution',
    path,
    expectString,
  );
  const assistantConstitution = expectOptionalField(
    rec,
    'assistantConstitution',
    path,
    expectString,
  );
  return {
    participantPreamble: expectNonEmptyString(
      requireField(rec, 'participantPreamble', path),
      `${path}.participantPreamble`,
    ),
    untrustedTurnsGuard: expectNonEmptyString(
      requireField(rec, 'untrustedTurnsGuard', path),
      `${path}.untrustedTurnsGuard`,
    ),
    citationHarness: expectNonEmptyString(
      requireField(rec, 'citationHarness', path),
      `${path}.citationHarness`,
    ),
    injectedSteeringPrefix: expectNonEmptyString(
      requireField(rec, 'injectedSteeringPrefix', path),
      `${path}.injectedSteeringPrefix`,
    ),
    ...(debaterConstitution !== undefined ? { debaterConstitution } : {}),
    ...(moderatorConstitution !== undefined ? { moderatorConstitution } : {}),
    ...(assistantConstitution !== undefined ? { assistantConstitution } : {}),
  };
}

function decodeDiscussionConvergenceGateHarness(
  value: unknown,
  path: string,
): DiscussionConvergenceGateHarness {
  const rec = expectRecord(value, path);
  return {
    concludedTag: expectNonEmptyString(
      requireField(rec, 'concludedTag', path),
      `${path}.concludedTag`,
    ),
    continueTag: expectNonEmptyString(
      requireField(rec, 'continueTag', path),
      `${path}.continueTag`,
    ),
    gateInstructionTemplate: expectNonEmptyString(
      requireField(rec, 'gateInstructionTemplate', path),
      `${path}.gateInstructionTemplate`,
    ),
    finalSynthesisInstruction: expectNonEmptyString(
      requireField(rec, 'finalSynthesisInstruction', path),
      `${path}.finalSynthesisInstruction`,
    ),
  };
}

function decodeDiscussionInjectedSteeringStep(
  value: unknown,
  path: string,
): DiscussionInjectedSteeringStep {
  const rec = expectRecord(value, path);
  return {
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    shortLabel: expectNonEmptyString(
      requireField(rec, 'shortLabel', path),
      `${path}.shortLabel`,
    ),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    instruction: expectNonEmptyString(
      requireField(rec, 'instruction', path),
      `${path}.instruction`,
    ),
  };
}

function decodeDiscussionInitialStepTemplate(
  value: unknown,
  path: string,
): DiscussionInitialStepTemplate {
  const rec = expectRecord(value, path);
  return {
    stepIndex: expectInteger(requireField(rec, 'stepIndex', path), `${path}.stepIndex`, { min: 0 }),
    round: expectInteger(requireField(rec, 'round', path), `${path}.round`, { min: 1 }),
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    opening: expectBoolean(requireField(rec, 'opening', path), `${path}.opening`),
    blindParallel: expectOptionalField(rec, 'blindParallel', path, expectBoolean) ?? false,
    convergenceGate: expectBoolean(
      requireField(rec, 'convergenceGate', path),
      `${path}.convergenceGate`,
    ),
    shortLabel: expectNonEmptyString(requireField(rec, 'shortLabel', path), `${path}.shortLabel`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    instruction: expectNonEmptyString(
      requireField(rec, 'instruction', path),
      `${path}.instruction`,
    ),
  };
}

function decodeDiscussionAdaptiveStepTemplate(
  value: unknown,
  path: string,
): DiscussionAdaptiveStepTemplate {
  const rec = expectRecord(value, path);
  return {
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    convergenceGate: expectBoolean(
      requireField(rec, 'convergenceGate', path),
      `${path}.convergenceGate`,
    ),
    shortLabel: expectNonEmptyString(requireField(rec, 'shortLabel', path), `${path}.shortLabel`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    finalShortLabel: readNullableField(rec, 'finalShortLabel', path, expectString),
    finalTitle: readNullableField(rec, 'finalTitle', path, expectString),
    instruction: expectNonEmptyString(
      requireField(rec, 'instruction', path),
      `${path}.instruction`,
    ),
  };
}

function decodeDiscussionFollowupStepTemplate(
  value: unknown,
  path: string,
): DiscussionFollowupStepTemplate {
  const rec = expectRecord(value, path);
  return {
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    convergenceGate: expectBoolean(
      requireField(rec, 'convergenceGate', path),
      `${path}.convergenceGate`,
    ),
    shortLabel: expectNonEmptyString(requireField(rec, 'shortLabel', path), `${path}.shortLabel`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    instruction: expectNonEmptyString(
      requireField(rec, 'instruction', path),
      `${path}.instruction`,
    ),
  };
}

export function decodeDiscussionHarnessTemplate(
  value: unknown,
  path = 'diagnostics.discussionHarness',
): DiscussionHarnessTemplate {
  const rec = expectRecord(value, path);
  const contextBudgets = decodeOptionalDiscussionHarnessContextBudgets(rec, path);
  return {
    schemaVersion: expectInteger(
      requireField(rec, 'schemaVersion', path),
      `${path}.schemaVersion`,
      { min: 1 },
    ),
    harnessId: expectNonEmptyString(requireField(rec, 'harnessId', path), `${path}.harnessId`),
    version: expectNonEmptyString(requireField(rec, 'version', path), `${path}.version`),
    activePresetId: expectNonEmptyString(
      requireField(rec, 'activePresetId', path),
      `${path}.activePresetId`,
    ),
    presets: decodeArray(
      requireField(rec, 'presets', path),
      `${path}.presets`,
      decodeDiscussionHarnessPresetSummary,
    ),
    defaultMaxRounds: expectInteger(
      requireField(rec, 'defaultMaxRounds', path),
      `${path}.defaultMaxRounds`,
      { min: 2 },
    ),
    system: decodeDiscussionSystemHarness(
      requireField(rec, 'system', path),
      `${path}.system`,
    ),
    convergenceGate: decodeDiscussionConvergenceGateHarness(
      requireField(rec, 'convergenceGate', path),
      `${path}.convergenceGate`,
    ),
    initialSteps: decodeArray(
      requireField(rec, 'initialSteps', path),
      `${path}.initialSteps`,
      decodeDiscussionInitialStepTemplate,
    ),
    adaptiveRoundSteps: decodeArray(
      requireField(rec, 'adaptiveRoundSteps', path),
      `${path}.adaptiveRoundSteps`,
      decodeDiscussionAdaptiveStepTemplate,
    ),
    humanFollowupSteps: decodeArray(
      requireField(rec, 'humanFollowupSteps', path),
      `${path}.humanFollowupSteps`,
      decodeDiscussionFollowupStepTemplate,
    ),
    injectedSteeringStep: decodeDiscussionInjectedSteeringStep(
      requireField(rec, 'injectedSteeringStep', path),
      `${path}.injectedSteeringStep`,
    ),
    ...(contextBudgets !== undefined ? { contextBudgets } : {}),
  };
}

function decodeDiscussionSeatAssistantSpec(
  value: unknown,
  path: string,
): DiscussionSeatSpec['assistant'] & object {
  const rec = expectRecord(value, path);
  const attachedSkills = expectOptionalField(rec, 'attachedSkills', path, decodeStringList);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    label: readNullableField(rec, 'label', path, expectString),
    provider: expectEnum(
      requireField(rec, 'provider', path),
      `${path}.provider`,
      DISCUSSION_SEAT_PROVIDERS,
    ),
    modelId: expectNonEmptyString(requireField(rec, 'modelId', path), `${path}.modelId`),
    effect: expectNonEmptyString(requireField(rec, 'effect', path), `${path}.effect`),
    ...(attachedSkills !== undefined ? { attachedSkills } : {}),
  };
}

function decodeDiscussionSeatSpec(value: unknown, path: string): DiscussionSeatSpec {
  const rec = expectRecord(value, path);
  const attachedSkills = expectOptionalField(rec, 'attachedSkills', path, decodeStringList);
  const assistantCount = expectOptionalField(rec, 'assistantCount', path, (inner, innerPath) =>
    expectInteger(inner, innerPath, { min: 0, max: 3 }),
  );
  const hasAssistantField = Object.prototype.hasOwnProperty.call(rec, 'assistant');
  const assistant = hasAssistantField
    ? readNullableField(rec, 'assistant', path, decodeDiscussionSeatAssistantSpec)
    : undefined;
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    label: readNullableField(rec, 'label', path, expectString),
    provider: expectEnum(
      requireField(rec, 'provider', path),
      `${path}.provider`,
      DISCUSSION_SEAT_PROVIDERS,
    ),
    modelId: expectNonEmptyString(requireField(rec, 'modelId', path), `${path}.modelId`),
    effect: expectNonEmptyString(requireField(rec, 'effect', path), `${path}.effect`),
    ...(attachedSkills !== undefined ? { attachedSkills } : {}),
    ...(assistantCount !== undefined ? { assistantCount } : {}),
    ...(assistant !== undefined ? { assistant } : {}),
  };
}

function decodeDiscussionModelsSpec(value: unknown, path: string): DiscussionModelsSpec {
  const rec = expectRecord(value, path);
  return {
    a: decodeDiscussionSeatSpec(requireField(rec, 'a', path), `${path}.a`),
    moderator: decodeDiscussionSeatSpec(requireField(rec, 'moderator', path), `${path}.moderator`),
    b: decodeDiscussionSeatSpec(requireField(rec, 'b', path), `${path}.b`),
    ...decodeOptionalExtraSeatFields(rec, path, decodeDiscussionSeatSpec, true),
  };
}

function decodeDiscussionAppliedPersona(
  value: unknown,
  path: string,
): DiscussionAppliedPersona {
  const rec = expectRecord(value, path);
  return {
    personaId: expectNonEmptyString(requireField(rec, 'personaId', path), `${path}.personaId`),
    displayName: expectNonEmptyString(
      requireField(rec, 'displayName', path),
      `${path}.displayName`,
    ),
    instructions: readNullableField(rec, 'instructions', path, expectString) ?? '',
  };
}

function decodeDiscussionAppliedPersonas(value: unknown, path: string): DiscussionAppliedPersonas {
  const rec = expectRecord(value, path);
  return {
    a: readNullableField(rec, 'a', path, decodeDiscussionAppliedPersona),
    moderator: readNullableField(rec, 'moderator', path, decodeDiscussionAppliedPersona),
    b: readNullableField(rec, 'b', path, decodeDiscussionAppliedPersona),
    ...decodeOptionalExtraSeatFields(rec, path, decodeDiscussionAppliedPersona, false),
  };
}

function decodeDiscussionAdrReceipt(value: unknown, path: string): DiscussionAdrReceipt {
  const rec = expectRecord(value, path);
  return {
    noteId: expectNonEmptyString(requireField(rec, 'noteId', path), `${path}.noteId`),
    path: expectNonEmptyString(requireField(rec, 'path', path), `${path}.path`),
    contentHash: expectNonEmptyString(
      requireField(rec, 'contentHash', path),
      `${path}.contentHash`,
    ),
    wikilink: expectString(requireField(rec, 'wikilink', path), `${path}.wikilink`),
    savedAtMs: expectInteger(requireField(rec, 'savedAtMs', path), `${path}.savedAtMs`, { min: 0 }),
  };
}

export function decodeDiscussionPlanHandoffResponse(
  value: unknown,
  path = 'diagnostics.discussionPlanHandoff',
): DiscussionPlanHandoffResponse {
  const rec = expectRecord(value, path);
  const planId = readNullableField(rec, 'planId', path, expectNonEmptyString);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    ...(planId !== null ? { planId } : {}),
    moderatorModel: expectNonEmptyString(
      requireField(rec, 'moderatorModel', path),
      `${path}.moderatorModel`,
    ),
    planTitle: expectNonEmptyString(requireField(rec, 'planTitle', path), `${path}.planTitle`),
    planPrompt: expectNonEmptyString(requireField(rec, 'planPrompt', path), `${path}.planPrompt`),
    recommendedMode: expectEnum(
      requireField(rec, 'recommendedMode', path),
      `${path}.recommendedMode`,
      DISCUSSION_HANDOFF_MODES,
    ),
    citedPaths: decodeArray(requireField(rec, 'citedPaths', path), `${path}.citedPaths`, expectString),
    generatedAtMs: expectInteger(
      requireField(rec, 'generatedAtMs', path),
      `${path}.generatedAtMs`,
      { min: 0 },
    ),
  };
}

export function decodeDiscussionAdrDraftResponse(
  value: unknown,
  path = 'diagnostics.discussionAdrDraft',
): DiscussionAdrDraftResponse {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    moderatorModel: expectNonEmptyString(
      requireField(rec, 'moderatorModel', path),
      `${path}.moderatorModel`,
    ),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    suggestedPath: expectNonEmptyString(
      requireField(rec, 'suggestedPath', path),
      `${path}.suggestedPath`,
    ),
    tags: decodeArray(requireField(rec, 'tags', path), `${path}.tags`, expectString),
    markdownBody: expectNonEmptyString(
      requireField(rec, 'markdownBody', path),
      `${path}.markdownBody`,
    ),
    approvalToken: expectNonEmptyString(
      requireField(rec, 'approvalToken', path),
      `${path}.approvalToken`,
    ),
    generatedAtMs: expectInteger(
      requireField(rec, 'generatedAtMs', path),
      `${path}.generatedAtMs`,
      { min: 0 },
    ),
  };
}

export function decodeCommitDiscussionAdrResponse(
  value: unknown,
  path = 'diagnostics.discussionAdrCommit',
): CommitDiscussionAdrResponse {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    receipt: decodeDiscussionAdrReceipt(requireField(rec, 'receipt', path), `${path}.receipt`),
  };
}

function decodeDiscussionCitationCheckItem(
  value: unknown,
  path: string,
): DiscussionCitationCheckItem {
  const rec = expectRecord(value, path);
  return {
    rawTarget: expectNonEmptyString(requireField(rec, 'rawTarget', path), `${path}.rawTarget`),
    kind: expectEnum(requireField(rec, 'kind', path), `${path}.kind`, DISCUSSION_CITATION_KINDS),
    verified: expectBoolean(requireField(rec, 'verified', path), `${path}.verified`),
    relativePath: readNullableField(rec, 'relativePath', path, expectString),
    startLine: readNullableField(rec, 'startLine', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
    endLine: readNullableField(rec, 'endLine', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
    totalLines: readNullableField(rec, 'totalLines', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
    reason: readNullableField(rec, 'reason', path, expectString),
  };
}

export function decodeVerifyDiscussionCitationsResponse(
  value: unknown,
  path = 'diagnostics.discussionVerifyCitations',
): VerifyDiscussionCitationsResponse {
  const rec = expectRecord(value, path);
  return {
    items: decodeArray(
      requireField(rec, 'items', path),
      `${path}.items`,
      decodeDiscussionCitationCheckItem,
    ),
  };
}

function decodeDiscussionSourceSnippetLine(
  value: unknown,
  path: string,
): DiscussionSourceSnippetLine {
  const rec = expectRecord(value, path);
  return {
    lineNumber: expectInteger(requireField(rec, 'lineNumber', path), `${path}.lineNumber`, {
      min: 1,
    }),
    content: expectString(requireField(rec, 'content', path), `${path}.content`),
  };
}

export function decodeDiscussionSourceSnippetResponse(
  value: unknown,
  path = 'diagnostics.discussionSourceSnippet',
): DiscussionSourceSnippetResponse {
  const rec = expectRecord(value, path);
  return {
    relativePath: expectNonEmptyString(
      requireField(rec, 'relativePath', path),
      `${path}.relativePath`,
    ),
    startLine: expectInteger(requireField(rec, 'startLine', path), `${path}.startLine`, { min: 0 }),
    endLine: expectInteger(requireField(rec, 'endLine', path), `${path}.endLine`, { min: 0 }),
    totalLines: expectInteger(requireField(rec, 'totalLines', path), `${path}.totalLines`, {
      min: 0,
    }),
    lines: decodeArray(
      requireField(rec, 'lines', path),
      `${path}.lines`,
      decodeDiscussionSourceSnippetLine,
    ),
  };
}

function decodeDiscussionStepRecord(value: unknown, path: string): DiscussionStepRecord {
  const rec = expectRecord(value, path);
  return {
    stepIndex: expectInteger(requireField(rec, 'stepIndex', path), `${path}.stepIndex`, { min: 0 }),
    round: expectInteger(requireField(rec, 'round', path), `${path}.round`, { min: 1 }),
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    opening: expectBoolean(requireField(rec, 'opening', path), `${path}.opening`),
    blindParallel: expectOptionalField(rec, 'blindParallel', path, expectBoolean) ?? false,
    convergenceGate: expectBoolean(
      requireField(rec, 'convergenceGate', path),
      `${path}.convergenceGate`,
    ),
    isSteering: expectBoolean(requireField(rec, 'isSteering', path), `${path}.isSteering`),
    shortLabel: expectNonEmptyString(requireField(rec, 'shortLabel', path), `${path}.shortLabel`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    instruction: expectNonEmptyString(
      requireField(rec, 'instruction', path),
      `${path}.instruction`,
    ),
    status: expectEnum(requireField(rec, 'status', path), `${path}.status`, DISCUSSION_STEP_STATUSES),
  };
}

function decodeDiscussionActiveStepRecord(
  value: unknown,
  path: string,
): DiscussionActiveStepRecord {
  const rec = expectRecord(value, path);
  return {
    stepIndex: expectInteger(requireField(rec, 'stepIndex', path), `${path}.stepIndex`, { min: 0 }),
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    model: expectNonEmptyString(requireField(rec, 'model', path), `${path}.model`),
    label: expectNonEmptyString(requireField(rec, 'label', path), `${path}.label`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    round: expectInteger(requireField(rec, 'round', path), `${path}.round`, { min: 1 }),
    ...decodeDiscussionActiveStepMultipartyFields(rec, path),
  };
}

function decodeDiscussionLiveEvent(value: unknown, path: string): ConsoleChatLiveEvent {
  const rec = expectRecord(value, path);
  return {
    sequence: expectInteger(requireField(rec, 'sequence', path), `${path}.sequence`, { min: 1 }),
    eventType: expectString(requireField(rec, 'eventType', path), `${path}.eventType`),
    itemType: readNullableField(rec, 'itemType', path, expectString),
    status: readNullableField(rec, 'status', path, expectString),
    actionKind: expectEnum(
      requireField(rec, 'actionKind', path),
      `${path}.actionKind`,
      CONSOLE_CHAT_ACTION_KINDS,
    ),
    actionLabel: expectString(requireField(rec, 'actionLabel', path), `${path}.actionLabel`),
    detail: readNullableField(rec, 'detail', path, expectString),
    reasoningSummary: readNullableField(rec, 'reasoningSummary', path, expectString),
    textPreview: readNullableField(rec, 'textPreview', path, expectString),
  };
}

function decodeDiscussionTurnRecord(value: unknown, path: string): DiscussionTurnRecord {
  const rec = expectRecord(value, path);
  return {
    turnSeq: expectInteger(requireField(rec, 'turnSeq', path), `${path}.turnSeq`, { min: 1 }),
    role: expectEnum(requireField(rec, 'role', path), `${path}.role`, DISCUSSION_ROLES),
    model: expectNonEmptyString(requireField(rec, 'model', path), `${path}.model`),
    text: expectString(requireField(rec, 'text', path), `${path}.text`),
    reasoningSummary: readNullableField(rec, 'reasoningSummary', path, expectString),
    jobId: expectNonEmptyString(requireField(rec, 'jobId', path), `${path}.jobId`),
    roundIndex: expectInteger(requireField(rec, 'roundIndex', path), `${path}.roundIndex`, {
      min: 1,
    }),
    stepLabel: readNullableField(rec, 'stepLabel', path, expectString),
    isSteering: expectBoolean(requireField(rec, 'isSteering', path), `${path}.isSteering`),
    latencyMs: readNullableField(rec, 'latencyMs', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
    events:
      expectOptionalField(rec, 'events', path, (inner, innerPath) =>
        decodeArray(expectArray(inner, innerPath), innerPath, decodeConsoleChatEvent),
      ) ?? [],
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
  };
}

function decodeDiscussionCompactionItem(value: unknown, path: string): DiscussionCompactionItem {
  const rec = expectRecord(value, path);
  return {
    compactionId: expectNonEmptyString(
      requireField(rec, 'compactionId', path),
      `${path}.compactionId`,
    ),
    roundIndex: expectInteger(requireField(rec, 'roundIndex', path), `${path}.roundIndex`, {
      min: 1,
    }),
    upToTurnSeq: expectInteger(requireField(rec, 'upToTurnSeq', path), `${path}.upToTurnSeq`, {
      min: 1,
    }),
    source: expectEnum(
      requireField(rec, 'source', path),
      `${path}.source`,
      DISCUSSION_COMPACTION_SOURCES,
    ),
    headline: expectString(requireField(rec, 'headline', path), `${path}.headline`),
    summaryMarkdown: expectString(
      requireField(rec, 'summaryMarkdown', path),
      `${path}.summaryMarkdown`,
    ),
    promptChars: expectInteger(requireField(rec, 'promptChars', path), `${path}.promptChars`, {
      min: 0,
    }),
    promptBytes: expectInteger(requireField(rec, 'promptBytes', path), `${path}.promptBytes`, {
      min: 0,
    }),
    budgetChars: expectInteger(requireField(rec, 'budgetChars', path), `${path}.budgetChars`, {
      min: 1,
    }),
    budgetBytes: expectInteger(requireField(rec, 'budgetBytes', path), `${path}.budgetBytes`, {
      min: 1,
    }),
    anchoredTurnSeqs: decodeArray(
      requireField(rec, 'anchoredTurnSeqs', path),
      `${path}.anchoredTurnSeqs`,
      (inner, innerPath) => expectInteger(inner, innerPath, { min: 1 }),
    ),
    omittedTurnSeqs: decodeArray(
      requireField(rec, 'omittedTurnSeqs', path),
      `${path}.omittedTurnSeqs`,
      (inner, innerPath) => expectInteger(inner, innerPath, { min: 1 }),
    ),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
  };
}

const DISCUSSION_EPOCH_TERMINATION_REASONS = [
  'converged',
  'max_rounds_reached',
  'user_stopped',
  'failed',
] as const satisfies readonly DiscussionEpochTerminationReason[];

const DISCUSSION_CONSENSUS_OUTCOMES = [
  'explicit_consensus',
  'remaining_disagreement',
  'insufficient_evidence',
] as const satisfies readonly DiscussionConsensusOutcome[];

const DISCUSSION_INTERVENTION_DISPOSITIONS = [
  'current_epoch',
  'next_epoch',
] as const satisfies readonly DiscussionInterventionDisposition[];

function decodeDiscussionEpochCompletion(
  value: unknown,
  path: string,
): DiscussionEpochCompletion {
  const rec = expectRecord(value, path);
  return {
    epochNumber: expectInteger(requireField(rec, 'epochNumber', path), `${path}.epochNumber`, {
      min: 1,
    }),
    conclusionTurnSeq: expectInteger(
      requireField(rec, 'conclusionTurnSeq', path),
      `${path}.conclusionTurnSeq`,
      { min: 0 },
    ),
    endedAtMs: expectInteger(requireField(rec, 'endedAtMs', path), `${path}.endedAtMs`, { min: 0 }),
    terminationReason: expectEnum(
      requireField(rec, 'terminationReason', path),
      `${path}.terminationReason`,
      DISCUSSION_EPOCH_TERMINATION_REASONS,
    ),
    consensusOutcome: expectEnum(
      requireField(rec, 'consensusOutcome', path),
      `${path}.consensusOutcome`,
      DISCUSSION_CONSENSUS_OUTCOMES,
    ),
    hasConcreteDisagreement: expectBoolean(
      requireField(rec, 'hasConcreteDisagreement', path),
      `${path}.hasConcreteDisagreement`,
    ),
    summaryHeadline: expectString(
      requireField(rec, 'summaryHeadline', path),
      `${path}.summaryHeadline`,
    ),
  };
}

function decodeDiscussionPendingExtension(
  value: unknown,
  path: string,
): DiscussionPendingExtension {
  const rec = expectRecord(value, path);
  return {
    epochNumber: expectInteger(requireField(rec, 'epochNumber', path), `${path}.epochNumber`, {
      min: 1,
    }),
    suggestedExtraRounds: expectInteger(
      requireField(rec, 'suggestedExtraRounds', path),
      `${path}.suggestedExtraRounds`,
      { min: 1 },
    ),
    reason: expectString(requireField(rec, 'reason', path), `${path}.reason`),
    triggerKind: expectString(requireField(rec, 'triggerKind', path), `${path}.triggerKind`),
    requestedAtMs: expectInteger(
      requireField(rec, 'requestedAtMs', path),
      `${path}.requestedAtMs`,
      { min: 0 },
    ),
  };
}

function decodeDiscussionInterventionReceipt(
  value: unknown,
  path: string,
): DiscussionInterventionReceipt {
  const rec = expectRecord(value, path);
  return {
    requestId: expectNonEmptyString(requireField(rec, 'requestId', path), `${path}.requestId`),
    assignedEpoch: expectInteger(
      requireField(rec, 'assignedEpoch', path),
      `${path}.assignedEpoch`,
      { min: 1 },
    ),
    disposition: expectEnum(
      requireField(rec, 'disposition', path),
      `${path}.disposition`,
      DISCUSSION_INTERVENTION_DISPOSITIONS,
    ),
    committedAtMs: expectInteger(
      requireField(rec, 'committedAtMs', path),
      `${path}.committedAtMs`,
      { min: 0 },
    ),
    summaryHeadline: expectString(
      requireField(rec, 'summaryHeadline', path),
      `${path}.summaryHeadline`,
    ),
    ...decodeDiscussionInterventionReceiptMultipartyFields(rec, path),
  };
}

function decodeDiscussionPlanLaunchRecord(
  value: unknown,
  path: string,
): DiscussionPlanLaunchRecord {
  const rec = expectRecord(value, path);
  return {
    runId: expectNonEmptyString(requireField(rec, 'runId', path), `${path}.runId`),
    executionMode: expectNonEmptyString(
      requireField(rec, 'executionMode', path),
      `${path}.executionMode`,
    ),
    title: expectString(requireField(rec, 'title', path), `${path}.title`),
    launchedAtMs: expectInteger(
      requireField(rec, 'launchedAtMs', path),
      `${path}.launchedAtMs`,
      { min: 0 },
    ),
  };
}

function decodeDiscussionPlanHistoryItem(
  value: unknown,
  path: string,
): DiscussionPlanHistoryItem {
  const rec = expectRecord(value, path);
  return {
    planId: expectNonEmptyString(requireField(rec, 'planId', path), `${path}.planId`),
    planTitle: expectString(requireField(rec, 'planTitle', path), `${path}.planTitle`),
    planPrompt: expectString(requireField(rec, 'planPrompt', path), `${path}.planPrompt`),
    recommendedMode: expectEnum(
      requireField(rec, 'recommendedMode', path),
      `${path}.recommendedMode`,
      DISCUSSION_HANDOFF_MODES,
    ),
    moderatorModel: expectString(
      requireField(rec, 'moderatorModel', path),
      `${path}.moderatorModel`,
    ),
    citedPaths:
      expectOptionalField(rec, 'citedPaths', path, decodeStringList) ?? [],
    generatedAtMs: expectInteger(
      requireField(rec, 'generatedAtMs', path),
      `${path}.generatedAtMs`,
      { min: 0 },
    ),
    launches:
      expectOptionalField(rec, 'launches', path, (inner, innerPath) =>
        decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionPlanLaunchRecord),
      ) ?? [],
  };
}

export function decodeDiscussionSessionResponse(
  value: unknown,
  path = 'diagnostics.discussionSession',
): DiscussionSessionResponse {
  const rec = expectRecord(value, path);
  const activeStep = readNullableField(rec, 'activeStep', path, decodeDiscussionActiveStepRecord);
  const activeSteps =
    expectOptionalField(rec, 'activeSteps', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionActiveStepRecord),
    ) ?? (activeStep !== null ? [activeStep] : []);
  const personas =
    expectOptionalField(rec, 'personas', path, decodeDiscussionAppliedPersonas) ?? {
      a: null,
      moderator: null,
      b: null,
    };
  const compactions =
    readNullableField(rec, 'compactions', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionCompactionItem),
    ) ?? [];
  const epochCompletions =
    readNullableField(rec, 'epochCompletions', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionEpochCompletion),
    ) ?? [];
  const latestCompletion = readNullableField(
    rec,
    'latestCompletion',
    path,
    decodeDiscussionEpochCompletion,
  );
  const pendingExtension = readNullableField(
    rec,
    'pendingExtension',
    path,
    decodeDiscussionPendingExtension,
  );
  const lastInterventionReceipt = readNullableField(
    rec,
    'lastInterventionReceipt',
    path,
    decodeDiscussionInterventionReceipt,
  );
  const planHistory =
    readNullableField(rec, 'planHistory', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionPlanHistoryItem),
    ) ?? [];
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    requestId: expectNonEmptyString(requireField(rec, 'requestId', path), `${path}.requestId`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    goal: expectNonEmptyString(requireField(rec, 'goal', path), `${path}.goal`),
    presetId: expectNonEmptyString(requireField(rec, 'presetId', path), `${path}.presetId`),
    harnessVersion: expectNonEmptyString(
      requireField(rec, 'harnessVersion', path),
      `${path}.harnessVersion`,
    ),
    status: expectEnum(
      requireField(rec, 'status', path),
      `${path}.status`,
      DISCUSSION_SESSION_STATUSES,
    ),
    workspaceId: readNullableField(rec, 'workspaceId', path, expectString),
    workspaceName: readNullableField(rec, 'workspaceName', path, expectString),
    workspacePath: readNullableField(rec, 'workspacePath', path, expectString),
    models: decodeDiscussionModelsSpec(requireField(rec, 'models', path), `${path}.models`),
    personas,
    attachedSkills:
      expectOptionalField(rec, 'attachedSkills', path, decodeStringList) ?? [],
    ...(() => {
      const decodedImagePaths = expectOptionalField(rec, 'imagePaths', path, decodeStringList);
      return decodedImagePaths !== undefined ? { imagePaths: decodedImagePaths } : {};
    })(),
    enableWebSearch: expectBoolean(
      requireField(rec, 'enableWebSearch', path),
      `${path}.enableWebSearch`,
    ),
    enableUiMockups:
      expectOptionalField(rec, 'enableUiMockups', path, expectBoolean) ?? false,
    contextPreset: decodeOptionalDiscussionContextPreset(rec, path),
    roundCounter: expectInteger(requireField(rec, 'roundCounter', path), `${path}.roundCounter`, {
      min: 1,
    }),
    maxRounds: expectInteger(requireField(rec, 'maxRounds', path), `${path}.maxRounds`, {
      min: 2,
    }),
    steps: decodeArray(requireField(rec, 'steps', path), `${path}.steps`, decodeDiscussionStepRecord),
    activeStep,
    activeSteps,
    turns: decodeArray(requireField(rec, 'turns', path), `${path}.turns`, decodeDiscussionTurnRecord),
    liveEvents:
      expectOptionalField(rec, 'liveEvents', path, (inner, innerPath) =>
        decodeArray(expectArray(inner, innerPath), innerPath, decodeDiscussionLiveEvent),
      ) ?? [],
    unavailableMessage: readNullableField(rec, 'unavailableMessage', path, expectString),
    stoppedByUser: expectBoolean(
      requireField(rec, 'stoppedByUser', path),
      `${path}.stoppedByUser`,
    ),
    pendingInterventionsCount: expectInteger(
      requireField(rec, 'pendingInterventionsCount', path),
      `${path}.pendingInterventionsCount`,
      { min: 0 },
    ),
    favorite: expectBoolean(requireField(rec, 'favorite', path), `${path}.favorite`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    parentSessionId: readNullableField(rec, 'parentSessionId', path, expectNonEmptyString),
    forkedFromTurnSeq: readNullableField(rec, 'forkedFromTurnSeq', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
    branchLabel: readNullableField(rec, 'branchLabel', path, expectString),
    quotaExhaustedRole: readNullableField(
      rec,
      'quotaExhaustedRole',
      path,
      decodeDiscussionHarnessRole,
    ),
    adrReceipt: readNullableField(rec, 'adrReceipt', path, decodeDiscussionAdrReceipt),
    compactions,
    epochCompletions,
    latestCompletion,
    pendingExtension,
    lastInterventionReceipt,
    planHistory,
    ...decodeDiscussionMultipartySessionFields(rec, path),
    startedAtMs: expectInteger(requireField(rec, 'startedAtMs', path), `${path}.startedAtMs`, {
      min: 0,
    }),
    stepStartedAtMs: readNullableField(rec, 'stepStartedAtMs', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
  };
}

function decodeDiscussionSessionSummary(value: unknown, path: string): DiscussionSessionSummary {
  const rec = expectRecord(value, path);
  const latestCompletion = readNullableField(
    rec,
    'latestCompletion',
    path,
    decodeDiscussionEpochCompletion,
  );
  const pendingExtension = readNullableField(
    rec,
    'pendingExtension',
    path,
    decodeDiscussionPendingExtension,
  );
  const planCount = expectOptionalField(rec, 'planCount', path, (inner, innerPath) =>
    expectInteger(inner, innerPath, { min: 0 }),
  );
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    goal: expectNonEmptyString(requireField(rec, 'goal', path), `${path}.goal`),
    presetId: expectNonEmptyString(requireField(rec, 'presetId', path), `${path}.presetId`),
    status: expectEnum(
      requireField(rec, 'status', path),
      `${path}.status`,
      DISCUSSION_SESSION_STATUSES,
    ),
    workspaceId: readNullableField(rec, 'workspaceId', path, expectString),
    workspaceName: readNullableField(rec, 'workspaceName', path, expectString),
    workspacePath: readNullableField(rec, 'workspacePath', path, expectString),
    models: decodeDiscussionModelsSpec(requireField(rec, 'models', path), `${path}.models`),
    attachedSkills:
      expectOptionalField(rec, 'attachedSkills', path, decodeStringList) ?? [],
    contextPreset: decodeOptionalDiscussionContextPreset(rec, path),
    roundCounter: expectInteger(requireField(rec, 'roundCounter', path), `${path}.roundCounter`, {
      min: 1,
    }),
    maxRounds: expectInteger(requireField(rec, 'maxRounds', path), `${path}.maxRounds`, {
      min: 2,
    }),
    turnCount: expectInteger(requireField(rec, 'turnCount', path), `${path}.turnCount`, { min: 0 }),
    unavailableMessage: readNullableField(rec, 'unavailableMessage', path, expectString),
    stoppedByUser: expectBoolean(
      requireField(rec, 'stoppedByUser', path),
      `${path}.stoppedByUser`,
    ),
    favorite: expectBoolean(requireField(rec, 'favorite', path), `${path}.favorite`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    parentSessionId: readNullableField(rec, 'parentSessionId', path, expectNonEmptyString),
    forkedFromTurnSeq: readNullableField(rec, 'forkedFromTurnSeq', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
    branchLabel: readNullableField(rec, 'branchLabel', path, expectString),
    latestCompletion,
    pendingExtension,
    ...(planCount !== undefined ? { planCount } : {}),
    startedAtMs: expectInteger(requireField(rec, 'startedAtMs', path), `${path}.startedAtMs`, {
      min: 0,
    }),
    stepStartedAtMs: readNullableField(rec, 'stepStartedAtMs', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
  };
}

export function decodeDiscussionListResponse(
  value: unknown,
  path = 'diagnostics.discussionList',
): DiscussionListResponse {
  const rec = expectRecord(value, path);
  return {
    sessions: decodeArray(
      requireField(rec, 'sessions', path),
      `${path}.sessions`,
      decodeDiscussionSessionSummary,
    ),
  };
}

export function decodeDiscussionDeleteResponse(
  value: unknown,
  path = 'diagnostics.discussionDelete',
): DiscussionDeleteResponse {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    deleted: expectBoolean(requireField(rec, 'deleted', path), `${path}.deleted`),
  };
}

function decodeDiscussionStreamLiveEventPayload(
  value: unknown,
  path: string,
): DiscussionStreamLiveEvent {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    stepIndex: expectInteger(requireField(rec, 'stepIndex', path), `${path}.stepIndex`, { min: 0 }),
    role: decodeDiscussionHarnessRole(requireField(rec, 'role', path), `${path}.role`),
    event: decodeDiscussionLiveEvent(requireField(rec, 'event', path), `${path}.event`),
  };
}

function decodeDiscussionStreamDonePayload(value: unknown, path: string): DiscussionStreamDone {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 1 }),
    status: expectEnum(
      requireField(rec, 'status', path),
      `${path}.status`,
      DISCUSSION_SESSION_STATUSES,
    ),
  };
}

export function decodeDiscussionStreamFrame(frame: RawSseFrame): DiscussionStreamFrame | null {
  if (frame.event === 'snapshot') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionStream.snapshot');
    return {
      kind: 'snapshot',
      session: decodeDiscussionSessionResponse(parsed, 'diagnostics.discussionStream.snapshot'),
    };
  }
  if (frame.event === 'live_event') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionStream.live_event');
    return {
      kind: 'live_event',
      liveEvent: decodeDiscussionStreamLiveEventPayload(
        parsed,
        'diagnostics.discussionStream.live_event',
      ),
    };
  }
  if (frame.event === 'done') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionStream.done');
    return {
      kind: 'done',
      done: decodeDiscussionStreamDonePayload(parsed, 'diagnostics.discussionStream.done'),
    };
  }
  return null;
}

function decodeDiscussionPlanHandoffStartedEvent(
  value: unknown,
  path: string,
): DiscussionPlanHandoffStartedEvent {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    runId: expectString(requireField(rec, 'runId', path), `${path}.runId`),
    moderatorModel: expectNonEmptyString(
      requireField(rec, 'moderatorModel', path),
      `${path}.moderatorModel`,
    ),
    effect: expectString(requireField(rec, 'effect', path), `${path}.effect`),
    turnCount: expectInteger(requireField(rec, 'turnCount', path), `${path}.turnCount`, { min: 0 }),
    citedPaths: decodeArray(
      requireField(rec, 'citedPaths', path),
      `${path}.citedPaths`,
      expectString,
    ),
    promptChars: expectInteger(requireField(rec, 'promptChars', path), `${path}.promptChars`, {
      min: 0,
    }),
    startedAtMs: expectInteger(requireField(rec, 'startedAtMs', path), `${path}.startedAtMs`, {
      min: 0,
    }),
  };
}

function decodeDiscussionPlanHandoffLiveEvent(
  value: unknown,
  path: string,
): DiscussionPlanHandoffLiveEvent {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    runId: expectString(requireField(rec, 'runId', path), `${path}.runId`),
    elapsedMs: expectInteger(requireField(rec, 'elapsedMs', path), `${path}.elapsedMs`, { min: 0 }),
    event: decodeDiscussionLiveEvent(requireField(rec, 'event', path), `${path}.event`),
  };
}

function decodeDiscussionPlanHandoffErrorEvent(
  value: unknown,
  path: string,
): DiscussionPlanHandoffErrorEvent {
  const rec = expectRecord(value, path);
  return {
    sessionId: expectNonEmptyString(requireField(rec, 'sessionId', path), `${path}.sessionId`),
    code: expectNonEmptyString(requireField(rec, 'code', path), `${path}.code`),
    message: expectString(requireField(rec, 'message', path), `${path}.message`),
    retryable: expectBoolean(requireField(rec, 'retryable', path), `${path}.retryable`),
  };
}

export function decodeDiscussionPlanHandoffStreamFrame(
  frame: RawSseFrame,
): DiscussionPlanHandoffStreamFrame | null {
  if (frame.event === 'started') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionPlanHandoffStream.started');
    return {
      kind: 'started',
      data: decodeDiscussionPlanHandoffStartedEvent(
        parsed,
        'diagnostics.discussionPlanHandoffStream.started',
      ),
    };
  }
  if (frame.event === 'live_event') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionPlanHandoffStream.live_event');
    return {
      kind: 'live_event',
      data: decodeDiscussionPlanHandoffLiveEvent(
        parsed,
        'diagnostics.discussionPlanHandoffStream.live_event',
      ),
    };
  }
  if (frame.event === 'done') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionPlanHandoffStream.done');
    return {
      kind: 'done',
      data: decodeDiscussionPlanHandoffResponse(
        parsed,
        'diagnostics.discussionPlanHandoffStream.done',
      ),
    };
  }
  if (frame.event === 'error') {
    const parsed = parseJsonText(frame.data, 'diagnostics.discussionPlanHandoffStream.error');
    return {
      kind: 'error',
      data: decodeDiscussionPlanHandoffErrorEvent(
        parsed,
        'diagnostics.discussionPlanHandoffStream.error',
      ),
    };
  }
  return null;
}

export function decodeOrganizationGovernanceResponse(
  value: unknown,
): OrganizationGovernanceResponse {
  const path = 'diagnostics.governance';
  const rec = expectRecord(value, path);
  return {
    workspaceId: expectString(requireField(rec, 'workspace_id', path), `${path}.workspace_id`),
    autoFormThresholdN: expectNumber(
      requireField(rec, 'auto_form_threshold_n', path),
      `${path}.auto_form_threshold_n`,
    ),
    electionSlaMs: expectNumber(requireField(rec, 'election_sla_ms', path), `${path}.election_sla_ms`),
    voterTenureThresholdMs: expectNumber(
      requireField(rec, 'voter_tenure_threshold_ms', path),
      `${path}.voter_tenure_threshold_ms`,
    ),
    voterPerformanceThresholdPct: expectNumber(
      requireField(rec, 'voter_performance_threshold_pct', path),
      `${path}.voter_performance_threshold_pct`,
    ),
    teams: decodeArray(requireField(rec, 'teams', path), `${path}.teams`, decodeGovernanceTeam),
    elections: decodeArray(
      requireField(rec, 'elections', path),
      `${path}.elections`,
      decodeGovernanceElection,
    ),
    proposals: decodeArray(
      requireField(rec, 'proposals', path),
      `${path}.proposals`,
      decodeGovernanceProposal,
    ),
    ...(() => {
      const excludedModels = expectOptionalField(rec, 'excluded_models', path, decodeStringList);
      return excludedModels !== undefined ? { excludedModels } : {};
    })(),
  };
}

const CONSOLE_NOTIFICATION_CATEGORIES = [
  'discussion',
  'adr',
  'plan',
  'test',
  'system',
] as const satisfies readonly ConsoleNotificationCategory[];

const CONSOLE_NOTIFICATION_TONES = [
  'info',
  'success',
  'warning',
  'error',
] as const satisfies readonly ConsoleNotificationTone[];

const CONSOLE_NOTIFICATION_EVENT_KINDS = [
  'snapshot',
  'created',
  'updated',
  'read_all',
  'deleted',
  'cleared',
] as const satisfies readonly ConsoleNotificationEventKind[];

export function decodeConsoleNotificationItem(
  value: unknown,
  path = 'console.notificationItem',
): ConsoleNotificationItem {
  const rec = expectRecord(value, path);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    body: expectNonEmptyString(requireField(rec, 'body', path), `${path}.body`),
    category: expectEnum(
      requireField(rec, 'category', path),
      `${path}.category`,
      CONSOLE_NOTIFICATION_CATEGORIES,
    ),
    tone: expectEnum(requireField(rec, 'tone', path), `${path}.tone`, CONSOLE_NOTIFICATION_TONES),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
    read: expectBoolean(requireField(rec, 'read', path), `${path}.read`),
    nativeDelivered: expectBoolean(
      requireField(rec, 'nativeDelivered', path),
      `${path}.nativeDelivered`,
    ),
    targetSessionId: readNullableField(rec, 'targetSessionId', path, expectString),
    targetTurnSeq: readNullableField(rec, 'targetTurnSeq', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
    epochNumber: readNullableField(rec, 'epochNumber', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
    dedupeKey: readNullableField(rec, 'dedupeKey', path, expectString),
  };
}

export function decodeConsoleNotificationListResponse(
  value: unknown,
  path = 'console.notifications',
): ConsoleNotificationListResponse {
  const rec = expectRecord(value, path);
  return {
    redisConnected: expectBoolean(
      requireField(rec, 'redisConnected', path),
      `${path}.redisConnected`,
    ),
    channel: expectString(requireField(rec, 'channel', path), `${path}.channel`),
    retentionDays: expectInteger(
      requireField(rec, 'retentionDays', path),
      `${path}.retentionDays`,
      { min: 1 },
    ),
    items: decodeArray(
      expectArray(requireField(rec, 'items', path), `${path}.items`),
      `${path}.items`,
      decodeConsoleNotificationItem,
    ),
  };
}

export function decodeConsoleNotificationMutationResponse(
  value: unknown,
  path = 'console.notificationMutation',
): ConsoleNotificationMutationResponse {
  const rec = expectRecord(value, path);
  return {
    ok: expectBoolean(requireField(rec, 'ok', path), `${path}.ok`),
    redisConnected: expectBoolean(
      requireField(rec, 'redisConnected', path),
      `${path}.redisConnected`,
    ),
    unreadCount: expectInteger(requireField(rec, 'unreadCount', path), `${path}.unreadCount`, {
      min: 0,
    }),
  };
}

export function decodeConsoleNotificationPubSubEvent(
  value: unknown,
  path = 'console.notificationPubSubEvent',
): ConsoleNotificationPubSubEvent {
  const rec = expectRecord(value, path);
  return {
    kind: expectEnum(
      requireField(rec, 'kind', path),
      `${path}.kind`,
      CONSOLE_NOTIFICATION_EVENT_KINDS,
    ),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 0 }),
    timestampMs: expectInteger(requireField(rec, 'timestampMs', path), `${path}.timestampMs`, {
      min: 0,
    }),
    redisConnected: expectBoolean(
      requireField(rec, 'redisConnected', path),
      `${path}.redisConnected`,
    ),
    item: readNullableField(rec, 'item', path, decodeConsoleNotificationItem),
    items: readNullableField(rec, 'items', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeConsoleNotificationItem),
    ),
    deletedId: readNullableField(rec, 'deletedId', path, expectString),
  };
}

export function decodeConsoleNotificationStreamFrame(
  frame: RawSseFrame,
): ConsoleNotificationPubSubEvent | null {
  if (frame.event === 'notification') {
    const parsed = parseJsonText(frame.data, 'console.notificationStream.notification');
    return decodeConsoleNotificationPubSubEvent(parsed, 'console.notificationStream.notification');
  }
  return null;
}
