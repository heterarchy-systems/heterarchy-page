import { useEffect, useState, type ReactElement } from 'react';
import type { GatewayClient } from '../../api/gatewayClient';
import type { ScopeReadback } from '../../api/projectScopeReadback';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import type { ScheduledJobItem } from '../../api/scheduledTypes';
import type { ConsoleProjectItem } from '../../api/types';
import type { RawWorkspaceDagRunsState } from '../../app/appContracts';
import { TW_BTN_SECONDARY, TW_CARD } from '../../styles/twTokens';
import { formatDateTime } from './organizationLedgerUi';
import {
  buildRecentlyFinishedRows,
  governanceLabel,
  computeHomeScheduleSummary,
  organizationSummaryCounts,
  type RecentlyFinishedRow,
} from './projectHomeModel';
import type { ProjectHomeActivityState } from './useProjectHomeActivity';
import type { NativeOrganizationsController } from './useNativeOrganizations';

export function HomeScheduleSection(props: {
  readonly projectSchedules: readonly ScheduledJobItem[];
  readonly schedulesStatus: 'loading' | 'loaded' | 'error';
  readonly attentionCountFromG6: number | null;
  readonly onRefreshSchedules: () => void;
  readonly onOpenScheduled: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const summary = computeHomeScheduleSummary(props.projectSchedules, props.attentionCountFromG6);
  const showAttention =
    summary.attentionNames.length > 0 || (props.attentionCountFromG6 !== null && props.attentionCountFromG6 > 0);

  return (
    <section aria-label={t('home.schedule.title')} data-testid="home-schedule-section" className={`${TW_CARD} p-4 space-y-2`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-[var(--foreground)]">{t('home.schedule.title')}</h2>
        <button type="button" onClick={props.onOpenScheduled} className={TW_BTN_SECONDARY}>{t('home.schedule.openAction')}</button>
      </div>
      {props.schedulesStatus === 'loading' ? (
        <p data-testid="home-schedule-loading" className="text-xs text-[var(--muted-foreground)]">{t('home.schedule.loading')}</p>
      ) : props.schedulesStatus === 'error' ? (
        <div data-testid="home-schedule-error" role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--error)]">
          <span>{t('home.schedule.failed')}</span>
          <button type="button" onClick={props.onRefreshSchedules} className={TW_BTN_SECONDARY}>{t('common.retry')}</button>
        </div>
      ) : summary.nextRun !== null && summary.nextRun.nextRunAtMs !== null ? (
        <div className="text-xs space-y-0.5">
          <p className="font-medium text-[var(--foreground)]">{summary.nextRun.title}</p>
          <p className="text-[11px] text-[var(--muted-foreground)] font-mono tabular-nums">
            {`${t('home.schedule.nextLabel', { time: formatDateTime(summary.nextRun.nextRunAtMs), frequency: summary.nextRun.frequencyLabel })}${summary.nextRun.teamName !== null ? ` · ${summary.nextRun.teamName}` : ''}`}
          </p>
        </div>
      ) : (
        <p data-testid="home-schedule-empty" className="text-xs text-[var(--muted-foreground)]">{t('home.schedule.empty')}</p>
      )}

      {showAttention ? (
        <button
          type="button"
          data-testid="home-schedule-attention"
          onClick={props.onOpenScheduled}
          className="text-left text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
        >
          {summary.attentionNames.length === 0
            ? `${t('home.schedule.attentionLabel')}: ${t('home.schedule.attentionCountOnly', { count: summary.remainingAttentionCount })}`
            : `${t('home.schedule.attentionLabel')}: ${summary.attentionNames.join(', ')}${summary.remainingAttentionCount > 0 ? ` ${t('home.ongoing.moreCount', { count: summary.remainingAttentionCount })}` : ''}`}
        </button>
      ) : null}
    </section>
  );
}

