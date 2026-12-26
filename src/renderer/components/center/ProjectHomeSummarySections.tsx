import { useEffect, useState, type ReactElement } from 'react';
import type { GatewayClient } from '../../api/gatewayClient';
import type { ScopeReadback } from '../../api/projectScopeReadback';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import type { ScheduledJobItem } from '../../api/scheduledTypes';
import type { ConsoleProjectItem } from '../../api/types';
import type { RawWorkspaceDagRunsState } from '../../app/appContracts';
import type { GatewayOnlineStatus } from '../../app/ownerDecisionInboxState';
import type { AppNotificationItem } from '../../stores/notificationCenterStore';
import type { RealtimeSyncStatus } from '../../stores/realtimeSyncStore';
import { TW_BTN_SECONDARY, TW_CARD } from '../../styles/twTokens';
import { formatNotificationRelativeTime } from '../notifications/notificationVisuals';
import type { ThreadSummary } from '../types/uiModels';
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

export function HomeRecentNotificationsCard(props: {
  readonly items: readonly AppNotificationItem[];
  readonly nowMs: number;
  readonly onOpenNotifications: () => void;
  readonly onSelectNotification: (item: AppNotificationItem) => void;
}): ReactElement {
  const { t } = useTranslation();
  const visible = props.items.filter((item) => item.archived !== true).slice(0, 3);
  return (
    <section
      aria-label={t('home.dashboard.recentNotifications')}
      data-testid="home-recent-notifications"
      className={`${TW_CARD} overflow-hidden`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--card-border)] px-4 py-3">
        <h2 className="text-xs font-semibold text-[var(--foreground)]">
          {t('home.dashboard.recentNotifications')}
        </h2>
        <button
          type="button"
          onClick={props.onOpenNotifications}
          className="text-xs text-[var(--link)] hover:underline cursor-pointer"
        >
          {t('home.dashboard.viewAllNotifications')}
        </button>
      </div>
      {visible.length === 0 ? (
        <p className="px-4 py-3 text-xs text-[var(--muted-foreground)]">
          {t('home.dashboard.noRecentNotifications')}
        </p>
      ) : (
        <div className="divide-y divide-[var(--card-border)]">
          {visible.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                props.onSelectNotification(item);
              }}
              className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-[var(--secondary)]/70 transition-colors cursor-pointer"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`size-1.5 shrink-0 rounded-full ${
                    item.read ? 'bg-transparent' : 'bg-[var(--link)]'
                  }`}
                />
                <span className="truncate text-xs font-medium text-[var(--foreground)]">
                  {item.title}
                </span>
              </span>
              <span className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {formatNotificationRelativeTime(item.createdAtMs, props.nowMs, t)}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function HomeActiveDiscussionsCard(props: {
  readonly discussions: readonly ThreadSummary[];
  readonly onSelectDiscussion: (thread: ThreadSummary) => void;
  readonly onOpenDiscussions: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (props.discussions.length === 0) {
    return null;
  }
  return (
    <section
      aria-label={t('home.dashboard.activeDiscussions')}
      data-testid="home-active-discussions"
      className={`${TW_CARD} overflow-hidden`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--card-border)] px-4 py-3">
        <h2 className="text-xs font-semibold text-[var(--foreground)]">
          {t('home.dashboard.activeDiscussions')}
        </h2>
        <button
          type="button"
          onClick={props.onOpenDiscussions}
          className="text-xs text-[var(--link)] hover:underline cursor-pointer"
        >
          {t('rail.discussion')}
        </button>
      </div>
      <div className="divide-y divide-[var(--card-border)]">
        {props.discussions.slice(0, 4).map((thread) => (
          <button
            key={thread.id}
            type="button"
            onClick={() => {
              props.onSelectDiscussion(thread);
            }}
            className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-[var(--secondary)]/70 transition-colors cursor-pointer"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-full ${
                  thread.status === 'running' ? 'bg-[var(--success)]' : 'bg-[var(--muted-foreground)]'
                }`}
              />
              <span className="truncate text-xs font-medium text-[var(--foreground)]">
                {thread.title}
              </span>
            </span>
            <span className="shrink-0 text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {thread.relativeAge}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function gatewayHealthChipMeta(health: GatewayOnlineStatus): {
  readonly labelKey:
    | 'home.folder.gatewayOnline'
    | 'home.folder.gatewayChecking'
    | 'home.folder.gatewayOffline';
  readonly dotClass: string;
} {
  if (health === 'online') {
    return { labelKey: 'home.folder.gatewayOnline', dotClass: 'bg-[var(--success)]' };
  }
  if (health === 'checking') {
    return { labelKey: 'home.folder.gatewayChecking', dotClass: 'bg-[var(--warning)]' };
  }
  return { labelKey: 'home.folder.gatewayOffline', dotClass: 'bg-[var(--error)]' };
}

