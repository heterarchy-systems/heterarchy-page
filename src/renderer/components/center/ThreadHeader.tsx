import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { SidebarNotificationBell } from '../common/NotificationCenterUi';
import {
  FolderClosedIcon,
  SidebarToggleIcon,
  WorkspaceToggleIcon,
} from '../icons/MonolineIcons';

export interface ThreadHeaderProps {
  readonly title: string;
  readonly sidebarOpen?: boolean | undefined;
  readonly workspacePaneOpen: boolean;
  readonly dagStudioOpen?: boolean | undefined;
  readonly swarmStudioOpen?: boolean | undefined;
  readonly workspaceToggleLabel?: string | undefined;
  readonly workspaceBadgeCount?: number | undefined;
  readonly onToggleSidebar?: (() => void) | undefined;
  readonly onSelectNotificationSession?:
    | ((sessionId: string, targetTurnSeq?: number) => void)
    | undefined;
  readonly onToggleDagStudio?: (() => void) | undefined;
  readonly onToggleSwarmStudio?: (() => void) | undefined;
  readonly onToggleWorkspacePane?: (() => void) | undefined;
}

/** Minimal Codex-style top header: sidebar list toggle + folder icon + title + studio/workspace controls. */
export function ThreadHeader({
  title,
  sidebarOpen = true,
  workspacePaneOpen,
  dagStudioOpen = false,
  swarmStudioOpen = false,
  workspaceToggleLabel,
  workspaceBadgeCount,
  onToggleSidebar,
  onSelectNotificationSession,
  onToggleDagStudio,
  onToggleSwarmStudio,
  onToggleWorkspacePane,
}: ThreadHeaderProps): ReactElement {
  const { t } = useTranslation();
  return (
    <header className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--card-border)] px-4 app-drag-region">
      <div className="flex min-w-0 items-center gap-2.5 app-no-drag">
        {onToggleSidebar !== undefined ? (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? t('header.hideList') : t('header.showList')}
            title={sidebarOpen ? t('header.hideList') : t('header.showList')}
            data-testid="header-toggle-sidebar"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--secondary)] text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary-hover)]"
          >
            <SidebarToggleIcon className="size-4" />
          </button>
        ) : null}
        <FolderClosedIcon className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" />
        <h2 className="font-medium text-sm text-[var(--foreground)] truncate">{title}</h2>
      </div>

      <div className="flex items-center gap-1 shrink-0 app-no-drag">
        {!sidebarOpen ? (
          <SidebarNotificationBell onSelectSession={onSelectNotificationSession} />
        ) : null}

        {onToggleDagStudio !== undefined ? (
          <button
            type="button"
            onClick={onToggleDagStudio}
            aria-pressed={dagStudioOpen}
            data-testid="header-toggle-dag-studio"
            className={
              dagStudioOpen
                ? 'inline-flex items-center gap-1.5 rounded-lg bg-[var(--secondary)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150'
                : 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
            }
          >
            <span>{dagStudioOpen ? t('header.backToThread') : t('header.dagStudio')}</span>
          </button>
        ) : null}

        {onToggleSwarmStudio !== undefined ? (
          <button
            type="button"
            onClick={onToggleSwarmStudio}
            aria-pressed={swarmStudioOpen}
            data-testid="header-toggle-swarm-studio"
            className={
              swarmStudioOpen
                ? 'inline-flex items-center gap-1.5 rounded-lg bg-[var(--secondary)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150'
                : 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
            }
          >
            <span>{swarmStudioOpen ? t('header.backToThread') : t('header.swarmStudio')}</span>
          </button>
        ) : null}

        {onToggleWorkspacePane !== undefined ? (
          <button
            type="button"
            data-testid="header-toggle-workspace-pane"
            onClick={onToggleWorkspacePane}
            aria-pressed={workspacePaneOpen}
            className={
              workspacePaneOpen
                ? 'inline-flex items-center gap-1.5 rounded-lg bg-[var(--secondary)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150'
                : 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
            }
          >
            <WorkspaceToggleIcon className="size-3.5" />
            <span>{workspaceToggleLabel ?? t('header.workspace')}</span>
            {workspaceBadgeCount !== undefined && workspaceBadgeCount > 0 ? (
              <span
                data-testid="header-workspace-badge-count"
                className="rounded-full bg-[var(--link-soft)] px-1.5 text-[11px] font-medium text-[var(--link)] tabular-nums"
              >
                {String(workspaceBadgeCount)}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>
    </header>
  );
}
