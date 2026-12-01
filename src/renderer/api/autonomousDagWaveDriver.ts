import {
  parseSnapshotId,
  parseSwarmMemberId,
  type SnapshotId,
  type SwarmMemberId,
} from '../../shared/ids';
import {
  postSwarmBoardChunks,
  readCleanSwarmTurnResponse,
  resolveAvailableCliProviders,
} from './autonomousSwarmLoop';
import {
  planAutonomousRecruitment,
  type RecruitedSwarmMemberSpec,
} from './autonomousSwarmRecruit';
import {
  runAutonomousSwarmLifecycle,
  type AutonomousRosterSlot,
  type AutonomousSwarmDriverParams,
  type AutonomousTurnResult,
} from './autonomousSwarmDriver';
import {
  buildSlotMemberIdentity,
  resolveRosterProfilesByMemberId,
  type ResolvedSlotProfileEntry,
} from './swarmRosterIdentity';
import {
  runStagedDagWavesAndSettle,
  settleStandaloneSwarmRun,
} from './swarmSettlement';

const DAG_HARNESS_MARKER = '[HETERARCHY DAG HARNESS CONTRACT]';
const AUTONOMOUS_DAG_HEADER = `${DAG_HARNESS_MARKER} Autonomous 3-Wave Pipeline:`;

/**
 * Appends Stage 1 Coordinator decomposition and specialist model-selection guidance
 * for autonomous 3-Wave DAG runs while embedding the canonical DAG harness marker.
 */
export function appendAutonomousDagCoordinatorBrief(
  basePrompt: string,
  maxMembers: number,
): string {
  const trimmed = basePrompt.trim();
  if (trimmed.includes(AUTONOMOUS_DAG_HEADER)) {
    return trimmed;
  }
  const downstreamCap = Math.max(1, maxMembers - 1);
  return [
    trimmed,
    '',
    AUTONOMOUS_DAG_HEADER,
    `- Stage 1 (@coordinator, read-only): analyze scope and decompose downstream Stage 2 (disjoint \`worker\` slices with explicit \`OWNED_FILES\`) and Stage 3 (independent \`verifier\`) within 1..=${String(downstreamCap)} recruited nodes (total cap: ${String(maxMembers)}).`,
    '- Strict non-duplicate worker briefs: NEVER assign two workers identical briefs or overlapping `OWNED_FILES`; each worker `brief` must start with `OWNED_FILES:` for its exclusive slice only and list `OUT_OF_SCOPE:` for sibling workers.',
    '- Specialist model routing: assign each recruited Stage 2 worker and Stage 3 verifier the best-fit specialist `model` and reasoning `effect` from the Allowed Model Catalog by role strength instead of repeating your own Coordinator model.',
    '- MANDATORY output fence: prose tables alone do NOT dispatch workers; end your response with one fenced ```swarm-recruit JSON block (`members[].{rosterName, role, model, effect, allowSubagents, brief}`).',
  ].join('\n');
}

function summarizeSingleLineObjective(brief: string): string {
  const firstMeaningful = brief
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  const compact = (firstMeaningful ?? 'Assigned DAG stage execution').replace(/\s+/g, ' ');
  return compact.length <= 220 ? compact : `${compact.slice(0, 219)}…`;
}

