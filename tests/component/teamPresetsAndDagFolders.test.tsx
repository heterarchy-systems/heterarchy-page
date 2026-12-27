import { idleTeamsProjection } from '../helpers/organizationProjection';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseWorkspaceId,
} from '../../src/shared/ids';
import { WireDecodeError } from '../../src/shared/decode';
import type { NativeOrganizationLedger } from '../../src/renderer/api/nativeOrganizationTypes';
import {
  decodeApplyTeamPresetResponse,
  deriveTeamPresetId,
} from '../../src/renderer/api/teamPresetClient';
import type { ApplyTeamPresetResponse, TeamPresetItem } from '../../src/renderer/api/teamPresetTypes';
import { TeamPresetsSection } from '../../src/renderer/components/center/TeamPresetsSection';
import { GatewayHttpError } from '../../src/renderer/api/gatewayErrors';
import { useTeamPresetsController } from '../../src/renderer/hooks/useTeamPresetsController';
import { OrganizationTeamsTab } from '../../src/renderer/components/center/OrganizationTeamsTab';

const WORKSPACE_UUID = '6193e0c8-dbe4-4f8f-bccc-dd54435783c5';
const ACTIVE_ORG_ID = '11111111-1111-4111-8111-111111111111';
const ACTIVE_TEAM_ID = 'team-geo-macro';

function makeLedger(params: {
  readonly orgId: string;
  readonly orgName: string;
  readonly state: 'ACTIVE' | 'ARCHIVED';
  readonly teamId: string;
  readonly teamName: string;
  readonly teamsUsed?: number;
  readonly teamsLimit?: number;
  readonly teamCount?: number;
}): NativeOrganizationLedger {
  const count = params.teamCount ?? 1;
  return {
    organization: {
      organizationId: params.orgId,
      displayName: params.orgName,
      purpose: 'Quant research & risk',
      state: params.state,
      revision: 1,
      orchestrator: {
        profileId: '33333333-3333-4333-8333-333333333333',
        participationId: '44444444-4444-4444-8444-444444444444',
        displayName: 'Team-Orchestrator',
      },
      workspaceId: WORKSPACE_UUID,
      createdAtMs: 1_000,
      updatedAtMs: 2_000,
    },
    capacity: {
      teamsUsed: params.teamsUsed ?? count,
      teamsLimit: params.teamsLimit ?? 4,
      agentsUsed: 4,
      agentsLimit: 20,
      teamMembersLimit: 8,
    },
    teams: Array.from({ length: count }, (_, idx) => ({
      organizationId: params.orgId,
      maxMembers: 8,
      leadership: {
        state: 'LEADERLESS',
        leaderParticipationId: null,
        leaderProfileId: null,
        selectedAtMs: null,
        basis: 'CREATED',
        revision: 1,
        updatedAtMs: 2_000,
      },
      team: {
        teamId: idx === 0 ? params.teamId : `${params.teamId}-${String(idx)}`,
        workspaceId: parseWorkspaceId(WORKSPACE_UUID),
        name: idx === 0 ? params.teamName : `${params.teamName} ${String(idx)}`,
        purpose: 'Charter',
        state: 'active',
        revision: 1,
        createdBy: {
          key: 'owner',
          displayName: 'Owner',
          participationId: null,
          profileId: null,
          participantId: null,
          sessionId: null,
        },
        createdAtMs: 1_000,
        updatedAtMs: 2_000,
        formedAtMs: 1_000,
      },
      members: [],
    })),
  };
}

const SAMPLE_PRESET: TeamPresetItem = {
  presetId: 'quant-geo-macro-3',
  displayName: '정세·매크로 리서치팀',
  description: '국제 정세 충격과 거시 유동성 레짐을 정량 시나리오로 변환',
  updatedAtMs: 5_000,
  members: [
    {
      displayName: '국제 정세 분석가',
      roleLabel: '국제 정세·지정학',
      cliEngine: 'claude',
      modelId: 'claude-haiku-5-5',
      reasoningEffort: 'low',
      personaSkillId: 'persona-geopolitics-analyst',
      baseCapabilities: ['geopolitics'],
    },
    {
      displayName: '거시경제 전략가',
      roleLabel: '거시경제·유동성',
      cliEngine: 'agy',
      modelId: 'gemini-4-neon',
      reasoningEffort: 'high',
      personaSkillId: 'persona-macro-economist',
      baseCapabilities: ['macro'],
    },
    {
      displayName: '알파 전략 설계자',
      roleLabel: '전략 설계',
      cliEngine: 'claude',
      modelId: 'claude-opus-5-5',
      reasoningEffort: 'high',
      personaSkillId: 'persona-strategy-architect',
      baseCapabilities: ['strategy'],
    },
  ],
};

