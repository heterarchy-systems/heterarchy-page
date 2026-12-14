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
import { NotificationMasterList } from '../../src/renderer/components/notifications/NotificationMasterList';
import {
  NotificationCenterStore,
  type NotificationPubSubTransport,
} from '../../src/renderer/stores/notificationCenterStore';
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
  categories: ['소프트웨어·아키텍처'],
  instructions: '',
  seats: {
    a: 'pragmatic-builder',
    moderator: 'rfc-chief-architect',
    b: 'security-redteam',
  },
  builtIn: true,
  updatedAtMs: 100,
};

const BUSINESS_PERSONA: DiscussionPersonaItem = {
  personaId: 'startup-strategist',
  displayName: '창업 전략가',
  description: '초기 핵심 가치 제안과 철수 조건 점검',
  roleScope: 'debater',
  categories: ['창업·비즈니스'],
  instructions: '초기 핵심 고객군과 최소 검증 단계를 점검합니다.',
  seats: null,
  builtIn: true,
  updatedAtMs: 150,
};

const CUSTOM_PERSONA: DiscussionPersonaItem = {
  personaId: 'custom-perf',
  displayName: '성능 감사관',
  description: 'N+1 및 메모리 할당 감사',
  roleScope: 'debater',
  categories: ['소프트웨어·아키텍처'],
  instructions: '모든 SQLite 루프와 직렬화를 점검합니다.',
  seats: null,
  builtIn: false,
  updatedAtMs: 200,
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

describe('SettingsView 2-column Persona Management (.toml) & desktop notifications', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    Reflect.deleteProperty(window, 'heterarchyDesktop');
  });

  it('renders 2-column PersonaManagementWorkbench with category/search filters, collapsible advanced moderator prompts, and desktop notifications under "설정"', async () => {
    const user = userEvent.setup();
    const sendSpy = vi.fn(() => Promise.resolve(true));
    installBridge(sendSpy);

    const { rerender } = render(
      <SettingsView
        {...BASE_PROPS}
        discussionPersonas={[BUILTIN_TRIAD, BUSINESS_PERSONA, CUSTOM_PERSONA]}
        initialSection="personas"
        sectionNonce={1}
      />,
    );

    expect(screen.queryByTestId('desktop-notification-settings-card')).toBeNull();
    expect(screen.getByTestId('discussion-persona-settings-card')).toBeTruthy();
    // Packs live in their own tab; the persona tab lists only single personas.
    expect(screen.getByTestId('persona-catalog-count').textContent).toBe('2개');
    expect(screen.getByTestId('persona-catalog-tab-packs-count').textContent).toBe('1');

    // Advanced moderator protocol disclosure is collapsed by default
    const disclosure = screen.getByTestId<HTMLDetailsElement>(
      'advanced-moderator-prompts-disclosure',
    );
    expect(disclosure.open).toBe(false);
    await user.click(screen.getByTestId('advanced-moderator-prompts-summary'));
    expect(disclosure.open).toBe(true);
    expect(screen.getByTestId('moderator-system-prompt-manager')).toBeTruthy();

    // Filter by category ("창업·비즈니스") and search by name
    await user.selectOptions(screen.getByTestId('persona-category-select'), '창업·비즈니스');
    expect(screen.getByTestId('persona-catalog-count').textContent).toBe('1개');
    expect(screen.getByTestId('discussion-persona-item-startup-strategist')).toBeTruthy();
    expect(screen.queryByTestId('discussion-persona-item-custom-perf')).toBeNull();

    await user.selectOptions(screen.getByTestId('persona-category-select'), 'all');
    await user.type(screen.getByTestId('persona-search-input'), '성능');
    expect(screen.getByTestId('persona-catalog-count').textContent).toBe('1개');
    expect(screen.getByTestId('discussion-persona-item-custom-perf')).toBeTruthy();

    // Switch to "알림" tab -> verify desktop notifications toggle & test push
    const notificationsTab = screen.getByTestId('settings-section-notifications');
    expect(notificationsTab.textContent).toBe('알림');
    await user.click(notificationsTab);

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

    await user.click(screen.getByTestId('settings-section-connection'));
    expect(screen.queryByTestId('discussion-persona-settings-card')).toBeNull();

    rerender(<SettingsView {...BASE_PROPS} initialSection="personas" sectionNonce={2} />);
    expect(screen.getByTestId('discussion-persona-settings-card')).toBeTruthy();
  });

  it('requires pre-validation ("내용 확인"), blocks duplicate ID overwrite, validates 32 KiB limit, and deletes only custom personas', async () => {
    const user = userEvent.setup();
    const onUpsert = vi
      .fn<(req: UpsertDiscussionPersonaRequest) => Promise<void>>()
      .mockResolvedValueOnce(undefined);
    const onDelete = vi.fn<(personaId: string) => Promise<void>>().mockResolvedValue(undefined);
    const onRefresh = vi.fn();

    render(
      <SettingsView
        {...BASE_PROPS}
        discussionPersonas={[BUILTIN_TRIAD, BUSINESS_PERSONA, CUSTOM_PERSONA]}
        onUpsertDiscussionPersona={onUpsert}
        onDeleteDiscussionPersona={onDelete}
        onRefreshDiscussionPersonas={onRefresh}
      />,
    );

    await user.click(screen.getByTestId('settings-section-personas'));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // Built-in cannot be deleted; custom persona reveals delete action when expanded
    await user.click(screen.getByTestId('persona-catalog-tab-packs'));
    expect(screen.getByTestId('open-pack-builder-triad-adversarial-audit')).toBeTruthy();
    expect(screen.queryByTestId('delete-persona-triad-adversarial-audit')).toBeNull();
    await user.click(screen.getByTestId('persona-catalog-tab-personas'));

    await user.click(screen.getByTestId('toggle-persona-instructions-custom-perf'));
    expect(screen.getByTestId('persona-instructions-preview-custom-perf').textContent).toContain(
      'SQLite 루프',
    );
    expect(screen.getByTestId('delete-persona-custom-perf')).toBeTruthy();

    // Reject oversized (> 32 KiB) file client-side
    const fileInput = screen.getByTestId('persona-toml-file-input');
    const oversizedFile = new File(['a'.repeat(32 * 1024 + 5)], 'huge.toml', {
      type: 'text/plain',
    });
    await user.upload(fileInput, oversizedFile);
    expect(screen.getByTestId('persona-error-alert').textContent).toContain('32 KiB');
    expect(onUpsert).not.toHaveBeenCalled();

    // Duplicate ID check blocks existing persona ID ("custom-perf") without calling server
    const dupFile = new File(
      [
        'schema_version = 1\nid = "custom-perf"\ndisplay_name = "중복 테스트"\ndescription = "중복"\nrole_scope = "debater"\ninstructions = "중복 지침"',
      ],
      'dup.toml',
      { type: 'text/plain' },
    );
    await user.upload(fileInput, dupFile);
    expect(screen.getByTestId<HTMLButtonElement>('save-persona-toml-btn').disabled).toBe(true);
    await user.click(screen.getByTestId('verify-persona-toml-btn'));
    expect(screen.getByTestId('persona-error-alert').textContent).toContain('같은 ID로 덮어쓰지');
    expect(screen.getByTestId<HTMLButtonElement>('save-persona-toml-btn').disabled).toBe(true);

    // Load example template -> Save remains disabled until "내용 확인" passes -> then registers cleanly
    await user.click(screen.getByTestId('fill-persona-toml-example-btn'));
    expect(screen.getByTestId('persona-source-caption').textContent).toContain(
      '단일 페르소나 등록 예제',
    );
    expect(screen.getByTestId<HTMLButtonElement>('save-persona-toml-btn').disabled).toBe(true);

    await user.click(screen.getByTestId('verify-persona-toml-btn'));
    expect(screen.getByTestId('persona-validation-preview').textContent).toContain(
      '시장 실험 설계자 (market-experiment-designer)',
    );
    expect(screen.getByTestId<HTMLButtonElement>('save-persona-toml-btn').disabled).toBe(false);

    await user.click(screen.getByTestId('save-persona-toml-btn'));
    await waitFor(() => {
      expect(onUpsert).toHaveBeenCalledTimes(1);
    });
    expect(onUpsert.mock.calls[0]?.[0]?.fileName).toBe('market-experiment-designer.toml');
    expect(onUpsert.mock.calls[0]?.[0]?.tomlContent).toContain('id = "market-experiment-designer"');
    expect(screen.getByTestId('persona-success-banner').textContent).toContain('등록되었습니다');

    // Delete custom persona
    // Deletion is two-step: the first click only arms the button.
    await user.click(screen.getByTestId('delete-persona-custom-perf'));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByTestId('delete-persona-custom-perf').getAttribute('data-armed')).toBe('true');
    await user.click(screen.getByTestId('delete-persona-custom-perf'));
    expect(onDelete).toHaveBeenCalledWith('custom-perf');
  });

  it('allows deriving a custom draft from an existing persona and surfaces Quick Jump in ThreadHeader', async () => {
    const user = userEvent.setup();
    const onOpenCommandPalette = vi.fn();

    render(
      <>
        <ThreadHeader
          title="설정 (Settings)"
          sidebarOpen={false}
          workspacePaneOpen={false}
          onOpenCommandPalette={onOpenCommandPalette}
        />
        <SettingsView
          {...BASE_PROPS}
          discussionPersonas={[BUSINESS_PERSONA]}
          initialSection="personas"
          sectionNonce={1}
        />
      </>,
    );

    await user.click(screen.getByTestId('header-open-command-palette'));
    expect(onOpenCommandPalette).toHaveBeenCalledTimes(1);

    await user.click(screen.getByTestId('toggle-persona-instructions-startup-strategist'));
    await user.click(screen.getByTestId('duplicate-persona-startup-strategist'));
    expect(screen.getByTestId<HTMLTextAreaElement>('persona-toml-textarea').value).toContain(
      'id = "startup-strategist-custom"',
    );
    await user.click(screen.getByTestId('verify-persona-toml-btn'));
    expect(screen.getByTestId('persona-validation-preview').textContent).toContain(
      'startup-strategist-custom',
    );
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
            epochNumber: req.epochNumber ?? null,
            dedupeKey: req.dedupeKey ?? null,
          };
          emitSse?.({
            kind: 'created',
            revision: 1,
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
            revision: 0,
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

    const prevBurst = store.getSnapshot().ringBurstKey;
    act(() => {
      emitSse?.({
        kind: 'created',
        revision: 2,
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
          epochNumber: 2,
          dedupeKey: 'disc-epoch:disc-ext-99:2',
        },
        items: null,
        deletedId: null,
      });
    });

    expect(store.getSnapshot().items).toHaveLength(2);
    expect(store.getSnapshot().items[0]?.id).toBe('notif-redis-external-2');
    expect(store.getSnapshot().activeToasts).toHaveLength(2);
    expect(store.getSnapshot().ringBurstKey).toBeGreaterThan(prevBurst);

    act(() => {
      emitSse?.({
        kind: 'read_all',
        revision: 3,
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
        revision: 4,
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

  it('renders the authoritative Discussion epoch in the notification inbox', () => {
    const store = new NotificationCenterStore();
    const item = store.push({
      title: '토론 완료: 테스트',
      body: '2회차 — 최종 종합',
      category: 'discussion',
      epochNumber: 2,
      targetTurnSeq: 18,
      dedupeKey: 'disc-epoch:ui-test:2',
      toastDurationMs: 0,
    });
    if (item === null) {
      throw new Error('in-window notification should be retained');
    }
    render(
      <NotificationMasterList
        items={[item]}
        selectedId={null}
        activeTab="all"
        unreadCount={1}
        readActiveCount={0}
        archivedCount={0}
        showArchived={false}
        workspaceOnly={false}
        activeWorkspaceName={null}
        workspaceNameById={new Map()}
        onChangeTab={vi.fn()}
        onToggleWorkspaceOnly={vi.fn()}
        onToggleShowArchived={vi.fn()}
        onMarkAllRead={vi.fn()}
        onArchiveRead={vi.fn()}
        onSelectItem={vi.fn()}
        onArchiveItem={vi.fn()}
      />,
    );

    const epochBadge = screen.getByTestId(`notification-epoch-${item.id}`);
    expect(epochBadge.isConnected).toBe(true);
    expect(epochBadge.textContent).toContain('2');
  });
});
