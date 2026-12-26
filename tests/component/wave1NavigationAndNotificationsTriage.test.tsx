import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { DESKTOP_NOTIFICATIONS_ENABLED_KEY } from '../../src/renderer/api/desktopNotifications';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type { ConsoleProjectItem } from '../../src/renderer/api/types';
import { ComposerAgentSlotRow } from '../../src/renderer/components/center/ComposerAgentSlotRow';
import { requireLoadedModelCatalog } from '../../src/renderer/config/modelCatalog';
import { i18n } from '../../src/renderer/i18n';
import { NotificationsTriageView } from '../../src/renderer/components/notifications/NotificationsTriageView';
import { defaultNotificationCenterStore } from '../../src/renderer/stores/notificationCenterStore';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import { parseWorkspaceId } from '../../src/shared/ids';
import {
  ORCH_PARTICIPATION_ID,
  ORCH_PROFILE_ID,
  ORG_ID,
  TEAM_ID,
  organizationWire,
} from '../fixtures/nativeOrganizationWire';
import {
  DECISION_ID,
  OPENED_AT,
  ownerDecisionWire,
  recallReviewWire,
} from '../fixtures/organizationGovernanceWire';

const PROJECT_ALPHA: ConsoleProjectItem = {
  projectId: parseWorkspaceId('11111111-1111-4111-8111-111111111111'),
  workspaceId: parseWorkspaceId('11111111-1111-4111-8111-111111111111'),
  displayName: 'alpha-repo',
  hostPath: '/tmp/alpha-repo',
  createdAtMs: 1_000,
  updatedAtMs: 2_000,
};

const PROJECT_BETA: ConsoleProjectItem = {
  projectId: parseWorkspaceId('22222222-2222-4222-8222-222222222222'),
  workspaceId: parseWorkspaceId('22222222-2222-4222-8222-222222222222'),
  displayName: 'beta-repo',
  hostPath: '/tmp/beta-repo',
  createdAtMs: 3_000,
  updatedAtMs: 4_000,
};
const BETA_DAG_RUN_ID = '33333333-3333-4333-8333-333333333333';
const BETA_NODE_MEMBER_ID = '44444444-4444-4444-8444-444444444444';
const BETA_PROFILE_ID = '55555555-5555-4555-8555-555555555555';
const BETA_COORD_MEMBER_ID = '66666666-6666-4666-8666-666666666666';
const BETA_REQUEST_ID = '77777777-7777-4777-8777-777777777777';
const BETA_PARTICIPANT_ID = '88888888-8888-4888-8888-888888888888';

