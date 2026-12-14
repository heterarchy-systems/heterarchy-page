import type { ReactElement } from 'react';
import type { TFunction } from 'i18next';
import {
  AlertIcon,
  ArchiveBookIcon,
  BellIcon,
  CheckIcon,
  DiscussionIcon,
  GitBranchForkIcon,
  PlanCheckIcon,
  ScheduledIcon,
} from '../icons/MonolineIcons';
import type {
  AppNotificationCategory,
  AppNotificationTone,
} from '../../stores/notificationCenterStore';
import type { ResolvedNotificationJumpTarget } from '../../stores/notificationTriageModel';

export function formatNotificationRelativeTime(
  createdAtMs: number,
  nowMs: number,
  t: TFunction,
): string {
  const diffSec = Math.max(0, Math.floor((nowMs - createdAtMs) / 1000));
  if (diffSec < 45) {
    return t('notifications.justNow');
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return t('notifications.minutesAgo', { count: diffMin });
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return t('notifications.hoursAgo', { count: diffHours });
  }
  const date = new Date(createdAtMs);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${month}/${day} ${hh}:${mm}`;
}

type NotificationCategoryLabelKey =
  | 'notifications.category.discussion'
  | 'notifications.category.adr'
  | 'notifications.category.plan'
  | 'notifications.category.test'
  | 'notifications.category.execution'
  | 'notifications.category.schedule'
  | 'notifications.category.system';

export function notificationCategoryMeta(category: AppNotificationCategory): {
  readonly labelKey: NotificationCategoryLabelKey;
  readonly badgeClass: string;
} {
  switch (category) {
    case 'discussion':
      return {
        labelKey: 'notifications.category.discussion',
        badgeClass: 'bg-[var(--debate-sage-soft)] text-[var(--debate-sage-ink)]',
      };
    case 'adr':
      return {
        labelKey: 'notifications.category.adr',
        badgeClass: 'bg-[var(--debate-butter-soft)] text-[var(--debate-butter-ink)]',
      };
    case 'plan':
    case 'execution':
    case 'dag':
      return {
        labelKey: category === 'plan' ? 'notifications.category.plan' : 'notifications.category.execution',
        badgeClass: 'bg-[var(--debate-lavender-soft)] text-[var(--debate-lavender-ink)]',
      };
    case 'test':
      return {
        labelKey: 'notifications.category.test',
        badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]',
      };
    case 'schedule':
      return {
        labelKey: 'notifications.category.schedule',
        badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]',
      };
    case 'system':
      return {
        labelKey: 'notifications.category.system',
        badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
      };
  }
}

export function renderNotificationToneIcon(
  category: AppNotificationCategory,
  tone: AppNotificationTone,
): ReactElement {
  const toneClass =
    tone === 'success'
      ? 'text-[var(--success)]'
      : tone === 'warning'
        ? 'text-[var(--warning)]'
        : tone === 'error'
          ? 'text-[var(--error)]'
          : 'text-[var(--link)]';

  if (tone === 'warning' || tone === 'error') {
    return <AlertIcon className={`size-4 shrink-0 ${toneClass}`} />;
  }
  if (category === 'adr') {
    return <ArchiveBookIcon className={`size-4 shrink-0 ${toneClass}`} />;
  }
  if (category === 'execution' || category === 'dag') {
    return <GitBranchForkIcon className={`size-4 shrink-0 ${toneClass}`} />;
  }
  if (category === 'plan') {
    return <PlanCheckIcon className={`size-4 shrink-0 ${toneClass}`} />;
  }
  if (category === 'schedule') {
    return <ScheduledIcon className={`size-4 shrink-0 ${toneClass}`} />;
  }
  if (category === 'discussion') {
    return tone === 'success' ? (
      <CheckIcon className={`size-4 shrink-0 ${toneClass}`} />
    ) : (
      <DiscussionIcon className={`size-4 shrink-0 ${toneClass}`} />
    );
  }
  return <BellIcon className={`size-4 shrink-0 ${toneClass}`} />;
}

export function formatJumpActionLabel(
  target: ResolvedNotificationJumpTarget,
  t: TFunction,
): string {
  switch (target.mode) {
    case 'executions':
      return target.eventSeq !== null
        ? t('notifications.triage.openExecutionSeq', { seq: target.eventSeq })
        : t('notifications.triage.openExecution');
    case 'discussion':
      return target.eventSeq !== null
        ? t('notifications.triage.openDiscussionSeq', { seq: target.eventSeq })
        : t('notifications.triage.openDiscussion');
    case 'scheduled':
      return t('notifications.triage.openSchedule');
    case 'chat':
      return t('notifications.triage.openChat');
    case 'inbox':
      return t('notifications.triage.openInbox');
    case 'home':
      return t('notifications.triage.openHome');
  }
}
