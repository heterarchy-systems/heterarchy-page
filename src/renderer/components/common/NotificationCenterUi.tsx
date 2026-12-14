import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CloseIcon } from '../icons/MonolineIcons';
import {
  notificationCategoryMeta,
  renderNotificationToneIcon,
} from '../notifications/notificationVisuals';
import {
  defaultNotificationCenterStore,
  useNotificationCenter,
  type NotificationCenterStore,
} from '../../stores/notificationCenterStore';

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
  const { t } = useTranslation();
  const { activeToasts } = useNotificationCenter(store);
  const reduceMotion = useReducedMotion() === true;

  if (activeToasts.length === 0) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label={t('notifications.live')}
      aria-live="polite"
      data-testid="in-app-notification-viewport"
      className="pointer-events-none fixed top-12 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      <AnimatePresence initial={false}>
        {activeToasts.map((toast) => {
          const cat = notificationCategoryMeta(toast.category);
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
                  void store.markRead(toast.id);
                  store.dismissToast(toast.id);
                  if (toast.targetSessionId !== undefined && onSelectSession !== undefined) {
                    onSelectSession(toast.targetSessionId, toast.targetTurnSeq);
                  }
                }}
                className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left"
              >
                <div className="mt-0.5 shrink-0">
                  {renderNotificationToneIcon(toast.category, toast.tone)}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-lg px-1.5 py-0.5 text-[11px] font-semibold leading-none ${cat.badgeClass}`}
                    >
                      {t(cat.labelKey)}
                    </span>
                    {toast.epochNumber !== undefined ? (
                      <span
                        data-testid={`notification-toast-epoch-${toast.id}`}
                        className="rounded-lg border border-[var(--card-border)] bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-[var(--foreground)] tabular-nums"
                      >
                        {`E${String(toast.epochNumber)}`}
                      </span>
                    ) : null}
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      {t('notifications.justNow')}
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
                aria-label={t('notifications.dismissToast')}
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
