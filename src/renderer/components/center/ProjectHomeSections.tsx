import type { ReactElement } from 'react';
import type { MissionPlanState } from '../../api/organizationMissionTypes';
import type { DagRun, DagRunState } from '../../api/types';
import type { RawWorkspaceDagRunsState } from '../../app/appContracts';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY, TW_CARD } from '../../styles/twTokens';
import type { DagRunView } from '../types/uiModels';
import { formatDateTime } from './organizationLedgerUi';
import {
  collectOpenGovernanceRows,
  governanceLabel,
  selectActiveRawRuns,
  selectOpenMissionsSummary,
  type HomeMissionRow,
  type OpenGovernanceRow,
} from './projectHomeModel';
import type { ProjectHomeActivityState } from './useProjectHomeActivity';
import type { NativeOrganizationsController } from './useNativeOrganizations';

const DAG_STATE_KEYS = {
  ACTIVE: 'home.ongoing.dagState.ACTIVE',
  CANDIDATE_READY: 'home.ongoing.dagState.CANDIDATE_READY',
  HUMAN_REVIEW: 'home.ongoing.dagState.HUMAN_REVIEW',
  REPLAN_REQUESTED: 'home.ongoing.dagState.REPLAN_REQUESTED',
  CONVERGING: 'home.ongoing.dagState.CONVERGING',
  SETTLED: 'home.ongoing.dagState.SETTLED',
  ABORTED: 'home.ongoing.dagState.ABORTED',
} as const satisfies Readonly<Record<DagRunState, string>>;

const PLAN_STATE_KEYS = {
  DRAFT: 'home.ongoing.planState.DRAFT',
  STARTED: 'home.ongoing.planState.STARTED',
  DECIDED: 'home.ongoing.planState.DECIDED',
  REPLANNED: 'home.ongoing.planState.REPLANNED',
} as const satisfies Readonly<Record<MissionPlanState, string>>;

function HomeOngoingStatusBanners(props: {
  readonly runsFailed: boolean;
  readonly orgFailed: boolean;
  readonly initialLoading: boolean;
  readonly completelyEmpty: boolean;
  readonly onRefreshRuns: () => void;
  readonly onRetryOrg: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  return (
    <>
      {props.runsFailed ? (
        <div data-testid="home-ongoing-runs-error" role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--error)]">
          <span>{t('home.ongoing.runsFailed')}</span>
          <button type="button" onClick={props.onRefreshRuns} className={TW_BTN_SECONDARY}>{t('common.retry')}</button>
        </div>
      ) : null}
      {props.orgFailed ? (
        <div data-testid="home-ongoing-org-error" role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--error)]">
          <span>{t('home.ongoing.orgFailed')}</span>
          <button type="button" onClick={props.onRetryOrg} className={TW_BTN_SECONDARY}>{t('common.retry')}</button>
        </div>
      ) : null}
      {props.initialLoading ? (
        <p data-testid="home-ongoing-loading" className="text-xs text-[var(--muted-foreground)]">{t('home.ongoing.loading')}</p>
      ) : null}
      {props.completelyEmpty ? (
        <p data-testid="home-ongoing-empty" className="text-xs text-[var(--muted-foreground)]">{t('home.ongoing.empty')}</p>
      ) : null}
    </>
  );
}

