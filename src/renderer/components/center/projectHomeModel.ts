import type { TFunction } from 'i18next';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import type { OrchestratorGovernance, OrchestratorHistory } from '../../api/orchestratorGovernanceTypes';
import type { OrganizationTeamGovernance } from '../../api/organizationGovernanceTypes';
import type { OrganizationMissionSummary } from '../../api/organizationMissionTypes';
import type { ScheduledJobItem } from '../../api/scheduledTypes';
import type { DagRun } from '../../api/types';
import type { DagRunView } from '../types/uiModels';
import { isRetiredTeam } from './organizationLedgerUi';
import { isResolvableScheduleOccurrence } from './scheduledViewHelpers';

export interface HomeMissionRow {
  readonly missionId: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly purpose: string;
  readonly planState: OrganizationMissionSummary['planState'];
  readonly createdAtMs: number;
}

export interface OpenGovernanceRow {
  readonly key: string;
  readonly kind:
    | 'orchestratorMotion'
    | 'orchestratorSelection'
    | 'orchestratorReplacement'
    | 'teamMotion'
    | 'teamSelection';
  readonly teamName: string | null;
  readonly startedAtMs: number;
}

export interface HomeScheduleSummary {
  readonly nextRun: ScheduledJobItem | null;
  readonly attentionNames: readonly string[];
  readonly remainingAttentionCount: number;
}

export interface HomeOrgSummary {
  readonly orchestratorName: string;
  readonly activeTeamCount: number;
  readonly leaderlessCount: number;
}

export type GovernanceProcedureKind = OpenGovernanceRow['kind'] | 'orchestratorDecision';

export interface RecentlyFinishedRow {
  readonly key: string;
  readonly kind: 'run' | 'mission' | 'governance';
  /** Run title or mission purpose; governance rows are labelled by `governanceKind` instead. */
  readonly title: string;
  readonly governanceKind: GovernanceProcedureKind | null;
  readonly teamName: string | null;
  readonly closedAtMs: number;
  readonly dagRunId: string | null;
}

export const HOME_RECENT_LIMIT = 10;

/** Neutral label for an open or finished governance procedure. */
export function governanceLabel(
  t: TFunction,
  kind: GovernanceProcedureKind,
  teamName: string | null,
): string {
  switch (kind) {
    case 'orchestratorDecision':
      return t('home.recent.orchestratorDecision');
    case 'orchestratorReplacement':
      return t('home.ongoing.orchestratorReplacement');
    case 'orchestratorMotion':
      return t('home.ongoing.orchestratorMotion');
    case 'orchestratorSelection':
      return t('home.ongoing.orchestratorSelection');
    case 'teamMotion':
      return t('home.ongoing.teamMotion', { team: teamName ?? '' });
    case 'teamSelection':
      return t('home.ongoing.teamSelection', { team: teamName ?? '' });
  }
}


export function selectActiveRawRuns(
  rawRuns: readonly DagRun[],
  inspectedHistory: readonly DagRunView[],
): readonly (DagRun & { readonly liveState: DagRun['state'] })[] {
  const inspectedById = new Map(inspectedHistory.map((item) => [item.dagRunId, item.state]));
  return rawRuns
    .filter((run) => run.state !== 'SETTLED' && run.state !== 'ABORTED')
    .map((run) => ({
      ...run,
      liveState: inspectedById.get(run.dagRunId) ?? run.state,
    }));
}

export function selectOpenMissionsSummary(
  missionsByTeam: ReadonlyMap<string, readonly OrganizationMissionSummary[]>,
  ledger: NativeOrganizationLedger | null,
  expectedOpenCount: number,
): { readonly rows: readonly HomeMissionRow[]; readonly remainingCount: number } {
  if (ledger === null) return { rows: [], remainingCount: expectedOpenCount };
  const rows: HomeMissionRow[] = [];
  for (const entry of ledger.teams) {
    if (isRetiredTeam(entry)) continue;
    const teamMissions = missionsByTeam.get(entry.team.teamId) ?? [];
    for (const mission of teamMissions) {
      if (mission.state === 'OPEN') {
        rows.push({
          missionId: mission.missionId,
          teamId: entry.team.teamId,
          teamName: entry.team.name,
          purpose: mission.purpose,
          planState: mission.planState,
          createdAtMs: mission.createdAtMs,
        });
      }
    }
  }
  rows.sort((left, right) => right.createdAtMs - left.createdAtMs);
  return {
    rows,
    remainingCount: Math.max(0, expectedOpenCount - rows.length),
  };
}

