import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  areDesktopNotificationsEnabled,
  DESKTOP_NOTIFICATIONS_ENABLED_KEY,
} from '../../src/renderer/api/desktopNotifications';
import type {
  ConsoleNotificationItem,
  ConsoleNotificationPubSubEvent,
  DiscussionPersonaItem,
  PublishConsoleNotificationRequest,
  UpsertDiscussionPersonaRequest,
} from '../../src/renderer/api/types';
import {
  SettingsView,
  type SettingsViewProps,
} from '../../src/renderer/components/center/SettingsView';
import { ThreadHeader } from '../../src/renderer/components/center/ThreadHeader';
import {
  NotificationCenterStore,
  type NotificationPubSubTransport,
} from '../../src/renderer/stores/notificationCenterStore';
import { defaultDiscussionPersonaAssignmentsStore } from '../../src/renderer/stores/discussionPersonaAssignmentsStore';
import type {
  DesktopAppInfo,
  HeterarchyDesktopBridge,
  TerminalCapabilityStatus,
} from '../../src/shared/ipc';

const BASE_PROPS: SettingsViewProps = {
  gatewayHealth: 'online',
  daemonLogs: null,
  isLoadingLogs: false,
  logsError: null,
  onRefreshLogs: () => undefined,
  onRetryGateway: () => undefined,
};

const BUILTIN_TRIAD: DiscussionPersonaItem = {
  personaId: 'triad-adversarial-audit',
  displayName: '3인 공방 감사 팩',
  description: '구현파 vs 레드팀 vs RFC 의장',
  roleScope: 'triad',
  instructions: '',
  seats: {
    a: 'pragmatic-builder',
    moderator: 'rfc-chief-architect',
    b: 'security-redteam',
  },
  builtIn: true,
  updatedAtMs: 100,
};

const CUSTOM_PERSONA: DiscussionPersonaItem = {
  personaId: 'custom-perf',
  displayName: '성능 감사관',
  description: 'N+1 및 메모리 할당 감사',
  roleScope: 'b',
  instructions: '모든 SQLite 루프와 직렬화를 점검합니다.',
  seats: null,
  builtIn: false,
  updatedAtMs: 200,
};

const MODERATOR_PERSONA: DiscussionPersonaItem = {
  personaId: 'neutral-steering-moderator',
  displayName: '중립 스티어링·흐름 정리 중재자',
  description: '주제 이탈 복귀 스티어링 및 사견 배제 중립 정리',
  roleScope: 'moderator',
  instructions: '사견 없이 중립을 지키고 흐름을 정돈합니다.',
  seats: null,
  builtIn: false,
  updatedAtMs: 300,
};

function installBridge(sendNotification: HeterarchyDesktopBridge['sendNotification']): void {
  const appInfo: DesktopAppInfo = {
    appName: 'Heterarchy',
    appVersion: '0.1.0',
    electronVersion: '45.3.4',
    platform: 'darwin',
    gatewayUrl: 'https://gateway.example.com',
    sandboxed: true,
    contextIsolated: true,
    nodeIntegration: false,
  };
  const terminalStatus: TerminalCapabilityStatus = {
    available: false,
    mode: 'status-only',
    defaultShell: '/bin/zsh',
    reason: 'Status-only',
  };
  Object.defineProperty(window, 'heterarchyDesktop', {
    value: {
      pickDirectory: () => Promise.resolve(null),
      getAppInfo: () => Promise.resolve(appInfo),
      getTerminalCapability: () => Promise.resolve(terminalStatus),
      closeWindow: () => Promise.resolve(),
      sendNotification,
    } satisfies HeterarchyDesktopBridge,
    configurable: true,
    writable: true,
  });
}

