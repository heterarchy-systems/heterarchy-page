import { WireDecodeError } from '../../shared/decode';
import type { SnapshotId, SwarmMemberId, SwarmRunId, WorkspaceId } from '../../shared/ids';
import type { AutonomousTurnResult } from './autonomousSwarmDriver';
import { GatewayHttpError, type GatewayClient } from './gatewayClient';
import { swarmSnapshotFilter } from './swarmSnapshot';
import type { CliEngine, ExecutionSnapshotFilterParams, SwarmMember, SwarmRun } from './types';

const DEFAULT_RECOVERY_POLL_MS = 2_500;
const MAX_RECOVERY_POLLS = 720;

function isSignalAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

function sleepAbortable(signal: AbortSignal, ms: number): Promise<boolean> {
  if (isSignalAborted(signal)) {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    const onDone = (): void => {
      globalThis.clearTimeout(timer);
      signal.removeEventListener('abort', onDone);
      resolve(!isSignalAborted(signal));
    };
    const timer = globalThis.setTimeout(onDone, ms);
    signal.addEventListener('abort', onDone, { once: true });
  });
}

type PollStepEvaluation =
  | { readonly kind: 'working' }
  | { readonly kind: 'unstarted' }
  | { readonly kind: 'settled'; readonly result: AutonomousTurnResult };

function evaluateMemberRecoveryState(params: {
  readonly run: SwarmRun;
  readonly member: SwarmMember;
  readonly snapshotId: SnapshotId;
  readonly previousTurnsUsed: number;
  readonly observedWorking: boolean;
}): PollStepEvaluation {
  const { run, member, snapshotId, previousTurnsUsed, observedWorking } = params;
  if (member.memberState === 'WORKING') {
    return member.activeSnapshotId === snapshotId ? { kind: 'working' } : { kind: 'unstarted' };
  }
  const advanced = member.turnsUsed > previousTurnsUsed;
  if (!observedWorking && !advanced) {
    return { kind: 'unstarted' };
  }
  const healthyIdle = member.memberState === 'WAITING' || member.memberState === 'WAKE_QUEUED';
  return {
    kind: 'settled',
    result: {
      outcome: advanced && healthyIdle ? 'DONE' : 'FAILED',
      snapshotId,
      filter: swarmSnapshotFilter(run, member),
    },
  };
}

export type SwarmInspectionClient = Pick<GatewayClient, 'inspectSwarmRun'>;

async function pollMemberOnce(
  client: SwarmInspectionClient,
  workspaceId: WorkspaceId,
  swarmRunId: SwarmRunId,
  memberId: SwarmMemberId,
  signal: AbortSignal,
): Promise<{ readonly run: SwarmRun; readonly member: SwarmMember } | 'missing' | 'transient_error'> {
  try {
    const live = await client.inspectSwarmRun(workspaceId, swarmRunId, signal);
    const member = live.members.find((item) => item.memberId === memberId);
    return member === undefined ? 'missing' : { run: live.run, member };
  } catch (err: unknown) {
    if (err instanceof GatewayHttpError && err.status >= 400 && err.status < 500) {
      return 'missing';
    }
    return 'transient_error';
  }
}

export interface RecoverInflightSwarmTurnParams {
  readonly client: SwarmInspectionClient;
  readonly workspaceId: WorkspaceId;
  readonly swarmRunId: SwarmRunId;
  readonly memberId: SwarmMemberId;
  readonly snapshotId: SnapshotId;
  readonly previousTurnsUsed: number;
  readonly signal: AbortSignal;
  readonly pollIntervalMs?: number | undefined;
}

/**
 * Recovers an authoritative Swarm turn when a long-running HTTP connection drops while
 * `heterarchy-orchestration-backend` is still executing or has already settled that snapshot.
 */
