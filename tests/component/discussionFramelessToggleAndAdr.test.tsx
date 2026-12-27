import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  CommitDiscussionAdrResponse,
  CreateDiscussionSessionRequest,
  DiscussionAdrDraftResponse,
  DiscussionPlanHandoffResponse,
  DiscussionScheduleHandoffResponse,
  DiscussionSessionResponse,
} from '../../src/renderer/api/types';
import {
  DiscussionRoom,
  type DiscussionPlannedExecutionPayload,
  type DiscussionRoomClient,
  type DiscussionRoomHandle,
  type DiscussionSessionSnapshot,
} from '../../src/renderer/components/center/DiscussionRoom';
import { makePlanningHarness } from '../helpers/discussionFixtures';

function makeCompletedSession(req: CreateDiscussionSessionRequest): DiscussionSessionResponse {
  const now = 1_700_000_000_000;
  return {
    sessionId: 'disc-frameless-1',
    requestId: req.requestId ?? 'req-frameless-1',
    title: req.goal.slice(0, 48),
    goal: req.goal,
    presetId: req.presetId ?? 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'completed',
    workspaceId: req.workspaceId ?? 'ws-1',
    workspaceName: req.workspaceName ?? 'heterarchy-page',
    workspacePath: req.workspacePath ?? '/Users/dev/herterarchy/heterarchy-page',
    models: req.models,
    attachedSkills: req.attachedSkills,
    enableWebSearch: req.enableWebSearch,
    roundCounter: 2,
    maxRounds: req.maxRounds ?? 2,
    steps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        blindParallel: false,
        convergenceGate: false,
        isSteering: false,
        shortLabel: '1R A',
        title: '참가자 A 1R',
        instruction: '초안',
        status: 'completed',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        blindParallel: false,
        convergenceGate: false,
        isSteering: false,
        shortLabel: '1R B',
        title: '참가자 B 1R',
        instruction: '반론',
        status: 'completed',
      },
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        blindParallel: false,
        convergenceGate: true,
        isSteering: false,
        shortLabel: '결론',
        title: '중재자 최종 종합',
        instruction: '결론 도출',
        status: 'completed',
      },
    ],
    activeStep: null,
    turns: [
      {
        turnSeq: 1,
        role: 'a',
        model: req.models.a.id,
        stepLabel: '1R A',
        roundIndex: 1,
        isSteering: false,
        text: '`src/renderer/components/center/DiscussionHandoffPanel.tsx`의 과도한 박스를 제거합니다.',
        jobId: 'job-a-1',
        latencyMs: 800,
        createdAtMs: now,
        reasoningSummary: null,
        events: [],
      },
      {
        turnSeq: 2,
        role: 'b',
        model: req.models.b.id,
        stepLabel: '1R B',
        roundIndex: 1,
        isSteering: false,
        text: '`src/renderer/components/center/DiscussionLongTermMemoryFlow.tsx`에서 장기기억 박제 애니메이션을 제공합니다.',
        jobId: 'job-b-1',
        latencyMs: 900,
        createdAtMs: now + 500,
        reasoningSummary: null,
        events: [],
      },
      {
        turnSeq: 3,
        role: 'moderator',
        model: req.models.moderator.id,
        stepLabel: '결론',
        roundIndex: 2,
        isSteering: false,
        text: '결론: 첫 화면에서 세그먼트 토글로 계획 전환과 장기기억 각인을 매끄럽게 오갑니다.',
        jobId: 'job-mod-final',
        latencyMs: 1100,
        createdAtMs: now + 1000,
        reasoningSummary: null,
        events: [],
      },
    ],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: now,
    stepStartedAtMs: null,
    createdAtMs: now,
    updatedAtMs: now + 2000,
  };
}

