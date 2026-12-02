import {
  parseSnapshotId,
  parseSwarmMemberId,
  type SwarmMemberId,
} from '../../shared/ids';
import {
  extractCoordinatorRedispatchTargets,
  neutralizeTerminalBoardMentions,
  postSwarmBoardChunks,
  readCleanSwarmTurnResponse,
  resolveAvailableCliProviders,
} from './autonomousSwarmLoop';
import { planAutonomousRecruitment, type RecruitedSwarmMemberSpec } from './autonomousSwarmRecruit';
import { i18n } from '../i18n';
import {
  runCollaborativePeerLoop,
  type AutonomousRosterSlot,
  type AutonomousSwarmDriverParams,
  type AutonomousSwarmObserver,
  type AutonomousTurnResult,
  type SwarmLoopState,
} from './autonomousSwarmRounds';
import {
  buildSlotMemberIdentity,
  resolveRosterProfilesByMemberId,
  type ResolvedSlotProfileEntry,
} from './swarmRosterIdentity';
import { settleStandaloneSwarmRun } from './swarmSettlement';
import type { CliEngine } from './types';

export type {
  AutonomousRosterSlot,
  AutonomousSwarmDriverParams,
  AutonomousSwarmObserver,
  AutonomousTurnResult,
};

function isSignalAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

function isSwarmLoopHalted(state: SwarmLoopState): boolean {
  return state.abortedDueToFailure || isSignalAborted(state.driver.signal);
}

export async function admitRecruitedSpecs(params: {
  readonly driver: AutonomousSwarmDriverParams;
  readonly specs: readonly RecruitedSwarmMemberSpec[];
  readonly allMembers: AutonomousRosterSlot[];
}): Promise<readonly AutonomousRosterSlot[]> {
  const { driver, specs, allMembers } = params;
  if (specs.length === 0) {
    return [];
  }
  const slots: AutonomousRosterSlot[] = specs.map((spec) => ({
    memberId: parseSwarmMemberId(globalThis.crypto.randomUUID()),
    rosterName: spec.rosterName,
    role: spec.role,
    objective: spec.brief,
    provider: spec.provider,
    modelId: spec.modelId,
    effect: spec.effect,
    allowSubagents: spec.allowSubagents,
  }));
  const existingUsedProfileIds = new Set<string>(
    [...driver.profileByMemberId.values()].map((entry) => entry.profile.profileId),
  );
  const profilesByMemberId: ReadonlyMap<SwarmMemberId, ResolvedSlotProfileEntry> =
    await resolveRosterProfilesByMemberId(driver.client, slots, driver.signal, existingUsedProfileIds);

  const admitted: AutonomousRosterSlot[] = [];
  for (const slot of slots) {
    driver.signal.throwIfAborted();
    const resolvedProfile = profilesByMemberId.get(slot.memberId);
    if (resolvedProfile === undefined) {
      throw new Error(i18n.t('swarm.run.profileNotFound', { model: slot.modelId }));
    }
    const identity = buildSlotMemberIdentity({
      slot,
      slotIndex: allMembers.length,
      profileId: resolvedProfile.profile.profileId,
      baseParticipantId: driver.baseParticipantId,
      basePrincipal: driver.basePrincipal,
    });
    const workspaceMode = slot.role === 'worker' || slot.role === 'helper' ? 'share' : 'inherit';
    const created = await driver.client.addSwarmMember(
      driver.workspaceId,
      driver.run.swarmRunId,
      {
        memberId: slot.memberId,
        rosterName: slot.rosterName,
        roleKind: slot.role,
        parentMemberId: driver.coordinator.memberId,
        workspaceMode,
        worktreePath: null,
        identity,
        initialChannels: [driver.mainChannel.name],
      },
      driver.signal,
    );
    const updatedSlot: AutonomousRosterSlot = {
      ...slot,
      memberId: created.memberId,
      rosterName: created.rosterName,
    };
    driver.profileByMemberId.set(updatedSlot.memberId, {
      profile: resolvedProfile.profile,
      preference: resolvedProfile.preference,
      provider: updatedSlot.provider,
    });
    allMembers.push(updatedSlot);
    admitted.push(updatedSlot);
    driver.observer.onRun(driver.run, [...allMembers]);
  }
  return admitted;
}

