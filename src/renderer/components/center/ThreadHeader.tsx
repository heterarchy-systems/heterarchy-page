import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FolderClosedIcon,
  SearchIcon,
  SidebarToggleIcon,
  WorkspaceToggleIcon,
} from '../icons/MonolineIcons';

export interface ThreadHeaderProps {
  readonly title: string;
  readonly sidebarOpen?: boolean | undefined;
  readonly workspacePaneOpen: boolean;
  readonly dagStudioOpen?: boolean | undefined;
  readonly workspaceToggleLabel?: string | undefined;
  readonly workspaceBadgeCount?: number | undefined;
  readonly onToggleSidebar?: (() => void) | undefined;
  readonly onOpenCommandPalette?: (() => void) | undefined;
  readonly onToggleDagStudio?: (() => void) | undefined;
  readonly onToggleWorkspacePane?: (() => void) | undefined;
}

/** Minimal Codex-style top header: sidebar list toggle + folder icon + title + quick jump + studio/workspace controls. */
export function ThreadHeader({
  title,
  sidebarOpen = true,
  workspacePaneOpen,
  dagStudioOpen = false,
  workspaceToggleLabel,
  workspaceBadgeCount,
  onToggleSidebar,
  onOpenCommandPalette,
  onToggleDagStudio,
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
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--secondary)] text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary-hover)] cursor-pointer"
          >
            <SidebarToggleIcon className="size-4" />
          </button>
        ) : null}
        <FolderClosedIcon className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" />
        <h2 className="font-medium text-sm text-[var(--foreground)] truncate">{title}</h2>
      </div>

      <div className="flex items-center gap-1.5 shrink-0 app-no-drag">
        {onOpenCommandPalette !== undefined ? (
          <button
            type="button"
            data-testid="header-open-command-palette"
            onClick={onOpenCommandPalette}
            aria-label={t('notifications.commandPalette.aria')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            <SearchIcon className="size-3" />
            <span>{t('home.dashboard.quickJump')}</span>
            <kbd className="font-mono text-[11px]">⌘K</kbd>
          </button>
        ) : null}

        {onToggleDagStudio !== undefined ? (
          <button
            type="button"
            onClick={onToggleDagStudio}
            aria-pressed={dagStudioOpen}
            data-testid="header-toggle-dag-studio"
            className={
              dagStudioOpen
                ? 'inline-flex items-center gap-1.5 rounded-lg bg-[var(--secondary)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 cursor-pointer'
                : 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer'
            }
          >
            <span>{dagStudioOpen ? t('header.backToThread') : t('header.dagStudio')}</span>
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
                ? 'inline-flex items-center gap-1.5 rounded-lg bg-[var(--secondary)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 cursor-pointer'
                : 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer'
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