function makePlanResponse(
  overrides: Partial<DiscussionPlanHandoffResponse> = {},
): DiscussionPlanHandoffResponse {
  return {
    sessionId: 'disc-frameless-1',
    moderatorModel: 'gpt-6.2-sol',
    planTitle: '프레임리스 실행 전환 및 장기기억 토글 설계',
    planPrompt: '1. 불필요한 카드 박스 제거\n2. 첫 화면 세그먼트 토글 연결',
    recommendedMode: 'dag',
    citedPaths: ['src/renderer/components/center/DiscussionHandoffPanel.tsx'],
    generatedAtMs: 1_700_000_020_000,
    ...overrides,
  };
}

function makeAdrDraft(
  overrides: Partial<DiscussionAdrDraftResponse> = {},
): DiscussionAdrDraftResponse {
  return {
    sessionId: 'disc-frameless-1',
    moderatorModel: 'gpt-6.2-sol',
    title: '프레임리스 포스트 결론 토글 ADR',
    suggestedPath: 'ADR/heterarchy/adr-frameless-toggle.md',
    tags: ['ui', 'alexandria'],
    markdownBody: '## 결정\n첫 화면에서 계획 수립과 장기기억 박제를 토글로 전환합니다.',
    approvalToken: 'tok-frameless-1',
    generatedAtMs: 1_700_000_030_000,
    ...overrides,
  };
}