export function collectOpenGovernanceRows(params: {
  readonly orchestratorGovernance: OrchestratorGovernance | null;
  readonly teamGovernanceByTeam: ReadonlyMap<string, OrganizationTeamGovernance>;
  readonly ledger: NativeOrganizationLedger | null;
}): readonly OpenGovernanceRow[] {
  const rows: OpenGovernanceRow[] = [];
  const { orchestratorGovernance, teamGovernanceByTeam, ledger } = params;
  if (orchestratorGovernance !== null) {
    if (orchestratorGovernance.motion !== null) {
      rows.push({
        key: `orch-motion-${orchestratorGovernance.motion.motionId}`,
        kind: 'orchestratorMotion',
        teamName: null,
        startedAtMs: orchestratorGovernance.motion.openedAtMs,
      });
    }
    if (orchestratorGovernance.selection !== null) {
      rows.push({
        key: `orch-selection-${orchestratorGovernance.selection.selectionId}`,
        kind: 'orchestratorSelection',
        teamName: null,
        startedAtMs: orchestratorGovernance.selection.openedAtMs,
      });
    }
    if (
      orchestratorGovernance.replacement !== null &&
      orchestratorGovernance.replacement.state === 'PENDING' &&
      orchestratorGovernance.motion === null &&
      orchestratorGovernance.selection === null &&
      orchestratorGovernance.ownerDecision === null
    ) {
      rows.push({
        key: `orch-replacement-${orchestratorGovernance.replacement.replacementId}`,
        kind: 'orchestratorReplacement',
        teamName: null,
        startedAtMs: orchestratorGovernance.replacement.openedAtMs,
      });
    }
  }

  if (ledger !== null) {
    for (const entry of ledger.teams) {
      if (isRetiredTeam(entry)) continue;
      const gov = teamGovernanceByTeam.get(entry.team.teamId);
      if (gov === undefined) continue;
      if (gov.governance.openMotion !== null) {
        rows.push({
          key: `team-motion-${gov.governance.openMotion.motionId}`,
          kind: 'teamMotion',
          teamName: entry.team.name,
          startedAtMs: gov.governance.openMotion.openedAtMs,
        });
      }
      if (gov.governance.openSelection !== null) {
        rows.push({
          key: `team-selection-${gov.governance.openSelection.selectionId}`,
          kind: 'teamSelection',
          teamName: entry.team.name,
          startedAtMs: gov.governance.openSelection.openedAtMs,
        });
      }
    }
  }
  return rows;
}

export function computeHomeScheduleSummary(
  projectSchedules: readonly ScheduledJobItem[],
  attentionCountFromG6: number | null,
): HomeScheduleSummary {
  const nextRun =
    projectSchedules
      .filter((job) => job.enabled && job.approvalState === 'approved' && job.nextRunAtMs !== null)
      .sort((left, right) => (left.nextRunAtMs ?? 0) - (right.nextRunAtMs ?? 0))[0] ?? null;

  const attentionNames: string[] = [];
  for (const job of projectSchedules) {
    const hasPendingApproval = job.approvalState === 'pending_ceo_approval';
    const hasUnknownOccurrence = job.recentOccurrences.some((occ) =>
      isResolvableScheduleOccurrence(occ.status),
    );
    if (hasPendingApproval || hasUnknownOccurrence) {
      attentionNames.push(job.title);
    }
  }

  const remainingAttentionCount =
    attentionCountFromG6 === null ? 0 : Math.max(0, attentionCountFromG6 - attentionNames.length);
  return { nextRun, attentionNames, remainingAttentionCount };
}

export function organizationSummaryCounts(ledger: NativeOrganizationLedger): HomeOrgSummary {
  const activeTeams = ledger.teams.filter((entry) => !isRetiredTeam(entry));
  const leaderlessCount = activeTeams.filter(
    (entry) => entry.leadership.state === 'LEADERLESS',
  ).length;
  return {
    orchestratorName: ledger.organization.orchestrator.displayName ?? ledger.organization.displayName,
    activeTeamCount: activeTeams.length,
    leaderlessCount,
  };
}

