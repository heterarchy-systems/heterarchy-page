import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Profiler } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreateProjectModal } from '../../src/renderer/components/sidebar/CreateProjectModal';
import { ProjectSidebar } from '../../src/renderer/components/sidebar/ProjectSidebar';
import { IsolatedFloatingComposer } from '../../src/renderer/components/center/IsolatedFloatingComposer';
import {
  deduplicateWorkspaceRecords,
  findDuplicateProject,
  normalizeProjectName,
  normalizeProjectPath,
} from '../../src/renderer/components/sidebar/projectUniqueness';
import { CeoOnboardingWizard } from '../../src/renderer/components/center/CeoOnboardingWizard';
import {
  buildAutoAgentSlots,
  recommendModelForSlotRole,
} from '../../src/renderer/components/center/orchestrationPromptBuilders';

describe('Project Duplicate Prevention & Role-Characteristic Auto Slots', () => {
  afterEach(() => {
    cleanup();
  });

  it('normalizes paths and names and detects duplicate projects cleanly', () => {
    expect(normalizeProjectPath('/Users/dev/heterarchy///')).toBe('/Users/dev/heterarchy');
    expect(normalizeProjectPath('C:\\Users\\Dev\\Repo\\')).toBe('C:/Users/Dev/Repo');
    expect(normalizeProjectName('  Heterarchy   Core ')).toBe('heterarchy core');

    const existing = [
      {
        workspaceId: 'ws-1',
        displayName: 'heterarchy-page',
        locator: '/Users/dev/heterarchy/heterarchy-page',
      },
    ];

    const byPath = findDuplicateProject(existing, {
      displayName: 'other-alias',
      hostPath: '/Users/dev/heterarchy/heterarchy-page/',
    });
    expect(byPath?.kind).toBe('path');
    expect(byPath?.existing.workspaceId).toBe('ws-1');

    const byName = findDuplicateProject(existing, {
      displayName: 'HETERARCHY-PAGE',
      hostPath: '/Users/dev/another-folder',
    });
    expect(byName?.kind).toBe('name');
    expect(byName?.existing.workspaceId).toBe('ws-1');

    const unique = findDuplicateProject(existing, {
      displayName: 'heterarchy-forge',
      hostPath: '/Users/dev/heterarchy/heterarchy-forge',
    });
    expect(unique).toBeNull();

    const deduped = deduplicateWorkspaceRecords([
      {
        workspaceId: 'ws-1',
        displayName: 'heterarchy-page',
        locator: '/Users/dev/heterarchy/heterarchy-page',
      },
      {
        workspaceId: 'ws-dup-path',
        displayName: 'heterarchy-page-dup',
        locator: '/Users/dev/heterarchy/heterarchy-page/',
      },
      {
        workspaceId: 'draft-1',
        displayName: 'HETERARCHY-PAGE',
        locator: '/Users/dev/elsewhere',
        isLocalDraft: true,
      },
      {
        workspaceId: 'draft-unique',
        displayName: 'heterarchy-broker',
        locator: '/Users/dev/heterarchy/heterarchy-broker',
        isLocalDraft: true,
      },
    ]);
    expect(deduped.map((w) => w.workspaceId)).toEqual(['ws-1', 'draft-unique']);
  });

  it('blocks duplicate project submission in CreateProjectModal and lets user jump to existing project', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onSelectExistingProject = vi.fn();

    render(
      <CreateProjectModal
        open
        isSubmitting={false}
        errorMessage={null}
        nativePickerAvailable={false}
        existingProjects={[
          {
            workspaceId: 'ws-core',
            displayName: 'heterarchy-core',
            locator: '/Users/dev/heterarchy-core',
          },
        ]}
        onClose={() => undefined}
        onPickDirectory={() => Promise.resolve(null)}
        onSelectExistingProject={onSelectExistingProject}
        onSubmit={onSubmit}
      />,
    );

    const pathInput = screen.getByLabelText<HTMLInputElement>('로컬 폴더 경로');
    const nameInput = screen.getByLabelText<HTMLInputElement>('프로젝트 이름');
    const submitBtn = screen.getByRole<HTMLButtonElement>('button', { name: '프로젝트 만들기' });

    // Duplicate by path (even with trailing slash)
    await user.type(pathInput, '/Users/dev/heterarchy-core/');
    expect(screen.getByTestId('create-project-duplicate-error').textContent).toContain(
      '이미 등록된 경로의 프로젝트입니다',
    );
    expect(submitBtn.disabled).toBe(true);

    // Jump to existing project button works
    await user.click(screen.getByTestId('create-project-open-existing-btn'));
    expect(onSelectExistingProject).toHaveBeenCalledWith('ws-core');

    // Duplicate by case-insensitive display name with different path
    await user.clear(pathInput);
    await user.type(pathInput, '/Users/dev/brand-new-folder');
    await user.clear(nameInput);
    await user.type(nameInput, 'HETERARCHY-CORE');
    expect(screen.getByTestId('create-project-duplicate-error').textContent).toContain(
      '이미 같은 이름의 프로젝트',
    );
    expect(submitBtn.disabled).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();

    // Unique project enables submission and renders the selected path once (no duplicate preview box)
    await user.clear(nameInput);
    await user.type(nameInput, 'heterarchy-unique');
    expect(screen.queryByText('/Users/dev/brand-new-folder')).toBeNull();
    expect(pathInput.value).toBe('/Users/dev/brand-new-folder');
    expect(screen.queryByTestId('create-project-duplicate-error')).toBeNull();
    expect(submitBtn.disabled).toBe(false);
    await user.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledWith({
      displayName: 'heterarchy-unique',
      hostPath: '/Users/dev/brand-new-folder',
    });
  });

  it('blocks duplicate workspace registration in CeoOnboardingWizard Step 1 and supports Codex/AGY separated exclusions + role auto-selection in Step 3', async () => {
    const user = userEvent.setup();
    const onCreateProject = vi.fn().mockResolvedValue(undefined);
    const onSelectWorkspace = vi.fn();
    const onChangeExcludedModelIds = vi.fn();

    render(
      <CeoOnboardingWizard
        workspaceId="ws-main"
        workspaceName="heterarchy-page"
        workspaces={[
          {
            workspaceId: 'ws-main',
            displayName: 'heterarchy-page',
            locator: '/Users/dev/heterarchy/heterarchy-page',
          },
        ]}
        excludedModelIds={[]}
        permissionLevel="workspace-write"
        nativePickerAvailable={false}
        onChangeExcludedModelIds={onChangeExcludedModelIds}
        onChangePermissionLevel={() => undefined}
        onSelectWorkspace={onSelectWorkspace}
        onCreateProject={onCreateProject}
        onCompleteOnboarding={() => undefined}
      />,
    );

    // Step 1: typing existing path blocks registration & shows duplicate error
    const folderPathInput = screen.getByLabelText<HTMLInputElement>('로컬 폴더 경로');
    await user.type(folderPathInput, '/Users/dev/heterarchy/heterarchy-page/');
    expect(screen.getByTestId('onboarding-duplicate-workspace-error').textContent).toContain(
      '이미 등록된 경로의 프로젝트입니다',
    );
    expect(
      screen.getByTestId<HTMLButtonElement>('onboarding-register-workspace-btn').disabled,
    ).toBe(true);
    expect(onCreateProject).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('onboarding-select-duplicate-workspace-btn'));
    expect(onSelectWorkspace).toHaveBeenCalledWith('ws-main');

    // Advance to Step 3
    await user.click(screen.getByTestId('onboarding-next-step-1'));
    await user.click(screen.getByTestId('onboarding-next-step-2'));

    // Excluded models are separated into Codex and AGY sections
    const codexGroup = screen.getByTestId('onboarding-excluded-models-group-codex');
    const agyGroup = screen.getByTestId('onboarding-excluded-models-group-agy');
    expect(codexGroup.textContent).toContain('Codex');
    expect(codexGroup.textContent).toContain('GPT-6.2 Sol');
    expect(codexGroup.textContent).not.toContain('Gemini 4 Hydrogen');
    expect(agyGroup.textContent).toContain('AGY');
    expect(agyGroup.textContent).toContain('Gemini 4 Hydrogen');
    expect(agyGroup.textContent).not.toContain('GPT-6.2 Sol');

    // Auto-select assigns role-matched models across slots
    await user.click(screen.getByTestId('onboarding-auto-select-slots-btn'));
    expect(
      screen.getByTestId('onboarding-auto-select-slots-btn').getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getByTestId<HTMLSelectElement>('onboarding-slot-model-0').value).toBe(
      'gemini-4-neon',
    );
    expect(screen.getByTestId<HTMLSelectElement>('onboarding-slot-model-1').value).toBe(
      'gpt-6-luna',
    );
    expect(screen.getByTestId<HTMLSelectElement>('onboarding-slot-model-2').value).toBe(
      'gpt-6.2-sol',
    );
    expect(screen.getByTestId('onboarding-slot-auto-reason-2').textContent).toContain('자동 추천');

    // Changing slot 1 role to VERIFIER re-matches with cross-provider diversity (Gemini 4 Hydrogen)
    await user.selectOptions(
      screen.getByTestId<HTMLSelectElement>('onboarding-slot-role-1'),
      'VERIFIER',
    );
    expect(screen.getByTestId<HTMLSelectElement>('onboarding-slot-model-1').value).toBe(
      'gpt-6.2-sol',
    );
    expect(screen.getByTestId<HTMLSelectElement>('onboarding-slot-model-2').value).toBe(
      'gemini-4-hydrogen',
    );

    // Direct helper check for multi-slot auto diversity
    const autoSlots = buildAutoAgentSlots(6, []);
    expect(autoSlots[0]?.modelId).toBe('gpt-6.2-astra');
    expect(autoSlots[0]?.effect).toBe('high');
    const verifierRec2 = recommendModelForSlotRole('VERIFIER', {
      roleOrdinal: 2,
      usedModelIds: ['gpt-6.2-sol'],
      usedProvidersForRole: ['codex'],
    });
    expect(verifierRec2.model.provider).toBe('agy');
    expect(verifierRec2.model.id).toBe('gemini-4-hydrogen');
  });

  it('supports Shift+Click range selection, filtered select-all, Escape cancel, and error handling in ProjectSidebar', async () => {
    const user = userEvent.setup();
    const onDeleteProjects = vi
      .fn<(ids: readonly string[]) => Promise<void>>()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Gateway temporary timeout'))
      .mockResolvedValue(undefined);

    const projects = [
      {
        workspaceId: 'ws-noise-1',
        locationId: null,
        displayName: 'dag-ab-workspace-1',
        locator: 'v1:loc:1:a',
        workspaceRevision: 1,
        locationRevision: 1,
        isLocalDraft: false,
        threads: [],
      },
      {
        workspaceId: 'ws-noise-2',
        locationId: null,
        displayName: 'dag-ab-workspace-2',
        locator: 'v1:loc:1:b',
        workspaceRevision: 1,
        locationRevision: 1,
        isLocalDraft: false,
        threads: [],
      },
      {
        workspaceId: 'ws-noise-3',
        locationId: null,
        displayName: 'dag-ab-workspace-3',
        locator: 'v1:loc:1:c',
        workspaceRevision: 1,
        locationRevision: 1,
        isLocalDraft: false,
        threads: [],
      },
      {
        workspaceId: 'ws-keep',
        locationId: null,
        displayName: 'herterarchy',
        locator: '/Users/dev/herterarchy',
        workspaceRevision: 0,
        locationRevision: 0,
        isLocalDraft: true,
        threads: [],
      },
    ] as const;

    render(
      <ProjectSidebar
        open={true}
        projects={projects}
        expandedWorkspaceIds={[]}
        activeWorkspaceId="ws-keep"
        activeThreadId={null}
        recentThreads={[]}
        gatewayHealth="online"
        onNewChat={() => undefined}
        onOpenCreateProject={() => undefined}
        onToggleWorkspaceExpand={() => undefined}
        onSelectWorkspace={() => undefined}
        onSelectThread={() => undefined}
        onDeleteProjects={onDeleteProjects}
      />,
    );

    // Single-row delete affordance invokes batch delete with the single workspace ID
    await user.click(screen.getByTestId('delete-project-ws-noise-1'));
    expect(onDeleteProjects).toHaveBeenNthCalledWith(1, ['ws-noise-1']);

    // Failure keeps select mode open and surfaces alert banner cleanly
    await user.click(screen.getByTestId('toggle-project-select-mode'));
    expect(screen.getByTestId('project-bulk-toolbar')).not.toBeNull();

    // Shift+Click range selection selects ws-noise-1..ws-noise-3 in two clicks
    await user.click(screen.getByTestId('select-project-ws-noise-1'));
    fireEvent.click(screen.getByTestId('select-project-ws-noise-3'), { shiftKey: true });
    expect(screen.getByTestId('bulk-delete-projects-btn').textContent).toBe('삭제 (3)');

    // Escape exits select mode cleanly without deleting
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('project-bulk-toolbar')).toBeNull();

    // Filter to dag-ab and use 전체 선택 -> only visible matching rows are deleted
    await user.click(screen.getByLabelText('Filter projects and chats'));
    await user.type(screen.getByLabelText('Filter projects'), 'dag-ab');
    await user.click(screen.getByTestId('toggle-project-select-mode'));
    await user.click(screen.getByTestId('select-all-projects-checkbox'));
    expect(screen.getByTestId('bulk-delete-projects-btn').textContent).toBe('삭제 (3)');

    // Failed bulk delete keeps select mode open and renders alert banner for retry
    await user.click(screen.getByTestId('bulk-delete-projects-btn'));
    await waitFor(() => {
      expect(onDeleteProjects).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('alert').textContent).toContain('Gateway temporary timeout');
    });
    expect(onDeleteProjects).toHaveBeenNthCalledWith(2, ['ws-noise-1', 'ws-noise-2', 'ws-noise-3']);
    expect(screen.getByTestId('project-bulk-toolbar')).not.toBeNull();

    // Retry succeeds and exits select mode cleanly
    await user.click(screen.getByTestId('bulk-delete-projects-btn'));
    await waitFor(() => {
      expect(onDeleteProjects).toHaveBeenCalledTimes(3);
      expect(screen.queryByTestId('project-bulk-toolbar')).toBeNull();
    });
  });

  it('isolates high-frequency composer typing from re-rendering sibling ProjectSidebar', async () => {
    const user = userEvent.setup();
    let sidebarRenders = 0;
    const onSidebarRender = (): void => {
      sidebarRenders += 1;
    };

    const projects = [
      {
        workspaceId: 'ws-1',
        locationId: null,
        displayName: 'herterarchy',
        locator: '/Users/dev/herterarchy',
        workspaceRevision: 0,
        locationRevision: 0,
        isLocalDraft: true,
        threads: [],
      },
    ] as const;

    render(
      <div>
        <Profiler id="sidebar-boundary" onRender={onSidebarRender}>
          <ProjectSidebar
            open={true}
            projects={projects}
            expandedWorkspaceIds={[]}
            activeWorkspaceId="ws-1"
            activeThreadId={null}
            recentThreads={[]}
            gatewayHealth="online"
            onNewChat={() => undefined}
            onOpenCreateProject={() => undefined}
            onToggleWorkspaceExpand={() => undefined}
            onSelectWorkspace={() => undefined}
            onSelectThread={() => undefined}
          />
        </Profiler>
        <IsolatedFloatingComposer
          activeWorkspaceName="herterarchy"
          branchName="main"
          worktreeIsolated={true}
          approvalMode="approve_for_me"
          equippedSkillIds={[]}
          skills={[]}
          profiles={[]}
          selectedProfileId={null}
          isSubmitting={false}
          mutationsLocked={false}
          onToggleWorktree={() => undefined}
          onCycleApprovalMode={() => undefined}
          onSelectProfile={() => undefined}
          onAttachSkill={() => undefined}
          onRemoveSkill={() => undefined}
          onRunSlashAction={() => undefined}
          onSubmitDraft={() => Promise.resolve(undefined)}
        />
      </div>,
    );

    const rendersBeforeTyping = sidebarRenders;
    const input = screen.getByLabelText<HTMLInputElement>('Prompt composer');
    await user.type(input, 'isolated keystroke check');
    expect(input.value).toBe('isolated keystroke check');
    expect(sidebarRenders).toBe(rendersBeforeTyping);
  });
});
