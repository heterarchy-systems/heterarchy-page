import type { SnapshotId, WorkspaceId } from '../../shared/ids';
import { GatewayHttpError, GatewayOfflineError, isAbortError } from './gatewayErrors';
import type { GatewayClient } from './gatewayClient';
import { resolveObservableMemberSnapshotId, swarmSnapshotFilter } from './swarmSnapshot';
import type {
  AddSwarmMemberRequest,
  CliEngine,
  ExecutionSnapshotFilterParams,
  SwarmDriverStatus,
  SwarmMember,
  SwarmRun,
  SwarmRunInspection,
  SwarmTerminalDisposition,
} from './types';

export interface ComposerSwarmMember {
  readonly memberId: AddSwarmMemberRequest['memberId'];
  readonly rosterName: string;
  readonly role: AddSwarmMemberRequest['roleKind'];
  readonly objective: string;
  readonly provider?: CliEngine | undefined;
  readonly modelId?: string | undefined;
  readonly effect?: string | undefined;
  readonly writeFiles?: readonly string[] | undefined;
  readonly allowSubagents?: boolean | undefined;
}

export interface ComposerSwarmObserver {
  onCreateRequested(): void;
  /** Await durable execution ownership evidence before observation follows run launch. */
  onRunCreated?(run: SwarmRun): Promise<void>;
  onRun(run: SwarmRun, members: readonly ComposerSwarmMember[]): void;
  onSnapshot(
    member: ComposerSwarmMember,
    snapshotId: SnapshotId,
    filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>,
  ): void;
  onReusedSnapshot?(
    member: ComposerSwarmMember,
    snapshotId: SnapshotId,
    reusedText: string,
  ): void;
  onOutcome(
    member: ComposerSwarmMember,
    status: 'DONE' | 'FAILED' | 'UNKNOWN',
    detail?: string,
  ): void;
  onDisposition?(
    disposition: 'DELIVERED' | 'NEEDS_USER_DECISION' | 'HOLD_UNRESOLVED',
    summaryText: string,
  ): void;
}

export const DEFAULT_SWARM_WATCH_INTERVAL_MS = 1_000;
const MAX_CONSECUTIVE_WATCH_ERRORS = 5;

export function mapWireRoleToComposerRole(
  roleKind: SwarmMember['roleKind'],
): AddSwarmMemberRequest['roleKind'] {
  switch (roleKind) {
    case 'COORDINATOR':
      return 'coordinator';
    case 'VERIFIER':
      return 'verifier';
    case 'HELPER':
      return 'helper';
    case 'MONITOR':
      return 'monitor';
    case 'WORKER':
      return 'worker';
  }
}

export function defaultObjectiveForComposerRole(role: AddSwarmMemberRequest['roleKind']): string {
  if (role === 'coordinator') {
    return 'Frame the goal, coordinate specialists, and deliver a verified conclusion.';
  }
  if (role === 'verifier') {
    return 'Verify claims and implementation changes against evidence.';
  }
  return 'Execute the assigned slice and report verified results.';
}

export function mapWireMemberToComposerMember(
  member: SwarmMember,
  objectiveByRosterName?: ReadonlyMap<string, string>,
): ComposerSwarmMember {
  const role = mapWireRoleToComposerRole(member.roleKind);
  const key = member.rosterName.trim().toLowerCase();
  const objective = objectiveByRosterName?.get(key) ?? defaultObjectiveForComposerRole(role);
  const pref = member.executionPreference ?? null;
  return {
    memberId: member.memberId,
    rosterName: member.rosterName,
    role,
    objective,
    ...(pref?.cliEngine !== undefined ? { provider: pref.cliEngine } : {}),
    ...(pref?.preferredModel !== undefined ? { modelId: pref.preferredModel } : {}),
    ...(pref?.preferredReasoning !== undefined && pref.preferredReasoning !== null
      ? { effect: pref.preferredReasoning }
      : {}),
  };
}

export function shouldContinueWatchingRun(
  run: SwarmRun,
  driverStatus: SwarmDriverStatus | undefined,
): boolean {
  if (driverStatus === 'IDLE' || driverStatus === 'PAUSED') {
    return false;
  }
  if (run.state === 'ACTIVE') {
    return true;
  }
  return run.state === 'CONVERGING' && driverStatus === 'RUNNING';
}

function isSignalAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

function waitPollInterval(delayMs: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) {
    return Promise.resolve(false);
  }
  if (delayMs <= 0) {
    return Promise.resolve(true);
  }
  return new Promise<boolean>((resolve) => {
    const finish = (): void => {
      globalThis.clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve(!signal.aborted);
    };
    const timer = globalThis.setTimeout(finish, delayMs);
    signal.addEventListener('abort', finish, { once: true });
  });
}

function isRetryableWatchError(error: unknown): boolean {
  if (error instanceof GatewayOfflineError) {
    return true;
  }
  if (error instanceof GatewayHttpError) {
    return (
      error.retryable ||
      error.status === 429 ||
      error.status === 502 ||
      error.status === 503 ||
      error.status === 504
    );
  }
  return false;
}

