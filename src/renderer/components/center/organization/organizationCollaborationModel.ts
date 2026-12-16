import { isDagRunInProgressState } from '../../../../shared/executionContracts';
import type {
  NativeOrganizationLedger,
  NativeOrganizationTeam,
  OrganizationTeamMemberRecord,
} from '../../../api/nativeOrganizationTypes';
import type { OrganizationMissionSummary } from '../../../api/organizationMissionTypes';
import type { DagRunMember } from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam, resolveMemberName } from '../organizationLedgerUi';
import { resolveMemberPersonaSkillId } from '../personaSkillOptions';
import {
  ORCHESTRATOR_SUBTITLE,
  ORCHESTRATOR_UNIT_ID,
  attributeMemberToUnit,
  buildOrganizationUnitIndex,
  cleanRosterHandle,
  compareRunsNewestFirst,
  doesRunInvolveTeam,
  extractLatestMemberDeliverable,
  extractLatestMemberVerdict,
  isOpenTaskBundle,
  isRunRelevantToOrganization,
  isTeamMemberLeader,
  mapMemberLiveStatus,
  resolveFolderLiveStatus,
  type InspectedOrganizationRunBundle,
  type OrganizationUnitIndex,
} from './organizationActivityHelpers';
import {
  aggregateDirectedEdges,
  compareExchangesChronologically,
  extractRunCommunication,
  pushMapListItem,
  type MemberExchangeRecord,
  type RunCommunicationResult,
} from './organizationExchangeExtractor';
import {
  resolveMemberModelBadge,
  resolveProfileModelBadge,
  summarizeTeamModelMix,
} from './organizationModelBadges';
import type {
  CollaborationExchangeRecord,
  CollaborationUnitNode,
  OrganizationCollaborationGraph,
  TeamActiveMissionBrief,
  TeamActiveTaskSummary,
  TeamFolderActivityProjection,
  TeamFolderLiveStatus,
  TeamInternalFlowEdge,
  TeamInternalFlowGraph,
  TeamInternalFlowNode,
  TeamMemberLiveActivity,
} from './organizationViewContracts';

export { ORCHESTRATOR_UNIT_ID, type InspectedOrganizationRunBundle };

const MAX_RECENT_GRAPH_RUNS = 8;

export interface BuildOrganizationLiveProjectionParams {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly inspectedRuns: readonly InspectedOrganizationRunBundle[];
  readonly missionsByTeamId?: ReadonlyMap<string, readonly OrganizationMissionSummary[]> | undefined;
  readonly selectedRunId?: string | null | undefined;
}

export interface OrganizationLiveProjection {
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly collaborationGraph: OrganizationCollaborationGraph;
}

function buildTaskSummary(
  bundle: InspectedOrganizationRunBundle,
  index: OrganizationUnitIndex,
  filterTeamId?: string,
): TeamActiveTaskSummary {
  const allMembers = bundle.inspection?.members ?? [];
  const scoped =
    filterTeamId !== undefined
      ? allMembers.filter((m) => attributeMemberToUnit(m, bundle.run, index) === filterTeamId)
      : allMembers;
  const members = scoped.length > 0 ? scoped : allMembers;
  let workingMemberCount = 0;
  let completedMemberCount = 0;
  for (const member of members) {
    const status = mapMemberLiveStatus(member, bundle.run.state, bundle.inspection?.driverStatus);
    if (status === 'working' || status === 'queued') workingMemberCount += 1;
    else if (status === 'completed') completedMemberCount += 1;
  }
  return {
    dagRunId: bundle.run.dagRunId,
    title: bundle.run.title,
    runState: bundle.run.state,
    isLive: isDagRunInProgressState(bundle.run.state),
    turnsUsed: bundle.run.totalTurnsUsed,
    maxTurns: bundle.run.maxTotalTurns,
    workingMemberCount,
    completedMemberCount,
    totalParticipatingCount: members.length,
    updatedAtMs: bundle.run.updatedAtMs,
  };
}

