import { describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { decodeConsoleNotificationItem } from '../../src/renderer/api/decoders';
import { dispatchNotificationDeepLink } from '../../src/renderer/app/notificationNavigation';
import {
  COMPOSER_FIRST_CLASS_ROLES,
  applySlotRoleUpdate,
  buildDefaultAgentSlots,
  recommendModelForSlotRole,
  type ComposerAgentSlotSpec,
} from '../../src/renderer/components/center/orchestrationPromptBuilders';
import {
  decodeModelCatalogResponse,
  getModelCatalogSnapshot,
} from '../../src/renderer/config/modelCatalog';
import {
  normalizeDagRunRosterEntry,
  resolveSlotRosterName,
} from '../../src/renderer/config/slotRosterRules';
import type { TriageConsoleNotificationsRequest } from '../../src/renderer/api/types';
import {
  NotificationCenterStore,
  type AppNotificationItem,
  type NotificationPubSubTransport,
} from '../../src/renderer/stores/notificationCenterStore';
import {
  extractNotificationDeepLinkMeta,
  filterNotificationsForTriage,
  resolveNotificationJumpTarget,
} from '../../src/renderer/stores/notificationTriageModel';
import { WireDecodeError, expectRecord } from '../../src/shared/decode';
import { parseWorkspaceId } from '../../src/shared/ids';
import { loadCanonicalModelCatalogWirePayload } from '../setup/modelCatalog';

function makeSlot(
  slotIndex: number,
  role: ComposerAgentSlotSpec['role'],
  rosterName: string,
): ComposerAgentSlotSpec {
  return {
    slotIndex,
    rosterName,
    role,
    provider: 'codex',
    modelId: 'gpt-6.2-astra',
    effect: 'high',
    selectionMode: 'auto',
    allowSubagents: true,
    writeFiles: role === 'WORKER' ? [`src/slice-${String(slotIndex)}`] : [],
  };
}

describe('Wave 1 G2 6-role roster & model catalog contracts', () => {
  it('enforces read-only writeFiles on RESEARCHER/REVIEWER/SYNTHESIZER and disables subagents on SYNTHESIZER', () => {
    const initial: readonly ComposerAgentSlotSpec[] = [
      makeSlot(1, 'COORDINATOR', 'coordinator'),
      makeSlot(2, 'WORKER', 'worker-1'),
      makeSlot(3, 'WORKER', 'worker-2'),
      makeSlot(4, 'WORKER', 'worker-3'),
    ];

    const withResearcher = applySlotRoleUpdate(initial, 2, 'RESEARCHER');
    expect(withResearcher[1]?.role).toBe('RESEARCHER');
    expect(withResearcher[1]?.writeFiles).toEqual([]);
    expect(withResearcher[1]?.allowSubagents).toBe(true);

    const withReviewer = applySlotRoleUpdate(withResearcher, 3, 'REVIEWER');
    expect(withReviewer[2]?.role).toBe('REVIEWER');
    expect(withReviewer[2]?.writeFiles).toEqual([]);

    const withSynthesizer = applySlotRoleUpdate(withReviewer, 4, 'SYNTHESIZER');
    expect(withSynthesizer[3]?.role).toBe('SYNTHESIZER');
    expect(withSynthesizer[3]?.writeFiles).toEqual([]);
    expect(withSynthesizer[3]?.allowSubagents).toBe(false);

    // Promoting slot 3 to COORDINATOR demotes slot 1 to WORKER (single-coordinator invariant).
    const promoted = applySlotRoleUpdate(withSynthesizer, 3, 'COORDINATOR');
    expect(promoted[2]?.role).toBe('COORDINATOR');
    expect(promoted[0]?.role).toBe('WORKER');
    expect(promoted[0]?.writeFiles).toEqual(['src/slice-1']);
  });

  it('rewrites canonical handles on role switches while preserving custom handles and normalizes wire roles', () => {
    const used = new Set<string>();
    const renamed = resolveSlotRosterName({
      existingRosterName: 'worker-1',
      role: 'RESEARCHER',
      roleOrdinal: 1,
      slotIndex: 2,
      usedNames: used,
    });
    expect(renamed).toBe('researcher-1');

    const preserved = resolveSlotRosterName({
      existingRosterName: 'security-auditor',
      role: 'REVIEWER',
      roleOrdinal: 1,
      slotIndex: 3,
      usedNames: used,
    });
    expect(preserved).toBe('security-auditor');

    const counts = {
      coordinator: 0,
      researcher: 0,
      worker: 0,
      reviewer: 0,
      verifier: 0,
      synthesizer: 0,
      helper: 0,
      monitor: 0,
    };
    const normalizedSynth = normalizeDagRunRosterEntry({
      slotRole: 'SYNTHESIZER',
      rawRosterName: 'synthesizer-1',
      index: 3,
      total: 4,
      roleCounts: counts,
      usedNames: new Set<string>(),
    });
    expect(normalizedSynth.role).toBe('synthesizer');
    expect(normalizedSynth.rosterName).toBe('synthesizer-1');
  });

  it('derives deterministic 6-role affinities for legacy 4-role wire catalogs and fails closed on invalid explicit 6-role values', () => {
    const baseWire = loadCanonicalModelCatalogWirePayload();
    const rawModels = baseWire.models;
    expect(Array.isArray(rawModels)).toBe(true);
    if (!Array.isArray(rawModels) || rawModels.length === 0) {
      throw new Error('Expected canonical catalog models');
    }

    const legacyModels = rawModels.map((rawEntry: unknown, idx: number) => {
      const entry = expectRecord(rawEntry, `models[${String(idx)}]`);
      const affinity = expectRecord(entry.roleAffinity, `models[${String(idx)}].roleAffinity`);
      const effects = expectRecord(entry.recommendedEffects, `models[${String(idx)}].recommendedEffects`);
      return {
        ...entry,
        roleAffinity: {
          COORDINATOR: affinity.COORDINATOR,
          LEADER_CANDIDATE: affinity.LEADER_CANDIDATE,
          WORKER: affinity.WORKER,
          VERIFIER: affinity.VERIFIER,
        },
        recommendedEffects: {
          COORDINATOR: effects.COORDINATOR,
          LEADER_CANDIDATE: effects.LEADER_CANDIDATE,
          WORKER: effects.WORKER,
          VERIFIER: effects.VERIFIER,
        },
      };
    });
    const decodedLegacy = decodeModelCatalogResponse(
      { ...baseWire, models: legacyModels },
      'legacy-4-role.json',
    );
    const first = decodedLegacy.models[0];
    expect(first).toBeDefined();
    if (first !== undefined) {
      expect(first.roleAffinity.RESEARCHER).toBe(
        Math.round((first.roleAffinity.COORDINATOR + first.roleAffinity.VERIFIER) / 2),
      );
      expect(first.roleAffinity.REVIEWER).toBe(first.roleAffinity.VERIFIER);
      expect(first.roleAffinity.SYNTHESIZER).toBe(first.roleAffinity.COORDINATOR);
    }

    const badModels = rawModels.map((rawEntry: unknown, idx: number) => {
      const entry = expectRecord(rawEntry, `bad[${String(idx)}]`);
      if (idx !== 0) {
        return entry;
      }
      const affinity = expectRecord(entry.roleAffinity, 'bad[0].roleAffinity');
      return {
        ...entry,
        roleAffinity: {
          ...affinity,
          REVIEWER: 105,
        },
      };
    });
    expect(() =>
      decodeModelCatalogResponse({ ...baseWire, models: badModels }, 'invalid-6-role.json'),
    ).toThrow(WireDecodeError);
  });

  it('supports cross-provider diversity on REVIEWER and exposes all 6 first-class composer roles', () => {
    expect(COMPOSER_FIRST_CLASS_ROLES).toEqual([
      'COORDINATOR',
      'RESEARCHER',
      'WORKER',
      'REVIEWER',
      'VERIFIER',
      'SYNTHESIZER',
    ]);
    const catalog = getModelCatalogSnapshot();
    const reviewer1 = recommendModelForSlotRole('REVIEWER', { roleOrdinal: 1, catalog });
    const reviewer2 = recommendModelForSlotRole('REVIEWER', {
      roleOrdinal: 2,
      usedModelIds: [reviewer1.model.id],
      usedProvidersForRole: [reviewer1.model.provider],
      catalog,
    });
    expect(reviewer2.model.provider).not.toBe(reviewer1.model.provider);
    expect(reviewer2.reason).toContain('교차 검증');

    const defaults = buildDefaultAgentSlots(3, catalog.defaultModel.id, catalog.defaultModel.defaultEffect);
    expect(defaults.map((s) => s.role)).toEqual(['COORDINATOR', 'WORKER', 'VERIFIER']);
  });
});

describe('Wave 1 U2 notification wire alignment, archive triage, and deep-link routing', () => {
  it('decodes Gateway U2 category/targetMode enums (dag, schedule, decision) and fails closed on unknown categories', () => {
    const dagWire = decodeConsoleNotificationItem({
      id: 'notif-dag-1',
      title: 'Wave 2 완료',
      body: '노드 reviewer-1 검토 통과',
      category: 'dag',
      tone: 'success',
      createdAtMs: 1_795_000_000_000,
      read: false,
      nativeDelivered: true,
      targetSessionId: null,
      targetMode: 'dag',
      projectId: 'proj-alpha',
      entityId: 'dag-run-42',
      nodeId: 'reviewer-1',
      eventSeq: 17,
      archived: false,
    });
    expect(dagWire.category).toBe('dag');
    expect(dagWire.targetMode).toBe('dag');
    expect(dagWire.nodeId).toBe('reviewer-1');
    expect(dagWire.eventSeq).toBe(17);

    const decisionWire = decodeConsoleNotificationItem({
      id: 'notif-dec-1',
      title: '결정 필요',
      body: '리콜 승인 대기',
      category: 'plan',
      tone: 'warning',
      createdAtMs: 1_795_000_000_100,
      read: false,
      nativeDelivered: false,
      targetSessionId: null,
      targetMode: 'decision',
    });
    expect(
      resolveNotificationJumpTarget({
        id: decisionWire.id,
        title: decisionWire.title,
        body: decisionWire.body,
        category: decisionWire.category,
        read: decisionWire.read,
        ...extractNotificationDeepLinkMeta(decisionWire),
      })?.mode,
    ).toBe('inbox');

    expect(() =>
      decodeConsoleNotificationItem({
        id: 'notif-bad',
        title: 'Bad',
        body: 'Invalid category',
        category: 'unknown_cat',
        tone: 'info',
        createdAtMs: 1_795_000_000_200,
        read: false,
        nativeDelivered: false,
        targetSessionId: null,
      }),
    ).toThrow(WireDecodeError);
  });

  it('excludes archived notifications from unreadCount and active triage tabs while isolating categories', () => {
    const store = new NotificationCenterStore();
    store.clearAll();
    const dagItem = store.push({
      title: 'DAG 완료',
      body: 'Wave 3 완료',
      category: 'dag',
      tone: 'success',
      workspaceId: 'ws-a',
      entityId: 'run-9',
    });
    const schedItem = store.push({
      title: '야간 스케줄',
      body: '예약 작업 실행 완료',
      category: 'schedule',
      tone: 'info',
      workspaceId: 'ws-b',
      entityId: 'sched-7',
    });
    expect(dagItem).not.toBeNull();
    expect(schedItem).not.toBeNull();
    if (dagItem === null || schedItem === null) {
      throw new Error('Expected notifications to be pushed');
    }
    expect(store.getSnapshot().unreadCount).toBe(2);

    // Archiving an unread item drops it from unreadCount and active tabs, moving it to Archived.
    store.archiveItem(dagItem.id);
    expect(store.getSnapshot().unreadCount).toBe(1);

    const activeAll = filterNotificationsForTriage(store.getSnapshot().items, {
      tab: 'all',
      query: '',
      showArchived: false,
      workspaceOnly: false,
      activeWorkspaceId: null,
      activeProjectId: null,
    });
    expect(activeAll.map((i) => i.id)).toEqual([schedItem.id]);

    const archivedOnly = filterNotificationsForTriage(store.getSnapshot().items, {
      tab: 'execution',
      query: '',
      showArchived: true,
      workspaceOnly: false,
      activeWorkspaceId: null,
      activeProjectId: null,
    });
    expect(archivedOnly.map((i) => i.id)).toEqual([dagItem.id]);

    // Unarchiving restores execution tab visibility; toggling unread restores unreadCount.
    store.unarchiveItem(dagItem.id);
    const restoredActive = filterNotificationsForTriage(store.getSnapshot().items, {
      tab: 'execution',
      query: '',
      showArchived: false,
      workspaceOnly: false,
      activeWorkspaceId: null,
      activeProjectId: null,
    });
    expect(restoredActive.map((i) => i.id)).toEqual([dagItem.id]);
    store.toggleRead(dagItem.id);
    expect(store.getSnapshot().unreadCount).toBe(2);
    store.clearAll();
  });

  it('switches workspace before opening cross-project DAG deep-links and returns false when target entity is missing', () => {
    const onSelectProject = vi.fn();
    const onOpenDagRun = vi.fn();
    const projA = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
    const wsA = parseWorkspaceId('22222222-2222-4222-8222-222222222222');
    const projB = parseWorkspaceId('33333333-3333-4333-8333-333333333333');
    const wsB = parseWorkspaceId('44444444-4444-4444-8444-444444444444');
    const item: AppNotificationItem = {
      id: 'n-cross',
      title: 'DAG 노드 실패',
      body: 'verifier-1 실패',
      category: 'dag',
      tone: 'error',
      createdAtMs: 1_795_000_000_000,
      read: false,
      nativeDelivered: false,
      targetMode: 'dag',
      projectId: projB,
      entityId: 'dag-run-77',
      nodeId: 'verifier-1',
    };

    const ok = dispatchNotificationDeepLink(item, {
      projects: [
        {
          projectId: projA,
          workspaceId: wsA,
          displayName: 'Alpha',
          hostPath: '/tmp/alpha',
          createdAtMs: 1,
          updatedAtMs: 1,
        },
        {
          projectId: projB,
          workspaceId: wsB,
          displayName: 'Beta',
          hostPath: '/tmp/beta',
          createdAtMs: 1,
          updatedAtMs: 1,
        },
      ],
      selectedProjectId: projA,
      fallbackWorkspaceId: wsA,
      onSelectProject,
      onOpenDagRun,
      onOpenDiscussionOrSession: vi.fn(),
      onOpenSchedule: vi.fn(),
      onOpenInbox: vi.fn(),
      onOpenHome: vi.fn(),
    });
    expect(ok).toBe(true);
    expect(onSelectProject).toHaveBeenCalledWith(projB);
    expect(onOpenDagRun).toHaveBeenCalledWith('77', wsB, {
      targetNodeId: 'verifier-1',
      expectedProjectId: projB,
      afterProjectSwitch: true,
    });

    const missingEntity: AppNotificationItem = {
      id: 'n-empty',
      title: '시스템 공지',
      body: '연결 정보',
      category: 'system',
      tone: 'info',
      createdAtMs: 1_795_000_000_000,
      read: false,
      nativeDelivered: false,
    };
    expect(
      dispatchNotificationDeepLink(missingEntity, {
        projects: [],
        selectedProjectId: null,
        onSelectProject: vi.fn(),
        onOpenDagRun: vi.fn(),
        onOpenDiscussionOrSession: vi.fn(),
        onOpenSchedule: vi.fn(),
        onOpenInbox: vi.fn(),
        onOpenHome: vi.fn(),
      }),
    ).toBe(false);
  });

  it('dispatches Gateway POST /notifications/triage and preserves archived & unread intent across stale SSE UPDATED/SNAPSHOT events', async () => {
    const store = new NotificationCenterStore();
    store.clearAll();
    const triageCalls: { readonly action: string; readonly notificationIds?: readonly string[] | undefined }[] = [];
    const baseItem = {
      id: 'srv-1',
      title: 'DAG 검토 완료',
      body: 'reviewer-1 통과',
      category: 'dag' as const,
      tone: 'success' as const,
      createdAtMs: Date.now() - 5_000,
      read: false,
      nativeDelivered: false,
      targetSessionId: null,
      targetMode: 'dag' as const,
      projectId: 'proj-alpha',
      entityId: 'dag-run-99',
      nodeId: 'reviewer-1',
      archived: false,
    };
    const markReadMock = vi.fn<NotificationPubSubTransport['markConsoleNotificationRead']>(() =>
      Promise.resolve({ ok: true, redisConnected: true, unreadCount: 0 }),
    );
    const transport: NotificationPubSubTransport = {
      listConsoleNotifications: vi.fn(() =>
        Promise.resolve({ redisConnected: true, channel: 'ch', retentionDays: 3, items: [baseItem] }),
      ),
      publishConsoleNotification: vi.fn(() => Promise.resolve(baseItem)),
      markConsoleNotificationRead: markReadMock,
      markAllConsoleNotificationsRead: vi.fn(() =>
        Promise.resolve({ ok: true, redisConnected: true, unreadCount: 0 }),
      ),
      deleteConsoleNotification: vi.fn(() =>
        Promise.resolve({ ok: true, redisConnected: true, unreadCount: 0 }),
      ),
      clearConsoleNotifications: vi.fn(() =>
        Promise.resolve({ ok: true, redisConnected: true, unreadCount: 0 }),
      ),
      triageConsoleNotifications: vi.fn((req: TriageConsoleNotificationsRequest) => {
        triageCalls.push({ action: req.action, notificationIds: req.notificationIds });
        return Promise.resolve({
          ok: true,
          action: req.action,
          redisConnected: true,
          affectedCount: req.notificationIds?.length ?? 0,
          affectedIds: req.notificationIds ?? [],
          unreadCount: 0,
          revision: 4,
        });
      }),
      streamConsoleNotifications: vi.fn(() => new Promise<void>(() => undefined)),
    };

    const dispose = store.connectPubSub(transport);
    store.applyPubSubEvent({
      kind: 'snapshot',
      revision: 1,
      timestampMs: Date.now(),
      redisConnected: true,
      item: null,
      items: [baseItem],
      deletedId: null,
    });
    expect(store.getSnapshot().items[0]?.archived).toBeUndefined();

    // Archive calls POST /notifications/triage { action: 'archive' } (never legacy markRead).
    store.archiveItem('srv-1');
    expect(markReadMock).not.toHaveBeenCalled();
    expect(triageCalls).toEqual([{ action: 'archive', notificationIds: ['srv-1'] }]);
    expect(store.getSnapshot().items[0]?.archived).toBe(true);

    // Stale SSE UPDATED (archived: false) & SNAPSHOT (archived: false) MUST NOT unarchive srv-1.
    store.applyPubSubEvent({
      kind: 'updated',
      revision: 2,
      timestampMs: Date.now(),
      redisConnected: true,
      item: { ...baseItem, read: true, archived: false },
      items: null,
      deletedId: null,
    });
    expect(store.getSnapshot().items[0]?.archived).toBe(true);

    store.applyPubSubEvent({
      kind: 'snapshot',
      revision: 3,
      timestampMs: Date.now(),
      redisConnected: true,
      item: null,
      items: [{ ...baseItem, read: false, archived: false }],
      deletedId: null,
    });
    expect(store.getSnapshot().items[0]?.archived).toBe(true);
    expect(store.getSnapshot().items[0]?.read).toBe(true);
    expect(store.getSnapshot().unreadCount).toBe(0);

    // Server confirmation (archived: true) preserves archived: true cleanly; unarchive + mark_unread stay coherent.
    store.applyPubSubEvent({
      kind: 'updated',
      revision: 4,
      timestampMs: Date.now(),
      redisConnected: true,
      item: { ...baseItem, read: true, archived: true },
      items: null,
      deletedId: null,
    });
    expect(store.getSnapshot().items[0]?.archived).toBe(true);

    store.unarchiveItem('srv-1');
    await Promise.resolve();
    expect(triageCalls.some((c) => c.action === 'mark_unread')).toBe(true);
    expect(store.getSnapshot().items[0]?.archived).toBe(false);

    dispose();
    store.clearAll();
  });

  it('serializes outbound notification category and targetMode aliases to Gateway-canonical wire enums', async () => {
    const capturedBodies: Record<string, unknown>[] = [];
    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (_input, init) => {
        const rawBody = typeof init?.body === 'string' ? init.body : '{}';
        const parsed = expectRecord(JSON.parse(rawBody), 'capturedBody');
        capturedBodies.push(parsed);
        if (capturedBodies.length <= 3) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                id: `srv-${String(capturedBodies.length)}`,
                title: parsed.title,
                body: parsed.body,
                category: parsed.category,
                tone: 'info',
                createdAtMs: 1_795_000_000_000,
                read: false,
                nativeDelivered: false,
                targetSessionId: null,
                targetMode: parsed.targetMode ?? null,
              }),
              { status: 201 },
            ),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ok: true,
              action: 'archive',
              redisConnected: true,
              affectedCount: 1,
              affectedIds: ['srv-1'],
              unreadCount: 0,
              revision: 2,
            }),
            { status: 200 },
          ),
        );
      },
    });

    await client.publishConsoleNotification({
      title: 'DAG 완료',
      body: '실행 종료',
      category: 'execution',
      targetMode: 'executions',
      workspaceId: 'ws-alpha',
      entityId: 'run-1',
    });
    await client.publishConsoleNotification({
      title: '야간 스케줄',
      body: '예약 실행',
      category: 'schedule',
      targetMode: 'scheduled',
      entityId: 'sched-1',
    });
    await client.publishConsoleNotification({
      title: '결정 대기',
      body: '리콜 승인 필요',
      category: 'plan',
      targetMode: 'inbox',
    });
    await client.triageConsoleNotifications({
      action: 'archive',
      category: 'execution',
      projectId: 'proj-alpha',
    });

    expect(capturedBodies[0]).toMatchObject({
      category: 'dag',
      targetMode: 'dag',
      projectId: 'ws-alpha',
      entityId: 'run-1',
    });
    expect(capturedBodies[1]).toMatchObject({
      category: 'schedule',
      targetMode: 'schedule',
    });
    expect(capturedBodies[2]).toMatchObject({
      category: 'plan',
      targetMode: 'decision',
    });
    expect(capturedBodies[3]).toMatchObject({
      action: 'archive',
      category: 'dag',
      projectId: 'proj-alpha',
    });
  });
});
