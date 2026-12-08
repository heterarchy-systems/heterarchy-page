import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  classifyDagRunLifecycle,
  classifyDraftExecutionLifecycle,
  classifyDraftThreadStatus,
  type DagRunLifecycleInput,
  type DagRunLifecycleState,
} from '../../src/renderer/api/dagRunLifecycleAuthority';
import { ActiveThreadStream } from '../../src/renderer/components/center/ActiveThreadStream';
import { canReuseActiveDraftTurn } from '../../src/renderer/components/center/chatThreadIsolation';
import {
  LONG_PASTE_CHAR_THRESHOLD,
  LONG_PASTE_LINE_THRESHOLD,
  MAX_COMPOSER_ATTACHMENTS_BYTES,
  shouldConvertPasteToAttachment,
} from '../../src/renderer/components/center/composerDocumentAttachments';
import { DiscussionArenaInterventionBox } from '../../src/renderer/components/center/DiscussionArenaInterventionBox';
import { FloatingComposer } from '../../src/renderer/components/center/FloatingComposer';
import { cancelActiveSubmissionRun } from '../../src/renderer/components/center/executionRunControl';
import { ThreadSubmissionRegistry } from '../../src/renderer/components/center/threadSubmissionRegistry';
import {
  findThreadSummaryByNotificationTarget,
  notifyChatReplyIfLongOrUnfocused,
  notifyExecutionOutcome,
} from '../../src/renderer/components/center/executionNotifications';
import { finalizeNativeCardAndNotify } from '../../src/renderer/components/center/dagOutcomeFinalization';
import {
  buildInThreadDagFollowupMessage,
  resolveChatSubmissionDraft,
} from '../../src/renderer/components/center/threadChatContinuity';
import type { DraftThreadTurn } from '../../src/renderer/components/center/scheduledNavigation';
import { extractDagUserDecision } from '../../src/renderer/components/common/dagUserDecisionUtils';
import { ThreadExecutionStatusBadge } from '../../src/renderer/components/sidebar/ThreadAgeLabel';
import type {
  ActiveThreadView,
  ChatOrchestrationCardView,
  DagRunView,
  ThreadSummary,
} from '../../src/renderer/components/types/uiModels';
import { defaultNotificationCenterStore } from '../../src/renderer/stores/notificationCenterStore';

function makeDagRun(overrides: Partial<DagRunView> = {}): DagRunView {
  return {
    dagRunId: 'run-r35',
    workspaceId: 'ws-1',
    title: 'Round 35 Audit Run',
    state: 'ACTIVE',
    requiredVerifierQuorum: 1,
    totalTurnsUsed: 3,
    maxTotalTurns: 24,
    committedSeenWatermark: 2,
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementId: null,
    settledFileCount: null,
    outboxSequence: null,
    members: [
      {
        memberId: 'm-coord',
        rosterName: 'coordinator',
        roleKind: 'COORDINATOR',
        workspaceMode: 'INHERIT',
        worktreePath: null,
        memberState: 'WAITING',
        profileId: 'p-coord',
        modelLabel: 'Codex',
        committedSeenSeq: 2,
        inflightTargetSeq: 2,
        activeSnapshotId: null,
        turnsUsed: 2,
      },
      {
        memberId: 'm-ver',
        rosterName: 'verifier',
        roleKind: 'VERIFIER',
        workspaceMode: 'INHERIT',
        worktreePath: null,
        memberState: 'WAITING',
        profileId: 'p-ver',
        modelLabel: 'Claude',
        committedSeenSeq: 2,
        inflightTargetSeq: 2,
        activeSnapshotId: null,
        turnsUsed: 1,
      },
    ],
    events: [],
    verdicts: [],
    ...overrides,
  };
}

