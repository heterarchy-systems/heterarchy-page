import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { ConsoleProjectItem, DagRun, ScheduledJobItem } from '../../api/types';
import type { AppNotificationItem } from '../../stores/notificationCenterStore';
import { TW_MODAL_BACKDROP } from '../../styles/twTokens';
import { SearchIcon } from '../icons/MonolineIcons';
import type { RailDestination } from '../rail/LeftIconRail';
import type { ThreadSummary } from '../types/uiModels';

export interface CommandPaletteEntry {
  readonly id: string;
  readonly group: string;
  readonly label: string;
  readonly shortcut?: string | undefined;
  readonly searchText: string;
  readonly onSelect: () => void;
}

export interface CommandPaletteProps {
  readonly open: boolean;
  readonly activeProjectName: string | null;
  readonly projects: readonly ConsoleProjectItem[];
  readonly threads: readonly ThreadSummary[];
  readonly runs: readonly DagRun[];
  readonly schedules: readonly ScheduledJobItem[];
  readonly notifications: readonly AppNotificationItem[];
  readonly onClose: () => void;
  readonly onNavigate: (view: RailDestination) => void;
  readonly onSelectProject: (projectId: string) => void;
  readonly onSelectThread: (thread: ThreadSummary) => void;
  readonly onSelectRun: (runId: string, workspaceId: string) => void;
  readonly onSelectSchedule: (scheduleId: string) => void;
  readonly onSelectNotification: (item: AppNotificationItem) => void;
}

type CommandNavLabelKey =
  | 'rail.workspaces'
  | 'rail.inbox'
  | 'rail.notifications'
  | 'rail.home'
  | 'rail.chat'
  | 'rail.discussion'
  | 'rail.executions'
  | 'rail.scheduled'
  | 'rail.organization'
  | 'rail.projectSettings'
  | 'rail.profiles'
  | 'rail.skills'
  | 'rail.settings';

function buildNavigationEntries(params: {
  readonly activeProjectName: string | null;
  readonly group: string;
  readonly label: (key: CommandNavLabelKey) => string;
  readonly onNavigate: (view: RailDestination) => void;
}): readonly CommandPaletteEntry[] {
  const { activeProjectName, group, label, onNavigate } = params;
  const prefix = activeProjectName !== null ? `${activeProjectName} › ` : '';
  const globalEntries: CommandPaletteEntry[] = [
    { id: 'nav:workspaces', group, label: label('rail.workspaces'), shortcut: '⌘0', searchText: 'workspaces start 시작 화면 워크스페이스', onSelect: () => { onNavigate('workspaces'); } },
    { id: 'nav:inbox', group, label: label('rail.inbox'), shortcut: '⌘I', searchText: 'inbox decision 결정함 승인', onSelect: () => { onNavigate('inbox'); } },
    { id: 'nav:notifications', group, label: label('rail.notifications'), shortcut: '⌘N', searchText: 'notifications alerts 알림 센터', onSelect: () => { onNavigate('notifications'); } },
  ];
  const projectEntries: CommandPaletteEntry[] =
    activeProjectName === null
      ? []
      : [
          { id: 'nav:home', group, label: `${prefix}${label('rail.home')}`, shortcut: '⌘1', searchText: `home dashboard 홈 대시보드 ${activeProjectName}`, onSelect: () => { onNavigate('home'); } },
          { id: 'nav:thread', group, label: `${prefix}${label('rail.chat')}`, shortcut: '⌘2', searchText: `chat thread 대화 채팅 ${activeProjectName}`, onSelect: () => { onNavigate('thread'); } },
          { id: 'nav:discussion', group, label: `${prefix}${label('rail.discussion')}`, shortcut: '⌘3', searchText: `discussion 토론 토론방 ${activeProjectName}`, onSelect: () => { onNavigate('discussion'); } },
          { id: 'nav:executions', group, label: `${prefix}${label('rail.executions')}`, shortcut: '⌘4', searchText: `dag runs executions 실행 ${activeProjectName}`, onSelect: () => { onNavigate('executions'); } },
          { id: 'nav:scheduled', group, label: `${prefix}${label('rail.scheduled')}`, shortcut: '⌘5', searchText: `scheduled schedules 스케줄 예약 ${activeProjectName}`, onSelect: () => { onNavigate('scheduled'); } },
          { id: 'nav:organization', group, label: `${prefix}${label('rail.organization')}`, shortcut: '⌘6', searchText: `organization teams 조직 팀 ${activeProjectName}`, onSelect: () => { onNavigate('organization'); } },
          { id: 'nav:project_settings', group, label: `${prefix}${label('rail.projectSettings')}`, shortcut: '⌘7', searchText: `project folder settings mcp 폴더 설정 ${activeProjectName}`, onSelect: () => { onNavigate('project_settings'); } },
        ];
  const tailEntries: CommandPaletteEntry[] = [
    { id: 'nav:profiles', group, label: label('rail.profiles'), searchText: 'profiles agent 프로필', onSelect: () => { onNavigate('profiles'); } },
    { id: 'nav:skills', group, label: label('rail.skills'), searchText: 'skills packages 스킬 패키지', onSelect: () => { onNavigate('skills'); } },
    { id: 'nav:settings', group, label: label('rail.settings'), searchText: 'settings global mcp 전역 설정', onSelect: () => { onNavigate('settings'); } },
  ];
  return [...globalEntries, ...projectEntries, ...tailEntries];
}

