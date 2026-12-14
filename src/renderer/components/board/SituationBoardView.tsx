import { useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ProjectSituationBoardResponse,
  SituationBoardBucket,
  SituationBoardDrillDown,
  SituationBoardItem,
  SituationBoardUpcomingItem,
} from '../../api/situationBoardTypes';
import { scheduleIdFromUpcomingEventId } from '../../api/situationBoardDecoders';
import type { GatewayOnlineStatus } from '../../app/ownerDecisionInboxState';
import type { ProjectSituationBoardController } from '../../hooks/useProjectSituationBoard';
import type { RealtimeSyncStatus } from '../../stores/realtimeSyncStore';
import { TW_BTN_SECONDARY, TW_CARD } from '../../styles/twTokens';
import { useNow } from '../center/missions/useNow';
import { AlertIcon, ChevronDownIcon, ChevronRightIcon } from '../icons/MonolineIcons';
import { SituationBoardHeader } from './SituationBoardHeader';
import {
  BUCKET_TITLE_KEYS,
  ITEM_KIND_LABEL_KEYS,
  bucketCountFromSummary,
  formatClockTime,
  groupItemsByBucket,
  groupItemsByKind,
  groupItemsByTeam,
  resolveFreshnessView,
  type SituationBoardViewMode,
} from './situationBoardModel';
import { SituationBoardRow } from './SituationBoardRow';
import { SituationBoardUpcomingStrip } from './SituationBoardUpcomingStrip';

export interface SituationBoardViewProps {
  readonly projectId: string;
  readonly projectName: string;
  readonly controller: ProjectSituationBoardController;
  readonly gatewayHealth: GatewayOnlineStatus;
  readonly realtimeStatus: RealtimeSyncStatus;
  readonly embedded?: boolean | undefined;
  readonly onDrillDown: (drillDown: SituationBoardDrillDown) => void;
}

function BucketSection(props: {
  readonly bucket: SituationBoardBucket;
  readonly count: number;
  readonly items: readonly SituationBoardItem[];
  readonly nowMs: number;
  readonly collapsed: boolean;
  readonly onToggleCollapsed?: (() => void) | undefined;
  readonly highlightedItemId: string | null;
  readonly onDrillDown: (drillDown: SituationBoardDrillDown) => void;
}): ReactElement {
  const { t } = useTranslation();
  const isNeedsOwner = props.bucket === 'NEEDS_OWNER';
  const isCompleted = props.bucket === 'COMPLETED';
  const title = t(BUCKET_TITLE_KEYS[props.bucket]);

  return (
    <section
      aria-label={title}
      data-testid={`board-bucket-${props.bucket}`}
      data-accent={isNeedsOwner ? 'owner' : 'neutral'}
      className={`${TW_CARD} p-4 space-y-2.5`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isNeedsOwner ? (
            <span className="w-2 h-2 rounded-full bg-[var(--warning)] shrink-0" aria-hidden="true" />
          ) : null}
          <h2 className="text-xs font-semibold text-[var(--foreground)]">{title}</h2>
          <span
            data-testid={`board-bucket-count-${props.bucket}`}
            className={
              isNeedsOwner && props.count > 0
                ? 'px-2 py-0.5 rounded-full bg-[var(--warning-soft)] font-mono text-[11px] font-semibold text-[var(--warning)] tabular-nums'
                : 'px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums'
            }
          >
            {props.count}
          </span>
        </div>

        {isCompleted && props.onToggleCollapsed !== undefined ? (
          <button
            type="button"
            data-testid="board-completed-toggle"
            aria-expanded={!props.collapsed}
            onClick={props.onToggleCollapsed}
            className={TW_BTN_SECONDARY}
          >
            {props.collapsed ? (
              <ChevronRightIcon className="w-3.5 h-3.5" />
            ) : (
              <ChevronDownIcon className="w-3.5 h-3.5" />
            )}
            <span>
              {props.collapsed
                ? t('situationBoard.bucket.expandCompleted', { count: props.count })
                : t('situationBoard.bucket.collapseCompleted')}
            </span>
          </button>
        ) : null}
      </div>

      {!props.collapsed ? (
        props.items.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)] px-1">
            {t('situationBoard.bucket.emptyBucket')}
          </p>
        ) : (
          <ul className="space-y-2">
            {props.items.map((item) => (
              <SituationBoardRow
                key={item.itemId}
                item={item}
                nowMs={props.nowMs}
                highlighted={props.highlightedItemId === item.itemId}
                onDrillDown={props.onDrillDown}
              />
            ))}
          </ul>
        )
      ) : null}
    </section>
  );
}