function HomeActiveRunsList(props: {
  readonly activeRuns: readonly (DagRun & { readonly liveState: DagRun['state'] })[];
  readonly teamNames: ReadonlyMap<string, string>;
  readonly onOpenDagRun: (dagRunId: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (props.activeRuns.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('home.ongoing.runsSection')}</p>
      <ul className="space-y-1.5">
        {props.activeRuns.map((run) => {
          const teamName = run.teamId !== null && run.teamId !== undefined ? (props.teamNames.get(run.teamId) ?? null) : null;
          return (
            <li key={run.dagRunId}>
              <button
                type="button"
                data-testid={`home-active-run-${run.dagRunId}`}
                onClick={() => { props.onOpenDagRun(run.dagRunId); }}
                className="w-full text-left px-3 py-2 rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] flex flex-wrap items-center justify-between gap-2 text-xs transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium text-[var(--foreground)] truncate">{run.title}</p>
                  <p className="text-[11px] text-[var(--muted-foreground)] font-mono tabular-nums">
                    {`${t(DAG_STATE_KEYS[run.liveState])} · ${t('home.ongoing.turnsProgress', { used: run.totalTurnsUsed, max: run.maxTotalTurns })}${teamName !== null ? ` · ${teamName}` : ''}`}
                  </p>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">{formatDateTime(run.createdAtMs)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function HomeOpenMissionsList(props: {
  readonly rows: readonly HomeMissionRow[];
  readonly remainingCount: number;
  readonly onOpenOrganization: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (props.rows.length === 0 && props.remainingCount === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('home.ongoing.missionsSection')}</p>
      <ul className="space-y-1.5">
        {props.rows.map((mission) => (
          <li key={mission.missionId}>
            <button
              type="button"
              onClick={props.onOpenOrganization}
              className="w-full text-left px-3 py-2 rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="font-medium text-[var(--foreground)] truncate">{mission.purpose}</p>
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  {`${mission.teamName}${mission.planState !== null ? ` · ${t(PLAN_STATE_KEYS[mission.planState])}` : ''}`}
                </p>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">{formatDateTime(mission.createdAtMs)}</span>
            </button>
          </li>
        ))}
      </ul>
      {props.remainingCount > 0 ? (
        <button type="button" data-testid="home-missions-more" onClick={props.onOpenOrganization} className="text-xs text-[var(--link)] hover:underline">
          {t('home.ongoing.moreCount', { count: props.remainingCount })}
        </button>
      ) : null}
    </div>
  );
}

function HomeOpenGovernanceList(props: {
  readonly rows: readonly OpenGovernanceRow[];
  readonly onOpenOrganization: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (props.rows.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('home.ongoing.governanceSection')}</p>
      <ul className="space-y-1.5">
        {props.rows.map((row) => (
          <li key={row.key}>
            <button
              type="button"
              data-testid={`home-open-gov-${row.kind}`}
              onClick={props.onOpenOrganization}
              className="w-full text-left px-3 py-2 rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]"
            >
              <span className="font-medium text-[var(--foreground)]">{governanceLabel(t, row.kind, row.teamName)}</span>
              <span className="text-[11px] font-mono tabular-nums">{formatDateTime(row.startedAtMs)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HomeOngoingSection(props: {
  readonly rawRuns: RawWorkspaceDagRunsState;
  readonly inspectedHistory: readonly DagRunView[];
  readonly organizations: NativeOrganizationsController;
  readonly activity: ProjectHomeActivityState;
  readonly onRefreshRuns: () => void;
  readonly onOpenDagRun: (dagRunId: string) => void;
  readonly onOpenOrganization: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { rawRuns, organizations, activity } = props;
  const ledger = organizations.ledger;
  const teamNames = new Map(ledger?.teams.map((entry) => [entry.team.teamId, entry.team.name]) ?? []);
  const activeRuns = rawRuns.status === 'loaded' ? selectActiveRawRuns(rawRuns.runs, props.inspectedHistory) : [];
  // The "외 N건" remainder is only meaningful once the open-mission reads finished.
  const openMissions = activity.missionsLoaded
    ? selectOpenMissionsSummary(activity.missionsByTeam, ledger, organizations.projectOrganization?.activity?.openMissions ?? 0)
    : { rows: [], remainingCount: 0 };
  const openGovRows = collectOpenGovernanceRows({
    orchestratorGovernance: activity.orchestratorGovernance,
    teamGovernanceByTeam: activity.teamGovernanceByTeam,
    ledger,
  });

  const runsFailed = rawRuns.status === 'error';
  const orgFailed = organizations.failure !== null || activity.missionsFailed || activity.governanceFailed;
  const anyVisible = activeRuns.length > 0 || openMissions.rows.length > 0 || openMissions.remainingCount > 0 || openGovRows.length > 0;
  const isFetching = rawRuns.status === 'loading' || organizations.loading || activity.missionsLoading || activity.governanceLoading;
  const initialLoading = isFetching && !anyVisible;
  const completelyEmpty = !runsFailed && !orgFailed && !initialLoading && !anyVisible;

  return (
    <section aria-label={t('home.ongoing.title')} data-testid="home-ongoing-section" className={`${TW_CARD} p-4 space-y-3`}>
      <h2 className="text-xs font-semibold text-[var(--foreground)]">{t('home.ongoing.title')}</h2>
      <HomeOngoingStatusBanners
        runsFailed={runsFailed}
        orgFailed={orgFailed}
        initialLoading={initialLoading}
        completelyEmpty={completelyEmpty}
        onRefreshRuns={props.onRefreshRuns}
        onRetryOrg={activity.retryActivity}
      />
      <HomeActiveRunsList activeRuns={activeRuns} teamNames={teamNames} onOpenDagRun={props.onOpenDagRun} />
      <HomeOpenMissionsList
        rows={openMissions.rows}
        remainingCount={openMissions.remainingCount}
        onOpenOrganization={props.onOpenOrganization}
      />
      <HomeOpenGovernanceList rows={openGovRows} onOpenOrganization={props.onOpenOrganization} />
    </section>
  );
}
