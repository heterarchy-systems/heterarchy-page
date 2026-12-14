import type { SnapshotId, WorkspaceId } from '../../shared/ids';
import { GatewayHttpError, GatewayOfflineError, isAbortError } from './gatewayErrors';
import type { GatewayClient } from './gatewayClient';
import { dagRunSnapshotFilter, resolveObservableMemberSnapshotId } from './dagRunSnapshot';
import type {
  AddDagRunMemberRequest,
  CliEngine,
  DagRun,
  DagRunDriverStatus,
  DagRunInspection,
  DagRunMember,
  DagRunTerminalDisposition,
  ExecutionSnapshotFilterParams,
} from './types';

export interface ComposerDagRunMember {
  readonly memberId: AddDagRunMemberRequest['memberId'];
  readonly rosterName: string;
  readonly role: AddDagRunMemberRequest['roleKind'];
  readonly objective: string;
  readonly provider?: CliEngine | undefined;
  readonly modelId?: string | undefined;
  readonly effect?: string | undefined;
  readonly writeFiles?: readonly string[] | undefined;
  readonly allowSubagents?: boolean | undefined;
}

export interface ComposerDagRunObserver {
  onCreateRequested(): void;
  /** Await durable execution ownership evidence before observation follows run launch. */
  onRunCreated?(run: DagRun): Promise<void>;
  onRun(run: DagRun, members: readonly ComposerDagRunMember[]): void;
  onSnapshot(
    member: ComposerDagRunMember,
    snapshotId: SnapshotId,
    filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>,
  ): void;
  onReusedSnapshot?(
    member: ComposerDagRunMember,
    snapshotId: SnapshotId,
    reusedText: string,
  ): void;
  onOutcome(
    member: ComposerDagRunMember,
    status: 'DONE' | 'FAILED' | 'UNKNOWN',
    detail?: string,
  ): void;
  onDisposition?(
    disposition: 'DELIVERED' | 'NEEDS_USER_DECISION' | 'HOLD_UNRESOLVED',
    summaryText: string,
  ): void;
}

export const DEFAULT_DAG_RUN_WATCH_INTERVAL_MS = 1_000;
const MAX_CONSECUTIVE_WATCH_ERRORS = 5;

export function mapWireRoleToComposerRole(
  roleKind: DagRunMember['roleKind'],
): AddDagRunMemberRequest['roleKind'] {
  switch (roleKind) {
    case 'COORDINATOR':
      return 'coordinator';
    case 'RESEARCHER':
      return 'researcher';
    case 'REVIEWER':
      return 'reviewer';
    case 'VERIFIER':
      return 'verifier';
    case 'SYNTHESIZER':
      return 'synthesizer';
    case 'HELPER':
      return 'helper';
    case 'MONITOR':
      return 'monitor';
    case 'WORKER':
      return 'worker';
  }
}

export function defaultObjectiveForComposerRole(role: AddDagRunMemberRequest['roleKind']): string {
  switch (role) {
    case 'coordinator':
      return 'Frame the goal, coordinate specialists, and deliver a verified conclusion.';
    case 'researcher':
      return 'Investigate codebase, docs, and dependencies read-only and report grounded evidence.';
    case 'reviewer':
      return 'Audit candidate diff statically against contracts and emit a structured review verdict.';
    case 'verifier':
      return 'Verify claims and implementation changes against evidence.';
    case 'synthesizer':
      return 'Summarize verified outcomes, handoff notes, and Alexandria admission candidates.';
    case 'worker':
    case 'helper':
    case 'monitor':
      return 'Execute the assigned slice and report verified results.';
  }
}