function pickActiveMission(
  missions: readonly OrganizationMissionSummary[] | undefined,
): TeamActiveMissionBrief | null {
  if (missions === undefined || missions.length === 0) return null;
  const newest = missions
    .filter((m) => m.state === 'OPEN')
    .sort((a, b) => b.createdAtMs - a.createdAtMs)[0];
  if (newest === undefined) return null;
  return {
    missionId: newest.missionId,
    purpose: newest.purpose,
    state: newest.state,
    planState: newest.planState,
    createdAtMs: newest.createdAtMs,
  };
}

function buildActiveMemberActivity(
  entry: NativeOrganizationTeam,
  teamMember: OrganizationTeamMemberRecord,
  profiles: readonly AgentProfileView[],
  dagMember: DagRunMember,
  bundle: InspectedOrganizationRunBundle,
  comm: RunCommunicationResult,
): TeamMemberLiveActivity {
  const runtimeModel =
    dagMember.usageReceipt !== undefined && dagMember.usageReceipt !== null
      ? dagMember.usageReceipt.observedModelId
      : null;
  const rawStream = bundle.liveStreamsByMemberId?.get(dagMember.memberId);
  const verdict = extractLatestMemberVerdict(dagMember.memberId, bundle.inspection);
  return {
    participationId: teamMember.participationId,
    profileId: teamMember.profileId,
    displayName: resolveMemberName(profiles, teamMember),
    role: teamMember.role,
    personaSkillId: resolveMemberPersonaSkillId(teamMember, profiles),
    isLeader: isTeamMemberLeader(entry, teamMember),
    modelBadge: resolveMemberModelBadge(teamMember, profiles, runtimeModel),
    status: mapMemberLiveStatus(dagMember, bundle.run.state, bundle.inspection?.driverStatus),
    rosterHandle: cleanRosterHandle(dagMember.rosterName),
    turnsUsed: dagMember.turnsUsed,
    liveStreamText: rawStream !== undefined && rawStream.trim().length > 0 ? rawStream : null,
    deliverableMarkdown: extractLatestMemberDeliverable(dagMember, bundle.events),
    verdictOutcome: verdict.outcome,
    verdictRationale: verdict.rationale,
    receivedPrompts: comm.receivedByMemberId.get(dagMember.memberId) ?? [],
    outgoingExchanges: comm.outgoingByMemberId.get(dagMember.memberId) ?? [],
    updatedAtMs: Math.max(dagMember.updatedAtMs, verdict.recordedAtMs ?? 0),
  };
}

function buildIdleMemberActivity(
  entry: NativeOrganizationTeam,
  teamMember: OrganizationTeamMemberRecord,
  profiles: readonly AgentProfileView[],
): TeamMemberLiveActivity {
  return {
    participationId: teamMember.participationId,
    profileId: teamMember.profileId,
    displayName: resolveMemberName(profiles, teamMember),
    role: teamMember.role,
    personaSkillId: resolveMemberPersonaSkillId(teamMember, profiles),
    isLeader: isTeamMemberLeader(entry, teamMember),
    modelBadge: resolveMemberModelBadge(teamMember, profiles, null),
    status: 'idle',
    rosterHandle: null,
    turnsUsed: 0,
    liveStreamText: null,
    deliverableMarkdown: null,
    verdictOutcome: null,
    verdictRationale: null,
    receivedPrompts: [],
    outgoingExchanges: [],
    updatedAtMs: null,
  };
}

function compactMemberModel(member: TeamMemberLiveActivity): string {
  const { modelBadge } = member;
  if (modelBadge.modelId === null) return modelBadge.engineLabel;
  return modelBadge.shortDisplayLabel ?? modelBadge.shortModelLabel;
}

function buildMemberFlowNode(member: TeamMemberLiveActivity): TeamInternalFlowNode {
  return {
    nodeId: `member:${member.participationId}`,
    kind: 'member',
    participationId: member.participationId,
    profileId: member.profileId,
    externalTeamId: null,
    displayName: member.displayName,
    roleLabel: member.role,
    modelLabel: compactMemberModel(member),
    status: member.status,
    turnsUsed: member.turnsUsed,
    isLeader: member.isLeader,
  };
}

