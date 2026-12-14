import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useDagConvergenceProjection } from '../../app/useDagConvergenceProjection';
import type { GatewayClient } from '../../api/gatewayClient';
import type {
  ComposerAgentSlotSpec,
  ConsoleProjectItem,
  DagBlueprintDraftItem,
  DagRun,
  DagRunEvent,
} from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import { DagStudioCanvasView } from '../center/DagStudioCanvasView';
import { dagRunStateLabelKey } from '../common/dagRunStateLabels';
import { ArrowRightIcon, RefreshIcon } from '../icons/MonolineIcons';
import type { ApprovalMode, DagRunView } from '../types/uiModels';
import {
  buildBlueprintStudioPreview,
  buildExecutionsRunStudioData,
} from './executionsModel';
import { readRunEvents, type RunEventWindow } from './runEvents';

interface ProjectRunsProps {
  readonly project: ConsoleProjectItem;
  readonly client: Pick<GatewayClient, 'listDagRuns' | 'listDagRunEvents'> &
    Partial<Pick<GatewayClient, 'getDagRunConvergence' | 'getEdgeDispatchedPromptReceipt'>>;
  readonly online: boolean;
  readonly selectedRunId?: string | null | undefined;
  readonly hideRunList?: boolean | undefined;
  readonly dagRunHistory?: readonly DagRunView[] | undefined;
  readonly blueprintDrafts?: readonly DagBlueprintDraftItem[] | undefined;
  readonly selectedBlueprintId?: string | null | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly onSelectRun?: ((run: DagRun) => void) | undefined;
  readonly onLaunchBlueprint?: ((draft: DagBlueprintDraftItem) => void) | undefined;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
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

function useRunEventsWindow(
  run: DagRun,
  client: ProjectRunsProps['client'],
  online: boolean,
  checked: number,
) {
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

  const retry = (): void => {
    manual.current = true;
    setRequest((value) => value + 1);
  };

  return { events, failed, retry };
}

function RunEvents({
  events,
  failed,
  online,
  retry,
}: {
  readonly events: RunEventWindow | null;
  readonly failed: boolean;
  readonly online: boolean;
  readonly retry: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <section aria-label={t('executions.activity')} className="space-y-3">
      <h3 className="text-sm font-semibold">{t('executions.activity')}</h3>
      {failed ? <p role="alert" className="text-xs text-[var(--error)]">{t('executions.eventFailure')}</p> : null}
      {events === null && !failed && online ? <p role="status">{t('common.loading')}</p> : null}
      {events?.entries.length === 0 ? <p className={muted}>{t('executions.noEvents')}</p> : null}
      <ol className="space-y-4">
        {events?.entries.map((event: DagRunEvent) => (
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

interface DetailProps {
  readonly run: DagRun;
  readonly client: ProjectRunsProps['client'];
  readonly online: boolean;
  readonly checked: number;
  readonly cachedRun: DagRunView | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
  readonly onOpen: ProjectRunsProps['onOpen'];
}

function RunDetail(props: DetailProps): ReactElement {
  const { t, i18n } = useTranslation();
  const { run, client, online, checked, cachedRun } = props;
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const { events, failed, retry } = useRunEventsWindow(run, client, online, checked);
  const { convergenceProjection, onRequestEdgeReceipt } = useDagConvergenceProjection({
    client,
    workspaceId: run.workspaceId,
    dagRunId: run.dagRunId,
    enabled: online,
    refreshKey: checked,
  });

  const studioData = buildExecutionsRunStudioData({
    run,
    events: events?.entries ?? [],
    cachedRun,
    convergenceProjection,
  });

  return (
    <div className="min-w-0 space-y-5">
      <article className="min-w-0 space-y-4 px-5 py-4 text-xs">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="min-w-0 flex-1 break-words text-base font-semibold">{run.title}</h2>
          <button
            type="button"
            disabled={!props.online}
            onClick={() => {
              props.onOpen(run.dagRunId, run.workspaceId);
            }}
            className={`${TW_BTN_PRIMARY} ${focus}`}
          >
            {t('executions.studio')} <ArrowRightIcon className="size-3.5" />
          </button>
        </header>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 border-b border-[var(--card-border)] pb-4">
          <dt className={muted}>{t('executions.run')}</dt><dd className={`${numeric} break-all`}>{run.dagRunId}</dd>
          <dt className={muted}>{t('executions.created')}</dt><dd className={numeric}>{date(run.createdAtMs, i18n.language)}</dd>
          <dt className={muted}>{t('executions.updated')}</dt><dd className={numeric}>{date(run.updatedAtMs, i18n.language)}</dd>
          <dt className={muted}>{t('executions.turns')}</dt><dd className={numeric}>{run.totalTurnsUsed} / {run.maxTotalTurns}</dd>
        </dl>

        {studioData.dagState.kind === 'found' ? (
          <div data-testid="executions-direct-studio-canvas" className="min-w-0">
            <DagStudioCanvasView
              dagState={studioData.dagState}
              dagHistory={studioData.dagHistory}
              activeDagRunId={studioData.activeDagRunId}
              selectedNodeId={selectedNodeId}
              dagProgress={studioData.dagProgress}
              linkedDagRun={studioData.linkedDagRun}
              convergenceProjection={studioData.convergenceProjection}
              embeddedInExecutions={true}
              stream={null}
              agentSlots={props.agentSlots}
              approvalMode={props.approvalMode}
              onRequestEdgeReceipt={onRequestEdgeReceipt}
              onSelectDagRun={() => undefined}
              onSelectNode={setSelectedNodeId}
              onOpenDecisionInbox={props.onOpenDecisionInbox}
              onBackToConversation={() => undefined}
            />
          </div>
        ) : null}

        <RunEvents events={events} failed={failed} online={online} retry={retry} />
      </article>
    </div>
  );
}

function BlueprintDetail({
  draft,
  project,
  agentSlots,
  approvalMode,
  onLaunchBlueprint,
}: {
  readonly draft: DagBlueprintDraftItem;
  readonly project: ConsoleProjectItem;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly onLaunchBlueprint?: ((draft: DagBlueprintDraftItem) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const preview = buildBlueprintStudioPreview(draft, project.workspaceId);
  const maxRounds = draft.blueprint?.convergenceLoop.maxRounds ?? 3;
  const sliceCount = draft.blueprint?.slices.length ?? 0;

  return (
    <div data-testid="executions-blueprint-studio-preview" className="min-w-0 space-y-4 px-5 py-4 text-xs">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3">
        <div className="min-w-0 space-y-1">
          <span className="inline-flex rounded-full bg-[var(--link-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--link)]">
            {t('dag.hybrid.blueprintPreviewBadge')}
          </span>
          <h2 className="truncate text-base font-semibold text-[var(--foreground)]">{draft.title}</h2>
          {sliceCount > 0 ? (
            <p className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {t('dag.hybrid.blueprintSlicesSummary', {
                slices: sliceCount,
                maxRounds,
                lane: draft.blueprint?.taskLane ?? 'auto',
              })}
            </p>
          ) : null}
        </div>
        {onLaunchBlueprint !== undefined ? (
          <button
            type="button"
            data-testid="executions-launch-blueprint-btn"
            onClick={() => {
              onLaunchBlueprint(draft);
            }}
            className={`${TW_BTN_PRIMARY} ${focus}`}
          >
            {t('sidebar.modes.executionsBlueprintLaunch')} <ArrowRightIcon className="size-3.5" />
          </button>
        ) : null}
      </header>

      <DagStudioCanvasView
        dagState={preview.dagState}
        dagHistory={preview.dagHistory}
        activeDagRunId={preview.activeDagRunId}
        selectedNodeId={selectedNodeId}
        dagProgress={preview.dagProgress}
        linkedDagRun={preview.linkedDagRun}
        convergenceProjection={preview.convergenceProjection}
        embeddedInExecutions={true}
        stream={null}
        agentSlots={agentSlots}
        approvalMode={approvalMode}
        onSelectDagRun={() => undefined}
        onSelectNode={setSelectedNodeId}
        onBackToConversation={() => undefined}
      />
    </div>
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

function ProjectRunsContent({
  props,
  runs,
  listAt,
  stale,
  selected,
  selectedBlueprint,
  cachedRun,
  onSelectRunChoice,
}: {
  readonly props: ProjectRunsProps;
  readonly runs: readonly DagRun[];
  readonly listAt: number | null;
  readonly stale: boolean;
  readonly selected: DagRun | undefined;
  readonly selectedBlueprint: DagBlueprintDraftItem | null;
  readonly cachedRun: DagRunView | undefined;
  readonly onSelectRunChoice: (run: DagRun) => void;
}): ReactElement {
  const { t } = useTranslation();
  if (selectedBlueprint !== null) {
    return (
      <div className="codex-scroll min-h-0 flex-1 overflow-y-auto">
        <BlueprintDetail
          key={selectedBlueprint.id}
          draft={selectedBlueprint}
          project={props.project}
          agentSlots={props.agentSlots}
          approvalMode={props.approvalMode}
          onLaunchBlueprint={props.onLaunchBlueprint}
        />
      </div>
    );
  }
  if (selected === undefined || listAt === null) {
    if (stale) {
      return <></>;
    }
    return (
      <p role="status" className={`m-auto p-5 text-sm ${muted}`}>
        {t(listAt === null ? 'common.loading' : 'executions.empty')}
      </p>
    );
  }
  if (props.hideRunList === true) {
    return (
      <div key={selected.dagRunId} className="codex-scroll min-h-0 flex-1 overflow-y-auto">
        <RunDetail
          run={selected}
          client={props.client}
          online={props.online}
          checked={listAt}
          cachedRun={cachedRun}
          agentSlots={props.agentSlots}
          approvalMode={props.approvalMode}
          onOpenDecisionInbox={props.onOpenDecisionInbox}
          onOpen={props.onOpen}
        />
      </div>
    );
  }
  return (
    <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,2fr)_minmax(0,3fr)] @2xl:grid-cols-[minmax(16rem,34%)_minmax(0,1fr)] @2xl:grid-rows-1">
      <div className="codex-scroll overflow-y-auto border-b border-[var(--card-border)] @2xl:border-r @2xl:border-b-0">
        <RunList runs={runs} selected={selected} select={onSelectRunChoice} />
      </div>
      <div key={selected.dagRunId} className="codex-scroll overflow-y-auto">
        <RunDetail
          run={selected}
          client={props.client}
          online={props.online}
          checked={listAt}
          cachedRun={cachedRun}
          agentSlots={props.agentSlots}
          approvalMode={props.approvalMode}
          onOpenDecisionInbox={props.onOpenDecisionInbox}
          onOpen={props.onOpen}
        />
      </div>
    </div>
  );
}

function resolveRunsSelection(
  runs: readonly DagRun[],
  preferredId: string | null,
  blueprintDrafts: readonly DagBlueprintDraftItem[] | undefined,
  selectedBlueprintId: string | null | undefined,
  dagRunHistory: readonly DagRunView[] | undefined,
): {
  readonly selected: DagRun | undefined;
  readonly selectedBlueprint: DagBlueprintDraftItem | null;
  readonly cachedRun: DagRunView | undefined;
} {
  const selectedBlueprint =
    selectedBlueprintId !== undefined && selectedBlueprintId !== null
      ? (blueprintDrafts?.find((b) => b.id === selectedBlueprintId) ?? null)
      : null;
  const selected =
    runs.find((run) => run.dagRunId === preferredId) ??
    runs.find((run) => groupOf(run) === 'active') ??
    runs.find((run) => groupOf(run) === 'review') ??
    runs[0];
  const cachedRun =
    selected !== undefined
      ? dagRunHistory?.find((r) => r.dagRunId === selected.dagRunId)
      : undefined;
  return { selected, selectedBlueprint, cachedRun };
}

function ProjectRuns(props: ProjectRunsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const { list, stale, refresh } = useRunList(props);
  const [choice, setChoice] = useState<string | null>(null);
  const runs = list?.runs ?? [];
  const { selected, selectedBlueprint, cachedRun } = resolveRunsSelection(
    runs,
    props.selectedRunId ?? choice,
    props.blueprintDrafts,
    props.selectedBlueprintId,
    props.dagRunHistory,
  );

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
      <ProjectRunsContent
        props={props}
        runs={runs}
        listAt={list?.at ?? null}
        stale={stale}
        selected={selected}
        selectedBlueprint={selectedBlueprint}
        cachedRun={cachedRun}
        onSelectRunChoice={(run) => {
          setChoice(run.dagRunId);
          props.onSelectRun?.(run);
        }}
      />
    </section>
  );
}
