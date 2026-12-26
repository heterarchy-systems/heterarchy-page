import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ComposerAgentSlotSpec,
  ConsoleProjectItem,
  DagBlueprintDraftItem,
  DagRun,
} from '../../api/types';
import { useDagConvergenceProjection } from '../../app/useDagConvergenceProjection';
import { TW_BTN_SECONDARY } from '../../styles/twTokens';
import { RefreshIcon } from '../icons/MonolineIcons';
import type { ApprovalMode, DagRunView } from '../types/uiModels';
import { DagWorkbenchBody } from './DagWorkbenchBody';
import { DagWorkbenchEscalationBanner } from './DagWorkbenchEscalationBanner';
import { DagWorkbenchHeader } from './DagWorkbenchHeader';
import { DagRunUsagePanel } from './DagRunUsagePanel';
import type { OrganizationDagDirectory } from './dagRunFolderGrouping';
import { buildExecutionsRunStudioData } from './executionsModel';
import {
  BlueprintDetail,
  FallbackEventFeed,
  RunList,
} from './ProjectRunsParts';
import {
  formatRunTimestamp,
  resolveRunsSelection,
  RUN_LIST_LIMIT,
} from './projectRunsSelection';
import { readRunEvents, type RunEventWindow } from './runEvents';
import { useInspectedExecutionRun, type ProjectRunsClient } from './useInspectedExecutionRun';
import { buildRunWorkbenchModel, shouldRenderEscalationBanner } from './workbenchModel';
import type { WorkbenchLayoutMode } from './workbenchTypes';

