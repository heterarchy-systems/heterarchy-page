import {
  parseActivityId,
  parseSnapshotId,
  parseSwarmRunId,
  type SnapshotId,
  type SwarmMemberId,
  type SwarmRunId,
} from '../../shared/ids';
import type { SwarmRunView } from '../components/types/uiModels';
import {
  admitRecruitedSpecs,
  resumeAutonomousSwarmFromState,
  runAutonomousSwarmLifecycle,
  type AutonomousRosterSlot,
  type AutonomousSwarmDriverParams,
  type AutonomousTurnResult,
} from './autonomousSwarmDriver';
import { resolveAvailableCliProviders } from './autonomousSwarmLoop';
import { i18n } from '../i18n';
import {
  planAutonomousRecruitment,
  requiredVerifierQuorumForAuthors,
} from './autonomousSwarmRecruit';
import type { GatewayClient } from './gatewayClient';
import {
  resolveSwarmExecutionPermissions,
  type ComposerApprovalMode,
  type ComposerSwarmMember,
  type ComposerSwarmObserver,
} from './runComposerSwarm';
import type { SwarmLoopState } from './autonomousSwarmRounds';
import { createSwarmRunLiveSyncController } from './swarmLiveSyncHelpers';
import { swarmSnapshotFilter } from './swarmSnapshot';
import { buildStandaloneSwarmTurnDispatchRequest } from './swarmTurnDispatchPayload';
import { handleSwarmTurnDispatchError } from './swarmTurnRecovery';
import type {
  AddSwarmMemberRequest,
  AgentProfile,
  CliEngine,
  ExecutionPreference,
  ExecutionSnapshotFilterParams,
  ForgeWorkspaceScope,
  SwarmChannel,
  SwarmMember,
  SwarmRun,
  SwarmRunInspection,
} from './types';

export interface ResumeComposerSwarmParams {
  readonly client: GatewayClient;
  readonly scope: ForgeWorkspaceScope;
  readonly swarmRunId: SwarmRunId;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly workspaceHostPath?: string | null | undefined;
  readonly observer: ComposerSwarmObserver;
  readonly signal: AbortSignal;
}

interface MemberProfileEntry {
  readonly profile: AgentProfile;
  readonly preference: ExecutionPreference;
  readonly provider: CliEngine;
}

const UTF8_ENCODER = new TextEncoder();
const MAX_RESUME_CHUNK_BYTES = 14_000;

function splitResumeBoardChunks(params: {
  readonly wakeupHeader: string;
  readonly contentBody: string;
  readonly singleSeparator?: '\n' | '\n\n' | undefined;
}): readonly string[] {
  const header = params.wakeupHeader.trim();
  const body = params.contentBody.trim();
  const sep = params.singleSeparator ?? '\n';
  if (body.length === 0) {
    return header.length > 0 ? [header] : [];
  }
  const combined = header.length > 0 ? `${header}${sep}${body}` : body;
  if (UTF8_ENCODER.encode(combined).byteLength <= MAX_RESUME_CHUNK_BYTES) {
    return [combined];
  }
  const slices: string[] = [];
  let current = '';
  for (const line of body.split('\n')) {
    const candidate = current.length === 0 ? line : `${current}\n${line}`;
    if (UTF8_ENCODER.encode(candidate).byteLength <= MAX_RESUME_CHUNK_BYTES - 256) {
      current = candidate;
    } else {
      if (current.length > 0) {
        slices.push(current);
      }
      current = line;
    }
  }
  if (current.length > 0) {
    slices.push(current);
  }
  return slices.map((slice, idx) => {
    const prefix = `[실행 계획 컨텍스트 ${String(idx + 1)}/${String(slices.length)}]\n`;
    return idx === slices.length - 1 && header.length > 0
      ? `${header}\n\n${prefix}${slice}`
      : `${prefix}${slice}`;
  });
}

