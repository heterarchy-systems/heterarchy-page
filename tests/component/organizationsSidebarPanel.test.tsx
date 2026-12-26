import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  NativeOrganization,
  NativeOrganizationLedger,
  WorkspaceOrganizationEntry,
} from '../../src/renderer/api/nativeOrganizationTypes';
import { applyOrganizationPreset } from '../../src/renderer/api/organizationPresetClient';
import { useNativeOrganizations } from '../../src/renderer/components/center/useNativeOrganizations';
import { formatOrganizationSidebarLabel } from '../../src/renderer/components/sidebar/organizationSidebarLabel';
import { OrganizationsSidebarPanel } from '../../src/renderer/components/sidebar/OrganizationsSidebarPanel';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import { buildCeoRoomScopeKey, defaultCeoRoomStore } from '../../src/renderer/stores/ceoRoomStore';
import { parseProfileId, parseWorkspaceId } from '../../src/shared/ids';
import '../../src/renderer/i18n';

const PROJECT_ID = '00000000-0000-4000-8000-000000000001';
const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const ORG_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORG_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ORG_C_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PART_A_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const PART_B_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
const CEO_A_PROFILE = parseProfileId('22222222-2222-4222-8222-222222222222');
const CEO_B_PROFILE = parseProfileId('33333333-3333-4333-8333-333333333333');

function makeOrgEntry(params: {
  readonly id: string;
  readonly participationId: string;
  readonly name: string;
  readonly latestWorkTitle: string;
  readonly profileId: string;
  readonly modelId: string | null;
  readonly reasoningEffort: string | null;
  readonly hasActiveWork: boolean;
  readonly activeTeamCount: number;
  readonly totalMemberCount: number;
}): WorkspaceOrganizationEntry {
  return {
    organization: {
      organizationId: params.id,
      displayName: params.name,
      purpose: `${params.name} purpose`,
      state: 'ACTIVE',
      revision: 1,
      orchestrator: {
        profileId: params.profileId,
        participationId: params.participationId,
        displayName: 'CEO',
        cliEngine: 'agy',
        modelId: params.modelId,
        reasoningEffort: params.reasoningEffort,
      },
      createdAtMs: 1_000,
      updatedAtMs: 2_000,
      workspaceId: WORKSPACE_ID,
    },
    activity: {
      runningRuns: params.hasActiveWork ? 1 : 0,
      openMissions: 0,
      openGovernance: 0,
      dispatchedTurns: params.hasActiveWork ? 3 : 0,
    },
    latestWorkTitle: params.latestWorkTitle,
    hasActiveWork: params.hasActiveWork,
    activeTeamCount: params.activeTeamCount,
    totalMemberCount: params.totalMemberCount,
  };
}

function makeLedger(org: NativeOrganization): NativeOrganizationLedger {
  return {
    organization: org,
    capacity: {
      teamsUsed: 1,
      teamsLimit: 8,
      agentsUsed: 2,
      agentsLimit: 16,
      teamMembersLimit: 8,
    },
    teams: [],
  };
}

function makeFallbackProfile(): AgentProfileView {
  return {
    profileId: CEO_B_PROFILE,
    stableName: 'opus-lead',
    displayName: 'Opus Lead',
    providerFamily: 'anthropic',
    cliEngine: 'claude',
    preferredModel: 'claude-opus-5.5',
    preferredReasoning: 'medium',
    lifecycleState: 'ACTIVE',
    baseCapabilities: [],
    revision: 1,
    personaSkillId: null,
  };
}

function makeDragTransfer(): {
  readonly store: Map<string, string>;
  readonly transfer: {
    readonly types: string[];
    effectAllowed: string;
    dropEffect: string;
    readonly setData: (type: string, value: string) => void;
    readonly getData: (type: string) => string;
  };
} {
  const store = new Map<string, string>();
  const types: string[] = [];
  return {
    store,
    transfer: {
      types,
      effectAllowed: 'none',
      dropEffect: 'none',
      setData: (type: string, value: string) => {
        store.set(type, value);
        if (!types.includes(type)) types.push(type);
      },
      getData: (type: string) => store.get(type) ?? '',
    },
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  defaultCeoRoomStore.evictOrganization(ORG_A_ID);
  defaultCeoRoomStore.evictOrganization(ORG_B_ID);
  defaultCeoRoomStore.evictOrganization(ORG_C_ID);
});

