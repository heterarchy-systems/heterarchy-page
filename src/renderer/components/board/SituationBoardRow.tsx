import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  SituationBoardDrillDown,
  SituationBoardItem,
} from '../../api/situationBoardTypes';
import {
  ITEM_KIND_LABEL_KEYS,
  WAIT_REASON_LABEL_KEYS,
  formatElapsedDuration,
} from './situationBoardModel';

export interface SituationBoardRowProps {
  readonly item: SituationBoardItem;
  readonly nowMs: number;
  readonly highlighted: boolean;
  readonly onDrillDown: (drillDown: SituationBoardDrillDown) => void;
}

export function SituationBoardRow(props: SituationBoardRowProps): ReactElement {
  const { t } = useTranslation();
  const { item, nowMs, highlighted } = props;
  const isNeedsOwner = item.bucket === 'NEEDS_OWNER';
  const kindLabel = t(ITEM_KIND_LABEL_KEYS[item.kind]);
  const waitReasonLabel =
    item.waitReason !== 'NONE' ? t(WAIT_REASON_LABEL_KEYS[item.waitReason]) : '';
  const startedLabel = t('situationBoard.clock.started', {
    duration: formatElapsedDuration(t, nowMs - item.startedAtMs),
  });
  const waitingLabel =
    item.waitingOwnerSinceMs !== null
      ? t('situationBoard.clock.waitingOwner', {
          duration: formatElapsedDuration(t, nowMs - item.waitingOwnerSinceMs),
        })
      : null;
  const activityLabel = t('situationBoard.clock.lastActivity', {
    duration: formatElapsedDuration(t, nowMs - item.lastActivityAtMs),
  });

  const surfaceClass = isNeedsOwner
    ? 'border-[var(--warning)] bg-[var(--warning-soft)] hover:bg-[var(--secondary)]'
    : 'border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)]';
  const highlightClass = highlighted ? 'ring-1 ring-[var(--foreground)]' : '';

  return (
    <li data-board-item-id={item.itemId}>
      <button
        type="button"
        data-testid={`board-row-${item.itemId}`}
        data-bucket={item.bucket}
        data-accent={isNeedsOwner ? 'owner' : 'neutral'}
        data-highlighted={highlighted ? 'true' : 'false'}
        onClick={() => {
          props.onDrillDown(item.drillDown);
        }}
        className={`w-full flex flex-wrap items-start justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-colors duration-150 cursor-pointer ${surfaceClass} ${highlightClass}`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {isNeedsOwner ? (
              <span
                data-testid={`board-owner-accent-${item.itemId}`}
                className="w-2 h-2 rounded-full bg-[var(--warning)] shrink-0"
                aria-hidden="true"
              />
            ) : null}
            <span className="px-2 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] text-[11px] font-medium text-[var(--muted-foreground)] shrink-0">
              {kindLabel}
            </span>
            <span className="text-xs font-medium text-[var(--foreground)] truncate">
              {item.title}
            </span>
            {item.teamName !== null ? (
              <span className="text-[11px] text-[var(--muted-foreground)] shrink-0">
                {item.teamName}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
            <span className="font-mono text-[var(--foreground)]">{item.stateLabel}</span>
            {waitReasonLabel.length > 0 ? (
              <span
                data-testid={`board-wait-reason-${item.itemId}`}
                className={
                  isNeedsOwner
                    ? 'font-medium text-[var(--warning)]'
                    : 'font-medium text-[var(--muted-foreground)]'
                }
              >
                {waitReasonLabel}
              </span>
            ) : null}
            {item.statusDetail !== null && item.statusDetail.length > 0 ? (
              <span className="truncate max-w-md">{item.statusDetail}</span>
            ) : null}
            {item.artifactHint !== null && item.artifactHint.length > 0 ? (
              <span className="px-1.5 py-0.5 rounded-lg bg-[var(--secondary)] font-mono text-[11px] text-[var(--muted-foreground)]">
                {item.artifactHint}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-col sm:items-end gap-x-3 gap-y-0.5 shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
          <span data-testid={`board-clock-started-${item.itemId}`}>{startedLabel}</span>
          {waitingLabel !== null ? (
            <span
              data-testid={`board-clock-waiting-${item.itemId}`}
              className={isNeedsOwner ? 'font-semibold text-[var(--warning)]' : 'text-[var(--foreground)]'}
            >
              {waitingLabel}
            </span>
          ) : null}
          <span data-testid={`board-clock-activity-${item.itemId}`}>{activityLabel}</span>
        </div>
      </button>
    </li>
  );
}
