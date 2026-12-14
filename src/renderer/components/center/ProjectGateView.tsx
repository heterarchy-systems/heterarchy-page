import { useState, type DragEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConsoleProjectItem } from '../../api/types';
import type { InboxBadgeState } from '../../app/ownerDecisionInboxState';
import type { ProjectListState } from '../../app/projectSelection';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import {
  ArrowRightIcon, BellIcon, FolderClosedIcon, InboxIcon, PlusIcon, RefreshIcon, SearchIcon, SettingsIcon, TrashIcon,
} from '../icons/MonolineIcons';
import logo from '../icons/heterarchy.png';

interface ProjectGateViewProps {
  readonly projects: ProjectListState;
  readonly recentId: string | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly vanished: boolean;
  readonly readFailed: boolean;
  readonly inboxBadge: InboxBadgeState;
  readonly notificationUnreadCount?: number | undefined;
  readonly gatewayHealth: 'online' | 'checking' | 'offline';
  readonly gatewayUrl: string;
  readonly onBrowseOffline: () => void;
  readonly onOpen: (projectId: string) => void;
  readonly onDelete: (project: ConsoleProjectItem) => void;
  readonly onSettings: () => void;
  readonly onInbox: () => void;
  readonly onNotifications?: (() => void) | undefined;
  readonly onPickWorkspace: () => void;
  readonly onDropFolder: ((file: File) => void) | null;
  readonly onRetry: () => void;
}

const quiet = 'text-[var(--muted-foreground)]';
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--link)]';
const utility = `app-no-drag inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--secondary)] ${quiet} ${focus}`;

function WorkspaceRow({ project, recent, busy, onOpen, onDelete }: {
  readonly project: ConsoleProjectItem;
  readonly recent: boolean;
} & Pick<ProjectGateViewProps, 'busy' | 'onOpen' | 'onDelete'>): ReactElement {
  const { t } = useTranslation();
  return (
    <li className="group flex items-center rounded-2xl border border-[var(--card-border)] bg-[var(--card)] transition-colors hover:border-[var(--muted-foreground)] focus-within:border-[var(--link)]">
      <button type="button" disabled={busy} onClick={() => { onOpen(project.projectId); }}
        data-testid={`open-workspace-${project.projectId}`} title={project.hostPath}
        aria-label={t('launcher.open', { name: project.displayName })}
        className={`flex min-w-0 flex-1 items-center gap-4 rounded-2xl p-4 text-left sm:gap-5 sm:p-6 ${focus}`}>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--link-soft)] text-[var(--link)]">
          <FolderClosedIcon className="size-7" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="truncate text-base font-semibold">{project.displayName}</span>
            {recent ? <span className={`rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] ${quiet}`}>{t('launcher.recent')}</span> : null}
          </span>
          <span className={`mt-1 block break-all text-xs leading-relaxed ${quiet}`}>{project.hostPath}</span>
        </span>
        <ArrowRightIcon className={`hidden size-4 shrink-0 sm:block group-hover:text-[var(--link)] ${quiet}`} />
      </button>
      <span className="h-5 border-l border-[var(--card-border)]" aria-hidden="true" />
      <button type="button" disabled={busy} onClick={() => { onDelete(project); }}
        data-testid={`remove-workspace-${project.projectId}`}
        aria-label={t('launcher.removeNamed', { name: project.displayName })}
        title={t('launcher.removeNamed', { name: project.displayName })}
        className={`mx-2 flex size-9 shrink-0 items-center justify-center rounded-xl hover:bg-[var(--error-soft)] hover:text-[var(--error)] sm:mx-3 ${quiet} ${focus}`}>
        <TrashIcon className="size-4" />
      </button>
    </li>
  );
}

function WorkspaceList(props: ProjectGateViewProps & { readonly listed: readonly ConsoleProjectItem[] }): ReactElement {
  const { t } = useTranslation();
  const [filter, setFilter] = useState('');
  const searchable = props.listed.length > 6;
  const search = searchable ? filter.trim().toLocaleLowerCase() : '';
  const visible = props.listed.filter((item) =>
    [item.displayName, item.hostPath].some((field) => field.toLocaleLowerCase().includes(search)),
  );
  const ordered = [...visible].sort((a, b) => Number(b.projectId === props.recentId) - Number(a.projectId === props.recentId));
  return (
    <>
      {searchable ? (
        <label className={`flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2 focus-within:border-[var(--link)] ${quiet}`}>
          <SearchIcon />
          <input type="search" value={filter} onChange={(event) => { setFilter(event.target.value); }}
            aria-label={t('launcher.search')} placeholder={t('launcher.search')}
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--foreground)] outline-none" />
        </label>
      ) : null}
      <ul className="space-y-3" aria-label={t('launcher.list')}>
        {ordered.map((project) => (
          <WorkspaceRow key={project.projectId} project={project} recent={project.projectId === props.recentId}
            busy={props.busy} onOpen={props.onOpen} onDelete={props.onDelete} />
        ))}
      </ul>
      {visible.length === 0 ? <p role="status" className={`py-5 text-center text-sm ${quiet}`}>{t('sidebar.noMatches')}</p> : null}
    </>
  );
}

function RegistrationStatus(props: ProjectGateViewProps): ReactElement | null {
  const { t } = useTranslation();
  if (props.gatewayHealth !== 'offline') return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="status" className="text-sm text-[var(--error)]">{t('gateway.disconnected', { url: props.gatewayUrl })}</p>
      <button type="button" className={TW_BTN_SECONDARY} onClick={props.onBrowseOffline}>
        <FolderClosedIcon />{t('sidebar.createProject')}
      </button>
    </div>
  );
}

