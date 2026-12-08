import type {
  OrganizationLeadershipState,
  OrganizationLedgerSnapshot,
  WorkCreditScoreSnapshot,
} from '../../api/types';

export const MAX_TEAMS_CAP = 4;
export const MAX_UNIQUE_AGENTS_CAP = 12;
export const MAX_TEAM_MEMBERS_CAP = 12;

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'error' | 'link';

function addNonEmptyId(target: Set<string>, candidate: string | null | undefined): void {
  if (candidate !== null && candidate !== undefined && candidate.trim().length > 0) {
    target.add(candidate);
  }
}

function addLeadershipAgentKey(
  target: Set<string>,
  leadership: OrganizationLedgerSnapshot['workspaceLeadership'],
): void {
  if (leadership === null) {
    return;
  }
  const key =
    leadership.leaderProfileId ??
    leadership.leaderParticipantId ??
    leadership.leaderParticipationId;
  addNonEmptyId(target, key);
}

export function countUniqueLogicalAgents(ledger: OrganizationLedgerSnapshot | null): number {
  if (ledger === null) {
    return 0;
  }
  const uniqueIds = new Set<string>();
  addLeadershipAgentKey(uniqueIds, ledger.workspaceLeadership);
  for (const entry of ledger.teams) {
    addLeadershipAgentKey(uniqueIds, entry.leadership);
    for (const member of entry.activeMembers) {
      addNonEmptyId(uniqueIds, member.profileId ?? member.participationId);
    }
  }
  return uniqueIds.size;
}

export function capFillToneClass(current: number, max: number): string {
  if (current >= max) {
    return 'bg-[var(--error)]';
  }
  if (current >= max - 1) {
    return 'bg-[var(--warning)]';
  }
  return 'bg-[var(--foreground)]';
}

export function computeQuorumFormula(
  isWorkspaceScope: boolean,
  electorateSize: number,
): {
  readonly isWorkspaceScope: boolean;
  readonly formulaLabel: string;
  readonly quorum: number;
  readonly approvalMin: number;
} {
  const formulaLabel = isWorkspaceScope ? 'Workspace ⌈3E/4⌉' : 'Team ⌈2E/3⌉';
  if (electorateSize <= 0) {
    return { isWorkspaceScope, formulaLabel, quorum: 0, approvalMin: 0 };
  }
  const quorum = isWorkspaceScope
    ? Math.max(1, Math.ceil((3 * electorateSize) / 4))
    : Math.max(1, Math.ceil((2 * electorateSize) / 3));
  const approvalMin = Math.max(Math.floor(electorateSize / 2) + 1, 2);
  return { isWorkspaceScope, formulaLabel, quorum, approvalMin };
}

export function formatErrorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatClock(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString('ko-KR', { hour12: false });
}

export function leadershipStateTone(state: OrganizationLeadershipState): BadgeTone {
  switch (state) {
    case 'active':
      return 'success';
    case 'stabilizing':
    case 'electing':
    case 'authority_pending':
    case 'bootstrapping':
      return 'link';
    case 'failover_required':
    case 'recovery_required':
      return 'error';
    case 'vacant':
    case 'leaderless':
      return 'warning';
  }
}

export function canOperatorFailover(state: OrganizationLeadershipState): boolean {
  return state === 'active' || state === 'stabilizing';
}

export function canOperatorVacate(state: OrganizationLeadershipState): boolean {
  return state === 'failover_required';
}

export function formatWorkCreditArithmeticMean(snapshot: WorkCreditScoreSnapshot): string {
  if (snapshot.subjectMeanRemainderNumerator !== 0 && snapshot.meanSubjectCount > 0) {
    return `${String(snapshot.subjectArithmeticMean)} (+${String(snapshot.subjectMeanRemainderNumerator)}/${String(snapshot.meanSubjectCount)})`;
  }
  return String(snapshot.subjectArithmeticMean);
}
