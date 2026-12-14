import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNow } from '../center/missions/useNow';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { BellIcon, CheckIcon } from '../icons/MonolineIcons';
import type { AppNotificationItem } from '../../stores/notificationCenterStore';
import {
  NOTIFICATION_TRIAGE_TABS,
  type NotificationTriageTab,
} from '../../stores/notificationTriageModel';
import {
  formatNotificationRelativeTime,
  notificationCategoryMeta,
} from './notificationVisuals';

export interface NotificationMasterListProps {
  readonly items: readonly AppNotificationItem[];
  readonly selectedId: string | null;
  readonly activeTab: NotificationTriageTab;
  readonly unreadCount: number;
  readonly readActiveCount: number;
  readonly archivedCount: number;
  readonly showArchived: boolean;
  readonly workspaceOnly: boolean;
  readonly activeWorkspaceName: string | null;
  readonly workspaceNameById: ReadonlyMap<string, string>;
  readonly nowMs?: number | undefined;
  readonly onChangeTab: (tab: NotificationTriageTab) => void;
  readonly onToggleWorkspaceOnly: (next: boolean) => void;
  readonly onToggleShowArchived: () => void;
  readonly onMarkAllRead: () => void;
  readonly onArchiveRead: () => void;
  readonly onSelectItem: (item: AppNotificationItem) => void;
  readonly onArchiveItem: (id: string) => void;
}

