import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  formatSeatAssistantBadge,
  parseBackstageAssistantLabel,
  type DiscussionAssistantsMap,
  type DiscussionDebaterRole,
} from './discussionAssistantConfig';
import type { DiscussionReasoningEntry } from './runDiscussion';

/** Compact backstage assistant badge shown under Participant A/B wings in `DiscussionArenaView`. */
export function DiscussionArenaAssistantBadge({
  role,
  assistants,
}: {
  readonly role: DiscussionDebaterRole;
  readonly assistants?: DiscussionAssistantsMap | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const badge = formatSeatAssistantBadge(assistants?.[role], t);
  if (badge === null) {
    return null;
  }
  return (
    <div
      data-testid={`discussion-arena-assistant-badge-${role}`}
      className="flex max-w-full items-center gap-1 truncate text-[11px] text-[var(--debate-lavender-accent)]"
    >
      <span className="truncate">{badge}</span>
    </div>
  );
}

/** Renders an individual live/completed activity trace entry, styling backstage scouting events. */
export function DiscussionActivityTraceItem({
  activity,
  icon,
}: {
  readonly activity: DiscussionReasoningEntry;
  readonly icon: ReactElement;
}): ReactElement {
  const backstage = parseBackstageAssistantLabel(activity.label);
  return (
    <li
      data-testid={backstage !== null ? 'discussion-backstage-assistant-activity' : undefined}
      className="flex min-w-0 items-center gap-2 text-xs text-[var(--muted-foreground)]"
    >
      {icon}
      {backstage !== null ? (
        <>
          <span className="shrink-0 rounded-lg bg-[var(--debate-lavender-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--debate-lavender-accent)]">
            {backstage.prefix}
          </span>
          {backstage.rest.length > 0 ? (
            <span className="shrink-0 text-[var(--foreground)]">{backstage.rest}</span>
          ) : null}
        </>
      ) : (
        <span className="shrink-0 text-[var(--foreground)]">{activity.label}</span>
      )}
      {activity.detail !== null ? (
        <span className="min-w-0 truncate text-[var(--muted-foreground)]">
          {activity.detail}
        </span>
      ) : null}
    </li>
  );
}