async function isCoordinatorWakeQueued(state: SwarmLoopState): Promise<boolean> {
  if (state.wokenByBoard.has(state.driver.coordinator.memberId)) {
    return true;
  }
  try {
    const inspection = await state.driver.client.inspectSwarmRun(
      state.driver.workspaceId,
      state.driver.run.swarmRunId,
      state.driver.signal,
    );
    const coordView = inspection.members.find(
      (m) => m.memberId === state.driver.coordinator.memberId,
    );
    return coordView?.memberState === 'WAKE_QUEUED';
  } catch {
    return false;
  }
}

async function runCoordinatorSynthesisTurn(
  state: SwarmLoopState,
): Promise<{ readonly cleanOutput: string; readonly completed: boolean }> {
  const { driver } = state;
  if (isSignalAborted(driver.signal) || state.turnsUsed >= driver.maxTotalTurns) {
    return { cleanOutput: '', completed: false };
  }
  const alreadyQueued = await isCoordinatorWakeQueued(state);
  if (!alreadyQueued) {
    await postSwarmBoardChunks({
      client: driver.client,
      workspaceId: driver.workspaceId,
      swarmRunId: driver.run.swarmRunId,
      channelId: driver.mainChannel.channelId,
      authorMemberId: null,
      wakeupHeader: '@coordinator',
      contentBody:
        'All recruited workers and verifiers have completed their turns and posted results to #main. Synthesize the final delivery report.',
      splitBoardChunks: driver.splitBoardChunks,
      wokenTracker: state.wokenByBoard,
      signal: driver.signal,
    });
  }

  state.wokenByBoard.delete(driver.coordinator.memberId);
  const snapshotId = parseSnapshotId(globalThis.crypto.randomUUID());
  driver.registerPending(driver.coordinator, snapshotId);
  state.turnsUsed += 1;
  const turn = await driver.dispatchMemberTurn({ member: driver.coordinator, snapshotId });
  if (turn.outcome !== 'DONE' || isSignalAborted(driver.signal)) {
    return { cleanOutput: '', completed: false };
  }
  const cleanOutput = await readCleanSwarmTurnResponse({
    client: driver.client,
    workspaceId: driver.workspaceId,
    snapshotId: turn.snapshotId,
    filter: turn.filter,
  });
  return { cleanOutput, completed: true };
}

async function maybeHandleMidRunRecruitment(params: {
  readonly state: SwarmLoopState;
  readonly synthesisOutput: string;
  readonly availableProviders: ReadonlySet<CliEngine> | undefined;
}): Promise<{ readonly cleanOutput: string; readonly completed: boolean } | null> {
  const { state, synthesisOutput, availableProviders } = params;
  const { driver } = state;
  if (
    synthesisOutput.length === 0 ||
    state.allMembers.length >= driver.maxMembers ||
    state.turnsUsed + 2 > driver.maxTotalTurns
  ) {
    return null;
  }
  const midRunPlan = planAutonomousRecruitment({
    coordinatorResponse: synthesisOutput,
    originalPrompt: driver.originalPrompt,
    maxMembers: driver.maxMembers,
    excludedModelIds: driver.excludedModelIds,
    coordinatorModelId: driver.coordinator.modelId,
    coordinatorProvider: driver.coordinator.provider,
    coordinatorEffect: driver.coordinator.effect,
    availableProviders,
    existingRosterNames: state.allMembers.map((m) => m.rosterName),
    allowFallback: false,
  });
  if (midRunPlan.members.length === 0) {
    return null;
  }
  if (midRunPlan.cleanSummary.length > 0) {
    await postSwarmBoardChunks({
      client: driver.client,
      workspaceId: driver.workspaceId,
      swarmRunId: driver.run.swarmRunId,
      channelId: driver.mainChannel.channelId,
      authorMemberId: driver.coordinator.memberId,
      wakeupHeader: '',
      contentBody: midRunPlan.cleanSummary,
      splitBoardChunks: driver.splitBoardChunks,
      wokenTracker: state.wokenByBoard,
      signal: driver.signal,
    });
  }
  const extraAdmitted = await admitRecruitedSpecs({
    driver,
    specs: midRunPlan.members,
    allMembers: state.allMembers,
  });
  await runCollaborativePeerLoop(
    state,
    extraAdmitted.filter((m) => m.role === 'worker' || m.role === 'helper'),
  );
  if (state.abortedDueToFailure || isSignalAborted(driver.signal)) {
    return { cleanOutput: '', completed: false };
  }
  return runCoordinatorSynthesisTurn(state);
}