export async function awaitInflightSwarmTurnOnDisconnect(
  params: RecoverInflightSwarmTurnParams,
): Promise<AutonomousTurnResult | null> {
  const {
    client,
    workspaceId,
    swarmRunId,
    memberId,
    snapshotId,
    previousTurnsUsed,
    signal,
    pollIntervalMs = DEFAULT_RECOVERY_POLL_MS,
  } = params;
  if (typeof client.inspectSwarmRun !== 'function') {
    return null;
  }
  let observedWorking = false;
  let consecutiveErrors = 0;

  for (let i = 0; i < MAX_RECOVERY_POLLS && !isSignalAborted(signal); i += 1) {
    const polled = await pollMemberOnce(client, workspaceId, swarmRunId, memberId, signal);
    if (polled === 'missing') {
      return null;
    }
    if (polled === 'transient_error') {
      consecutiveErrors += 1;
      if (consecutiveErrors > 2 || !observedWorking) {
        return null;
      }
    } else {
      consecutiveErrors = 0;
      const step = evaluateMemberRecoveryState({
        run: polled.run,
        member: polled.member,
        snapshotId,
        previousTurnsUsed,
        observedWorking,
      });
      if (step.kind === 'settled') {
        return step.result;
      }
      if (step.kind === 'unstarted') {
        return null;
      }
      observedWorking = true;
    }
    if (!(await sleepAbortable(signal, pollIntervalMs))) {
      return null;
    }
  }
  return null;
}

export interface SwarmTurnRecoveryObserver<TMember> {
  readonly onSnapshot: (
    member: TMember,
    snapshotId: SnapshotId,
    filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>,
  ) => void;
  readonly onOutcome: (
    member: TMember,
    outcome: 'DONE' | 'FAILED' | 'UNKNOWN',
    detail?: string,
  ) => void;
}

export interface HandleSwarmTurnDispatchErrorParams<
  TMember extends { readonly memberId: SwarmMemberId },
> {
  readonly error: unknown;
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId;
  readonly swarmRunId: SwarmRunId;
  readonly member: TMember;
  readonly provider: CliEngine;
  readonly snapshotId: SnapshotId;
  readonly previousTurnsUsed: number;
  readonly observer: SwarmTurnRecoveryObserver<TMember>;
  readonly signal: AbortSignal;
  readonly pollIntervalMs?: number | undefined;
}

function isFatalDispatchRejection(error: unknown): boolean {
  if (error instanceof WireDecodeError) {
    return true;
  }
  if (!(error instanceof GatewayHttpError)) {
    return false;
  }
  if (error.status >= 400 && error.status < 500) {
    return true;
  }
  return error.code.startsWith('forge_writer_lease_') || error.code === 'INVALID_CLI_EXECUTABLE';
}

function describeDispatchFailure(error: unknown, provider: CliEngine): string | undefined {
  if (error instanceof GatewayHttpError && error.code === 'INVALID_CLI_EXECUTABLE') {
    return `설정 → CLI 연결에서 ${provider} 실행 파일을 확인하세요.`;
  }
  return error instanceof Error ? error.message : undefined;
}

function reportRecoveredTurn<TMember>(
  member: TMember,
  recovered: AutonomousTurnResult,
  observer: SwarmTurnRecoveryObserver<TMember>,
): AutonomousTurnResult {
  if (recovered.snapshotId !== null && recovered.filter !== null) {
    observer.onSnapshot(member, recovered.snapshotId, recovered.filter);
  }
  observer.onOutcome(
    member,
    recovered.outcome,
    recovered.outcome === 'DONE' ? undefined : 'RECOVERED_FAILED',
  );
  return recovered;
}

export async function handleSwarmTurnDispatchError<
  TMember extends { readonly memberId: SwarmMemberId },
>(params: HandleSwarmTurnDispatchErrorParams<TMember>): Promise<AutonomousTurnResult> {
  const { error, member, provider, observer, signal } = params;
  if (isSignalAborted(signal)) {
    return { outcome: 'UNKNOWN', snapshotId: null, filter: null };
  }
  const rejected = isFatalDispatchRejection(error);
  if (!rejected) {
    const recovered = await awaitInflightSwarmTurnOnDisconnect({
      client: params.client,
      workspaceId: params.workspaceId,
      swarmRunId: params.swarmRunId,
      memberId: member.memberId,
      snapshotId: params.snapshotId,
      previousTurnsUsed: params.previousTurnsUsed,
      signal,
      pollIntervalMs: params.pollIntervalMs,
    });
    if (recovered !== null) {
      return reportRecoveredTurn(member, recovered, observer);
    }
  }
  const outcome: 'FAILED' | 'UNKNOWN' = rejected ? 'FAILED' : 'UNKNOWN';
  observer.onOutcome(member, outcome, describeDispatchFailure(error, provider));
  return { outcome, snapshotId: null, filter: null };
}
