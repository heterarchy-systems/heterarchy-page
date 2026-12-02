import {
  parseSnapshotId,
  type SnapshotId,
  type SwarmMemberId,
  type WorkspaceId,
} from '../../shared/ids';
import {
  buildVerifierBoardWakeupHeader,
  buildWorkerBoardWakeupHeader,
  classifyVerifierAssessment,
  extractMentionedRosterNames,
  postSwarmBoardChunks,
  readCleanSwarmTurnResponse,
} from './autonomousSwarmLoop';
import type { GatewayClient } from './gatewayClient';
import { i18n } from '../i18n';
import type { RosterIdentitySlot } from './swarmRosterIdentity';
import type { ApprovedVerifierVerdictInput } from './swarmSettlement';
import type {
  AgentProfile,
  CliEngine,
  ExecutionPreference,
  ExecutionSnapshotFilterParams,
  ForgePrincipalKind,
  SwarmChannel,
  SwarmRun,
} from './types';

export interface AutonomousRosterSlot extends RosterIdentitySlot {
  readonly allowSubagents?: boolean | undefined;
  readonly writeFiles?: readonly string[] | undefined;
}

export interface AutonomousTurnResult {
  readonly outcome: 'DONE' | 'FAILED' | 'UNKNOWN';
  readonly snapshotId: SnapshotId | null;
  readonly filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | null;
}

export interface AutonomousSwarmObserver {
  onRun(run: SwarmRun, members: readonly AutonomousRosterSlot[]): void;
  onOutcome(
    member: AutonomousRosterSlot,
    status: 'DONE' | 'FAILED' | 'UNKNOWN',
    detail?: string,
  ): void;
}

export interface AutonomousSwarmDriverParams {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId;
  readonly run: SwarmRun;
  readonly mainChannel: SwarmChannel;
  readonly coordinator: AutonomousRosterSlot;
  readonly initialCoordinatorSnapshotId: SnapshotId;
  readonly baseParticipantId: string;
  readonly basePrincipal: { readonly kind: ForgePrincipalKind; readonly id: string };
  readonly maxMembers: number;
  readonly maxTotalTurns: number;
  readonly originalPrompt: string;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly profileByMemberId: Map<
    string,
    { readonly profile: AgentProfile; readonly preference: ExecutionPreference; readonly provider: CliEngine }
  >;
  readonly registerPending: (member: AutonomousRosterSlot, snapshotId: SnapshotId) => void;
  readonly dispatchMemberTurn: (entry: {
    readonly member: AutonomousRosterSlot;
    readonly snapshotId: SnapshotId;
  }) => Promise<AutonomousTurnResult>;
  readonly splitBoardChunks: (params: {
    readonly wakeupHeader: string;
    readonly contentBody: string;
    readonly singleSeparator?: '\n' | '\n\n' | undefined;
  }) => readonly string[];
  readonly observer: AutonomousSwarmObserver;
  readonly signal: AbortSignal;
}

export interface SwarmLoopState {
  readonly driver: AutonomousSwarmDriverParams;
  readonly allMembers: AutonomousRosterSlot[];
  readonly wokenByBoard: Set<SwarmMemberId>;
  readonly initialBriefPosted: Set<SwarmMemberId>;
  turnsUsed: number;
  approvedVerifiers: ApprovedVerifierVerdictInput[];
  verificationPassed: boolean;
  abortedDueToFailure: boolean;
}

const MAX_REPAIR_ROUNDS = 2;

function isSignalAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

async function ensureMemberWokenOnBoard(params: {
  readonly state: SwarmLoopState;
  readonly member: AutonomousRosterSlot;
  readonly wakeupBody: string;
}): Promise<void> {
  const { state, member, wakeupBody } = params;
  const alreadyPostedInitial = state.initialBriefPosted.has(member.memberId);
  if (alreadyPostedInitial && state.wokenByBoard.has(member.memberId)) {
    return;
  }
  state.initialBriefPosted.add(member.memberId);
  await postSwarmBoardChunks({
    client: state.driver.client,
    workspaceId: state.driver.workspaceId,
    swarmRunId: state.driver.run.swarmRunId,
    channelId: state.driver.mainChannel.channelId,
    authorMemberId: state.driver.coordinator.memberId,
    wakeupHeader: `@${member.rosterName}`,
    contentBody: wakeupBody,
    splitBoardChunks: state.driver.splitBoardChunks,
    wokenTracker: state.wokenByBoard,
    signal: state.driver.signal,
  });
}