async function settleReadOnlyCoordinatorRun(
  driver: AutonomousSwarmDriverParams,
  summaryText: string,
): Promise<void> {
  if (isSignalAborted(driver.signal)) {
    return;
  }
  await settleStandaloneSwarmRun({
    client: driver.client,
    workspaceId: driver.workspaceId,
    run: driver.run,
    hasAuthors: false,
    approvedVerifiers: [],
    summarySeed: summaryText.length > 0 ? summaryText : driver.originalPrompt,
    onSettled: (settled) => {
      driver.observer.onRun(settled, [driver.coordinator]);
    },
    signal: driver.signal,
  });
}

const MAX_COORDINATOR_REDISPATCH_WAVES = 3;
const STRIP_LEADING_DONE_TAG_RE = /^(?:\[done\]|\[final_delivery\])[ \t]*\r?\n?/i;

async function tryRedispatchExistingAuthors(
  state: SwarmLoopState,
  synthesisOutput: string,
): Promise<boolean> {
  const { driver } = state;
  if (synthesisOutput.trim().length === 0 || state.turnsUsed >= driver.maxTotalTurns) {
    return false;
  }
  const authors = state.allMembers.filter((m) => m.role === 'worker' || m.role === 'helper');
  const targetNames = extractCoordinatorRedispatchTargets({
    synthesisText: synthesisOutput,
    authorRosterNames: authors.map((m) => m.rosterName),
    coordinatorRosterName: driver.coordinator.rosterName,
    verificationPassed: state.verificationPassed,
  });
  if (targetNames.length === 0) {
    return false;
  }
  const authorByRoster = new Map(authors.map((m) => [m.rosterName, m] as const));
  const targetSlots = targetNames
    .map((name) => authorByRoster.get(name))
    .filter((slot): slot is AutonomousRosterSlot => slot !== undefined);
  if (
    targetSlots.length === 0 ||
    driver.maxTotalTurns - state.turnsUsed < targetSlots.length + 2
  ) {
    return false;
  }

  await postSwarmBoardChunks({
    client: driver.client,
    workspaceId: driver.workspaceId,
    swarmRunId: driver.run.swarmRunId,
    channelId: driver.mainChannel.channelId,
    authorMemberId: driver.coordinator.memberId,
    wakeupHeader: '',
    contentBody: synthesisOutput,
    splitBoardChunks: driver.splitBoardChunks,
    wokenTracker: state.wokenByBoard,
    signal: driver.signal,
  });
  for (const slot of targetSlots) {
    state.initialBriefPosted.add(slot.memberId);
  }
  state.verificationPassed = false;
  state.approvedVerifiers = [];
  await runCollaborativePeerLoop(state, targetSlots);
  return true;
}

async function finalizeAutonomousSynthesisAndSettle(params: {
  readonly state: SwarmLoopState;
  readonly planSummary: string;
  readonly availableProviders: ReadonlySet<CliEngine> | undefined;
}): Promise<void> {
  const { state, planSummary, availableProviders } = params;
  const { driver } = state;
  let finalCleanOutput = '';

  for (let wave = 0; wave <= MAX_COORDINATOR_REDISPATCH_WAVES; wave += 1) {
    let synthesis = await runCoordinatorSynthesisTurn(state);
    if (!synthesis.completed) {
      if (isSwarmLoopHalted(state)) {
        return;
      }
      break;
    }
    if (isSwarmLoopHalted(state)) {
      return;
    }
    const followUp = await maybeHandleMidRunRecruitment({
      state,
      synthesisOutput: synthesis.cleanOutput,
      availableProviders,
    });
    if (followUp !== null) {
      synthesis = followUp;
      if (!synthesis.completed) {
        if (isSwarmLoopHalted(state)) {
          return;
        }
        break;
      }
      if (isSwarmLoopHalted(state)) {
        return;
      }
    }
    if (
      wave < MAX_COORDINATOR_REDISPATCH_WAVES &&
      (await tryRedispatchExistingAuthors(state, synthesis.cleanOutput))
    ) {
      if (isSwarmLoopHalted(state)) {
        return;
      }
      continue;
    }
    finalCleanOutput = synthesis.cleanOutput.replace(STRIP_LEADING_DONE_TAG_RE, '').trim();
    break;
  }

  if (isSwarmLoopHalted(state)) {
    return;
  }
  if (finalCleanOutput.length > 0) {
    const nonSelfRosterNames = new Set(
      state.allMembers
        .filter((m) => m.memberId !== driver.coordinator.memberId)
        .map((m) => m.rosterName),
    );
    const terminalBody = neutralizeTerminalBoardMentions(finalCleanOutput, nonSelfRosterNames);
    await postSwarmBoardChunks({
      client: driver.client,
      workspaceId: driver.workspaceId,
      swarmRunId: driver.run.swarmRunId,
      channelId: driver.mainChannel.channelId,
      authorMemberId: driver.coordinator.memberId,
      wakeupHeader: '[done]',
      contentBody: terminalBody,
      splitBoardChunks: driver.splitBoardChunks,
      signal: driver.signal,
    });
  }
  if (!state.verificationPassed) {
    return;
  }
  const hasAuthors = state.allMembers.some((m) => m.role === 'worker' || m.role === 'helper');
  await settleStandaloneSwarmRun({
    client: driver.client,
    workspaceId: driver.workspaceId,
    run: driver.run,
    hasAuthors,
    approvedVerifiers: state.approvedVerifiers,
    summarySeed: finalCleanOutput.length > 0 ? finalCleanOutput : planSummary,
    onSettled: (settled) => {
      driver.observer.onRun(settled, [...state.allMembers]);
    },
    signal: driver.signal,
  });
}