function ensureExternalBridgeNode(
  extMap: Map<string, TeamInternalFlowNode>,
  unitKey: string,
  unitName: string,
  externalTeamId: string | null,
  roleHint: string,
): string {
  const nodeId = `ext:${unitKey}`;
  if (!extMap.has(nodeId)) {
    extMap.set(nodeId, {
      nodeId,
      kind: 'external',
      participationId: null,
      profileId: null,
      externalTeamId,
      displayName: unitName,
      roleLabel: roleHint,
      modelLabel: '',
      status: 'completed',
      turnsUsed: 0,
      isLeader: false,
    });
  }
  return nodeId;
}

function aggregateInternalFlowEdges(
  grouped: ReadonlyMap<string, readonly MemberExchangeRecord[]>,
): readonly TeamInternalFlowEdge[] {
  const edges: TeamInternalFlowEdge[] = [];
  for (const [edgeId, list] of grouped.entries()) {
    const first = list[0];
    const latest = list.at(-1);
    if (first === undefined || latest === undefined) continue;
    const [fromNodeId = '', toNodeId = ''] = edgeId.split('->');
    edges.push({
      edgeId,
      fromNodeId,
      toNodeId,
      seq: latest.seq,
      kind: latest.kind,
      summary: latest.summary,
      count: list.length,
      inFlight: list.some((item) => item.inFlight),
      timestampMs: latest.timestampMs,
    });
  }
  return edges.sort((a, b) => (a.seq ?? 9999) - (b.seq ?? 9999) || a.timestampMs - b.timestampMs);
}

function buildTeamInternalFlow(
  teamId: string,
  members: readonly TeamMemberLiveActivity[],
  comm: RunCommunicationResult | null,
): TeamInternalFlowGraph {
  const memberNodes = members.map(buildMemberFlowNode);
  const nodeIdByProfile = new Map<string, string>();
  for (const m of members) {
    if (m.profileId !== null) nodeIdByProfile.set(m.profileId, `member:${m.participationId}`);
  }
  const incomingExt = new Map<string, TeamInternalFlowNode>();
  const outgoingExt = new Map<string, TeamInternalFlowNode>();
  const grouped = new Map<string, MemberExchangeRecord[]>();
  for (const ex of comm?.memberExchanges ?? []) {
    const fromLocal = ex.fromTeamId === teamId ? nodeIdByProfile.get(ex.fromProfileId) : undefined;
    const toLocal = ex.toTeamId === teamId ? nodeIdByProfile.get(ex.toProfileId) : undefined;
    if (fromLocal === undefined && toLocal === undefined) continue;
    const fromNodeId =
      fromLocal ??
      ensureExternalBridgeNode(incomingExt, ex.fromUnitId ?? ex.fromUnitName, ex.fromUnitName, ex.fromTeamId, ex.fromDisplayName);
    const toNodeId =
      toLocal ??
      ensureExternalBridgeNode(outgoingExt, ex.toUnitId ?? ex.toUnitName, ex.toUnitName, ex.toTeamId, ex.toDisplayName);
    if (fromNodeId !== toNodeId) pushMapListItem(grouped, `${fromNodeId}->${toNodeId}`, ex);
  }
  const nodes: TeamInternalFlowNode[] = [
    ...incomingExt.values(),
    ...memberNodes,
    ...[...outgoingExt.values()].filter((n) => !incomingExt.has(n.nodeId)),
  ];
  return { nodes, edges: aggregateInternalFlowEdges(grouped) };
}