function buildRosterSignature(members: readonly SwarmMember[]): string {
  return members.map((m) => `${m.memberId}:${m.rosterName}:${m.roleKind}`).join('|');
}

interface PassiveWatchState {
  readonly seenSnapshots: Set<string>;
  readonly lastTurnsByMemberId: Map<string, number>;
  readonly workingMemberIds: Set<string>;
  readonly reportedOutcomeMemberIds: Set<string>;
  lastRosterSignature: string;
  lastRunState: SwarmRun['state'];
}

function isIdleOrStoppedMemberState(state: SwarmMember['memberState']): boolean {
  return state === 'WAITING' || state === 'STOPPED' || state === 'KILLED';
}

function syncSingleMemberProgress(
  state: PassiveWatchState,
  run: SwarmRun,
  wireMember: SwarmMember,
  composerMember: ComposerSwarmMember,
  observer: ComposerSwarmObserver,
): void {
  const snapshotId = resolveObservableMemberSnapshotId(wireMember);
  if (snapshotId !== null) {
    const key = `${wireMember.memberId}:${snapshotId}`;
    if (!state.seenSnapshots.has(key)) {
      state.seenSnapshots.add(key);
      observer.onSnapshot(composerMember, snapshotId, swarmSnapshotFilter(run, wireMember));
    }
  }

  const prevTurns = state.lastTurnsByMemberId.get(wireMember.memberId) ?? 0;
  const wasWorking = state.workingMemberIds.has(wireMember.memberId);
  const idleOrStopped = isIdleOrStoppedMemberState(wireMember.memberState);

  if (wireMember.turnsUsed > prevTurns) {
    state.lastTurnsByMemberId.set(wireMember.memberId, wireMember.turnsUsed);
    if (wireMember.memberState === 'KILLED' || wireMember.memberState === 'SUSPENDED_QUOTA') {
      const detail = wireMember.memberState === 'KILLED' ? 'Member killed' : 'Suspended due to quota';
      observer.onOutcome(composerMember, 'FAILED', detail);
      state.reportedOutcomeMemberIds.add(wireMember.memberId);
    } else if (idleOrStopped) {
      observer.onOutcome(composerMember, 'DONE');
      state.reportedOutcomeMemberIds.add(wireMember.memberId);
    }
  } else if (wasWorking && idleOrStopped && !state.reportedOutcomeMemberIds.has(wireMember.memberId)) {
    observer.onOutcome(composerMember, wireMember.memberState === 'KILLED' ? 'FAILED' : 'DONE');
    state.reportedOutcomeMemberIds.add(wireMember.memberId);
  }

  if (wireMember.memberState === 'WORKING') {
    state.workingMemberIds.add(wireMember.memberId);
  } else {
    state.workingMemberIds.delete(wireMember.memberId);
  }
}

function syncMembersProgress(
  state: PassiveWatchState,
  run: SwarmRun,
  wireMembers: readonly SwarmMember[],
  composerMembers: readonly ComposerSwarmMember[],
  observer: ComposerSwarmObserver,
): void {
  for (let i = 0; i < wireMembers.length; i += 1) {
    const wireMember = wireMembers[i];
    const composerMember = composerMembers[i];
    if (wireMember !== undefined && composerMember !== undefined) {
      syncSingleMemberProgress(state, run, wireMember, composerMember, observer);
    }
  }
}

function emitTerminalState(params: {
  readonly state: PassiveWatchState;
  readonly run: SwarmRun;
  readonly composerMembers: readonly ComposerSwarmMember[];
  readonly driverStatus: SwarmDriverStatus | undefined;
  readonly terminalDisposition: SwarmTerminalDisposition | null | undefined;
  readonly terminalSummary: string | null | undefined;
  readonly observer: ComposerSwarmObserver;
  readonly signal: AbortSignal;
}): void {
  const {
    state,
    run,
    composerMembers,
    driverStatus,
    terminalDisposition,
    terminalSummary,
    observer,
    signal,
  } = params;
  if (signal.aborted) {
    return;
  }
  const isSettled = run.state === 'SETTLED' || run.state === 'CANDIDATE_READY';
  const isAborted = run.state === 'ABORTED';
  if (isSettled || isAborted) {
    for (const member of composerMembers) {
      if (!state.reportedOutcomeMemberIds.has(member.memberId)) {
        state.reportedOutcomeMemberIds.add(member.memberId);
        observer.onOutcome(
          member,
          isAborted ? 'FAILED' : 'DONE',
          isAborted ? 'Swarm run aborted' : undefined,
        );
      }
    }
  }
  if (driverStatus === 'PAUSED' || isAborted) {
    return;
  }
  const resolvedDisposition: SwarmTerminalDisposition =
    terminalDisposition ?? (isSettled ? 'DELIVERED' : 'HOLD_UNRESOLVED');
  observer.onDisposition?.(resolvedDisposition, terminalSummary ?? '');
}

