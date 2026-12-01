import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertIcon,
  ArchiveBookIcon,
  BellIcon,
  CheckIcon,
  CloseIcon,
  DiscussionIcon,
  PlanCheckIcon,
  TrashIcon,
} from '../icons/MonolineIcons';
import {
  defaultNotificationCenterStore,
  useNotificationCenter,
  type AppNotificationCategory,
  type AppNotificationItem,
  type AppNotificationTone,
  type NotificationCenterStore,
} from '../../stores/notificationCenterStore';

function formatNotificationRelativeTime(createdAtMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - createdAtMs) / 1000));
  if (diffSec < 45) {
    return '방금 전';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${String(diffMin)}분 전`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return `${String(diffHours)}시간 전`;
  }
  const d = new Date(createdAtMs);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${month}/${day} ${hh}:${mm}`;
}

function categoryMeta(category: AppNotificationCategory): {
  readonly label: string;
  readonly badgeClass: string;
} {
  switch (category) {
    case 'discussion':
      return {
        label: '토론',
        badgeClass: 'bg-[var(--debate-sage-soft)] text-[var(--debate-sage-ink)]',
      };
    case 'adr':
      return {
        label: 'ADR',
        badgeClass: 'bg-[var(--debate-butter-soft)] text-[var(--debate-butter-ink)]',
      };
    case 'plan':
      return {
        label: '계획',
        badgeClass: 'bg-[var(--debate-lavender-soft)] text-[var(--debate-lavender-ink)]',
      };
    case 'test':
      return {
        label: '테스트',
        badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]',
      };
    case 'system':
      return {
        label: '시스템',
        badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
      };
  }
}

