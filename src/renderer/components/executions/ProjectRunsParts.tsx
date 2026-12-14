import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ConsoleProjectItem,
  DagBlueprintDraftItem,
  DagRun,
  DagRunEvent,
} from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FOCUS_RING } from '../../styles/twTokens';
import { dagRunStateLabelKey } from '../common/dagRunStateLabels';
import { MarkdownContent } from '../common/MarkdownContent';
import { ArrowRightIcon } from '../icons/MonolineIcons';
import { DagWorkbenchBody } from './DagWorkbenchBody';
import {
  formatRunTimestamp,
  groupOfRun,
  RUN_LIST_GROUPS,
  RUN_LIST_LIMIT,
} from './projectRunsSelection';
import type { RunEventWindow } from './runEvents';
import { buildBlueprintWorkbenchModel } from './workbenchModel';
import type { WorkbenchLayoutMode } from './workbenchTypes';

const muted = 'text-[var(--muted-foreground)]';
const numeric = 'font-mono text-xs tabular-nums';

function EventFeedStatus({
  events,
  failed,
  online,
}: {
  readonly events: RunEventWindow | null;
  readonly failed: boolean;
  readonly online: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  if (failed) return <p role="alert" className="text-xs text-[var(--error)]">{t('executions.eventFailure')}</p>;
  if (events === null && online) return <p role="status" className="text-xs">{t('common.loading')}</p>;
  if (events?.entries.length === 0) return <p className={`text-xs ${muted}`}>{t('executions.noEvents')}</p>;
  return null;
}

export function FallbackEventFeed({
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
  const entries = events?.entries ?? [];
  const showMore = events?.more === true || failed;

  return (
    <section aria-label={t('executions.activity')} className="space-y-3 p-4 sm:p-5">
      <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('executions.activity')}</h3>
      <EventFeedStatus events={events} failed={failed} online={online} />
      <ol className="space-y-2.5">
        {entries.map((event: DagRunEvent) => (
          <li
            key={event.seq}
            className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3.5"
          >
            <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className="break-all font-semibold text-[var(--foreground)]">{event.authorName}</span>
              <span className={`${numeric} ${muted}`}>
                #{event.seq} · {formatRunTimestamp(event.createdAtMs, i18n.language)}
              </span>
            </div>
            <MarkdownContent text={event.body} size="caption" />
          </li>
        ))}
      </ol>
      {showMore ? (
        <button type="button" className={TW_BTN_SECONDARY} onClick={retry} disabled={!online}>
          {t(failed ? 'common.retry' : 'executions.next')}
        </button>
      ) : null}
    </section>
  );
}

function BlueprintSlicesCaption({ draft }: { readonly draft: DagBlueprintDraftItem }): ReactElement | null {
  const { t } = useTranslation();
  const bp = draft.blueprint;
  if (bp === null || bp.slices.length === 0) return null;
  return (
    <p className={`${numeric} ${muted}`}>
      {t('dag.hybrid.blueprintSlicesSummary', {
        slices: bp.slices.length,
        maxRounds: bp.convergenceLoop.maxRounds,
        lane: bp.taskLane ?? 'auto',
      })}
    </p>
  );
}

export function BlueprintDetail({
  draft,
  project,
  onLaunchBlueprint,
}: {
  readonly draft: DagBlueprintDraftItem;
  readonly project: ConsoleProjectItem;
  readonly onLaunchBlueprint?: ((draft: DagBlueprintDraftItem) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [layoutMode, setLayoutMode] = useState<WorkbenchLayoutMode>('stack');
  const model = buildBlueprintWorkbenchModel(draft, project.workspaceId);

  return (
    <div data-testid="executions-blueprint-studio-preview" className="min-w-0 space-y-4 p-4 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3">
        <div className="min-w-0 space-y-1">
          <span className="inline-flex rounded-full bg-[var(--secondary)] px-2.5 py-0.5 text-xs font-medium text-[var(--link)]">
            {t('dag.hybrid.blueprintPreviewBadge')}
          </span>
          <h2 className="truncate text-base font-semibold text-[var(--foreground)]">{draft.title}</h2>
          <BlueprintSlicesCaption draft={draft} />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => { setLayoutMode((m) => (m === 'stack' ? 'split' : 'stack')); }}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}
          >
            {t(layoutMode === 'stack' ? 'dag.workbench.layoutSplit' : 'dag.workbench.layoutStack')}
          </button>
          {onLaunchBlueprint !== undefined ? (
            <button
              type="button"
              data-testid="executions-launch-blueprint-btn"
              onClick={() => { onLaunchBlueprint(draft); }}
              className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING}`}
            >
              {t('sidebar.modes.executionsBlueprintLaunch')} <ArrowRightIcon className="size-3.5" />
            </button>
          ) : null}
        </div>
      </header>

      <div className="overflow-hidden rounded-xl border border-[var(--card-border)] bg-[var(--card)]">
        <DagWorkbenchBody key={draft.id} model={model} layoutMode={layoutMode} />
      </div>
    </div>
  );
}

export function RunList({
  runs,
  selected,
  select,
}: {
  readonly runs: readonly DagRun[];
  readonly selected: DagRun;
  readonly select: (run: DagRun) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <nav aria-label={t('executions.list')} className="space-y-4 p-3">
      {RUN_LIST_GROUPS.map((group) => {
        const items = runs.filter((run) => groupOfRun(run) === group);
        if (items.length === 0) return null;
        return (
          <section key={group}>
            <h2 className={`px-3 py-1 text-xs font-semibold ${muted}`}>
              {t(`executions.${group}`)} <span className={numeric}>{items.length}</span>
            </h2>
            {items.map((run) => (
              <button
                key={run.dagRunId}
                type="button"
                aria-current={selected === run ? 'true' : undefined}
                onClick={() => { select(run); }}
                className={`block w-full space-y-1 rounded-xl px-3 py-2 text-left hover:bg-[var(--secondary)] aria-current:bg-[var(--secondary)] ${TW_FOCUS_RING}`}
              >
                <span className="block truncate text-sm font-medium">{run.title}</span>
                <span className={`flex flex-wrap justify-between gap-x-2 text-xs ${muted}`}>
                  <span>{t(dagRunStateLabelKey(run.state))}</span>
                  <span className={numeric}>{formatRunTimestamp(run.updatedAtMs, i18n.language)}</span>
                </span>
              </button>
            ))}
          </section>
        );
      })}
      {runs.length >= RUN_LIST_LIMIT ? (
        <p className={`px-3 text-xs ${muted}`}>{t('executions.limit', { count: RUN_LIST_LIMIT })}</p>
      ) : null}
    </nav>
  );
}