async function startCompletedDiscussion(topic = '프레임리스 토글 및 ADR 흐름'): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('공통 목표'), topic);
  await user.click(screen.getByRole('button', { name: '토론 시작' }));
  await screen.findByTestId('discussion-post-conclusion-toggle');
  return user;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Frameless Post-Conclusion Mode Toggle, Boxless Planning & Animated Long-Term Memory Flow', () => {
  it('toggles smoothly between Planning and Alexandria Memory on the first screen, preserves edited drafts without modal popups, and launches execution framelessly', async () => {
    let resolvePlan: ((resp: DiscussionPlanHandoffResponse) => void) | undefined;
    const planHandoff = vi.fn<NonNullable<DiscussionRoomClient['planHandoff']>>(
      () =>
        new Promise<DiscussionPlanHandoffResponse>((resolve) => {
          resolvePlan = resolve;
        }),
    );

    const adrDraft = makeAdrDraft();
    const createAdrDraft = vi.fn<NonNullable<DiscussionRoomClient['createAdrDraft']>>(() =>
      Promise.resolve(adrDraft),
    );
    const launchSpy = vi.fn<(payload: DiscussionPlannedExecutionPayload) => Promise<void>>(() =>
      Promise.resolve(),
    );

    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
        Promise.resolve(makePlanningHarness()),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
        Promise.resolve(makeCompletedSession(req)),
      ),
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
      submitIntervention: vi.fn<DiscussionRoomClient['submitIntervention']>(),
      stopSession: vi.fn<DiscussionRoomClient['stopSession']>(),
      getSession: vi.fn<DiscussionRoomClient['getSession']>(),
      planHandoff,
      createAdrDraft,
      commitAdr: vi.fn<NonNullable<DiscussionRoomClient['commitAdr']>>(),
    };

    render(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy-page"
        discussionClient={client}
        onLaunchPlannedExecution={launchSpy}
      />,
    );

    const user = await startCompletedDiscussion();
    const toggle = screen.getByTestId('discussion-post-conclusion-toggle');
    const planningBtn = within(toggle).getByTestId('discussion-start-planning-button');
    const memoryBtn = within(toggle).getByTestId('discussion-adr-draft-button');

    // Clicking Planning triggers planHandoff and renders frameless live inspector.
    await user.click(planningBtn);
    expect(planHandoff).toHaveBeenCalledTimes(1);
    expect(planningBtn.getAttribute('aria-pressed')).toBe('true');

    const inspector = await screen.findByTestId('discussion-live-planning-inspector');
    expect(inspector.className).not.toContain('rounded-2xl border');

    act(() => {
      resolvePlan?.(makePlanResponse());
    });

    const planningStage = await screen.findByTestId('discussion-handoff-planning-stage');
    // Defaults to clean rendered Markdown preview before clicking direct edit.
    expect(within(planningStage).getByTestId('discussion-handoff-markdown-preview').textContent).toContain(
      '불필요한 카드 박스 제거',
    );
    expect(within(planningStage).queryByTestId('discussion-handoff-plan-textarea')).toBeNull();
    await user.click(within(planningStage).getByTestId('discussion-handoff-mode-edit'));
    const planTextarea = within(planningStage).getByTestId<HTMLTextAreaElement>(
      'discussion-handoff-plan-textarea',
    );
    await user.type(planTextarea, '\n3. 사용자 편집 보존 확인');
    expect(planTextarea.value).toContain('3. 사용자 편집 보존 확인');

    // Toggle to Alexandria Memory -> opens inline flow (never a dialog modal!) and drafts ADR once.
    await user.click(memoryBtn);
    expect(memoryBtn.getAttribute('aria-pressed')).toBe('true');
    expect(createAdrDraft).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();

    const memoryForm = await screen.findByTestId('discussion-adr-approval-modal');
    const adrTitleInput = within(memoryForm).getByLabelText<HTMLInputElement>('제목');
    await user.clear(adrTitleInput);
    await user.type(adrTitleInput, '편집 유지 검증 ADR');

    // Defaults to rendered Markdown preview, then toggles to Edit and back to Preview.
    expect(within(memoryForm).getByTestId('discussion-adr-markdown-preview').textContent).toContain(
      '첫 화면에서 계획 수립과 장기기억 박제를 토글로 전환합니다.',
    );
    await user.click(within(memoryForm).getByTestId('discussion-adr-mode-edit'));
    await user.click(within(memoryForm).getByTestId('discussion-adr-mode-preview'));

    // Toggle back to Planning -> preserves plan prompt edit & edit mode WITHOUT re-calling planHandoff!
    await user.click(planningBtn);
    const restoredPlanStage = await screen.findByTestId('discussion-handoff-planning-stage');
    expect(
      within(restoredPlanStage).getByTestId<HTMLTextAreaElement>(
        'discussion-handoff-plan-textarea',
      ).value,
    ).toContain('3. 사용자 편집 보존 확인');
    expect(planHandoff).toHaveBeenCalledTimes(1);

    // Advance to frameless Stage 2 Execution Strip: rendered Markdown preview by default, slots collapsed.
    await user.click(within(restoredPlanStage).getByTestId('discussion-handoff-approve-plan-button'));
    const execStage = await screen.findByTestId('discussion-handoff-execution-stage');
    expect(execStage.textContent).not.toContain('DAG 실행 흐름 예시');
    expect(
      within(execStage).getByTestId('discussion-handoff-exec-markdown-preview').textContent,
    ).toContain('사용자 편집 보존 확인');
    expect(within(execStage).queryByTestId('discussion-handoff-slots-panel')).toBeNull();
    expect(
      within(execStage).getByTestId('discussion-handoff-slots-toggle').getAttribute('aria-expanded'),
    ).toBe('false');

    // Configure GPT 전용 + 5인, then toggle back to Memory and back to Planning -> preserved!
    await user.click(within(execStage).getByRole('button', { name: 'GPT 전용' }));
    await user.click(within(execStage).getByTestId('agent-count-option-5'));

    await user.click(memoryBtn);
    const restoredMemoryForm = await screen.findByTestId('discussion-adr-approval-modal');
    expect(within(restoredMemoryForm).getByLabelText<HTMLInputElement>('제목').value).toBe(
      '편집 유지 검증 ADR',
    );
    expect(createAdrDraft).toHaveBeenCalledTimes(1);

    await user.click(planningBtn);
    const resumedExecStage = await screen.findByTestId('discussion-handoff-execution-stage');
    expect(
      within(resumedExecStage).getByRole('button', { name: 'GPT 전용' }).getAttribute('aria-pressed'),
    ).toBe('true');

    const launchBtn = within(resumedExecStage).getByTestId('discussion-handoff-launch-button');
    expect(launchBtn.textContent).toContain('개발 시작');
    expect(within(resumedExecStage).getByRole('button', { name: '개발 시작 프롬프트 보내기' })).toBe(launchBtn);
    await user.click(launchBtn);

    await waitFor(() => {
      expect(launchSpy).toHaveBeenCalledTimes(1);
    });
    expect(launchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'disc-frameless-1',
        executionMode: 'dag',
        modelMode: 'gpt',
        agentCount: 5,
      }),
    );
  });

  it('animates ADR drafting -> inline approval -> sealing -> sealed receipt with wikilink, and supports AbortController cancellation and sidebar triggerAdrDraft', async () => {
    interface PendingDraft {
      readonly signal: AbortSignal | undefined;
      readonly resolve: (draft: DiscussionAdrDraftResponse) => void;
      readonly reject: (err: unknown) => void;
    }
    const draftCalls: PendingDraft[] = [];
    let resolveCommit: ((resp: CommitDiscussionAdrResponse) => void) | undefined;

    const createAdrDraft = vi.fn<NonNullable<DiscussionRoomClient['createAdrDraft']>>(
      (_sessionId, _req, signal) =>
        new Promise<DiscussionAdrDraftResponse>((resolve, reject) => {
          draftCalls.push({ signal, resolve, reject });
          signal?.addEventListener(
            'abort',
            () => {
              reject(new DOMException('The operation was aborted.', 'AbortError'));
            },
            { once: true },
          );
        }),
    );

    const commitAdr = vi.fn<NonNullable<DiscussionRoomClient['commitAdr']>>(
      () =>
        new Promise<CommitDiscussionAdrResponse>((resolve) => {
          resolveCommit = resolve;
        }),
    );

    const controllerRef = createRef<DiscussionRoomHandle>();
    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
        Promise.resolve(makePlanningHarness()),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
        Promise.resolve(makeCompletedSession(req)),
      ),
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
      submitIntervention: vi.fn<DiscussionRoomClient['submitIntervention']>(),
      stopSession: vi.fn<DiscussionRoomClient['stopSession']>(),
      getSession: vi.fn<DiscussionRoomClient['getSession']>(),
      createAdrDraft,
      commitAdr,
    };

    render(
      <DiscussionRoom
        active
        controllerRef={controllerRef}
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy-page"
        discussionClient={client}
      />,
    );

    const user = await startCompletedDiscussion('ADR 애니메이션 및 취소 흐름');

    // 1) Start drafting -> shows animated 3-phase drafting stage, then cancel via AbortController.
    await user.click(screen.getByTestId('discussion-adr-draft-button'));
    const draftingStage1 = await screen.findByTestId('discussion-adr-drafting-stage');
    expect(within(draftingStage1).getByTestId('discussion-adr-drafting-timer').textContent).toMatch(
      /^\d{2}:\d{2}$/,
    );
    expect(within(draftingStage1).getByTestId('adr-synthesis-phase-1').getAttribute('data-state')).toBe(
      'active',
    );
    expect(draftCalls[0]?.signal?.aborted).toBe(false);

    await user.click(within(draftingStage1).getByTestId('discussion-cancel-adr-draft-btn'));
    expect(draftCalls[0]?.signal?.aborted).toBe(true);
    await waitFor(() => {
      expect(screen.queryByTestId('discussion-adr-drafting-stage')).toBeNull();
    });
    expect(screen.queryByRole('alert')).toBeNull();

    // 2) Draft again after the cancel.
    await user.click(screen.getByTestId('discussion-adr-draft-button'));
    await screen.findByTestId('discussion-adr-drafting-stage');
    expect(screen.getByTestId('discussion-adr-draft-button').getAttribute('aria-pressed')).toBe(
      'true',
    );

    act(() => {
      draftCalls[1]?.resolve(makeAdrDraft());
    });

    // 3) Inline review -> submit -> sealing stage -> sealed receipt + saved badge.
    const reviewForm = await screen.findByTestId('discussion-adr-approval-modal');
    expect(within(reviewForm).getByLabelText<HTMLInputElement>('저장 경로').value).toBe(
      'ADR/heterarchy/adr-frameless-toggle.md',
    );
    const submitBtn = within(reviewForm).getByTestId('discussion-adr-approve-submit');
    expect(submitBtn.textContent).toContain('Alexandria 장기기억에 각인');
    await user.click(submitBtn);

    const sealingStage = await screen.findByTestId('discussion-adr-sealing-stage');
    expect(sealingStage.textContent).toContain('Obsidian Vault 노트 기록 및 해시 검증 중...');

    act(() => {
      resolveCommit?.({
        sessionId: 'disc-frameless-1',
        receipt: {
          noteId: 'note-frameless-1',
          path: 'ADR/heterarchy/adr-frameless-toggle.md',
          contentHash: 'deadbeef1234567890',
          wikilink: '[[adr-frameless-toggle]]',
          savedAtMs: 1_700_000_040_000,
        },
      });
    });

    const receiptStage = await screen.findByTestId('discussion-adr-sealed-receipt');
    expect(receiptStage.textContent).toContain('장기기억 각인 완료');
    expect(receiptStage.textContent).toContain('ADR/heterarchy/adr-frameless-toggle.md');
    expect(receiptStage.textContent).toContain('[[adr-frameless-toggle]]');
    expect(receiptStage.textContent).toContain('deadbeef1234');
    expect(within(receiptStage).getByTestId('discussion-adr-redraft-button')).toBeTruthy();

    const savedBadge = screen.getByTestId('discussion-adr-saved-badge');
    expect(savedBadge.textContent).toContain('Alexandria 보관됨');
  });

  it('keeps a memory draft running while another discussion is open and shows it on return', async () => {
    let draftSignal: AbortSignal | undefined;
    let resolveDraft: ((draft: DiscussionAdrDraftResponse) => void) | undefined;
    const createAdrDraft = vi.fn<NonNullable<DiscussionRoomClient['createAdrDraft']>>(
      (_sessionId, _req, signal) =>
        new Promise<DiscussionAdrDraftResponse>((resolve) => {
          draftSignal = signal;
          resolveDraft = resolve;
        }),
    );
    const controllerRef = createRef<DiscussionRoomHandle>();
    const onSessionChange = vi.fn<(snapshot: DiscussionSessionSnapshot) => void>();
    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
        Promise.resolve(makePlanningHarness()),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
        Promise.resolve(makeCompletedSession(req)),
      ),
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
      submitIntervention: vi.fn<DiscussionRoomClient['submitIntervention']>(),
      stopSession: vi.fn<DiscussionRoomClient['stopSession']>(),
      getSession: vi.fn<DiscussionRoomClient['getSession']>(),
      createAdrDraft,
    };

    render(
      <DiscussionRoom
        active
        controllerRef={controllerRef}
        onSessionChange={onSessionChange}
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy-page"
        discussionClient={client}
      />,
    );

    const user = await startCompletedDiscussion('방을 옮겨도 박제 유지');
    const snapshotA = onSessionChange.mock.calls.at(-1)?.[0];
    expect(snapshotA?.sessionId).toBe('disc-frameless-1');
    if (snapshotA === undefined) {
      return;
    }

    await user.click(screen.getByTestId('discussion-adr-draft-button'));
    await screen.findByTestId('discussion-adr-drafting-stage');

    // Open another discussion: the draft of the first one keeps running, unseen.
    act(() => {
      controllerRef.current?.restoreSession({
        ...snapshotA,
        sessionId: 'disc-other-2',
        requestId: 'req-other-2',
      });
    });
    expect(draftSignal?.aborted).toBe(false);
    expect(screen.queryByTestId('discussion-adr-drafting-stage')).toBeNull();

    // It finishes while the other discussion is on screen, and is there on return.
    act(() => {
      resolveDraft?.(makeAdrDraft());
    });
    expect(screen.queryByTestId('discussion-adr-approval-modal')).toBeNull();
    act(() => {
      controllerRef.current?.restoreSession(snapshotA);
    });
    const reviewForm = await screen.findByTestId('discussion-adr-approval-modal');
    expect(within(reviewForm).getByLabelText<HTMLInputElement>('저장 경로').value).toBe(
      'ADR/heterarchy/adr-frameless-toggle.md',
    );
  });

  it('keeps the schedule draft of one discussion while another discussion drafts its own', async () => {
    interface PendingSchedule {
      readonly sessionId: string;
      readonly signal: AbortSignal | undefined;
      readonly resolve: (draft: DiscussionScheduleHandoffResponse) => void;
    }
    const pending: PendingSchedule[] = [];
    const createScheduleHandoff = vi.fn<NonNullable<DiscussionRoomClient['createScheduleHandoff']>>(
      (sessionId, _req, signal) =>
        new Promise<DiscussionScheduleHandoffResponse>((resolve) => {
          pending.push({ sessionId, signal, resolve });
        }),
    );
    const controllerRef = createRef<DiscussionRoomHandle>();
    const onSessionChange = vi.fn<(snapshot: DiscussionSessionSnapshot) => void>();
    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
        Promise.resolve(makePlanningHarness()),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
        Promise.resolve(makeCompletedSession(req)),
      ),
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
      submitIntervention: vi.fn<DiscussionRoomClient['submitIntervention']>(),
      stopSession: vi.fn<DiscussionRoomClient['stopSession']>(),
      getSession: vi.fn<DiscussionRoomClient['getSession']>(),
      createScheduleHandoff,
    };

    render(
      <DiscussionRoom
        active
        controllerRef={controllerRef}
        onSessionChange={onSessionChange}
        onCreateSchedule={() => Promise.resolve(undefined)}
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy-page"
        discussionClient={client}
      />,
    );

    const user = await startCompletedDiscussion('방을 옮겨도 스케줄 초안 유지');
    const snapshotA = onSessionChange.mock.calls.at(-1)?.[0];
    if (snapshotA === undefined) {
      expect(snapshotA).toBeDefined();
      return;
    }

    await user.click(screen.getByTestId('discussion-schedule-handoff-button'));
    await screen.findByTestId('discussion-schedule-handoff-loading');

    act(() => {
      controllerRef.current?.restoreSession({
        ...snapshotA,
        sessionId: 'disc-other-2',
        requestId: 'req-other-2',
      });
    });
    await user.click(await screen.findByTestId('discussion-schedule-handoff-button'));
    await waitFor(() => {
      expect(pending).toHaveLength(2);
    });
    expect(pending[1]?.sessionId).toBe('disc-other-2');
    expect(pending[0]?.signal?.aborted).toBe(false);

    act(() => {
      pending[0]?.resolve({
        sessionId: 'disc-frameless-1',
        moderatorModel: 'gpt-6.2-sol',
        scheduleTitle: '주간 점검 회의',
        recommendedActionKind: 'discussion',
        triggerKind: 'cron',
        cronExpression: '0 9 * * 1',
        offsetMinutes: null,
        agendaPrompt: '지난 결론의 후속 조치를 점검합니다.',
        discussionMaxRounds: 3,
        dagWriteAccess: false,
        injectPriorSummary: true,
        requiresCeoApproval: false,
        escalationReason: null,
        generatedAtMs: 1_700_000_050_000,
      });
    });
    act(() => {
      controllerRef.current?.restoreSession(snapshotA);
    });
    const title = await screen.findByTestId<HTMLInputElement>('discussion-schedule-title-input');
    expect(title.value).toBe('주간 점검 회의');
  });

  it('exposes DAG handoff Coordinator & positive allowed-model pool upfront and syncs Coordinator with Slot 1', async () => {
    const launchSpy = vi.fn<(payload: DiscussionPlannedExecutionPayload) => Promise<void>>(() =>
      Promise.resolve(),
    );

    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
        Promise.resolve(makePlanningHarness()),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
        Promise.resolve(makeCompletedSession(req)),
      ),
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
      submitIntervention: vi.fn<DiscussionRoomClient['submitIntervention']>(),
      stopSession: vi.fn<DiscussionRoomClient['stopSession']>(),
      getSession: vi.fn<DiscussionRoomClient['getSession']>(),
      planHandoff: vi.fn<NonNullable<DiscussionRoomClient['planHandoff']>>(() =>
        Promise.resolve(makePlanResponse({ recommendedMode: 'dag' })),
      ),
      createAdrDraft: vi.fn<NonNullable<DiscussionRoomClient['createAdrDraft']>>(() =>
        Promise.resolve(makeAdrDraft()),
      ),
      commitAdr: vi.fn<NonNullable<DiscussionRoomClient['commitAdr']>>(),
    };

    render(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy-page"
        discussionClient={client}
        onLaunchPlannedExecution={launchSpy}
      />,
    );

    const user = await startCompletedDiscussion('DAG Coordinator 동기화 검증');
    await user.click(screen.getByTestId('discussion-start-planning-button'));
    const planStage = await screen.findByTestId('discussion-handoff-planning-stage');
    await user.click(within(planStage).getByTestId('discussion-handoff-approve-plan-button'));

    const execStage = await screen.findByTestId('discussion-handoff-execution-stage');

    // 1) Coordinator ModelEffectPicker & positive '사용할 모델' toggle are visible upfront without expanding slots
    const coordStrip = within(execStage).getByTestId('discussion-handoff-coordinator-strip');
    expect(coordStrip.textContent).toContain('Coordinator 모델');
    expect(
      within(coordStrip).getByTestId('handoff-dag-coordinator-model-effect-trigger').textContent,
    ).toContain('GPT-6.2 Astra');
    const poolToggle = within(coordStrip).getByTestId('discussion-handoff-model-pool-toggle');
    expect(poolToggle.textContent).toContain('사용할 모델');

    // 2) Expanding slots and setting #01 @coordinator to Gemini 4 Carbon syncs Coordinator bar trigger
    await user.click(within(execStage).getByTestId('discussion-handoff-slots-toggle'));
    const slot1Select = within(execStage).getByLabelText<HTMLSelectElement>('Slot 1 모델');
    await user.selectOptions(slot1Select, 'gemini-4-carbon');
    expect(
      within(coordStrip).getByTestId('handoff-dag-coordinator-model-effect-trigger').textContent,
    ).toContain('Gemini 4 Carbon');

    // 3) Positive '사용할 모델' pool lets user uncheck specific models and passes excludedModelIds + Carbon Coordinator on launch
    await user.click(within(execStage).getByTestId('discussion-handoff-model-pool-toggle'));
    const poolPanel = within(execStage).getByTestId('discussion-handoff-model-pool-panel');
    const solChip = within(poolPanel).getByTestId('handoff-allow-model-gpt-6.2-sol');
    expect(solChip.getAttribute('aria-pressed')).toBe('true');
    await user.click(solChip);
    expect(solChip.getAttribute('aria-pressed')).toBe('false');

    await user.click(within(execStage).getByTestId('discussion-handoff-launch-button'));
    await waitFor(() => {
      expect(launchSpy).toHaveBeenCalledTimes(1);
    });
    const launchedPayload = launchSpy.mock.calls[0]?.[0];
    expect(launchedPayload?.executionMode).toBe('dag');
    expect(launchedPayload?.excludedModelIds).toEqual(['gpt-6.2-sol']);
    expect(launchedPayload?.selection.modelId).toBe('gemini-4-carbon');
    expect(launchedPayload?.selection.provider).toBe('agy');
    expect(launchedPayload?.selection.effect).toBe('high');
  });
});
