import {
  createRequestId,
  parseSwarmMemberId,
  type ActivityId,
  type SnapshotId,
  type SwarmMemberId,
} from '../../shared/ids';
import { canonicalizeBenchmarkModelId } from '../config/modelCatalog';
import type {
  CliEngine,
  ComposerAgentSlotSpec,
  ConsoleChatApprovalMode,
  DispatchSwarmTurnRequest,
  ForgeDispatchSwarmTurnRequest,
  ForgeWorkspaceScope,
  SwarmExecutionPermissions,
} from './types';

export interface ForgeTurnPayloadInput {
  readonly scope: ForgeWorkspaceScope;
  readonly writerLeaseId: string;
  readonly expectedLeaseRevision: number;
  readonly expectedForgeSessionId: string;
  readonly snapshotId: SnapshotId;
  readonly wireApprovalMode: ConsoleChatApprovalMode | undefined;
  readonly allowSubagents: boolean;
}

export interface StandaloneTurnPayloadInput {
  readonly snapshotId: SnapshotId;
  readonly activityId: ActivityId;
  readonly defaultWorktreePath: string;
  readonly leaseId: string;
  readonly permissions: SwarmExecutionPermissions;
  readonly allowSubagents: boolean;
}

/**
 * Resolves whether the Coordinator slot has subagents explicitly enabled.
 */
export function resolveCoordinatorAllowSubagents(
  agentSlots: readonly ComposerAgentSlotSpec[] | undefined,
): boolean {
  if (agentSlots === undefined || agentSlots.length === 0) {
    return false;
  }
  const coordinatorSlot = agentSlots.find((slot) => slot.role === 'COORDINATOR') ?? agentSlots[0];
  return coordinatorSlot?.allowSubagents === true;
}

export function buildAutonomousCoordinatorRosterSlot(params: {
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
  readonly agentSlots: readonly ComposerAgentSlotSpec[] | undefined;
}): {
  readonly memberId: SwarmMemberId;
  readonly rosterName: string;
  readonly role: 'coordinator';
  readonly objective: string;
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
  readonly allowSubagents: boolean;
} {
  return {
    memberId: parseSwarmMemberId(globalThis.crypto.randomUUID()),
    rosterName: 'coordinator',
    role: 'coordinator',
    objective:
      'Decompose goal into disjoint sub-tasks, recruit only needed specialist workers/verifiers within member cap, enforce scoped minimal verification (modified crates/files only; never blind make test / cargo test --workspace) on the board, and synthesize a concise final result.',
    provider: params.provider,
    modelId: canonicalizeBenchmarkModelId(params.modelId),
    effect: params.effect,
    allowSubagents: resolveCoordinatorAllowSubagents(params.agentSlots),
  };
}

/**
 * Builds the Mixed Forge-Swarm turn dispatch payload with explicit `allowSubagents`.
 */
export function buildForgeSwarmTurnDispatchRequest(
  input: ForgeTurnPayloadInput,
): ForgeDispatchSwarmTurnRequest {
  return {
    scope: input.scope,
    writerLeaseId: input.writerLeaseId,
    expectedLeaseRevision: input.expectedLeaseRevision,
    expectedForgeSessionId: input.expectedForgeSessionId,
    snapshotRequestId: createRequestId(),
    snapshotId: input.snapshotId,
    ...(input.wireApprovalMode !== undefined ? { approvalMode: input.wireApprovalMode } : {}),
    allowSubagents: input.allowSubagents,
  };
}

/**
 * Full 24-hour (`MAX_EXECUTION_TIMEOUT_MS`) per-turn execution window so deep multi-repo
 * Coordinator synthesis or multi-file Worker turns are never cut off prematurely at 15-25 minutes.
 */
export const DEFAULT_SWARM_TURN_EXECUTION_TIMEOUT_MS = 86_400_000;

/**
 * Builds the standalone Orchestration turn dispatch payload with explicit `allowSubagents`.
 */
export function buildStandaloneSwarmTurnDispatchRequest(
  input: StandaloneTurnPayloadInput,
): DispatchSwarmTurnRequest {
  return {
    snapshotRequestId: createRequestId(),
    snapshotId: input.snapshotId,
    activityId: input.activityId,
    defaultWorktreePath: input.defaultWorktreePath,
    leaseId: input.leaseId,
    leaseRevision: 1,
    leaseExpiresAtMs: Date.now() + 315_360_000_000,
    mcpGrant: null,
    permissions: input.permissions,
    timeouts: {
      startupTimeoutMs: 15_000,
      executionTimeoutMs: DEFAULT_SWARM_TURN_EXECUTION_TIMEOUT_MS,
      terminationGraceMs: 5_000,
    },
    dispatchedAtMs: null,
    cleanExitOutputCommitOid: null,
    cleanExitOutputTreeBlake3Hex: null,
    forgeSessionId: null,
    allowSubagents: input.allowSubagents,
  };
}