describe('OrganizationsSidebarPanel & multi-organization lifecycle', () => {
  it('formats Model(Effect) - 작업 이름, supports item_kind=organization folders & DnD, switches/creates orgs, and preserves profiles on hard-delete', async () => {
    const user = userEvent.setup();
    const orgA = makeOrgEntry({
      id: ORG_A_ID,
      participationId: PART_A_ID,
      name: 'Alpha Quant',
      latestWorkTitle: '매크로 리서치 실행',
      profileId: CEO_A_PROFILE,
      modelId: 'gemini-4-neon',
      reasoningEffort: 'high',
      hasActiveWork: true,
      activeTeamCount: 2,
      totalMemberCount: 6,
    });
    const orgB = makeOrgEntry({
      id: ORG_B_ID,
      participationId: PART_B_ID,
      name: 'Beta Risk',
      latestWorkTitle: '리스크 거버넌스 점검',
      profileId: CEO_B_PROFILE,
      modelId: null,
      reasoningEffort: null,
      hasActiveWork: false,
      activeTeamCount: 1,
      totalMemberCount: 3,
    });
    const profiles = [makeFallbackProfile()];

    expect(formatOrganizationSidebarLabel(orgA, profiles)).toBe('Neon(high) - 매크로 리서치 실행');
    expect(formatOrganizationSidebarLabel(orgB, profiles)).toBe('Opus 5.5(medium) - 리스크 거버넌스 점검');

    const calls: Array<{ readonly method: string; readonly path: string; readonly query: string; readonly body: unknown }> = [];
    const assignments = new Map<string, string>([[ORG_A_ID, 'fld-org-1']]);
    const folders = [
      {
        folder_id: 'fld-org-1',
        item_kind: 'organization',
        workspace_id: WORKSPACE_ID,
        name: '핵심 전략',
        item_count: assignments.size,
      },
    ];
    const folderSnapshotPayload = () => ({
      item_kind: 'organization',
      folders: folders.map((f) => ({
        ...f,
        item_count: Array.from(assignments.values()).filter((id) => id === f.folder_id).length,
      })),
      assignments: Array.from(assignments.entries()).map(([item_id, folder_id]) => ({
        item_id,
        folder_id,
      })),
    });
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
      const url = new URL(input);
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      calls.push({ method: init?.method ?? 'GET', path: url.pathname, query: url.search, body });
      if (url.pathname === '/diagnostics/console/item-folders' && (init?.method ?? 'GET') === 'GET') {
        return Promise.resolve(new Response(JSON.stringify(folderSnapshotPayload()), { status: 200 }));
      }
      if (url.pathname === '/diagnostics/console/item-folders' && init?.method === 'POST') {
        const rec = typeof body === 'object' && body !== null ? body : {};
        const created = {
          folder_id: 'fld-org-2',
          item_kind: 'organization',
          workspace_id: WORKSPACE_ID,
          name: 'name' in rec && typeof rec.name === 'string' ? rec.name : '새 폴더',
          item_count: 0,
        };
        folders.push(created);
        return Promise.resolve(new Response(JSON.stringify(created), { status: 200 }));
      }
      if (url.pathname === '/diagnostics/console/item-folders/move' && init?.method === 'POST') {
        const rec = typeof body === 'object' && body !== null ? body : {};
        const itemIds = 'item_ids' in rec && Array.isArray(rec.item_ids) ? rec.item_ids : [];
        const folderId = 'folder_id' in rec && typeof rec.folder_id === 'string' ? rec.folder_id : null;
        for (const id of itemIds) {
          if (typeof id !== 'string') continue;
          if (folderId === null) assignments.delete(id);
          else assignments.set(id, folderId);
        }
        return Promise.resolve(new Response(JSON.stringify(folderSnapshotPayload()), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    });

    const onSelectOrganization = vi.fn();
    const onNewOrganization = vi.fn();
    const onDeleteOrganization = vi.fn(() => Promise.resolve());

    render(
      <OrganizationsSidebarPanel
        organizations={[orgA, orgB]}
        profiles={profiles}
        selectedOrganizationId={ORG_A_ID}
        workspaceId={WORKSPACE_ID}
        gatewayUrl="https://gw.test"
        normalizedQuery=""
        onSelectOrganization={onSelectOrganization}
        onNewOrganization={onNewOrganization}
        onDeleteOrganization={onDeleteOrganization}
      />,
    );

    const folderEl = await screen.findByTestId('record-folder-fld-org-1');
    expect(within(folderEl).getByText('Neon(high) - 매크로 리서치 실행')).toBeTruthy();
    expect(within(folderEl).queryByText('Opus 5.5(medium) - 리스크 거버넌스 점검')).toBeNull();
    expect(screen.getByText('Opus 5.5(medium) - 리스크 거버넌스 점검')).toBeTruthy();
    expect(calls.some((c) => c.path === '/diagnostics/console/item-folders' && c.query.includes('item_kind=organization'))).toBe(true);

    // HTML5 drag-and-drop: drag unfiled orgB into folder fld-org-1
    const { store, transfer } = makeDragTransfer();
    const orgBRow = screen.getByTestId(`sidebar-org-row-${ORG_B_ID}`);
    fireEvent.dragStart(orgBRow, { dataTransfer: transfer });
    expect(store.get('application/x-heterarchy-record')).toBe(`organization:${ORG_B_ID}`);
    fireEvent.dragOver(folderEl, { dataTransfer: transfer });
    fireEvent.drop(folderEl, { dataTransfer: transfer });

    await waitFor(() => {
      expect(
        calls.some((c) => c.path === '/diagnostics/console/item-folders/move'),
      ).toBe(true);
    });
    const moveCall = calls.find((c) => c.path === '/diagnostics/console/item-folders/move');
    expect(moveCall?.body).toEqual({
      item_kind: 'organization',
      workspace_id: WORKSPACE_ID,
      folder_id: 'fld-org-1',
      item_ids: [ORG_B_ID],
    });

    // Create a new organization folder (POST /diagnostics/console/item-folders with item_kind='organization')
    await user.click(screen.getByTestId('record-folder-create-organization'));
    const folderInput = screen.getByTestId('record-folder-create-input-organization');
    await user.type(folderInput, '신규 리서치 폴더{Enter}');
    await waitFor(() => {
      expect(
        calls.some((c) => c.method === 'POST' && c.path === '/diagnostics/console/item-folders'),
      ).toBe(true);
    });
    const createFolderCall = calls.find(
      (c) => c.method === 'POST' && c.path === '/diagnostics/console/item-folders',
    );
    expect(createFolderCall?.body).toEqual({
      item_kind: 'organization',
      name: '신규 리서치 폴더',
      workspace_id: WORKSPACE_ID,
    });

    // Switch org & trigger "+ 새 조직"
    await user.click(screen.getByTestId(`sidebar-org-select-${ORG_B_ID}`));
    expect(onSelectOrganization).toHaveBeenCalledWith(ORG_B_ID);
    await user.click(screen.getByTestId('sidebar-new-org-btn'));
    expect(onNewOrganization).toHaveBeenCalledTimes(1);

    // Hard-delete confirmation explicitly states agent profiles are preserved
    await user.click(screen.getByTestId(`org-sidebar-delete-${ORG_A_ID}`));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('에이전트 프로필은 삭제되지 않고 유지됩니다');
    expect(onDeleteOrganization).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('org-sidebar-confirm-delete'));
    await waitFor(() => {
      expect(onDeleteOrganization).toHaveBeenCalledWith(ORG_A_ID);
    });
  });

  it('manages multiple organizations in useNativeOrganizations, evicts CEO room on hard-delete, and sends mutually exclusive preset apply flags', async () => {
    const orgA = makeOrgEntry({
      id: ORG_A_ID,
      participationId: PART_A_ID,
      name: 'Alpha Quant',
      latestWorkTitle: '알파 전략',
      profileId: CEO_A_PROFILE,
      modelId: 'gemini-4-neon',
      reasoningEffort: 'high',
      hasActiveWork: false,
      activeTeamCount: 1,
      totalMemberCount: 2,
    });
    const orgB = makeOrgEntry({
      id: ORG_B_ID,
      participationId: PART_B_ID,
      name: 'Beta Ops',
      latestWorkTitle: '베타 운용',
      profileId: CEO_B_PROFILE,
      modelId: 'claude-opus-5.5',
      reasoningEffort: 'medium',
      hasActiveWork: false,
      activeTeamCount: 1,
      totalMemberCount: 2,
    });
    let liveOrgs: WorkspaceOrganizationEntry[] = [orgA, orgB];
    const deletedOrgIds: string[] = [];

    const client = new GatewayClient({
      baseUrl: 'https://gw.test',
      fetchImpl: (input, init) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        const method = init?.method ?? 'GET';
        if (url.pathname === `/orchestrations/projects/${PROJECT_ID}/organizations` && method === 'GET') {
          return Promise.resolve(
            new Response(
              JSON.stringify({ projectId: PROJECT_ID, workspaceId: WORKSPACE_ID, organizations: liveOrgs }),
              { status: 200 },
            ),
          );
        }
        const ledgerMatch = /^\/orchestrations\/organizations\/([^/]+)\/ledger$/.exec(url.pathname);
        if (ledgerMatch !== null && method === 'GET') {
          const found = liveOrgs.find((item) => item.organization.organizationId === ledgerMatch[1]);
          if (found === undefined) return Promise.resolve(new Response('{}', { status: 404 }));
          return Promise.resolve(new Response(JSON.stringify(makeLedger(found.organization)), { status: 200 }));
        }
        const delMatch = /^\/diagnostics\/console\/organizations\/([^/]+)$/.exec(url.pathname);
        if (delMatch !== null && method === 'DELETE') {
          const targetId = delMatch[1] ?? '';
          deletedOrgIds.push(targetId);
          liveOrgs = liveOrgs.filter((item) => item.organization.organizationId !== targetId);
          return Promise.resolve(
            new Response(
              JSON.stringify({
                organization_id: targetId,
                deleted: true,
                deleted_dag_run_ids: [],
                deleted_team_ids: [],
                deleted_schedule_ids: [],
                deleted_ceo_message_count: 1,
              }),
              { status: 200 },
            ),
          );
        }
        return Promise.resolve(new Response('{}', { status: 404 }));
      },
    });

    const ceoScopeKey = buildCeoRoomScopeKey(ORG_B_ID, undefined);
    defaultCeoRoomStore.setDraft(ceoScopeKey, 'CEO 테스트 초안');
    expect(defaultCeoRoomStore.getEntry(ceoScopeKey).draft).toBe('CEO 테스트 초안');

    const { result } = renderHook(() => useNativeOrganizations(client, PROJECT_ID, vi.fn()));
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.organizations.map((e) => e.organization.organizationId)).toEqual([ORG_A_ID, ORG_B_ID]);
    expect(result.current.selectedOrganizationId).toBe(ORG_A_ID);

    act(() => {
      result.current.selectOrganization(ORG_B_ID);
    });
    await waitFor(() => {
      expect(result.current.ledger?.organization.organizationId).toBe(ORG_B_ID);
    });

    act(() => {
      result.current.startCreatingOrganization();
    });
    expect(result.current.creatingNew).toBe(true);

    await act(async () => {
      await result.current.deleteOrganization(ORG_B_ID);
    });
    expect(deletedOrgIds).toEqual([ORG_B_ID]);
    expect(result.current.creatingNew).toBe(false);
    expect(result.current.organizations.map((e) => e.organization.organizationId)).toEqual([ORG_A_ID]);
    expect(result.current.selectedOrganizationId).toBe(ORG_A_ID);
    expect(defaultCeoRoomStore.getEntry(ceoScopeKey).draft).toBe('');

    // Preset apply sends mutually exclusive create_new vs organization_id
    const presetBodies: unknown[] = [];
    vi.stubGlobal('fetch', (_input: string, init?: RequestInit) => {
      presetBodies.push(typeof init?.body === 'string' ? JSON.parse(init.body) : null);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            preset_id: 'preset-quant',
            workspace_id: WORKSPACE_ID,
            organization_id: ORG_C_ID,
            organization_created: true,
            orchestrator_profile_id: CEO_A_PROFILE,
            created_profile_ids: [],
            reused_profile_ids: [CEO_A_PROFILE],
            retired_team_ids: [],
            created_team_ids: [],
          }),
          { status: 200 },
        ),
      );
    });

    await applyOrganizationPreset('https://gw.test', 'preset-quant', {
      workspace_id: WORKSPACE_ID,
      create_new: true,
      organization_name: '신규 퀀트 조직',
    });
    await applyOrganizationPreset('https://gw.test', 'preset-quant', {
      workspace_id: WORKSPACE_ID,
      organization_id: ORG_A_ID,
      create_new: false,
    });
    expect(presetBodies[0]).toMatchObject({ workspace_id: WORKSPACE_ID, create_new: true });
    expect(presetBodies[0]).not.toHaveProperty('organization_id');
    expect(presetBodies[1]).toMatchObject({
      workspace_id: WORKSPACE_ID,
      organization_id: ORG_A_ID,
      create_new: false,
    });
  });
});
