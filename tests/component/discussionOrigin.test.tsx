import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { decodeDiscussionListResponse, decodeDiscussionSessionResponse } from '../../src/renderer/api/decoders';
import {
  discussionResponseToSnapshot,
  discussionSnapshotToThreadSummary,
  discussionSummaryToSnapshot,
} from '../../src/renderer/app/discussionSnapshotMappers';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
  type DiscussionRoomHandle,
  type DiscussionSessionSnapshot,
} from '../../src/renderer/components/center/DiscussionRoom';
import { reconcileDiscussionListPreservingOrder } from '../../src/renderer/components/sidebar/discussionListOrder';
import { SidebarThreadsSection } from '../../src/renderer/components/sidebar/SidebarThreadList';
import { makeStandardHarness, toDiscussionSummary } from '../helpers/discussionFixtures';

afterEach(() => {
  cleanup();
});

const PURPOSE = '<b>경계</b> **계약** 확인';
const MEMBER_ORIGIN = {
  purpose: PURPOSE,
  openedBy: { kind: 'member', dagRunId: 'run-1', memberId: 'm-1', rosterName: 'worker-1', roleKind: 'WORKER' },
};

function decodeSession(sessionId: string, status: string, origin: unknown) {
  const seat = { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', provider: 'codex', modelId: 'gpt-6.2-sol', effect: 'high' };
  return decodeDiscussionSessionResponse({
    sessionId,
    requestId: `req-${sessionId}`,
    title: '토론 제목',
    goal: '토론 제목',
    presetId: 'standard-debate',
    harnessVersion: '2.0.0',
    status,
    workspaceId: null,
    workspaceName: null,
    workspacePath: null,
    models: { a: seat, moderator: seat, b: seat },
    enableWebSearch: false,
    roundCounter: 1,
    maxRounds: 2,
    steps: [],
    activeStep: null,
    turns: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: 1_796_000_000_000,
    createdAtMs: 1_796_000_000_000,
    updatedAtMs: 1_796_000_000_000,
    origin,
  });
}

/** The snapshot the app keeps after reading the room list over an entry that had no origin yet. */
function listedSnapshot(sessionId: string, origin: unknown): DiscussionSessionSnapshot {
  const summary = toDiscussionSummary(decodeSession(sessionId, 'running', null));
  const [listed] = reconcileDiscussionListPreservingOrder<DiscussionSessionSnapshot>({
    prev: [discussionSummaryToSnapshot(summary)],
    summaries: decodeDiscussionListResponse({ sessions: [{ ...summary, origin }] }).sessions,
    summaryToSnapshot: discussionSummaryToSnapshot,
    metaByKey: new Map(),
    renamedDiscussionIds: new Set(),
  });
  if (listed === undefined) throw new Error('expected one listed discussion');
  return listed;
}

it('shows who opened a room and why in the room and the list, and nothing new for a room without it', async () => {
  const roomRef = createRef<DiscussionRoomHandle>();
  const published: DiscussionSessionSnapshot[] = [];
  const client: DiscussionRoomClient = {
    fetchHarness: vi.fn(() => Promise.resolve(makeStandardHarness())),
    createSession: vi.fn(),
    submitIntervention: vi.fn(),
    stopSession: vi.fn(),
    getSession: vi.fn<DiscussionRoomClient['getSession']>(),
    streamSession: async (sessionId, onFrame) => {
      if (sessionId !== 'member') return;
      // After the restore has rendered, as a real stream answers.
      await new Promise((resolve) => setTimeout(resolve, 0));
      onFrame({ kind: 'snapshot', session: decodeSession(sessionId, 'completed', MEMBER_ORIGIN) });
    },
  };
  render(
    <DiscussionRoom
      active={true}
      controllerRef={roomRef}
      discussionClient={client}
      onSessionChange={(snapshot) => { published.push(snapshot); }}
    />,
  );
  const plain = listedSnapshot('plain', null);
  act(() => { roomRef.current?.restoreSession(plain); });
  await screen.findByTestId('discussion-topic-header');
  expect(screen.queryByTestId('discussion-origin-note')).toBeNull();

  act(() => { roomRef.current?.restoreSession(listedSnapshot('member', MEMBER_ORIGIN)); });
  const note = await screen.findByTestId('discussion-origin-note');
  expect(note.textContent).toBe(`worker-1 (구현자) 개설목적: ${PURPOSE}`);
  await waitFor(() => { expect(published.at(-1)?.sessionId).toBe('member'); });
  cleanup();

  const opened = decodeSession('operator', 'completed', { purpose: '운영 점검', openedBy: { kind: 'operator' } });
  render(
    <SidebarThreadsSection
      isDiscussion={true}
      groupedThreads={[
        listedSnapshot('listed', MEMBER_ORIGIN),
        ...published.slice(-1),
        discussionResponseToSnapshot(opened),
        plain,
      ].map((session) => ({
        thread: discussionSnapshotToThreadSummary(session),
        isBranchChild: false,
        depth: 0,
        isLastSibling: true,
      }))}
      groupedRecents={[]}
      normalizedQuery=""
      activeThreadId={null}
      onNewChat={() => undefined}
      onSelectThread={() => undefined}
    />,
  );
  for (const id of ['listed', 'member']) {
    expect(screen.getByTestId(`thread-origin-${id}`).textContent).toBe(`worker-1 (구현자) 개설 · ${PURPOSE}`);
  }
  expect(screen.getByTestId('thread-origin-operator').textContent).toBe('운영자 개설 · 운영 점검');
  expect(screen.getByTestId('sidebar-project-thread-plain')).toBeDefined();
  expect(screen.queryByTestId('thread-origin-plain')).toBeNull();
});
