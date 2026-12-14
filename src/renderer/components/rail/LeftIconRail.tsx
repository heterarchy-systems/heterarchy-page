import { memo, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { en } from '../../i18n/resources/en';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import type { CliQuotaUsage } from '../../api/useCliQuotaUsage';
import { CliUsageControl } from './CliUsageControl';
import type { InboxBadgeState } from '../../app/ownerDecisionInboxState';
import {
  BellIcon,
  DiscussionIcon,
  FolderSettingsIcon,
  GitBranchForkIcon,
  HomeIcon,
  InboxIcon,
  NewChatPencilIcon,
  OrganizationHierarchyIcon,
  ProfilesIcon,
  ScheduledIcon,
  SettingsIcon,
  SidebarToggleIcon,
  SkillsLayersIcon,
} from '../icons/MonolineIcons';

export type RailDestination =
  | 'workspaces'
  | 'home'
  | 'executions'
  | 'inbox'
  | 'notifications'
  | 'thread'
  | 'empty'
  | 'discussion'
  | 'scheduled'
  | 'skills'
  | 'profiles'
  | 'organization'
  | 'project_settings'
  | 'settings';

export type GatewayHealthTone = 'online' | 'checking' | 'offline';

export interface LeftIconRailProps {
  readonly activeView: RailDestination;
  /** The selected project; without one the project block is absent. */
  readonly projectName: string | null;
  readonly sidebarOpen: boolean;
  readonly gatewayHealth: GatewayHealthTone;
  readonly gatewayUrl?: string | undefined;
  readonly quotaUsage: CliQuotaUsage;
  readonly inboxBadge?: InboxBadgeState | undefined;
  readonly notificationUnreadCount?: number | undefined;
  readonly onToggleSidebar?: (() => void) | undefined;
  readonly onSelectView: (view: RailDestination) => void;
  readonly onOpenHealthPanel: () => void;
}

interface NavItemConfig {
  readonly id: RailDestination;
  readonly labelKey: `rail.${keyof typeof en.rail}`;
  readonly icon: (props: { readonly className?: string | undefined }) => ReactElement;
}

/** Entries scoped to the selected project (`상황판` merged into unified `홈`). */
const PROJECT_ITEMS: readonly NavItemConfig[] = [
  { id: 'home', labelKey: 'rail.home', icon: HomeIcon },
  { id: 'thread', labelKey: 'rail.chat', icon: NewChatPencilIcon },
  { id: 'discussion', labelKey: 'rail.discussion', icon: DiscussionIcon },
  { id: 'executions', labelKey: 'rail.executions', icon: GitBranchForkIcon },
  { id: 'scheduled', labelKey: 'rail.scheduled', icon: ScheduledIcon },
  { id: 'organization', labelKey: 'rail.organization', icon: OrganizationHierarchyIcon },
  { id: 'project_settings', labelKey: 'rail.projectSettings', icon: FolderSettingsIcon },
];

const GLOBAL_ITEMS: readonly NavItemConfig[] = [
  { id: 'profiles', labelKey: 'rail.profiles', icon: ProfilesIcon },
  { id: 'skills', labelKey: 'rail.skills', icon: SkillsLayersIcon },
  { id: 'settings', labelKey: 'rail.settings', icon: SettingsIcon },
];

const ITEM_ACTIVE =
  `w-8 h-8 rounded-xl bg-[var(--secondary)] text-[var(--foreground)] flex items-center justify-center transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`;
const ITEM_IDLE =
  `w-8 h-8 rounded-xl text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] flex items-center justify-center transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`;

function HeterarchyMarkIcon({ className = 'w-4 h-4' }: { readonly className?: string }): ReactElement {
  return (
    <svg
      className={className}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="9" cy="4.2" r="1.7" />
      <circle cx="4.5" cy="13.2" r="1.7" />
      <circle cx="13.5" cy="13.2" r="1.7" />
      <path d="M8.1 5.7L5.4 11.7M9.9 5.7l2.7 6M6.2 13.2h5.6" />
    </svg>
  );
}

/** 대화 covers the new-chat canvas and an open thread. */
function isItemActive(item: RailDestination, activeView: RailDestination): boolean {
  return item === activeView || (item === 'thread' && activeView === 'empty');
}

function RailItems(props: {
  readonly items: readonly NavItemConfig[];
  readonly activeView: RailDestination;
  readonly onSelectView: (view: RailDestination) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      {props.items.map((item) => {
        const isActive = isItemActive(item.id, props.activeView);
        const IconComponent = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            data-testid={`nav-rail-${item.id.replace(/_/g, '-')}`}
            onClick={() => {
              props.onSelectView(item.id);
            }}
            title={t(item.labelKey)}
            aria-label={t(item.labelKey)}
            aria-current={isActive ? 'page' : undefined}
            className={isActive ? ITEM_ACTIVE : ITEM_IDLE}
          >
            <IconComponent className="w-4 h-4" />
          </button>
        );
      })}
    </>
  );
}

function healthDotClass(tone: GatewayHealthTone): string {
  switch (tone) {
    case 'online':
      return 'bg-[var(--success)]';
    case 'checking':
      return 'bg-[var(--warning)] animate-pulse';
    case 'offline':
      return 'bg-[var(--error)]';
  }
}

function healthStatusLabel(t: TFunction, tone: GatewayHealthTone, gatewayUrl: string): string {
  switch (tone) {
    case 'online':
      return t('rail.gatewayOnline', { url: gatewayUrl });
    case 'checking':
      return t('rail.gatewayChecking', { url: gatewayUrl });
    case 'offline':
      return t('rail.gatewayOffline', { url: gatewayUrl });
  }
}

