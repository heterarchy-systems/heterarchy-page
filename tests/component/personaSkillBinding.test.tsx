import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { decodeNativeOrganizationLedger } from '../../src/renderer/api/nativeOrganizationDecoders';
import { decodeAgentProfile } from '../../src/renderer/api/profileDecoders';
import { AgentProfilesView } from '../../src/renderer/components/center/AgentProfilesView';
import { OrganizationCapacityStrip } from '../../src/renderer/components/center/OrganizationCapacityStrip';
import { OrganizationLeadershipTab } from '../../src/renderer/components/center/OrganizationLeadershipTab';
import { OrganizationTeamMemberList } from '../../src/renderer/components/center/OrganizationTeamMemberList';
import { TeamBuilderForm } from '../../src/renderer/components/center/TeamBuilderForm';
import { TeamMemberAddForm } from '../../src/renderer/components/center/TeamMemberAddForm';
import type { AgentProfileView, WorkspaceSkillView } from '../../src/renderer/components/types/uiModels';
import { expectRecord, WireDecodeError } from '../../src/shared/decode';
import { parseProfileId, parseProfileRevision, parseRequestId } from '../../src/shared/ids';
import {
  MEMBER_A_PARTICIPATION_ID,
  MEMBER_A_PROFILE_ID,
  MEMBER_B_PARTICIPATION_ID,
  MEMBER_B_PROFILE_ID,
  ORCH_PROFILE_ID,
  ORG_ID,
  TEAM_ID,
  capacityWire,
  ledgerWire,
  memberWire,
  organizationTeamWire,
  teamMutationWire,
} from '../fixtures/nativeOrganizationWire';

const INSTALLED_SKILLS: readonly WorkspaceSkillView[] = [
  {
    id: 'persona-risk-underwriter',
    name: 'Risk Underwriter',
    description: 'Independent veto review for tail risk and cost stress.',
    scope: 'global',
    relativePath: 'persona-risk-underwriter/SKILL.md',
  },
  {
    id: 'persona-quant-ceo',
    name: 'Quant CEO',
    description: 'Multi-strategy portfolio governance and stage gates.',
    scope: 'global',
    relativePath: 'persona-quant-ceo/SKILL.md',
  },
  {
    id: 'persona-quant-ceo',
    name: 'Duplicate Quant CEO',
    description: 'Should be deduplicated.',
    scope: 'workspace',
    relativePath: 'dup/SKILL.md',
  },
  {
    id: 'codegraph-operator',
    name: 'CodeGraph Operator',
    description: 'Relationship-aware repository exploration.',
    scope: 'global',
    relativePath: 'codegraph-operator/SKILL.md',
  },
  {
    id: '../invalid-path-skill',
    name: 'Invalid',
    description: 'Must be filtered out fail-closed.',
    scope: 'workspace',
    relativePath: '../invalid/SKILL.md',
  },
];

const PROFILE_WITH_PERSONA: AgentProfileView = {
  profileId: MEMBER_A_PROFILE_ID,
  stableName: 'quant-ceo',
  displayName: 'Quant CEO Agent',
  providerFamily: 'chatgpt',
  preferredModel: 'gpt-6.2-astra',
  preferredReasoning: 'high',
  lifecycleState: 'active',
  baseCapabilities: ['governance'],
  revision: 3,
  personaSkillId: 'persona-quant-ceo',
  executionPreference: {
    cliEngine: 'codex',
    preferredModel: 'gpt-6.2-astra',
    preferredReasoning: 'high',
    capabilities: ['governance'],
    rolePromptDigestHex: null,
  },
};

const PROFILE_WITHOUT_PERSONA: AgentProfileView = {
  profileId: MEMBER_B_PROFILE_ID,
  stableName: 'risk-analyst',
  displayName: 'Risk Analyst',
  providerFamily: 'chatgpt',
  preferredModel: 'gpt-6.2-sol',
  preferredReasoning: 'xhigh',
  lifecycleState: 'active',
  baseCapabilities: [],
  revision: 2,
  personaSkillId: null,
};

afterEach(() => {
  cleanup();
});