function appendOrchestratorHistoryRows(
  history: OrchestratorHistory,
  rows: RecentlyFinishedRow[],
): void {
  for (const motion of history.motions) {
    if (motion.closedAtMs !== null) {
      rows.push({
        key: `hist-orch-motion-${motion.motionId}`,
        kind: 'governance',
        title: '',
        governanceKind: 'orchestratorMotion',
        teamName: null,
        closedAtMs: motion.closedAtMs,
        dagRunId: null,
      });
    }
  }
  for (const selection of history.selections) {
    if (selection.closedAtMs !== null) {
      rows.push({
        key: `hist-orch-sel-${selection.selectionId}`,
        kind: 'governance',
        title: '',
        governanceKind: 'orchestratorSelection',
        teamName: null,
        closedAtMs: selection.closedAtMs,
        dagRunId: null,
      });
    }
  }
  for (const decision of history.decisions) {
    if (decision.closedAtMs !== null) {
      rows.push({
        key: `hist-orch-dec-${decision.decisionId}`,
        kind: 'governance',
        title: '',
        governanceKind: 'orchestratorDecision',
        teamName: null,
        closedAtMs: decision.closedAtMs,
        dagRunId: null,
      });
    }
  }
}

function collectTerminalRunRows(
  rawRuns: readonly DagRun[],
  teamNames: ReadonlyMap<string, string>,
  rows: RecentlyFinishedRow[],
): void {
  for (const run of rawRuns) {
    if (run.state !== 'SETTLED' && run.state !== 'ABORTED') continue;
    const teamName = run.teamId !== null && run.teamId !== undefined ? (teamNames.get(run.teamId) ?? null) : null;
    rows.push({
      key: `recent-run-${run.dagRunId}`,
      kind: 'run',
      title: run.title,
      governanceKind: null,
      teamName,
      closedAtMs: run.updatedAtMs,
      dagRunId: run.dagRunId,
    });
  }
}

function collectTeamRecentRows(params: {
  readonly ledger: NativeOrganizationLedger;
  readonly missionsByTeam: ReadonlyMap<string, readonly OrganizationMissionSummary[]>;
  readonly teamGovernanceByTeam: ReadonlyMap<string, OrganizationTeamGovernance>;
  readonly rows: RecentlyFinishedRow[];
}): void {
  for (const entry of params.ledger.teams) {
    if (isRetiredTeam(entry)) continue;
    for (const mission of params.missionsByTeam.get(entry.team.teamId) ?? []) {
      if (mission.state !== 'CLOSED') continue;
      params.rows.push({
        key: `recent-mission-${mission.missionId}`,
        kind: 'mission',
        title: mission.purpose,
        governanceKind: null,
        teamName: entry.team.name,
        closedAtMs: mission.closedAtMs ?? mission.createdAtMs,
        dagRunId: null,
      });
    }
    const gov = params.teamGovernanceByTeam.get(entry.team.teamId);
    if (gov === undefined) continue;
    for (const motion of gov.motions) {
      if (motion.closedAtMs !== null) {
        params.rows.push({
          key: `recent-tm-${motion.motionId}`,
          kind: 'governance',
          title: '',
          governanceKind: 'teamMotion',
          teamName: entry.team.name,
          closedAtMs: motion.closedAtMs,
          dagRunId: null,
        });
      }
    }
    for (const selection of gov.selections) {
      if (selection.closedAtMs !== null) {
        params.rows.push({
          key: `recent-ts-${selection.selectionId}`,
          kind: 'governance',
          title: '',
          governanceKind: 'teamSelection',
          teamName: entry.team.name,
          closedAtMs: selection.closedAtMs,
          dagRunId: null,
        });
      }
    }
  }
}

export function buildRecentlyFinishedRows(params: {
  readonly rawRuns: readonly DagRun[];
  readonly missionsByTeam: ReadonlyMap<string, readonly OrganizationMissionSummary[]>;
  readonly orchestratorGovernance: OrchestratorGovernance | null;
  readonly teamGovernanceByTeam: ReadonlyMap<string, OrganizationTeamGovernance>;
  readonly ledger: NativeOrganizationLedger | null;
}): readonly RecentlyFinishedRow[] {
  const rows: RecentlyFinishedRow[] = [];
  const teamNames = new Map(params.ledger?.teams.map((entry) => [entry.team.teamId, entry.team.name]) ?? []);
  collectTerminalRunRows(params.rawRuns, teamNames, rows);
  if (params.ledger !== null) {
    collectTeamRecentRows({
      ledger: params.ledger,
      missionsByTeam: params.missionsByTeam,
      teamGovernanceByTeam: params.teamGovernanceByTeam,
      rows,
    });
  }
  if (params.orchestratorGovernance !== null) {
    appendOrchestratorHistoryRows(params.orchestratorGovernance.history, rows);
  }
  rows.sort((left, right) => right.closedAtMs - left.closedAtMs || left.key.localeCompare(right.key));
  return rows.slice(0, HOME_RECENT_LIMIT);
}