export async function resumeAutonomousSwarmFromState(params: {
  readonly state: SwarmLoopState;
  readonly initialQueuedWorkers: readonly AutonomousRosterSlot[];
  readonly runPeerLoopFirst: boolean;
  readonly planSummary: string;
}): Promise<void> {
  const { state, initialQueuedWorkers, runPeerLoopFirst, planSummary } = params;
  const availableProviders = await resolveAvailableCliProviders(
    state.driver.client,
    state.driver.signal,
  );
  if (runPeerLoopFirst) {
    await runCollaborativePeerLoop(state, initialQueuedWorkers);
  }
  if (state.abortedDueToFailure || isSignalAborted(state.driver.signal)) {
    return;
  }
  await finalizeAutonomousSynthesisAndSettle({
    state,
    planSummary,
    availableProviders,
  });
}

/**
 * Drives the event-driven Shared-Board `@mention` Swarm execution lifecycle:
 * 1. Coordinator Turn 1 decomposes & recruits specialists (`swarm-recruit` or resilient fallback)
 * 2. Iterative peer loop: Workers/Helpers -> peer `@mentions` -> Verifiers -> repair & re-verify rounds
 * 3. Supports mid-run recruitment if Coordinator emits a new `swarm-recruit` fence within `maxMembers`
 * 4. Coordinator final `[done]` synthesis followed by authoritative `/verdicts` -> `/converge` (`SETTLED`)
 */
const MISSING_RECRUIT_FENCE_FOLLOWUP =
  '필수 ```swarm-recruit JSON 모집 블록이 응답 말미에 누락되었습니다. 추가 셸·파일 탐색 명령을 실행하지 말고, 지금까지 완료한 설계 분석을 바탕으로 각 워커의 배타적 OWNED_FILES / OUT_OF_SCOPE와 독립 verifier가 포함된 ```swarm-recruit JSON 블록을 즉시 출력하세요.';

async function requestMissingRecruitFenceFromCoordinator(params: {
  readonly driver: AutonomousSwarmDriverParams;
  readonly turn1Summary: string;
}): Promise<string | null> {
  const { driver, turn1Summary } = params;
  if (isSignalAborted(driver.signal) || driver.maxTotalTurns <= 2) {
    return null;
  }
  if (turn1Summary.length > 0) {
    await postSwarmBoardChunks({
      client: driver.client,
      workspaceId: driver.workspaceId,
      swarmRunId: driver.run.swarmRunId,
      channelId: driver.mainChannel.channelId,
      authorMemberId: driver.coordinator.memberId,
      wakeupHeader: '',
      contentBody: turn1Summary,
      splitBoardChunks: driver.splitBoardChunks,
      signal: driver.signal,
    });
  }
  await postSwarmBoardChunks({
    client: driver.client,
    workspaceId: driver.workspaceId,
    swarmRunId: driver.run.swarmRunId,
    channelId: driver.mainChannel.channelId,
    authorMemberId: null,
    wakeupHeader: `@${driver.coordinator.rosterName}`,
    contentBody: MISSING_RECRUIT_FENCE_FOLLOWUP,
    splitBoardChunks: driver.splitBoardChunks,
    signal: driver.signal,
  });
  const followUpSnapshotId = parseSnapshotId(globalThis.crypto.randomUUID());
  driver.registerPending(driver.coordinator, followUpSnapshotId);
  const followUpTurn = await driver.dispatchMemberTurn({
    member: driver.coordinator,
    snapshotId: followUpSnapshotId,
  });
  if (followUpTurn.outcome !== 'DONE' || isSignalAborted(driver.signal)) {
    return null;
  }
  const followUpText = await readCleanSwarmTurnResponse({
    client: driver.client,
    workspaceId: driver.workspaceId,
    snapshotId: followUpTurn.snapshotId,
    filter: followUpTurn.filter,
  });
  return followUpText.trim().length > 0 ? followUpText : null;
}

