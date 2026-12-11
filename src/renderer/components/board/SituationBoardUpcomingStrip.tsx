import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { SituationBoardUpcomingItem } from '../../api/situationBoardTypes';
import { TW_CARD } from '../../styles/twTokens';
import { ScheduledIcon } from '../icons/MonolineIcons';
import {
  UPCOMING_KIND_LABEL_KEYS,
  formatClockTime,
  formatRelativeDue,
} from './situationBoardModel';

export interface SituationBoardUpcomingStripProps {
  readonly upcoming: readonly SituationBoardUpcomingItem[];
  readonly nowMs: number;
  readonly onSelectUpcoming: (event: SituationBoardUpcomingItem) => void;
}

export function SituationBoardUpcomingStrip(
  props: SituationBoardUpcomingStripProps,
): ReactElement | null {
  const { t } = useTranslation();
  if (props.upcoming.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={t('situationBoard.upcoming.title')}
      data-testid="board-upcoming-strip"
      className={`${TW_CARD} p-3.5 space-y-2`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ScheduledIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
          <h2 className="text-xs font-semibold text-[var(--foreground)]">
            {t('situationBoard.upcoming.title')}
          </h2>
        </div>
        <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {props.upcoming.length}
        </span>
      </div>

      <ul className="flex flex-wrap gap-2">
        {props.upcoming.map((event) => {
          const kindLabel = t(UPCOMING_KIND_LABEL_KEYS[event.kind]);
          const relativeDue = formatRelativeDue(t, event.dueAtMs, props.nowMs);
          const clockTime = formatClockTime(event.dueAtMs);
          const interactive = event.itemId !== null || event.kind === 'SCHEDULE_NEXT_RUN';
          const metaLine =
            event.teamName !== null ? `${kindLabel} · ${event.teamName}` : kindLabel;

          if (!interactive) {
            return (
              <li
                key={event.eventId}
                data-testid={`board-upcoming-${event.eventId}`}
                className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--secondary)] text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium text-[var(--foreground)] truncate max-w-56">{event.title}</p>
                  <p className="text-[11px] text-[var(--muted-foreground)] truncate">{metaLine}</p>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  {`${relativeDue} · ${clockTime}`}
                </span>
              </li>
            );
          }

          return (
            <li key={event.eventId}>
              <button
                type="button"
                data-testid={`board-upcoming-${event.eventId}`}
                onClick={() => {
                  props.onSelectUpcoming(event);
                }}
                className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] text-left text-xs transition-colors duration-150 cursor-pointer"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium text-[var(--foreground)] truncate max-w-56">{event.title}</p>
                  <p className="text-[11px] text-[var(--muted-foreground)] truncate">{metaLine}</p>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  {`${relativeDue} · ${clockTime}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