function GroupedItemsList(props: {
  readonly testId: string;
  readonly groups: readonly {
    readonly id: string;
    readonly title: string;
    readonly items: readonly SituationBoardItem[];
  }[];
  readonly nowMs: number;
  readonly highlightedItemId: string | null;
  readonly onDrillDown: (drillDown: SituationBoardDrillDown) => void;
}): ReactElement {
  return (
    <div data-testid={props.testId} className="space-y-4">
      {props.groups.map((group) => (
        <section
          key={group.id}
          aria-label={group.title}
          data-testid={`board-group-${group.id}`}
          className={`${TW_CARD} p-4 space-y-2.5`}
        >
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold text-[var(--foreground)]">{group.title}</h2>
            <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {group.items.length}
            </span>
          </div>
          <ul className="space-y-2">
            {group.items.map((item) => (
              <SituationBoardRow
                key={item.itemId}
                item={item}
                nowMs={props.nowMs}
                highlighted={props.highlightedItemId === item.itemId}
                onDrillDown={props.onDrillDown}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function BoardSnapshotBody(props: {
  readonly board: ProjectSituationBoardResponse;
  readonly viewMode: SituationBoardViewMode;
  readonly completedExpanded: boolean;
  readonly onToggleCompleted: () => void;
  readonly highlightedItemId: string | null;
  readonly nowMs: number;
  readonly onSelectUpcoming: (event: SituationBoardUpcomingItem) => void;
  readonly onDrillDown: (drillDown: SituationBoardDrillDown) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { board, viewMode, nowMs, highlightedItemId } = props;

  return (
    <>
      <SituationBoardUpcomingStrip
        upcoming={board.upcoming}
        nowMs={nowMs}
        onSelectUpcoming={props.onSelectUpcoming}
      />

      {board.items.length === 0 ? (
        <div
          data-testid="board-status-empty"
          className={`${TW_CARD} p-6 text-xs text-[var(--muted-foreground)]`}
        >
          {t('situationBoard.status.empty')}
        </div>
      ) : viewMode === 'status' ? (
        <div data-testid="board-status-buckets" className="space-y-3">
          {groupItemsByBucket(board.items).map((group) => (
            <BucketSection
              key={group.bucket}
              bucket={group.bucket}
              count={bucketCountFromSummary(board.counts, group.bucket)}
              items={group.items}
              nowMs={nowMs}
              collapsed={group.bucket === 'COMPLETED' && !props.completedExpanded}
              onToggleCollapsed={group.bucket === 'COMPLETED' ? props.onToggleCompleted : undefined}
              highlightedItemId={highlightedItemId}
              onDrillDown={props.onDrillDown}
            />
          ))}
        </div>
      ) : viewMode === 'team' ? (
        <GroupedItemsList
          testId="board-team-groups"
          groups={groupItemsByTeam(board.items, t('situationBoard.bucket.unassignedTeam')).map(
            (group) => ({ id: group.groupId, title: group.label, items: group.items }),
          )}
          nowMs={nowMs}
          highlightedItemId={highlightedItemId}
          onDrillDown={props.onDrillDown}
        />
      ) : (
        <GroupedItemsList
          testId="board-kind-groups"
          groups={groupItemsByKind(board.items).map((group) => ({
            id: group.kind,
            title: t(ITEM_KIND_LABEL_KEYS[group.kind]),
            items: group.items,
          }))}
          nowMs={nowMs}
          highlightedItemId={highlightedItemId}
          onDrillDown={props.onDrillDown}
        />
      )}
    </>
  );
}

export function SituationBoardView(props: SituationBoardViewProps): ReactElement {
  const { t } = useTranslation();
  const { controller, gatewayHealth, realtimeStatus } = props;
  const nowMs = useNow(15_000);
  const containerRef = useRef<HTMLElement | null>(null);
  const [viewMode, setViewMode] = useState<SituationBoardViewMode>('status');
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null);
  const [highlightState, setHighlightState] = useState<{
    readonly projectId: string;
    readonly itemId: string;
  } | null>(null);

  const completedExpanded = expandedProjectId === props.projectId;
  const highlightedItemId =
    highlightState !== null && highlightState.projectId === props.projectId
      ? highlightState.itemId
      : null;

  const freshness = resolveFreshnessView({
    t,
    gatewayHealth,
    realtimeStatus,
    lastFetchedAtMs: controller.lastFetchedAtMs,
    generatedAtMs: controller.board?.generatedAtMs ?? null,
    nowMs,
  });

  const handleSelectUpcoming = (event: SituationBoardUpcomingItem): void => {
    const board = controller.board;
    if (event.itemId !== null && board !== null) {
      const linked = board.items.find((entry) => entry.itemId === event.itemId);
      if (linked !== undefined) {
        if (highlightedItemId === linked.itemId) {
          props.onDrillDown(linked.drillDown);
          return;
        }
        if (linked.bucket === 'COMPLETED') {
          setExpandedProjectId(props.projectId);
        }
        setHighlightState({ projectId: props.projectId, itemId: linked.itemId });
        const rows = containerRef.current?.querySelectorAll('[data-board-item-id]') ?? [];
        for (const candidate of rows) {
          if (
            candidate.getAttribute('data-board-item-id') === linked.itemId &&
            typeof candidate.scrollIntoView === 'function'
          ) {
            candidate.scrollIntoView({ block: 'nearest' });
            break;
          }
        }
        return;
      }
    }
    if (event.kind === 'SCHEDULE_NEXT_RUN') {
      const scheduleId = scheduleIdFromUpcomingEventId(event.eventId);
      if (scheduleId !== null) {
        props.onDrillDown({
          target: 'SCHEDULE',
          dagRunId: null,
          organizationId: null,
          teamId: event.teamId,
          decisionId: null,
          missionId: null,
          discussionSessionId: null,
          scheduleId,
        });
      }
    }
  };

  const staleTimeText =
    controller.lastFetchedAtMs !== null
      ? formatClockTime(controller.lastFetchedAtMs)
      : controller.board !== null
        ? formatClockTime(controller.board.generatedAtMs)
        : null;

  const embedded = props.embedded === true;

  return (
    <section
      ref={containerRef}
      aria-label={t('situationBoard.title')}
      data-testid="situation-board-view"
      className={embedded ? 'space-y-4' : 'flex-1 overflow-y-auto codex-scroll'}
    >
      <div className={embedded ? 'space-y-4' : 'w-full max-w-4xl mx-auto px-8 py-6 space-y-4'}>
        <SituationBoardHeader
          projectName={controller.board?.projectName ?? props.projectName}
          organizationName={controller.board?.organizationName ?? null}
          freshness={freshness}
          viewMode={viewMode}
          onChangeViewMode={setViewMode}
          isRefreshing={controller.isRefreshing}
          canRefresh={gatewayHealth === 'online'}
          embedded={embedded}
          onRefresh={() => {
            void controller.refresh();
          }}
        />

        {controller.board === null ? (
          gatewayHealth === 'offline' ? (
            <div
              data-testid="board-status-offline"
              className={`${TW_CARD} p-6 text-xs text-[var(--muted-foreground)]`}
            >
              {t('situationBoard.status.offline')}
            </div>
          ) : controller.status === 'error' ? (
            <div
              data-testid="board-status-error"
              role="alert"
              className={`${TW_CARD} p-6 flex flex-wrap items-center justify-between gap-3`}
            >
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[var(--error)]">
                  {t('situationBoard.status.loadFailed')}
                </p>
                {controller.errorMessage !== null ? (
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    {controller.errorMessage}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => {
                  void controller.refresh();
                }}
                className={TW_BTN_SECONDARY}
              >
                {t('common.retry')}
              </button>
            </div>
          ) : (
            <div
              data-testid="board-status-loading"
              className={`${TW_CARD} p-6 text-xs text-[var(--muted-foreground)]`}
            >
              {t('situationBoard.status.loading')}
            </div>
          )
        ) : (
          <>
            {controller.status === 'error' ? (
              <div
                data-testid="board-stale-error-banner"
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)] bg-[var(--error-soft)] text-xs text-[var(--error)]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {staleTimeText !== null
                      ? t('situationBoard.status.staleError', { time: staleTimeText })
                      : t('situationBoard.status.staleErrorNoTime')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void controller.refresh();
                  }}
                  className={TW_BTN_SECONDARY}
                >
                  {t('common.retry')}
                </button>
              </div>
            ) : null}

            <BoardSnapshotBody
              board={controller.board}
              viewMode={viewMode}
              completedExpanded={completedExpanded}
              onToggleCompleted={() => {
                setExpandedProjectId(completedExpanded ? null : props.projectId);
              }}
              highlightedItemId={highlightedItemId}
              nowMs={nowMs}
              onSelectUpcoming={handleSelectUpcoming}
              onDrillDown={props.onDrillDown}
            />
          </>
        )}
      </div>
    </section>
  );
}