function makeActiveCard(overrides: Partial<ChatOrchestrationCardView> = {}): ChatOrchestrationCardView {
  return {
    mode: 'dag',
    runId: 'run-r35',
    title: 'Round 35 Audit Run',
    agentCount: 2,
    topologyLabelKey: 'dag.liveSync.dagTopology',
    modelLabel: 'Codex',
    effectLabel: 'high',
    state: 'ACTIVE',
    agents: [
      {
        agentId: 'm-coord',
        handle: '@coordinator',
        roleBadge: 'COORDINATOR',
        stageLabel: 'Coordinator',
        objective: 'Orchestrate DAG waves',
        modelLabel: 'Codex',
        status: 'DONE',
      },
      {
        agentId: 'm-ver',
        handle: '@verifier',
        roleBadge: 'VERIFIER',
        stageLabel: 'Verifier',
        objective: 'Verify work',
        modelLabel: 'Claude',
        status: 'DONE',
      },
    ],
    ...overrides,
  };
}

const DECISION_FENCE_REPORT = [
  '실증 근거 검증이 끝나지 않아 사용자 결정이 필요합니다.',
  '',
  '```dag-user-decision',
  JSON.stringify({
    title: '배포 범위 및 검증 기준 확인',
    summary: '다음 두 항목을 선택해 주시면 DAG 실행을 재개하겠습니다.',
    questions: [
      {
        id: 'scope',
        question: '어느 범위까지 포함해 재검증할까요?',
        options: ['핵심 API만 재검증', '전체 통합 스위트 재실행'],
      },
    ],
  }),
  '```',
].join('\n');