async function dispatchWorkerGroup(params: {
  readonly state: SwarmLoopState;
  readonly membersToRun: readonly AutonomousRosterSlot[];
  readonly fallbackWakeupBody?: string | undefined;
}): Promise<{
  readonly outcomes: readonly AutonomousTurnResult['outcome'][];
  readonly peerMentionTargets: readonly string[];
}> {
  const { state, membersToRun, fallbackWakeupBody } = params;
  const synthesisReserve = state.driver.maxTotalTurns > 4 ? 1 : 0;
  const remaining = Math.max(0, state.driver.maxTotalTurns - synthesisReserve - state.turnsUsed);
  const runnable = membersToRun.slice(0, remaining);
  if (runnable.length === 0 || isSignalAborted(state.driver.signal)) {
    return { outcomes: [], peerMentionTargets: [] };
  }

  const entries: { readonly member: AutonomousRosterSlot; readonly snapshotId: SnapshotId }[] = [];
  for (const member of runnable) {
    state.driver.signal.throwIfAborted();
    await ensureMemberWokenOnBoard({
      state,
      member,
      wakeupBody: fallbackWakeupBody ?? member.objective,
    });
    state.wokenByBoard.delete(member.memberId);
    const snapshotId = parseSnapshotId(globalThis.crypto.randomUUID());
    state.driver.registerPending(member, snapshotId);
    entries.push({ member, snapshotId });
  }
  state.turnsUsed += entries.length;

  const knownRosterNames = new Set(state.allMembers.map((m) => m.rosterName));
  const verifierNames = state.allMembers
    .filter((m) => m.role === 'verifier')
    .map((m) => m.rosterName);
  const peerMentionedSet = new Set<string>();

  const outcomes = await Promise.all(
    entries.map(async (entry) => {
      const turn = await state.driver.dispatchMemberTurn(entry);
      if (turn.outcome === 'DONE' && !isSignalAborted(state.driver.signal)) {
        const cleanOutput = await readCleanSwarmTurnResponse({
          client: state.driver.client,
          workspaceId: state.driver.workspaceId,
          snapshotId: turn.snapshotId,
          filter: turn.filter,
        });
        for (const target of extractMentionedRosterNames(
          cleanOutput,
          knownRosterNames,
          entry.member.rosterName,
        )) {
          peerMentionedSet.add(target);
        }
        const wakeupHeader = buildWorkerBoardWakeupHeader({
          cleanOutput,
          selfRosterName: entry.member.rosterName,
          knownRosterNames,
          verifierRosterNames: verifierNames,
        });
        await postSwarmBoardChunks({
          client: state.driver.client,
          workspaceId: state.driver.workspaceId,
          swarmRunId: state.driver.run.swarmRunId,
          channelId: state.driver.mainChannel.channelId,
          authorMemberId: entry.member.memberId,
          wakeupHeader,
          contentBody: cleanOutput.length > 0 ? cleanOutput : '(작업 완료)',
          splitBoardChunks: state.driver.splitBoardChunks,
          wokenTracker: state.wokenByBoard,
          signal: state.driver.signal,
        });
      }
      return turn.outcome;
    }),
  );

  return { outcomes, peerMentionTargets: [...peerMentionedSet] };
}

async function dispatchVerifierRound(
  state: SwarmLoopState,
  verifiers: readonly AutonomousRosterSlot[],
): Promise<{
  readonly approved: readonly ApprovedVerifierVerdictInput[];
  readonly fixTargets: readonly string[];
}> {
  const synthesisReserve = state.driver.maxTotalTurns > 4 ? 1 : 0;
  const remaining = Math.max(0, state.driver.maxTotalTurns - synthesisReserve - state.turnsUsed);
  const runnable = verifiers.slice(0, remaining);
  if (runnable.length === 0 || isSignalAborted(state.driver.signal)) {
    return { approved: [], fixTargets: [] };
  }

  const entries: { readonly member: AutonomousRosterSlot; readonly snapshotId: SnapshotId }[] = [];
  for (const verifier of runnable) {
    state.driver.signal.throwIfAborted();
    await ensureMemberWokenOnBoard({ state, member: verifier, wakeupBody: verifier.objective });
    state.wokenByBoard.delete(verifier.memberId);
    const snapshotId = parseSnapshotId(globalThis.crypto.randomUUID());
    state.driver.registerPending(verifier, snapshotId);
    entries.push({ member: verifier, snapshotId });
  }
  state.turnsUsed += entries.length;

  const knownRosterNames = new Set(state.allMembers.map((m) => m.rosterName));
  const workerNames = state.allMembers
    .filter((m) => m.role === 'worker' || m.role === 'helper')
    .map((m) => m.rosterName);
  const approved: ApprovedVerifierVerdictInput[] = [];
  const fixTargetSet = new Set<string>();

  await Promise.all(
    entries.map(async (entry) => {
      const turn = await state.driver.dispatchMemberTurn(entry);
      if (turn.outcome !== 'DONE' || isSignalAborted(state.driver.signal)) {
        return;
      }
      const cleanOutput = await readCleanSwarmTurnResponse({
        client: state.driver.client,
        workspaceId: state.driver.workspaceId,
        snapshotId: turn.snapshotId,
        filter: turn.filter,
      });
      const assessment = classifyVerifierAssessment({
        responseText: cleanOutput,
        workerRosterNames: workerNames,
        verifierRosterName: entry.member.rosterName,
      });
      if (assessment.passed) {
        approved.push({
          memberId: entry.member.memberId,
          rosterName: entry.member.rosterName,
          rationale: assessment.rationale,
        });
      } else {
        for (const target of assessment.fixTargets) {
          fixTargetSet.add(target);
        }
      }
      const wakeupHeader = buildVerifierBoardWakeupHeader({
        cleanOutput,
        assessment,
        selfRosterName: entry.member.rosterName,
        knownRosterNames,
      });
      await postSwarmBoardChunks({
        client: state.driver.client,
        workspaceId: state.driver.workspaceId,
        swarmRunId: state.driver.run.swarmRunId,
        channelId: state.driver.mainChannel.channelId,
        authorMemberId: entry.member.memberId,
        wakeupHeader,
        contentBody: cleanOutput.length > 0 ? cleanOutput : '(검증 완료)',
        splitBoardChunks: state.driver.splitBoardChunks,
        wokenTracker: state.wokenByBoard,
        signal: state.driver.signal,
      });
    }),
  );

  return { approved, fixTargets: [...fixTargetSet] };
}

