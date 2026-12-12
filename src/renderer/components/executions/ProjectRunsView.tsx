import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { GatewayClient } from '../../api/gatewayClient';
import type { ConsoleProjectItem, DagRun } from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import { dagRunStateLabelKey } from '../common/dagRunStateLabels';
import { ArrowRightIcon, RefreshIcon } from '../icons/MonolineIcons';
import { readRunEvents, type RunEventWindow } from './runEvents';

interface ProjectRunsProps {
  readonly project: ConsoleProjectItem;
  readonly client: Pick<GatewayClient, 'listDagRuns' | 'listDagRunEvents'>;
  readonly online: boolean;
  readonly onOpen: (id: string, workspaceId: string) => void;
}

const LIMIT = 128;
const GROUPS = ['active', 'review', 'finished'] as const;
type Group = (typeof GROUPS)[number];
const muted = 'text-[var(--muted-foreground)]';
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--foreground)]';
const numeric = 'font-mono text-[11px] tabular-nums';

function groupOf(run: DagRun): Group {
  if (run.state === 'HUMAN_REVIEW' || run.state === 'CANDIDATE_READY') return 'review';
  return run.state === 'SETTLED' || run.state === 'ABORTED' ? 'finished' : 'active';
}

function date(ms: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'medium' }).format(ms);
}

interface Snapshot {
  readonly runs: readonly DagRun[];
  readonly at: number;
}

function useRunList({ client, project, online }: ProjectRunsProps) {
  const [list, setList] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const workspace = project.workspaceId;
  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    const load = async (): Promise<void> => {
      try {
        const runs = await client.listDagRuns(workspace, LIMIT, signal);
        if (signal.aborted) return;
        setList({ runs: [...runs].sort((a, b) => b.updatedAtMs - a.updatedAtMs), at: Date.now() });
        setFailed(false);
      } catch {
        if (!signal.aborted) setFailed(true);
      }
      if (!signal.aborted) timer = setTimeout(() => { void load(); }, 15_000);
    };
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [client, online, workspace, version]);
  return { list, stale: failed || !online, refresh: () => { setVersion((value) => value + 1); } };
}

interface DetailProps {
  readonly run: DagRun;
  readonly client: ProjectRunsProps['client'];
  readonly online: boolean;
  readonly checked: number;
  readonly onOpen: ProjectRunsProps['onOpen'];
}

function RunEvents({ run, client, online, checked }: DetailProps): ReactElement {
  const { t, i18n } = useTranslation();
  const [events, setEvents] = useState<RunEventWindow | null>(null);
  const last = useRef<RunEventWindow | null>(null);
  const [failed, setFailed] = useState(false);
  const [request, setRequest] = useState(0);
  const manual = useRef(false);
  useEffect(() => {
    if (!online || (last.current?.more === true && !manual.current)) return;
    const controller = new AbortController();
    const { signal } = controller;
    void readRunEvents(client, run, last.current?.entries ?? [], signal).then((updated) => {
      if (signal.aborted) return;
      manual.current = false;
      last.current = updated;
      setEvents(updated);
      setFailed(false);
    }).catch(() => {
      if (!signal.aborted) {
        last.current = null;
        setFailed(true);
      }
    });
    return () => { controller.abort(); };
  }, [client, online, run, checked, request]);
  const retry = (): void => { manual.current = true; setRequest((value) => value + 1); };
  return (
    <section aria-label={t('executions.activity')} className="space-y-3">
      <h3 className="text-sm font-semibold">{t('executions.activity')}</h3>
      {failed ? <p role="alert" className="text-xs text-[var(--error)]">{t('executions.eventFailure')}</p> : null}
      {events === null && !failed && online ? <p role="status">{t('common.loading')}</p> : null}
      {events?.entries.length === 0 ? <p className={muted}>{t('executions.noEvents')}</p> : null}
      <ol className="space-y-4">
        {events?.entries.map((event) => (
          <li key={event.seq} className="border-l-2 border-[var(--card-border)] pl-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="break-all font-medium">{event.authorName}</span>
              <span className={`${numeric} ${muted}`}>#{event.seq} · {date(event.createdAtMs, i18n.language)}</span>
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed">{event.body}</p>
          </li>
        ))}
      </ol>
      {events?.more === true || failed ? (
        <button type="button" className={TW_BTN_SECONDARY} onClick={retry} disabled={!online}>
          {t(failed ? 'common.retry' : 'executions.next')}
        </button>
      ) : null}
    </section>
  );
}