export interface ProjectRunsProps {
  readonly project: ConsoleProjectItem;
  readonly client: ProjectRunsClient;
  readonly online: boolean;
  readonly selectedRunId?: string | null | undefined;
  readonly selectedNodeId?: string | null | undefined;
  readonly hideRunList?: boolean | undefined;
  readonly dagDirectory?: OrganizationDagDirectory | undefined;
  readonly dagRunHistory?: readonly DagRunView[] | undefined;
  readonly blueprintDrafts?: readonly DagBlueprintDraftItem[] | undefined;
  readonly selectedBlueprintId?: string | null | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly onSelectRun?: ((run: DagRun) => void) | undefined;
  readonly onLaunchBlueprint?: ((draft: DagBlueprintDraftItem) => void) | undefined;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
  readonly onResumeRun?: ((workspaceId: string, dagRunId: string, signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onAbortRun?: ((workspaceId: string, dagRunId: string, signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onTerminalRunObserved?: ((run: DagRun) => void) | undefined;
  readonly onOpen?: ((id: string, workspaceId: string) => void) | undefined;
}

const muted = 'text-[var(--muted-foreground)]';
const numeric = 'font-mono text-xs tabular-nums';

interface Snapshot {
  readonly runs: readonly DagRun[];
  readonly at: number;
}

function useRunList({ client, project, online }: ProjectRunsProps) {
  const [list, setList] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [pollTick, setPollTick] = useState(0);
  const workspace = project.workspaceId;

  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    const load = async (isPoll: boolean): Promise<void> => {
      try {
        const runs = await client.listDagRuns(workspace, RUN_LIST_LIMIT, signal);
        if (signal.aborted) return;
        setList({ runs: [...runs].sort((a, b) => b.updatedAtMs - a.updatedAtMs), at: Date.now() });
        if (isPoll) setPollTick((tick) => tick + 1);
        setFailed(false);
      } catch {
        if (!signal.aborted) setFailed(true);
      }
      if (!signal.aborted) timer = setTimeout(() => { void load(true); }, 15_000);
    };
    void load(false);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [client, online, workspace, version]);

  return {
    list,
    stale: failed || !online,
    refreshKey: version + pollTick,
    refresh: () => { setVersion((v) => v + 1); },
  };
}

function useRunEventsWindow(
  run: DagRun,
  client: ProjectRunsClient,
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
    void readRunEvents(client, run, last.current?.entries ?? [], signal)
      .then((updated) => {
        if (signal.aborted) return;
        manual.current = false;
        last.current = updated;
        setEvents(updated);
        setFailed(false);
      })
      .catch(() => {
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

function RunDetail(props: {
  readonly run: DagRun;
  readonly projectDisplayName: string;
  readonly headingLevel: 'h1' | 'h2';
  readonly client: ProjectRunsClient;
  readonly online: boolean;
  readonly checked: number;
  readonly cachedRun: DagRunView | undefined;
  readonly selectedNodeId?: string | null | undefined;
  readonly onRefresh?: (() => void) | undefined;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
  readonly onResumeRun?: ((workspaceId: string, dagRunId: string, signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onAbortRun?: ((workspaceId: string, dagRunId: string, signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onTerminalRunObserved?: ((run: DagRun) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { run, client, online, checked, cachedRun } = props;
  const [layoutMode, setLayoutMode] = useState<WorkbenchLayoutMode>('stack');
  const [receiptOpen, setReceiptOpen] = useState(false);

  const { events, failed, retry } = useRunEventsWindow(run, client, online, checked);
  const { inspection, scopeError } = useInspectedExecutionRun({ client, run, online, refreshKey: checked });
  const { convergenceProjection, onRequestEdgeReceipt } = useDagConvergenceProjection({
    client,
    workspaceId: run.workspaceId,
    dagRunId: run.dagRunId,
    enabled: online,
    refreshKey: checked,
  });

  const { onTerminalRunObserved } = props;
  const safeInspection = scopeError ? null : inspection;
  useEffect(() => {
    const observed = safeInspection?.run;
    if (
      observed === undefined ||
      observed.workspaceId !== run.workspaceId ||
      observed.dagRunId !== run.dagRunId ||
      (observed.state !== 'ABORTED' && observed.state !== 'SETTLED')
    ) {
      return;
    }
    onTerminalRunObserved?.(observed);
  }, [onTerminalRunObserved, run.dagRunId, run.workspaceId, safeInspection]);
  const rawEvents = events?.entries ?? [];
  const studioData = buildExecutionsRunStudioData({
    run,
    events: rawEvents,
    cachedRun,
    inspection: safeInspection,
    convergenceProjection,
  });
  const workbench = buildRunWorkbenchModel({
    run,
    rawEvents,
    inspection: safeInspection,
    studioData,
    convergenceProjection,
  });

  return (
    <article data-testid="dag-studio-canvas-view" className="min-w-0 overflow-hidden bg-[var(--card)]">
      <DagWorkbenchHeader
        model={workbench}
        projectDisplayName={props.projectDisplayName}
        headingLevel={props.headingLevel}
        layoutMode={layoutMode}
        receiptOpen={receiptOpen}
        online={online}
        onChangeLayout={setLayoutMode}
        onToggleReceipt={() => { setReceiptOpen((open) => !open); }}
        onRefresh={props.onRefresh}
      />
      {client.getDagRunUsage !== undefined ? (
        <DagRunUsagePanel
          client={{ getDagRunUsage: client.getDagRunUsage.bind(client) }}
          run={run}
          online={online}
        />
      ) : null}

      {scopeError ? (
        <p
          role="alert"
          data-testid="executions-inspection-error"
          className="border-b border-[var(--card-border)] bg-[var(--secondary)] px-5 py-3 text-xs font-medium text-[var(--error)]"
        >
          {t('executions.error')}
        </p>
      ) : null}

      {workbench.nodes.length > 0 ? (
        <DagWorkbenchBody
          key={workbench.runId}
          model={workbench}
          layoutMode={layoutMode}
          streamClient={client}
          online={online}
          initialSelectedNodeId={props.selectedNodeId}
          onRequestEdgeReceipt={onRequestEdgeReceipt}
          onOpenDecisionInbox={props.onOpenDecisionInbox}
          onResumeRun={
            props.onResumeRun !== undefined
              ? async (signal) => {
                  await props.onResumeRun?.(run.workspaceId, run.dagRunId, signal);
                  props.onRefresh?.();
                }
              : undefined
          }
          onAbortRun={
            props.onAbortRun !== undefined
              ? async (signal) => {
                  await props.onAbortRun?.(run.workspaceId, run.dagRunId, signal);
                  props.onRefresh?.();
                }
              : undefined
          }
        />
      ) : (
        <>
          {shouldRenderEscalationBanner(workbench) ? (
            <DagWorkbenchEscalationBanner
              model={workbench}
              online={online}
              onResumeRun={
                props.onResumeRun !== undefined
                  ? async (signal) => {
                      await props.onResumeRun?.(run.workspaceId, run.dagRunId, signal);
                      props.onRefresh?.();
                    }
                  : undefined
              }
              onAbortRun={
                props.onAbortRun !== undefined
                  ? async (signal) => {
                      await props.onAbortRun?.(run.workspaceId, run.dagRunId, signal);
                      props.onRefresh?.();
                    }
                  : undefined
              }
              onOpenDecisionInbox={props.onOpenDecisionInbox}
            />
          ) : null}
          <FallbackEventFeed events={events} failed={failed} online={online} retry={retry} />
        </>
      )}
    </article>
  );
}

function ProjectRunsContent(params: {
  readonly props: ProjectRunsProps;
  readonly runs: readonly DagRun[];
  readonly listAt: number | null;
  readonly refreshKey: number;
  readonly stale: boolean;
  readonly selected: DagRun | undefined;
  readonly selectedBlueprint: DagBlueprintDraftItem | null;
  readonly cachedRun: DagRunView | undefined;
  readonly onRefresh: () => void;
  readonly onSelectRunChoice: (run: DagRun) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const { props, runs, listAt, refreshKey, stale, selected, selectedBlueprint, cachedRun } = params;

  if (selectedBlueprint !== null) {
    return (
      <div className="codex-scroll min-h-0 flex-1 overflow-y-auto">
        <BlueprintDetail
          key={selectedBlueprint.id}
          draft={selectedBlueprint}
          project={props.project}
          onLaunchBlueprint={props.onLaunchBlueprint}
        />
      </div>
    );
  }
  if (selected === undefined) {
    if (stale) return null;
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
          projectDisplayName={props.project.displayName}
          headingLevel="h1"
          client={props.client}
          online={props.online}
          checked={refreshKey}
          cachedRun={cachedRun}
          selectedNodeId={props.selectedNodeId}
          onRefresh={params.onRefresh}
          onOpenDecisionInbox={props.onOpenDecisionInbox}
          onResumeRun={props.onResumeRun}
          onAbortRun={props.onAbortRun}
          onTerminalRunObserved={props.onTerminalRunObserved}
        />
      </div>
    );
  }
  return (
    <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,2fr)_minmax(0,3fr)] @2xl:grid-cols-[minmax(16rem,30%)_minmax(0,1fr)] @2xl:grid-rows-1">
      <div className="codex-scroll overflow-y-auto border-b border-[var(--card-border)] @2xl:border-r @2xl:border-b-0">
        <RunList
          runs={runs}
          selected={selected}
          dagDirectory={props.dagDirectory}
          select={params.onSelectRunChoice}
        />
      </div>
      <div key={selected.dagRunId} className="codex-scroll overflow-y-auto">
        <RunDetail
          run={selected}
          projectDisplayName={props.project.displayName}
          headingLevel="h2"
          client={props.client}
          online={props.online}
          checked={refreshKey}
          cachedRun={cachedRun}
          selectedNodeId={props.selectedNodeId}
          onRefresh={params.onRefresh}
          onOpenDecisionInbox={props.onOpenDecisionInbox}
          onResumeRun={props.onResumeRun}
          onAbortRun={props.onAbortRun}
          onTerminalRunObserved={props.onTerminalRunObserved}
        />
      </div>
    </div>
  );
}

function OuterRunsHeader({
  displayName,
  listAt,
  online,
  refresh,
}: {
  readonly displayName: string;
  readonly listAt: number | null;
  readonly online: boolean;
  readonly refresh: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--card-border)] px-5 py-3.5">
      <div className="min-w-0">
        <h1 className="truncate text-base font-semibold">
          {displayName} · {t('executions.title')}
        </h1>
        {listAt !== null ? (
          <p className={`${numeric} ${muted}`}>
            {t('executions.inspected', { time: formatRunTimestamp(listAt, i18n.language) })}
          </p>
        ) : null}
      </div>
      <button type="button" className={TW_BTN_SECONDARY} disabled={!online} onClick={refresh}>
        <RefreshIcon className="size-3.5" />
        {t('common.refresh')}
      </button>
    </header>
  );
}

export function ProjectRunsView(props: ProjectRunsProps): ReactElement {
  return <ProjectRuns key={`${props.project.projectId}/${props.project.workspaceId}`} {...props} />;
}

function resolveProjectRunsChrome(params: {
  readonly hideRunList: boolean | undefined;
  readonly selected: DagRun | undefined;
  readonly selectedBlueprint: DagBlueprintDraftItem | null;
  readonly stale: boolean;
  readonly hasList: boolean;
}): {
  readonly showOuterHeader: boolean;
  readonly staleKey: 'executions.unavailable' | 'executions.stale' | null;
} {
  const hasDetail = params.selected !== undefined || params.selectedBlueprint !== null;
  const unifiedSingleHeader = params.hideRunList === true && hasDetail;
  const showStale = params.stale && !(unifiedSingleHeader && params.selected !== undefined);
  return {
    showOuterHeader: !unifiedSingleHeader,
    staleKey: showStale ? (params.hasList ? 'executions.stale' : 'executions.unavailable') : null,
  };
}

function ProjectRuns(props: ProjectRunsProps): ReactElement {
  const { t } = useTranslation();
  const { list, stale, refreshKey, refresh } = useRunList(props);
  const [choice, setChoice] = useState<string | null>(null);
  const runs = list !== null ? list.runs : [];
  const listAt = list !== null ? list.at : null;
  const { selected, selectedBlueprint, cachedRun } = resolveRunsSelection({
    runs,
    workspaceId: props.project.workspaceId,
    preferredId: props.selectedRunId ?? choice,
    blueprintDrafts: props.blueprintDrafts,
    selectedBlueprintId: props.selectedBlueprintId,
    dagRunHistory: props.dagRunHistory,
  });
  const chrome = resolveProjectRunsChrome({
    hideRunList: props.hideRunList,
    selected,
    selectedBlueprint,
    stale,
    hasList: listAt !== null,
  });

  return (
    <section
      data-testid="project-runs"
      aria-label={t('executions.title')}
      className="@container flex min-h-0 flex-1 flex-col"
    >
      {chrome.showOuterHeader ? (
        <OuterRunsHeader
          displayName={props.project.displayName}
          listAt={listAt}
          online={props.online}
          refresh={refresh}
        />
      ) : null}

      {chrome.staleKey !== null ? (
        <p role="alert" className="px-5 py-3 text-xs text-[var(--error)]">
          {t(chrome.staleKey)}
        </p>
      ) : null}

      <ProjectRunsContent
        props={props}
        runs={runs}
        listAt={listAt}
        refreshKey={refreshKey}
        stale={stale}
        selected={selected}
        selectedBlueprint={selectedBlueprint}
        cachedRun={cachedRun}
        onRefresh={refresh}
        onSelectRunChoice={(run) => {
          setChoice(run.dagRunId);
          props.onSelectRun?.(run);
        }}
      />
    </section>
  );
}