describe('Team Presets contract boundaries & authority invariants', () => {
  afterEach(() => {
    cleanup();
  });

  it('derives non-empty valid preset slugs from pure Korean team names and fails closed on wire org mismatch', () => {
    const koreanSlug = deriveTeamPresetId('정세·매크로 리서치팀');
    expect(koreanSlug).toMatch(/^[a-z0-9][a-z0-9_-]{0,79}$/);

    expect(() =>
      decodeApplyTeamPresetResponse(
        {
          preset: {
            preset_id: 'quant-geo-macro-3',
            display_name: '정세·매크로 리서치팀',
            description: '',
            updated_at_ms: 1,
            members: [
              {
                display_name: 'A',
                role_label: 'R1',
                cli_engine: 'invalid-engine',
                model_id: 'claude-haiku-5-5',
                reasoning_effort: 'low',
                persona_skill_id: null,
                base_capabilities: [],
              },
            ],
          },
          team_mutation: { team: { team: { teamId: 't-1' } } },
          reused_profile_ids: [],
          created_profile_ids: [],
        },
        ACTIVE_ORG_ID,
      ),
    ).toThrow(WireDecodeError);
  });

  it('folds presets to one line, and a search keeps only the presets with a matching seat and opens them', () => {
    const riskPreset: TeamPresetItem = {
      ...SAMPLE_PRESET,
      presetId: 'risk-control-1',
      displayName: '리스크 관리팀',
      members: [
        {
          displayName: '전략 심사역',
          roleLabel: '거부권',
          cliEngine: 'claude',
          modelId: 'claude-fable-5-2',
          reasoningEffort: 'high',
          personaSkillId: 'persona-risk-underwriter',
          baseCapabilities: [],
        },
      ],
    };
    const bindings = {
      presets: [SAMPLE_PRESET, riskPreset],
      onUpsertPreset: vi.fn(),
      onDeletePreset: vi.fn(),
    };
    const { rerender } = render(<TeamPresetsSection profiles={[]} bindings={bindings} />);
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByText('persona-risk-underwriter')).toBeNull();

    rerender(<TeamPresetsSection profiles={[]} bindings={bindings} searchText="underwriter" />);
    expect(screen.queryByTestId(`team-preset-card-${SAMPLE_PRESET.presetId}`)).toBeNull();
    expect(screen.getByText('persona-risk-underwriter')).toBeTruthy();
  });

  it('blocks preset deployment when organization team capacity is full and executes deployment when capacity allows', async () => {
    const user = userEvent.setup();
    const cappedLedger = makeLedger({
      orgId: ACTIVE_ORG_ID,
      orgName: 'sky-quant-firm',
      state: 'ACTIVE',
      teamId: ACTIVE_TEAM_ID,
      teamName: '정세·매크로 리서치팀',
      teamCount: 4,
      teamsUsed: 4,
      teamsLimit: 4,
    });
    const onApply = vi.fn<(_: string) => Promise<ApplyTeamPresetResponse>>();

    const { rerender } = render(
      <TeamPresetsSection
        profiles={[]}
        bindings={{
          presets: [SAMPLE_PRESET],
          activeLedger: cappedLedger,
          onUpsertPreset: vi.fn(),
          onDeletePreset: vi.fn(),
          onApplyPreset: onApply,
        }}
      />,
    );

    const cappedBtn = screen.getByTestId<HTMLButtonElement>('team-preset-deploy-quant-geo-macro-3');
    expect(cappedBtn.disabled).toBe(true);

    const openLedger = makeLedger({
      orgId: ACTIVE_ORG_ID,
      orgName: 'sky-quant-firm',
      state: 'ACTIVE',
      teamId: ACTIVE_TEAM_ID,
      teamName: '정세·매크로 리서치팀',
      teamCount: 1,
      teamsUsed: 1,
      teamsLimit: 4,
    });
    const firstTeam = openLedger.teams[0];
    if (firstTeam === undefined) throw new Error('expected team fixture');
    onApply.mockResolvedValueOnce({
      preset: SAMPLE_PRESET,
      teamMutation: {
        team: firstTeam,
        capacity: openLedger.capacity,
        replayed: false,
      },
      reusedProfileIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
      createdProfileIds: [
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      ],
    });

    rerender(
      <TeamPresetsSection
        profiles={[]}
        bindings={{
          presets: [SAMPLE_PRESET],
          activeLedger: openLedger,
          onUpsertPreset: vi.fn(),
          onDeletePreset: vi.fn(),
          onApplyPreset: onApply,
        }}
      />,
    );

    const activeBtn = screen.getByTestId<HTMLButtonElement>('team-preset-deploy-quant-geo-macro-3');
    expect(activeBtn.disabled).toBe(false);
    await user.click(activeBtn);
    expect(onApply).toHaveBeenCalledWith('quant-geo-macro-3');
    expect(await screen.findByRole('status')).toBeTruthy();
  });

  it('shows a failed preset fetch beside the presets already loaded and clears it on the next success', async () => {
    const client = {
      fetchTeamPresets: vi.fn(() => Promise.resolve({ presets: [SAMPLE_PRESET] })),
      upsertTeamPreset: vi.fn(() => Promise.reject(new Error('unused'))),
      deleteTeamPreset: vi.fn(() => Promise.reject(new Error('unused'))),
      applyTeamPreset: vi.fn(() => Promise.reject(new Error('unused'))),
    };
    function Harness(): ReactElement {
      const controller = useTeamPresetsController({ client, centerView: 'profiles', gatewayHealth: 'online' });
      return (
        <>
          <button type="button" onClick={() => { void controller.refresh(); }}>reload</button>
          <TeamPresetsSection bindings={controller.viewBindings} profiles={[]} />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);
    const cardId = `team-preset-card-${SAMPLE_PRESET.presetId}`;
    expect(await screen.findByTestId(cardId)).toBeTruthy();

    client.fetchTeamPresets.mockRejectedValueOnce(new GatewayHttpError(503, 'DB_DOWN', 'preset store is down'));
    await user.click(screen.getByRole('button', { name: 'reload' }));
    expect((await screen.findByRole('alert')).textContent).toBe('preset store is down');
    expect(screen.getByTestId(cardId)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'reload' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });
});

describe('DAG Runs collapsible Organization/Team folder isolation', () => {
  afterEach(() => {
    cleanup();
  });

  it('opens DeleteTeamDialog from tree trash button, displays TEAM_BUSY rejection, and invokes deleteTeam on confirm', async () => {
    const user = userEvent.setup();
    const ledger = makeLedger({
      orgId: ACTIVE_ORG_ID,
      orgName: 'sky-quant-firm',
      state: 'ACTIVE',
      teamId: ACTIVE_TEAM_ID,
      teamName: '정세·매크로 리서치팀',
    });
    const deleteTeam = vi
      .fn<(teamId: string, expectedRev: number) => Promise<void>>()
      .mockRejectedValueOnce(new GatewayHttpError(409, 'TEAM_BUSY', 'Team busy'))
      .mockResolvedValueOnce(undefined);

    render(
      <OrganizationTeamsTab
        ledger={ledger}
        profiles={[]}
        {...idleTeamsProjection(ledger, [])}
        readOnly={false}
        onOpenBuilder={vi.fn()}
        actions={{
          addMember: vi.fn(),
          removeMember: vi.fn(),
          retireTeam: vi.fn(),
          deleteTeam,
          launchTeamDag: vi.fn(),
        }}
      />,
    );

    await user.click(screen.getByTestId(`org-tree-delete-team-${ACTIVE_TEAM_ID}`));
    expect(screen.getByRole('alertdialog')).toBeTruthy();

    await user.click(screen.getByTestId('org-confirm-delete-team'));
    expect(deleteTeam).toHaveBeenCalledWith(ACTIVE_TEAM_ID, 1);
    expect(await screen.findByRole('alert')).toBeTruthy();

    await user.click(screen.getByTestId('org-confirm-delete-team'));
    expect(deleteTeam).toHaveBeenCalledTimes(2);
  });
});
