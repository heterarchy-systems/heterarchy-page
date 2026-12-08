import { useState, type ReactElement } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CliSettingsResponse,
  CliToolKey,
} from '../../src/renderer/api/types';
import { CliConnectionCard } from '../../src/renderer/components/center/CliConnectionCard';
import {
  DiscussionHandoffPanel,
  type DiscussionPlannedExecutionPayload,
} from '../../src/renderer/components/center/DiscussionHandoffPanel';
import { DiscussionRoom } from '../../src/renderer/components/center/DiscussionRoom';
import { FloatingComposer } from '../../src/renderer/components/center/FloatingComposer';
import type { OrganizationTeamOption } from '../../src/renderer/components/center/organizationTeamExecution';
import { buildModelAvailabilityMap } from '../../src/renderer/config/modelAvailability';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';

const TEAM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EMPTY_TEAM_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ORGANIZATION_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const NATIVE_TEAMS: readonly OrganizationTeamOption[] = [
  { organizationId: ORGANIZATION_ID, teamId: TEAM_ID, name: 'Core Platform', activeMemberCount: 3, launchable: true },
  { organizationId: ORGANIZATION_ID, teamId: EMPTY_TEAM_ID, name: 'Unseated Unit', activeMemberCount: 0, launchable: false },
];

function DiscussionHandoffHarness({
  organizationTeams,
  modelAvailability,
  onLaunch,
}: {
  readonly organizationTeams?: readonly OrganizationTeamOption[] | undefined;
  readonly modelAvailability?: ReturnType<typeof buildModelAvailabilityMap> | undefined;
  readonly onLaunch: (payload: DiscussionPlannedExecutionPayload) => Promise<void>;
}): ReactElement {
  return (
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
      modelAvailability={modelAvailability}
      organizationTeams={organizationTeams}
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
    />
  );
}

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
          organizationId: ORGANIZATION_ID,
          teamId: TEAM_ID,
          name: 'Core Platform',
          activeMemberCount: 3,
          launchable: true,
        },
        {
          organizationId: ORGANIZATION_ID,
          teamId: EMPTY_TEAM_ID,
          name: 'Unseated Unit',
          activeMemberCount: 0,
          launchable: false,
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

    render(<DiscussionHandoffHarness modelAvailability={availability} onLaunch={onLaunch} />);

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

  it('offers only launchable native teams in the DAG handoff and launches with organizationId and teamId together', async () => {
    const user = userEvent.setup();
    const onLaunch = vi.fn<(payload: DiscussionPlannedExecutionPayload) => Promise<void>>(() =>
      Promise.resolve(),
    );
    const { rerender } = render(
      <DiscussionHandoffHarness organizationTeams={NATIVE_TEAMS} onLaunch={onLaunch} />,
    );

    const teamSelect = screen.getByTestId<HTMLSelectElement>('handoff-team-staffing-select');
    expect(Array.from(teamSelect.options, (option) => option.value)).toEqual(['', TEAM_ID]);

    await user.click(screen.getByTestId('discussion-handoff-launch-button'));
    await waitFor(() => expect(onLaunch).toHaveBeenCalledTimes(1));
    expect(Object.hasOwn(onLaunch.mock.calls[0]?.[0] ?? {}, 'team')).toBe(false);

    await user.selectOptions(teamSelect, TEAM_ID);
    await user.click(screen.getByTestId('discussion-handoff-launch-button'));
    await waitFor(() => expect(onLaunch).toHaveBeenCalledTimes(2));
    expect(onLaunch.mock.calls[1]?.[0].team).toEqual({ organizationId: ORGANIZATION_ID, teamId: TEAM_ID });

    // Once the organization offers no launchable team, there is no picker and no team in the launch.
    rerender(
      <DiscussionHandoffHarness
        organizationTeams={NATIVE_TEAMS.filter((team) => !team.launchable)}
        onLaunch={onLaunch}
      />,
    );
    expect(screen.queryByTestId('handoff-team-staffing-control')).toBeNull();
    await user.click(screen.getByTestId('discussion-handoff-launch-button'));
    await waitFor(() => expect(onLaunch).toHaveBeenCalledTimes(3));
    expect(Object.hasOwn(onLaunch.mock.calls[2]?.[0] ?? {}, 'team')).toBe(false);
  });
});