function resolveInboxTooltip(t: TFunction, inboxBadge: InboxBadgeState | undefined): string {
  if (inboxBadge === undefined || inboxBadge.kind === 'unknown') {
    return t('inbox.status.unknownTooltip');
  }
  return inboxBadge.totalCount > 0
    ? t('rail.inboxCount', { count: inboxBadge.totalCount })
    : t('rail.inbox');
}

/** Far-left 48px Codex icon rail with 1-click Start Screen, 2-tier Decision Inbox & Notifications, and 6 project modes. */
function LeftIconRailImpl({
  activeView,
  projectName,
  sidebarOpen,
  gatewayHealth,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  quotaUsage,
  inboxBadge,
  notificationUnreadCount = 0,
  onToggleSidebar,
  onSelectView,
  onOpenHealthPanel,
}: LeftIconRailProps): ReactElement {
  const { t } = useTranslation();
  const healthLabel = healthStatusLabel(t, gatewayHealth, gatewayUrl);
  const inboxActive = activeView === 'inbox';
  const notificationsActive = activeView === 'notifications';
  const inboxLabel = resolveInboxTooltip(t, inboxBadge);
  const notificationsLabel =
    notificationUnreadCount > 0
      ? t('rail.notificationsCount', { count: notificationUnreadCount })
      : t('rail.notifications');

  return (
    <nav
      aria-label={t('rail.primaryNav')}
      className="w-12 shrink-0 bg-[var(--sidebar)] flex flex-col items-center justify-between select-none pb-3.5"
    >
      <div className="w-full flex flex-col items-center">
        <div className="h-11 w-full app-drag-region shrink-0" aria-hidden="true" />

        <div className="w-full border-r border-[var(--card-border)] flex flex-col items-center gap-2 pt-1.5 app-no-drag">
          <button
            type="button"
            data-testid="rail-launcher-btn"
            onClick={() => {
              onSelectView('workspaces');
            }}
            title={t('rail.startScreen')}
            aria-label={t('rail.workspaces')}
            className={`w-8 h-8 rounded-xl bg-[var(--foreground)] text-[var(--background)] hover:opacity-90 flex items-center justify-center transition-opacity duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <HeterarchyMarkIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleSidebar}
            disabled={onToggleSidebar === undefined}
            title={onToggleSidebar === undefined ? t('rail.sidebarUnavailable') : t('rail.toggleSidebar')}
            aria-label={t('rail.toggleSidebar')}
            aria-expanded={sidebarOpen}
            className={`w-8 h-8 rounded-xl text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-default flex items-center justify-center transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <SidebarToggleIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="nav-rail-inbox"
            onClick={() => {
              onSelectView('inbox');
            }}
            title={inboxLabel}
            aria-label={inboxLabel}
            aria-current={inboxActive ? 'page' : undefined}
            className={`relative ${inboxActive ? ITEM_ACTIVE : ITEM_IDLE}`}
          >
            <InboxIcon className="w-4 h-4" />
            {inboxBadge?.kind === 'unknown' ? (
              <span
                data-testid="inbox-rail-badge-unknown"
                className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[var(--secondary)] border border-[var(--card-border)] text-[11px] font-semibold leading-none text-[var(--muted-foreground)] flex items-center justify-center"
              >
                ?
              </span>
            ) : inboxBadge !== undefined && inboxBadge.totalCount > 0 ? (
              <span
                data-testid="inbox-rail-badge"
                className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[var(--warning)] text-[11px] font-semibold leading-none text-[var(--primary-foreground)] flex items-center justify-center tabular-nums"
              >
                {inboxBadge.totalCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            data-testid="nav-rail-notifications"
            onClick={() => {
              onSelectView('notifications');
            }}
            title={notificationsLabel}
            aria-label={notificationsLabel}
            aria-current={notificationsActive ? 'page' : undefined}
            className={`relative ${notificationsActive ? ITEM_ACTIVE : ITEM_IDLE}`}
          >
            <BellIcon className="w-4 h-4" />
            {notificationUnreadCount > 0 ? (
              <span
                data-testid="notifications-rail-badge"
                className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[var(--link)] text-[11px] font-semibold leading-none text-[var(--primary-foreground)] flex items-center justify-center tabular-nums"
              >
                {notificationUnreadCount > 99 ? '99+' : String(notificationUnreadCount)}
              </span>
            ) : null}
          </button>

          <div className="w-4 border-t border-[var(--card-border)] my-0.5" aria-hidden="true" />

          {projectName !== null ? (
            <div role="group" aria-label={projectName} className="flex flex-col items-center gap-2">
              <RailItems items={PROJECT_ITEMS} activeView={activeView} onSelectView={onSelectView} />
            </div>
          ) : null}
        </div>
      </div>

      <div className="w-full border-r border-[var(--card-border)] flex-1 flex flex-col items-center justify-end gap-2 pt-4 app-no-drag">
        <RailItems items={GLOBAL_ITEMS} activeView={activeView} onSelectView={onSelectView} />

        <button
          type="button"
          onClick={onOpenHealthPanel}
          title={healthLabel}
          aria-label={healthLabel}
          className={`relative w-8 h-8 rounded-full bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] flex items-center justify-center font-mono text-[11px] font-semibold text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
        >
          <span>H</span>
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[var(--sidebar)] ${healthDotClass(gatewayHealth)}`}
            aria-hidden="true"
          />
        </button>
        <CliUsageControl usage={quotaUsage} />
      </div>
    </nav>
  );
}

export const LeftIconRail = memo(LeftIconRailImpl);