function buildTeamFolderProjection(
  entry: NativeOrganizationTeam,
  profiles: readonly AgentProfileView[],
  index: OrganizationUnitIndex,
  orgRuns: readonly InspectedOrganizationRunBundle[],
  commByRunId: ReadonlyMap<string, RunCommunicationResult>,
  missionsByTeamId: ReadonlyMap<string, readonly OrganizationMissionSummary[]> | undefined,
  selectedRunId: string | null,
): TeamFolderActivityProjection {
  const teamId = entry.team.teamId;
  const teamRuns = orgRuns.filter((b) => doesRunInvolveTeam(b, teamId, index));
  const selected =
    selectedRunId !== null ? teamRuns.find((b) => b.run.dagRunId === selectedRunId) : undefined;
  const currentBundle =
    selected ?? teamRuns.find((b) => isOpenTaskBundle(b)) ?? teamRuns[0] ?? null;
  const comm = currentBundle !== null ? (commByRunId.get(currentBundle.run.dagRunId) ?? null) : null;
  const members = entry.members.map((teamMember) => {
    const ref =
      teamMember.profileId !== null && comm !== null
        ? comm.lookup.byProfileId.get(teamMember.profileId)
        : undefined;
    return ref !== undefined && currentBundle !== null && comm !== null
      ? buildActiveMemberActivity(entry, teamMember, profiles, ref.member, currentBundle, comm)
      : buildIdleMemberActivity(entry, teamMember, profiles);
  });
  const workingCount = members.filter((m) => m.status === 'working' || m.status === 'queued').length;
  const currentTask = currentBundle !== null ? buildTaskSummary(currentBundle, index, teamId) : null;
  const hasCompleted = members.some((m) => m.status === 'completed');
  return {
    teamId,
    teamName: entry.team.name,
    charterPurpose: entry.team.purpose,
    activeMission: pickActiveMission(missionsByTeamId?.get(teamId)),
    status: resolveFolderLiveStatus(isRetiredTeam(entry), workingCount, currentTask, hasCompleted),
    workingCount,
    modelMix: summarizeTeamModelMix(entry.members, profiles),
    currentTask,
    recentTasks: teamRuns.map((b) => buildTaskSummary(b, index, teamId)),
    members,
    internalFlow: buildTeamInternalFlow(teamId, members, comm),
  };
}

function readObservedModel(member: DagRunMember): string | null {
  return member.usageReceipt !== undefined && member.usageReceipt !== null
    ? member.usageReceipt.observedModelId
    : null;
}

function findOrchestratorMember(
  bundle: InspectedOrganizationRunBundle,
  commByRunId: ReadonlyMap<string, RunCommunicationResult>,
): DagRunMember | null {
  const comm = commByRunId.get(bundle.run.dagRunId);
  if (comm === undefined) return null;
  const orchRef = comm.lookup.all.find((r) => r.unitId === ORCHESTRATOR_UNIT_ID);
  return orchRef !== undefined ? orchRef.member : null;
}

function isActivelyRunningStatus(
  runState: InspectedOrganizationRunBundle['run']['state'],
  status: TeamMemberLiveActivity['status'],
): boolean {
  return isDagRunInProgressState(runState) && (status === 'working' || status === 'queued');
}

function inspectOrchestratorState(
  graphBundles: readonly InspectedOrganizationRunBundle[],
  commByRunId: ReadonlyMap<string, RunCommunicationResult>,
): { readonly runtimeModel: string | null; readonly workingCount: number; readonly status: TeamFolderLiveStatus } {
  let runtimeModel: string | null = null;
  let workingCount = 0;
  let hasCompleted = false;
  for (const bundle of graphBundles) {
    const member = findOrchestratorMember(bundle, commByRunId);
    if (member === null) continue;
    if (runtimeModel === null) runtimeModel = readObservedModel(member);
    const status = mapMemberLiveStatus(member, bundle.run.state, bundle.inspection?.driverStatus);
    if (isActivelyRunningStatus(bundle.run.state, status)) workingCount = 1;
    else if (status === 'completed') hasCompleted = true;
  }
  const status: TeamFolderLiveStatus = workingCount > 0 ? 'working' : hasCompleted ? 'completed' : 'idle';
  return { runtimeModel, workingCount, status };
}

function buildTeamUnitNode(
  entry: NativeOrganizationTeam,
  proj: TeamFolderActivityProjection | undefined,
): CollaborationUnitNode {
  const mix = proj !== undefined ? proj.modelMix : [];
  const status = proj !== undefined ? proj.status : isRetiredTeam(entry) ? 'retired' : 'idle';
  return {
    unitId: entry.team.teamId,
    kind: 'team',
    teamId: entry.team.teamId,
    displayName: entry.team.name,
    subtitle: entry.team.purpose,
    modelLabel: mix.length > 0 ? mix.map((chip) => chip.label).join(' · ') : '—',
    status,
    workingCount: proj !== undefined ? proj.workingCount : 0,
    memberCount: entry.members.length,
  };
}