function mapWireRoleToAddRole(roleKind: SwarmMember['roleKind']): AddSwarmMemberRequest['roleKind'] {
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

function tryParseSwarmRunId(raw: string | undefined): SwarmRunId | null {
  if (raw === undefined || raw.trim().length === 0) {
    return null;
  }
  try {
    return parseSwarmRunId(raw);
  } catch {
    return null;
  }
}

function resolveMemberProfileEntry(
  member: SwarmMember,
  profiles: readonly AgentProfile[],
): MemberProfileEntry {
  const found = profiles.find((p) => p.profileId === member.identity.profileId);
  if (found === undefined) {
    throw new Error(i18n.t('swarm.resume.memberProfileMissing', { name: member.rosterName }));
  }
  const model = found.executionPreference?.preferredModel ?? found.preferredModel ?? 'gpt-6-luna';
  const reasoning =
    found.executionPreference?.preferredReasoning ?? found.preferredReasoning ?? 'high';
  const lower = `${model} ${found.stableName}`.toLowerCase();
  const inferredProvider: CliEngine =
    lower.includes('agy/') || lower.includes('gemini') || lower.includes('agy')
      ? 'agy'
      : lower.includes('claude')
        ? 'claude'
        : 'codex';
  const provider = found.executionPreference?.cliEngine ?? inferredProvider;
  return {
    profile: found,
    preference: found.executionPreference ?? {
      cliEngine: provider,
      preferredModel: model,
      preferredReasoning: reasoning,
      capabilities: [],
      rolePromptDigestHex: null,
    },
    provider,
  };
}

async function hydrateResumedMembers(
  client: GatewayClient,
  inspection: SwarmRunInspection,
  profiles: readonly AgentProfile[],
  signal: AbortSignal,
): Promise<{
  readonly allMembers: AutonomousRosterSlot[];
  readonly profileByMemberId: Map<string, MemberProfileEntry>;
  readonly coordinatorWire: SwarmMember;
  readonly coordinator: AutonomousRosterSlot;
}> {
  const knownProfiles = [...profiles];
  const profileByMemberId = new Map<string, MemberProfileEntry>();
  const allMembers: AutonomousRosterSlot[] = [];
  for (const wireMember of inspection.members) {
    if (wireMember.memberState === 'KILLED' || wireMember.memberState === 'STOPPED') {
      continue;
    }
    if (
      !knownProfiles.some((p) => p.profileId === wireMember.identity.profileId) &&
      typeof client.getProfile === 'function'
    ) {
      knownProfiles.push(await client.getProfile(wireMember.identity.profileId, signal));
    }
    const resolved = resolveMemberProfileEntry(wireMember, knownProfiles);
    profileByMemberId.set(wireMember.memberId, resolved);
    allMembers.push({
      memberId: wireMember.memberId,
      rosterName: wireMember.rosterName,
      role: mapWireRoleToAddRole(wireMember.roleKind),
      objective: `Resume assigned Swarm responsibilities for @${wireMember.rosterName}.`,
      provider: resolved.provider,
      modelId: resolved.preference.preferredModel,
      effect: resolved.preference.preferredReasoning ?? 'high',
      allowSubagents: false,
    });
  }
  const coordinatorWire = inspection.members.find((m) => m.roleKind === 'COORDINATOR');
  const coordinator = allMembers.find((m) => m.role === 'coordinator');
  if (coordinatorWire === undefined || coordinator === undefined) {
    throw new Error(i18n.t('swarm.resume.coordinatorMissing'));
  }
  return { allMembers, profileByMemberId, coordinatorWire, coordinator };
}

function waitAbortableMs(signal: AbortSignal, ms: number): Promise<boolean> {
  if (signal.aborted) {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    const done = (): void => {
      globalThis.clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve(!signal.aborted);
    };
    const timer = globalThis.setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

function resolveWorktreeRoot(
  workspaceHostPath: string | null | undefined,
  scope: ForgeWorkspaceScope,
): string {
  const host = workspaceHostPath?.trim() ?? '';
  if (host.startsWith('/') || /^[A-Za-z]:[\\/]/.test(host)) {
    return host;
  }
  const rel = scope.locator.relative_root.trim();
  if (rel.startsWith('/') || /^[A-Za-z]:[\\/]/.test(rel)) {
    return rel;
  }
  return `/var/tmp/heterarchy-workspace-${scope.workspace_id}`;
}

function createResumeTurnDispatcher(params: {
  readonly client: GatewayClient;
  readonly scope: ForgeWorkspaceScope;
  readonly run: SwarmRun;
  readonly initialMembers: readonly SwarmMember[];
  readonly approvalMode: ComposerApprovalMode | undefined;
  readonly workspaceHostPath: string | null | undefined;
  readonly profileByMemberId: Map<string, MemberProfileEntry>;
  readonly pending: Map<SwarmMemberId, { readonly member: ComposerSwarmMember; readonly snapshotId: SnapshotId }>;
  readonly observer: ComposerSwarmObserver;
  readonly signal: AbortSignal;
}): (entry: { readonly member: AutonomousRosterSlot; readonly snapshotId: SnapshotId }) => Promise<AutonomousTurnResult> {
  const { client, scope, run, initialMembers, approvalMode, workspaceHostPath, profileByMemberId, pending, observer, signal } = params;
  const worktreePath = resolveWorktreeRoot(workspaceHostPath, scope);
  const activityId = parseActivityId(globalThis.crypto.randomUUID());
  const leaseId = globalThis.crypto.randomUUID();
  const permissions = resolveSwarmExecutionPermissions(approvalMode);
  const backoffs = [1_500, 2_500, 4_000] as const;
  const completedTurnsByMember = new Map<string, number>(
    initialMembers.map((m) => [m.memberId, m.turnsUsed]),
  );

  return async (entry) => {
    const memberProfile = profileByMemberId.get(entry.member.memberId);
    if (memberProfile === undefined) {
      pending.delete(entry.member.memberId);
      return { outcome: 'FAILED', snapshotId: null, filter: null };
    }
    let activeSnap = entry.snapshotId;
    const previousTurnsUsed = completedTurnsByMember.get(entry.member.memberId) ?? 0;
    try {
      const sendOnce = (snapId: SnapshotId) =>
        client.dispatchSwarmTurn(
          scope.workspace_id,
          run.swarmRunId,
          entry.member.memberId,
          buildStandaloneSwarmTurnDispatchRequest({
            snapshotId: snapId,
            activityId,
            defaultWorktreePath: worktreePath,
            leaseId,
            permissions,
            allowSubagents: entry.member.allowSubagents === true,
          }),
          signal,
        );
      let receipt = await sendOnce(activeSnap);
      let retries = 0;
      while (
        retries < 3 &&
        receipt.disposition.kind === 'TRANSIENT_FAILED' &&
        receipt.disposition.member.memberState === 'WAKE_QUEUED' &&
        (await waitAbortableMs(signal, backoffs[retries] ?? 4_000))
      ) {
        retries += 1;
        activeSnap = parseSnapshotId(globalThis.crypto.randomUUID());
        pending.set(entry.member.memberId, { member: entry.member, snapshotId: activeSnap });
        receipt = await sendOnce(activeSnap);
      }
      const filter = swarmSnapshotFilter(run, receipt.wakeupBatch.member);
      observer.onSnapshot(entry.member, receipt.committedSnapshot.snapshotId, filter);
      const ok =
        receipt.disposition.kind === 'COMPLETED' &&
        receipt.supervision.status === 'EXITED' &&
        receipt.supervision.ledger.state.exitCode === 0;
      const outcome: AutonomousTurnResult['outcome'] = ok
        ? 'DONE'
        : receipt.supervision.status === 'UNKNOWN'
          ? 'UNKNOWN'
          : 'FAILED';
      if (ok) {
        completedTurnsByMember.set(entry.member.memberId, receipt.wakeupBatch.member.turnsUsed);
      }
      observer.onOutcome(entry.member, outcome, ok ? undefined : receipt.disposition.kind);
      return { outcome, snapshotId: receipt.committedSnapshot.snapshotId, filter };
    } catch (error: unknown) {
      const recovered = await handleSwarmTurnDispatchError({
        error,
        client,
        workspaceId: scope.workspace_id,
        swarmRunId: run.swarmRunId,
        member: entry.member,
        provider: memberProfile.provider,
        snapshotId: activeSnap,
        previousTurnsUsed,
        observer,
        signal,
      });
      if (recovered.outcome === 'DONE') {
        completedTurnsByMember.set(entry.member.memberId, previousTurnsUsed + 1);
      }
      return recovered;
    } finally {
      pending.delete(entry.member.memberId);
    }
  };
}

function isResumeSignalAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

async function startResumeSnapshotPoller(params: {
  readonly client: GatewayClient;
  readonly workspaceId: ForgeWorkspaceScope['workspace_id'];
  readonly run: SwarmRun;
  readonly pending: Map<SwarmMemberId, { readonly member: ComposerSwarmMember; readonly snapshotId: SnapshotId }>;
  readonly observer: ComposerSwarmObserver;
  readonly inspectSignal: AbortSignal;
}): Promise<void> {
  const { client, workspaceId, run, pending, observer, inspectSignal } = params;
  while (!isResumeSignalAborted(inspectSignal) && (await waitAbortableMs(inspectSignal, 700))) {
    if (pending.size === 0) {
      continue;
    }
    try {
      const live = await client.inspectSwarmRun(workspaceId, run.swarmRunId, inspectSignal);
      for (const m of live.members) {
        const launch = pending.get(m.memberId);
        if (launch !== undefined && m.activeSnapshotId === launch.snapshotId && m.attemptEpoch > 0) {
          observer.onSnapshot(launch.member, launch.snapshotId, swarmSnapshotFilter(run, m));
        }
      }
    } catch {
      if (isResumeSignalAborted(inspectSignal)) {
        return;
      }
    }
  }
}

async function ensureMissingVerifierQuorumOnResume(
  state: SwarmLoopState,
  planSummary: string,
): Promise<void> {
  const { driver } = state;
  const authorCount = state.allMembers.filter((m) => m.role === 'worker' || m.role === 'helper').length;
  const verifierCount = state.allMembers.filter((m) => m.role === 'verifier').length;
  const missing = requiredVerifierQuorumForAuthors(authorCount) - verifierCount;
  const remainingSlots = driver.maxMembers - state.allMembers.length;
  if (authorCount === 0 || missing <= 0 || remainingSlots <= 0) {
    return;
  }
  const availableProviders = await resolveAvailableCliProviders(driver.client, driver.signal);
  const verifierSpecs = Array.from({ length: Math.min(missing, remainingSlots) }, (_, idx) => ({
    rosterName: `verifier-${String(verifierCount + idx + 1)}`,
    role: 'verifier',
    model: '',
    effect: '',
    allowSubagents: false,
    brief: `Independently verify all worker changes and test gates.\n\nPLAN:\n${planSummary.slice(0, 1200)}`,
  }));
  const plan = planAutonomousRecruitment({
    coordinatorResponse: `\`\`\`swarm-recruit\n${JSON.stringify({ members: verifierSpecs })}\n\`\`\``,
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
  await admitRecruitedSpecs({ driver, specs: plan.members, allMembers: state.allMembers });
}

/**
 * Returns true when an authoritative Swarm run is still `ACTIVE` and either explicitly paused
 * by the user or currently idle without a local driver while members remain `WAKE_QUEUED`.
 */
export function canResumeSwarmRun(params: {
  readonly swarm: SwarmRunView | null | undefined;
  readonly isPaused: boolean;
  readonly isLocallyDriving: boolean;
}): boolean {
  const { swarm, isPaused, isLocallyDriving } = params;
  if (swarm === null || swarm === undefined || swarm.state !== 'ACTIVE') {
    return false;
  }
  if (isPaused) {
    return true;
  }
  if (isLocallyDriving || swarm.members.some((m) => m.memberState === 'WORKING')) {
    return false;
  }
  return swarm.members.some((m) => m.memberState === 'WAKE_QUEUED');
}

/**
 * Resumes an existing `ACTIVE` standalone Swarm run directly from its persisted SQLite
 * board/member watermarks without discarding completed turns or recreating the run.
 */
export async function resumeComposerSwarmRun(params: ResumeComposerSwarmParams): Promise<void> {
  const { client, scope, swarmRunId, approvalMode, excludedModelIds, workspaceHostPath, observer, signal } =
    params;
  const workspaceId = scope.workspace_id;
  const [inspection, boardPage, profiles] = await Promise.all([
    client.inspectSwarmRun(workspaceId, swarmRunId, signal),
    client.listSwarmMessages(workspaceId, swarmRunId, { limit: 100 }, signal),
    client.listProfiles(64, signal),
  ]);
  if (inspection.run.state !== 'ACTIVE') {
    return;
  }
  const mainChannel: SwarmChannel | undefined =
    inspection.channels.find((ch) => ch.name === 'main') ?? inspection.channels[0];
  if (mainChannel === undefined) {
    throw new Error(i18n.t('swarm.resume.mainChannelMissing'));
  }

  const { allMembers, profileByMemberId, coordinatorWire, coordinator } =
    await hydrateResumedMembers(client, inspection, profiles, signal);
  observer.onRun(inspection.run, allMembers);

  const pending = new Map<SwarmMemberId, { readonly member: ComposerSwarmMember; readonly snapshotId: SnapshotId }>();
  const dispatchMemberTurn = createResumeTurnDispatcher({
    client,
    scope,
    run: inspection.run,
    initialMembers: inspection.members,
    approvalMode,
    workspaceHostPath,
    profileByMemberId,
    pending,
    observer,
    signal,
  });

  const firstMsg = boardPage.messages[0]?.body ?? inspection.run.title;
  const latestCoordMsg =
    [...boardPage.messages].reverse().find((m) => m.authorMemberId === coordinator.memberId)?.body ??
    firstMsg;
  const initialCoordinatorSnapshotId = parseSnapshotId(globalThis.crypto.randomUUID());

  const driver: AutonomousSwarmDriverParams = {
    client,
    workspaceId,
    run: inspection.run,
    mainChannel,
    coordinator,
    initialCoordinatorSnapshotId,
    baseParticipantId: coordinatorWire.identity.participantId,
    basePrincipal: coordinatorWire.identity.principal,
    maxMembers: inspection.run.maxMembers,
    maxTotalTurns: inspection.run.maxTotalTurns,
    originalPrompt: firstMsg,
    excludedModelIds,
    profileByMemberId,
    registerPending: (member, snapshotId) => {
      pending.set(member.memberId, { member, snapshotId });
    },
    dispatchMemberTurn,
    splitBoardChunks: splitResumeBoardChunks,
    observer,
    signal,
  };

  const wokenByBoard = new Set<SwarmMemberId>(
    inspection.members.filter((m) => m.memberState === 'WAKE_QUEUED').map((m) => m.memberId),
  );
  const initialBriefPosted = new Set<SwarmMemberId>(
    inspection.members
      .filter((m) => m.memberState === 'WAKE_QUEUED' || m.turnsUsed > 0 || m.committedSeenSeq > 0)
      .map((m) => m.memberId),
  );

  const observation = new AbortController();
  const inspectSignal = AbortSignal.any([signal, observation.signal]);
  const observing = startResumeSnapshotPoller({
    client,
    workspaceId,
    run: inspection.run,
    pending,
    observer,
    inspectSignal,
  });

  try {
    if (allMembers.length === 1 && coordinatorWire.turnsUsed === 0 && wokenByBoard.has(coordinator.memberId)) {
      pending.set(coordinator.memberId, { member: coordinator, snapshotId: initialCoordinatorSnapshotId });
      await runAutonomousSwarmLifecycle(driver);
      return;
    }
    const state: SwarmLoopState = {
      driver,
      allMembers,
      wokenByBoard,
      initialBriefPosted,
      turnsUsed: inspection.run.totalTurnsUsed,
      approvedVerifiers: [],
      verificationPassed: false,
      abortedDueToFailure: false,
    };
    await ensureMissingVerifierQuorumOnResume(state, latestCoordMsg);
    const queuedWorkers = state.allMembers.filter(
      (m) => (m.role === 'worker' || m.role === 'helper') && wokenByBoard.has(m.memberId),
    );
    const hasQueuedVerifier = state.allMembers.some(
      (m) => m.role === 'verifier' && wokenByBoard.has(m.memberId),
    );
    await resumeAutonomousSwarmFromState({
      state,
      initialQueuedWorkers: queuedWorkers,
      runPeerLoopFirst: queuedWorkers.length > 0 || hasQueuedVerifier,
      planSummary: latestCoordMsg,
    });
  } finally {
    observation.abort();
    await observing;
  }
}

export interface ExecuteStudioSwarmResumeOptions {
  readonly rawSwarmRunId: string | undefined;
  readonly client: GatewayClient;
  readonly scope: ForgeWorkspaceScope | null | undefined;
  readonly workspaceHostPath: string | null | undefined;
  readonly approvalMode: ComposerApprovalMode | undefined;
  readonly excludedModelIds: readonly string[] | undefined;
  readonly replaceController: (controller: AbortController | null) => void;
  readonly setIsSubmitting: (busy: boolean) => void;
  readonly clearPausedRunId: (runId: string) => void;
  readonly onRefreshRun: (runId: string) => void;
  readonly onFocusMemberSnapshot: (memberId: string, snapshotId: SnapshotId) => void;
  readonly onOpenSnapshotStream: (
    snapshotId: SnapshotId,
    filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>,
  ) => void;
  readonly onError: (message: string) => void;
}

export async function executeStudioSwarmResume(
  options: ExecuteStudioSwarmResumeOptions,
): Promise<void> {
  const parsedRunId = tryParseSwarmRunId(options.rawSwarmRunId);
  if (parsedRunId === null || options.scope === null || options.scope === undefined) {
    options.onError(i18n.t('swarm.resume.scopeMissing'));
    return;
  }
  const controller = new AbortController();
  options.replaceController(controller);
  options.setIsSubmitting(true);
  options.clearPausedRunId(parsedRunId);

  const liveSync = createSwarmRunLiveSyncController({
    mode: 'swarm',
    expectedDagMemberCount: 1,
    refreshRun: options.onRefreshRun,
    onAutoFocusSwarmMember: options.onFocusMemberSnapshot,
  });

  try {
    await resumeComposerSwarmRun({
      client: options.client,
      scope: options.scope,
      swarmRunId: parsedRunId,
      approvalMode: options.approvalMode,
      excludedModelIds: options.excludedModelIds,
      workspaceHostPath: options.workspaceHostPath,
      signal: controller.signal,
      observer: {
        onCreateRequested: () => undefined,
        onRun: (run, members) => {
          liveSync.handleRun(run, members);
        },
        onSnapshot: (member, snapshotId, filter) => {
          options.onOpenSnapshotStream(snapshotId, filter);
          liveSync.handleSnapshot(member, snapshotId);
        },
        onOutcome: (member) => {
          liveSync.handleOutcome(member);
        },
      },
    });
  } catch (error: unknown) {
    if (!controller.signal.aborted) {
      options.onError(error instanceof Error ? error.message : i18n.t('swarm.resume.failed'));
    }
  } finally {
    liveSync.handleFinally(parsedRunId);
    options.replaceController(null);
    options.setIsSubmitting(false);
  }
}
