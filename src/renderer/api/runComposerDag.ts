import {
  ExecutionRuntimePolicy,
  resolveConsoleLaunchExecutionContract,
  type ExecutionPlanKind,
  type StaffingPolicyKind,
} from '../../shared/executionContracts';
import {
  createRequestId,
  parseGoalId,
  parseNodeId,
  parseSha256Hex,
  parseSnapshotId,
  type DagRevision,
  type GoalId,
  type NodeId,
  type Sha256Hex,
  type WorkspaceId,
} from '../../shared/ids';
import { isExcludedBenchmarkModelId } from '../config/modelCatalog';
import { i18n } from '../i18n';
import type { GatewayClient } from './gatewayClient';
import { GatewayHttpError } from './gatewayErrors';
import {
  buildAcceptanceLaunchFields,
  type AcceptanceLaunchFields,
} from './dagRunAcceptanceCriteria';
import { refreshLaunchScopeOnce } from './dagRunScopeRecovery';
import {
  mapWireMemberToComposerMember,
  watchDagRunUntilSettled,
  type ComposerDagRunMember,
  type ComposerDagRunObserver,
} from './dagRunObserver';
import type {
  CliEngine,
  ComposerAgentSlotSpec,
  ComposerApprovalMode,
  ComposerSlotRole,
  ConsoleLaunchAgentSlotInput,
  ConsoleLaunchAuthorityInput,
  ConsoleLaunchDagRunRequest,
  ConsoleLaunchDagRunResponse,
  ConsoleLaunchDagTargetInput,
  ConsoleLaunchRegisteredScopeInput,
  DagRunExecutionPermissions,
  DagRunLaunchAcceptance,
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
} from './types';

export type {
  ComposerAgentSlotSpec,
  ComposerApprovalMode,
  ComposerDagRunMember,
  ComposerDagRunObserver,
  ComposerSlotRole,
};

export interface ComposerDagAuthority {
  readonly writerLeaseId: string;
  readonly expectedLeaseRevision: string;
  readonly participantId: string;
}

export interface ComposerDagTarget {
  readonly goalId: string;
  readonly nodeId: string;
  readonly declaredWriteManifestBlake3Hex: string;
}

export interface ResolvedComposerDagTarget {
  readonly goalId: GoalId;
  readonly nodeId: NodeId;
  readonly dagRevision: DagRevision;
  readonly declaredWriteManifestBlake3Hex: Sha256Hex;
}

