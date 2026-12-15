import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AgentProfilesView,
  type AgentProfileViewItem,
  type AgentProfilesViewProps,
} from '../../src/renderer/components/center/AgentProfilesView';
import {
  getModelCatalogSnapshot,
  resetModelCatalog,
} from '../../src/renderer/config/modelCatalog';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';

const PROFILES: readonly AgentProfileView[] = [
  {
    profileId: 'prof-sol',
    stableName: 'sol-verifier',
    displayName: 'Sol Verifier',
    providerFamily: 'chatgpt',
    preferredModel: 'gpt-6.1-sol',
    preferredReasoning: 'xhigh',
    lifecycleState: 'active',
    baseCapabilities: ['read-only'],
    revision: 4,
  },
  {
    profileId: 'prof-gone',
    stableName: 'gone',
    displayName: 'Gone Agent',
    providerFamily: 'chatgpt',
    preferredModel: null,
    preferredReasoning: null,
    lifecycleState: 'Retired',
    baseCapabilities: [],
    revision: 9,
  },
];

function renderView(overrides: Partial<AgentProfilesViewProps> = {}): AgentProfilesViewProps {
  const props: AgentProfilesViewProps = {
    profiles: PROFILES,
    selectedProfileId: null,
    isLoading: false,
    gatewayOnline: true,
    errorMessage: null,
    onSelectProfile: vi.fn(),
    onRefreshProfiles: vi.fn(),
    ...overrides,
  };
  render(<AgentProfilesView {...props} />);
  return props;
}