export interface WatchSwarmRunParams {
  readonly client: Pick<GatewayClient, 'inspectSwarmRun'>;
  readonly workspaceId: WorkspaceId;
  readonly initialRun: SwarmRun;
  readonly initialMembers: readonly SwarmMember[];
  readonly initialComposerMembers: readonly ComposerSwarmMember[];
  readonly initialDriverStatus: SwarmDriverStatus | undefined;
  readonly initialTerminalDisposition?: SwarmTerminalDisposition | null | undefined;
  readonly initialTerminalSummary?: string | null | undefined;
  readonly objectiveByRosterName?: ReadonlyMap<string, string> | undefined;
  readonly reusedMemberIds?: ReadonlySet<string> | undefined;
  readonly observer: ComposerSwarmObserver;
  readonly signal: AbortSignal;
  readonly pollIntervalMs?: number | undefined;
}

function createInitialWatchState(params: WatchSwarmRunParams): PassiveWatchState {
  const lastTurnsByMemberId = new Map<string, number>();
  const workingMemberIds = new Set<string>();
  for (const member of params.initialMembers) {
    lastTurnsByMemberId.set(member.memberId, member.turnsUsed);
    if (member.memberState === 'WORKING') {
      workingMemberIds.add(member.memberId);
    }
  }
  return {
    seenSnapshots: new Set<string>(),
    lastTurnsByMemberId,
    workingMemberIds,
    reportedOutcomeMemberIds: new Set<string>(params.reusedMemberIds ?? []),
    lastRosterSignature: buildRosterSignature(params.initialMembers),
    lastRunState: params.initialRun.state,
  };
}

function applyInspectionSnapshot(
  state: PassiveWatchState,
  inspection: SwarmRunInspection,
  objectiveByRosterName: ReadonlyMap<string, string> | undefined,
  observer: ComposerSwarmObserver,
): readonly ComposerSwarmMember[] {
  const composerMembers = inspection.members.map((member) =>
    mapWireMemberToComposerMember(member, objectiveByRosterName),
  );
  const signature = buildRosterSignature(inspection.members);
  if (signature !== state.lastRosterSignature || inspection.run.state !== state.lastRunState) {
    state.lastRosterSignature = signature;
    state.lastRunState = inspection.run.state;
    observer.onRun(inspection.run, composerMembers);
  }
  syncMembersProgress(state, inspection.run, inspection.members, composerMembers, observer);
  return composerMembers;
}

/**
 * Passively watches a backend-driven Swarm run via `inspectSwarmRun`, forwarding newly committed
 * snapshots, member turn completions, roster expansions, and terminal disposition to `observer`.
 *
 * Detaching `signal` exits cleanly without ever aborting the backend run.
 */
export async function watchSwarmRunUntilSettled(params: WatchSwarmRunParams): Promise<void> {
  const {
    client,
    workspaceId,
    initialRun,
    initialMembers,
    initialComposerMembers,
    initialDriverStatus,
    initialTerminalDisposition,
    initialTerminalSummary,
    objectiveByRosterName,
    observer,
    signal,
    pollIntervalMs = DEFAULT_SWARM_WATCH_INTERVAL_MS,
  } = params;

  const state = createInitialWatchState(params);
  syncMembersProgress(state, initialRun, initialMembers, initialComposerMembers, observer);

  if (!shouldContinueWatchingRun(initialRun, initialDriverStatus)) {
    emitTerminalState({
      state,
      run: initialRun,
      composerMembers: initialComposerMembers,
      driverStatus: initialDriverStatus,
      terminalDisposition: initialTerminalDisposition,
      terminalSummary: initialTerminalSummary,
      observer,
      signal,
    });
    return;
  }

  let consecutiveErrors = 0;
  while (!signal.aborted) {
    const ready = await waitPollInterval(pollIntervalMs, signal);
    if (!ready) {
      return;
    }
    let inspection: SwarmRunInspection;
    try {
      inspection = await client.inspectSwarmRun(workspaceId, initialRun.swarmRunId, signal);
      consecutiveErrors = 0;
    } catch (error: unknown) {
      if (isAbortError(error, signal)) {
        return;
      }
      if (isRetryableWatchError(error) && consecutiveErrors < MAX_CONSECUTIVE_WATCH_ERRORS) {
        consecutiveErrors += 1;
        continue;
      }
      throw error;
    }
    if (isSignalAborted(signal)) {
      return;
    }
    const composerMembers = applyInspectionSnapshot(
      state,
      inspection,
      objectiveByRosterName,
      observer,
    );
    if (!shouldContinueWatchingRun(inspection.run, inspection.driverStatus)) {
      emitTerminalState({
        state,
        run: inspection.run,
        composerMembers,
        driverStatus: inspection.driverStatus,
        terminalDisposition: inspection.terminalDisposition,
        terminalSummary: inspection.terminalSummary,
        observer,
        signal,
      });
      return;
    }
  }
}
