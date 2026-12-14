import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  areDesktopNotificationsEnabled,
  setDesktopNotificationsEnabled,
  triggerDesktopNotification,
} from '../../api/desktopNotifications';
import { useNotificationCenter } from '../../stores/notificationCenterStore';
import { TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import { BellIcon } from '../icons/MonolineIcons';

type NotifyFeedbackKey =
  | 'admin.settings.notifyOff'
  | 'admin.settings.notifySent'
  | 'admin.settings.notifyRecorded';

export function DesktopNotificationSettingsCard(): ReactElement {
  const { t } = useTranslation();
  const { redisConnected, pubsubChannel, unreadCount } = useNotificationCenter();
  const [enabled, setEnabled] = useState<boolean>(() => areDesktopNotificationsEnabled());
  const [testing, setTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<NotifyFeedbackKey | null>(null);

  const handleToggle = (): void => {
    const next = !enabled;
    setDesktopNotificationsEnabled(next);
    setEnabled(next);
    setTestFeedback(null);
  };

  const handleSendTest = async (): Promise<void> => {
    setTesting(true);
    setTestFeedback(null);
    try {
      const sent = await triggerDesktopNotification(
        t('admin.settings.testNotifyTitle'),
        t('admin.settings.testNotifyBody'),
        { category: 'test', tone: 'info' },
      );
      setTestFeedback(
        !enabled
          ? 'admin.settings.notifyOff'
          : sent
            ? 'admin.settings.notifySent'
            : 'admin.settings.notifyRecorded',
      );
    } finally {
      setTesting(false);
    }
  };

  return (
    <section
      data-testid="desktop-notification-settings-card"
      className={`${TW_CARD} w-full overflow-hidden`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <BellIcon className="h-4 w-4 text-[var(--foreground)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            {t('admin.settings.notifyTitle')}
          </h3>
          <span
            data-testid="desktop-notification-pubsub-badge"
            title={pubsubChannel}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              redisConnected
                ? 'bg-[var(--success-soft)] text-[var(--success)]'
                : 'border border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`size-1.5 shrink-0 rounded-full ${
                redisConnected ? 'bg-[var(--success)]' : 'bg-[var(--muted-foreground)]'
              }`}
            />
            <span>
              {redisConnected ? t('admin.settings.redisConnected') : t('admin.settings.localBackup')}
            </span>
          </span>
          {unreadCount > 0 ? (
            <span className="rounded-full bg-[var(--link-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--link)] tabular-nums">
              {t('admin.settings.unread', { n: unreadCount })}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          data-testid="test-desktop-notification-btn"
          disabled={testing || !enabled}
          onClick={() => {
            void handleSendTest();
          }}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
        >
          <BellIcon className="h-3.5 w-3.5" />
          <span>{testing ? t('admin.settings.sending') : t('admin.settings.sendTest')}</span>
        </button>
      </div>

      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-[var(--foreground)]">
              {t('admin.settings.notifyToggleTitle')}
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              {t('admin.settings.notifyToggleHint')}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label={t('admin.settings.notifyToggleAria')}
            data-testid="desktop-notifications-toggle"
            onClick={handleToggle}
            className={`relative h-6 w-10 shrink-0 cursor-pointer rounded-full transition-colors duration-150 ${TW_FOCUS_RING} ${
              enabled
                ? 'bg-[var(--success)]'
                : 'border border-[var(--border)] bg-[var(--secondary)]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-1 left-1 h-4 w-4 rounded-full transition-transform duration-150 ${
                enabled
                  ? 'translate-x-4 bg-[var(--background)]'
                  : 'translate-x-0 bg-[var(--muted-foreground)]'
              }`}
            />
          </button>
        </div>

        {testFeedback !== null ? (
          <div
            aria-live="polite"
            data-testid="desktop-notification-feedback"
            className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2 text-[11px] text-[var(--foreground)]"
          >
            {t(testFeedback)}
          </div>
        ) : null}
      </div>
    </section>
  );
}