function renderNotificationIcon(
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
  if (category === 'plan') {
    return <PlanCheckIcon className={`size-4 shrink-0 ${toneClass}`} />;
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

export interface SidebarNotificationBellProps {
  readonly store?: NotificationCenterStore | undefined;
  readonly onSelectSession?: ((sessionId: string, targetTurnSeq?: number) => void) | undefined;
}

/**
 * Compact Bell + Unread Count trigger positioned directly beside "Heterarchy" in ProjectSidebar,
 * opening a portaled Notification History Popover without sidebar overflow clipping.
 */
export function SidebarNotificationBell({
  store = defaultNotificationCenterStore,
  onSelectSession,
}: SidebarNotificationBellProps): ReactElement {
  const { items, unreadCount, ringBurstKey, redisConnected, pubsubChannel } =
    useNotificationCenter(store);
  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [anchorPos, setAnchorPos] = useState<{ readonly top: number; readonly left: number }>({
    top: 76,
    left: 60,
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const updateAnchorPosition = useCallback((): void => {
    const btn = triggerRef.current;
    if (btn === null || typeof window === 'undefined') {
      return;
    }
    const rect = btn.getBoundingClientRect();
    const popoverWidth = 320;
    const maxLeft = Math.max(12, window.innerWidth - popoverWidth - 12);
    const preferredLeft =
      rect.left > window.innerWidth / 2
        ? Math.round(rect.right - popoverWidth)
        : Math.round(rect.left - 8);
    setAnchorPos({
      top: Math.round(rect.bottom + 6),
      left: Math.min(Math.max(12, preferredLeft), maxLeft),
    });
  }, []);

  const togglePopover = (): void => {
    if (!open) {
      store.pruneExpired(Date.now());
      updateAnchorPosition();
      setNowMs(Date.now());
    }
    setOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const handlePointerDown = (event: globalThis.PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (triggerRef.current?.contains(target) === true) {
        return;
      }
      if (popoverRef.current?.contains(target) === true) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    const handleResize = (): void => {
      updateAnchorPosition();
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, updateAnchorPosition]);

  const visibleItems = useMemo(
    () => (filterMode === 'unread' ? items.filter((item) => !item.read) : items),
    [items, filterMode],
  );

  const handleActivateItem = (item: AppNotificationItem): void => {
    store.markRead(item.id);
    if (item.targetSessionId !== undefined && onSelectSession !== undefined) {
      onSelectSession(item.targetSessionId, item.targetTurnSeq);
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="sidebar-notification-bell-button"
        aria-label={
          unreadCount > 0
            ? `알림 히스토리 열기 (읽지 않은 알림 ${String(unreadCount)}개)`
            : '알림 히스토리 열기'
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        title={
          unreadCount > 0
            ? `알림 히스토리 · 읽지 않음 ${String(unreadCount)}건 (${redisConnected ? 'Redis Pub/Sub 연결됨' : '로컬 백업'})`
            : `알림 히스토리 (${redisConnected ? 'Redis Pub/Sub 연결됨' : '로컬 백업'})`
        }
        onClick={togglePopover}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
          unreadCount > 0
            ? 'border-[var(--link)]/45 bg-[var(--link-soft)] text-[var(--link)] hover:border-[var(--link)]/70'
            : open
              ? 'border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]'
              : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--secondary)]'
        }`}
      >
        <span
          key={ringBurstKey > 0 ? `bell-chime-${String(ringBurstKey)}` : undefined}
          data-burst={ringBurstKey > 0 ? 'true' : 'false'}
          className="notification-bell-icon inline-flex items-center justify-center"
        >
          <BellIcon className="size-3.5 shrink-0" />
        </span>
        <span>알림</span>
        {redisConnected ? (
          <span
            data-testid="sidebar-notification-redis-dot"
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-[var(--success)]"
          />
        ) : null}
        {unreadCount > 0 ? (
          <span
            data-testid="sidebar-notification-unread-badge"
            className="rounded-full bg-[var(--link)] px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-[var(--primary-foreground)] tabular-nums"
          >
            {unreadCount > 99 ? '99+' : String(unreadCount)}
          </span>
        ) : null}
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label="알림 히스토리"
              data-testid="sidebar-notification-popover"
              style={{ top: `${String(anchorPos.top)}px`, left: `${String(anchorPos.left)}px` }}
              className="fixed z-50 flex w-80 max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)] shadow-[var(--shadow-floating)]"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-2.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <BellIcon className="size-3.5 shrink-0 text-[var(--foreground)]" />
                  <span className="text-xs font-semibold text-[var(--foreground)]">
                    알림 히스토리
                  </span>
                  <span className="rounded-full bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--muted-foreground)] tabular-nums">
                    {String(items.length)}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {unreadCount > 0 ? (
                    <button
                      type="button"
                      data-testid="notification-mark-all-read-btn"
                      onClick={() => {
                        store.markAllRead();
                      }}
                      className="cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-medium text-[var(--link)] transition-colors duration-150 hover:bg-[var(--link-soft)]"
                    >
                      모두 읽음
                    </button>
                  ) : null}
                  {items.length > 0 ? (
                    <button
                      type="button"
                      data-testid="notification-clear-all-btn"
                      aria-label="알림 히스토리 전체 비우기"
                      title="전체 비우기"
                      onClick={() => {
                        store.clearAll();
                      }}
                      className="cursor-pointer rounded-lg p-1 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--error-soft)] hover:text-[var(--error)]"
                    >
                      <TrashIcon className="size-3.5" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label="알림 히스토리 닫기"
                    onClick={() => {
                      setOpen(false);
                    }}
                    className="cursor-pointer rounded-lg p-1 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                  >
                    <CloseIcon className="size-3.5" />
                  </button>
                </div>
              </div>

              {/* Filter & Redis Pub/Sub Status Bar */}
              <div className="border-b border-[var(--card-border)] px-3 py-1.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="notification-filter-all"
                      aria-pressed={filterMode === 'all'}
                      onClick={() => {
                        setFilterMode('all');
                      }}
                      className={`cursor-pointer rounded-lg px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                        filterMode === 'all'
                          ? 'bg-[var(--secondary)] font-semibold text-[var(--foreground)]'
                          : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      전체 ({String(items.length)})
                    </button>
                    <button
                      type="button"
                      data-testid="notification-filter-unread"
                      aria-pressed={filterMode === 'unread'}
                      onClick={() => {
                        setFilterMode('unread');
                      }}
                      className={`cursor-pointer rounded-lg px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                        filterMode === 'unread'
                          ? 'bg-[var(--secondary)] font-semibold text-[var(--foreground)]'
                          : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      안 읽음 ({String(unreadCount)})
                    </button>
                  </div>
                  <span
                    data-testid="notification-retention-label"
                    className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)]"
                  >
                    최대 3일 보관
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span
                    data-testid="notification-pubsub-status"
                    title={pubsubChannel}
                    className={`inline-flex items-center gap-1.5 font-mono ${
                      redisConnected ? 'text-[var(--success)]' : 'text-[var(--muted-foreground)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`size-1.5 shrink-0 rounded-full ${
                        redisConnected ? 'bg-[var(--success)]' : 'bg-[var(--muted-foreground)]'
                      }`}
                    />
                    <span>{redisConnected ? 'Redis Pub/Sub · 실시간' : '로컬 백업 모드'}</span>
                  </span>
                  <span className="truncate font-mono text-[var(--muted-foreground)]">
                    EX 259200s
                  </span>
                </div>
              </div>

              {/* Notification Items */}
              <div className="codex-scroll max-h-80 overflow-y-auto divide-y divide-[var(--card-border)]">
                {visibleItems.length === 0 ? (
                  <div
                    data-testid="notification-history-empty"
                    className="flex flex-col items-center justify-center gap-1.5 px-4 py-8 text-center"
                  >
                    <BellIcon className="size-5 text-[var(--muted-foreground)] opacity-60" />
                    <p className="text-xs font-medium text-[var(--foreground)]">
                      {filterMode === 'unread'
                        ? '읽지 않은 알림이 없어요.'
                        : '아직 도착한 알림이 없어요.'}
                    </p>
                    <p className="text-[11px] text-[var(--muted-foreground)]">
                      토론 완료·중단, 계획/ADR 초안, 테스트 알림이 Redis Pub/Sub 및 3일 히스토리에 기록됩니다.
                    </p>
                  </div>
                ) : (
                  visibleItems.map((item) => {
                    const cat = categoryMeta(item.category);
                    return (
                      <div
                        key={item.id}
                        data-testid={`notification-history-item-${item.id}`}
                        data-unread={item.read ? 'false' : 'true'}
                        className={`group flex items-start justify-between gap-2 px-3.5 py-2.5 transition-colors duration-150 ${
                          item.read
                            ? 'bg-[var(--card)] hover:bg-[var(--sidebar)]'
                            : 'bg-[var(--link-soft)]/45 hover:bg-[var(--link-soft)]/75'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            handleActivateItem(item);
                          }}
                          className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left"
                        >
                          <div className="mt-0.5 shrink-0">
                            {renderNotificationIcon(item.category, item.tone)}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {!item.read ? (
                                <span
                                  aria-label="읽지 않음"
                                  className="size-1.5 shrink-0 rounded-full bg-[var(--link)]"
                                />
                              ) : null}
                              <span
                                className={`rounded-lg px-1.5 py-0.5 text-[11px] font-semibold leading-none ${cat.badgeClass}`}
                              >
                                {cat.label}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                                {formatNotificationRelativeTime(item.createdAtMs, nowMs)}
                              </span>
                            </div>
                            <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                              {item.title}
                            </div>
                            <p className="line-clamp-2 text-[11px] leading-snug text-[var(--muted-foreground)]">
                              {item.body}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          data-testid={`notification-delete-btn-${item.id}`}
                          aria-label="알림 삭제"
                          title="알림 삭제"
                          onClick={() => {
                            store.removeItem(item.id);
                          }}
                          className="mt-0.5 shrink-0 cursor-pointer rounded-lg p-1 text-[var(--muted-foreground)] opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                        >
                          <CloseIcon className="size-3" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export interface NotificationToastViewportProps {
  readonly store?: NotificationCenterStore | undefined;
  readonly onSelectSession?: ((sessionId: string, targetTurnSeq?: number) => void) | undefined;
}

/**
 * Top-right live in-app toast banner stack ensuring immediate visual action whenever
 * a notification fires, even if macOS Focus or foreground window suppression hides OS banners.
 */
export function NotificationToastViewport({
  store = defaultNotificationCenterStore,
  onSelectSession,
}: NotificationToastViewportProps): ReactElement | null {
  const { activeToasts } = useNotificationCenter(store);
  const reduceMotion = useReducedMotion() === true;

  if (activeToasts.length === 0) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="실시간 알림"
      aria-live="polite"
      data-testid="in-app-notification-viewport"
      className="pointer-events-none fixed top-12 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      <AnimatePresence initial={false}>
        {activeToasts.map((toast) => {
          const cat = categoryMeta(toast.category);
          return (
            <motion.div
              key={toast.id}
              data-testid="in-app-notification-toast"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.97 }}
              transition={{ duration: reduceMotion ? 0.1 : 0.22, ease: [0.16, 1, 0.3, 1] }}
              onMouseEnter={() => {
                store.pauseToast(toast.id);
              }}
              onMouseLeave={() => {
                store.resumeToast(toast.id);
              }}
              className="pointer-events-auto flex items-start justify-between gap-2.5 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-3.5 py-3 shadow-[var(--shadow-floating)]"
            >
              <button
                type="button"
                onClick={() => {
                  store.markRead(toast.id);
                  store.dismissToast(toast.id);
                  if (toast.targetSessionId !== undefined && onSelectSession !== undefined) {
                    onSelectSession(toast.targetSessionId, toast.targetTurnSeq);
                  }
                }}
                className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left"
              >
                <div className="mt-0.5 shrink-0">
                  {renderNotificationIcon(toast.category, toast.tone)}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-lg px-1.5 py-0.5 text-[11px] font-semibold leading-none ${cat.badgeClass}`}
                    >
                      {cat.label}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                      방금 전
                    </span>
                  </div>
                  <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                    {toast.title}
                  </div>
                  <p className="line-clamp-2 text-[11px] leading-snug text-[var(--muted-foreground)]">
                    {toast.body}
                  </p>
                </div>
              </button>

              <button
                type="button"
                data-testid="dismiss-notification-toast-btn"
                aria-label="알림 배너 닫기"
                onClick={() => {
                  store.dismissToast(toast.id);
                }}
                className="shrink-0 cursor-pointer rounded-lg p-1 text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
              >
                <CloseIcon className="size-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
