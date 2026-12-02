import { memo, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { en } from '../../i18n/resources/en';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import type { CliQuotaUsage } from '../../api/useCliQuotaUsage';
import { CliUsageControl } from './CliUsageControl';
import {
  DiscussionIcon,
  HomeIcon,
  NewChatPencilIcon,
  OrganizationHierarchyIcon,
  ProfilesIcon,
  ScheduledIcon,
  SettingsIcon,
  SidebarToggleIcon,
  SkillsLayersIcon,
} from '../icons/MonolineIcons';

export type RailDestination =
  | 'thread'
  | 'empty'
  | 'discussion'
  | 'scheduled'
  | 'skills'
  | 'profiles'
  | 'organization'
  | 'settings';

export type GatewayHealthTone = 'online' | 'checking' | 'offline';

export interface LeftIconRailProps {
  readonly activeView: RailDestination;
  readonly sidebarOpen: boolean;
  readonly gatewayHealth: GatewayHealthTone;
  readonly gatewayUrl?: string | undefined;
  readonly quotaUsage: CliQuotaUsage;
  readonly onToggleSidebar?: (() => void) | undefined;
  readonly onSelectView: (view: RailDestination) => void;
  readonly onOpenHealthPanel: () => void;
}

interface NavItemConfig {
  readonly id: RailDestination;
  readonly labelKey: `rail.${keyof typeof en.rail}`;
  readonly icon: (props: { readonly className?: string | undefined }) => ReactElement;
}

const NAV_ITEMS: readonly NavItemConfig[] = [
  { id: 'thread', labelKey: 'rail.home', icon: HomeIcon },
  { id: 'empty', labelKey: 'rail.newChat', icon: NewChatPencilIcon },
  { id: 'discussion', labelKey: 'rail.discussion', icon: DiscussionIcon },
  { id: 'scheduled', labelKey: 'rail.scheduled', icon: ScheduledIcon },
  { id: 'skills', labelKey: 'rail.skills', icon: SkillsLayersIcon },
  { id: 'profiles', labelKey: 'rail.profiles', icon: ProfilesIcon },
  { id: 'organization', labelKey: 'rail.organization', icon: OrganizationHierarchyIcon },
];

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

/** Far-left 48px Codex icon rail with macOS hiddenInset safe top inset. */
function LeftIconRailImpl({
  activeView,
  sidebarOpen,
  gatewayHealth,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  quotaUsage,
  onToggleSidebar,
  onSelectView,
  onOpenHealthPanel,
}: LeftIconRailProps): ReactElement {
  const { t } = useTranslation();
  const healthLabel = healthStatusLabel(t, gatewayHealth, gatewayUrl);
  return (
    <nav
      aria-label={t('rail.primaryNav')}
      className="w-12 shrink-0 bg-[var(--sidebar)] flex flex-col items-center justify-between select-none pb-3.5"
    >
      {/* Top 44px macOS traffic-light safe zone without any vertical right border */}
      <div className="w-full flex flex-col items-center">
        <div className="h-11 w-full app-drag-region shrink-0" aria-hidden="true" />

        <div className="w-full border-r border-[var(--card-border)] flex flex-col items-center gap-2 pt-1.5 app-no-drag">
          <button
            type="button"
            onClick={onToggleSidebar}
            disabled={onToggleSidebar === undefined}
            title={t('rail.toggleSidebar')}
            aria-label={t('rail.toggleSidebar')}
            aria-expanded={sidebarOpen}
            className="w-8 h-8 rounded-xl text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] flex items-center justify-center transition-colors duration-150"
          >
            <SidebarToggleIcon className="w-4 h-4" />
          </button>

          <div className="w-4 border-t border-[var(--card-border)] my-0.5" aria-hidden="true" />

          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            const IconComponent = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectView(item.id);
                }}
                title={t(item.labelKey)}
                aria-label={t(item.labelKey)}
                aria-current={isActive ? 'page' : undefined}
                className={
                  isActive
                    ? 'w-8 h-8 rounded-xl bg-[var(--secondary)] text-[var(--foreground)] flex items-center justify-center transition-colors duration-150'
                    : 'w-8 h-8 rounded-xl text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] flex items-center justify-center transition-colors duration-150'
                }
              >
                <IconComponent className="w-4 h-4" />
              </button>
            );
          })}
        </div>
      </div>

      <div className="w-full border-r border-[var(--card-border)] flex-1 flex flex-col items-center justify-end gap-2 pt-4 app-no-drag">
        <button
          type="button"
          onClick={() => {
            onSelectView('settings');
          }}
          title={t('rail.settingsTitle')}
          aria-label={t('rail.settings')}
          aria-current={activeView === 'settings' ? 'page' : undefined}
          className={
            activeView === 'settings'
              ? 'w-8 h-8 rounded-xl bg-[var(--secondary)] text-[var(--foreground)] flex items-center justify-center transition-colors duration-150'
              : 'w-8 h-8 rounded-xl text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] flex items-center justify-center transition-colors duration-150'
          }
        >
          <SettingsIcon className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenHealthPanel}
          title={healthLabel}
          aria-label={healthLabel}
          className="relative w-8 h-8 rounded-full bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] flex items-center justify-center font-mono text-[11px] font-semibold text-[var(--foreground)] transition-colors duration-150"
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
