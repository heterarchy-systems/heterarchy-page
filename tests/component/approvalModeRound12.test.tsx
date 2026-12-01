import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPlainRecord } from '../../src/shared/decode';
import App from '../../src/renderer/App';
import {
  APPROVAL_MODE_STORAGE_KEY,
  RUN_APPROVAL_MODES_STORAGE_KEY,
  loadPersistedApprovalMode,
  resolveRunApprovalMode,
  savePersistedApprovalMode,
  saveRunApprovalMode,
} from '../../src/renderer/api/approvalModeStorage';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type { DiscussionPlanHandoffResponse } from '../../src/renderer/api/types';
import { ApprovalModePill } from '../../src/renderer/components/common/ApprovalModePill';
import {
  DiscussionHandoffPanel,
  type DiscussionHandoffDefaults,
} from '../../src/renderer/components/center/DiscussionHandoffPanel';
import { FloatingComposer } from '../../src/renderer/components/center/FloatingComposer';
import { buildDagRetryLaunchPlan } from '../../src/renderer/components/center/dagSwarmAuthority';
import { buildAutoAgentSlots } from '../../src/renderer/components/center/orchestrationPromptBuilders';
import type { ApprovalMode, SwarmRunView } from '../../src/renderer/components/types/uiModels';

function resetApprovalStorage(): void {
  window.localStorage.removeItem(APPROVAL_MODE_STORAGE_KEY);
  window.localStorage.removeItem(RUN_APPROVAL_MODES_STORAGE_KEY);
}

function makeHandoffDefaults(approvalMode: ApprovalMode): DiscussionHandoffDefaults {
  const slots = buildAutoAgentSlots(3, []);
  return {
    dagModelMode: 'mixed',
    swarmModelMode: 'mixed',
    dagAgentCount: 3,
    swarmAgentCount: 4,
    worktreeIsolated: true,
    dagExcludedModelIds: [],
    swarmExcludedModelIds: [],
    dagAgentSlots: slots,
    swarmAgentSlots: slots,
    approvalMode,
    selectedProfileId: null,
  };
}

function makePlanDraft(): DiscussionPlanHandoffResponse {
  return {
    sessionId: 'disc-r12',
    planId: 'plan-r12',
    moderatorModel: 'claude-opus-5-5',
    planTitle: 'Round 12 Approval Test Plan',
    planPrompt: 'Implement approval fixes cleanly.',
    recommendedMode: 'swarm',
    citedPaths: [],
    generatedAtMs: 1_732_700_000_000,
  };
}

