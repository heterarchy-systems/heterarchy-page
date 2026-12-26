import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectSidebar } from '../../src/renderer/components/sidebar/ProjectSidebar';
import type { ThreadSummary } from '../../src/renderer/components/types/uiModels';

function makeDiscussionThread(
  overrides: Partial<ThreadSummary> & Pick<ThreadSummary, 'id' | 'title'>,
): ThreadSummary {
  return {
    workspaceId: 'ws-1',
    dagRunId: null,
    kind: 'discussion',
    status: 'completed',
    relativeAge: '토론',
    unread: false,
    ...overrides,
  };
}

function makeExecutionThread(
  overrides: Partial<ThreadSummary> &
    Pick<ThreadSummary, 'id' | 'title' | 'parentThreadId' | 'executionMode'>,
): ThreadSummary {
  return {
    workspaceId: 'ws-1',
    dagRunId: 'dag-run-1',
    kind: 'execution',
    status: 'running',
    relativeAge: 'now',
    unread: true,
    ...overrides,
  };
}

describe('ProjectSidebar parent-child execution tree & handoff planTitle', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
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
    const childDag2 = makeExecutionThread({
      id: 'exec-dag-2',
      parentThreadId: 'disc-A',
      executionMode: 'dag',
      title: '모놀리스 분리 구현',
    });
    const unrelatedB = makeDiscussionThread({
      id: 'disc-B',
      title: '별도 테마 정리 토론',
    });

    render(
      <ProjectSidebar
        switcher={null}
        open={true}
        projects={[
          {
            workspaceId: 'ws-1',
            threads: [parentA, childDag, childDag2, unrelatedB],
          },
        ]}
        activeThreadId={null}
        recentThreads={[]}
        gatewayHealth="online"
        onNewChat={() => undefined}
        onSelectThread={() => undefined}
      />,
    );

    await user.click(screen.getByLabelText('프로젝트와 채팅 검색'));
    const filterInput = screen.getByLabelText('프로젝트 검색');

    // 1) Matching child title keeps ancestor parent A visible and nested, while hiding unrelated B and non-matching sibling
    await user.type(filterInput, '캐시');
    expect(screen.getByTestId('sidebar-project-thread-disc-A')).toBeTruthy();
    const matchedDagRow = screen.getByTestId('sidebar-project-thread-exec-dag-1');
    expect(matchedDagRow.getAttribute('data-thread-branch')).toBe('true');
    expect(matchedDagRow.getAttribute('data-parent-thread-id')).toBe('disc-A');
    expect(matchedDagRow.querySelector('[data-tree-connector]')?.getAttribute('data-tree-connector')).toBe(
      'elbow',
    );
    expect(screen.queryByTestId('sidebar-project-thread-exec-dag-2')).toBeNull();
    expect(screen.queryByTestId('sidebar-project-thread-disc-B')).toBeNull();

    // 2) Matching executionMode ('dag') keeps ancestor parent A and both DAG execution children visible
    await user.clear(filterInput);
    await user.type(filterInput, 'dag');
    expect(screen.getByTestId('sidebar-project-thread-disc-A')).toBeTruthy();
    expect(screen.getByTestId('sidebar-project-thread-exec-dag-1')).toBeTruthy();
    expect(screen.getByTestId('sidebar-project-thread-exec-dag-2')).toBeTruthy();

    // 3) Matching parent A title includes both child implementation rooms beneath A
    await user.clear(filterInput);
    await user.type(filterInput, '게이트웨이');
    expect(screen.getByTestId('sidebar-project-thread-disc-A')).toBeTruthy();
    expect(screen.getByTestId('sidebar-project-thread-exec-dag-1')).toBeTruthy();
    expect(screen.getByTestId('sidebar-project-thread-exec-dag-2')).toBeTruthy();
    expect(screen.queryByTestId('sidebar-project-thread-disc-B')).toBeNull();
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
        activeThreadId={null}
        recentThreads={[cycle1, cycle2]}
        gatewayHealth="online"
        onNewChat={() => undefined}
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
