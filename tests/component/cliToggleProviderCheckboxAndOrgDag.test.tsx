import { useState, type ReactElement } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  CliSettingsResponse,
  CliToolKey,
  OrganizationLedgerSnapshot,
  OrganizationTeamLedgerView,
} from '../../src/renderer/api/types';
import { CliConnectionCard } from '../../src/renderer/components/center/CliConnectionCard';
import { DiscussionHandoffPanel } from '../../src/renderer/components/center/DiscussionHandoffPanel';
import { DiscussionRoom } from '../../src/renderer/components/center/DiscussionRoom';
import { FloatingComposer } from '../../src/renderer/components/center/FloatingComposer';
import { OrganizationModeView } from '../../src/renderer/components/center/OrganizationModeView';
import type { TeamLaunchDagRequest } from '../../src/renderer/components/center/organizationTeamExecution';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import { buildModelAvailabilityMap } from '../../src/renderer/config/modelAvailability';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { parseWorkspaceId } from '../../src/shared/ids';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const TEAM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LEADERLESS_TEAM_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function makeCliSettings(enabledMap: Readonly<Record<CliToolKey, boolean>>): CliSettingsResponse {
  return {
    detectedAtMs: 1_700_000_000_000,
    tools: [
      {
        tool: 'codex',
        displayName: 'Codex CLI',
        enabled: enabledMap.codex,
        configuredPath: null,
        effectivePath: '/opt/homebrew/bin/codex',
        source: 'path',
        detectedCandidates: ['/opt/homebrew/bin/codex'],
        executableValid: true,
        version: '0.169.1',
        loginState: 'logged_in',
        loginDetail: 'Logged in using ChatGPT',
        jsonStreamMode: 'codex exec --json',
        notes: [],
      },
      {
        tool: 'agy',
        displayName: 'Antigravity CLI (agy)',
        enabled: enabledMap.agy,
        configuredPath: null,
        effectivePath: '/opt/homebrew/bin/agy',
        source: 'path',
        detectedCandidates: ['/opt/homebrew/bin/agy'],
        executableValid: true,
        version: '1.0.0',
        loginState: 'logged_in',
        loginDetail: 'Logged in',
        jsonStreamMode: 'agy --output-format stream-json',
        notes: [],
      },
      {
        tool: 'claude',
        displayName: 'Claude Code CLI (claude)',
        enabled: enabledMap.claude,
        configuredPath: null,
        effectivePath: '/opt/homebrew/bin/claude',
        source: 'path',
        detectedCandidates: ['/opt/homebrew/bin/claude'],
        executableValid: true,
        version: '1.0.0',
        loginState: 'logged_in',
        loginDetail: 'Logged in',
        jsonStreamMode: 'claude -p --output-format stream-json',
        notes: [],
      },
    ],
  };
}