describe('personaSkillId binding across Agent Profiles and Organization Teams', () => {
  it('groups dynamically discovered skills, sends personaSkillId on profile create, renders badge, and supports 1-click inline persona update', async () => {
    const user = userEvent.setup();
    const onCreateProfile = vi.fn().mockResolvedValue(undefined);
    const onUpdateProfile = vi.fn().mockResolvedValue(undefined);

    render(
      <AgentProfilesView
        profiles={[PROFILE_WITH_PERSONA, PROFILE_WITHOUT_PERSONA]}
        availableSkills={INSTALLED_SKILLS}
        selectedProfileId={null}
        isLoading={false}
        gatewayOnline={true}
        errorMessage={null}
        onSelectProfile={vi.fn()}
        onRefreshProfiles={vi.fn()}
        onCreateProfile={onCreateProfile}
        onUpdateProfile={onUpdateProfile}
      />,
    );

    const badge = screen.getByTestId(`profile-persona-badge-${MEMBER_A_PROFILE_ID}`);
    expect(badge.textContent).toContain('페르소나:');
    expect(badge.textContent).toContain('persona-quant-ceo');
    expect(screen.queryByTestId(`profile-persona-badge-${MEMBER_B_PROFILE_ID}`)).toBeNull();

    // Create a profile with a dynamically discovered persona-* skill
    await user.click(screen.getByRole('button', { name: /\+ 에이전트 추가/ }));
    const dialog = screen.getByRole('dialog', { name: '에이전트 추가' });
    const personaSelect = within(dialog).getByTestId<HTMLSelectElement>('profile-persona-skill-select');
    const optgroupLabels = Array.from(personaSelect.querySelectorAll('optgroup'), (g) => g.label);
    expect(optgroupLabels).toEqual(['임무 페르소나 스킬 (persona-*)', '기타 설치된 스킬']);
    const optionValues = Array.from(personaSelect.options, (o) => o.value);
    expect(optionValues).toEqual([
      '',
      'persona-quant-ceo',
      'persona-risk-underwriter',
      'codegraph-operator',
    ]);

    await user.type(within(dialog).getByLabelText(/표시 이름/), 'Risk Reviewer');
    await user.selectOptions(personaSelect, 'persona-risk-underwriter');
    await user.click(within(dialog).getByRole('button', { name: '에이전트 등록' }));

    expect(onCreateProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        stableName: 'risk-reviewer',
        displayName: 'Risk Reviewer',
        personaSkillId: 'persona-risk-underwriter',
      }),
    );

    // Inline 1-click persona update preserves executionPreference and expectedRevision
    await user.click(screen.getByTestId(`edit-profile-persona-${MEMBER_A_PROFILE_ID}`));
    const editSelect = screen.getByTestId(`profile-persona-edit-select-${MEMBER_A_PROFILE_ID}`);
    await user.selectOptions(editSelect, 'persona-risk-underwriter');
    await user.click(screen.getByTestId(`save-profile-persona-${MEMBER_A_PROFILE_ID}`));

    expect(onUpdateProfile).toHaveBeenCalledWith(MEMBER_A_PROFILE_ID, {
      expectedRevision: parseProfileRevision(3),
      displayName: 'Quant CEO Agent',
      preferredModel: 'gpt-6.2-astra',
      preferredReasoning: 'high',
      baseCapabilities: ['governance'],
      executionPreference: PROFILE_WITH_PERSONA.executionPreference,
      personaSkillId: 'persona-risk-underwriter',
    });
  });

  it('provides custom fallback skill-ID input when availableSkills is empty and rejects invalid IDs fail-closed', async () => {
    const user = userEvent.setup();
    const onCreateProfile = vi.fn().mockResolvedValue(undefined);

    render(
      <AgentProfilesView
        profiles={[]}
        availableSkills={[]}
        selectedProfileId={null}
        isLoading={false}
        gatewayOnline={true}
        errorMessage={null}
        onSelectProfile={vi.fn()}
        onRefreshProfiles={vi.fn()}
        onCreateProfile={onCreateProfile}
      />,
    );

    await user.click(screen.getByRole('button', { name: /\+ 에이전트 추가/ }));
    const dialog = screen.getByRole('dialog', { name: '에이전트 추가' });
    await user.type(within(dialog).getByLabelText(/표시 이름/), 'Custom Persona Agent');
    await user.selectOptions(
      within(dialog).getByTestId('profile-persona-skill-select'),
      '__custom_persona_skill__',
    );
    const customInput = within(dialog).getByTestId('profile-persona-skill-custom-input');
    await user.type(customInput, '../Invalid_Upper');
    await user.click(within(dialog).getByRole('button', { name: '에이전트 등록' }));

    expect((await within(dialog).findByRole('alert')).textContent).toContain('소문자');
    expect(onCreateProfile).not.toHaveBeenCalled();

    await user.clear(customInput);
    await user.type(customInput, 'persona-macro-economist');
    await user.click(within(dialog).getByRole('button', { name: '에이전트 등록' }));

    expect(onCreateProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        stableName: 'custom-persona-agent',
        personaSkillId: 'persona-macro-economist',
      }),
    );
  });

  it('supports profile-default inheritance and per-member persona override in TeamBuilderForm and TeamMemberAddForm, and renders badges in OrganizationTeamMemberList', async () => {
    const user = userEvent.setup();
    const onSubmitTeam = vi.fn().mockResolvedValue(undefined);
    const ledger = decodeNativeOrganizationLedger(
      ledgerWire({ capacity: capacityWire({ teamsUsed: 0, agentsUsed: 1 }), teams: [] }),
      ORG_ID,
    );
    const allProfiles: readonly AgentProfileView[] = [
      { ...PROFILE_WITHOUT_PERSONA, profileId: ORCH_PROFILE_ID, displayName: 'Astra' },
      PROFILE_WITH_PERSONA,
      PROFILE_WITHOUT_PERSONA,
    ];

    render(
      <TeamBuilderForm
        ledger={ledger}
        profiles={allProfiles}
        availableSkills={INSTALLED_SKILLS}
        onSubmit={onSubmitTeam}
        onCancel={vi.fn()}
      />,
    );

    const form = screen.getByRole('form', { name: '팀 꾸리기' });
    await user.type(within(form).getByLabelText('팀 이름'), 'Quant Research Team');
    await user.type(within(form).getByLabelText('목적'), 'Design and vet strategies');
    await user.click(within(form).getByRole('checkbox', { name: 'Quant CEO Agent을(를) 팀에 추가' }));
    await user.click(within(form).getByRole('checkbox', { name: 'Risk Analyst을(를) 팀에 추가' }));

    const memberASelect = within(form).getByTestId<HTMLSelectElement>(
      `team-member-persona-${MEMBER_A_PROFILE_ID}`,
    );
    const memberBSelect = within(form).getByTestId<HTMLSelectElement>(
      `team-member-persona-${MEMBER_B_PROFILE_ID}`,
    );
    expect(memberASelect.options[0]?.textContent).toBe('프로필 기본값 (persona-quant-ceo)');
    expect(memberBSelect.options[0]?.textContent).toBe('(페르소나 미지정)');

    // Member A inherits profile default (null); Member B gets explicit override
    await user.selectOptions(memberBSelect, 'persona-risk-underwriter');
    await user.click(within(form).getByRole('button', { name: '팀 꾸리기' }));

    expect(onSubmitTeam).toHaveBeenCalledWith({
      name: 'Quant Research Team',
      purpose: 'Design and vet strategies',
      maxMembers: 8,
      members: [
        { profileId: MEMBER_A_PROFILE_ID, role: null, personaSkillId: null },
        {
          profileId: MEMBER_B_PROFILE_ID,
          role: null,
          personaSkillId: 'persona-risk-underwriter',
        },
      ],
    });

    // TeamMemberAddForm forwards per-member personaSkillId override
    const onAddMember = vi.fn();
    render(
      <TeamMemberAddForm
        teamId={TEAM_ID}
        candidates={[PROFILE_WITH_PERSONA, PROFILE_WITHOUT_PERSONA]}
        availableSkills={INSTALLED_SKILLS}
        busy={false}
        onSubmit={onAddMember}
        onCancel={vi.fn()}
      />,
    );
    const addForm = screen.getByTestId(`org-team-add-member-${TEAM_ID}`);
    await user.selectOptions(within(addForm).getByLabelText('에이전트'), MEMBER_B_PROFILE_ID);
    await user.selectOptions(
      within(addForm).getByTestId(`org-add-member-persona-${TEAM_ID}`),
      'persona-risk-underwriter',
    );
    await user.click(within(addForm).getByRole('button', { name: '구성원 추가' }));
    expect(onAddMember).toHaveBeenCalledWith({
      profileId: MEMBER_B_PROFILE_ID,
      role: null,
      personaSkillId: 'persona-risk-underwriter',
    });

    // OrganizationTeamMemberList renders explicit override or falls back to bound profile persona
    const decodedLedger = decodeNativeOrganizationLedger(
      ledgerWire({
        teams: [
          organizationTeamWire({
            entry: {
              members: [
                memberWire(MEMBER_A_PROFILE_ID, MEMBER_A_PARTICIPATION_ID, 'Quant CEO Agent', 'Lead'),
                {
                  ...memberWire(MEMBER_B_PROFILE_ID, MEMBER_B_PARTICIPATION_ID, 'Risk Analyst', 'Veto'),
                  personaSkillId: 'persona-risk-underwriter',
                },
              ],
            },
          }),
        ],
      }),
      ORG_ID,
    );
    const teamEntry = decodedLedger.teams[0];
    expect(teamEntry).toBeDefined();
    if (teamEntry === undefined) return;

    render(
      <OrganizationTeamMemberList
        entry={teamEntry}
        profiles={allProfiles}
        editable={false}
        busy={false}
        onRemove={vi.fn()}
      />,
    );
    expect(screen.getByTestId(`org-team-member-persona-${MEMBER_A_PARTICIPATION_ID}`).textContent).toBe(
      'persona-quant-ceo',
    );
    expect(screen.getByTestId(`org-team-member-persona-${MEMBER_B_PARTICIPATION_ID}`).textContent).toBe(
      'persona-risk-underwriter',
    );
  });

  it('serializes personaSkillId on GatewayClient profile and team wire calls and decodes absent/invalid values safely', async () => {
    const seen: { method: string; path: string; body: Record<string, unknown> }[] = [];
    const baseProfileWire = {
      profileId: MEMBER_A_PROFILE_ID,
      requestId: '8c8c8c8c-8c8c-4c8c-8c8c-8c8c8c8c8c8c',
      stableName: 'quant-ceo',
      displayName: 'Quant CEO Agent',
      providerFamily: 'chatgpt',
      preferredModel: 'gpt-6.2-astra',
      preferredReasoning: 'high',
      baseCapabilities: [],
      lifecycleState: 'active',
      creationOrigin: 'user_manual',
      createdAtMs: 1_000,
      updatedAtMs: 2_000,
      lastUsedAtMs: null,
      revision: 4,
      executionPreference: null,
      personaSkillId: 'persona-quant-ceo',
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      getAuth: () => ({ orchestrationToken: 'orch-token' }),
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        const body = typeof init?.body === 'string' ? expectRecord(JSON.parse(init.body), 'body') : {};
        seen.push({ method: init?.method ?? 'GET', path, body });
        if (path.endsWith('/configuration')) {
          return Promise.resolve(new Response(JSON.stringify({ profile: baseProfileWire }), { status: 200 }));
        }
        return Promise.resolve(new Response(JSON.stringify(teamMutationWire()), { status: 200 }));
      },
    });

    const updated = await client.updateAgentProfile(parseProfileId(MEMBER_A_PROFILE_ID), {
      expectedRevision: parseProfileRevision(3),
      displayName: 'Quant CEO Agent',
      preferredModel: 'gpt-6.2-astra',
      preferredReasoning: 'high',
      baseCapabilities: [],
      personaSkillId: 'persona-quant-ceo',
    });
    expect(updated.profile.personaSkillId).toBe('persona-quant-ceo');
    expect(seen[0]?.method).toBe('PUT');
    expect(seen[0]?.path).toBe(`/orchestrations/profiles/${MEMBER_A_PROFILE_ID}/configuration`);
    expect(seen[0]?.body).toMatchObject({
      expectedRevision: 3,
      personaSkillId: 'persona-quant-ceo',
    });

    const requestId = parseRequestId('8c8c8c8c-8c8c-4c8c-8c8c-8c8c8c8c8c8c');
    await client.createNativeTeam(ORG_ID, {
      requestId,
      teamId: TEAM_ID,
      name: 'Research Team',
      purpose: 'Alpha research',
      maxMembers: 4,
      members: [
        { profileId: MEMBER_A_PROFILE_ID, role: 'Lead', personaSkillId: 'persona-quant-ceo' },
        { profileId: MEMBER_B_PROFILE_ID, role: null },
      ],
    });
    expect(seen[1]?.body.members).toEqual([
      { profileId: MEMBER_A_PROFILE_ID, role: 'Lead', personaSkillId: 'persona-quant-ceo' },
      { profileId: MEMBER_B_PROFILE_ID, role: null, personaSkillId: null },
    ]);

    await client.mutateNativeTeam(ORG_ID, TEAM_ID, 'members/add', {
      requestId,
      expectedTeamRevision: 3,
      profileId: MEMBER_B_PROFILE_ID,
      role: 'Risk',
      personaSkillId: 'persona-risk-underwriter',
    });
    expect(seen[2]?.body).toMatchObject({
      profileId: MEMBER_B_PROFILE_ID,
      role: 'Risk',
      personaSkillId: 'persona-risk-underwriter',
    });

    // Legacy wire without personaSkillId defaults to null; invalid non-string fails closed
    const withoutPersona = Object.fromEntries(
      Object.entries(baseProfileWire).filter(([k]) => k !== 'personaSkillId'),
    );
    expect(decodeAgentProfile(withoutPersona, 'test.profile').personaSkillId).toBeNull();
    expect(() =>
      decodeAgentProfile({ ...baseProfileWire, personaSkillId: 42 }, 'test.profile'),
    ).toThrow(WireDecodeError);
  });

  it('switches model, reasoning, and executionPreference.cliEngine inline on both AgentProfilesView and Organization Orchestrator views', async () => {
    const user = userEvent.setup();
    const onUpdateProfile = vi.fn().mockResolvedValue(undefined);
    const orchProfile: AgentProfileView = {
      ...PROFILE_WITH_PERSONA,
      profileId: ORCH_PROFILE_ID,
      displayName: 'Team-Orchestrator',
      preferredModel: 'claude-fable-5-2',
      preferredReasoning: 'high',
      executionPreference: {
        cliEngine: 'claude',
        preferredModel: 'claude-fable-5-2',
        preferredReasoning: 'high',
        capabilities: ['orchestration', 'gate-enforcement'],
        rolePromptDigestHex: null,
      },
    };
    const ledger = decodeNativeOrganizationLedger(
      ledgerWire({ capacity: capacityWire({ teamsUsed: 0, agentsUsed: 1 }), teams: [] }),
      ORG_ID,
    );

    render(
      <div>
        <AgentProfilesView
          profiles={[orchProfile]}
          availableSkills={INSTALLED_SKILLS}
          selectedProfileId={null}
          isLoading={false}
          gatewayOnline={true}
          errorMessage={null}
          onSelectProfile={vi.fn()}
          onRefreshProfiles={vi.fn()}
          onUpdateProfile={onUpdateProfile}
        />
        <OrganizationCapacityStrip
          ledger={ledger}
          profiles={[orchProfile]}
          onUpdateProfile={onUpdateProfile}
        />
        <OrganizationLeadershipTab
          ledger={ledger}
          profiles={[orchProfile]}
          onUpdateProfile={onUpdateProfile}
        />
      </div>,
    );

    // 1. Update via Organization Capacity Strip (available across every Organization tab)
    await user.click(screen.getByTestId('org-strip-orchestrator-model-edit-btn'));
    await user.selectOptions(
      screen.getByTestId('org-strip-orchestrator-model-select'),
      'gemini-4-neon',
    );
    await user.selectOptions(
      screen.getByTestId('org-strip-orchestrator-model-reasoning'),
      'high',
    );
    await user.click(screen.getByTestId('org-strip-orchestrator-model-save'));

    expect(onUpdateProfile).toHaveBeenCalledWith(ORCH_PROFILE_ID, {
      expectedRevision: parseProfileRevision(3),
      displayName: 'Team-Orchestrator',
      preferredModel: 'gemini-4-neon',
      preferredReasoning: 'high',
      baseCapabilities: ['governance'],
      executionPreference: {
        cliEngine: 'agy',
        preferredModel: 'gemini-4-neon',
        preferredReasoning: 'high',
        capabilities: ['orchestration', 'gate-enforcement'],
        rolePromptDigestHex: null,
      },
      personaSkillId: 'persona-quant-ceo',
    });

    // 2. Update via AgentProfilesView card inline editor
    onUpdateProfile.mockClear();
    await user.click(screen.getByTestId(`edit-profile-persona-${ORCH_PROFILE_ID}`));
    await user.selectOptions(
      screen.getByTestId(`profile-model-edit-select-${ORCH_PROFILE_ID}`),
      'claude-opus-5-5',
    );
    await user.click(screen.getByTestId(`save-profile-persona-${ORCH_PROFILE_ID}`));

    expect(onUpdateProfile).toHaveBeenCalledWith(ORCH_PROFILE_ID, {
      expectedRevision: parseProfileRevision(3),
      displayName: 'Team-Orchestrator',
      preferredModel: 'claude-opus-5-5',
      preferredReasoning: 'high',
      baseCapabilities: ['governance'],
      executionPreference: {
        cliEngine: 'claude',
        preferredModel: 'claude-opus-5-5',
        preferredReasoning: 'high',
        capabilities: ['orchestration', 'gate-enforcement'],
        rolePromptDigestHex: null,
      },
      personaSkillId: 'persona-quant-ceo',
    });
  });
});