describe('Round 12 Full access & Approve for me end-to-end contracts', () => {
  beforeEach(() => {
    resetApprovalStorage();
  });

  afterEach(() => {
    cleanup();
    resetApprovalStorage();
  });

  it('forwards approval_mode on Console Chat turns and persists approvalMode across reloads', async () => {
    const user = userEvent.setup();
    const sentChatBodies: Readonly<Record<string, unknown>>[] = [];

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/diagnostics/console/chat') && init?.method === 'POST') {
        const parsed: unknown = JSON.parse(typeof init.body === 'string' ? init.body : '{}');
        if (isPlainRecord(parsed)) {
          sentChatBodies.push(parsed);
        }
        const threadId = isPlainRecord(parsed) && typeof parsed.thread_id === 'string' ? parsed.thread_id : 'thread-1';
        return Promise.resolve(
          new Response(
            JSON.stringify({
              thread_id: threadId,
              turn_id: 'turn-r12',
              reply: 'Chat reply ok',
              model_id: 'gpt-6.2-astra',
              provider: 'codex',
              effect: 'high',
              fast_mode: false,
              execution_status: 'completed',
              error_code: null,
              reasoning_summary: null,
              events: [],
              latency_ms: 10,
              created_at_ms: Date.now(),
              messages: [],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: fakeFetch,
    });

    const { unmount } = render(<App client={client} initialCenterView="empty" skipInitialFetch />);

    // Default Approve for me -> Ask for approval -> Full access modal -> Confirm
    const shieldBtn = screen.getByTestId('approval-mode-button');
    expect(shieldBtn.textContent).toContain('Approve for me');
    await user.click(shieldBtn);
    expect(shieldBtn.textContent).toContain('Ask for approval');
    await user.click(shieldBtn);
    expect(screen.getByTestId('ultra-access-warning')).toBeTruthy();
    await user.click(screen.getByTestId('ultra-access-approve-btn'));
    expect(shieldBtn.getAttribute('data-full-access')).toBe('true');

    // Submit Console Chat turn -> wire payload carries approval_mode: "full-access"
    const input = screen.getByLabelText('Prompt composer');
    await user.type(input, 'Check approval mode{Enter}');
    await waitFor(() => {
      expect(sentChatBodies).toHaveLength(1);
    });
    expect(sentChatBodies[0]?.approval_mode).toBe('full-access');
    expect(loadPersistedApprovalMode()).toBe('full_access');

    // Remounting App restores persisted Full access from localStorage
    unmount();
    render(<App client={client} initialCenterView="empty" skipInitialFetch />);
    const restoredShield = screen.getByTestId('approval-mode-button');
    expect(restoredShield.getAttribute('data-full-access')).toBe('true');
    expect(restoredShield.textContent).toContain('Full access');
  });

  it('keeps FloatingComposer shield strictly bound to parent approvalMode even while Ultra effect is active', async () => {
    const user = userEvent.setup();
    const onCycleApprovalMode = vi.fn();
    const onDelegateFullAccess = vi.fn();

    const makeProps = (approvalMode: ApprovalMode) => ({
      draftText: '',
      activeWorkspaceName: 'repo',
      branchName: 'main',
      worktreeIsolated: true,
      approvalMode,
      equippedSkillIds: [] as readonly string[],
      skills: [],
      profiles: [],
      selectedProfileId: null,
      isSubmitting: false,
      mutationsLocked: false,
      onChangeDraftText: () => undefined,
      onToggleWorktree: () => undefined,
      onCycleApprovalMode,
      onDelegateFullAccess,
      onSelectProfile: () => undefined,
      onAttachSkill: () => undefined,
      onRemoveSkill: () => undefined,
      onRunSlashAction: () => undefined,
      onSubmitPrompt: () => Promise.resolve(),
    });

    const { rerender } = render(<FloatingComposer {...makeProps('approve_for_me')} />);

    // Turn on Ultra -> approve modal -> parent sets approvalMode='full_access'
    await user.click(screen.getByTestId('model-effect-trigger'));
    await user.click(screen.getByLabelText('이펙트 ultra 선택'));
    await user.click(screen.getByTestId('ultra-access-approve-btn'));
    expect(onDelegateFullAccess).toHaveBeenCalledTimes(1);

    rerender(<FloatingComposer {...makeProps('full_access')} />);
    expect(screen.getByTestId('approval-mode-button').getAttribute('data-full-access')).toBe('true');
    expect(screen.getByTestId('approval-mode-button').getAttribute('data-ultra')).toBe('true');

    // Click shield to exit Full access -> parent downgrades to approve_for_me -> UI MUST NOT stay stuck on Full access
    await user.click(screen.getByTestId('approval-mode-button'));
    expect(onCycleApprovalMode).toHaveBeenCalledTimes(1);

    rerender(<FloatingComposer {...makeProps('approve_for_me')} />);
    const downgradedShield = screen.getByTestId('approval-mode-button');
    expect(downgradedShield.getAttribute('data-full-access')).toBe('false');
    expect(downgradedShield.textContent).toContain('Approve for me');
  });

  it('gates DiscussionHandoffPanel Full access behind confirmation modal with purple warning styling and syncs external defaults', async () => {
    const user = userEvent.setup();
    const onLaunchPlannedExecution = vi.fn(() => Promise.resolve());

    const makePanel = (defaultMode: ApprovalMode) => (
      <DiscussionHandoffPanel
        sessionId="disc-r12"
        planDraft={makePlanDraft()}
        activePlanId="plan-r12"
        planHistory={[]}
        stage="execution_setup"
        mutationsLocked={false}
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="repo"
        attachedSkillIds={[]}
        skills={[]}
        skillPackages={[]}
        profiles={[]}
        defaults={makeHandoffDefaults(defaultMode)}
        persistedState={null}
        onChangeStage={() => undefined}
        onRegeneratePlan={() => Promise.resolve()}
        onLaunchPlannedExecution={onLaunchPlannedExecution}
        onDismiss={() => undefined}
      />
    );

    const { rerender } = render(makePanel('approve_for_me'));
    const btn = screen.getByTestId('handoff-approval-mode-button');
    expect(btn.textContent).toContain('Approve for me');
    expect(btn.getAttribute('data-full-access')).toBe('false');

    // Approve for me -> Ask for approval -> opens Full access confirmation modal
    await user.click(btn);
    expect(btn.textContent).toContain('Ask for approval');
    await user.click(btn);
    expect(screen.getByTestId('handoff-full-access-warning')).toBeTruthy();

    // Cancel keeps Ask for approval
    await user.click(screen.getByTestId('handoff-full-access-reject-btn'));
    expect(screen.queryByTestId('handoff-full-access-warning')).toBeNull();
    expect(btn.textContent).toContain('Ask for approval');

    // Confirm enables purple Full access badge
    await user.click(btn);
    await user.click(screen.getByTestId('handoff-full-access-approve-btn'));
    expect(btn.getAttribute('data-full-access')).toBe('true');
    expect(btn.className).toContain('text-[var(--full-access-purple)]');

    // External update to defaults.approvalMode syncs live
    rerender(makePanel('ask_for_approval'));
    expect(screen.getByTestId('handoff-approval-mode-button').textContent).toContain('Ask for approval');
    rerender(makePanel('approve_for_me'));
    expect(screen.getByTestId('handoff-approval-mode-button').textContent).toContain('Approve for me');
  });

  it('persists per-run approvalMode for DAG stage retry across reloads and gates Studio ApprovalModePill', async () => {
    const user = userEvent.setup();
    savePersistedApprovalMode('approve_for_me');
    saveRunApprovalMode('run-retry-full', 'full_access');
    expect(resolveRunApprovalMode('run-retry-full', 'approve_for_me')).toBe('full_access');

    const authoritativeSwarm: SwarmRunView = {
      swarmRunId: 'run-retry-full',
      workspaceId: 'ws-1',
      title: 'Full Access DAG',
      state: 'ACTIVE',
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 1,
      maxTotalTurns: 12,
      committedSeenWatermark: 1,
      members: [],
      messages: [],
      verdicts: [],
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
      timestampMs: 1_000,
    };
    const retryPlan = buildDagRetryLaunchPlan({
      targetRunId: 'run-retry-full',
      authoritativeSwarm,
      slots: buildAutoAgentSlots(3, []),
      boardPrompt: 'Run cargo test on SSD',
      existingSwarmMeta: undefined,
      existingExecMeta: undefined,
      discussionSessions: [],
      activeThreadParentId: undefined,
      activeDraftParentId: undefined,
      activeDraftPrompt: undefined,
      activeThreadPrompt: undefined,
      activeThreadTitle: undefined,
      activeThreadFavorite: undefined,
      defaultExcludedModelIds: [],
      defaultApprovalMode: 'approve_for_me',
    });
    expect(retryPlan.kind).toBe('ok');
    if (retryPlan.kind === 'ok') {
      expect(retryPlan.approvalMode).toBe('full_access');
    }

    // Studio ApprovalModePill confirmation & exit flow
    const changes: ApprovalMode[] = [];
    const { rerender } = render(
      <ApprovalModePill
        approvalMode="ask_for_approval"
        testId="dag-studio-approval-mode-button"
        modalTestIdPrefix="dag-studio-full-access"
        onChangeApprovalMode={(next) => {
          changes.push(next);
        }}
      />,
    );
    await user.click(screen.getByTestId('dag-studio-approval-mode-button'));
    expect(screen.getByTestId('dag-studio-full-access-warning')).toBeTruthy();
    await user.click(screen.getByTestId('dag-studio-full-access-approve-btn'));
    expect(changes).toEqual(['full_access']);

    rerender(
      <ApprovalModePill
        approvalMode="full_access"
        testId="dag-studio-approval-mode-button"
        modalTestIdPrefix="dag-studio-full-access"
        onChangeApprovalMode={(next) => {
          changes.push(next);
        }}
      />,
    );
    const fullBtn = screen.getByTestId('dag-studio-approval-mode-button');
    expect(fullBtn.getAttribute('data-full-access')).toBe('true');
    await user.click(fullBtn);
    expect(changes).toEqual(['full_access', 'approve_for_me']);
  });
});