describe('AgentProfilesView', () => {
  afterEach(() => {
    cleanup();
  });

  it('works with only the legacy props and hides retired profiles', () => {
    renderView();
    expect(screen.getByText('Sol Verifier')).toBeTruthy();
    expect(screen.queryByText('Gone Agent')).toBeNull();
    expect(screen.queryByRole('button', { name: '+ 에이전트 추가' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^삭제/ })).toBeNull();
  });

  it('still selects a profile from its card', async () => {
    const user = userEvent.setup();
    const props = renderView();
    await user.click(screen.getByText('Sol Verifier'));
    expect(props.onSelectProfile).toHaveBeenCalledWith('prof-sol');
  });

  it('creates a profile with an auto slug that stays editable', async () => {
    resetModelCatalog();
    const user = userEvent.setup();
    const onCreateProfile = vi.fn();
    renderView({ onCreateProfile });
    await user.click(screen.getByRole('button', { name: /\+ 에이전트 추가/ }));
    const dialog = screen.getByRole('dialog', { name: '에이전트 추가' });
    await user.type(within(dialog).getByLabelText(/표시 이름/), 'Luna Builder 2');
    const stable = within(dialog).getByLabelText(/고유 이름/);
    expect((stable as HTMLInputElement).value).toBe('luna-builder-2');
    await user.clear(stable);
    await user.type(stable, 'luna-custom');
    await user.type(within(dialog).getByLabelText('선호 모델'), 'luna-max');
    await user.type(within(dialog).getByLabelText('추론 강도'), 'high');
    await user.type(within(dialog).getByLabelText(/기본 역량/), 'build, test ,, lint');
    await user.click(within(dialog).getByRole('button', { name: '에이전트 등록' }));
    expect(onCreateProfile).toHaveBeenCalledWith({
      stableName: 'luna-custom',
      displayName: 'Luna Builder 2',
      preferredModel: 'luna-max',
      preferredReasoning: 'high',
      baseCapabilities: ['build', 'test', 'lint'],
      personaSkillId: null,
    });
    expect(screen.queryByRole('dialog', { name: '에이전트 추가' })).toBeNull();
  });

  it('sends null model and reasoning when left empty, and shows failures in the modal', async () => {
    const user = userEvent.setup();
    const onCreateProfile = vi.fn(() => Promise.reject(new Error('duplicate stable name')));
    renderView({ onCreateProfile });
    await user.click(screen.getByRole('button', { name: /\+ 에이전트 추가/ }));
    const dialog = screen.getByRole('dialog', { name: '에이전트 추가' });
    await user.type(within(dialog).getByLabelText(/표시 이름/), 'Plain');
    await user.click(within(dialog).getByRole('button', { name: '에이전트 등록' }));
    expect(onCreateProfile).toHaveBeenCalledWith({
      stableName: 'plain',
      displayName: 'Plain',
      preferredModel: null,
      preferredReasoning: null,
      baseCapabilities: [],
      personaSkillId: null,
    });
    expect((await within(dialog).findByRole('alert')).textContent).toContain('duplicate stable name');
    expect(screen.getByRole('dialog', { name: '에이전트 추가' })).toBeTruthy();
  });

  it('retires a profile with its revision via 삭제', async () => {
    const user = userEvent.setup();
    const onRetireProfile = vi.fn();
    renderView({ onRetireProfile });
    await user.click(screen.getByRole('button', { name: '삭제 Sol Verifier' }));
    expect(onRetireProfile).toHaveBeenCalledWith('prof-sol', 4);
  });

  it('shows retire failures as an alert', async () => {
    const user = userEvent.setup();
    renderView({ onRetireProfile: vi.fn(() => Promise.reject(new Error('revision conflict'))) });
    await user.click(screen.getByRole('button', { name: '삭제 Sol Verifier' }));
    expect((await screen.findByRole('alert')).textContent).toContain('revision conflict');
  });

  it('displays ExecutionPreference summary for explicit codex/agy preferences and legacy fallbacks with zero emojis', () => {
    const richProfiles: readonly AgentProfileViewItem[] = [
      {
        profileId: 'prof-hydrogen',
        stableName: 'hydrogen-reviewer',
        displayName: 'Hydrogen Reviewer',
        providerFamily: 'unbound',
        preferredModel: 'gemini-4-hydrogen',
        preferredReasoning: 'extra',
        lifecycleState: 'active',
        baseCapabilities: ['read-only'],
        revision: 7,
        executionPreference: {
          cliEngine: 'agy',
          preferredModel: 'gemini-4-hydrogen',
          preferredReasoning: 'xhigh',
          capabilities: ['contract-audit', 'diff-review'],
          rolePromptDigestHex: 'deadbeefcafebabe0011223344556677',
        },
      },
      {
        profileId: 'prof-astra',
        stableName: 'astra-coord',
        displayName: 'Astra Coordinator',
        providerFamily: 'chatgpt',
        preferredModel: 'gpt-6.2-astra',
        preferredReasoning: 'high',
        lifecycleState: 'active',
        baseCapabilities: ['orchestrate', 'dag-settle'],
        revision: 2,
        executionPreference: null,
      },
    ];

    const { container } = render(
      <AgentProfilesView
        profiles={richProfiles}
        selectedProfileId={null}
        isLoading={false}
        gatewayOnline={true}
        errorMessage={null}
        onSelectProfile={vi.fn()}
        onRefreshProfiles={vi.fn()}
      />,
    );

    const agySummary = screen.getByTestId('profile-exec-pref-prof-hydrogen');
    expect(within(agySummary).getByText('CLI: agy')).toBeTruthy();
    expect(within(agySummary).getByText('ExecutionPreference')).toBeTruthy();
    expect(within(agySummary).getByText('gemini-4-hydrogen')).toBeTruthy();
    expect(within(agySummary).getByText('xhigh')).toBeTruthy();
    expect(within(agySummary).getByText('contract-audit')).toBeTruthy();
    expect(within(agySummary).getByText('diff-review')).toBeTruthy();
    expect(within(agySummary).getByText('sha256:deadbeef')).toBeTruthy();
    expect(screen.getByText('r7')).toBeTruthy();

    const codexSummary = screen.getByTestId('profile-exec-pref-prof-astra');
    expect(within(codexSummary).getByText('CLI: codex')).toBeTruthy();
    expect(within(codexSummary).getByText('기본값 대체')).toBeTruthy();
    expect(within(codexSummary).getByText('gpt-6.2-astra')).toBeTruthy();
    expect(within(codexSummary).getByText('high')).toBeTruthy();
    expect(within(codexSummary).getByText('orchestrate')).toBeTruthy();
    expect(within(codexSummary).getByText('dag-settle')).toBeTruthy();
    expect(screen.getByText('r2')).toBeTruthy();

    expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(container.textContent)).toBe(false);
  });

  it('supports multi-select bulk profile deletion and inline Broker owner recovery on authority conflict', async () => {
    const user = userEvent.setup();
    const onRetireProfiles = vi
      .fn<
        (targets: readonly { readonly profileId: string; readonly revision: number }[]) => Promise<void>
      >()
      .mockRejectedValueOnce(
        new Error('The Broker coordination authority rejected the mutation for this owner.'),
      )
      .mockResolvedValue(undefined);
    const onRecoverBrokerOwner = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const onRefreshProfiles = vi.fn();

    const multiProfiles: readonly AgentProfileViewItem[] = [
      {
        profileId: 'prof-1',
        stableName: 'val-1',
        displayName: 'Validator 1',
        providerFamily: 'chatgpt',
        preferredModel: 'gpt-6.2-astra',
        preferredReasoning: 'high',
        lifecycleState: 'active',
        baseCapabilities: ['verification'],
        revision: 1,
      },
      {
        profileId: 'prof-2',
        stableName: 'val-2',
        displayName: 'Validator 2',
        providerFamily: 'chatgpt',
        preferredModel: 'gpt-6.2-astra',
        preferredReasoning: 'high',
        lifecycleState: 'active',
        baseCapabilities: ['verification'],
        revision: 2,
      },
      {
        profileId: 'prof-3',
        stableName: 'val-3',
        displayName: 'Validator 3',
        providerFamily: 'chatgpt',
        preferredModel: 'gpt-6.2-sol',
        preferredReasoning: 'xhigh',
        lifecycleState: 'active',
        baseCapabilities: ['verification'],
        revision: 3,
      },
    ];

    render(
      <AgentProfilesView
        profiles={multiProfiles}
        selectedProfileId="prof-1"
        isLoading={false}
        gatewayOnline={true}
        errorMessage={null}
        onSelectProfile={vi.fn()}
        onRefreshProfiles={onRefreshProfiles}
        onRetireProfiles={onRetireProfiles}
        onRecoverBrokerOwner={onRecoverBrokerOwner}
      />,
    );

    await user.click(screen.getByTestId('toggle-profile-select-mode'));
    expect(screen.getByTestId('profile-bulk-toolbar')).not.toBeNull();

    // Shift+Click range selects prof-1..prof-3
    await user.click(screen.getByTestId('select-profile-prof-1'));
    fireEvent.click(screen.getByTestId('select-profile-prof-3'), { shiftKey: true });
    expect(screen.getByTestId('bulk-delete-profiles-btn').textContent).toBe('선택 삭제 (3)');

    // First attempt hits Broker owner conflict -> inline recovery button appears
    await user.click(screen.getByTestId('bulk-delete-profiles-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('inline-recover-broker-owner-btn')).not.toBeNull();
    });

    await user.click(screen.getByTestId('inline-recover-broker-owner-btn'));
    await waitFor(() => {
      expect(onRecoverBrokerOwner).toHaveBeenCalledTimes(1);
      expect(onRefreshProfiles).toHaveBeenCalledTimes(1);
    });

    // Retry bulk deletion succeeds and exits select mode
    await user.click(screen.getByTestId('bulk-delete-profiles-btn'));
    await waitFor(() => {
      expect(onRetireProfiles).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('profile-bulk-toolbar')).toBeNull();
    });
    expect(onRetireProfiles).toHaveBeenNthCalledWith(2, [
      { profileId: 'prof-1', revision: 1 },
      { profileId: 'prof-2', revision: 2 },
      { profileId: 'prof-3', revision: 3 },
    ]);
  });

  it('selects an active catalog model and its supported reasoning tier when creating a profile', async () => {
    const user = userEvent.setup();
    const onCreateProfile = vi.fn();
    const catalog = getModelCatalogSnapshot();
    const astra = catalog.modelsById.get('gpt-6.2-astra');
    expect(astra).toBeDefined();
    if (astra === undefined) {
      return;
    }

    renderView({ onCreateProfile });
    await user.click(screen.getByRole('button', { name: /\+ 에이전트 추가/ }));
    const dialog = screen.getByRole('dialog', { name: '에이전트 추가' });

    const modelSelect = within(dialog).getByTestId('profile-model-select');
    const reasoningSelect = within(dialog).getByTestId('profile-reasoning-select');
    expect(within(dialog).queryByTestId('profile-model-custom-input')).toBeNull();
    expect(within(modelSelect).getByRole('option', { name: '기본 모델 (자동 할당)' })).toBeTruthy();
    expect(within(modelSelect).getByRole('option', { name: '직접 입력...' })).toBeTruthy();
    expect(
      within(modelSelect).getByRole('option', {
        name: `${astra.displayName} (${astra.id} · Codex)`,
      }),
    ).toBeTruthy();

    await user.type(within(dialog).getByLabelText(/표시 이름/), 'Astra Orchestrator');
    await user.selectOptions(modelSelect, astra.id);

    expect(reasoningSelect instanceof HTMLSelectElement).toBe(true);
    if (reasoningSelect instanceof HTMLSelectElement) {
      expect(reasoningSelect.value).toBe(astra.defaultEffect);
      const optionValues = Array.from(reasoningSelect.options, (option) => option.value);
      expect(optionValues).toEqual(['', ...astra.effects]);
    }

    const chosenEffort =
      astra.effects.find((effort) => effort !== astra.defaultEffect) ?? astra.defaultEffect;
    await user.selectOptions(reasoningSelect, chosenEffort);
    await user.click(within(dialog).getByRole('button', { name: '에이전트 등록' }));

    expect(onCreateProfile).toHaveBeenCalledWith({
      stableName: 'astra-orchestrator',
      displayName: 'Astra Orchestrator',
      preferredModel: astra.id,
      preferredReasoning: chosenEffort,
      baseCapabilities: [],
      personaSkillId: null,
    });
    expect(screen.queryByRole('dialog', { name: '에이전트 추가' })).toBeNull();
  });

  it('reveals custom model input on custom selection and rejects retired models fail-closed', async () => {
    const user = userEvent.setup();
    const onCreateProfile = vi.fn();
    renderView({ onCreateProfile });

    await user.click(screen.getByRole('button', { name: /\+ 에이전트 추가/ }));
    const dialog = screen.getByRole('dialog', { name: '에이전트 추가' });

    await user.type(within(dialog).getByLabelText(/표시 이름/), 'Custom Verifier');
    await user.selectOptions(within(dialog).getByTestId('profile-model-select'), 'custom');

    const customInput = within(dialog).getByTestId('profile-model-custom-input');
    await user.type(customInput, 'gpt-5.6-sol');
    await user.click(within(dialog).getByRole('button', { name: '에이전트 등록' }));

    expect((await within(dialog).findByRole('alert')).textContent).toContain('gpt-5.6-sol');
    expect(onCreateProfile).not.toHaveBeenCalled();

    await user.clear(customInput);
    await user.type(customInput, 'custom-codex-v1');
    await user.selectOptions(within(dialog).getByTestId('profile-reasoning-select'), 'xhigh');
    await user.click(within(dialog).getByRole('button', { name: '에이전트 등록' }));

    expect(onCreateProfile).toHaveBeenCalledWith({
      stableName: 'custom-verifier',
      displayName: 'Custom Verifier',
      preferredModel: 'custom-codex-v1',
      preferredReasoning: 'xhigh',
      baseCapabilities: [],
      personaSkillId: null,
    });
    expect(screen.queryByRole('dialog', { name: '에이전트 추가' })).toBeNull();
  });
});