export function mapWireMemberToComposerMember(
  member: DagRunMember,
  objectiveByRosterName?: ReadonlyMap<string, string>,
): ComposerDagRunMember {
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
  run: DagRun,
  driverStatus: DagRunDriverStatus | undefined,
): boolean {
  if (driverStatus === 'IDLE' || driverStatus === 'PAUSED' || run.state === 'HUMAN_REVIEW') {
    return false;
  }
  if (run.state === 'ACTIVE') {
    return true;
  }
  return (
    (run.state === 'CONVERGING' || run.state === 'REPLAN_REQUESTED') &&
    driverStatus === 'RUNNING'
  );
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

function buildRosterSignature(members: readonly DagRunMember[]): string {
  return members.map((m) => `${m.memberId}:${m.rosterName}:${m.roleKind}`).join('|');
}

interface PassiveWatchState {
  readonly seenSnapshots: Set<string>;
  readonly lastTurnsByMemberId: Map<string, number>;
  readonly workingMemberIds: Set<string>;
  readonly reportedOutcomeMemberIds: Set<string>;
  lastRosterSignature: string;
  lastRunState: DagRun['state'];
}

function isIdleOrStoppedMemberState(state: DagRunMember['memberState']): boolean {
  return state === 'WAITING' || state === 'STOPPED' || state === 'KILLED';
}

function syncSingleMemberProgress(
  state: PassiveWatchState,
  run: DagRun,
  wireMember: DagRunMember,
  composerMember: ComposerDagRunMember,
  observer: ComposerDagRunObserver,
): void {
  const snapshotId = resolveObservableMemberSnapshotId(wireMember);
  if (snapshotId !== null) {
    const key = `${wireMember.memberId}:${snapshotId}`;
    if (!state.seenSnapshots.has(key)) {
      state.seenSnapshots.add(key);
      observer.onSnapshot(composerMember, snapshotId, dagRunSnapshotFilter(run, wireMember));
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
  run: DagRun,
  wireMembers: readonly DagRunMember[],
  composerMembers: readonly ComposerDagRunMember[],
  observer: ComposerDagRunObserver,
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
  readonly run: DagRun;
  readonly composerMembers: readonly ComposerDagRunMember[];
  readonly driverStatus: DagRunDriverStatus | undefined;
  readonly terminalDisposition: DagRunTerminalDisposition | null | undefined;
  readonly terminalSummary: string | null | undefined;
  readonly observer: ComposerDagRunObserver;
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
  const isHumanReview = run.state === 'HUMAN_REVIEW';
  if (isSettled || isAborted) {
    for (const member of composerMembers) {
      if (!state.reportedOutcomeMemberIds.has(member.memberId)) {
        state.reportedOutcomeMemberIds.add(member.memberId);
        observer.onOutcome(
          member,
          isAborted ? 'FAILED' : 'DONE',
          isAborted ? 'DAG run aborted' : undefined,
        );
      }
    }
  }
  if (isAborted || (driverStatus === 'PAUSED' && !isHumanReview)) {
    return;
  }
  const resolvedDisposition: DagRunTerminalDisposition =
    terminalDisposition ??
    (isSettled ? 'DELIVERED' : isHumanReview ? 'NEEDS_USER_DECISION' : 'HOLD_UNRESOLVED');
  observer.onDisposition?.(resolvedDisposition, terminalSummary ?? '');
}

export interface WatchDagRunParams {
  readonly client: Pick<GatewayClient, 'inspectDagRun'>;
  readonly workspaceId: WorkspaceId;
  readonly initialRun: DagRun;
  readonly initialMembers: readonly DagRunMember[];
  readonly initialComposerMembers: readonly ComposerDagRunMember[];
  readonly initialDriverStatus: DagRunDriverStatus | undefined;
  readonly initialTerminalDisposition?: DagRunTerminalDisposition | null | undefined;
  readonly initialTerminalSummary?: string | null | undefined;
  readonly objectiveByRosterName?: ReadonlyMap<string, string> | undefined;
  readonly reusedMemberIds?: ReadonlySet<string> | undefined;
  readonly observer: ComposerDagRunObserver;
  readonly signal: AbortSignal;
  readonly pollIntervalMs?: number | undefined;
}

function createInitialWatchState(params: WatchDagRunParams): PassiveWatchState {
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
  inspection: DagRunInspection,
  objectiveByRosterName: ReadonlyMap<string, string> | undefined,
  observer: ComposerDagRunObserver,
): readonly ComposerDagRunMember[] {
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
 * Passively watches a backend-driven DAG run via `inspectDagRun`, forwarding newly committed
 * snapshots, member turn completions, roster expansions, and terminal disposition to `observer`.
 *
 * Detaching `signal` exits cleanly without ever aborting the backend run.
 */
export async function watchDagRunUntilSettled(params: WatchDagRunParams): Promise<void> {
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
    pollIntervalMs = DEFAULT_DAG_RUN_WATCH_INTERVAL_MS,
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
    let inspection: DagRunInspection;
    try {
      inspection = await client.inspectDagRun(workspaceId, initialRun.dagRunId, signal);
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