async function admitRecruitedDagMembers(params: {
  readonly driver: AutonomousSwarmDriverParams;
  readonly specs: readonly RecruitedSwarmMemberSpec[];
  readonly allMembers: AutonomousRosterSlot[];
}): Promise<readonly AutonomousRosterSlot[]> {
  const { driver, specs, allMembers } = params;
  const slots: AutonomousRosterSlot[] = specs.map((spec) => ({
    memberId: parseSwarmMemberId(globalThis.crypto.randomUUID()),
    rosterName: spec.rosterName,
    role: spec.role,
    objective: summarizeSingleLineObjective(spec.brief),
    provider: spec.provider,
    modelId: spec.modelId,
    effect: spec.effect,
    allowSubagents: spec.allowSubagents,
  }));
  const existingProfileIds = new Set<string>(
    [...driver.profileByMemberId.values()].map((entry) => entry.profile.profileId),
  );
  const profilesByMemberId: ReadonlyMap<SwarmMemberId, ResolvedSlotProfileEntry> =
    await resolveRosterProfilesByMemberId(
      driver.client,
      slots,
      driver.signal,
      existingProfileIds,
    );

  const admitted: AutonomousRosterSlot[] = [];
  for (const [idx, slot] of slots.entries()) {
    driver.signal.throwIfAborted();
    const spec = specs[idx];
    const resolvedProfile = profilesByMemberId.get(slot.memberId);
    if (resolvedProfile === undefined) {
      throw new Error(`프로필을 찾을 수 없습니다: ${slot.modelId}`);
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
      objective: spec !== undefined ? spec.brief : slot.objective,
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

async function postStagePlanAndWakeDownstream(params: {
  readonly driver: AutonomousSwarmDriverParams;
  readonly planSummary: string;
  readonly admitted: readonly AutonomousRosterSlot[];
  readonly wokenTracker: Set<SwarmMemberId>;
  readonly initialBriefPosted: Set<SwarmMemberId>;
}): Promise<void> {
  const { driver, planSummary, admitted, wokenTracker, initialBriefPosted } = params;
  const objectiveLines = admitted.map(
    (m) => `${m.rosterName}: ${summarizeSingleLineObjective(m.objective)}`,
  );
  const bodySections = [
    ...objectiveLines,
    ...(planSummary.trim().length > 0 ? ['', planSummary.trim()] : []),
  ];
  await postSwarmBoardChunks({
    client: driver.client,
    workspaceId: driver.workspaceId,
    swarmRunId: driver.run.swarmRunId,
    channelId: driver.mainChannel.channelId,
    authorMemberId: driver.coordinator.memberId,
    wakeupHeader: '',
    contentBody: bodySections.join('\n'),
    splitBoardChunks: driver.splitBoardChunks,
    signal: driver.signal,
  });

  for (const member of admitted) {
    if (!driver.signal.aborted) {
      initialBriefPosted.add(member.memberId);
      await postSwarmBoardChunks({
        client: driver.client,
        workspaceId: driver.workspaceId,
        swarmRunId: driver.run.swarmRunId,
        channelId: driver.mainChannel.channelId,
        authorMemberId: driver.coordinator.memberId,
        wakeupHeader: `@${member.rosterName}`,
        contentBody: member.objective,
        splitBoardChunks: driver.splitBoardChunks,
        wokenTracker,
        signal: driver.signal,
      });
    }
  }
}

async function dispatchStageEntryAndRelayWorkerReport(params: {
  readonly driver: AutonomousSwarmDriverParams;
  readonly entry: { readonly member: AutonomousRosterSlot; readonly snapshotId: SnapshotId };
  readonly verifierMentions: string;
  readonly wokenTracker: Set<SwarmMemberId>;
  readonly initialBriefPosted: Set<SwarmMemberId>;
}): Promise<AutonomousTurnResult> {
  const { driver, entry, verifierMentions, wokenTracker, initialBriefPosted } = params;
  if (!initialBriefPosted.has(entry.member.memberId) && !driver.signal.aborted) {
    initialBriefPosted.add(entry.member.memberId);
    await postSwarmBoardChunks({
      client: driver.client,
      workspaceId: driver.workspaceId,
      swarmRunId: driver.run.swarmRunId,
      channelId: driver.mainChannel.channelId,
      authorMemberId: driver.coordinator.memberId,
      wakeupHeader: `@${entry.member.rosterName}`,
      contentBody: entry.member.objective,
      splitBoardChunks: driver.splitBoardChunks,
      wokenTracker,
      signal: driver.signal,
    });
  }
  wokenTracker.delete(entry.member.memberId);
  const turn = await driver.dispatchMemberTurn(entry);
  const isAuthor = entry.member.role === 'worker' || entry.member.role === 'helper';
  if (isAuthor && turn.outcome === 'DONE' && !driver.signal.aborted) {
    const cleanOutput = await readCleanSwarmTurnResponse({
      client: driver.client,
      workspaceId: driver.workspaceId,
      snapshotId: turn.snapshotId,
      filter: turn.filter,
    });
    if (cleanOutput.length > 0) {
      await postSwarmBoardChunks({
        client: driver.client,
        workspaceId: driver.workspaceId,
        swarmRunId: driver.run.swarmRunId,
        channelId: driver.mainChannel.channelId,
        authorMemberId: entry.member.memberId,
        wakeupHeader: verifierMentions,
        contentBody: cleanOutput,
        splitBoardChunks: driver.splitBoardChunks,
        wokenTracker,
        signal: driver.signal,
      });
    }
  }
  return turn;
}

async function settleEmptyDagRecruitmentPlan(params: {
  readonly driver: AutonomousSwarmDriverParams;
  readonly cleanSummary: string;
  readonly isStandalone: boolean;
}): Promise<void> {
  const { driver, cleanSummary, isStandalone } = params;
  if (cleanSummary.length > 0 && !driver.signal.aborted) {
    await postSwarmBoardChunks({
      client: driver.client,
      workspaceId: driver.workspaceId,
      swarmRunId: driver.run.swarmRunId,
      channelId: driver.mainChannel.channelId,
      authorMemberId: driver.coordinator.memberId,
      wakeupHeader: '[done]',
      contentBody: cleanSummary,
      splitBoardChunks: driver.splitBoardChunks,
      signal: driver.signal,
    });
  }
  if (!driver.signal.aborted && isStandalone) {
    await settleStandaloneSwarmRun({
      client: driver.client,
      workspaceId: driver.workspaceId,
      run: driver.run,
      hasAuthors: false,
      approvedVerifiers: [],
      summarySeed: cleanSummary.length > 0 ? cleanSummary : driver.originalPrompt,
      onSettled: (settled) => {
        driver.observer.onRun(settled, [driver.coordinator]);
      },
      signal: driver.signal,
    });
  }
}

async function executeRecruitedDagWaves(params: {
  readonly driver: AutonomousSwarmDriverParams;
  readonly admitted: readonly AutonomousRosterSlot[];
  readonly allMembers: readonly AutonomousRosterSlot[];
  readonly wokenTracker: Set<SwarmMemberId>;
  readonly initialBriefPosted: Set<SwarmMemberId>;
  readonly isStandalone: boolean;
  readonly removePending: (memberId: SwarmMemberId) => void;
}): Promise<void> {
  const {
    driver,
    admitted,
    allMembers,
    wokenTracker,
    initialBriefPosted,
    isStandalone,
    removePending,
  } = params;
  const stageEntries = admitted.map((member) => {
    const snapshotId = parseSnapshotId(globalThis.crypto.randomUUID());
    driver.registerPending(member, snapshotId);
    return { member, snapshotId };
  });
  const workerWave = stageEntries.filter(
    (e) => e.member.role === 'worker' || e.member.role === 'helper',
  );
  const verifierWave = stageEntries.filter(
    (e) => e.member.role !== 'worker' && e.member.role !== 'helper',
  );
  const downstreamWaves = [workerWave, verifierWave].filter((wave) => wave.length > 0);
  const verifierMentions = verifierWave.map((e) => `@${e.member.rosterName}`).join(' ');

  await runStagedDagWavesAndSettle({
    client: driver.client,
    workspaceId: driver.workspaceId,
    run: driver.run,
    allMembers,
    orderedWaves: downstreamWaves,
    resumeWaveIndex: 0,
    isStandalone,
    removePending,
    dispatchEntry: (entry) =>
      dispatchStageEntryAndRelayWorkerReport({
        driver,
        entry,
        verifierMentions,
        wokenTracker,
        initialBriefPosted,
      }),
    onReusedOutcome: (reused) => {
      driver.observer.onOutcome(reused, 'DONE', '이전 실행에서 검증 완료됨 (재사용)');
    },
    onSkippedOutcome: (skipped) => {
      driver.observer.onOutcome(
        skipped,
        'FAILED',
        '선행 Wave 실행 실패로 후속 노드가 중단되었습니다.',
      );
    },
    onSettled: (settledRun) => {
      driver.observer.onRun(settledRun, allMembers);
    },
    signal: driver.signal,
  });
}

const MISSING_DAG_RECRUIT_FOLLOWUP =
  '필수 ```swarm-recruit JSON 모집 블록이 응답 말미에 누락되었습니다. 추가 탐색 명령 없이 지금까지 완료한 설계 분석을 바탕으로 배타적 OWNED_FILES / OUT_OF_SCOPE와 독립 verifier가 지정된 ```swarm-recruit JSON 블록만 즉시 출력하세요.';

function isDagAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

async function requestMissingDagRecruitFence(
  driver: AutonomousSwarmDriverParams,
): Promise<string | null> {
  if (isDagAborted(driver.signal) || driver.maxTotalTurns <= 2) {
    return null;
  }
  await postSwarmBoardChunks({
    client: driver.client,
    workspaceId: driver.workspaceId,
    swarmRunId: driver.run.swarmRunId,
    channelId: driver.mainChannel.channelId,
    authorMemberId: null,
    wakeupHeader: `@${driver.coordinator.rosterName}`,
    contentBody: MISSING_DAG_RECRUIT_FOLLOWUP,
    splitBoardChunks: driver.splitBoardChunks,
    signal: driver.signal,
  });
  const followUpSnapshotId = parseSnapshotId(globalThis.crypto.randomUUID());
  driver.registerPending(driver.coordinator, followUpSnapshotId);
  const followUpTurn = await driver.dispatchMemberTurn({
    member: driver.coordinator,
    snapshotId: followUpSnapshotId,
  });
  if (followUpTurn.outcome !== 'DONE' || isDagAborted(driver.signal)) {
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

/**
 * Executes Autonomous 3-Wave DAG lifecycle:
 * 1. Stage 1 (`@coordinator`) runs read-only and emits `swarm-recruit` specialist assignments
 * 2. Admits Stage 2 (`@worker-*`) and Stage 3 (`@verifier-*`) with Coordinator-chosen models
 * 3. Executes Stage 2 parallel workers -> relays reports -> executes Stage 3 verifiers -> settles
 */
export async function runAutonomousDagWavesLifecycle(
  driver: AutonomousSwarmDriverParams,
  isStandalone: boolean,
  removePending: (memberId: SwarmMemberId) => void = () => undefined,
): Promise<void> {
  const turn1 = await driver.dispatchMemberTurn({
    member: driver.coordinator,
    snapshotId: driver.initialCoordinatorSnapshotId,
  });
  if (turn1.outcome !== 'DONE' || driver.signal.aborted) {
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
    const followUpText = await requestMissingDagRecruitFence(driver);
    plan = planAutonomousRecruitment({
      ...baseRecruitParams,
      coordinatorResponse:
        followUpText !== null ? `${plan.cleanSummary}\n\n${followUpText}` : rawCoordinatorResponse,
      allowFallback: true,
    });
  }

  if (plan.members.length === 0) {
    await settleEmptyDagRecruitmentPlan({ driver, cleanSummary: plan.cleanSummary, isStandalone });
    return;
  }

  const allMembers: AutonomousRosterSlot[] = [driver.coordinator];
  const admitted = await admitRecruitedDagMembers({ driver, specs: plan.members, allMembers });
  const wokenTracker = new Set<SwarmMemberId>();
  const initialBriefPosted = new Set<SwarmMemberId>();
  await postStagePlanAndWakeDownstream({
    driver,
    planSummary: plan.cleanSummary,
    admitted,
    wokenTracker,
    initialBriefPosted,
  });
  await executeRecruitedDagWaves({
    driver,
    admitted,
    allMembers,
    wokenTracker,
    initialBriefPosted,
    isStandalone,
    removePending,
  });
}

export async function dispatchAutonomousCoordinatorLifecycle(params: {
  readonly stagedDagWaves: boolean;
  readonly isStandalone: boolean;
  readonly removePending: (memberId: SwarmMemberId) => void;
  readonly driver: AutonomousSwarmDriverParams;
}): Promise<void> {
  if (params.stagedDagWaves) {
    await runAutonomousDagWavesLifecycle(params.driver, params.isStandalone, params.removePending);
    return;
  }
  await runAutonomousSwarmLifecycle(params.driver);
}