function StatefulDagComposerHarness({
  cliSettings,
  onTeamChange,
}: {
  readonly cliSettings?: CliSettingsResponse | undefined;
  readonly onTeamChange?: ((teamId: string | null) => void) | undefined;
}): ReactElement {
  const [excludedModelIds, setExcludedModelIds] = useState<readonly string[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const catalog = getModelCatalogSnapshot();
  const availability =
    cliSettings !== undefined
      ? buildModelAvailabilityMap(catalog.models, null, cliSettings, 'ko')
      : undefined;

  return (
    <FloatingComposer
      draftText=""
      activeWorkspaceName="heterarchy-page"
      branchName="main"
      worktreeIsolated
      approvalMode="approve_for_me"
      executionMode="dag"
      modelMode={{ value: 'mixed', onChange: () => undefined }}
      modelAvailability={availability}
      excludedModelIds={excludedModelIds}
      onChangeExcludedModelIds={setExcludedModelIds}
      organizationTeams={[
        {
          teamId: TEAM_ID,
          name: 'Core Platform',
          activeMemberCount: 3,
          hasConfirmedLeader: true,
        },
        {
          teamId: LEADERLESS_TEAM_ID,
          name: 'Unseated Unit',
          activeMemberCount: 2,
          hasConfirmedLeader: false,
        },
      ]}
      selectedTeamId={selectedTeamId}
      onChangeSelectedTeamId={(next) => {
        setSelectedTeamId(next);
        onTeamChange?.(next);
      }}
      equippedSkillIds={[]}
      skills={[]}
      profiles={[]}
      selectedProfileId={null}
      isSubmitting={false}
      mutationsLocked={false}
      onChangeDraftText={() => undefined}
      onToggleWorktree={() => undefined}
      onCycleApprovalMode={() => undefined}
      onSelectProfile={() => undefined}
      onAttachSkill={() => undefined}
      onRemoveSkill={() => undefined}
      onRunSlashAction={() => undefined}
      onSubmitPrompt={() => Promise.resolve()}
    />
  );
}

describe('CLI disable toggle, 1-click provider checkboxes, and Organization Team execution UI', () => {
  beforeEach(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      class StubResizeObserver {
        public observe(): void {}
        public unobserve(): void {}
        public disconnect(): void {}
      }
      Object.defineProperty(globalThis, 'ResizeObserver', {
        value: StubResizeObserver,
        configurable: true,
        writable: true,
      });
    }
    if (typeof Element.prototype.scrollIntoView !== 'function') {
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        value: () => undefined,
        configurable: true,
        writable: true,
      });
    }
  });

  afterEach(() => {
    cleanup();
  });

  it('toggles CLI enabled state in CliConnectionCard, shows disabled badge, and guards the last remaining enabled CLI', async () => {
    const user = userEvent.setup();
    const onToggleEnabled = vi.fn<(tool: CliToolKey, enabled: boolean) => void>();

    const { rerender } = render(
      <CliConnectionCard
        settings={makeCliSettings({ codex: true, agy: true, claude: true })}
        busy={false}
        error={null}
        onToggleEnabled={onToggleEnabled}
      />,
    );

    const codexToggle = screen.getByTestId<HTMLInputElement>('cli-enabled-toggle-codex');
    expect(codexToggle.checked).toBe(true);
    expect(codexToggle.disabled).toBe(false);

    await user.click(codexToggle);
    expect(onToggleEnabled).toHaveBeenCalledWith('codex', false);

    rerender(
      <CliConnectionCard
        settings={makeCliSettings({ codex: false, agy: false, claude: true })}
        busy={false}
        error={null}
        onToggleEnabled={onToggleEnabled}
      />,
    );

    expect(screen.getByTestId<HTMLInputElement>('cli-enabled-toggle-codex').checked).toBe(false);
    expect(screen.getByTestId('cli-enabled-badge-codex').textContent).toBe('사용 안함');
    expect(screen.getByTestId('cli-disabled-notice-codex')).toBeTruthy();

    const claudeToggle = screen.getByTestId<HTMLInputElement>('cli-enabled-toggle-claude');
    expect(claudeToggle.checked).toBe(true);
    expect(claudeToggle.disabled).toBe(true);
    expect(claudeToggle.title).toContain('최소 1개');
  });

  it('auto-skips disabled CLI providers for DiscussionRoom default seats', () => {
    const cliSettings = makeCliSettings({ codex: false, agy: true, claude: true });
    render(<DiscussionRoom active cliSettings={cliSettings} />);

    const seatA = screen.getByTestId('discussion-seat-a');
    const seatB = screen.getByTestId('discussion-seat-b');
    const seatMod = screen.getByTestId('discussion-seat-moderator');

    expect(seatA.textContent).not.toContain('GPT-6');
    expect(seatB.textContent).not.toContain('GPT-6');
    expect(seatMod.textContent).not.toContain('GPT-6');
    expect(screen.queryByTestId('discussion-seat-blocked-a')).toBeNull();
  });

  it('supports 1-click provider exclusion in FloatingComposer, min-1 guard, disabled CLI locking, and Team staffing selector', async () => {
    const user = userEvent.setup();
    const onTeamChange = vi.fn<(teamId: string | null) => void>();
    render(<StatefulDagComposerHarness onTeamChange={onTeamChange} />);

    const teamSelect = screen.getByTestId<HTMLSelectElement>('composer-team-staffing-select');
    await user.selectOptions(teamSelect, TEAM_ID);
    expect(onTeamChange).toHaveBeenCalledWith(TEAM_ID);

    await user.click(screen.getByTestId('composer-excluded-models-toggle'));

    const codexCheckbox = screen.getByTestId<HTMLInputElement>(
      'composer-excluded-models-group-provider-checkbox-codex',
    );
    const agyCheckbox = screen.getByTestId<HTMLInputElement>(
      'composer-excluded-models-group-provider-checkbox-agy',
    );
    const claudeCheckbox = screen.getByTestId<HTMLInputElement>(
      'composer-excluded-models-group-provider-checkbox-claude',
    );
    expect(codexCheckbox.checked).toBe(true);

    const codexModels = getModelCatalogSnapshot().models.filter((m) => m.provider === 'codex');
    expect(codexModels.length).toBeGreaterThan(1);

    // Excluding 1 individual model sets indeterminate / aria-checked="mixed" on the provider checkbox
    const firstCodexModel = codexModels[0];
    if (firstCodexModel !== undefined) {
      await user.click(screen.getByTestId(`composer-exclude-model-${firstCodexModel.id}`));
      expect(codexCheckbox.getAttribute('aria-checked')).toBe('mixed');
      expect(codexCheckbox.indeterminate).toBe(true);
    }

    // 1-click excludes ALL Codex models atomically
    await user.click(codexCheckbox);
    expect(codexCheckbox.checked).toBe(false);
    expect(codexCheckbox.getAttribute('aria-checked')).toBe('false');
    for (const model of codexModels) {
      expect(screen.getByTestId(`composer-exclude-model-${model.id}`).getAttribute('aria-pressed')).toBe('true');
    }

    // Exclude AGY too -> Claude is now the last remaining allowed provider and must be guarded
    await user.click(agyCheckbox);
    expect(agyCheckbox.checked).toBe(false);
    expect(claudeCheckbox.checked).toBe(true);
    expect(claudeCheckbox.disabled).toBe(true);
    expect(claudeCheckbox.title).toContain('최소 1개 에이전트/모델은 허용되어야 합니다');

    // Click Codex again -> restores all Codex models atomically
    await user.click(codexCheckbox);
    expect(codexCheckbox.checked).toBe(true);
    expect(claudeCheckbox.disabled).toBe(false);

    // Re-render with Codex CLI disabled -> Codex provider checkbox locked unchecked & GPT-only mode disabled
    cleanup();
    render(
      <StatefulDagComposerHarness
        cliSettings={makeCliSettings({ codex: false, agy: true, claude: true })}
      />,
    );
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'GPT 전용' }).disabled).toBe(true);
    await user.click(screen.getByTestId('composer-excluded-models-toggle'));
    const lockedCodexCb = screen.getByTestId<HTMLInputElement>(
      'composer-excluded-models-group-provider-checkbox-codex',
    );
    expect(lockedCodexCb.checked).toBe(false);
    expect(lockedCodexCb.disabled).toBe(true);
    expect(
      screen.getByTestId('composer-excluded-models-group-provider-disabled-codex').textContent,
    ).toBe('사용 안함');
  });

  it('shows all 3 provider cards with 1-click checkboxes in HandoffAllowedModelsPanel even when Codex CLI is disabled', async () => {
    const user = userEvent.setup();
    const catalog = getModelCatalogSnapshot();
    const availability = buildModelAvailabilityMap(
      catalog.models,
      null,
      makeCliSettings({ codex: false, agy: true, claude: true }),
      'ko',
    );
    const onLaunch = vi.fn(() => Promise.resolve());

    render(
      <DiscussionHandoffPanel
        sessionId="disc-1"
        planDraft={{
          sessionId: 'disc-1',
          planId: 'plan-1',
          planTitle: 'Implement feature',
          planPrompt: 'Implement feature safely',
          recommendedMode: 'dag',
          moderatorModel: 'claude-sonnet-5-5',
          generatedAtMs: 1_700_000_000_000,
          citedPaths: [],
        }}
        stage="execution_setup"
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="heterarchy-page"
        attachedSkillIds={[]}
        skills={[]}
        skillPackages={[]}
        profiles={[]}
        modelAvailability={availability}
        defaults={{
          dagModelMode: 'mixed',
          dagAgentCount: 3,
          worktreeIsolated: true,
          dagExcludedModelIds: [],
          dagAgentSlots: [],
          approvalMode: 'approve_for_me',
          selectedProfileId: null,
        }}
        onChangeStage={() => undefined}
        onRegeneratePlan={() => Promise.resolve()}
        onLaunchPlannedExecution={onLaunch}
        onDismiss={() => undefined}
      />,
    );

    await user.click(screen.getByTestId('discussion-handoff-model-pool-toggle'));

    // All 3 provider cards remain visible (locked Codex is NOT hidden silently)
    expect(screen.getByTestId('handoff-allowed-models-group-codex')).toBeTruthy();
    expect(screen.getByTestId('handoff-allowed-models-group-agy')).toBeTruthy();
    expect(screen.getByTestId('handoff-allowed-models-group-claude')).toBeTruthy();

    const codexCb = screen.getByTestId<HTMLInputElement>('handoff-provider-checkbox-codex');
    const agyCb = screen.getByTestId<HTMLInputElement>('handoff-provider-checkbox-agy');
    const claudeCb = screen.getByTestId<HTMLInputElement>('handoff-provider-checkbox-claude');

    expect(codexCb.checked).toBe(false);
    expect(codexCb.disabled).toBe(true);
    expect(screen.getByTestId('handoff-provider-disabled-codex').textContent).toBe('사용 안함');

    // Excluding AGY leaves Claude as the sole enabled provider -> Claude checkbox guarded
    await user.click(agyCb);
    expect(agyCb.checked).toBe(false);
    expect(claudeCb.checked).toBe(true);
    expect(claudeCb.disabled).toBe(true);

    // Restoring AGY unguards Claude
    await user.click(agyCb);
    expect(agyCb.checked).toBe(true);
    expect(claudeCb.disabled).toBe(false);
  });

  it('renders Organization Team role mapping, launches Team DAG with teamId, guards leaderless teams, and triggers Team Discussion', async () => {
    const user = userEvent.setup();
    const onLaunchTeamDag = vi.fn<(req: TeamLaunchDagRequest) => Promise<void>>(() =>
      Promise.resolve(),
    );
    const onStartTeamDiscussion = vi.fn<(entry: OrganizationTeamLedgerView) => void>();

    const profiles: readonly AgentProfileView[] = [
      {
        profileId: 'prof-leader',
        stableName: 'astra-lead',
        displayName: 'Astra Lead',
        providerFamily: 'claude',
        preferredModel: 'claude-opus-5-5',
        preferredReasoning: 'high',
        lifecycleState: 'ACTIVE',
        baseCapabilities: [],
        revision: 1,
      },
      {
        profileId: 'prof-worker',
        stableName: 'luna-worker',
        displayName: 'Luna Worker',
        providerFamily: 'agy',
        preferredModel: 'gemini-4-hydrogen',
        preferredReasoning: 'high',
        lifecycleState: 'ACTIVE',
        baseCapabilities: [],
        revision: 1,
      },
      {
        profileId: 'prof-verifier',
        stableName: 'sol-verifier',
        displayName: 'Sol Verifier',
        providerFamily: 'claude',
        preferredModel: 'claude-sonnet-5-5',
        preferredReasoning: 'high',
        lifecycleState: 'ACTIVE',
        baseCapabilities: [],
        revision: 1,
      },
    ];

    const activeTeamEntry: OrganizationTeamLedgerView = {
      team: {
        teamId: TEAM_ID,
        workspaceId: WORKSPACE_ID,
        name: 'Core Platform',
        purpose: 'Harden execution contracts',
        state: 'active',
        revision: 3,
        createdAtMs: 1_000,
        updatedAtMs: 2_000,
        formedAtMs: 1_200,
      },
      members: [
        {
          participationId: 'part-leader',
          profileId: 'prof-leader',
          role: 'leader',
          state: 'active',
          revision: 1,
          joinedAtMs: 1_000,
          leftAtMs: null,
          displayName: 'Astra Lead',
          preferredModel: 'claude-opus-5-5',
        },
        {
          participationId: 'part-worker',
          profileId: 'prof-worker',
          role: 'worker',
          state: 'active',
          revision: 1,
          joinedAtMs: 1_100,
          leftAtMs: null,
          displayName: 'Luna Worker',
          preferredModel: 'gemini-4-hydrogen',
        },
      ],
      activeMembers: [
        {
          participationId: 'part-leader',
          profileId: 'prof-leader',
          role: 'leader',
          state: 'active',
          revision: 1,
          joinedAtMs: 1_000,
          leftAtMs: null,
          displayName: 'Astra Lead',
          preferredModel: 'claude-opus-5-5',
        },
        {
          participationId: 'part-worker',
          profileId: 'prof-worker',
          role: 'worker',
          state: 'active',
          revision: 1,
          joinedAtMs: 1_100,
          leftAtMs: null,
          displayName: 'Luna Worker',
          preferredModel: 'gemini-4-hydrogen',
        },
      ],
      membersTruncated: false,
      leadership: {
        workspaceId: WORKSPACE_ID,
        activityId: null,
        teamId: TEAM_ID,
        state: 'active',
        leadershipRevision: 5,
        leaderParticipationId: 'part-leader',
        leaderProfileId: 'prof-leader',
        leaderParticipantId: 'part-leader',
        leaderDisplayName: 'Astra Lead',
        stabilizationUntilMs: null,
        updatedAtMs: 2_000,
        currentElection: null,
      },
      reviewHistory: { entries: [], nextCursor: null },
      workCredits: null,
    };

    const leaderlessTeamEntry: OrganizationTeamLedgerView = {
      team: {
        teamId: LEADERLESS_TEAM_ID,
        workspaceId: WORKSPACE_ID,
        name: 'Leaderless Unit',
        purpose: 'Awaiting election',
        state: 'active',
        revision: 1,
        createdAtMs: 1_000,
        updatedAtMs: 2_000,
        formedAtMs: 1_200,
      },
      members: activeTeamEntry.members,
      activeMembers: activeTeamEntry.activeMembers,
      membersTruncated: false,
      leadership: null,
      reviewHistory: { entries: [], nextCursor: null },
      workCredits: null,
    };

    const ledger: OrganizationLedgerSnapshot = {
      workspaceId: WORKSPACE_ID,
      workspaceCanonical: true,
      teams: [activeTeamEntry, leaderlessTeamEntry],
      teamsTruncated: false,
      workspaceLeadership: null,
      workspaceReviewHistory: { entries: [], nextCursor: null },
      workspaceWorkCredits: null,
      loadedAtMs: 2_000,
    };

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: () =>
        Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        ),
      getAuth: () => ({}),
    });

    render(
      <OrganizationModeView
        client={client}
        realtimeStore={new RealtimeSyncStore()}
        workspaceName="heterarchy-page"
        workspaceId={WORKSPACE_ID}
        workspaceScopeAvailable
        ledger={ledger}
        loading={false}
        error={null}
        profiles={profiles}
        onRefresh={() => undefined}
        onRetireTeam={() => undefined}
        onFailoverLeadership={() => undefined}
        onVacateLeadership={() => undefined}
        onLaunchTeamDag={onLaunchTeamDag}
        onStartTeamDiscussion={onStartTeamDiscussion}
      />,
    );

    const mappingStrip = screen.getByTestId(`org-team-role-mapping-${TEAM_ID}`);
    expect(within(mappingStrip).getByText(/Astra Lead/)).toBeTruthy();
    expect(within(mappingStrip).getByText(/Luna Worker/)).toBeTruthy();
    expect(within(mappingStrip).getByText(/Sol Verifier/)).toBeTruthy();

    // Leaderless team cannot launch DAG
    const leaderlessBtn = screen.getByTestId<HTMLButtonElement>(
      `org-launch-team-dag-${LEADERLESS_TEAM_ID}`,
    );
    expect(leaderlessBtn.disabled).toBe(true);
    expect(leaderlessBtn.title).toContain('리더');

    // Active led team opens inline DAG launcher and submits teamId + prompt
    await user.click(screen.getByTestId(`org-launch-team-dag-${TEAM_ID}`));
    const promptInput = screen.getByTestId<HTMLTextAreaElement>(`org-team-dag-prompt-${TEAM_ID}`);
    fireEvent.change(promptInput, { target: { value: 'Run team verification wave' } });
    await user.click(screen.getByTestId(`org-team-dag-submit-${TEAM_ID}`));

    expect(onLaunchTeamDag).toHaveBeenCalledWith({
      teamId: TEAM_ID,
      teamName: 'Core Platform',
      prompt: 'Run team verification wave',
      activeMemberCount: 2,
    });

    // Team discussion action passes the team entry
    await user.click(screen.getByTestId(`org-start-team-discussion-${TEAM_ID}`));
    expect(onStartTeamDiscussion).toHaveBeenCalledWith(activeTeamEntry);
  });
});