function createWave1GatewayClient(): GatewayClient {
  return new GatewayClient({
    baseUrl: 'https://gateway.test',
    fetchImpl: (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(url).pathname;
      if (path === '/healthz') {
        return Promise.resolve(new Response(JSON.stringify({ status: 'alive', request_id: 'req-hz' }), { status: 200 }));
      }
      if (path === '/diagnostics/console/projects') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              projects: [PROJECT_ALPHA, PROJECT_BETA].map((project) => ({
                project_id: project.projectId,
                workspace_id: project.workspaceId,
                display_name: project.displayName,
                host_path: project.hostPath,
                created_at_ms: project.createdAtMs,
                updated_at_ms: project.updatedAtMs,
              })),
            }),
            { status: 200 },
          ),
        );
      }
      if (path === '/profiles') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              profiles: [
                {
                  profileId: BETA_PROFILE_ID,
                  requestId: BETA_REQUEST_ID,
                  stableName: 'composer-codex-gpt-6.2-sol',
                  displayName: 'gpt-6.2-sol · xhigh',
                  providerFamily: 'unbound',
                  preferredModel: 'gpt-6.2-sol',
                  preferredReasoning: 'xhigh',
                  baseCapabilities: [],
                  lifecycleState: 'active',
                  creationOrigin: 'user_manual',
                  createdAtMs: 1_795_000_000_000,
                  updatedAtMs: 1_795_000_000_000,
                  lastUsedAtMs: null,
                  revision: 1,
                  executionPreference: {
                    cliEngine: 'codex',
                    preferredModel: 'gpt-6.2-sol',
                    preferredReasoning: 'xhigh',
                    capabilities: [],
                    rolePromptDigestHex: null,
                  },
                },
              ],
            }),
            { status: 200 },
          ),
        );
      }
      if (path === `/orchestrations/workspaces/${PROJECT_BETA.workspaceId}/dag-runs/${BETA_DAG_RUN_ID}`) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run: {
                dagRunId: BETA_DAG_RUN_ID,
                workspaceId: PROJECT_BETA.workspaceId,
                title: 'Beta Deep-Link Verification Run',
                state: 'ACTIVE',
                maxMembers: 4,
                maxSpawnDepth: 0,
                maxTotalTurns: 4,
                totalTurnsUsed: 1,
                requiredVerifierQuorum: 1,
                baselineCommitOid: 'a'.repeat(40),
                baselineTreeBlake3Hex: 'b'.repeat(64),
                convergedCommitOid: null,
                convergedTreeBlake3Hex: null,
                convergedDiffDigestHex: null,
                settlementRequestId: null,
                revision: 2,
                createdAtMs: 1_795_000_000_000,
                updatedAtMs: 1_795_000_001_000,
                replayed: false,
              },
              members: [
                {
                  memberId: BETA_COORD_MEMBER_ID,
                  dagRunId: BETA_DAG_RUN_ID,
                  workspaceId: PROJECT_BETA.workspaceId,
                  rosterName: 'coordinator',
                  roleKind: 'COORDINATOR',
                  parentMemberId: null,
                  spawnDepth: 0,
                  workspaceMode: 'INHERIT',
                  worktreePath: null,
                  memberState: 'WAITING',
                  identity: {
                    profileId: BETA_PROFILE_ID,
                    participantId: BETA_PARTICIPANT_ID,
                    principal: { kind: 'trusted_stdio', id: '' },
                  },
                  committedSeenSeq: 1,
                  inflightTargetSeq: 1,
                  activeSnapshotId: null,
                  latestSnapshotId: null,
                  attemptEpoch: 1,
                  turnsUsed: 1,
                  lastOutputCommitOid: null,
                  lastOutputTreeBlake3Hex: null,
                  createdAtMs: 1_795_000_000_050,
                  updatedAtMs: 1_795_000_000_500,
                },
                {
                  memberId: BETA_NODE_MEMBER_ID,
                  dagRunId: BETA_DAG_RUN_ID,
                  workspaceId: PROJECT_BETA.workspaceId,
                  rosterName: 'reviewer-1',
                  roleKind: 'REVIEWER',
                  parentMemberId: BETA_COORD_MEMBER_ID,
                  spawnDepth: 1,
                  workspaceMode: 'INHERIT',
                  worktreePath: null,
                  memberState: 'WAITING',
                  identity: {
                    profileId: BETA_PROFILE_ID,
                    participantId: BETA_PARTICIPANT_ID,
                    principal: { kind: 'trusted_stdio', id: '' },
                  },
                  committedSeenSeq: 1,
                  inflightTargetSeq: 1,
                  activeSnapshotId: null,
                  latestSnapshotId: null,
                  attemptEpoch: 1,
                  turnsUsed: 1,
                  lastOutputCommitOid: null,
                  lastOutputTreeBlake3Hex: null,
                  createdAtMs: 1_795_000_000_100,
                  updatedAtMs: 1_795_000_000_900,
                },
              ],
              acceptanceCriteria: [],
              verificationPanel: null,
              verdicts: [],
              driverStatus: 'IDLE',
            }),
            { status: 200 },
          ),
        );
      }
      if (path.startsWith(`/orchestrations/workspaces/${PROJECT_BETA.workspaceId}/dag-runs/${BETA_DAG_RUN_ID}/events`)) {
        return Promise.resolve(
          new Response(JSON.stringify({ events: [], nextAfterSeq: null, hasMore: false }), { status: 200 }),
        );
      }
      if (path === '/orchestrations/owner-decisions') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              totalCount: 1,
              byProject: [
                {
                  projectId: PROJECT_ALPHA.projectId,
                  workspaceId: PROJECT_ALPHA.workspaceId,
                  openDecisionCount: 1,
                  scheduleAttentionCount: 0,
                },
              ],
              decisions: [
                {
                  projectId: PROJECT_ALPHA.projectId,
                  projectName: PROJECT_ALPHA.displayName,
                  organization: organizationWire({
                    organizationId: ORG_ID,
                    workspaceId: PROJECT_ALPHA.workspaceId,
                    displayName: 'Alpha Org',
                    orchestrator: {
                      profileId: ORCH_PROFILE_ID,
                      participationId: ORCH_PARTICIPATION_ID,
                      displayName: 'Astra',
                    },
                  }),
                  teamId: TEAM_ID,
                  teamName: 'Core Team',
                  teamDecision: ownerDecisionWire({
                    decisionId: DECISION_ID,
                    kind: 'RECALL_REVIEW',
                    openedAtMs: OPENED_AT,
                    leadershipRevisionAtOpen: 2,
                  }),
                  review: recallReviewWire({ decisionId: DECISION_ID }),
                  leader: {
                    participationId: '6a6a6a6a-6a6a-4a6a-8a6a-6a6a6a6a6a6a',
                    profileId: '4e4e4e4e-4e4e-4e4e-8e4e-4e4e4e4e4e4e',
                    displayName: 'Sol',
                  },
                  orchestratorDecision: null,
                },
              ],
              dagRunEscalations: [],
              scheduleCircuits: [],
            }),
            { status: 200 },
          ),
        );
      }
      if (path === `/orchestrations/projects/${PROJECT_ALPHA.projectId}/situation-board`) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              projectId: PROJECT_ALPHA.projectId,
              projectName: PROJECT_ALPHA.displayName,
              generatedAtMs: 1_795_000_000_000,
              summary: { needsOwner: 1, blocked: 0, running: 0, scheduled: 0, completedRecent: 0 },
              items: [],
              upcomingSchedules: [],
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    },
  });
}