function LauncherHeader(props: ProjectGateViewProps): ReactElement {
  const { t } = useTranslation();
  return (
    <header className="app-drag-region flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] py-3 pr-5">
      <div aria-hidden="true" className="w-24 shrink-0" />
      <div className="flex min-w-fit flex-1 items-center gap-2">
        <img src={logo} alt="" className="size-9" />
        <span className="text-base font-semibold tracking-tight">Heterarchy</span>
      </div>
      <nav className="ml-auto flex flex-wrap items-center gap-1" aria-label={t('launcher.global')}>
        <button type="button" className={utility} onClick={props.onInbox} disabled={props.busy}>
          <InboxIcon />{t('rail.inbox')}
          {props.inboxBadge.kind === 'loaded' && props.inboxBadge.totalCount > 0 ? (
            <span className="rounded-full bg-[var(--warning)] px-1.5 font-mono text-[11px] tabular-nums text-[var(--primary-foreground)]">{props.inboxBadge.totalCount}</span>
          ) : null}
        </button>
        {props.onNotifications !== undefined ? (
          <button type="button" data-testid="launcher-notifications-btn" className={utility} onClick={props.onNotifications} disabled={props.busy}>
            <BellIcon />{t('rail.notifications')}
            {(props.notificationUnreadCount ?? 0) > 0 ? (
              <span className="rounded-full bg-[var(--link)] px-1.5 font-mono text-[11px] tabular-nums text-[var(--primary-foreground)]">
                {props.notificationUnreadCount}
              </span>
            ) : null}
          </button>
        ) : null}
        <button type="button" className={utility} onClick={props.onSettings} disabled={props.busy}>
          <SettingsIcon />{t('launcher.settings')}
        </button>
      </nav>
    </header>
  );
}

function WorkspaceFeedback(props: ProjectGateViewProps): ReactElement {
  const { t } = useTranslation();
  const failed = props.projects.status === 'failed' || props.readFailed;
  return (
    <>
      <RegistrationStatus {...props} />
      {props.projects.status === 'ready' && !failed && props.projects.projects.length === 0 ? <p role="status" className={`text-sm ${quiet}`}>{t('projects.switcher.none')}</p> : null}
      {props.vanished ? <p role="status" className={`text-sm ${quiet}`}>{t('projects.switcher.vanished')}</p> : null}
      {props.projects.status === 'loading' ? <p role="status" className={`text-sm ${quiet}`}>{t('projects.gate.loading')}</p> : null}
      {failed ? <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-sm text-[var(--error)]">{t('projects.gate.failed')}</p>
        <button type="button" onClick={props.onRetry} className={TW_BTN_SECONDARY}><RefreshIcon />{t('projects.gate.retry')}</button>
      </div> : null}
      {props.error !== null ? <p role="alert" className="text-sm text-[var(--error)]">{props.error}</p> : null}
    </>
  );
}

export function ProjectGateView(props: ProjectGateViewProps): ReactElement {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState(false);
  const listed = props.projects.status === 'ready' ? props.projects.projects : [];
  const failed = props.projects.status === 'failed' || props.readFailed;
  const ready = props.projects.status === 'ready' && !failed;
  const canDrop = ready && props.onDropFolder !== null && !props.busy;
  const drag = (event: DragEvent<HTMLElement>): void => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = canDrop ? 'copy' : 'none';
    setDragging(canDrop);
  };
  const drop = (event: DragEvent<HTMLElement>): void => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files.item(0);
    if (canDrop && file !== null) props.onDropFolder(file);
  };
  return (
    <main data-testid="project-gate" aria-labelledby="project-gate-title"
      onDragOver={drag} onDragLeave={() => { setDragging(false); }} onDrop={drop}
      className={`flex h-full w-full flex-col text-[var(--foreground)] ${dragging ? 'bg-[var(--link-soft)]' : 'bg-[var(--background)]'}`}>
      <LauncherHeader {...props} />
      <div className="codex-scroll min-h-0 flex-1 overflow-y-auto px-5 sm:px-8">
        <div className="mx-auto w-full max-w-6xl space-y-6 py-8 lg:mt-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <h1 id="project-gate-title" className="text-base font-semibold tracking-tight">{t('projects.gate.firstRunTitle')}</h1>
              {ready ? <p className={`text-sm ${quiet}`}>{t(listed.length > 0 ? 'launcher.subtitle' : 'projects.gate.firstRunBody')}</p> : null}
            </div>
            {ready ? (
              <button type="button" className={`${TW_BTN_PRIMARY} min-h-9 ${focus}`} disabled={props.busy} onClick={props.onPickWorkspace}>
                <PlusIcon /><span>{t(props.busy ? 'projects.gate.registering' : 'launcher.add')}</span>
              </button>
            ) : null}
          </div>
          <WorkspaceFeedback {...props} />
          {listed.length > 0 ? <WorkspaceList {...props} busy={props.busy || failed} listed={listed} /> : null}
          {ready && props.onDropFolder !== null ? (
            <div className={`rounded-2xl border border-dashed px-5 py-5 text-center text-xs ${dragging ? 'border-[var(--link)] text-[var(--link)]' : 'border-[var(--border)] ' + quiet}`}>
              {t('projects.gate.dropHint')}
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