describe('Round 35 — DAG run completion honesty, notifications, thread continuity, cancel, and long-paste cards', () => {
  beforeEach(() => {
    defaultNotificationCenterStore.clearAll();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('classifies run lifecycle from authoritative backend driverStatus and terminalDisposition without prose regexes', () => {
    const idle = makeDagRun().members;
    const unstarted = idle.map((m) => ({ ...m, turnsUsed: 0 }));
    expect(
      classifyDagRunLifecycle({ state: 'ACTIVE', members: idle, events: [], driverStatus: 'RUNNING' }),
    ).toBe('running');
    expect(
      classifyDagRunLifecycle({ state: 'ACTIVE', members: idle, events: [], driverStatus: 'PAUSED' }),
    ).toBe('terminated');
    expect(
      classifyDagRunLifecycle({
        state: 'ACTIVE',
        members: unstarted,
        events: [],
        driverStatus: 'IDLE',
        terminalDisposition: null,
      }),
    ).toBe('running');
    expect(
      classifyDagRunLifecycle({
        state: 'ACTIVE',
        members: idle,
        events: [],
        driverStatus: 'IDLE',
        terminalDisposition: 'NEEDS_USER_DECISION',
      }),
    ).toBe('needs_decision');
    expect(
      classifyDagRunLifecycle({
        state: 'ACTIVE',
        members: idle,
        events: [],
        driverStatus: 'IDLE',
        terminalDisposition: 'HOLD_UNRESOLVED',
      }),
    ).toBe('incomplete');
  });

  it('dagRunLifecycleAuthority never reports an unsettled run as completed and ignores client prose heuristics', () => {
    const idle = makeDagRun().members;
    const coordinatorPost = (body: string, authorName = 'coordinator') => [
      { seq: 9, authorName, body },
    ];
    const runRows: readonly (readonly [string, DagRunLifecycleInput, DagRunLifecycleState])[] = [
      ['SETTLED', { state: 'SETTLED', members: idle, events: [] }, 'completed'],
      ['ABORTED', { state: 'ABORTED', members: idle, events: [] }, 'terminated'],
      [
        'ACTIVE + working member',
        { state: 'ACTIVE', members: idle.map((m) => ({ ...m, memberState: 'WORKING' as const })), events: [] },
        'running',
      ],
      [
        'idle + authoritative NEEDS_USER_DECISION',
        {
          state: 'ACTIVE',
          members: idle,
          events: coordinatorPost(DECISION_FENCE_REPORT),
          driverStatus: 'IDLE',
          terminalDisposition: 'NEEDS_USER_DECISION',
        },
        'needs_decision',
      ],
      [
        'idle + authoritative HOLD_UNRESOLVED',
        {
          state: 'ACTIVE',
          members: idle,
          events: coordinatorPost('[hold] 최종 납품 보류 — 검증 미충족'),
          driverStatus: 'IDLE',
          terminalDisposition: 'HOLD_UNRESOLVED',
        },
        'incomplete',
      ],
      [
        'idle + untagged prose without server disposition stays incomplete',
        { state: 'ACTIVE', members: idle, events: coordinatorPost(DECISION_FENCE_REPORT) },
        'incomplete',
      ],
      [
        'idle + delivered text but never settled',
        { state: 'ACTIVE', members: idle, events: coordinatorPost('[done] 모든 검증 통과') },
        'incomplete',
      ],
    ];
    for (const [label, input, expected] of runRows) {
      expect([label, classifyDagRunLifecycle(input)]).toEqual([label, expected]);
    }

    const absentFromHistory: DraftThreadTurn = {
      threadId: 'thread-absent',
      workspaceId: 'ws-1',
      title: 'Unsettled DAG Run',
      promptText: 'audit',
      attachedSkillIds: [],
      assistantIntro: '',
      microActions: [],
      executionMode: 'dag',
      dagRunId: 'run-missing',
      messages: [],
      awaitingReply: false,
    };
    expect(classifyDraftExecutionLifecycle(absentFromHistory, undefined)).toBe('incomplete');
    expect(classifyDraftThreadStatus(absentFromHistory, undefined)).toBe('incomplete');
    const completedCardDraft: DraftThreadTurn = {
      ...absentFromHistory,
      messages: [{ id: 'u-1', role: 'user', content: 'run', orchestrationCard: makeActiveCard({ state: 'COMPLETED' }) }],
    };
    expect(classifyDraftExecutionLifecycle(completedCardDraft, 'needs_decision')).toBe('needs_decision');

    const unsettledDagCard = finalizeNativeCardAndNotify({
      nativeCard: makeActiveCard({ mode: 'dag', runId: 'dag-unsettled' }),
      aborted: false,
      observedDisposition: null,
      settledStateSeen: false,
      title: 'Unsettled DAG',
      threadId: 'thread-dag-1',
    });
    expect(unsettledDagCard?.state).toBe('HOLD');
  });

  it('renders warning badges instead of false green checkmarks and submits DagUserDecisionCard choices', () => {
    const decisionThread: ThreadSummary = {
      id: 'exec-run-dec',
      workspaceId: 'ws-1',
      goalId: null,
      dagRunId: 'run-dec',
      kind: 'execution',
      executionMode: 'dag',
      status: 'needs_decision',
      title: 'Decision DAG Run',
      relativeAge: 'now',
      unread: true,
      branchName: 'main',
    };
    const { rerender } = render(
      <ThreadExecutionStatusBadge thread={decisionThread} isExecution={true} />,
    );
    expect(screen.getByTestId('thread-decision-badge-exec-run-dec')).toBeTruthy();
    expect(screen.queryByTestId('thread-completed-check-exec-run-dec')).toBeNull();

    rerender(
      <ThreadExecutionStatusBadge
        thread={{ ...decisionThread, id: 'exec-run-hold', status: 'incomplete' }}
        isExecution={true}
      />,
    );
    expect(screen.getByTestId('thread-hold-badge-exec-run-hold')).toBeTruthy();
    expect(screen.queryByTestId('thread-completed-check-exec-run-hold')).toBeNull();

    const submittedReplies: string[] = [];
    const activeThread: ActiveThreadView = {
      threadId: 'exec-run-dec',
      title: 'Decision DAG Run',
      promptText: '배포 전 점검해 줘',
      attachedSkillIds: [],
      assistantIntro: '',
      microActions: [],
      awaitingReply: false,
      messages: [
        {
          id: 'u-1',
          role: 'user',
          content: '배포 전 점검해 줘',
          orchestrationCard: makeActiveCard({ state: 'NEEDS_DECISION' }),
        },
        {
          id: 'a-1',
          role: 'assistant',
          speakerLabel: '@coordinator · #3',
          content: DECISION_FENCE_REPORT,
        },
      ],
      stream: {
        streamKey: 'exec-run-dec',
        snapshotId: null,
        text: '',
        offset: 0,
        isCompleted: false,
        isStreaming: false,
        statusLabel: 'IDLE',
        errorMessage: null,
      },
      inlineProgress: {
        completedSteps: 2,
        totalSteps: 2,
        activeWorkers: 0,
        activeVerifiers: 1,
        runState: 'NEEDS_DECISION',
      },
    };

    expect(extractDagUserDecision(DECISION_FENCE_REPORT)?.questions[0]?.options.length).toBe(2);

    render(
      <ActiveThreadStream
        thread={activeThread}
        onOpenFileDiff={() => undefined}
        onOpenDagTab={() => undefined}
        onSubmitDagUserDecision={(reply) => {
          submittedReplies.push(reply);
        }}
      />,
    );

    expect(screen.queryByText(/전체 완료/)).toBeNull();
    expect(screen.queryByText(/```dag-user-decision/)).toBeNull();
    expect(screen.getByTestId('dag-user-decision-card')).toBeTruthy();

    fireEvent.click(screen.getByTestId('decision-option-scope-1'));
    fireEvent.change(screen.getByTestId('decision-custom-note'), {
      target: { value: 'CI 캐시 정리 후 실행해 주세요.' },
    });
    fireEvent.click(screen.getByTestId('dag-user-decision-submit'));

    expect(submittedReplies).toHaveLength(1);
    expect(submittedReplies[0]).toContain('전체 통합 스위트 재실행');
    expect(submittedReplies[0]).toContain('CI 캐시 정리 후 실행해 주세요.');
  });

  it('dispatches completion/decision/hold/chat notifications and resolves thread click targets', async () => {
    notifyExecutionOutcome({
      disposition: 'DELIVERED',
      title: 'DAG Done',
      targetThreadId: 'exec-run-done',
      runId: 'run-done',
    });
    notifyExecutionOutcome({
      disposition: 'NEEDS_USER_DECISION',
      title: 'DAG Decision',
      targetThreadId: 'exec-run-dec',
      runId: 'run-dec',
    });
    notifyExecutionOutcome({
      disposition: 'HOLD_UNRESOLVED',
      title: 'DAG Hold',
      targetThreadId: 'exec-run-hold',
      runId: 'run-hold',
    });
    notifyExecutionOutcome({
      disposition: 'FAILED',
      title: 'DAG Error',
      targetThreadId: 'exec-run-err',
      runId: 'run-err',
    });
    notifyExecutionOutcome({
      disposition: 'ABORTED',
      title: 'DAG Aborted',
      targetThreadId: 'exec-run-abort',
      runId: 'run-abort',
    });

    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    notifyChatReplyIfLongOrUnfocused({
      title: 'Short Chat',
      targetThreadId: 'thread-short',
      turnId: 'turn-short',
      elapsedMs: 1_200,
    });
    notifyChatReplyIfLongOrUnfocused({
      title: 'Long Chat',
      targetThreadId: 'thread-long',
      turnId: 'turn-long',
      elapsedMs: 18_000,
    });

    await vi.waitFor(() => {
      const items = defaultNotificationCenterStore.getSnapshot().items;
      expect(items.find((i) => i.targetSessionId === 'exec-run-done')?.tone).toBe('success');
      expect(items.find((i) => i.targetSessionId === 'exec-run-dec')?.tone).toBe('warning');
      expect(items.find((i) => i.targetSessionId === 'exec-run-hold')?.tone).toBe('warning');
      expect(items.find((i) => i.targetSessionId === 'exec-run-err')?.tone).toBe('error');
      expect(items.find((i) => i.targetSessionId === 'exec-run-abort')).toBeUndefined();
      expect(items.find((i) => i.targetSessionId === 'thread-short')).toBeUndefined();
      expect(items.find((i) => i.targetSessionId === 'thread-long')?.tone).toBe('info');
    });

    const candidateSummary: ThreadSummary = {
      id: 'exec-run-done',
      workspaceId: 'ws-1',
      goalId: null,
      dagRunId: 'run-done',
      kind: 'execution',
      executionMode: 'dag',
      status: 'completed',
      title: 'DAG Done',
      relativeAge: 'now',
      unread: false,
      branchName: 'main',
    };
    expect(
      findThreadSummaryByNotificationTarget({
        targetId: 'exec-run-done',
        allThreadLists: [[candidateSummary]],
      })?.id,
    ).toBe('exec-run-done');
    expect(
      findThreadSummaryByNotificationTarget({
        targetId: 'run-done',
        allThreadLists: [[candidateSummary]],
      })?.id,
    ).toBe('exec-run-done');
  });

  it('keeps chat follow-ups inside the same DAG thread and attaches bounded handoff context once', () => {
    const nativeDraft: DraftThreadTurn = {
      threadId: 'exec-run-same',
      workspaceId: 'ws-1',
      title: 'API Refactor DAG',
      promptText: '결제 API 리팩터링해 줘',
      attachedSkillIds: [],
      assistantIntro: '',
      microActions: [],
      executionMode: 'dag',
      dagRunId: 'run-same',
      parentThreadId: 'disc-parent-1',
      messages: [
        { id: 'u-1', role: 'user', content: '결제 API 리팩터링해 줘' },
        {
          id: 'a-1',
          role: 'assistant',
          speakerLabel: '@coordinator · #5',
          content: '결제 API 컨트롤러 분리와 계약 테스트를 완료했습니다.',
        },
      ],
      awaitingReply: false,
    };

    expect(
      canReuseActiveDraftTurn({
        submissionKind: 'chat',
        forceNewThread: false,
        centerView: 'thread',
        activeDraftTurn: nativeDraft,
      })?.threadId,
    ).toBe('exec-run-same');
    expect(
      canReuseActiveDraftTurn({
        submissionKind: 'chat',
        forceNewThread: true,
        centerView: 'thread',
        activeDraftTurn: nativeDraft,
      }),
    ).toBeNull();

    const hydratedActive: ActiveThreadView = {
      threadId: 'run-hydrated',
      title: 'Hydrated DAG',
      promptText: '원래 지시 내용',
      attachedSkillIds: [],
      assistantIntro: '',
      microActions: [],
      messages: [
        { id: 'h-u', role: 'user', content: '원래 지시 내용' },
        { id: 'h-a', role: 'assistant', speakerLabel: '@coordinator · #2', content: '검증 요약 본문' },
      ],
      stream: {
        streamKey: 'run-hydrated',
        snapshotId: null,
        text: '',
        offset: 0,
        isCompleted: false,
        isStreaming: false,
        statusLabel: 'IDLE',
        errorMessage: null,
      },
      inlineProgress: null,
    };
    const hydratedSummary: ThreadSummary = {
      id: 'exec-run-hydrated',
      workspaceId: 'ws-1',
      goalId: null,
      dagRunId: 'run-hydrated',
      parentThreadId: 'disc-42',
      kind: 'execution',
      executionMode: 'dag',
      status: 'completed',
      title: 'Hydrated DAG',
      relativeAge: 'now',
      unread: false,
      branchName: 'main',
    };

    const resolvedTarget = resolveChatSubmissionDraft({
      submissionKind: 'chat',
      forceNewThread: false,
      centerView: 'thread',
      replacedDraft: null,
      activeDraftTurn: null,
      resolvedActiveThread: hydratedActive,
      activeThreadSummary: hydratedSummary,
      consoleItemMetaByKey: new Map(),
      fallbackWorkspaceId: 'ws-1',
    });
    expect(resolvedTarget.reusableTurn).toBeNull();
    expect(resolvedTarget.promotedDraft?.threadId).toBe('exec-run-hydrated');
    expect(resolvedTarget.promotedDraft?.parentThreadId).toBe('disc-42');
    expect(resolvedTarget.promotedDraft?.dagRunId).toBe('run-hydrated');
    expect(resolvedTarget.promotedDraft?.messages).toHaveLength(2);

    const firstFollowup = buildInThreadDagFollowupMessage({
      userContent: '변경된 파일 목록만 짧게 요약해 줘',
      priorDraft: nativeDraft,
    });
    expect(firstFollowup).toContain('[이전 DAG 실행 결과 컨텍스트]');
    expect(firstFollowup).toContain('결제 API 리팩터링해 줘');
    expect(firstFollowup).toContain('결제 API 컨트롤러 분리와 계약 테스트를 완료했습니다.');
    expect(firstFollowup).toContain('변경된 파일 목록만 짧게 요약해 줘');

    const secondFollowup = buildInThreadDagFollowupMessage({
      userContent: '테스트 명령어도 알려줘',
      priorDraft: {
        ...nativeDraft,
        messages: [
          ...(nativeDraft.messages ?? []),
          { id: 'c-1', role: 'assistant', content: '이전 일반 대화 응답입니다.' },
        ],
      },
    });
    expect(secondFollowup).toBe('테스트 명령어도 알려줘');
  });

  it('renders stop button while submitting and cleanly cancels active run state', () => {
    const onCancelSubmit = vi.fn();
    render(
      <FloatingComposer
        draftText="작업 중"
        activeWorkspaceName="heterarchy-page"
        branchName="main"
        worktreeIsolated={false}
        approvalMode="approve_for_me"
        executionMode="chat"
        equippedSkillIds={[]}
        skills={[]}
        profiles={[]}
        selectedProfileId={null}
        isSubmitting={true}
        mutationsLocked={false}
        onChangeDraftText={() => undefined}
        onToggleWorktree={() => undefined}
        onCycleApprovalMode={() => undefined}
        onSelectProfile={() => undefined}
        onAttachSkill={() => undefined}
        onRemoveSkill={() => undefined}
        onRunSlashAction={() => undefined}
        onSubmitPrompt={() => Promise.resolve()}
        onCancelSubmit={onCancelSubmit}
      />,
    );

    const stopBtn = screen.getByTestId('composer-stop-button');
    fireEvent.click(stopBtn);
    expect(onCancelSubmit).toHaveBeenCalledTimes(1);

    const submissionRegistry = new ThreadSubmissionRegistry();
    const controller = submissionRegistry.begin({
      threadId: 'thread-run-1',
      mode: 'dag',
      dagRunId: 'run-live-1',
    });
    const unrelatedController = submissionRegistry.begin({
      threadId: 'thread-run-2',
      mode: 'chat',
    });
    expect(controller).not.toBeNull();
    expect(unrelatedController).not.toBeNull();
    submissionRegistry.updateLiveChatStatus('thread-run-1', () => ({
      actionLabel: 'Running',
      detail: 't1',
      textPreview: 'preview-1',
    }));
    submissionRegistry.updateLiveChatStatus('thread-run-2', () => ({
      actionLabel: 'Streaming',
      detail: 't2',
      textPreview: 'preview-2',
    }));
    let drafts: readonly DraftThreadTurn[] = [
      {
        threadId: 'thread-run-1',
        workspaceId: 'ws-1',
        title: 'Live Run',
        promptText: 'run',
        attachedSkillIds: [],
        assistantIntro: '',
        microActions: [],
        executionMode: 'dag',
        dagRunId: 'run-live-1',
        awaitingReply: true,
        messages: [
          {
            id: 'u-1',
            role: 'user',
            content: 'run',
            orchestrationCard: makeActiveCard({ runId: 'run-live-1', state: 'ACTIVE' }),
          },
        ],
      },
      {
        threadId: 'thread-run-2',
        workspaceId: 'ws-1',
        title: 'Concurrent Chat',
        promptText: 'chat',
        attachedSkillIds: [],
        assistantIntro: '',
        microActions: [],
        awaitingReply: true,
        messages: [{ id: 'u-2', role: 'user', content: 'chat' }],
      },
    ];
    const onShutdownDagRun = vi.fn();

    cancelActiveSubmissionRun({
      submissionRegistry,
      targetThreadId: 'thread-run-1',
      setDraftThreads: (updater) => {
        drafts = updater(drafts);
      },
      onShutdownDagRun,
    });

    expect(controller?.signal.aborted).toBe(true);
    expect(submissionRegistry.isThreadSubmitting('thread-run-1')).toBe(false);
    expect(submissionRegistry.getLiveChatStatus('thread-run-1')).toBeNull();
    expect(onShutdownDagRun).toHaveBeenCalledWith('run-live-1');
    expect(drafts[0]?.awaitingReply).toBe(false);
    expect(drafts[0]?.messages?.[0]?.orchestrationCard?.state).toBe('ABORTED');
    // Unrelated concurrent thread remains completely untouched.
    expect(unrelatedController?.signal.aborted).toBe(false);
    expect(submissionRegistry.isThreadSubmitting('thread-run-2')).toBe(true);
    expect(submissionRegistry.getLiveChatStatus('thread-run-2')?.textPreview).toBe('preview-2');
    expect(drafts[1]?.awaitingReply).toBe(true);
  });

  it('auto-converts long pasted text into expandable cards in FloatingComposer and DiscussionArenaInterventionBox', () => {
    expect(MAX_COMPOSER_ATTACHMENTS_BYTES).toBe(512 * 1024);
    expect(LONG_PASTE_CHAR_THRESHOLD).toBe(800);
    expect(LONG_PASTE_LINE_THRESHOLD).toBe(20);
    expect(shouldConvertPasteToAttachment('짧은 텍스트')).toBe(false);

    const longPaste = Array.from(
      { length: 24 },
      (_, idx) => `Line ${String(idx + 1)}: Architecture checklist item for Round 35 verification.`,
    ).join('\n');
    expect(shouldConvertPasteToAttachment(longPaste)).toBe(true);

    let draftValue = '기존 초안';
    const onChangeDraftText = vi.fn((next: string) => {
      draftValue = next;
    });
    render(
      <FloatingComposer
        draftText={draftValue}
        activeWorkspaceName="heterarchy-page"
        branchName="main"
        worktreeIsolated={false}
        approvalMode="approve_for_me"
        executionMode="chat"
        equippedSkillIds={[]}
        skills={[]}
        profiles={[]}
        selectedProfileId={null}
        isSubmitting={false}
        mutationsLocked={false}
        onChangeDraftText={onChangeDraftText}
        onToggleWorktree={() => undefined}
        onCycleApprovalMode={() => undefined}
        onSelectProfile={() => undefined}
        onAttachSkill={() => undefined}
        onRemoveSkill={() => undefined}
        onRunSlashAction={() => undefined}
        onSubmitPrompt={() => Promise.resolve()}
      />,
    );

    const textarea = screen.getByRole('textbox');
    fireEvent.paste(textarea, {
      clipboardData: {
        items: [],
        files: [],
        getData: (type: string) => (type === 'text/plain' ? longPaste : ''),
      },
    });

    expect(screen.getByTestId('composer-attached-file-chip')).toBeTruthy();
    const expandBtn = screen.getByTestId('attachment-expand-to-text-field');
    fireEvent.click(expandBtn);
    expect(onChangeDraftText).toHaveBeenCalledTimes(1);
    expect(draftValue).toContain('기존 초안');
    expect(draftValue).toContain('Line 24: Architecture checklist item');
    expect(screen.queryByTestId('composer-attached-file-chip')).toBeNull();

    cleanup();

    const onSubmitIntervention = vi.fn();
    render(
      <DiscussionArenaInterventionBox
        running={true}
        canRun={true}
        queuedInterventionCount={0}
        onSubmitIntervention={onSubmitIntervention}
      />,
    );

    const arenaInput = screen.getByRole('textbox');
    fireEvent.paste(arenaInput, {
      clipboardData: {
        items: [],
        files: [],
        getData: (type: string) => (type === 'text/plain' ? longPaste : ''),
      },
    });
    expect(screen.getByTestId('composer-attached-file-chip')).toBeTruthy();
    fireEvent.click(screen.getByTestId('attachment-expand-to-text-field'));
    expect(screen.queryByTestId('composer-attached-file-chip')).toBeNull();
    expect(arenaInput).toHaveProperty('value', longPaste);
  });
});