function buildItemEntries(
  props: CommandPaletteProps,
  labels: {
    readonly wsGroup: string;
    readonly chatGroup: string;
    readonly discGroup: string;
    readonly dagGroup: string;
    readonly schedGroup: string;
    readonly notifGroup: string;
    readonly switchWsLabel: (name: string) => string;
  },
): readonly CommandPaletteEntry[] {
  const wsEntries = props.projects.map(
    (project): CommandPaletteEntry => ({
      id: `ws:${project.projectId}`,
      group: labels.wsGroup,
      label: labels.switchWsLabel(project.displayName),
      searchText: `${project.displayName} ${project.hostPath}`,
      onSelect: () => { props.onSelectProject(project.projectId); },
    }),
  );
  const threadEntries = props.threads.slice(0, 16).map(
    (thread): CommandPaletteEntry => ({
      id: `thread:${thread.id}`,
      group: thread.kind === 'discussion' ? labels.discGroup : labels.chatGroup,
      label: thread.title,
      searchText: `${thread.title} ${thread.kind ?? ''}`,
      onSelect: () => { props.onSelectThread(thread); },
    }),
  );
  const runEntries = props.runs.slice(0, 12).map(
    (run): CommandPaletteEntry => ({
      id: `run:${run.dagRunId}`,
      group: labels.dagGroup,
      label: run.title,
      shortcut: run.state,
      searchText: `${run.title} ${run.dagRunId} ${run.state}`,
      onSelect: () => { props.onSelectRun(run.dagRunId, run.workspaceId); },
    }),
  );
  const scheduleEntries = props.schedules.slice(0, 10).map(
    (job): CommandPaletteEntry => ({
      id: `sched:${job.scheduleId}`,
      group: labels.schedGroup,
      label: job.title,
      shortcut: job.frequencyLabel,
      searchText: `${job.title} ${job.frequencyLabel}`,
      onSelect: () => { props.onSelectSchedule(job.scheduleId); },
    }),
  );
  const notifEntries = props.notifications
    .filter((item) => item.archived !== true)
    .slice(0, 8)
    .map(
      (item): CommandPaletteEntry => ({
        id: `notif:${item.id}`,
        group: labels.notifGroup,
        label: item.title,
        searchText: `${item.title} ${item.body} ${item.category}`,
        onSelect: () => { props.onSelectNotification(item); },
      }),
    );
  return [...wsEntries, ...threadEntries, ...runEntries, ...scheduleEntries, ...notifEntries];
}

const FOCUSABLE_SELECTOR =
  'input:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

function trapDialogTabFocus(
  event: KeyboardEvent<HTMLDivElement>,
  container: HTMLDivElement | null,
): void {
  if (container === null) {
    return;
  }
  const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  event.preventDefault();
  if (focusables.length === 0) {
    return;
  }
  const activeEl = document.activeElement;
  const currentIndex = activeEl instanceof HTMLElement ? focusables.indexOf(activeEl) : -1;
  const delta = event.shiftKey ? -1 : 1;
  const nextIndex =
    currentIndex === -1
      ? event.shiftKey
        ? focusables.length - 1
        : 0
      : (currentIndex + delta + focusables.length) % focusables.length;
  focusables[nextIndex]?.focus();
}

