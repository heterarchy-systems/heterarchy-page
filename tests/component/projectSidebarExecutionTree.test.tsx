import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DiscussionHandoffPanel,
  type DiscussionHandoffDefaults,
} from '../../src/renderer/components/center/DiscussionHandoffPanel';
import { ProjectSidebar } from '../../src/renderer/components/sidebar/ProjectSidebar';
import type { ThreadSummary } from '../../src/renderer/components/types/uiModels';

function makeDiscussionThread(
  overrides: Partial<ThreadSummary> & Pick<ThreadSummary, 'id' | 'title'>,
): ThreadSummary {
  return {
    workspaceId: 'ws-1',
    goalId: null,
    swarmRunId: null,
    kind: 'discussion',
    status: 'completed',
    relativeAge: '토론',
    unread: false,
    branchName: 'main',
    ...overrides,
  };
}

function makeExecutionThread(
  overrides: Partial<ThreadSummary> &
    Pick<ThreadSummary, 'id' | 'title' | 'parentThreadId' | 'executionMode'>,
): ThreadSummary {
  return {
    workspaceId: 'ws-1',
    goalId: 'goal-1',
    swarmRunId: 'swarm-1',
    kind: 'execution',
    status: 'running',
    relativeAge: 'now',
    unread: true,
    branchName: 'main',
    ...overrides,
  };
}

const DEFAULT_HANDOFF_DEFAULTS: DiscussionHandoffDefaults = {
  dagModelMode: 'mixed',
  swarmModelMode: 'mixed',
  dagAgentCount: 3,
  swarmAgentCount: 4,
  worktreeIsolated: false,
  dagExcludedModelIds: [],
  swarmExcludedModelIds: [],
  dagAgentSlots: [],
  swarmAgentSlots: [],
  approvalMode: 'approve_for_me',
  selectedProfileId: null,
};