describe('SettingsView personas (.toml) & desktop notifications', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    Reflect.deleteProperty(window, 'heterarchyDesktop');
  });

  it('places desktop notification settings under "설정" tab and renders interactive animated Triad persona stage at top of personas tab', async () => {
    const user = userEvent.setup();
    const sendSpy = vi.fn(() => Promise.resolve(true));
    installBridge(sendSpy);

    const { rerender } = render(
      <SettingsView
        {...BASE_PROPS}
        discussionPersonas={[BUILTIN_TRIAD, CUSTOM_PERSONA]}
        initialSection="personas"
        sectionNonce={1}
      />,
    );

    // Personas tab no longer renders DesktopNotificationSettingsCard; instead renders TriadPersonaInjectionStage at top!
    expect(screen.queryByTestId('desktop-notification-settings-card')).toBeNull();
    expect(screen.getByTestId('triad-persona-injection-stage')).toBeTruthy();
    expect(screen.getByTestId('discussion-persona-settings-card')).toBeTruthy();

    // Click Participant B circle -> opens persona injection panel -> select CUSTOM_PERSONA ("성능 감사관")
    await user.click(screen.getByTestId('triad-persona-circle-b'));
    expect(screen.getByTestId('triad-persona-selector-panel').textContent).toContain('참가자 B');
    await user.click(screen.getByTestId('triad-inject-option-custom-perf'));
    expect(screen.getByTestId('triad-persona-circle-b').getAttribute('data-injected')).toBe(
      'true',
    );
    expect(screen.getByTestId('triad-persona-circle-badge-b').textContent).toContain(
      '성능 감사관',
    );

    // Click 3-seat triad pack -> illuminates all 3 circles simultaneously
    await user.click(screen.getByTestId('triad-inject-pack-triad-adversarial-audit'));
    expect(screen.getByTestId('triad-persona-circle-a').getAttribute('data-injected')).toBe(
      'true',
    );
    expect(
      screen.getByTestId('triad-persona-circle-moderator').getAttribute('data-injected'),
    ).toBe('true');
    expect(screen.getByTestId('triad-persona-circle-b').getAttribute('data-injected')).toBe(
      'true',
    );

    // Switch to "설정" tab (settings-section-cli) -> verify renamed tab label and DesktopNotificationSettingsCard
    const generalSettingsTab = screen.getByTestId('settings-section-cli');
    expect(generalSettingsTab.textContent).toBe('설정');
    await user.click(generalSettingsTab);

    expect(screen.getByTestId('desktop-notification-settings-card')).toBeTruthy();
    await user.click(screen.getByTestId('test-desktop-notification-btn'));
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('desktop-notification-feedback').textContent).toContain(
      '테스트 알림을 전송했습니다',
    );

    const toggle = screen.getByTestId('desktop-notifications-toggle');
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    await user.click(toggle);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(areDesktopNotificationsEnabled()).toBe(false);
    expect(window.localStorage.getItem(DESKTOP_NOTIFICATIONS_ENABLED_KEY)).toBe('false');
    expect(
      screen.getByTestId<HTMLButtonElement>('test-desktop-notification-btn').disabled,
    ).toBe(true);

    // Switching away manually then receiving a new sectionNonce navigates back to personas
    await user.click(screen.getByTestId('settings-section-connection'));
    expect(screen.queryByTestId('discussion-persona-settings-card')).toBeNull();

    rerender(<SettingsView {...BASE_PROPS} initialSection="personas" sectionNonce={2} />);
    expect(screen.getByTestId('discussion-persona-settings-card')).toBeTruthy();
  });

  it('supports .toml file upload, size rejection, example template insertion, instructions preview, and custom deletion', async () => {
    const user = userEvent.setup();
    const onUpsert = vi
      .fn<(req: UpsertDiscussionPersonaRequest) => Promise<void>>()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('invalid TOML schema_version'));
    const onDelete = vi.fn<(personaId: string) => Promise<void>>().mockResolvedValue(undefined);
    const onRefresh = vi.fn();

    render(
      <SettingsView
        {...BASE_PROPS}
        discussionPersonas={[BUILTIN_TRIAD, CUSTOM_PERSONA]}
        onUpsertDiscussionPersona={onUpsert}
        onDeleteDiscussionPersona={onDelete}
        onRefreshDiscussionPersonas={onRefresh}
      />,
    );

    await user.click(screen.getByTestId('settings-section-personas'));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // Built-in triad cannot be deleted; custom persona can
    expect(screen.queryByTestId('delete-persona-triad-adversarial-audit')).toBeNull();
    expect(screen.getByTestId('delete-persona-custom-perf')).toBeTruthy();
    expect(screen.getByTestId('discussion-persona-item-triad-adversarial-audit').textContent).toContain(
      'A: pragmatic-builder',
    );

    // Expandable instructions preview
    await user.click(screen.getByTestId('toggle-persona-instructions-custom-perf'));
    expect(screen.getByTestId('persona-instructions-preview-custom-perf').textContent).toContain(
      'SQLite 루프',
    );

    // Reject oversized (> 32 KiB) file client-side
    const fileInput = screen.getByTestId('persona-toml-file-input');
    const oversizedFile = new File(['a'.repeat(32 * 1024 + 5)], 'huge.toml', {
      type: 'text/plain',
    });
    await user.upload(fileInput, oversizedFile);
    expect(screen.getByTestId('persona-error-alert').textContent).toContain('32 KiB');
    expect(onUpsert).not.toHaveBeenCalled();

    // Fill example template & save
    await user.click(screen.getByTestId('fill-persona-toml-example-btn'));
    expect(screen.getByTestId<HTMLInputElement>('persona-file-name-input').value).toBe(
      'performance-profiler.toml',
    );
    await user.click(screen.getByTestId('save-persona-toml-btn'));
    await waitFor(() => {
      expect(onUpsert).toHaveBeenCalledTimes(1);
    });
    const savedArg = onUpsert.mock.calls[0]?.[0];
    expect(savedArg?.fileName).toBe('performance-profiler.toml');
    expect(savedArg?.tomlContent).toContain('schema_version = 1');
    expect(screen.getByTestId('persona-success-banner').textContent).toContain('등록되었습니다');

    // Upload valid .toml file & observe rejection surfacing cleanly
    const customFile = new File(['schema_version = 99'], 'broken.toml', { type: 'text/plain' });
    await user.upload(fileInput, customFile);
    expect(screen.getByTestId<HTMLInputElement>('persona-file-name-input').value).toBe(
      'broken.toml',
    );
    await user.click(screen.getByTestId('save-persona-toml-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('persona-error-alert').textContent).toContain(
        'invalid TOML schema_version',
      );
    });

    // Delete custom persona
    await user.click(screen.getByTestId('delete-persona-custom-perf'));
    expect(onDelete).toHaveBeenCalledWith('custom-perf');
  });

  it('syncs A+B right contextual library 1-click injection with orbital pods and keeps notification bell visible when sidebar is collapsed', async () => {
    const user = userEvent.setup();

    const { rerender } = render(
      <>
        <ThreadHeader title="설정 (Settings)" sidebarOpen={false} workspacePaneOpen={false} />
        <SettingsView
          {...BASE_PROPS}
          discussionPersonas={[BUILTIN_TRIAD, CUSTOM_PERSONA, MODERATOR_PERSONA]}
          availableSkills={[
            {
              id: 'discussion-neutral-moderator',
              name: 'discussion-neutral-moderator',
              description: '토론 중재자 전용 중립 진행·스티어링 스킬',
              scope: 'global',
              relativePath: '.agents/skills/discussion-neutral-moderator/SKILL.md',
            },
          ]}
          initialSection="personas"
          sectionNonce={1}
        />
      </>,
    );

    // When sidebarOpen is false, ThreadHeader renders the unmistakable [알림] pill button
    const bellBtn = screen.getByTestId('sidebar-notification-bell-button');
    expect(bellBtn.textContent).toContain('알림');

    // Clicking top-center `+` button on Moderator box opens unified Moderator Skill + Persona panel
    await user.click(screen.getByTestId('moderator-add-skill-btn'));
    expect(screen.getByTestId('moderator-skill-picker-panel')).toBeTruthy();

    // Assign BOTH Moderator Persona and $discussion-neutral-moderator skill together
    await user.click(screen.getByTestId('moderator-combo-persona-neutral-steering-moderator'));
    await user.click(screen.getByTestId('moderator-skill-option-discussion-neutral-moderator'));

    expect(screen.getByTestId('triad-persona-circle-badge-moderator').textContent).toContain(
      '중립 스티어링·흐름 정리 중재자',
    );
    expect(screen.getByTestId('moderator-equipped-skills').textContent).toContain(
      '$discussion-neutral-moderator',
    );
    expect(screen.getByTestId('moderator-skill-count-badge').textContent).toContain('스킬 1');
    expect(defaultDiscussionPersonaAssignmentsStore.getSnapshot().moderatorSkillIds).toEqual([
      'discussion-neutral-moderator',
    ]);

    // Clicking library 1-click inject button directly equips Participant B orbital pod
    await user.click(screen.getByTestId('library-inject-persona-custom-perf'));
    expect(screen.getByTestId('triad-persona-circle-b').getAttribute('data-injected')).toBe('true');
    expect(screen.getByTestId('triad-persona-circle-badge-b').textContent).toContain('성능 감사관');

    // When sidebarOpen becomes true, ThreadHeader yields ownership so sidebar-notification-bell-button is not duplicated
    rerender(
      <>
        <ThreadHeader title="설정 (Settings)" sidebarOpen={true} workspacePaneOpen={false} />
        <SettingsView
          {...BASE_PROPS}
          discussionPersonas={[BUILTIN_TRIAD, CUSTOM_PERSONA, MODERATOR_PERSONA]}
          initialSection="personas"
          sectionNonce={1}
        />
      </>,
    );
    expect(screen.queryByTestId('sidebar-notification-bell-button')).toBeNull();
  });

  it('correlates optimistic local pushes with Redis Pub/Sub SSE frames without duplicate toasts and surfaces external Pub/Sub broadcasts live', async () => {
    const store = new NotificationCenterStore();
    const nowMs = Date.now();
    let emitSse: ((event: ConsoleNotificationPubSubEvent) => void) | null = null;

    const transport: NotificationPubSubTransport = {
      listConsoleNotifications: vi.fn(() =>
        Promise.resolve({
          redisConnected: true,
          channel: 'heterarchy:notifications:pubsub',
          retentionDays: 3,
          items: [],
        }),
      ),
      publishConsoleNotification: vi.fn(
        (req: PublishConsoleNotificationRequest): Promise<ConsoleNotificationItem> => {
          const serverItem: ConsoleNotificationItem = {
            id: 'notif-redis-server-1',
            title: req.title,
            body: req.body,
            category: req.category ?? 'system',
            tone: req.tone ?? 'info',
            createdAtMs: nowMs,
            read: false,
            nativeDelivered: req.nativeDelivered ?? false,
            targetSessionId: req.targetSessionId ?? null,
          };
          // Simulate Redis Pub/Sub SSE frame arriving BEFORE HTTP POST resolves!
          emitSse?.({
            kind: 'created',
            timestampMs: nowMs,
            redisConnected: true,
            item: serverItem,
            items: null,
            deletedId: null,
          });
          return Promise.resolve(serverItem);
        },
      ),
      markConsoleNotificationRead: vi.fn(() =>
        Promise.resolve({ ok: true, redisConnected: true, unreadCount: 0 }),
      ),
      markAllConsoleNotificationsRead: vi.fn(() =>
        Promise.resolve({ ok: true, redisConnected: true, unreadCount: 0 }),
      ),
      deleteConsoleNotification: vi.fn(() =>
        Promise.resolve({ ok: true, redisConnected: true, unreadCount: 0 }),
      ),
      clearConsoleNotifications: vi.fn(() =>
        Promise.resolve({ ok: true, redisConnected: true, unreadCount: 0 }),
      ),
      streamConsoleNotifications: vi.fn(
        (
          onEvent: (event: ConsoleNotificationPubSubEvent) => void,
          signal?: AbortSignal,
        ): Promise<void> => {
          emitSse = onEvent;
          onEvent({
            kind: 'snapshot',
            timestampMs: nowMs,
            redisConnected: true,
            item: null,
            items: [],
            deletedId: null,
          });
          return new Promise<void>((resolve) => {
            signal?.addEventListener('abort', () => resolve(), { once: true });
          });
        },
      ),
    };

    const disconnect = store.connectPubSub(transport);
    expect(store.getSnapshot().redisConnected).toBe(true);

    // 1) Local push -> reconciled with SSE `created` + HTTP POST without duplicate item or duplicate toast
    act(() => {
      store.push({
        title: '로컬 테스트 알림',
        body: 'Redis Pub/Sub 중복 방지 검증',
        category: 'test',
        tone: 'info',
      });
    });

    await waitFor(() => {
      expect(store.getSnapshot().items).toHaveLength(1);
      expect(store.getSnapshot().items[0]?.id).toBe('notif-redis-server-1');
    });
    expect(store.getSnapshot().activeToasts).toHaveLength(1);

    // 2) External daemon/CLI notification published directly on Redis Pub/Sub -> pops live toast & chimes
    const prevBurst = store.getSnapshot().ringBurstKey;
    act(() => {
      emitSse?.({
        kind: 'created',
        timestampMs: nowMs + 50,
        redisConnected: true,
        item: {
          id: 'notif-redis-external-2',
          title: '백엔드 토론 수렴 알림',
          body: '외부 워커에서 Redis PUBLISH로 전달됨',
          category: 'discussion',
          tone: 'success',
          createdAtMs: nowMs + 50,
          read: false,
          nativeDelivered: false,
          targetSessionId: 'disc-ext-99',
        },
        items: null,
        deletedId: null,
      });
    });

    expect(store.getSnapshot().items).toHaveLength(2);
    expect(store.getSnapshot().items[0]?.id).toBe('notif-redis-external-2');
    expect(store.getSnapshot().activeToasts).toHaveLength(2);
    expect(store.getSnapshot().ringBurstKey).toBeGreaterThan(prevBurst);

    // 3) `read_all` and `cleared` frames sync across subscribers
    act(() => {
      emitSse?.({
        kind: 'read_all',
        timestampMs: nowMs + 100,
        redisConnected: true,
        item: null,
        items: null,
        deletedId: null,
      });
    });
    expect(store.getSnapshot().unreadCount).toBe(0);

    act(() => {
      emitSse?.({
        kind: 'cleared',
        timestampMs: nowMs + 150,
        redisConnected: true,
        item: null,
        items: null,
        deletedId: null,
      });
    });
    expect(store.getSnapshot().items).toHaveLength(0);
    expect(store.getSnapshot().activeToasts).toHaveLength(0);

    disconnect();
    expect(store.getSnapshot().redisConnected).toBe(false);
  });
});