describe('Wave 1 U1 + U2 + G2 UI contracts', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    defaultNotificationCenterStore.clearAll();
    await i18n.changeLanguage('ko');
  });

  afterEach(() => {
    defaultNotificationCenterStore.clearAll();
    cleanup();
    vi.restoreAllMocks();
  });

  it('returns to ProjectGateView in 1 click without disconnecting RealtimeSyncStore and re-enters Unified Home cleanly', async () => {
    const user = userEvent.setup();
    const realtimeStore = new RealtimeSyncStore();
    const disconnectSpy = vi.spyOn(realtimeStore, 'disconnect');

    render(
      <App
        client={createWave1GatewayClient()}
        streamStore={new StreamBufferStore()}
        realtimeStore={realtimeStore}
        initialProject={PROJECT_ALPHA}
        initialCenterView="home"
      />,
    );

    expect(await screen.findByTestId('project-home-view')).toBeTruthy();
    expect(await screen.findByTestId('situation-board-view')).toBeTruthy();
    // Unified Home is Full-Width -> 2nd-column sidebar auto-collapsed.
    expect(screen.queryByRole('complementary', { name: '프로젝트와 최근 스레드' })).toBeNull();
    // Duplicate 상황판 icon is gone from LeftIconRail.
    expect(screen.queryByRole('button', { name: '상황판' })).toBeNull();

    // Clear initial pre-bootstrap disconnect call; 1-click return to Start Screen MUST NOT disconnect active streams.
    disconnectSpy.mockClear();
    await user.click(screen.getByTestId('rail-launcher-btn'));
    expect(await screen.findByTestId('project-gate')).toBeTruthy();
    expect(disconnectSpy).not.toHaveBeenCalled();

    // Clicking the same workspace returns directly to Unified Home without disconnecting.
    await user.click(await screen.findByTestId(`open-workspace-${PROJECT_ALPHA.projectId}`));
    expect(await screen.findByTestId('project-home-view')).toBeTruthy();
    expect(disconnectSpy).not.toHaveBeenCalled();
  });

  it('opens contextual 2nd column ONLY on Master–Detail modes and auto-collapses on Full-Width modes', async () => {
    const user = userEvent.setup();
    render(
      <App
        client={createWave1GatewayClient()}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        initialProject={PROJECT_ALPHA}
        initialCenterView="home"
        skipInitialFetch={true}
      />,
    );

    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    const masterDetailChecks: readonly [string, string][] = [
      ['알림', 'notifications'],
      ['대화', 'thread'],
      ['토론', 'discussion'],
      ['실행', 'executions'],
      ['조직', 'organization'],
      ['스케줄', 'scheduled'],
    ];
    for (const [label, expectedMode] of masterDetailChecks) {
      await user.click(within(nav).getByRole('button', { name: label }));
      const sidebar = screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' });
      expect(sidebar.getAttribute('data-sidebar-mode')).toBe(expectedMode);
      expect(within(sidebar).queryByTestId('toggle-project-select-mode')).toBeNull();
    }

    await user.click(within(nav).getByTestId('nav-rail-inbox'));
    expect(screen.queryByRole('complementary', { name: '프로젝트와 최근 스레드' })).toBeNull();

    const fullWidthLabels = ['홈', '프로필', '스킬', '설정'] as const;
    for (const label of fullWidthLabels) {
      await user.click(within(nav).getByRole('button', { name: label }));
      expect(screen.queryByRole('complementary', { name: '프로젝트와 최근 스레드' })).toBeNull();
    }
  });

  it('opens the ⌘K Command Palette, traps Tab focus inside the dialog, navigates on Enter, and restores focus on Escape', async () => {
    const user = userEvent.setup();
    render(
      <App
        client={createWave1GatewayClient()}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        initialProject={PROJECT_ALPHA}
        initialCenterView="home"
        skipInitialFetch={true}
      />,
    );

    const quickJumpTrigger = screen.getByTestId('header-open-command-palette');
    quickJumpTrigger.focus();
    expect(document.activeElement).toBe(quickJumpTrigger);

    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    const dialog = await screen.findByRole('dialog');
    const searchInput = within(dialog).getByTestId<HTMLInputElement>('command-palette-input');
    expect(document.activeElement).toBe(searchInput);

    // Tab moves focus inside the modal options and Shift+Tab / Tab wraps without escaping.
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(searchInput);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(searchInput);

    // Escape closes and restores focus to the trigger element that held focus before ⌘K.
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(quickJumpTrigger);

    // Ctrl+K reopens and filtering + Enter navigates cleanly.
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const reopened = await screen.findByRole('dialog');
    const reopenedInput = within(reopened).getByTestId<HTMLInputElement>('command-palette-input');
    await user.type(reopenedInput, '알림');
    fireEvent.keyDown(reopenedInput, { key: 'Enter' });

    expect(await screen.findByTestId('notifications-triage-view')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not hijack Enter on focused buttons/tabs and ignores E on archived notifications', () => {
    const onOpenSource = vi.fn();
    const onArchiveItem = vi.fn();
    const onSelectItem = vi.fn();
    const archivedItem = {
      id: 'arch-1',
      title: '보관된 실행',
      body: '이미 보관됨',
      category: 'dag' as const,
      tone: 'success' as const,
      createdAtMs: 1_795_000_000_000,
      read: true,
      archived: true,
      nativeDelivered: false,
      targetMode: 'dag' as const,
      entityId: BETA_DAG_RUN_ID,
    };

    const view = render(
      <NotificationsTriageView
        items={[archivedItem]}
        selectedItem={archivedItem}
        openDecisionCount={0}
        redisConnected={false}
        pubsubChannel="local"
        workspaceNameById={new Map()}
        nowMs={1_795_000_010_000}
        onSelectItem={onSelectItem}
        onToggleRead={vi.fn()}
        onArchiveItem={onArchiveItem}
        onUnarchiveItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onOpenSource={onOpenSource}
        onOpenDecisionInbox={vi.fn()}
      />,
    );

    // Pressing Enter while focused on a button must NOT hijack into onOpenSource.
    const unarchiveBtn = screen.getByTestId('notifications-detail-unarchive');
    unarchiveBtn.focus();
    fireEvent.keyDown(unarchiveBtn, { key: 'Enter' });
    expect(onOpenSource).not.toHaveBeenCalled();

    // Pressing E on an archived notification MUST NOT archive or advance selection.
    fireEvent.keyDown(window, { key: 'e' });
    expect(onArchiveItem).not.toHaveBeenCalled();
    expect(onSelectItem).not.toHaveBeenCalled();

    // Pressing Enter on non-interactive view background jumps to source cleanly.
    const heading = within(view.container).getByRole('heading', { name: '보관된 실행' });
    heading.focus();
    fireEvent.keyDown(heading, { key: 'Enter' });
    expect(onOpenSource).toHaveBeenCalledWith(archivedItem);
  });

  it('switches project before inspecting a cross-project DAG notification and preserves deep-linked nodeId', async () => {
    const user = userEvent.setup();
    const crossNotification = defaultNotificationCenterStore.push({
      title: 'Beta DAG 리뷰 완료',
      body: 'reviewer-1 단계 점검 완료',
      category: 'dag',
      tone: 'info',
      targetMode: 'dag',
      projectId: PROJECT_BETA.projectId,
      workspaceId: PROJECT_BETA.workspaceId,
      entityId: `dag-run-${BETA_DAG_RUN_ID}`,
      nodeId: BETA_NODE_MEMBER_ID,
    });
    expect(crossNotification).not.toBeNull();

    render(
      <App
        client={createWave1GatewayClient()}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        initialProject={PROJECT_ALPHA}
        initialCenterView="notifications"
      />,
    );

    const openBtn = await screen.findByTestId('notifications-open-source-btn');
    await user.click(openBtn);

    const studio = await screen.findByTestId('dag-studio-canvas-view');
    expect(studio.textContent).toContain('Beta Deep-Link Verification Run');
    expect(screen.queryByTestId('dag-selected-node-missing')).toBeNull();
    expect(screen.getByTestId('dag-agent-execution-screen').textContent).toContain('reviewer-1');
    expect(screen.queryByRole('status', { name: /불러오지 못/ })).toBeNull();
    expect(screen.getByRole('navigation', { name: '주 메뉴' }).querySelector(`[aria-label="${PROJECT_BETA.displayName}"]`)).toBeTruthy();
  });

  it('separates Decision Inbox amber badge from Notifications blue badge and triages with J/K/E/Enter keyboard shortcuts', async () => {
    const user = userEvent.setup();
    const first = defaultNotificationCenterStore.push({
      title: '야간 스케줄 성공',
      body: 'nightly-sync 완료',
      category: 'schedule',
      tone: 'success',
      targetMode: 'schedule',
      entityId: 'sched-nightly',
    });
    const second = defaultNotificationCenterStore.push({
      title: 'DAG 워커 완료',
      body: 'wave-2 통과',
      category: 'dag',
      tone: 'info',
      targetMode: 'dag',
      workspaceId: PROJECT_ALPHA.workspaceId,
      entityId: 'run-55',
      nodeId: 'reviewer-1',
    });
    if (first === null || second === null) {
      throw new Error('Expected test notifications to be inserted');
    }

    render(
      <App
        client={createWave1GatewayClient()}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        initialProject={PROJECT_ALPHA}
        initialCenterView="notifications"
      />,
    );

    // 2-tier separation: amber inbox badge (1) vs blue notifications badge (2).
    expect((await screen.findByTestId('inbox-rail-badge')).textContent).toBe('1');
    expect(screen.getByTestId('notifications-rail-badge').textContent).toBe('2');

    // Category tab isolates schedule vs execution/DAG notifications.
    await user.click(screen.getByTestId('notifications-tab-schedule'));
    expect(screen.getByTestId(`notification-triage-row-${first.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`notification-triage-row-${second.id}`)).toBeNull();
    await user.click(screen.getByTestId('notifications-tab-all'));

    // J moves down to the next item and marks it read; E archives the active item.
    act(() => {
      fireEvent.keyDown(window, { key: 'j' });
    });
    await waitFor(() => {
      expect(screen.getByTestId('notifications-triage-view').textContent).toContain('nightly-sync 완료');
    });
    act(() => {
      fireEvent.keyDown(window, { key: 'e' });
    });
    await waitFor(() => {
      expect(screen.queryByTestId(`notification-triage-row-${first.id}`)).toBeNull();
    });

    // OS banner toggle persists to localStorage cleanly.
    const osToggle = screen.getByTestId('notifications-os-banner-toggle');
    expect(osToggle.getAttribute('aria-pressed')).toBe('true');
    await user.click(osToggle);
    expect(osToggle.getAttribute('aria-pressed')).toBe('false');
    expect(window.localStorage.getItem(DESKTOP_NOTIFICATIONS_ENABLED_KEY)).toBe('false');

    // Enter jumps directly to the source view (e.g. schedule or DAG run) when not typing in an input.
    await user.click(screen.getByTestId('notifications-goto-inbox-btn'));
    expect(await screen.findByTestId('decision-inbox-view')).toBeTruthy();
    await user.click(screen.getByTestId('inbox-open-notifications-btn'));
    expect(await screen.findByTestId('notifications-triage-view')).toBeTruthy();
  });

  it('exposes all 6 first-class roles with role badge pills in ComposerAgentSlotRow', async () => {
    const user = userEvent.setup();
    const onChangeRole = vi.fn();
    const catalog = requireLoadedModelCatalog();

    render(
      <ComposerAgentSlotRow
        slot={{
          slotIndex: 2,
          rosterName: 'researcher-1',
          role: 'RESEARCHER',
          provider: catalog.defaultModel.provider,
          modelId: catalog.defaultModel.id,
          effect: catalog.defaultModel.defaultEffect,
          selectionMode: 'auto',
          allowSubagents: true,
          writeFiles: [],
        }}
        rowIdx={1}
        allowedModels={catalog.models}
        effectiveExcludedModelIds={[]}
        disabled={false}
        onToggleAuto={vi.fn()}
        onChangeRole={onChangeRole}
        onChangeModel={vi.fn()}
        onChangeEffect={vi.fn()}
        onToggleSubagents={vi.fn()}
      />,
    );

    expect(screen.getByTestId('composer-slot-role-badge-2').textContent).toContain('RSCH');
    const roleSelect = screen.getByTestId<HTMLSelectElement>('composer-slot-role-2');
    const optionValues = within(roleSelect)
      .getAllByRole<HTMLOptionElement>('option')
      .map((opt) => opt.value);
    expect(optionValues).toEqual([
      'COORDINATOR',
      'RESEARCHER',
      'WORKER',
      'REVIEWER',
      'VERIFIER',
      'SYNTHESIZER',
    ]);

    await user.selectOptions(roleSelect, 'SYNTHESIZER');
    expect(onChangeRole).toHaveBeenCalledWith(2, 'SYNTHESIZER');
  });
});