export interface ComposerDagParams {
  readonly client: GatewayClient;
  readonly scope: ForgeWorkspaceScope;
  readonly registeredScope?: RegisteredWorkspaceScope | null | undefined;
  readonly authority?: ComposerDagAuthority | undefined;
  readonly dagTarget?: ComposerDagTarget | null | undefined;
  readonly title?: string | undefined;
  readonly count: number;
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
  readonly prompt: string;
  readonly observer: ComposerDagRunObserver;
  readonly signal: AbortSignal;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly workspaceHostPath?: string | null | undefined;
  readonly executionPlan?: ExecutionPlanKind | undefined;
  readonly staffingPolicy?: StaffingPolicyKind | undefined;
  readonly stagedDagWaves?: boolean | undefined;
  readonly startFromWaveIndex?: number | undefined;
  readonly priorWaveContext?: string | undefined;
  readonly reusedRosterNames?: ReadonlySet<string> | undefined;
  readonly reusedOutputsByRosterName?: ReadonlyMap<string, string> | undefined;
  readonly autonomousCoordinator?: boolean | undefined;
  readonly teamId?: string | null | undefined;
  readonly organizationId?: string | null | undefined;
  readonly launchAcceptance?: DagRunLaunchAcceptance | undefined;
  readonly pollIntervalMs?: number | undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

export function isComposerModelExcluded(
  modelId: string,
  excludedModelIds: readonly string[] | undefined,
): boolean {
  return isExcludedBenchmarkModelId(modelId, excludedModelIds);
}

export function mapApprovalModeToWire(
  approvalMode?: ComposerApprovalMode,
): 'read-only' | 'workspace-write' | 'full-access' | undefined {
  if (approvalMode === 'full_access') {
    return 'full-access';
  }
  if (approvalMode === 'approve_for_me') {
    return 'workspace-write';
  }
  if (approvalMode === 'ask_for_approval') {
    return 'read-only';
  }
  return undefined;
}

export function resolveDagRunExecutionPermissions(
  approvalMode?: ComposerApprovalMode,
): DagRunExecutionPermissions {
  if (approvalMode === 'full_access') {
    return { allowWorkspaceWrite: true, allowLocalShell: true, allowNetwork: true };
  }
  if (approvalMode === 'ask_for_approval') {
    return { allowWorkspaceWrite: false, allowLocalShell: false, allowNetwork: false };
  }
  return { allowWorkspaceWrite: true, allowLocalShell: true, allowNetwork: false };
}

export function resolveDefaultWorktreePath(
  workspaceHostPath: string | null | undefined,
  scope: ForgeWorkspaceScope,
): string {
  const host = workspaceHostPath?.trim() ?? '';
  if (host.length > 0) {
    return host;
  }
  const relative = scope.locator.relative_root.trim();
  return relative.length > 0 ? relative : '.';
}

/**
 * Resolves an explicit Composer DAG target fail-closed against Forge's current DAG.
 * Never fabricates a manifest digest and never swallows RPC or validation errors.
 */
export async function resolveComposerDagTarget(
  client: GatewayClient,
  scope: ForgeWorkspaceScope,
  target?: ComposerDagTarget | null,
  signal?: AbortSignal,
): Promise<ResolvedComposerDagTarget | null> {
  const rawGoalId = target?.goalId.trim() ?? '';
  const rawNodeId = target?.nodeId.trim() ?? '';
  const rawManifestHex = target?.declaredWriteManifestBlake3Hex.trim() ?? '';

  if (rawGoalId.length === 0) {
    return null;
  }

  const goalId = parseGoalId(rawGoalId);
  if (rawManifestHex.length === 0) {
    throw new Error(i18n.t('dag.run.invalidManifestDigest'));
  }
  const declaredWriteManifestBlake3Hex = parseSha256Hex(rawManifestHex);
  if (/^0+$/.test(declaredWriteManifestBlake3Hex)) {
    throw new Error(i18n.t('dag.run.invalidManifestDigest'));
  }

  const dag = await client.readCurrentDag(scope, goalId, signal);
  if (!dag.found || dag.goal_id !== goalId) {
    throw new Error(i18n.t('dag.run.selectActiveNode'));
  }
  const activeNode =
    rawNodeId.length > 0
      ? dag.nodes.find((node) => node.node_id === parseNodeId(rawNodeId) && node.lifecycle === 'active')
      : dag.nodes.find((node) => node.lifecycle === 'active');
  if (activeNode === undefined) {
    throw new Error(i18n.t('dag.run.selectActiveNode'));
  }

  return {
    goalId,
    nodeId: activeNode.node_id,
    dagRevision: dag.dag_revision,
    declaredWriteManifestBlake3Hex,
  };
}

function requireUuid(value: string, label: string): string {
  const id = value.trim().toLowerCase();
  if (!UUID.test(id) || id === NIL_UUID) {
    throw new Error(i18n.t('dag.run.requireUuid', { label }));
  }
  return id;
}

function validateExplicitAuthority(
  authority: ComposerDagAuthority | undefined,
): ConsoleLaunchAuthorityInput | undefined {
  const rawLeaseId = authority?.writerLeaseId.trim() ?? '';
  if (rawLeaseId.length === 0) {
    return undefined;
  }
  const writerLeaseId = requireUuid(rawLeaseId, 'Forge Writer Lease');
  const participantId = requireUuid(
    authority?.participantId ?? '',
    i18n.t('dag.run.workspaceParticipant'),
  );
  const expectedLeaseRevision = Number((authority?.expectedLeaseRevision ?? '').trim());
  if (!Number.isSafeInteger(expectedLeaseRevision) || expectedLeaseRevision < 1) {
    throw new Error(i18n.t('dag.run.leaseRevision'));
  }
  return { writerLeaseId, expectedLeaseRevision, participantId };
}

function toConsoleRegisteredScopeInput(
  registeredScope: RegisteredWorkspaceScope | null | undefined,
): ConsoleLaunchRegisteredScopeInput | undefined {
  if (registeredScope === null || registeredScope === undefined) {
    return undefined;
  }
  return {
    workspaceId: registeredScope.workspaceId,
    revision: registeredScope.revision,
    locationId: registeredScope.locationId,
    locationRevision: registeredScope.locationRevision,
    workspaceRevision: registeredScope.workspaceRevision,
    locator: registeredScope.locator,
    active: registeredScope.active,
  };
}

function toConsoleDagTargetInput(
  dagTarget: ComposerDagTarget | null | undefined,
): ConsoleLaunchDagTargetInput | undefined {
  const goalId = dagTarget?.goalId.trim() ?? '';
  if (goalId.length === 0) {
    return undefined;
  }
  const nodeId = dagTarget?.nodeId.trim() ?? '';
  const manifestHex = dagTarget?.declaredWriteManifestBlake3Hex.trim() ?? '';
  return {
    goalId,
    nodeId: nodeId.length > 0 ? nodeId : null,
    declaredWriteManifestBlake3Hex: manifestHex.length > 0 ? manifestHex : null,
  };
}

function prepareLaunchSlots(params: {
  readonly count: number;
  readonly agentSlots: readonly ComposerAgentSlotSpec[] | undefined;
  readonly autonomousCoordinator: boolean;
  readonly approvalMode: ComposerApprovalMode | undefined;
}): {
  readonly launchSlots: readonly ConsoleLaunchAgentSlotInput[] | undefined;
  readonly objectiveByRosterName: ReadonlyMap<string, string>;
} {
  const { count, agentSlots, autonomousCoordinator, approvalMode } = params;
  const objectiveByRosterName = new Map<string, string>();
  const hasSlots = agentSlots !== undefined && agentSlots.length > 0;

  if (count < 1 && !hasSlots) {
    throw new Error(i18n.t('dag.run.noAgents'));
  }
  const effectiveCount = !autonomousCoordinator && hasSlots ? agentSlots.length : count;
  if (effectiveCount < 1) {
    throw new Error(i18n.t('dag.run.noAgents'));
  }
  if (
    effectiveCount > ExecutionRuntimePolicy.MAX_LAUNCH_AGENTS ||
    (hasSlots && agentSlots.length > ExecutionRuntimePolicy.MAX_LAUNCH_AGENTS)
  ) {
    throw new Error(
      i18n.t('dag.run.maxAgents', { max: ExecutionRuntimePolicy.MAX_LAUNCH_AGENTS }),
    );
  }
  const isWriteCapable = approvalMode !== 'ask_for_approval';
  if (
    autonomousCoordinator &&
    !hasSlots &&
    isWriteCapable &&
    effectiveCount > 1 &&
    effectiveCount < ExecutionRuntimePolicy.MIN_AUTONOMOUS_WRITE_QUORUM_ROSTER
  ) {
    throw new Error(i18n.t('dag.run.insufficientRosterForQuorum'));
  }

  if (!hasSlots) {
    return { launchSlots: undefined, objectiveByRosterName };
  }

  const launchSlots: ConsoleLaunchAgentSlotInput[] = agentSlots.map((slot) => {
    const trimmedRoster = slot.rosterName.trim();
    const trimmedObjective = slot.objective?.trim() ?? '';
    if (trimmedObjective.length > 0 && trimmedRoster.length > 0) {
      objectiveByRosterName.set(trimmedRoster.toLowerCase(), trimmedObjective);
    }
    const cleanedWriteFiles = (slot.writeFiles ?? [])
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    return {
      role: slot.role,
      rosterName: trimmedRoster.length > 0 ? trimmedRoster : null,
      provider: slot.provider,
      modelId: slot.modelId.trim(),
      effect: slot.effect.trim(),
      objective: trimmedObjective.length > 0 ? trimmedObjective : null,
      allowSubagents: slot.allowSubagents === true,
      writeFiles: cleanedWriteFiles.length > 0 ? cleanedWriteFiles : null,
    };
  });

  return { launchSlots, objectiveByRosterName };
}

const LOCALIZED_DAG_RUN_CONTRACT_ERRORS: ReadonlyMap<string, () => string> = new Map([
  ['SCOPE_STALE', () => i18n.t('dag.run.refreshScope')],
  ['INVALID_MANIFEST_DIGEST', () => i18n.t('dag.run.invalidManifestDigest')],
  ['DAG_NODE_NOT_ACTIVE', () => i18n.t('dag.run.selectActiveNode')],
  ['INSUFFICIENT_ROSTER_FOR_QUORUM', () => i18n.t('dag.run.insufficientRosterForQuorum')],
  ['FORGE_ANCHOR_REQUIRED_FOR_WRITE', () => i18n.t('dag.run.forgeAnchorRequiredForWrite')],
  ['MISSING_EXECUTION_PREFERENCE', () => i18n.t('dag.run.missingExecutionPreference')],
]);

export function mapDagRunContractError(error: unknown): never {
  if (error instanceof GatewayHttpError) {
    const resolveLocalized = LOCALIZED_DAG_RUN_CONTRACT_ERRORS.get(error.code);
    if (resolveLocalized !== undefined) {
      throw new GatewayHttpError(error.status, error.code, resolveLocalized(), error.retryable);
    }
    if (
      error.code === 'LEASE_REQUIRED' ||
      error.code === 'LEASE_CONFLICT' ||
      error.code === 'CLI_PROVIDER_NOT_READY'
    ) {
      const msg =
        error.message.trim().length > 0
          ? error.message
          : error.code === 'LEASE_REQUIRED'
            ? i18n.t('dag.run.leaseRequired')
            : error.code;
      throw new GatewayHttpError(error.status, error.code, msg, error.retryable);
    }
  }
  throw error;
}

function applyReusedMemberOutputs(
  members: readonly ComposerDagRunMember[],
  reusedRosterNames: ReadonlySet<string> | undefined,
  reusedOutputsByRosterName: ReadonlyMap<string, string> | undefined,
  observer: ComposerDagRunObserver,
): ReadonlySet<string> {
  const reusedMemberIds = new Set<string>();
  if (reusedRosterNames === undefined && reusedOutputsByRosterName === undefined) {
    return reusedMemberIds;
  }
  const normalizedReused = new Set(
    [...(reusedRosterNames ?? [])].map((name) => name.trim().replace(/^@+/, '').toLowerCase()),
  );
  for (const member of members) {
    const key = member.rosterName.trim().replace(/^@+/, '').toLowerCase();
    const preservedText = reusedOutputsByRosterName?.get(key);
    const hasPreserved = preservedText !== undefined && preservedText.trim().length > 0;
    if (!hasPreserved && !normalizedReused.has(key)) {
      continue;
    }
    if (hasPreserved) {
      observer.onReusedSnapshot?.(
        member,
        parseSnapshotId(globalThis.crypto.randomUUID()),
        preservedText,
      );
    }
    observer.onOutcome(member, 'DONE', i18n.t('dag.run.reusedVerified'));
    reusedMemberIds.add(member.memberId);
  }
  return reusedMemberIds;
}

function normalizeNonEmptyStrings(values: Iterable<string> | undefined): readonly string[] {
  if (values === undefined) {
    return [];
  }
  const out: string[] = [];
  for (const item of values) {
    const trimmed = item.trim();
    if (trimmed.length > 0) {
      out.push(trimmed);
    }
  }
  return out;
}

function buildConsoleLaunchWaveFields(params: {
  readonly workspaceHostPath: string | null | undefined;
  readonly startFromWaveIndex: number | undefined;
  readonly priorWaveContext: string | undefined;
  readonly reusedRosterNames: ReadonlySet<string> | undefined;
}): Pick<
  ConsoleLaunchDagRunRequest,
  'workspaceHostPath' | 'startFromWaveIndex' | 'priorWaveContext' | 'reusedRosterNames'
> {
  const trimmedHostPath = params.workspaceHostPath?.trim() ?? '';
  const trimmedPrior = params.priorWaveContext?.trim() ?? '';
  const reusedNames = normalizeNonEmptyStrings(params.reusedRosterNames);
  return {
    ...(trimmedHostPath.length > 0 ? { workspaceHostPath: trimmedHostPath } : {}),
    ...(params.startFromWaveIndex !== undefined
      ? { startFromWaveIndex: params.startFromWaveIndex }
      : {}),
    ...(trimmedPrior.length > 0 ? { priorWaveContext: trimmedPrior } : {}),
    ...(reusedNames.length > 0 ? { reusedRosterNames: reusedNames } : {}),
  };
}

interface BaseConsoleLaunchPayloadInput {
  readonly prompt: string;
  readonly title: string | undefined;
  readonly dagTarget: ConsoleLaunchDagTargetInput | undefined;
  readonly count: number;
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
  readonly executionPlan: ExecutionPlanKind;
  readonly staffingPolicy: StaffingPolicyKind;
  readonly stagedDagWaves: boolean;
  readonly autonomousCoordinator: boolean;
  readonly approvalMode: ComposerApprovalMode | undefined;
  readonly launchSlots: readonly ConsoleLaunchAgentSlotInput[] | undefined;
  readonly excludedModelIds: readonly string[] | undefined;
  readonly workspaceHostPath: string | null | undefined;
  readonly startFromWaveIndex: number | undefined;
  readonly priorWaveContext: string | undefined;
  readonly reusedRosterNames: ReadonlySet<string> | undefined;
  readonly teamId?: string | null | undefined;
  readonly organizationId?: string | null | undefined;
  readonly acceptanceFields: AcceptanceLaunchFields;
}

function buildConsoleLaunchPayload(
  params: BaseConsoleLaunchPayloadInput & {
    readonly scope: ForgeWorkspaceScope;
    readonly registeredScope: ConsoleLaunchRegisteredScopeInput | undefined;
    readonly authority: ConsoleLaunchAuthorityInput | undefined;
  },
): ConsoleLaunchDagRunRequest {
  const trimmedTitle = params.title?.trim() ?? '';
  const trimmedTeamId = params.teamId?.trim() ?? '';
  const trimmedOrganizationId = trimmedTeamId.length > 0 ? (params.organizationId?.trim() ?? '') : '';
  const normalizedExcluded = normalizeNonEmptyStrings(params.excludedModelIds);

  return {
    requestId: createRequestId(),
    prompt: params.prompt,
    scope: params.scope,
    count: params.count,
    provider: params.provider,
    modelId: params.modelId,
    effect: params.effect,
    ...(trimmedTitle.length > 0 ? { title: trimmedTitle } : {}),
    ...(trimmedTeamId.length > 0 ? { teamId: trimmedTeamId } : {}),
    ...(trimmedOrganizationId.length > 0 ? { organizationId: trimmedOrganizationId } : {}),
    ...(params.registeredScope !== undefined ? { registeredScope: params.registeredScope } : {}),
    ...(params.authority !== undefined ? { authority: params.authority } : {}),
    ...(params.dagTarget !== undefined ? { dagTarget: params.dagTarget } : {}),
    executionPlan: params.executionPlan,
    staffingPolicy: params.staffingPolicy,
    stagedDagWaves: params.stagedDagWaves,
    autonomousCoordinator: params.autonomousCoordinator,
    ...(params.approvalMode !== undefined ? { approvalMode: params.approvalMode } : {}),
    ...(params.launchSlots !== undefined ? { agentSlots: params.launchSlots } : {}),
    ...(normalizedExcluded.length > 0 ? { excludedModelIds: normalizedExcluded } : {}),
    ...buildConsoleLaunchWaveFields(params),
    ...params.acceptanceFields,
  };
}

async function launchConsoleDagRunWithScopeRetry(params: {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId;
  readonly scope: ForgeWorkspaceScope;
  readonly registeredScope: RegisteredWorkspaceScope | null | undefined;
  readonly validatedAuthority: ConsoleLaunchAuthorityInput | undefined;
  readonly baseLaunchInput: BaseConsoleLaunchPayloadInput;
  readonly signal: AbortSignal;
}): Promise<{
  readonly effectiveWorkspaceId: WorkspaceId;
  readonly launched: ConsoleLaunchDagRunResponse;
}> {
  const bffPayload = buildConsoleLaunchPayload({
    ...params.baseLaunchInput,
    scope: params.scope,
    registeredScope: toConsoleRegisteredScopeInput(params.registeredScope),
    authority: params.validatedAuthority,
  });

  try {
    const launched = await params.client.launchConsoleDagRun(
      params.workspaceId,
      bffPayload,
      params.signal,
    );
    return { effectiveWorkspaceId: params.workspaceId, launched };
  } catch (error: unknown) {
    if (
      error instanceof GatewayHttpError &&
      error.code === 'SCOPE_STALE' &&
      params.validatedAuthority === undefined
    ) {
      const refreshed = await refreshLaunchScopeOnce({
        client: params.client,
        workspaceId: params.workspaceId,
        workspaceHostPath: params.baseLaunchInput.workspaceHostPath,
        signal: params.signal,
      });
      if (refreshed !== null) {
        const retriedPayload = buildConsoleLaunchPayload({
          ...params.baseLaunchInput,
          scope: refreshed.scope,
          registeredScope: refreshed.registeredScope,
          authority: undefined,
        });
        try {
          const launched = await params.client.launchConsoleDagRun(
            refreshed.workspaceId,
            retriedPayload,
            params.signal,
          );
          return { effectiveWorkspaceId: refreshed.workspaceId, launched };
        } catch (retryError: unknown) {
          mapDagRunContractError(retryError);
        }
      }
    }
    mapDagRunContractError(error);
  }
}

/**
 * Thin DAG-run launcher: validates basic inputs, calls the Console BFF launch endpoint once
 * (`POST /diagnostics/console/workspaces/{workspaceId}/dag-runs/launch`), and passively observes
 * live progress until settlement.
 */
export async function runComposerDag(params: ComposerDagParams): Promise<void> {
  const {
    client,
    scope,
    authority,
    dagTarget,
    title,
    signal,
    observer,
    provider,
    modelId,
    effect,
    count,
    agentSlots,
    excludedModelIds,
    approvalMode,
    workspaceHostPath,
    executionPlan: explicitExecutionPlan,
    staffingPolicy: explicitStaffingPolicy,
    stagedDagWaves = true,
    startFromWaveIndex,
    priorWaveContext,
    reusedRosterNames,
    reusedOutputsByRosterName,
    autonomousCoordinator = false,
    teamId,
    organizationId,
    launchAcceptance,
    pollIntervalMs,
  } = params;
  const workspaceId = scope.workspace_id;
  const { executionPlan, staffingPolicy } = resolveConsoleLaunchExecutionContract({
    executionPlan: explicitExecutionPlan,
    staffingPolicy: explicitStaffingPolicy,
    autonomousCoordinator,
  });

  const validatedAuthority = validateExplicitAuthority(authority);
  const { launchSlots, objectiveByRosterName } = prepareLaunchSlots({
    count,
    agentSlots,
    autonomousCoordinator,
    approvalMode,
  });
  const acceptanceFields = buildAcceptanceLaunchFields(launchAcceptance);

  const baseLaunchInput: BaseConsoleLaunchPayloadInput = {
    prompt: params.prompt,
    title,
    dagTarget: toConsoleDagTargetInput(dagTarget),
    count,
    provider,
    modelId,
    effect,
    executionPlan,
    staffingPolicy,
    stagedDagWaves,
    autonomousCoordinator,
    approvalMode,
    launchSlots,
    excludedModelIds,
    workspaceHostPath,
    startFromWaveIndex,
    priorWaveContext,
    reusedRosterNames,
    teamId,
    organizationId,
    acceptanceFields,
  };

  observer.onCreateRequested();
  const { effectiveWorkspaceId, launched } = await launchConsoleDagRunWithScopeRetry({
    client,
    workspaceId,
    scope,
    registeredScope: params.registeredScope,
    validatedAuthority,
    baseLaunchInput,
    signal,
  });
  await observer.onRunCreated?.(launched.run);

  const initialComposerMembers = launched.members.map((member) =>
    mapWireMemberToComposerMember(member, objectiveByRosterName),
  );
  observer.onRun(launched.run, initialComposerMembers);
  const reusedMemberIds = applyReusedMemberOutputs(
    initialComposerMembers,
    reusedRosterNames,
    reusedOutputsByRosterName,
    observer,
  );

  await watchDagRunUntilSettled({
    client,
    workspaceId: effectiveWorkspaceId,
    initialRun: launched.run,
    initialMembers: launched.members,
    initialComposerMembers,
    initialDriverStatus: launched.driverStatus,
    objectiveByRosterName,
    reusedMemberIds,
    observer,
    signal,
    pollIntervalMs,
  });
}