/**
 * Executes the bounded event-driven peer collaboration loop:
 * workers/helpers -> direct peer `@mention` follow-ups -> independent verifiers ->
 * repair & re-verify rounds when verifiers report defects.
 */
export async function runCollaborativePeerLoop(
  state: SwarmLoopState,
  initialWorkers: readonly AutonomousRosterSlot[],
): Promise<void> {
  let activeWorkers: readonly AutonomousRosterSlot[] = initialWorkers;
  let repairRound = 0;

  while (!isSignalAborted(state.driver.signal) && state.turnsUsed < state.driver.maxTotalTurns) {
    const workerRound = await dispatchWorkerGroup({
      state,
      membersToRun: activeWorkers,
      fallbackWakeupBody:
        repairRound > 0
          ? 'Address the verification defects reported on #main and post updated results.'
          : undefined,
    });

    const allFailedOnInitial =
      repairRound === 0 &&
      workerRound.outcomes.length > 0 &&
      workerRound.outcomes.every((status) => status !== 'DONE');
    if (allFailedOnInitial) {
      state.abortedDueToFailure = true;
      for (const verifier of state.allMembers.filter((m) => m.role === 'verifier')) {
        state.driver.observer.onOutcome(
          verifier,
          'FAILED',
          i18n.t('swarm.run.upstreamWorkerFailed'),
        );
      }
      await state.driver.client
        .abortSwarmRun(state.driver.workspaceId, state.driver.run.swarmRunId, state.driver.signal)
        .catch(() => undefined);
      return;
    }

    const ranIds = new Set(activeWorkers.map((w) => w.memberId));
    const peerFollowUps = state.allMembers.filter(
      (m) =>
        (m.role === 'worker' || m.role === 'helper') &&
        !ranIds.has(m.memberId) &&
        workerRound.peerMentionTargets.includes(m.rosterName),
    );
    if (peerFollowUps.length > 0 && state.turnsUsed < state.driver.maxTotalTurns) {
      await dispatchWorkerGroup({ state, membersToRun: peerFollowUps });
    }

    const verifiers = state.allMembers.filter((m) => m.role === 'verifier');
    if (verifiers.length === 0 || state.turnsUsed >= state.driver.maxTotalTurns) {
      state.verificationPassed = verifiers.length === 0;
      return;
    }

    const review = await dispatchVerifierRound(state, verifiers);
    state.approvedVerifiers = [...review.approved];
    if (review.fixTargets.length === 0) {
      const authorCount = state.allMembers.filter(
        (m) => m.role === 'worker' || m.role === 'helper',
      ).length;
      const effectiveQuorum = Math.max(
        1,
        state.driver.run.requiredVerifierQuorum,
        Math.min(verifiers.length, Math.ceil(Math.max(1, authorCount) / 4)),
      );
      state.verificationPassed = review.approved.length >= effectiveQuorum;
      return;
    }
    if (repairRound >= MAX_REPAIR_ROUNDS || state.turnsUsed + 2 > state.driver.maxTotalTurns) {
      state.verificationPassed = false;
      return;
    }

    repairRound += 1;
    const allAuthors = state.allMembers.filter((m) => m.role === 'worker' || m.role === 'helper');
    const targeted = allAuthors.filter((m) => review.fixTargets.includes(m.rosterName));
    activeWorkers = targeted.length > 0 ? targeted : allAuthors;
  }
}