function RunDetail(props: DetailProps): ReactElement {
  const { t, i18n } = useTranslation();
  const { run } = props;
  return (
    <article className="min-w-0 space-y-5 px-5 py-4 text-xs">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="min-w-0 flex-1 break-words text-base font-semibold">{run.title}</h2>
        <button type="button" disabled={!props.online} onClick={() => { props.onOpen(run.dagRunId, run.workspaceId); }}
          className={`${TW_BTN_PRIMARY} ${focus}`}>
          {t('executions.studio')} <ArrowRightIcon className="size-3.5" />
        </button>
      </header>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 border-b border-[var(--card-border)] pb-4">
        <dt className={muted}>{t('executions.run')}</dt><dd className={`${numeric} break-all`}>{run.dagRunId}</dd>
        <dt className={muted}>{t('executions.created')}</dt><dd className={numeric}>{date(run.createdAtMs, i18n.language)}</dd>
        <dt className={muted}>{t('executions.updated')}</dt><dd className={numeric}>{date(run.updatedAtMs, i18n.language)}</dd>
        <dt className={muted}>{t('executions.turns')}</dt><dd className={numeric}>{run.totalTurnsUsed} / {run.maxTotalTurns}</dd>
      </dl>
      <RunEvents {...props} />
    </article>
  );
}

function RunList({ runs, selected, select }: {
  readonly runs: readonly DagRun[];
  readonly selected: DagRun;
  readonly select: (run: DagRun) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <nav aria-label={t('executions.list')} className="space-y-4 p-3">
      {GROUPS.map((group) => {
        const items = runs.filter((run) => groupOf(run) === group);
        if (items.length === 0) return null;
        return (
          <section key={group}>
            <h2 className={`px-3 py-1 text-[11px] font-semibold ${muted}`}>
              {t(`executions.${group}`)} <span className={numeric}>{items.length}</span>
            </h2>
            {items.map((run) => (
              <button key={run.dagRunId} type="button" aria-current={selected === run ? 'true' : undefined}
                onClick={() => { select(run); }}
                className={`block w-full space-y-1 rounded-xl px-3 py-2 text-left hover:bg-[var(--secondary)] aria-current:bg-[var(--secondary)] ${focus}`}>
                <span className="block truncate text-sm font-medium">{run.title}</span>
                <span className={`flex flex-wrap justify-between gap-x-2 text-[11px] ${muted}`}>
                  <span>{t(dagRunStateLabelKey(run.state))}</span>
                  <span className={numeric}>{date(run.updatedAtMs, i18n.language)}</span>
                </span>
              </button>
            ))}
          </section>
        );
      })}
      {runs.length >= LIMIT ? <p className={`px-3 text-xs ${muted}`}>{t('executions.limit', { count: LIMIT })}</p> : null}
    </nav>
  );
}

export function ProjectRunsView(props: ProjectRunsProps): ReactElement {
  return <ProjectRuns key={`${props.project.projectId}/${props.project.workspaceId}`} {...props} />;
}

function ProjectRuns(props: ProjectRunsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const { list, stale, refresh } = useRunList(props);
  const [choice, setChoice] = useState<string | null>(null);
  const runs = list?.runs ?? [];
  const selected = runs.find((run) => run.dagRunId === choice)
    ?? runs.find((run) => groupOf(run) === 'active') ?? runs.find((run) => groupOf(run) === 'review') ?? runs[0];
  return (
    <section data-testid="project-runs" aria-label={t('executions.title')} className="@container flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--card-border)] px-5 py-4">
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold">{props.project.displayName} · {t('executions.title')}</h1>
          {list !== null ? <p className={`${numeric} ${muted}`}>{t('executions.inspected', { time: date(list.at, i18n.language) })}</p> : null}
        </div>
        <button type="button" className={TW_BTN_SECONDARY} disabled={!props.online} onClick={refresh}>
          <RefreshIcon className="size-3.5" />{t('common.refresh')}
        </button>
      </header>
      {stale ? <p role="alert" className="px-5 py-3 text-xs text-[var(--error)]">{t(list === null ? 'executions.unavailable' : 'executions.stale')}</p> : null}
      {selected !== undefined && list !== null ? (
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,2fr)_minmax(0,3fr)] @2xl:grid-cols-[minmax(16rem,34%)_minmax(0,1fr)] @2xl:grid-rows-1">
          <div className="codex-scroll overflow-y-auto border-b border-[var(--card-border)] @2xl:border-r @2xl:border-b-0">
            <RunList runs={runs} selected={selected} select={(run) => { setChoice(run.dagRunId); }} />
          </div>
          <div key={selected.dagRunId} className="codex-scroll overflow-y-auto">
            <RunDetail run={selected} client={props.client} online={props.online} checked={list.at} onOpen={props.onOpen} />
          </div>
        </div>
      ) : !stale ? (
        <p role="status" className={`m-auto p-5 text-sm ${muted}`}>{t(list === null ? 'common.loading' : 'executions.empty')}</p>
      ) : null}
    </section>
  );
}
