import type { ReactElement } from 'react';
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
  readonly fontScalePercent?: number | undefined;
  readonly workspaceToggleLabel?: string | undefined;
  readonly workspaceBadgeCount?: number | undefined;
  readonly onToggleSidebar?: (() => void) | undefined;
  readonly onSelectNotificationSession?:
    | ((sessionId: string, targetTurnSeq?: number) => void)
    | undefined;
  readonly onDecreaseFontScale?: (() => void) | undefined;
  readonly onResetFontScale?: (() => void) | undefined;
  readonly onIncreaseFontScale?: (() => void) | undefined;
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
  fontScalePercent = 100,
  workspaceToggleLabel,
  workspaceBadgeCount,
  onToggleSidebar,
  onSelectNotificationSession,
  onDecreaseFontScale,
  onResetFontScale,
  onIncreaseFontScale,
  onToggleDagStudio,
  onToggleSwarmStudio,
  onToggleWorkspacePane,
}: ThreadHeaderProps): ReactElement {
  return (
    <header className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--card-border)] px-4 app-drag-region">
      <div className="flex min-w-0 items-center gap-2.5 app-no-drag">
        {onToggleSidebar !== undefined ? (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? '목록 숨기기' : '목록 보기'}
            title={sidebarOpen ? '목록 숨기기' : '목록 보기'}
            data-testid="header-toggle-sidebar"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--secondary)] text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary-hover)]"
          >
            <SidebarToggleIcon className="size-4" />
          </button>
        ) : null}
        <FolderClosedIcon className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" />
        <h2 className="font-medium text-sm text-[var(--foreground)] truncate">{title}</h2>
      </div>

      <div className="flex items-center gap-2 shrink-0 app-no-drag">
        {!sidebarOpen ? (
          <SidebarNotificationBell onSelectSession={onSelectNotificationSession} />
        ) : null}

        <div
          role="group"
          aria-label="글자 크기 조절"
          className="inline-flex items-center rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] p-0.5 text-xs font-mono"
        >
          <button
            type="button"
            onClick={onDecreaseFontScale}
            aria-label="Decrease font size"
            title="글자 작게 (A-)"
            className="px-2 py-0.5 rounded-md text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[var(--foreground)] transition-colors duration-150"
          >
            A-
          </button>
          <button
            type="button"
            onClick={onResetFontScale}
            aria-label="Reset font size"
            title="기본 글자 크기"
            className="px-1.5 py-0.5 text-[11px] text-[var(--foreground)] tabular-nums hover:bg-[var(--card)] rounded-md transition-colors duration-150"
          >
            {fontScalePercent}%
          </button>
          <button
            type="button"
            onClick={onIncreaseFontScale}
            aria-label="Increase font size"
            title="글자 크게 (A+)"
            className="px-2 py-0.5 rounded-md text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[var(--foreground)] transition-colors duration-150"
          >
            A+
          </button>
        </div>

        {onToggleDagStudio !== undefined ? (
          <button
            type="button"
            onClick={onToggleDagStudio}
            aria-pressed={dagStudioOpen}
            data-testid="header-toggle-dag-studio"
            className={
              dagStudioOpen
                ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--foreground)] text-[var(--background)] font-semibold text-xs transition-colors duration-150'
                : 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--card-border)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-medium text-xs transition-colors duration-150'
            }
          >
            <span>{dagStudioOpen ? '대화 스레드 보기' : 'DAG 전용 화면'}</span>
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
                ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--foreground)] text-[var(--background)] font-semibold text-xs transition-colors duration-150'
                : 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--card-border)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-medium text-xs transition-colors duration-150'
            }
          >
            <span>{swarmStudioOpen ? '대화 스레드 보기' : 'Swarm 전용 화면'}</span>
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
                ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-medium text-xs transition-colors duration-150'
                : 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--card-border)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-medium text-xs transition-colors duration-150'
            }
          >
            <WorkspaceToggleIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
            <span>{workspaceToggleLabel ?? 'Workspace 탭'}</span>
            {workspaceBadgeCount !== undefined && workspaceBadgeCount > 0 ? (
              <span
                data-testid="header-workspace-badge-count"
                className="rounded-full bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--foreground)] tabular-nums"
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
