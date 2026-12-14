import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  areDesktopNotificationsEnabled,
  setDesktopNotificationsEnabled,
} from '../../api/desktopNotifications';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import type { AppNotificationItem } from '../../stores/notificationCenterStore';
import { resolveNotificationJumpTarget } from '../../stores/notificationTriageModel';
import { ArrowRightIcon, BellIcon } from '../icons/MonolineIcons';
import { useNow } from '../center/missions/useNow';
import {
  formatJumpActionLabel,
  formatNotificationRelativeTime,
  notificationCategoryMeta,
  renderNotificationToneIcon,
} from './notificationVisuals';

export interface NotificationsTriageViewProps {
  readonly items: readonly AppNotificationItem[];
  readonly selectedItem: AppNotificationItem | null;
  readonly openDecisionCount: number;
  readonly redisConnected: boolean;
  readonly pubsubChannel: string;
  readonly workspaceNameById: ReadonlyMap<string, string>;
  readonly nowMs?: number | undefined;
  readonly keyboardDisabled?: boolean | undefined;
  readonly onSelectItem: (item: AppNotificationItem) => void;
  readonly onToggleRead: (id: string) => void;
  readonly onArchiveItem: (id: string) => void;
  readonly onUnarchiveItem: (id: string) => void;
  readonly onDeleteItem: (id: string) => void;
  readonly onOpenSource: (item: AppNotificationItem) => void;
  readonly onOpenDecisionInbox: () => void;
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

function isInteractiveControlTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.closest('button, a, [role="tab"], [role="button"], [role="menuitem"], summary') !== null
  );
}

interface ShortcutParams {
  readonly items: readonly AppNotificationItem[];
  readonly selectedItem: AppNotificationItem | null;
  readonly disabled: boolean;
  readonly onSelectItem: (item: AppNotificationItem) => void;
  readonly onArchiveItem: (id: string) => void;
  readonly onOpenSource: (item: AppNotificationItem) => void;
}

function dispatchNotificationShortcutKey(
  event: globalThis.KeyboardEvent,
  params: Omit<ShortcutParams, 'disabled'>,
): void {
  const { items, selectedItem, onSelectItem, onArchiveItem, onOpenSource } = params;
  if (items.length === 0) {
    return;
  }
  const foundIdx = selectedItem === null ? 0 : items.findIndex((entry) => entry.id === selectedItem.id);
  const currentIdx = foundIdx >= 0 ? foundIdx : 0;
  const key = event.key.toLowerCase();

  if (key === 'j' || event.key === 'ArrowDown') {
    event.preventDefault();
    const next = items[Math.min(currentIdx + 1, items.length - 1)];
    if (next !== undefined) onSelectItem(next);
    return;
  }
  if (key === 'k' || event.key === 'ArrowUp') {
    event.preventDefault();
    const prev = items[Math.max(currentIdx - 1, 0)];
    if (prev !== undefined) onSelectItem(prev);
    return;
  }

  const active = items[currentIdx];
  if (active === undefined) {
    return;
  }
  if (key === 'e' && active.archived !== true) {
    event.preventDefault();
    const fallback = items[currentIdx + 1] ?? items[currentIdx - 1];
    onArchiveItem(active.id);
    if (fallback !== undefined) onSelectItem(fallback);
    return;
  }
  if (event.key === 'Enter' && !isInteractiveControlTarget(event.target) && resolveNotificationJumpTarget(active) !== null) {
    event.preventDefault();
    onOpenSource(active);
  }
}

function useNotificationTriageShortcuts(params: ShortcutParams): void {
  const { items, selectedItem, disabled, onSelectItem, onArchiveItem, onOpenSource } = params;

  useEffect(() => {
    if (disabled) {
      return undefined;
    }
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey || isEditableKeyboardTarget(event.target)) {
        return;
      }
      dispatchNotificationShortcutKey(event, {
        items,
        selectedItem,
        onSelectItem,
        onArchiveItem,
        onOpenSource,
      });
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [disabled, items, onArchiveItem, onOpenSource, onSelectItem, selectedItem]);
}