describe('ProjectSidebar parent-child execution tree & handoff planTitle', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('nests DAG and Swarm execution rooms under parent Discussion A with tee/elbow connectors, clean titles, and badges', () => {
    const parentA = makeDiscussionThread({
      id: 'disc-A',
      title: 'heterarchy-orchestration 설계 토론',
    });
    const childDag = makeExecutionThread({
      id: 'exec-dag-1',
      parentThreadId: 'disc-A',
      executionMode: 'dag',
      title: '캐시 경계 리팩토링 계획',
      branchLabel: '캐시 경계 리팩토링 계획',
      status: 'running',
      unread: true,
      relativeAge: 'now',
    });
    const childSwarm = makeExecutionThread({
      id: 'exec-swarm-1',
      parentThreadId: 'disc-A',
      executionMode: 'swarm',
      title: '병렬 워커 정착 구현',
      status: 'completed',
      unread: false,
      relativeAge: '2m',
    });
    const childFork = makeDiscussionThread({
      id: 'disc-A-fork-1',
      parentThreadId: 'disc-A',
      title: '대안 아키텍처 분기',
      branchLabel: '대안 아키텍처 분기',
      forkedFromTurnSeq: 4,
    });
    const siblingB = makeDiscussionThread({
      id: 'disc-B',
      title: '별도 독립 토론 B',
    });

    render(
      <ProjectSidebar
        open={true}
        projects={[
          {
            workspaceId: 'ws-1',
            locationId: null,
            displayName: 'heterarchy-page',
            locator: '/Users/dev/heterarchy-page',
            workspaceRevision: 0,
            locationRevision: 0,
            isLocalDraft: true,
            threads: [childDag, parentA, childSwarm, childFork, siblingB],
          },
        ]}
        expandedWorkspaceIds={['ws-1']}
        activeWorkspaceId="ws-1"
        activeThreadId="exec-dag-1"
        recentThreads={[]}
        gatewayHealth="online"
        onNewChat={() => undefined}
        onOpenCreateProject={() => undefined}
        onToggleWorkspaceExpand={() => undefined}
        onSelectWorkspace={() => undefined}
        onSelectThread={() => undefined}
      />,
    );

    const sidebar = screen.getByRole('complementary', { name: 'Projects and recent threads' });
    const rows = Array.from(sidebar.querySelectorAll('[data-testid^="sidebar-project-thread-"]'));
    expect(rows.map((row) => row.getAttribute('data-testid'))).toEqual([
      'sidebar-project-thread-disc-A',
      'sidebar-project-thread-exec-dag-1',
      'sidebar-project-thread-exec-swarm-1',
      'sidebar-project-thread-disc-A-fork-1',
      'sidebar-project-thread-disc-B',
    ]);

    const parentRow = screen.getByTestId('sidebar-project-thread-disc-A');
    expect(parentRow.getAttribute('data-thread-branch')).toBe('false');
    expect(parentRow.querySelector('[data-tree-connector]')).toBeNull();

    const dagRow = screen.getByTestId('sidebar-project-thread-exec-dag-1');
    expect(dagRow.getAttribute('data-thread-branch')).toBe('true');
    expect(dagRow.getAttribute('data-parent-thread-id')).toBe('disc-A');
    expect(dagRow.querySelector('[data-tree-connector]')?.getAttribute('data-tree-connector')).toBe(
      'tee',
    );
    expect(dagRow.textContent).toContain('캐시 경계 리팩토링 계획');
    expect(dagRow.textContent).not.toContain('Branch ');
    expect(screen.getByTestId('thread-execution-badge-exec-dag-1').textContent).toBe('DAG');
    expect(screen.getByTestId('thread-pulse-dot-exec-dag-1')).toBeTruthy();

    const swarmRow = screen.getByTestId('sidebar-project-thread-exec-swarm-1');
    expect(swarmRow.getAttribute('data-thread-branch')).toBe('true');
    expect(swarmRow.getAttribute('data-parent-thread-id')).toBe('disc-A');
    expect(
      swarmRow.querySelector('[data-tree-connector]')?.getAttribute('data-tree-connector'),
    ).toBe('tee');
    expect(swarmRow.textContent).toContain('병렬 워커 정착 구현');
    expect(swarmRow.textContent).not.toContain('Branch ');
    expect(screen.getByTestId('thread-execution-badge-exec-swarm-1').textContent).toBe('Swarm');
    expect(screen.queryByTestId('thread-pulse-dot-exec-swarm-1')).toBeNull();

    const forkRow = screen.getByTestId('sidebar-project-thread-disc-A-fork-1');
    expect(forkRow.getAttribute('data-thread-branch')).toBe('true');
    expect(
      forkRow.querySelector('[data-tree-connector]')?.getAttribute('data-tree-connector'),
    ).toBe('elbow');
    expect(forkRow.textContent).toContain('Branch 대안 아키텍처 분기');
    expect(screen.queryByTestId('thread-execution-badge-disc-A-fork-1')).toBeNull();
  });

  it('invokes onSelectThread with parent Discussion A vs child DAG ThreadSummary on click', async () => {
    const user = userEvent.setup();
    const onSelectThread = vi.fn();

    const parentA = makeDiscussionThread({
      id: 'disc-A',
      title: '본 토론방 A',
    });
    const childDag = makeExecutionThread({
      id: 'exec-dag-1',
      parentThreadId: 'disc-A',
      executionMode: 'dag',
      title: '캐시 경계 리팩토링 계획',
    });

    render(
      <ProjectSidebar
        open={true}
        projects={[
          {
            workspaceId: 'ws-1',
            locationId: null,
            displayName: 'heterarchy-page',
            locator: '/Users/dev/heterarchy-page',
            workspaceRevision: 0,
            locationRevision: 0,
            isLocalDraft: true,
            threads: [parentA, childDag],
          },
        ]}
        expandedWorkspaceIds={['ws-1']}
        activeWorkspaceId="ws-1"
        activeThreadId="disc-A"
        recentThreads={[]}
        gatewayHealth="online"
        onNewChat={() => undefined}
        onOpenCreateProject={() => undefined}
        onToggleWorkspaceExpand={() => undefined}
        onSelectWorkspace={() => undefined}
        onSelectThread={onSelectThread}
      />,
    );

    await user.click(
      within(screen.getByTestId('sidebar-project-thread-exec-dag-1')).getByRole('button', {
        name: /캐시 경계 리팩토링 계획/,
      }),
    );
    expect(onSelectThread).toHaveBeenNthCalledWith(1, childDag);

    await user.click(
      within(screen.getByTestId('sidebar-project-thread-disc-A')).getByRole('button', {
        name: /본 토론방 A/,
      }),
    );
    expect(onSelectThread).toHaveBeenNthCalledWith(2, parentA);
  });

  it('preserves parent-child nesting when search query matches either parent A or child execution room', async () => {
    const user = userEvent.setup();

    const parentA = makeDiscussionThread({
      id: 'disc-A',
      title: '게이트웨이 아키텍처 합의',
    });
    const childDag = makeExecutionThread({
      id: 'exec-dag-1',
      parentThreadId: 'disc-A',
      executionMode: 'dag',
      title: '캐시 경계 리팩토링 계획',
    });
    const childSwarm = makeExecutionThread({
      id: 'exec-swarm-1',
      parentThreadId: 'disc-A',
      executionMode: 'swarm',
      title: '모놀리스 분리 구현',
    });
    const unrelatedB = makeDiscussionThread({
      id: 'disc-B',
      title: '별도 테마 정리 토론',
    });

    render(
      <ProjectSidebar
        open={true}
        projects={[
          {
            workspaceId: 'ws-1',
            locationId: null,
            displayName: 'workspace-alpha',
            locator: '/Users/dev/workspace-alpha',
            workspaceRevision: 0,
            locationRevision: 0,
            isLocalDraft: true,
            threads: [parentA, childDag, childSwarm, unrelatedB],
          },
        ]}
        expandedWorkspaceIds={['ws-1']}
        activeWorkspaceId="ws-1"
        activeThreadId={null}
        recentThreads={[]}
        gatewayHealth="online"
        onNewChat={() => undefined}
        onOpenCreateProject={() => undefined}
        onToggleWorkspaceExpand={() => undefined}
        onSelectWorkspace={() => undefined}
        onSelectThread={() => undefined}
      />,
    );

    await user.click(screen.getByLabelText('Filter projects and chats'));
    const filterInput = screen.getByLabelText('Filter projects');

    // 1) Matching child title keeps ancestor parent A visible and nested, while hiding unrelated B and non-matching sibling
    await user.type(filterInput, '캐시');
    expect(screen.getByTestId('sidebar-project-thread-disc-A')).toBeTruthy();
    const matchedDagRow = screen.getByTestId('sidebar-project-thread-exec-dag-1');
    expect(matchedDagRow.getAttribute('data-thread-branch')).toBe('true');
    expect(matchedDagRow.getAttribute('data-parent-thread-id')).toBe('disc-A');
    expect(matchedDagRow.querySelector('[data-tree-connector]')?.getAttribute('data-tree-connector')).toBe(
      'elbow',
    );
    expect(screen.queryByTestId('sidebar-project-thread-exec-swarm-1')).toBeNull();
    expect(screen.queryByTestId('sidebar-project-thread-disc-B')).toBeNull();

    // 2) Matching executionMode ('swarm') keeps ancestor parent A visible
    await user.clear(filterInput);
    await user.type(filterInput, 'swarm');
    expect(screen.getByTestId('sidebar-project-thread-disc-A')).toBeTruthy();
    expect(screen.getByTestId('sidebar-project-thread-exec-swarm-1')).toBeTruthy();
    expect(screen.queryByTestId('sidebar-project-thread-exec-dag-1')).toBeNull();

    // 3) Matching parent A title includes both child implementation rooms beneath A
    await user.clear(filterInput);
    await user.type(filterInput, '게이트웨이');
    expect(screen.getByTestId('sidebar-project-thread-disc-A')).toBeTruthy();
    expect(screen.getByTestId('sidebar-project-thread-exec-dag-1')).toBeTruthy();
    expect(screen.getByTestId('sidebar-project-thread-exec-swarm-1')).toBeTruthy();
    expect(screen.queryByTestId('sidebar-project-thread-disc-B')).toBeNull();
  });

  it('propagates synthesized planTitle from DiscussionHandoffPanel in onLaunchPlannedExecution', async () => {
    const user = userEvent.setup();
    const onLaunchPlannedExecution = vi.fn().mockResolvedValue(undefined);

    render(
      <DiscussionHandoffPanel
        sessionId="disc-A"
        planDraft={{
          sessionId: 'disc-A',
          moderatorModel: 'gemini-3-pro',
          planTitle: '캐시 경계 리팩토링 계획',
          planPrompt: '# 목표와 출시 범위\n1. 캐시 경계를 명확히 분리합니다.',
          recommendedMode: 'dag',
          citedPaths: ['src/renderer/App.tsx'],
          generatedAtMs: 1_730_000_000_000,
        }}
        stage="execution_setup"
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="heterarchy-page"
        attachedSkillIds={[]}
        skills={[]}
        skillPackages={[]}
        profiles={[]}
        defaults={DEFAULT_HANDOFF_DEFAULTS}
        onChangeStage={() => undefined}
        onRegeneratePlan={() => Promise.resolve()}
        onLaunchPlannedExecution={onLaunchPlannedExecution}
        onDismiss={() => undefined}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Send prompt' }));

    expect(onLaunchPlannedExecution).toHaveBeenCalledTimes(1);
    expect(onLaunchPlannedExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'disc-A',
        executionMode: 'dag',
        planTitle: '캐시 경계 리팩토링 계획',
        promptText: '# 목표와 출시 범위\n1. 캐시 경계를 명확히 분리합니다.',
      }),
    );
  });
});
