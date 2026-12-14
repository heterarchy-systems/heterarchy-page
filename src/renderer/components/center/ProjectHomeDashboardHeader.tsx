import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import { FolderSettingsIcon, PlusIcon } from '../icons/MonolineIcons';

export interface ProjectHomeKpiCounts {
  readonly pendingDecisions: number;
  readonly activeWork: number;
  readonly scheduledJobs: number;
  readonly unreadNotifications: number;
}

export interface ProjectHomeDashboardHeaderProps {
  readonly displayName: string;
  readonly hostPath: string;
  readonly kpi: ProjectHomeKpiCounts;
  readonly onOpenStartScreen?: (() => void) | undefined;
  readonly onOpenInbox?: (() => void) | undefined;
  readonly onOpenNotifications?: (() => void) | undefined;
  readonly onOpenExecutions?: (() => void) | undefined;
  readonly onOpenScheduled: () => void;
  readonly onOpenProjectSettings?: (() => void) | undefined;
  readonly onQuickCreateChat?: (() => void) | undefined;
  readonly onQuickCreateDiscussion?: (() => void) | undefined;
  readonly onQuickCreateDag?: (() => void) | undefined;
  readonly onQuickCreateSchedule?: (() => void) | undefined;
}

export function ProjectHomeDashboardHeader(
  props: ProjectHomeDashboardHeaderProps,
): ReactElement {
  const { t } = useTranslation();
  const { kpi } = props;

  return (
    <div className="space-y-4">
      <header data-testid="project-home-dashboard-header" className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="truncate text-base font-semibold tracking-tight text-[var(--foreground)]">
            {t('home.dashboard.subtitle', { name: props.displayName })}
          </h1>
          <p className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
            {props.hostPath}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {props.onQuickCreateChat !== undefined ? (
            <button
              type="button"
              data-testid="home-quick-new-chat"
              onClick={props.onQuickCreateChat}
              className={`${TW_BTN_PRIMARY} cursor-pointer ${TW_FOCUS_RING}`}
            >
              <PlusIcon className="size-3.5" />
              <span>{t('home.dashboard.quickNewChat')}</span>
            </button>
          ) : null}
          {props.onQuickCreateDiscussion !== undefined ? (
            <button
              type="button"
              data-testid="home-quick-new-discussion"
              onClick={props.onQuickCreateDiscussion}
              className={`${TW_BTN_SECONDARY} cursor-pointer ${TW_FOCUS_RING}`}
            >
              <PlusIcon className="size-3.5" />
              <span>{t('home.dashboard.quickNewDiscussion')}</span>
            </button>
          ) : null}
          {props.onQuickCreateDag !== undefined ? (
            <button
              type="button"
              data-testid="home-quick-new-dag"
              onClick={props.onQuickCreateDag}
              className={`${TW_BTN_SECONDARY} cursor-pointer ${TW_FOCUS_RING}`}
            >
              <PlusIcon className="size-3.5" />
              <span>{t('home.dashboard.quickNewDag')}</span>
            </button>
          ) : null}
          {props.onQuickCreateSchedule !== undefined ? (
            <button
              type="button"
              data-testid="home-quick-new-schedule"
              onClick={props.onQuickCreateSchedule}
              className={`${TW_BTN_SECONDARY} cursor-pointer ${TW_FOCUS_RING}`}
            >
              <PlusIcon className="size-3.5" />
              <span>{t('home.dashboard.quickNewSchedule')}</span>
            </button>
          ) : null}
          {props.onOpenProjectSettings !== undefined ? (
            <button
              type="button"
              data-testid="project-home-open-settings-btn"
              onClick={props.onOpenProjectSettings}
              className={`${TW_BTN_SECONDARY} cursor-pointer ${TW_FOCUS_RING}`}
            >
              <FolderSettingsIcon className="size-3.5" />
              <span>{t('home.dashboard.folderSettings')}</span>
            </button>
          ) : null}
          {props.onOpenStartScreen !== undefined ? (
            <button
              type="button"
              data-testid="home-open-start-screen"
              onClick={props.onOpenStartScreen}
              className={`${TW_BTN_SECONDARY} text-[var(--muted-foreground)] cursor-pointer ${TW_FOCUS_RING}`}
            >
              <span>{t('home.dashboard.startScreen')}</span>
            </button>
          ) : null}
        </div>
      </header>

      <div
        data-testid="home-kpi-strip"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        <button
          type="button"
          data-testid="home-kpi-decisions"
          onClick={props.onOpenInbox}
          disabled={props.onOpenInbox === undefined}
          className={`${TW_CARD} px-4 py-3 text-left transition-colors hover:bg-[var(--secondary)]/60 cursor-pointer disabled:cursor-default ${TW_FOCUS_RING}`}
        >
          <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('home.dashboard.kpiDecisions')}
          </span>
          <span
            className={`mt-1 block font-mono text-base font-semibold tabular-nums ${
              kpi.pendingDecisions > 0 ? 'text-[var(--warning)]' : 'text-[var(--foreground)]'
            }`}
          >
            {kpi.pendingDecisions}
          </span>
        </button>

        <button
          type="button"
          data-testid="home-kpi-active-work"
          onClick={props.onOpenExecutions}
          disabled={props.onOpenExecutions === undefined}
          className={`${TW_CARD} px-4 py-3 text-left transition-colors hover:bg-[var(--secondary)]/60 cursor-pointer disabled:cursor-default ${TW_FOCUS_RING}`}
        >
          <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('home.dashboard.kpiActiveWork')}
          </span>
          <span className="mt-1 inline-flex items-center gap-2 font-mono text-base font-semibold text-[var(--foreground)] tabular-nums">
            {kpi.activeWork > 0 ? (
              <span aria-hidden="true" className="size-2 rounded-full bg-[var(--success)]" />
            ) : null}
            <span>{kpi.activeWork}</span>
          </span>
        </button>

        <button
          type="button"
          data-testid="home-kpi-schedules"
          onClick={props.onOpenScheduled}
          className={`${TW_CARD} px-4 py-3 text-left transition-colors hover:bg-[var(--secondary)]/60 cursor-pointer ${TW_FOCUS_RING}`}
        >
          <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('home.dashboard.kpiSchedules')}
          </span>
          <span className="mt-1 block font-mono text-base font-semibold text-[var(--foreground)] tabular-nums">
            {kpi.scheduledJobs}
          </span>
        </button>

        <button
          type="button"
          data-testid="home-kpi-notifications"
          onClick={props.onOpenNotifications}
          disabled={props.onOpenNotifications === undefined}
          className={`${TW_CARD} px-4 py-3 text-left transition-colors hover:bg-[var(--secondary)]/60 cursor-pointer disabled:cursor-default ${TW_FOCUS_RING}`}
        >
          <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('home.dashboard.kpiUnreadAlerts')}
          </span>
          <span
            className={`mt-1 block font-mono text-base font-semibold tabular-nums ${
              kpi.unreadNotifications > 0 ? 'text-[var(--link)]' : 'text-[var(--foreground)]'
            }`}
          >
            {kpi.unreadNotifications}
          </span>
        </button>
      </div>
    </div>
  );
}