function NotificationDetailCard(props: {
  readonly item: AppNotificationItem;
  readonly workspaceLabel: string | null;
  readonly redisConnected: boolean;
  readonly pubsubChannel: string;
  readonly nowMs: number;
  readonly onToggleRead: (id: string) => void;
  readonly onArchiveItem: (id: string) => void;
  readonly onUnarchiveItem: (id: string) => void;
  readonly onDeleteItem: (id: string) => void;
  readonly onOpenSource: (item: AppNotificationItem) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { item } = props;
  const cat = notificationCategoryMeta(item.category);
  const jumpTarget = resolveNotificationJumpTarget(item);
  const seq = item.eventSeq ?? item.targetTurnSeq;
  const targetRef = item.entityId ?? item.targetSessionId ?? item.dedupeKey ?? item.id;

  return (
    <article data-testid="notifications-detail-card" className={`${TW_CARD} overflow-hidden`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--card-border)] px-5 py-4">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {renderNotificationToneIcon(item.category, item.tone)}
            <span className={`rounded-lg px-2 py-0.5 font-semibold leading-none ${cat.badgeClass}`}>
              {t(cat.labelKey)}
            </span>
            {props.workspaceLabel !== null ? (
              <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-medium text-[var(--foreground)]">
                {props.workspaceLabel}
              </span>
            ) : null}
            {item.epochNumber !== undefined ? (
              <span className="rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] px-1.5 py-0.5 font-mono font-medium text-[var(--foreground)] tabular-nums">
                {`E${String(item.epochNumber)}`}
              </span>
            ) : null}
            {seq !== undefined ? (
              <span
                data-testid="notifications-detail-seq"
                className="rounded-lg bg-[var(--link-soft)] px-1.5 py-0.5 font-mono font-medium text-[var(--link)] tabular-nums"
              >
                {t('notifications.triage.seqBadge', { seq })}
              </span>
            ) : null}
            {item.nodeId !== undefined ? (
              <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[var(--muted-foreground)]">
                {t('notifications.triage.nodeBadge', { nodeId: item.nodeId })}
              </span>
            ) : null}
            <span className="font-mono text-[var(--muted-foreground)] tabular-nums">
              {formatNotificationRelativeTime(item.createdAtMs, props.nowMs, t)}
            </span>
          </div>
          <h2 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
            {item.title}
          </h2>
        </div>

        {jumpTarget !== null ? (
          <button
            type="button"
            data-testid="notifications-open-source-btn"
            onClick={() => {
              props.onOpenSource(item);
            }}
            className={`${TW_BTN_PRIMARY} shrink-0 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <span>{formatJumpActionLabel(jumpTarget, t)}</span>
            <ArrowRightIcon className="size-3.5" />
          </button>
        ) : null}
      </div>

      <div className="space-y-4 px-5 py-4 text-xs">
        <p className="leading-relaxed text-[var(--foreground)] whitespace-pre-wrap">{item.body}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--card-border)] pt-3 text-[11px] text-[var(--muted-foreground)]">
          <span>
            {t('notifications.triage.sourceMetadata')}:{' '}
            <span className="font-mono text-[var(--foreground)]">{targetRef}</span>
          </span>
          <span className="font-mono">
            {t('notifications.triage.channelLabel')}:{' '}
            {props.redisConnected ? props.pubsubChannel : t('notifications.localBackupMode')}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--card-border)] bg-[var(--sidebar)] px-5 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="notifications-detail-toggle-read"
            onClick={() => {
              props.onToggleRead(item.id);
            }}
            className={`${TW_BTN_SECONDARY} cursor-pointer ${TW_FOCUS_RING}`}
          >
            {t(item.read ? 'notifications.triage.markUnread' : 'notifications.triage.markRead')}
          </button>
          {item.archived === true ? (
            <button
              type="button"
              data-testid="notifications-detail-unarchive"
              onClick={() => {
                props.onUnarchiveItem(item.id);
              }}
              className={`${TW_BTN_SECONDARY} cursor-pointer ${TW_FOCUS_RING}`}
            >
              {t('notifications.triage.unarchiveAction')}
            </button>
          ) : (
            <button
              type="button"
              data-testid="notifications-detail-archive"
              onClick={() => {
                props.onArchiveItem(item.id);
              }}
              className={`${TW_BTN_SECONDARY} cursor-pointer ${TW_FOCUS_RING}`}
            >
              {t('notifications.triage.archiveAction')}
            </button>
          )}
          <button
            type="button"
            data-testid="notifications-detail-delete"
            onClick={() => {
              props.onDeleteItem(item.id);
            }}
            className={`px-3 py-1.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] text-xs font-medium text-[var(--muted-foreground)] hover:bg-[var(--error-soft)] hover:text-[var(--error)] transition-colors cursor-pointer ${TW_FOCUS_RING}`}
          >
            {t('notifications.delete')}
          </button>
        </div>
      </div>
    </article>
  );
}

export function NotificationsTriageView(props: NotificationsTriageViewProps): ReactElement {
  const { t } = useTranslation();
  const liveNowMs = useNow();
  const resolvedNowMs = props.nowMs ?? liveNowMs;
  const [osBannerEnabled, setOsBannerEnabled] = useState<boolean>(() =>
    areDesktopNotificationsEnabled(),
  );

  useNotificationTriageShortcuts({
    items: props.items,
    selectedItem: props.selectedItem,
    disabled: props.keyboardDisabled === true,
    onSelectItem: props.onSelectItem,
    onArchiveItem: props.onArchiveItem,
    onOpenSource: props.onOpenSource,
  });

  const handleToggleOsBanner = (): void => {
    const next = !osBannerEnabled;
    setDesktopNotificationsEnabled(next);
    setOsBannerEnabled(next);
  };

  const selected = props.selectedItem;
  const wsKey = selected !== null ? (selected.workspaceId ?? selected.projectId ?? '') : '';
  const workspaceLabel = wsKey.length > 0 ? (props.workspaceNameById.get(wsKey) ?? null) : null;

  return (
    <section
      data-testid="notifications-triage-view"
      aria-label={t('notifications.triage.title')}
      className="codex-scroll min-h-0 flex-1 overflow-y-auto"
    >
      <div className="mx-auto w-full max-w-3xl space-y-5 px-6 py-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
              {t('notifications.triage.title')}
            </h1>
            <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
              {t('notifications.triage.shortcutHint')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="notifications-os-banner-toggle"
              aria-pressed={osBannerEnabled}
              onClick={handleToggleOsBanner}
              className={`${TW_BTN_SECONDARY} cursor-pointer ${TW_FOCUS_RING}`}
            >
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${
                  osBannerEnabled ? 'bg-[var(--success)]' : 'bg-[var(--muted-foreground)]'
                }`}
              />
              <span>
                {t(
                  osBannerEnabled
                    ? 'notifications.triage.osBannerOn'
                    : 'notifications.triage.osBannerOff',
                )}
              </span>
            </button>
            <button
              type="button"
              data-testid="notifications-goto-inbox-btn"
              onClick={props.onOpenDecisionInbox}
              className={`${TW_BTN_SECONDARY} cursor-pointer tabular-nums ${TW_FOCUS_RING}`}
            >
              {t('notifications.triage.decisionInboxButton', { count: props.openDecisionCount })}
            </button>
          </div>
        </header>

        {selected === null ? (
          <div
            data-testid="notifications-detail-empty"
            className={`${TW_CARD} flex flex-col items-center justify-center gap-2 px-6 py-10 text-center`}
          >
            <BellIcon className="size-6 text-[var(--muted-foreground)] opacity-60" />
            <h2 className="text-sm font-semibold text-[var(--foreground)]">
              {t('notifications.triage.emptyTitle')}
            </h2>
            <p className="max-w-md text-xs leading-relaxed text-[var(--muted-foreground)]">
              {t('notifications.triage.separationBody')}
            </p>
          </div>
        ) : (
          <NotificationDetailCard
            item={selected}
            workspaceLabel={workspaceLabel}
            redisConnected={props.redisConnected}
            pubsubChannel={props.pubsubChannel}
            nowMs={resolvedNowMs}
            onToggleRead={props.onToggleRead}
            onArchiveItem={props.onArchiveItem}
            onUnarchiveItem={props.onUnarchiveItem}
            onDeleteItem={props.onDeleteItem}
            onOpenSource={props.onOpenSource}
          />
        )}

        <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] px-5 py-4 space-y-1.5 text-xs">
          <h3 className="font-semibold text-[var(--foreground)]">
            {t('notifications.triage.separationHeading')}
          </h3>
          <p className="leading-relaxed text-[var(--muted-foreground)]">
            {t('notifications.triage.separationBody')}
          </p>
        </div>
      </div>
    </section>
  );
}
