import { isDagRunInProgressState } from '../../../../shared/executionContracts';
import type { NativeOrganizationLedger, NativeOrganizationTeam, OrganizationTeamMemberRecord } from '../../../api/nativeOrganizationTypes';
import type {
  DagRun, DagRunDriverStatus, DagRunEvent, DagRunInspection, DagRunMember,
  DagRunMemberState, DagRunRoleKind, DagRunState, DagRunVerdictOutcome, EdgeDispatchedPromptReceipt,
} from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam, resolveMemberName, resolveProfileName } from '../organizationLedgerUi';
import type {
  CollaborationExchangeKind, TeamActiveTaskSummary, TeamFolderLiveStatus, TeamMemberLiveActivityStatus,
} from './organizationViewContracts';

export const ORCHESTRATOR_UNIT_ID = 'orchestrator';
export const ORCHESTRATOR_UNIT_NAME = 'Team-Orchestrator';
export const ORCHESTRATOR_SUBTITLE = 'CEO · Team-Orchestrator';

const SYSTEM_PSEUDO_HANDLES = new Set(['', 'system', 'runner', 'owner', 'user']);
const REJECTION_MARKER_RE = /\[(?:changes_requested|rejected)\]/i;
const ACCEPTED_MARKER_RE = /\[(?:accepted|approved)\]/i;
export const REPLAN_MARKER_RE = /\breplan\s*#\d+/i;
const BLOCKED_DELIVERABLE_RE =
  /^(?:[#>*_\s`-]*status\s*:\s*blocked\b|[#>*_\s`-]*i\s+haven['’]t\s+made\s+any\s+changes\b)/i;
const SUBSTANTIVE_DELIVERABLE_MIN_CHARS = 80;
const REVIEW_REQUEST_RE =
  /(?:검증\s*(?:요청|부탁)|심사\s*(?:요청|부탁)|검토\s*(?:요청|부탁)|리뷰\s*(?:요청|부탁)|재검토|승인\s*(?:요청|부탁)|please\s+(?:review|verify|audit)|review\s+request|verification\s+request|audit\s+request|request(?:ing)?\s+(?:review|verification|audit)|\[review_request\])/i;
const LEADING_MENTIONS_RE = /^(?:\s*@[a-z0-9][a-z0-9_-]*(?:[,:\s]+|$))+/i;
const CLI_ENVELOPE_PREFIX_RE =
  /^(?:DAG-run event delta[^\n]*\n+|##\s+Exclusive Slice Assignment[^\n]*\n+|\[#\d+\s+@[^\]]+\]\s*)+/i;
const CLI_INJECTED_TAIL_RE =
  /\n(?:\[(?:임무 페르소나 헌장|Mission Persona|User Request Context)\b|##\s+(?:Coordinator Multi-Round Coordination|DAG-Run Workspace Authority|Node Subagent Policy|Turn Output Contract|Exclusive Slice Assignment)\b)[\s\S]*$/i;

const DIRECT_MEMBER_STATUS: Readonly<Partial<Record<DagRunMemberState, TeamMemberLiveActivityStatus>>> = {
  WORKING: 'working',
  KILLED: 'failed',
  SUSPENDED_QUOTA: 'failed',
  STOPPED: 'completed',
};

export interface InspectedOrganizationRunBundle {
  readonly run: DagRun;
  readonly inspection: DagRunInspection | null;
  readonly events: readonly DagRunEvent[];
  readonly promptReceipts: readonly EdgeDispatchedPromptReceipt[];
  readonly liveStreamsByMemberId?: ReadonlyMap<string, string> | undefined;
}

export interface OrganizationUnitIndex {
  readonly organizationId: string;
  readonly orchestratorProfileId: string;
  readonly orchestratorDisplayName: string;
  readonly teamById: ReadonlyMap<string, NativeOrganizationTeam>;
  readonly teamByProfileId: ReadonlyMap<string, NativeOrganizationTeam>;
}

export interface RunMemberRef {
  readonly member: DagRunMember;
  readonly unitId: string | null;
  readonly unitName: string | null;
  readonly displayName: string;
  readonly teamId: string | null;
  readonly profileId: string;
  readonly rosterHandle: string;
  readonly isLeader: boolean;
}

export interface RunMemberLookup {
  readonly byMemberId: ReadonlyMap<string, RunMemberRef>;
  readonly byHandle: ReadonlyMap<string, RunMemberRef>;
  readonly byProfileId: ReadonlyMap<string, RunMemberRef>;
  readonly all: readonly RunMemberRef[];
}

export function normalizeHandle(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@/, '');
}

export function cleanRosterHandle(raw: string): string {
  return raw.trim().replace(/^@/, '');
}

export function isSystemActorName(raw: string): boolean {
  return SYSTEM_PSEUDO_HANDLES.has(normalizeHandle(raw));
}

export function parseMentionsFromBody(body: string): {
  readonly recipients: readonly string[];
  readonly mentionsAll: boolean;
} {
  const mentionsAll = /(?:^|[^\w.+-])@all(?![a-z0-9_-])/i.test(body);
  const recipients: string[] = [];
  const regex = /(?:^|[^\w.+-])@([a-z0-9][a-z0-9_-]*)/gi;
  let match = regex.exec(body);
  while (match !== null) {
    const handle = match[1];
    if (handle !== undefined && handle.toLowerCase() !== 'all' && !recipients.includes(handle)) {
      recipients.push(handle);
    }
    match = regex.exec(body);
  }
  return { recipients, mentionsAll };
}

export function extractLeadingMentionPrefix(body: string): string | null {
  const match = LEADING_MENTIONS_RE.exec(body);
  return match !== null ? match[0] : null;
}

export function stripLeadingMentions(body: string): string {
  const trimmed = body.trim();
  const stripped = trimmed.replace(LEADING_MENTIONS_RE, '').trim();
  return stripped.length > 0 ? stripped : trimmed;
}

export function truncateText(raw: string, maxLength: number): string {
  const normalized = raw.trim();
  return normalized.length <= maxLength ? normalized : `${normalized.slice(0, maxLength).trimEnd()}…`;
}

export function cleanPromptPreviewText(raw: string): string {
  const withoutEnvelope = raw.trim().replace(CLI_ENVELOPE_PREFIX_RE, '').trim();
  const withoutTail = withoutEnvelope.replace(CLI_INJECTED_TAIL_RE, '').trim();
  return stripLeadingMentions(withoutTail);
}

export function summarizeExchangeBody(body: string, maxLength = 140): string {
  const cleaned = cleanPromptPreviewText(body);
  const firstLine =
    cleaned
      .split(/\r?\n/)
      .map((line) => line.replace(/^[#>*\s-]+/, '').trim())
      .find((line) => line.length > 0 && !line.startsWith('@')) ?? cleaned;
  return truncateText(firstLine, maxLength);
}

export function buildOrganizationUnitIndex(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
): OrganizationUnitIndex {
  const teamById = new Map<string, NativeOrganizationTeam>();
  const teamByProfileId = new Map<string, NativeOrganizationTeam>();
  const ordered = [
    ...ledger.teams.filter((entry) => isRetiredTeam(entry)),
    ...ledger.teams.filter((entry) => !isRetiredTeam(entry)),
  ];
  for (const entry of ordered) {
    teamById.set(entry.team.teamId, entry);
    for (const member of entry.members) {
      if (member.profileId !== null) teamByProfileId.set(member.profileId, entry);
    }
  }
  const { orchestrator } = ledger.organization;
  const resolved = resolveProfileName(profiles, orchestrator.profileId, orchestrator.displayName);
  return {
    organizationId: ledger.organization.organizationId,
    orchestratorProfileId: orchestrator.profileId,
    orchestratorDisplayName: resolved.trim().length > 0 ? resolved : ORCHESTRATOR_UNIT_NAME,
    teamById,
    teamByProfileId,
  };
}

export function attributeMemberToUnit(member: DagRunMember, run: DagRun, index: OrganizationUnitIndex): string | null {
  const profileId = member.identity.profileId;
  if (profileId === index.orchestratorProfileId) return ORCHESTRATOR_UNIT_ID;
  const mappedTeam = index.teamByProfileId.get(profileId);
  if (mappedTeam !== undefined) return mappedTeam.team.teamId;
  if (member.roleKind === 'COORDINATOR' && run.organizationId === index.organizationId) return ORCHESTRATOR_UNIT_ID;
  if (typeof run.teamId === 'string' && index.teamById.has(run.teamId)) return run.teamId;
  return null;
}

export function isTeamMemberLeader(entry: NativeOrganizationTeam, member: OrganizationTeamMemberRecord): boolean {
  if (entry.leadership.state !== 'ACTIVE') return false;
  if (member.participationId === entry.leadership.leaderParticipationId) return true;
  return member.profileId !== null && member.profileId === entry.leadership.leaderProfileId;
}

function resolveRunMemberDisplayName(
  member: DagRunMember, isOrchestrator: boolean, teamMember: OrganizationTeamMemberRecord | undefined,
  index: OrganizationUnitIndex, profiles: readonly AgentProfileView[],
): string {
  if (isOrchestrator) return index.orchestratorDisplayName;
  if (teamMember !== undefined) return resolveMemberName(profiles, teamMember);
  return resolveProfileName(profiles, member.identity.profileId, cleanRosterHandle(member.rosterName));
}

function buildRunMemberRef(
  member: DagRunMember, run: DagRun, index: OrganizationUnitIndex, profiles: readonly AgentProfileView[],
): RunMemberRef {
  const unitId = attributeMemberToUnit(member, run, index);
  const teamEntry = unitId !== null ? index.teamById.get(unitId) : undefined;
  const teamMember = teamEntry?.members.find((m) => m.profileId === member.identity.profileId);
  const isOrchestrator = unitId === ORCHESTRATOR_UNIT_ID;
  const isLeader = teamEntry !== undefined && teamMember !== undefined && isTeamMemberLeader(teamEntry, teamMember);
  return {
    member,
    unitId,
    unitName: isOrchestrator ? ORCHESTRATOR_UNIT_NAME : (teamEntry?.team.name ?? null),
    displayName: resolveRunMemberDisplayName(member, isOrchestrator, teamMember, index, profiles),
    teamId: teamEntry !== undefined ? teamEntry.team.teamId : null,
    profileId: member.identity.profileId,
    rosterHandle: cleanRosterHandle(member.rosterName),
    isLeader,
  };
}

export function buildRunMemberLookup(
  bundle: InspectedOrganizationRunBundle, index: OrganizationUnitIndex, profiles: readonly AgentProfileView[],
): RunMemberLookup {
  const byMemberId = new Map<string, RunMemberRef>();
  const byHandle = new Map<string, RunMemberRef>();
  const byProfileId = new Map<string, RunMemberRef>();
  const all: RunMemberRef[] = [];
  for (const member of bundle.inspection?.members ?? []) {
    const ref = buildRunMemberRef(member, bundle.run, index, profiles);
    all.push(ref);
    byMemberId.set(member.memberId.toLowerCase(), ref);
    byHandle.set(normalizeHandle(member.rosterName), ref);
    byProfileId.set(member.identity.profileId, ref);
  }
  return { byMemberId, byHandle, byProfileId, all };
}

export function resolveRunMemberRef(identifier: string, lookup: RunMemberLookup): RunMemberRef | null {
  const key = normalizeHandle(identifier);
  if (key.length === 0) return null;
  return lookup.byMemberId.get(key) ?? lookup.byHandle.get(key) ?? null;
}

export function findRunRoleMember(lookup: RunMemberLookup, roleKind: DagRunRoleKind): RunMemberRef | null {
  return lookup.all.find((ref) => ref.member.roleKind === roleKind && ref.unitId !== null) ?? null;
}

export function resolveLogicalSystemSender(
  text: string, toRef: RunMemberRef, lookup: RunMemberLookup,
): RunMemberRef | null {
  if (REPLAN_MARKER_RE.test(text) && toRef.member.roleKind !== 'VERIFIER') {
    const verifier = findRunRoleMember(lookup, 'VERIFIER');
    if (verifier !== null && verifier.member.memberId !== toRef.member.memberId) return verifier;
  }
  if (toRef.member.roleKind !== 'COORDINATOR') {
    const coordinator = findRunRoleMember(lookup, 'COORDINATOR');
    if (coordinator !== null && coordinator.member.memberId !== toRef.member.memberId) return coordinator;
  }
  return null;
}

export function formatUnitActorLabel(ref: RunMemberRef | null, fallbackName: string): string {
  if (ref === null) return fallbackName;
  if (ref.unitId === ORCHESTRATOR_UNIT_ID) return ORCHESTRATOR_UNIT_NAME;
  return ref.unitName !== null ? `${ref.unitName} · ${ref.displayName}` : ref.displayName;
}

export function isBundleActivelyRunning(bundle: InspectedOrganizationRunBundle): boolean {
  if (
    !isDagRunInProgressState(bundle.run.state) &&
    bundle.run.state !== 'CANDIDATE_READY'
  ) {
    return false;
  }
  if (bundle.inspection?.driverStatus === 'IDLE') {
    return bundle.inspection.members.some((member) => member.memberState === 'WORKING');
  }
  if (isDagRunInProgressState(bundle.run.state)) return true;
  return (
    bundle.run.state === 'CANDIDATE_READY' &&
    bundle.inspection?.driverStatus === 'RUNNING' &&
    bundle.inspection.members.some((member) => member.memberState === 'WORKING')
  );
}

export function isOpenTaskState(state: DagRunState): boolean {
  return isDagRunInProgressState(state) || state === 'HUMAN_REVIEW';
}

export function isOpenTaskBundle(bundle: InspectedOrganizationRunBundle): boolean {
  return isBundleActivelyRunning(bundle) || bundle.run.state === 'HUMAN_REVIEW';
}

function isWakeQueuedActive(runState: DagRunState | null, driverStatus?: DagRunDriverStatus): boolean {
  if (driverStatus === 'IDLE') return false;
  if (runState === null) return true;
  if (isDagRunInProgressState(runState)) return true;
  return runState === 'CANDIDATE_READY' && driverStatus === 'RUNNING';
}

export function mapMemberLiveStatus(
  member: DagRunMember | undefined, runState: DagRunState | null, driverStatus?: DagRunDriverStatus,
): TeamMemberLiveActivityStatus {
  if (member === undefined) return 'idle';
  if (member.memberState === 'WAKE_QUEUED') return isWakeQueuedActive(runState, driverStatus) ? 'queued' : 'idle';
  const direct = DIRECT_MEMBER_STATUS[member.memberState];
  if (direct !== undefined) return direct;
  if (member.turnsUsed > 0 || runState === 'SETTLED' || runState === 'CANDIDATE_READY') return 'completed';
  return 'idle';
}

function resolveTaskBasedFolderStatus(task: TeamActiveTaskSummary, hasCompletedMember: boolean): TeamFolderLiveStatus {
  if (task.runState === 'HUMAN_REVIEW' || task.runState === 'CANDIDATE_READY') return 'review';
  if (hasCompletedMember || task.runState === 'SETTLED') return 'completed';
  return task.isLive ? 'working' : 'idle';
}

export function resolveFolderLiveStatus(
  retired: boolean, workingCount: number, currentTask: TeamActiveTaskSummary | null, hasCompletedMember: boolean,
): TeamFolderLiveStatus {
  if (retired) return 'retired';
  if (workingCount > 0) return 'working';
  if (currentTask !== null) return resolveTaskBasedFolderStatus(currentTask, hasCompletedMember);
  return hasCompletedMember ? 'completed' : 'idle';
}

function isGateRole(role: DagRunRoleKind | null): boolean {
  return role === 'VERIFIER' || role === 'REVIEWER';
}

function isExecutionRole(role: DagRunRoleKind | null): boolean {
  return role === 'WORKER' || role === 'RESEARCHER' || role === 'HELPER';
}

export function isRejectionFeedbackExchange(
  fromRoleKind: DagRunRoleKind | null, toRoleKind: DagRunRoleKind | null, text: string, hasRejectionFeedback: boolean,
): boolean {
  if (hasRejectionFeedback || REJECTION_MARKER_RE.test(text)) return true;
  if (isGateRole(fromRoleKind) && REPLAN_MARKER_RE.test(text)) return true;
  if (ACCEPTED_MARKER_RE.test(text)) return false;
  return isGateRole(fromRoleKind) && isExecutionRole(toRoleKind);
}

export function classifyExchangeKind(
  fromUnitId: string | null, fromRoleKind: DagRunRoleKind | null, toRoleKind: DagRunRoleKind | null,
  text: string, hasRejectionFeedback: boolean,
): CollaborationExchangeKind {
  if (fromUnitId === ORCHESTRATOR_UNIT_ID || fromRoleKind === 'COORDINATOR') return 'request';
  if (isRejectionFeedbackExchange(fromRoleKind, toRoleKind, text, hasRejectionFeedback)) return 'request';
  if (isGateRole(toRoleKind) && REVIEW_REQUEST_RE.test(text)) return 'request';
  return 'delivery';
}

export function doesRunInvolveTeam(bundle: InspectedOrganizationRunBundle, teamId: string, index: OrganizationUnitIndex): boolean {
  if (bundle.run.teamId === teamId) return true;
  return (bundle.inspection?.members ?? []).some((member) => attributeMemberToUnit(member, bundle.run, index) === teamId);
}

export function isRunRelevantToOrganization(bundle: InspectedOrganizationRunBundle, index: OrganizationUnitIndex): boolean {
  const runOrgId = bundle.run.organizationId ?? null;
  if (runOrgId !== null) return runOrgId === index.organizationId;
  if (typeof bundle.run.teamId === 'string' && index.teamById.has(bundle.run.teamId)) return true;
  return (bundle.inspection?.members ?? []).some((member) => attributeMemberToUnit(member, bundle.run, index) !== null);
}

export function compareRunsNewestFirst(a: InspectedOrganizationRunBundle, b: InspectedOrganizationRunBundle): number {
  if (b.run.updatedAtMs !== a.run.updatedAtMs) return b.run.updatedAtMs - a.run.updatedAtMs;
  if (b.run.createdAtMs !== a.run.createdAtMs) return b.run.createdAtMs - a.run.createdAtMs;
  return a.run.dagRunId.localeCompare(b.run.dagRunId);
}

function isBlockedReplanDeliverable(body: string): boolean {
  return BLOCKED_DELIVERABLE_RE.test(body.trim());
}

function pickPreferredDeliverable(bodies: readonly string[]): string | null {
  const latest = bodies.at(-1);
  if (latest === undefined) return null;
  if (!isBlockedReplanDeliverable(latest)) return latest;
  for (let i = bodies.length - 2; i >= 0; i -= 1) {
    const candidate = bodies[i];
    if (
      candidate !== undefined &&
      candidate.length > SUBSTANTIVE_DELIVERABLE_MIN_CHARS &&
      !isBlockedReplanDeliverable(candidate)
    ) {
      return candidate;
    }
  }
  return latest;
}

export function extractLatestMemberDeliverable(member: DagRunMember, events: readonly DagRunEvent[]): string | null {
  const cleanHandle = normalizeHandle(member.rosterName);
  const bodies = events
    .filter((evt) => {
      if (evt.authorKind !== 'MEMBER' || evt.body.trim().length === 0) return false;
      return evt.authorMemberId === member.memberId || normalizeHandle(evt.authorName) === cleanHandle;
    })
    .sort((a, b) => a.seq - b.seq)
    .map((evt) => stripLeadingMentions(evt.body));
  return pickPreferredDeliverable(bodies);
}

export function extractLatestMemberVerdict(memberId: string, inspection: DagRunInspection | null): {
  readonly outcome: DagRunVerdictOutcome | null;
  readonly rationale: string | null;
  readonly recordedAtMs: number | null;
} {
  const latest = (inspection?.verdicts ?? [])
    .filter((v) => v.verifierMemberId === memberId)
    .sort((a, b) => a.recordedAtMs - b.recordedAtMs)
    .at(-1);
  if (latest === undefined) return { outcome: null, rationale: null, recordedAtMs: null };
  const trimmed = latest.rationale.trim();
  return { outcome: latest.outcome, rationale: trimmed.length > 0 ? trimmed : null, recordedAtMs: latest.recordedAtMs };
}

export function mergeBundlePromptReceipts(
  bundle: InspectedOrganizationRunBundle,
): readonly EdgeDispatchedPromptReceipt[] {
  const seen = new Set<string>();
  const merged: EdgeDispatchedPromptReceipt[] = [];
  const combined = [...bundle.promptReceipts, ...(bundle.inspection?.promptReceipts ?? [])];
  for (const receipt of combined) {
    const key = `${String(receipt.eventSeq)}:${normalizeHandle(receipt.toNodeId)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(receipt);
  }
  return merged.sort((a, b) => a.eventSeq - b.eventSeq);
}
