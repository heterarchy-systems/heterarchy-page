import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectSidebar } from '../../src/renderer/components/sidebar/ProjectSidebar';
import type { ThreadSummary } from '../../src/renderer/components/types/uiModels';

function makeDiscussionThread(
  overrides: Partial<ThreadSummary> & Pick<ThreadSummary, 'id' | 'title'>,
): ThreadSummary {
  return {
    workspaceId: 'ws-1',
    goalId: null,
    dagRunId: null,
    kind: 'discussion',
    status: 'completed',
    relativeAge: '완료',
    unread: false,
    branchName: 'main',
    ...overrides,
  };
}

describe('ProjectSidebar indented discussion fork tree', () => {
  afterEach(() => {
    cleanup();
  });

  it('groups child branch rows indented beneath parent A in both Projects and Recents while keeping actions intact', async () => {
    const user = userEvent.setup();
    const onSelectThread = vi.fn();
    const onToggleFavoriteThread = vi.fn();
    const onRenameThread = vi.fn();
    const onDeleteThread = vi.fn();

    const parentA = makeDiscussionThread({
      id: 'disc-a',
      title: 'A (본 토론방)',
    });
    const branchFavorite = makeDiscussionThread({
      id: 'disc-a-branch-fav',
      title: '캐시 전략 대안',
      parentThreadId: 'disc-a',
      branchLabel: '캐시 전략 대안',
      forkedFromTurnSeq: 3,
      favorite: true,
    });
    const branchPrefixed = makeDiscussionThread({
      id: 'disc-a-branch-2',
      title: 'Branch 무상태 워커',
      parentThreadId: 'disc-a',
      branchLabel: '무상태 워커',
      forkedFromTurnSeq: 4,
    });
    const siblingRoot = makeDiscussionThread({
      id: 'disc-other',
      title: '별도 루트 토론',
      favorite: true,
    });

    const recentParent = makeDiscussionThread({
      id: 'recent-a',
      workspaceId: '',
      title: '미분류 본 토론',
    });
    const recentBranch = makeDiscussionThread({
      id: 'recent-a-branch',
      workspaceId: '',
      title: '대안 설계',
      parentThreadId: 'recent-a',
      branchLabel: '대안 설계',
      forkedFromTurnSeq: 2,
    });
    const recentOrphanBranch = makeDiscussionThread({
      id: 'recent-orphan-branch',
      workspaceId: '',
      title: 'Branch 부모 삭제된 분기',
      parentThreadId: 'deleted-parent',
      branchLabel: '부모 삭제된 분기',
    });

    render(
      <ProjectSidebar
        switcher={null}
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
            threads: [branchPrefixed, parentA, branchFavorite, siblingRoot],
          },
        ]}
        expandedWorkspaceIds={['ws-1']}
        activeWorkspaceId="ws-1"
        activeThreadId="disc-a-branch-fav"
        recentThreads={[recentBranch, recentParent, recentOrphanBranch]}
        gatewayHealth="online"
        onNewChat={() => undefined}
        onOpenCreateProject={() => undefined}
        onToggleWorkspaceExpand={() => undefined}
        onSelectWorkspace={() => undefined}
        onSelectThread={onSelectThread}
        onToggleFavoriteThread={onToggleFavoriteThread}
        onRenameThread={onRenameThread}
        onDeleteThread={onDeleteThread}
      />,
    );

    const sidebar = screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' });
    const projectRows = Array.from(
      sidebar.querySelectorAll('[data-testid^="sidebar-project-thread-"]'),
    );
    expect(projectRows.map((el) => el.getAttribute('data-testid'))).toEqual([
      'sidebar-project-thread-disc-other',
      'sidebar-project-thread-disc-a',
      'sidebar-project-thread-disc-a-branch-fav',
      'sidebar-project-thread-disc-a-branch-2',
    ]);

    const branchRowFav = screen.getByTestId('sidebar-project-thread-disc-a-branch-fav');
    expect(branchRowFav.getAttribute('data-thread-branch')).toBe('true');
    expect(branchRowFav.getAttribute('data-parent-thread-id')).toBe('disc-a');
    expect(branchRowFav.textContent).toContain('Branch 캐시 전략 대안');

    const branchRow2 = screen.getByTestId('sidebar-project-thread-disc-a-branch-2');
    expect(branchRow2.getAttribute('data-thread-branch')).toBe('true');
    expect(branchRow2.textContent).toContain('Branch 무상태 워커');

    const recentRows = Array.from(
      sidebar.querySelectorAll('[data-testid^="sidebar-recent-thread-"]'),
    );
    expect(recentRows.map((el) => el.getAttribute('data-testid'))).toEqual([
      'sidebar-recent-thread-recent-a',
      'sidebar-recent-thread-recent-a-branch',
      'sidebar-recent-thread-recent-orphan-branch',
    ]);
    expect(
      screen.getByTestId('sidebar-recent-thread-recent-a-branch').getAttribute('data-thread-branch'),
    ).toBe('true');
    expect(screen.getByTestId('sidebar-recent-thread-recent-a-branch').textContent).toContain(
      'Branch 대안 설계',
    );
    expect(
      screen
        .getByTestId('sidebar-recent-thread-recent-orphan-branch')
        .getAttribute('data-thread-branch'),
    ).toBe('false');

    // Favorite, rename, delete, and select all work on branch rows
    await user.click(within(branchRow2).getByRole('button', { name: /Branch 무상태 워커/ }));
    expect(onSelectThread).toHaveBeenCalledWith(branchPrefixed);

    await user.click(screen.getByTestId('favorite-project-thread-disc-a-branch-2'));
    expect(onToggleFavoriteThread).toHaveBeenCalledWith(branchPrefixed);

    await user.click(screen.getByTestId('rename-project-thread-disc-a-branch-2'));
    const renameInput = screen.getByTestId('rename-project-thread-input-disc-a-branch-2');
    await user.clear(renameInput);
    await user.type(renameInput, 'Branch 워커 재설계');
    await user.click(screen.getByTestId('save-rename-project-thread-disc-a-branch-2'));
    expect(onRenameThread).toHaveBeenCalledWith(branchPrefixed, 'Branch 워커 재설계');

    await user.click(screen.getByTestId('delete-recent-thread-recent-a-branch'));
    expect(onDeleteThread).toHaveBeenCalledWith(recentBranch);
  });

  it('never drops threads when parentThreadId references form a cycle and matches branchLabel in search filter', async () => {
    const user = userEvent.setup();
    const cycle1 = makeDiscussionThread({
      id: 'c-1',
      workspaceId: '',
      title: 'Branch 순환 1',
      parentThreadId: 'c-2',
      branchLabel: '특정키워드브런치',
    });
    const cycle2 = makeDiscussionThread({
      id: 'c-2',
      workspaceId: '',
      title: 'Branch 순환 2',
      parentThreadId: 'c-1',
      branchLabel: '기타브런치',
    });

    render(
      <ProjectSidebar
        switcher={null}
        open={true}
        projects={[]}
        expandedWorkspaceIds={[]}
        activeWorkspaceId={null}
        activeThreadId={null}
        recentThreads={[cycle1, cycle2]}
        gatewayHealth="online"
        onNewChat={() => undefined}
        onOpenCreateProject={() => undefined}
        onToggleWorkspaceExpand={() => undefined}
        onSelectWorkspace={() => undefined}
        onSelectThread={() => undefined}
      />,
    );

    expect(screen.getByTestId('sidebar-recent-thread-c-1')).toBeTruthy();
    expect(screen.getByTestId('sidebar-recent-thread-c-2')).toBeTruthy();

    await user.click(screen.getByLabelText('프로젝트와 채팅 검색'));
    await user.type(screen.getByLabelText('프로젝트 검색'), '특정키워드브런치');
    expect(screen.getByTestId('sidebar-recent-thread-c-1')).toBeTruthy();
    expect(screen.queryByTestId('sidebar-recent-thread-c-2')).toBeNull();
  });
});