export async function runAutonomousSwarmLifecycle(
  driver: AutonomousSwarmDriverParams,
): Promise<void> {
  const turn1 = await driver.dispatchMemberTurn({
    member: driver.coordinator,
    snapshotId: driver.initialCoordinatorSnapshotId,
  });
  if (turn1.outcome !== 'DONE' || isSignalAborted(driver.signal)) {
    return;
  }

  const rawCoordinatorResponse = await readCleanSwarmTurnResponse({
    client: driver.client,
    workspaceId: driver.workspaceId,
    snapshotId: turn1.snapshotId,
    filter: turn1.filter,
  });
  const availableProviders = await resolveAvailableCliProviders(driver.client, driver.signal);
  const baseRecruitParams = {
    originalPrompt: driver.originalPrompt,
    maxMembers: driver.maxMembers,
    excludedModelIds: driver.excludedModelIds,
    coordinatorModelId: driver.coordinator.modelId,
    coordinatorProvider: driver.coordinator.provider,
    coordinatorEffect: driver.coordinator.effect,
    availableProviders,
  };
  let coordinatorTurnsUsed = 1;
  let turn1SummaryPosted = false;
  let plan = planAutonomousRecruitment({
    ...baseRecruitParams,
    coordinatorResponse: rawCoordinatorResponse,
    allowFallback: false,
  });

  if (
    plan.members.length === 0 &&
    driver.maxMembers > 1 &&
    rawCoordinatorResponse.trim().length > 0 &&
    !/\bNO_RECRUITMENT_NEEDED\b/.test(rawCoordinatorResponse)
  ) {
    const followUpResponse = await requestMissingRecruitFenceFromCoordinator({
      driver,
      turn1Summary: plan.cleanSummary,
    });
    turn1SummaryPosted = plan.cleanSummary.length > 0;
    if (followUpResponse !== null) {
      coordinatorTurnsUsed += 1;
      plan = planAutonomousRecruitment({
        ...baseRecruitParams,
        coordinatorResponse: `${plan.cleanSummary}\n\n${followUpResponse}`,
        allowFallback: true,
      });
    } else {
      plan = planAutonomousRecruitment({
        ...baseRecruitParams,
        coordinatorResponse: rawCoordinatorResponse,
        allowFallback: true,
      });
    }
  }

  if (!turn1SummaryPosted && plan.cleanSummary.length > 0 && !isSignalAborted(driver.signal)) {
    await postSwarmBoardChunks({
      client: driver.client,
      workspaceId: driver.workspaceId,
      swarmRunId: driver.run.swarmRunId,
      channelId: driver.mainChannel.channelId,
      authorMemberId: driver.coordinator.memberId,
      wakeupHeader: '',
      contentBody: plan.cleanSummary,
      splitBoardChunks: driver.splitBoardChunks,
      signal: driver.signal,
    });
  }

  if (plan.members.length === 0) {
    await settleReadOnlyCoordinatorRun(driver, plan.cleanSummary);
    return;
  }
  if (driver.maxTotalTurns <= coordinatorTurnsUsed || isSignalAborted(driver.signal)) {
    return;
  }

  const state: SwarmLoopState = {
    driver,
    allMembers: [driver.coordinator],
    wokenByBoard: new Set<SwarmMemberId>(),
    initialBriefPosted: new Set<SwarmMemberId>(),
    turnsUsed: coordinatorTurnsUsed,
    approvedVerifiers: [],
    verificationPassed: false,
    abortedDueToFailure: false,
  };

  const admitted = await admitRecruitedSpecs({
    driver,
    specs: plan.members,
    allMembers: state.allMembers,
  });
  await runCollaborativePeerLoop(
    state,
    admitted.filter((m) => m.role === 'worker' || m.role === 'helper'),
  );
  if (state.abortedDueToFailure || isSignalAborted(driver.signal)) {
    return;
  }

  await finalizeAutonomousSynthesisAndSettle({
    state,
    planSummary: plan.cleanSummary,
    availableProviders,
  });
}