function buildCollaborationUnits(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
  index: OrganizationUnitIndex,
  teamsById: ReadonlyMap<string, TeamFolderActivityProjection>,
  graphBundles: readonly InspectedOrganizationRunBundle[],
  commByRunId: ReadonlyMap<string, RunCommunicationResult>,
  exchanges: readonly CollaborationExchangeRecord[],
): readonly CollaborationUnitNode[] {
  const exchangedUnits = new Set<string>();
  for (const ex of exchanges) {
    exchangedUnits.add(ex.fromUnitId);
    exchangedUnits.add(ex.toUnitId);
  }
  const orch = inspectOrchestratorState(graphBundles, commByRunId);
  const orchBadge = resolveProfileModelBadge(
    profiles.find((p) => p.profileId === index.orchestratorProfileId),
    orch.runtimeModel,
  );
  const units: CollaborationUnitNode[] = [
    {
      unitId: ORCHESTRATOR_UNIT_ID,
      kind: 'orchestrator',
      teamId: null,
      displayName: index.orchestratorDisplayName,
      subtitle: ORCHESTRATOR_SUBTITLE,
      modelLabel: orchBadge.shortDisplayLabel ?? orchBadge.compactLabel,
      status: orch.status,
      workingCount: orch.workingCount,
      memberCount: 1,
    },
  ];
  for (const entry of ledger.teams) {
    if (isRetiredTeam(entry) && !exchangedUnits.has(entry.team.teamId)) continue;
    units.push(buildTeamUnitNode(entry, teamsById.get(entry.team.teamId)));
  }
  return units;
}

export function createEmptyOrganizationLiveProjection(
  selectedRunId: string | null = null,
): OrganizationLiveProjection {
  return {
    teamsById: new Map(),
    collaborationGraph: { units: [], edges: [], exchanges: [], availableRuns: [], selectedRunId },
  };
}

export function buildOrganizationLiveProjection(
  params: BuildOrganizationLiveProjectionParams,
): OrganizationLiveProjection {
  const { ledger, profiles, inspectedRuns, missionsByTeamId } = params;
  const selectedRunId = params.selectedRunId ?? null;
  const index = buildOrganizationUnitIndex(ledger, profiles);
  const allOrgRuns = inspectedRuns
    .filter((b) => isRunRelevantToOrganization(b, index))
    .sort(compareRunsNewestFirst);
  const nonAbortedRuns = allOrgRuns.filter((b) => b.run.state !== 'ABORTED');
  const orgRuns =
    selectedRunId !== null && allOrgRuns.some((b) => b.run.dagRunId === selectedRunId)
      ? allOrgRuns
      : nonAbortedRuns.length > 0
        ? nonAbortedRuns
        : allOrgRuns;
  const commByRunId = new Map<string, RunCommunicationResult>();
  for (const bundle of orgRuns) {
    commByRunId.set(bundle.run.dagRunId, extractRunCommunication(bundle, index, profiles));
  }
  const teamsById = new Map<string, TeamFolderActivityProjection>();
  for (const entry of ledger.teams) {
    teamsById.set(
      entry.team.teamId,
      buildTeamFolderProjection(entry, profiles, index, orgRuns, commByRunId, missionsByTeamId, selectedRunId),
    );
  }
  const availableBundles = orgRuns.slice(0, MAX_RECENT_GRAPH_RUNS);
  const graphBundles =
    selectedRunId !== null ? orgRuns.filter((b) => b.run.dagRunId === selectedRunId) : availableBundles;
  const exchanges = graphBundles
    .flatMap((b) => commByRunId.get(b.run.dagRunId)?.crossUnitExchanges ?? [])
    .sort(compareExchangesChronologically);
  return {
    teamsById,
    collaborationGraph: {
      units: buildCollaborationUnits(ledger, profiles, index, teamsById, graphBundles, commByRunId, exchanges),
      edges: aggregateDirectedEdges(exchanges),
      exchanges,
      availableRuns: availableBundles.map((b) => buildTaskSummary(b, index)),
      selectedRunId,
    },
  };
}