export function HomeOrganizationLine(props: {
  readonly organizations: NativeOrganizationsController;
  readonly gatewayOnline: boolean;
  readonly onOpenOrganization: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { failure, projectOrganization, ledger } = props.organizations;

  return (
    <section aria-label={t('home.org.title')} data-testid="home-org-section" className={`${TW_CARD} p-4 flex flex-wrap items-center justify-between gap-3`}>
      <div className="space-y-0.5 min-w-0">
        <h2 className="text-xs font-semibold text-[var(--foreground)]">{t('home.org.title')}</h2>
        {failure !== null || !props.gatewayOnline ? (
          <p data-testid="home-org-failed" role="alert" className="text-xs text-[var(--error)]">{t('home.org.failed')}</p>
        ) : projectOrganization === null ? (
          <p data-testid="home-org-loading" className="text-xs text-[var(--muted-foreground)]">{t('home.org.loading')}</p>
        ) : projectOrganization.organization === null ? (
          <p className="text-xs text-[var(--muted-foreground)]">{t('home.org.createCta')}</p>
        ) : ledger !== null ? (
          <HomeOrgSummaryText ledger={ledger} />
        ) : (
          <p className="text-xs text-[var(--muted-foreground)]">{t('home.org.loading')}</p>
        )}
      </div>
      {failure !== null || !props.gatewayOnline ? (
        <button type="button" onClick={() => { void props.organizations.refresh(); }} className={TW_BTN_SECONDARY}>
          {t('common.retry')}
        </button>
      ) : projectOrganization?.organization === null ? (
        <button type="button" data-testid="home-org-create-cta" onClick={props.onOpenOrganization} className={TW_BTN_SECONDARY}>
          {t('home.org.createCta')}
        </button>
      ) : ledger !== null ? (
        <button type="button" onClick={props.onOpenOrganization} className={TW_BTN_SECONDARY}>
          {t('home.org.openAction')}
        </button>
      ) : null}
    </section>
  );
}

function HomeOrgSummaryText({ ledger }: { readonly ledger: NativeOrganizationLedger }): ReactElement {
  const { t } = useTranslation();
  const counts = organizationSummaryCounts(ledger);
  return (
    <p data-testid="home-org-summary" className="text-xs text-[var(--foreground)]">
      {t('home.org.summary', { name: counts.orchestratorName, teams: counts.activeTeamCount })}
      {counts.leaderlessCount > 0 ? (
        <span data-testid="home-org-leaderless" className="ml-2 text-[var(--muted-foreground)]">
          {`· ${t('home.org.leaderlessCount', { count: counts.leaderlessCount })}`}
        </span>
      ) : null}
    </p>
  );
}

function recentHistoryFetchFlags(params: {
  readonly expanded: boolean;
  readonly gatewayOnline: boolean;
  readonly rawRuns: RawWorkspaceDagRunsState;
  readonly organizations: NativeOrganizationsController;
  readonly activity: ProjectHomeActivityState;
  readonly rowCount: number;
}): { readonly loading: boolean; readonly failed: boolean } {
  const { expanded, gatewayOnline, rawRuns, organizations, activity, rowCount } = params;
  if (!expanded) return { loading: false, failed: false };
  const orgExists =
    organizations.projectOrganization !== null && organizations.projectOrganization.organization !== null;
  const orgFailed = !gatewayOnline || organizations.failure !== null;
  const orgLoading =
    !orgFailed &&
    (organizations.loading || organizations.projectOrganization === null || (orgExists && organizations.ledger === null));
  const activityLoading = orgExists && (activity.missionsLoading || activity.governanceLoading);
  const activityFailed = orgExists && (activity.missionsFailed || activity.governanceFailed);
  return {
    loading: (rawRuns.status === 'loading' || orgLoading || activityLoading) && rowCount === 0,
    failed: rawRuns.status === 'error' || orgFailed || activityFailed,
  };
}

function HomeRecentRowItem(props: {
  readonly row: RecentlyFinishedRow;
  readonly onOpenDagRun: (dagRunId: string) => void;
  readonly onOpenOrganization: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { row } = props;
  const title = row.governanceKind !== null ? governanceLabel(t, row.governanceKind, row.teamName) : row.title;
  const subtitle =
    row.kind === 'mission'
      ? t('home.recent.kind.mission', { team: row.teamName ?? '' })
      : row.kind === 'run'
        ? t('home.recent.kind.run')
        : t('home.recent.kind.governance');

  return (
    <li>
      <button
        type="button"
        data-testid={row.key}
        onClick={() => {
          if (row.dagRunId !== null) props.onOpenDagRun(row.dagRunId);
          else props.onOpenOrganization();
        }}
        className="w-full text-left px-3 py-2 rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium text-[var(--foreground)] truncate">{title}</p>
          <p className="text-[11px] text-[var(--muted-foreground)]">{subtitle}</p>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">{formatDateTime(row.closedAtMs)}</span>
      </button>
    </li>
  );
}

export function HomeRecentlyFinishedSection(props: {
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly gatewayOnline: boolean;
  readonly rawRuns: RawWorkspaceDagRunsState;
  readonly organizations: NativeOrganizationsController;
  readonly activity: ProjectHomeActivityState;
  readonly onRefreshRuns: () => void;
  readonly onOpenDagRun: (dagRunId: string) => void;
  readonly onOpenOrganization: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { expanded, gatewayOnline, rawRuns, activity, organizations } = props;
  const rows = expanded
    ? buildRecentlyFinishedRows({
        rawRuns: rawRuns.status === 'loaded' ? rawRuns.runs : [],
        missionsByTeam: activity.missionsByTeam,
        orchestratorGovernance: activity.orchestratorGovernance,
        teamGovernanceByTeam: activity.teamGovernanceByTeam,
        ledger: organizations.ledger,
      })
    : [];
  const { loading, failed } = recentHistoryFetchFlags({
    expanded,
    gatewayOnline,
    rawRuns,
    organizations,
    activity,
    rowCount: rows.length,
  });

  return (
    <section aria-label={t('home.recent.title')} data-testid="home-recent-section" className={`${TW_CARD} p-4 space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-[var(--foreground)]">{t('home.recent.title')}</h2>
        <button
          type="button"
          aria-expanded={expanded}
          data-testid="home-recent-toggle"
          onClick={props.onToggle}
          className={TW_BTN_SECONDARY}
        >
          {expanded ? t('home.recent.collapse') : t('home.recent.expand')}
        </button>
      </div>
      {expanded ? (
        <div className="space-y-2">
          {failed ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--error)]">
              <span>{t('home.recent.failed')}</span>
              <button
                type="button"
                onClick={() => {
                  props.onRefreshRuns();
                  activity.retryActivity();
                }}
                className={TW_BTN_SECONDARY}
              >
                {t('common.retry')}
              </button>
            </div>
          ) : null}
          {loading ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('home.recent.loading')}</p>
          ) : rows.length === 0 && !failed ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('home.recent.empty')}</p>
          ) : (
            <ul className="space-y-1.5">
              {rows.map((row) => (
                <HomeRecentRowItem
                  key={row.key}
                  row={row}
                  onOpenDagRun={props.onOpenDagRun}
                  onOpenOrganization={props.onOpenOrganization}
                />
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}

export function HomeFolderCard({ project, client, online }: {
  readonly project: ConsoleProjectItem;
  readonly client: Pick<GatewayClient, 'readProjectScopeAttempt'>;
  readonly online: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState<ScopeReadback | 'failed' | null>(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    const { signal } = controller;
    void client.readProjectScopeAttempt(project, signal).then(
      (result) => { if (!signal.aborted) setAttempt(result); },
      () => { if (!signal.aborted) setAttempt('failed'); },
    );
    return () => { controller.abort(); };
  }, [client, project, online, refresh]);
  return (
    <section aria-label={t('home.folder.title')} data-testid="home-folder-card" className={`${TW_CARD} p-4 flex flex-wrap items-center justify-between gap-2`}>
      <div className="min-w-0 space-y-0.5">
        <p className="text-xs font-semibold text-[var(--foreground)] truncate">{project.displayName}</p>
        <p className="text-[11px] font-mono text-[var(--muted-foreground)] break-all">{project.hostPath}</p>
      </div>
      {online && attempt !== null && (attempt === 'failed' || attempt.status !== 'CONFIRMED') ? (
        <div className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-[var(--card-border)] pt-3">
          <div role="status" className="min-w-0 flex-1 text-xs leading-relaxed text-[var(--warning)]">
            {attempt === 'failed' ? t('launcher.readFailed') : (
              <>
                <p>{t(attempt.status === 'IN_FLIGHT' ? 'launcher.pending' : attempt.forgeError ? 'launcher.forgeIssue' : 'launcher.unconfirmed')}</p>
                <p className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">{formatDateTime(attempt.updatedAtMs)}</p>
              </>
            )}
          </div>
          <button type="button" className={TW_BTN_SECONDARY} onClick={() => { setRefresh((n) => n + 1); }}>
            {t('launcher.checkHistory')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