function CommandPaletteDialog(props: CommandPaletteProps): ReactElement {
  const { onClose } = props;
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const dialogNode = dialogRef.current;
    const activeAtOpen = document.activeElement;
    previouslyFocusedRef.current = activeAtOpen instanceof HTMLElement ? activeAtOpen : null;
    inputRef.current?.focus();
    const handleGlobalEscape = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleGlobalEscape);
    return () => {
      window.removeEventListener('keydown', handleGlobalEscape);
      const restoreTarget = previouslyFocusedRef.current;
      previouslyFocusedRef.current = null;
      const activeNow = document.activeElement;
      const focusInsideOrReset =
        activeNow === null ||
        activeNow === document.body ||
        dialogNode?.contains(activeNow) === true;
      if (restoreTarget !== null && restoreTarget.isConnected && focusInsideOrReset) {
        restoreTarget.focus();
      }
    };
  }, [onClose]);

  const allEntries = useMemo(() => {
    const navEntries = buildNavigationEntries({
      activeProjectName: props.activeProjectName,
      group: t('notifications.commandPalette.groupNavigate'),
      label: (key) => t(key),
      onNavigate: props.onNavigate,
    });
    const itemEntries = buildItemEntries(props, {
      wsGroup: t('notifications.commandPalette.groupWorkspace'),
      chatGroup: t('notifications.commandPalette.groupChat'),
      discGroup: t('notifications.commandPalette.groupDiscussion'),
      dagGroup: t('notifications.commandPalette.groupDag'),
      schedGroup: t('notifications.commandPalette.groupSchedule'),
      notifGroup: t('notifications.commandPalette.groupNotification'),
      switchWsLabel: (name) => t('notifications.commandPalette.switchWorkspace', { name }),
    });
    return [...navEntries, ...itemEntries];
  }, [props, t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length === 0) {
      return allEntries;
    }
    return allEntries.filter((entry) =>
      `${entry.group} ${entry.label} ${entry.searchText}`.toLowerCase().includes(q),
    );
  }, [allEntries, query]);

  const boundedIndex = filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  const runEntry = (entry: CommandPaletteEntry): void => {
    props.onClose();
    entry.onSelect();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Tab') {
      trapDialogTabFocus(event, dialogRef.current);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      props.onClose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => Math.min(prev + 1, Math.max(0, filtered.length - 1)));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => Math.max(prev - 1, 0));
      return;
    }
    if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
      const selected = filtered[boundedIndex];
      if (selected !== undefined) {
        event.preventDefault();
        runEntry(selected);
      }
    }
  };

  return (
    <div
      data-testid="command-palette-backdrop"
      className={`${TW_MODAL_BACKDROP} items-start pt-20`}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          props.onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('notifications.commandPalette.aria')}
        data-testid="command-palette-dialog"
        onKeyDown={handleKeyDown}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-modal)] text-xs"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--card-border)] px-4 py-3">
          <SearchIcon className="size-4 shrink-0 text-[var(--muted-foreground)]" />
          <input
            ref={inputRef}
            type="text"
            data-testid="command-palette-input"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            placeholder={t('notifications.commandPalette.placeholder')}
            aria-label={t('notifications.commandPalette.aria')}
            className="flex-1 bg-transparent text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
          />
          <kbd className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
            ESC
          </kbd>
        </div>

        <div
          role="listbox"
          data-testid="command-palette-list"
          className="codex-scroll max-h-80 overflow-y-auto p-1.5 space-y-0.5"
        >
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-[var(--muted-foreground)]">
              {t('notifications.commandPalette.empty')}
            </p>
          ) : (
            filtered.map((entry, idx) => {
              const isHighlighted = idx === boundedIndex;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  data-testid={`command-palette-item-${entry.id}`}
                  onMouseEnter={() => { setActiveIndex(idx); }}
                  onFocus={() => { setActiveIndex(idx); }}
                  onClick={() => { runEntry(entry); }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                    isHighlighted
                      ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                      : 'text-[var(--foreground)] hover:bg-[var(--secondary)]/70'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded-full bg-[var(--sidebar)] border border-[var(--card-border)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]">
                      {entry.group}
                    </span>
                    <span className="truncate font-medium">{entry.label}</span>
                  </span>
                  {entry.shortcut !== undefined ? (
                    <span className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)]">
                      {entry.shortcut}
                    </span>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function CommandPalette(props: CommandPaletteProps): ReactElement | null {
  if (!props.open) {
    return null;
  }
  return <CommandPaletteDialog {...props} />;
}