function realtimeHealthChipMeta(status: RealtimeSyncStatus | undefined): {
  readonly labelKey:
    | 'home.folder.realtimeLive'
    | 'home.folder.realtimeReconnecting'
    | 'home.folder.realtimeDisconnected';
  readonly dotClass: string;
} {
  if (status === 'live') {
    return { labelKey: 'home.folder.realtimeLive', dotClass: 'bg-[var(--success)]' };
  }
  if (status === 'connecting' || status === 'resync_required') {
    return { labelKey: 'home.folder.realtimeReconnecting', dotClass: 'bg-[var(--warning)]' };
  }
  return { labelKey: 'home.folder.realtimeDisconnected', dotClass: 'bg-[var(--muted-foreground)]' };
}

export function HomeFolderCard({
  project,
  client,
  online,
  gatewayHealth = online ? 'online' : 'offline',
  realtimeStatus,
  onReconnect,
}: {
  readonly project: ConsoleProjectItem;
  readonly client: Pick<GatewayClient, 'readProjectScopeAttempt'>;
  readonly online: boolean;
  readonly gatewayHealth?: GatewayOnlineStatus | undefined;
  readonly realtimeStatus?: RealtimeSyncStatus | undefined;
  readonly onReconnect: () => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState<ScopeReadback | 'failed' | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [reconnecting, setReconnecting] = useState(false);
  const gwChip = gatewayHealthChipMeta(gatewayHealth);
  const rtChip = realtimeHealthChipMeta(realtimeStatus);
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
  const reread = (): void => { setRefresh((n) => n + 1); };
  const reconnect = (): void => {
    setReconnecting(true);
    // Success or failure, the newest recorded attempt is what the card then shows.
    void onReconnect().finally(() => {
      setReconnecting(false);
      reread();
    });
  };
  return (
    <section aria-label={t('home.folder.title')} data-testid="home-folder-card" className={`${TW_CARD} p-4 flex flex-wrap items-center justify-between gap-3`}>
      <div className="min-w-0 space-y-0.5">
        <p className="text-xs font-semibold text-[var(--foreground)] truncate">{project.displayName}</p>
        <p className="text-[11px] font-mono text-[var(--muted-foreground)] break-all">{project.hostPath}</p>
      </div>
      <div data-testid="home-connection-health" className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--secondary)] px-2.5 py-1 text-[var(--foreground)]">
          <span aria-hidden="true" className={`size-1.5 rounded-full ${gwChip.dotClass}`} />
          <span>{t(gwChip.labelKey)}</span>
        </span>
        {realtimeStatus !== undefined ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--secondary)] px-2.5 py-1 text-[var(--muted-foreground)]">
            <span aria-hidden="true" className={`size-1.5 rounded-full ${rtChip.dotClass}`} />
            <span>{t(rtChip.labelKey)}</span>
          </span>
        ) : null}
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
          <button type="button" className={TW_BTN_SECONDARY} disabled={reconnecting} onClick={attempt === 'failed' ? reread : reconnect}>
            {t(attempt === 'failed' ? 'launcher.checkHistory' : 'launcher.reconnect')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