function NotificationMasterRow(props: {
  readonly item: AppNotificationItem;
  readonly isSelected: boolean;
  readonly workspaceLabel: string | null;
  readonly nowMs: number;
  readonly showArchived: boolean;
  readonly onSelect: () => void;
  readonly onArchive: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { item, isSelected, workspaceLabel, nowMs, showArchived } = props;
  const cat = notificationCategoryMeta(item.category);

  return (
    <div
      data-testid={`notification-triage-row-${item.id}`}
      data-unread={item.read ? 'false' : 'true'}
      className={`group relative rounded-xl transition-colors duration-150 ${
        isSelected ? 'bg-[var(--secondary)]' : 'hover:bg-[var(--secondary)]/70'
      }`}
    >
      <button
        type="button"
        aria-current={isSelected ? 'true' : undefined}
        onClick={props.onSelect}
        className={`w-full px-2.5 py-2.5 rounded-xl text-left space-y-1.5 cursor-pointer ${TW_FOCUS_RING}`}
      >
        <div className="flex items-start gap-2 pr-5">
          <span
            aria-hidden="true"
            className={`mt-1.5 size-2 rounded-full shrink-0 ${
              item.read ? 'border border-[var(--border)] bg-transparent' : 'bg-[var(--link)]'
            }`}
          />
          <span
            className={`text-xs leading-snug line-clamp-2 ${
              item.read
                ? 'font-normal text-[var(--muted-foreground)]'
                : 'font-semibold text-[var(--foreground)]'
            }`}
          >
            {item.title}
          </span>
        </div>

        <div className="flex items-center justify-between gap-1.5 pl-4 text-[11px]">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <span className={`px-1.5 py-0.5 rounded-lg font-medium shrink-0 leading-none ${cat.badgeClass}`}>
              {t(cat.labelKey)}
            </span>
            {item.epochNumber !== undefined ? (
              <span
                data-testid={`notification-epoch-${item.id}`}
                className="px-1.5 py-0.5 rounded-lg bg-[var(--card)] border border-[var(--card-border)] font-mono font-medium text-[var(--foreground)] leading-none tabular-nums shrink-0"
              >
                {`E${String(item.epochNumber)}`}
              </span>
            ) : null}
            {workspaceLabel !== null ? (
              <span className="truncate text-[var(--muted-foreground)]">{workspaceLabel}</span>
            ) : null}
          </span>
          <span className="shrink-0 font-mono text-[var(--muted-foreground)] tabular-nums">
            {formatNotificationRelativeTime(item.createdAtMs, nowMs, t)}
          </span>
        </div>
      </button>

      {!showArchived ? (
        <button
          type="button"
          data-testid={`notification-row-archive-${item.id}`}
          aria-label={t('notifications.triage.archiveAction')}
          title={t('notifications.triage.archiveAction')}
          onClick={props.onArchive}
          className={`absolute top-2 right-2 p-1 rounded-lg text-[var(--muted-foreground)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--card)] hover:text-[var(--foreground)] transition-opacity cursor-pointer ${TW_FOCUS_RING}`}
        >
          <CheckIcon className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

export function NotificationMasterList(props: NotificationMasterListProps): ReactElement {
  const { t } = useTranslation();
  const liveNowMs = useNow();
  const resolvedNowMs = props.nowMs ?? liveNowMs;

  return (
    <div data-testid="notifications-master-list" className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="space-y-2 px-1">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="notifications-bulk-mark-all-read"
              disabled={props.unreadCount === 0}
              onClick={props.onMarkAllRead}
              className={`px-2 py-1 rounded-lg text-[11px] font-medium text-[var(--link)] hover:bg-[var(--link-soft)] disabled:opacity-40 cursor-pointer disabled:cursor-default ${TW_FOCUS_RING}`}
            >
              {t('notifications.markAllRead')}
            </button>
            <button
              type="button"
              data-testid="notifications-bulk-archive-read"
              disabled={props.readActiveCount === 0}
              onClick={props.onArchiveRead}
              className={`px-2 py-1 rounded-lg text-[11px] font-medium text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-40 cursor-pointer disabled:cursor-default ${TW_FOCUS_RING}`}
            >
              {t('notifications.triage.archiveRead')}
            </button>
          </div>
          {props.archivedCount > 0 || props.showArchived ? (
            <button
              type="button"
              data-testid="notifications-toggle-archived"
              onClick={props.onToggleShowArchived}
              className={`px-2 py-1 rounded-lg text-[11px] font-medium text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer tabular-nums ${TW_FOCUS_RING}`}
            >
              {props.showArchived
                ? t('notifications.triage.backToActive')
                : t('notifications.triage.showArchived', { count: props.archivedCount })}
            </button>
          ) : null}
        </div>

        <div
          role="tablist"
          aria-label={t('notifications.triage.title')}
          className="flex flex-wrap items-center gap-1"
        >
          {NOTIFICATION_TRIAGE_TABS.map((tab) => {
            const selected = props.activeTab === tab;
            const suffix = tab === 'unread' && props.unreadCount > 0 ? ` ${String(props.unreadCount)}` : '';
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                data-testid={`notifications-tab-${tab}`}
                aria-selected={selected}
                onClick={() => {
                  props.onChangeTab(tab);
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] transition-colors cursor-pointer tabular-nums ${TW_FOCUS_RING} ${
                  selected
                    ? 'bg-[var(--foreground)] text-[var(--background)] font-medium'
                    : 'bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {`${t(`notifications.triage.tab.${tab}`)}${suffix}`}
              </button>
            );
          })}
        </div>

        {props.activeWorkspaceName !== null ? (
          <label className="flex items-center justify-between gap-2 px-1 text-[11px] text-[var(--muted-foreground)] cursor-pointer">
            <span className="truncate">
              {t('notifications.triage.workspaceOnly', { name: props.activeWorkspaceName })}
            </span>
            <input
              type="checkbox"
              data-testid="notifications-workspace-only-toggle"
              checked={props.workspaceOnly}
              onChange={(event) => {
                props.onToggleWorkspaceOnly(event.target.checked);
              }}
              className="accent-[var(--foreground)] rounded"
            />
          </label>
        ) : null}
      </div>

      <div className="codex-scroll min-h-0 flex-1 overflow-y-auto space-y-1">
        {props.items.length === 0 ? (
          <div
            data-testid="notifications-master-empty"
            className="flex flex-col items-center justify-center gap-1.5 px-3 py-8 text-center text-xs text-[var(--muted-foreground)]"
          >
            <BellIcon className="size-5 opacity-55" />
            <p className="font-medium text-[var(--foreground)]">
              {t(
                props.showArchived
                  ? 'notifications.triage.emptyArchivedTitle'
                  : props.activeTab === 'unread'
                    ? 'notifications.emptyUnread'
                    : 'notifications.empty',
              )}
            </p>
          </div>
        ) : (
          props.items.map((item) => {
            const wsKey = item.workspaceId ?? item.projectId ?? '';
            const workspaceLabel = wsKey.length > 0 ? (props.workspaceNameById.get(wsKey) ?? null) : null;
            return (
              <NotificationMasterRow
                key={item.id}
                item={item}
                isSelected={props.selectedId === item.id}
                workspaceLabel={workspaceLabel}
                nowMs={resolvedNowMs}
                showArchived={props.showArchived}
                onSelect={() => {
                  props.onSelectItem(item);
                }}
                onArchive={() => {
                  props.onArchiveItem(item.id);
                }}
              />
            );
          })
        )}
      </div>
    </div>
  );
}
