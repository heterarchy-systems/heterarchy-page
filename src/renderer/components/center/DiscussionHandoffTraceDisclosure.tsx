import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNativeEffectTitle } from '../../config/modelCatalog';
import { ChevronDownIcon, FolderClosedIcon } from '../icons/MonolineIcons';
import {
  PlanningActionKindIcon,
  type DiscussionPlanningTrace,
} from './DiscussionLivePlanningInspector';

export interface DiscussionHandoffTraceDisclosureProps {
  readonly planningTrace: DiscussionPlanningTrace;
  readonly traceDurationSeconds: string;
  readonly traceCitedPathsOpen: boolean;
  readonly onToggleTraceCitedPaths: () => void;
}

export function DiscussionHandoffTraceDisclosure({
  planningTrace,
  traceDurationSeconds,
  traceCitedPathsOpen,
  onToggleTraceCitedPaths,
}: DiscussionHandoffTraceDisclosureProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="planning-trace-panel"
      className="space-y-3 border-y border-[var(--border)]/50 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)]">
        <span className="font-semibold text-[var(--foreground)]">
          {planningTrace.moderatorModel} · {formatNativeEffectTitle(planningTrace.effect)}
        </span>
        <span className="tabular-nums">
          {t('discussionOutcome.handoff.traceStats', {
            seconds: traceDurationSeconds,
            count: planningTrace.citedPathsCount,
          })}
          {planningTrace.promptChars > 0
            ? t('discussionOutcome.handoff.traceChars', {
                chars: planningTrace.promptChars.toLocaleString(),
              })
            : ''}
        </span>
      </div>

      {planningTrace.reasoningSummary !== null &&
      planningTrace.reasoningSummary.trim().length > 0 ? (
        <div className="space-y-1">
          <span className="block text-[11px] font-semibold text-[var(--muted-foreground)]">
            {t('discussionOutcome.handoff.reasoningSummary')}
          </span>
          <p className="codex-scroll max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--foreground)]">
            {planningTrace.reasoningSummary}
          </p>
        </div>
      ) : null}

      {planningTrace.liveEvents.length > 0 ? (
        <div className="space-y-1.5 border-t border-[var(--border)]/40 pt-2.5">
          <span className="block text-[11px] font-semibold text-[var(--muted-foreground)]">
            {t('discussionOutcome.handoff.toolLog', { count: planningTrace.liveEvents.length })}
          </span>
          <ul className="codex-scroll max-h-44 space-y-1.5 overflow-y-auto pr-1">
            {planningTrace.liveEvents.map((ev, idx) => (
              <li
                key={`${String(ev.sequence)}-${ev.eventType}-${String(idx)}`}
                className="flex items-start gap-2 text-xs"
              >
                <span className="mt-0.5 shrink-0">
                  <PlanningActionKindIcon actionKind={ev.actionKind} />
                </span>
                <div className="min-w-0 flex-1">
                  <span className="font-medium text-[var(--foreground)]">{ev.actionLabel}</span>
                  {ev.detail !== null && ev.detail.trim().length > 0 ? (
                    <span className="ml-1.5 break-all font-mono text-[11px] text-[var(--muted-foreground)]">
                      {ev.detail}
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {planningTrace.citedPaths !== undefined && planningTrace.citedPaths.length > 0 ? (
        <div className="space-y-1.5 border-t border-[var(--border)]/40 pt-2.5">
          <button
            type="button"
            data-testid="trace-cited-paths-toggle"
            aria-expanded={traceCitedPathsOpen}
            onClick={onToggleTraceCitedPaths}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg py-0.5 text-[11px] font-semibold text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)]"
          >
            <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />
            <span>
              {t('discussionOutcome.handoff.citedPathsCount', {
                count: planningTrace.citedPaths.length,
              })}
            </span>
            <ChevronDownIcon
              className={`size-3 shrink-0 transition-transform duration-150 ${
                traceCitedPathsOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          {traceCitedPathsOpen ? (
            <div className="codex-scroll flex max-h-40 flex-wrap items-center gap-1.5 overflow-y-auto">
              {planningTrace.citedPaths.map((citedPath) => (
                <span
                  key={citedPath}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--secondary)]/70 px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
                >
                  <FolderClosedIcon className="size-3 shrink-0 text-[var(--debate-sage-accent)]" />
                  <span>{citedPath}</span>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
