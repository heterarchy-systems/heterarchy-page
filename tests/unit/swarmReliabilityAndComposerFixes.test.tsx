import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { planAutonomousRecruitment } from '../../src/renderer/api/autonomousSwarmRecruit';
import { classifyVerifierAssessment } from '../../src/renderer/api/autonomousSwarmLoop';
import { runAutonomousSwarmLifecycle } from '../../src/renderer/api/autonomousSwarmDriver';
import { canResumeSwarmRun, resumeComposerSwarmRun } from '../../src/renderer/api/resumeComposerSwarm';
import type { ComposerAgentSlotSpec } from '../../src/renderer/api/runComposerSwarm';
import { buildAutonomousCoordinatorRosterSlot } from '../../src/renderer/api/swarmTurnDispatchPayload';
import { FloatingComposer } from '../../src/renderer/components/center/FloatingComposer';
import { buildDefaultAgentSlots } from '../../src/renderer/components/center/orchestrationPromptBuilders';
import {
  parseActivityId,
  parseAssignmentId,
  parseDagRevision,
  parseGoalId,
  parseNodeId,
  parseProfileId,
  parseProfileRevision,
  parseSnapshotId,
  parseSwarmBoardSeq,
  parseSwarmChannelId,
  parseSwarmMemberId,
  parseSwarmMessageId,
  parseSwarmRevision,
  parseSwarmRunId,
  parseWorkspaceId,
  type SnapshotId,
  type SwarmMemberId,
} from '../../src/shared/ids';
import type { GatewayClient } from '../../src/renderer/api/gatewayClient';

afterEach(() => {
  cleanup();
});

const WS_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const RUN_ID = parseSwarmRunId('22222222-2222-4222-8222-222222222222');
const CH_ID = parseSwarmChannelId('33333333-3333-4333-8333-333333333333');

function ControlledSwarmComposerHarness({
  onSubmit,
  onSlotsChange,
}: {
  readonly onSubmit: (submittedText: string, slots: readonly ComposerAgentSlotSpec[]) => void;
  readonly onSlotsChange?: ((slots: readonly ComposerAgentSlotSpec[]) => void) | undefined;
}): ReactElement {
  const [text, setText] = useState('');
  const [slots, setSlots] = useState<readonly ComposerAgentSlotSpec[]>(() =>
    buildDefaultAgentSlots(7, 'gemini-4-neon', 'extra', []),
  );

  return (
    <FloatingComposer
      draftText={text}
      activeWorkspaceName="herterarchy"
      branchName="main"
      worktreeIsolated={false}
      approvalMode="full_access"
      executionMode="swarm"
      dagAgentCount={3}
      swarmAgentCount={7}
      agentSlots={slots}
      onChangeAgentSlots={(next) => {
        setSlots(next);
        onSlotsChange?.(next);
      }}
      equippedSkillIds={[]}
      skills={[]}
      profiles={[]}
      selectedProfileId={null}
      isSubmitting={false}
      mutationsLocked={false}
      onChangeDraftText={setText}
      onToggleWorktree={() => undefined}
      onCycleApprovalMode={() => undefined}
      onSelectProfile={() => undefined}
      onAttachSkill={() => undefined}
      onRemoveSkill={() => undefined}
      onRunSlashAction={() => undefined}
      onSubmitPrompt={() => {
        onSubmit(text, slots);
        return Promise.resolve();
      }}
    />
  );
}

describe('Swarm recruitment recovery, sibling brief posting, Coordinator subagent toggle, and multi-line mission textarea', () => {
  it('extracts all 5 explicit @worker-1..@worker-5 slices with 2 independent verifiers (ceil(5/4)=2) when maxMembers=8, and caps settleable authors when maxMembers=7', () => {
    const promptWithFiveSlices = [
      'Implement multi-party discussion v0.2 across all repositories.',
      '1. `@worker-1` (`heterarchy-orchestration` catalogs):',
      '   - Implement personas categories and ModeratorSystemPrompt CRUD.',
      '2. `@worker-2` (`heterarchy-orchestration` engine):',
      '   - Implement 0..5 stages and closing reserve budget.',
      '3. `@worker-3` (`heterarchy-gateway` BFF):',
      '   - Fix AC20 skill loader and strict schemas.',
      '4. `@worker-4` (`heterarchy-page` setup UI):',
      '   - Implement Swarm/Discussion setup modals and categories.',
      '5. `@worker-5` (`heterarchy-page` arena UI):',
      '   - Implement live multi-party timeline and 4-axis outcome.',
    ].join('\n');

    const plan8 = planAutonomousRecruitment({
      coordinatorResponse: '코디네이터가 세 저장소를 분석했으며 다섯 경계로 나눕니다.',
      originalPrompt: promptWithFiveSlices,
      maxMembers: 8,
      coordinatorModelId: 'gemini-4-neon',
      coordinatorProvider: 'agy',
      coordinatorEffect: 'extra',
    });

    expect(plan8.usedFallback).toBe(true);
    expect(plan8.members.map((m) => m.rosterName)).toEqual([
      'worker-1',
      'worker-2',
      'worker-3',
      'worker-4',
      'worker-5',
      'verifier-1',
      'verifier-2',
    ]);
    expect(plan8.members[0]?.brief).toContain('ModeratorSystemPrompt CRUD');
    expect(plan8.members[0]?.brief).not.toContain('live multi-party timeline');
    expect(plan8.members[4]?.brief).toContain('live multi-party timeline');
    expect(plan8.members[4]?.brief).not.toContain('ModeratorSystemPrompt CRUD');

    const plan7 = planAutonomousRecruitment({
      coordinatorResponse: '코디네이터가 세 저장소를 분석했으며 다섯 경계로 나눕니다.',
      originalPrompt: promptWithFiveSlices,
      maxMembers: 7,
      coordinatorModelId: 'gemini-4-neon',
      coordinatorProvider: 'agy',
      coordinatorEffect: 'extra',
    });
    expect(plan7.members.filter((m) => m.role === 'worker')).toHaveLength(4);
    expect(plan7.members.filter((m) => m.role === 'verifier')).toHaveLength(1);
  });

  it('requests missing swarm-recruit block via 1 follow-up Coordinator turn and posts EVERY worker brief even when worker-1 mentions @worker-2 in OUT_OF_SCOPE', async () => {
    const coordId = parseSwarmMemberId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const initSnap = parseSnapshotId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    const postedBodies: string[] = [];
    const admittedByRoster = new Map<string, SwarmMemberId>();
    const outputsBySnapshot = new Map<SnapshotId, string>();
    outputsBySnapshot.set(
      initSnap,
      '초기 코드 탐색 요약: 백엔드와 프론트엔드로 나누어 진행하겠습니다.',
    );

    let coordTurnCount = 0;
    const mockClient = {
      getCliSettings: () =>
        Promise.resolve({
          tools: [
            { tool: 'codex', executableValid: true, loginState: 'logged_in' },
            { tool: 'agy', executableValid: true, loginState: 'logged_in' },
          ],
        }),
      listProfiles: () =>
        Promise.resolve([
          {
            profileId: parseProfileId('12121212-1212-4212-8212-121212121212'),
            revision: parseProfileRevision(1),
            displayName: 'Neon',
            cliEngine: 'agy',
            modelId: 'gemini-4-neon',
            reasoning: 'extra',
            retired: false,
            updatedAtMs: 1,
          },
          {
            profileId: parseProfileId('23232323-2323-4323-8323-232323232323'),
            revision: parseProfileRevision(1),
            displayName: 'Sol',
            cliEngine: 'codex',
            modelId: 'gpt-6.1-sol',
            reasoning: 'xhigh',
            retired: false,
            updatedAtMs: 1,
          },
        ]),
      createProfile: vi.fn(({ displayName }: { readonly displayName: string }) =>
        Promise.resolve({
          profile: {
            profileId: parseProfileId(globalThis.crypto.randomUUID()),
            revision: parseProfileRevision(1),
            displayName,
            cliEngine: 'agy',
            modelId: 'gemini-4-neon',
            reasoning: 'high',
            retired: false,
            updatedAtMs: 1,
          },
          replayed: false,
        }),
      ),
      addSwarmMember: vi.fn(
        (_ws: unknown, _run: unknown, req: { readonly memberId: SwarmMemberId; readonly rosterName: string }) => {
          admittedByRoster.set(req.rosterName, req.memberId);
          return Promise.resolve({ memberId: req.memberId, rosterName: req.rosterName });
        },
      ),
      postSwarmMessage: vi.fn((_ws: unknown, _run: unknown, req: { readonly body: string }) => {
        postedBodies.push(req.body);
        const wokenMemberIds: SwarmMemberId[] = [];
        for (const [rName, mId] of admittedByRoster.entries()) {
          if (req.body.includes(`@${rName}`)) {
            wokenMemberIds.push(mId);
          }
        }
        return Promise.resolve({
          messageId: parseSwarmMessageId('cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
          sequence: parseSwarmBoardSeq(postedBodies.length),
          wokenMemberIds,
          coalescedDoorbellMemberIds: [],
        });
      }),
      async *streamSnapshotOutput(_ws: unknown, snapId: SnapshotId) {
        await Promise.resolve();
        const txt = outputsBySnapshot.get(snapId) ?? '';
        yield { type: 'snapshot_prefix' as const, payload: { text: txt } };
        yield { type: 'completed' as const, payload: { exitCode: 0 } };
      },
      inspectSwarmRun: vi.fn(() => Promise.resolve({ members: [] })),
      recordSwarmVerdict: vi.fn(() => Promise.resolve({})),
      convergeSwarmRun: vi.fn(() =>
        Promise.resolve({
          settled: true,
          run: {
            swarmRunId: RUN_ID,
            workspaceId: WS_ID,
            title: 'Test',
            mode: { kind: 'STANDALONE', hybridTarget: null },
            state: 'SETTLED',
            maxMembers: 5,
            maxSpawnDepth: 4,
            maxTotalTurns: 20,
            totalTurnsUsed: 5,
            requiredVerifierQuorum: 1,
            allowWorkerAllMention: false,
            baselineCommitOid: 'a'.repeat(40),
            baselineTreeBlake3Hex: 'b'.repeat(64),
            convergedCommitOid: 'a'.repeat(40),
            convergedTreeBlake3Hex: 'b'.repeat(64),
            convergedDiffDigestHex: 'c'.repeat(64),
            stallNudgeCount: 0,
            settlementRequestId: null,
            revision: parseSwarmRevision(2),
            excludedModels: [],
            createdAtMs: 1,
            updatedAtMs: 2,
            replayed: false,
          },
        }),
      ),
    } as unknown as GatewayClient;

    await runAutonomousSwarmLifecycle({
      client: mockClient,
      workspaceId: WS_ID,
      run: {
        swarmRunId: RUN_ID,
        workspaceId: WS_ID,
        title: 'Test',
        mode: { kind: 'STANDALONE', hybridTarget: null },
        state: 'ACTIVE',
        maxMembers: 5,
        maxSpawnDepth: 4,
        maxTotalTurns: 20,
        totalTurnsUsed: 0,
        requiredVerifierQuorum: 1,
        allowWorkerAllMention: false,
        baselineCommitOid: 'a'.repeat(40),
        baselineTreeBlake3Hex: 'b'.repeat(64),
        convergedCommitOid: null,
        convergedTreeBlake3Hex: null,
        convergedDiffDigestHex: null,
        stallNudgeCount: 0,
        settlementRequestId: null,
        revision: parseSwarmRevision(1),
        excludedModels: [],
        createdAtMs: 1,
        updatedAtMs: 1,
        replayed: false,
      },
      mainChannel: {
        channelId: CH_ID,
        swarmRunId: RUN_ID,
        workspaceId: WS_ID,
        name: 'main',
        purpose: 'main',
        createdByMemberId: null,
        createdAtMs: 1,
      },
      coordinator: {
        memberId: coordId,
        rosterName: 'coordinator',
        role: 'coordinator',
        objective: 'Coordinate',
        provider: 'agy',
        modelId: 'gemini-4-neon',
        effect: 'extra',
      },
      initialCoordinatorSnapshotId: initSnap,
      baseParticipantId: '11111111-1111-4111-8111-111111111111',
      basePrincipal: { kind: 'direct_token', id: '11111111-1111-4111-8111-111111111111' },
      maxMembers: 5,
      maxTotalTurns: 20,
      originalPrompt: 'Implement backend and frontend slices',
      profileByMemberId: new Map(),
      registerPending: () => undefined,
      dispatchMemberTurn: ({ member, snapshotId }) => {
        if (member.rosterName === 'coordinator') {
          coordTurnCount += 1;
          if (coordTurnCount === 2) {
            outputsBySnapshot.set(
              snapshotId,
              [
                '```swarm-recruit',
                JSON.stringify({
                  members: [
                    {
                      rosterName: 'worker-1',
                      role: 'worker',
                      model: 'gemini-4-neon',
                      effect: 'high',
                      allowSubagents: true,
                      brief: 'OWNED_FILES: backend.rs\nOUT_OF_SCOPE: Do NOT touch files owned by @worker-2.\nImplement backend.',
                    },
                    {
                      rosterName: 'worker-2',
                      role: 'worker',
                      model: 'gemini-4-neon',
                      effect: 'high',
                      allowSubagents: false,
                      brief: 'OWNED_FILES: frontend.tsx\nOUT_OF_SCOPE: Do NOT touch files owned by @worker-1.\nImplement frontend.',
                    },
                    {
                      rosterName: 'verifier-1',
                      role: 'verifier',
                      model: 'gpt-6.1-sol',
                      effect: 'xhigh',
                      allowSubagents: false,
                      brief: 'Verify backend.rs and frontend.tsx.',
                    },
                  ],
                }),
                '```',
              ].join('\n'),
            );
          } else if (coordTurnCount >= 3) {
            outputsBySnapshot.set(snapshotId, '최종 완료 요약입니다.');
          }
        } else if (member.rosterName === 'verifier-1') {
          outputsBySnapshot.set(snapshotId, 'VERDICT: APPROVED\nAll checks passed.');
        } else {
          outputsBySnapshot.set(snapshotId, `Completed ${member.rosterName}`);
        }
        return Promise.resolve({
          outcome: 'DONE',
          snapshotId,
          filter: {
            goalId: parseGoalId(RUN_ID),
            dagRevision: parseDagRevision(1),
            nodeId: parseNodeId(RUN_ID),
            assignmentId: parseAssignmentId('55555555-5555-4555-8555-555555555555'),
            attempt: 1,
            activityId: parseActivityId('44444444-4444-4444-8444-444444444444'),
          },
        });
      },
      splitBoardChunks: ({ wakeupHeader, contentBody }) =>
        [wakeupHeader.length > 0 ? `${wakeupHeader}\n${contentBody}` : contentBody],
      observer: { onRun: () => undefined, onOutcome: () => undefined },
      signal: new AbortController().signal,
    });

    // Both @worker-1 AND @worker-2 MUST have received their own dedicated wakeup message on the board!
    const worker1Wakeups = postedBodies.filter((b) => b.startsWith('@worker-1\n'));
    const worker2Wakeups = postedBodies.filter((b) => b.startsWith('@worker-2\n'));
    expect(worker1Wakeups).toHaveLength(1);
    expect(worker2Wakeups).toHaveLength(1);
    expect(worker1Wakeups[0]).toContain('OWNED_FILES: backend.rs');
    expect(worker2Wakeups[0]).toContain('OWNED_FILES: frontend.tsx');
  });

  it('renders Coordinator subagent toggle and multi-line mission textarea in Swarm mode', () => {
    const submitted: { text: string; slots: readonly ComposerAgentSlotSpec[] }[] = [];
    let latestSlots: readonly ComposerAgentSlotSpec[] = [];

    render(
      <ControlledSwarmComposerHarness
        onSubmit={(text, slots) => {
          submitted.push({ text, slots });
        }}
        onSlotsChange={(slots) => {
          latestSlots = slots;
        }}
      />,
    );

    // 1. Coordinator subagent toggle starts OFF and toggles slot 0 allowSubagents -> ON
    const subagentToggle = screen.getByTestId('swarm-coordinator-subagents-toggle');
    expect(subagentToggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(subagentToggle);
    expect(subagentToggle).toHaveAttribute('aria-pressed', 'true');

    const coordRosterSlot = buildAutonomousCoordinatorRosterSlot({
      provider: 'agy',
      modelId: 'gemini-4-neon',
      effect: 'extra',
      agentSlots: latestSlots,
    });
    expect(coordRosterSlot.allowSubagents).toBe(true);

    // 2. Multi-line textarea preserves line breaks and submits on Enter (without Shift)
    const textarea = screen.getByTestId('prompt-composer-textarea');
    expect(textarea.tagName).toBe('TEXTAREA');

    const multiLineMission = '## 필수 조직 구성\n1. worker-1: Rust\n2. worker-2: Gateway';
    fireEvent.change(textarea, { target: { value: multiLineMission } });
    expect(textarea).toHaveValue(multiLineMission);

    // Shift+Enter does NOT submit
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(submitted).toHaveLength(0);

    // Plain Enter submits with full multi-line newlines preserved
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    expect(submitted).toHaveLength(1);
    expect(submitted[0]?.text).toBe(multiLineMission);
  });

  it('classifies Korean repair verdict ("수선이 필요합니다") as failed and drives multi-wave Coordinator re-dispatch without stranding WAKE_QUEUED workers', async () => {
    const defectCheck = classifyVerifierAssessment({
      responseText: 'Page의 현재 타입과 시작 화면 연결은 수선이 필요합니다.',
      workerRosterNames: ['worker-1', 'worker-2'],
      verifierRosterName: 'verifier-1',
    });
    expect(defectCheck.passed).toBe(false);
    expect(defectCheck.fixTargets).toEqual(['worker-1', 'worker-2']);

    const coordId = parseSwarmMemberId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
    const initSnap = parseSnapshotId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1');
    const postedBodies: string[] = [];
    const dispatchLog: string[] = [];
    const admittedByRoster = new Map<string, SwarmMemberId>();
    const outputsBySnapshot = new Map<SnapshotId, string>();
    let settledState: string | null = null;

    outputsBySnapshot.set(
      initSnap,
      [
        'Wave 1 reconnaissance plan.',
        '```swarm-recruit',
        JSON.stringify({
          members: [
            {
              rosterName: 'worker-1',
              role: 'worker',
              model: 'gpt-6.1-sol',
              effect: 'high',
              allowSubagents: false,
              brief: 'OWNED_FILES: [] — reconnaissance only.',
            },
            {
              rosterName: 'verifier-1',
              role: 'verifier',
              model: 'claude-opus-5-5',
              effect: 'high',
              allowSubagents: false,
              brief: 'Verify implementation.',
            },
          ],
        }),
        '```',
      ].join('\n'),
    );

    let coordTurns = 0;
    let workerTurns = 0;
    const mockClient = {
      getCliSettings: vi.fn().mockResolvedValue({
        tools: [
          { tool: 'codex', executableValid: true, loginState: 'logged_in' },
          { tool: 'agy', executableValid: true, loginState: 'logged_in' },
        ],
      }),
      listProfiles: vi.fn().mockResolvedValue([]),
      createProfile: vi.fn().mockImplementation((req: { stableName: string; displayName: string; preferredModel: string; preferredReasoning: string; executionPreference: unknown }) =>
        Promise.resolve({
          profile: {
            profileId: parseProfileId(globalThis.crypto.randomUUID()),
            stableName: req.stableName,
            displayName: req.displayName,
            lifecycleState: 'active',
            preferredModel: req.preferredModel,
            preferredReasoning: req.preferredReasoning,
            baseCapabilities: [],
            executionPreference: req.executionPreference,
            revision: parseProfileRevision(1),
            createdAtMs: 1,
            updatedAtMs: 1,
          },
        }),
      ),
      addSwarmMember: vi.fn().mockImplementation((_ws: unknown, _run: unknown, req: { memberId: SwarmMemberId; rosterName: string }) => {
        admittedByRoster.set(req.rosterName, req.memberId);
        return Promise.resolve({ memberId: req.memberId, rosterName: req.rosterName });
      }),
      postSwarmMessage: vi.fn().mockImplementation((_ws: unknown, _run: unknown, req: { body: string }) => {
        postedBodies.push(req.body);
        const woken: SwarmMemberId[] = [];
        for (const [roster, id] of admittedByRoster.entries()) {
          if (new RegExp(`(^|[^a-z0-9_@])@${roster}\\b`, 'i').test(req.body)) {
            woken.push(id);
          }
        }
        if (/(^|[^a-z0-9_@])@coordinator\b/i.test(req.body)) {
          woken.push(coordId);
        }
        return Promise.resolve({
          message: { messageId: parseSwarmMessageId(globalThis.crypto.randomUUID()), sequence: parseSwarmBoardSeq(postedBodies.length) },
          wokenMemberIds: woken,
          coalescedDoorbellMemberIds: [],
        });
      }),
      inspectSwarmRun: vi.fn().mockResolvedValue({
        members: [{ memberId: coordId, memberState: 'WAKE_QUEUED' }],
      }),
      async *streamSnapshotOutput(_ws: unknown, snapId: SnapshotId) {
        await Promise.resolve();
        const text = outputsBySnapshot.get(snapId) ?? '';
        yield { type: 'snapshot_prefix' as const, payload: { text } };
        yield { type: 'completed' as const, payload: { exitCode: 0 } };
      },
      recordSwarmVerdict: vi.fn().mockResolvedValue({}),
      convergeSwarmRun: vi.fn().mockImplementation(() => {
        settledState = 'SETTLED';
        return Promise.resolve({
          settled: true,
          run: {
            swarmRunId: RUN_ID,
            workspaceId: WS_ID,
            title: 'Multi-wave test',
            mode: { kind: 'STANDALONE', hybridTarget: null },
            state: 'SETTLED',
            maxMembers: 4,
            maxSpawnDepth: 4,
            maxTotalTurns: 20,
            totalTurnsUsed: 6,
            requiredVerifierQuorum: 1,
            allowWorkerAllMention: false,
            baselineCommitOid: 'a'.repeat(40),
            baselineTreeBlake3Hex: 'b'.repeat(64),
            convergedCommitOid: 'a'.repeat(40),
            convergedTreeBlake3Hex: 'b'.repeat(64),
            convergedDiffDigestHex: 'c'.repeat(64),
            stallNudgeCount: 0,
            settlementRequestId: '11111111-1111-4111-8111-111111111111',
            revision: parseSwarmRevision(2),
            excludedModels: [],
            createdAtMs: 1,
            updatedAtMs: 2,
            replayed: false,
          },
        });
      }),
      abortSwarmRun: vi.fn().mockResolvedValue({}),
    } as unknown as GatewayClient;

    await runAutonomousSwarmLifecycle({
      client: mockClient,
      workspaceId: WS_ID,
      run: {
        swarmRunId: RUN_ID,
        workspaceId: WS_ID,
        title: 'Multi-wave test',
        mode: { kind: 'STANDALONE', hybridTarget: null },
        state: 'ACTIVE',
        maxMembers: 4,
        maxSpawnDepth: 4,
        maxTotalTurns: 20,
        totalTurnsUsed: 1,
        requiredVerifierQuorum: 1,
        allowWorkerAllMention: false,
        baselineCommitOid: 'a'.repeat(40),
        baselineTreeBlake3Hex: 'b'.repeat(64),
        convergedCommitOid: null,
        convergedTreeBlake3Hex: null,
        convergedDiffDigestHex: null,
        stallNudgeCount: 0,
        settlementRequestId: null,
        revision: parseSwarmRevision(1),
        excludedModels: [],
        createdAtMs: 1,
        updatedAtMs: 1,
        replayed: false,
      },
      mainChannel: {
        channelId: CH_ID,
        swarmRunId: RUN_ID,
        workspaceId: WS_ID,
        name: 'main',
        purpose: 'main',
        createdByMemberId: null,
        createdAtMs: 1,
      },
      coordinator: {
        memberId: coordId,
        rosterName: 'coordinator',
        role: 'coordinator',
        objective: 'Coordinate',
        provider: 'codex',
        modelId: 'gpt-6-astra',
        effect: 'xhigh',
      },
      initialCoordinatorSnapshotId: initSnap,
      baseParticipantId: '11111111-1111-4111-8111-111111111111',
      basePrincipal: { kind: 'trusted_stdio', id: '' },
      maxMembers: 4,
      maxTotalTurns: 20,
      originalPrompt: 'Implement feature cleanly',
      profileByMemberId: new Map(),
      registerPending: () => undefined,
      dispatchMemberTurn: ({ member, snapshotId }) => {
        dispatchLog.push(member.rosterName);
        if (member.rosterName === 'coordinator') {
          coordTurns += 1;
          if (coordTurns === 2) {
            // Phase 2 implementation order (@mentions @worker-1 with OWNED_FILES!)
            outputsBySnapshot.set(
              snapshotId,
              '@worker-1 — 구현을 시작하세요.\nOWNED_FILES: src/feature.ts\n@verifier-1 — 독립 재검증을 계속하세요.',
            );
          } else if (coordTurns >= 3) {
            outputsBySnapshot.set(
              snapshotId,
              '최종 완료 요약: @worker-1 및 @verifier-1 검증 통과.',
            );
          }
        } else if (member.rosterName === 'worker-1') {
          workerTurns += 1;
          outputsBySnapshot.set(
            snapshotId,
            workerTurns === 1 ? 'Reconnaissance complete.' : 'Implemented src/feature.ts.',
          );
        } else {
          outputsBySnapshot.set(snapshotId, 'VERDICT: APPROVED\nsrc/feature.ts verified.');
        }
        return Promise.resolve({
          outcome: 'DONE',
          snapshotId,
          filter: {
            goalId: parseGoalId(RUN_ID),
            dagRevision: parseDagRevision(1),
            nodeId: parseNodeId(RUN_ID),
            assignmentId: parseAssignmentId('55555555-5555-4555-8555-555555555555'),
            attempt: 1,
          },
        });
      },
      splitBoardChunks: ({ wakeupHeader, contentBody }) =>
        [wakeupHeader.length > 0 ? `${wakeupHeader}\n${contentBody}` : contentBody],
      observer: { onRun: () => undefined, onOutcome: () => undefined },
      signal: new AbortController().signal,
    });

    // Wave 1 (coord -> worker-1 -> verifier-1) -> Coordinator re-dispatch (#2) -> Wave 2 (worker-1 -> verifier-1) -> Final synthesis (#3) -> SETTLED!
    expect(dispatchLog).toEqual([
      'coordinator',
      'worker-1',
      'verifier-1',
      'coordinator',
      'worker-1',
      'verifier-1',
      'coordinator',
    ]);
    expect(settledState).toBe('SETTLED');
    const finalDonePost = postedBodies.find((b) => b.startsWith('[done]\n'));
    expect(finalDonePost).toBeDefined();
    // Terminal [done] summary neutralizes @worker-1 / @verifier-1 so idle members are not woken back to WAKE_QUEUED
    expect(finalDonePost).toContain('`worker-1`');
    expect(finalDonePost).not.toContain('@worker-1');
  });

  it('detects orphaned ACTIVE WAKE_QUEUED runs via canResumeSwarmRun and resumes them to completion', async () => {
    const coordId = parseSwarmMemberId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2');
    const workerId = parseSwarmMemberId('cccccccc-cccc-4ccc-8ccc-ccccccccccc2');
    const verifierId = parseSwarmMemberId('dddddddd-dddd-4ddd-8ddd-ddddddddddd2');
    const profCoord = parseProfileId('01a223a1-3d41-7ed1-bb90-29f56fe3d0b2');
    const profWorker = parseProfileId('01a21b15-1103-7fd3-938c-95743e7ad662');
    const profVerifier = parseProfileId('01a22547-935f-73e2-971c-c6b653a0e207');

    expect(
      canResumeSwarmRun({
        swarm: {
          swarmRunId: RUN_ID,
          workspaceId: WS_ID,
          title: 'Paused run',
          state: 'ACTIVE',
          requiredVerifierQuorum: 1,
          totalTurnsUsed: 4,
          maxTotalTurns: 20,
          maxMembers: 3,
          timestampMs: 1,
          committedSeenWatermark: 10,
          verdicts: [],
          convergedCommitOid: null,
          convergedTreeBlake3Hex: null,
          convergedDiffDigestHex: null,
          settlementId: null,
          settledFileCount: null,
          outboxSequence: null,
          members: [
            {
              memberId: workerId,
              rosterName: 'worker-1',
              roleKind: 'WORKER',
              profileId: profWorker,
              modelLabel: 'gpt-6.1-sol',
              memberState: 'WAKE_QUEUED',
              workspaceMode: 'SHARE',
              worktreePath: null,
              committedSeenSeq: 5,
              inflightTargetSeq: 5,
              activeSnapshotId: null,
              latestSnapshotId: null,
              turnsUsed: 1,
            },
          ],
          messages: [],
        },
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(true);

    const dispatchedIds: string[] = [];
    const outputsBySnapshot = new Map<SnapshotId, string>();
    let converged = false;

    const makeMemberWire = (
      id: SwarmMemberId,
      rosterName: string,
      roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER',
      profileId: ReturnType<typeof parseProfileId>,
      memberState: 'WAITING' | 'WAKE_QUEUED',
    ) => ({
      memberId: id,
      swarmRunId: RUN_ID,
      workspaceId: WS_ID,
      rosterName,
      roleKind,
      parentMemberId: roleKind === 'COORDINATOR' ? null : coordId,
      spawnDepth: roleKind === 'COORDINATOR' ? 0 : 1,
      workspaceMode: roleKind === 'WORKER' ? ('SHARE' as const) : ('INHERIT' as const),
      worktreePath: null,
      memberState,
      identity: {
        profileId,
        participantId:
          roleKind === 'VERIFIER'
            ? '22222222-2222-4222-8222-222222222222'
            : '11111111-1111-4111-8111-111111111111',
        principal: { kind: 'trusted_stdio' as const, id: '' },
      },
      committedSeenSeq: parseSwarmBoardSeq(10),
      inflightTargetSeq: parseSwarmBoardSeq(10),
      activeSnapshotId: null,
      attemptEpoch: 1,
      turnsUsed: 1,
      pingPongPeerId: null,
      pingPongStreak: 0,
      lastOutputCommitOid: null,
      lastOutputTreeBlake3Hex: null,
      createdAtMs: 1,
      updatedAtMs: 1,
    });

    const mockClient = {
      inspectSwarmRun: vi.fn().mockResolvedValue({
        run: {
          swarmRunId: RUN_ID,
          workspaceId: WS_ID,
          title: 'Paused run',
          mode: { kind: 'STANDALONE', hybridTarget: null },
          state: 'ACTIVE',
          maxMembers: 3,
          maxSpawnDepth: 4,
          maxTotalTurns: 20,
          totalTurnsUsed: 4,
          requiredVerifierQuorum: 1,
          allowWorkerAllMention: false,
          baselineCommitOid: 'a'.repeat(40),
          baselineTreeBlake3Hex: 'b'.repeat(64),
          convergedCommitOid: null,
          convergedTreeBlake3Hex: null,
          convergedDiffDigestHex: null,
          stallNudgeCount: 0,
          settlementRequestId: null,
          revision: parseSwarmRevision(4),
          excludedModels: [],
          createdAtMs: 1,
          updatedAtMs: 1,
          replayed: false,
        },
        channels: [
          {
            channelId: CH_ID,
            swarmRunId: RUN_ID,
            workspaceId: WS_ID,
            name: 'main',
            purpose: null,
            createdByMemberId: null,
            createdAtMs: 1,
          },
        ],
        members: [
          makeMemberWire(coordId, 'coordinator', 'COORDINATOR', profCoord, 'WAITING'),
          makeMemberWire(workerId, 'worker-1', 'WORKER', profWorker, 'WAKE_QUEUED'),
          makeMemberWire(verifierId, 'verifier-1', 'VERIFIER', profVerifier, 'WAKE_QUEUED'),
        ],
        subscriptions: [],
        pendingDoorbells: [],
        verificationPanel: null,
        verdicts: [],
      }),
      listSwarmMessages: vi.fn().mockResolvedValue({
        messages: [
          {
            messageId: parseSwarmMessageId('77777777-7777-4777-8777-777777777771'),
            sequence: parseSwarmBoardSeq(10),
            channelId: CH_ID,
            authorMemberId: coordId,
            authorRosterName: 'coordinator',
            body: '@worker-1 — 구현을 시작하세요.\nOWNED_FILES: src/a.ts',
            submittedAtMs: 1,
          },
        ],
        nextAfterSequence: parseSwarmBoardSeq(10),
      }),
      listProfiles: vi.fn().mockResolvedValue([
        {
          profileId: profCoord,
          stableName: 'coord',
          displayName: 'gpt-6-astra',
          lifecycleState: 'active',
          preferredModel: 'gpt-6-astra',
          preferredReasoning: 'xhigh',
          baseCapabilities: [],
          executionPreference: {
            cliEngine: 'codex',
            preferredModel: 'gpt-6-astra',
            preferredReasoning: 'xhigh',
            capabilities: [],
            rolePromptDigestHex: null,
          },
          revision: parseProfileRevision(1),
          createdAtMs: 1,
          updatedAtMs: 1,
        },
        {
          profileId: profWorker,
          stableName: 'worker',
          displayName: 'gpt-6.1-sol',
          lifecycleState: 'active',
          preferredModel: 'gpt-6.1-sol',
          preferredReasoning: 'high',
          baseCapabilities: [],
          executionPreference: {
            cliEngine: 'codex',
            preferredModel: 'gpt-6.1-sol',
            preferredReasoning: 'high',
            capabilities: [],
            rolePromptDigestHex: null,
          },
          revision: parseProfileRevision(1),
          createdAtMs: 1,
          updatedAtMs: 1,
        },
        {
          profileId: profVerifier,
          stableName: 'verifier',
          displayName: 'gpt-6.1-sol',
          lifecycleState: 'active',
          preferredModel: 'gpt-6.1-sol',
          preferredReasoning: 'xhigh',
          baseCapabilities: [],
          executionPreference: {
            cliEngine: 'codex',
            preferredModel: 'gpt-6.1-sol',
            preferredReasoning: 'xhigh',
            capabilities: [],
            rolePromptDigestHex: null,
          },
          revision: parseProfileRevision(1),
          createdAtMs: 1,
          updatedAtMs: 1,
        },
      ]),
      getCliSettings: vi.fn().mockResolvedValue({
        tools: [{ tool: 'codex', executableValid: true, loginState: 'logged_in' }],
      }),
      postSwarmMessage: vi.fn().mockResolvedValue({
        message: {
          messageId: parseSwarmMessageId(globalThis.crypto.randomUUID()),
          sequence: parseSwarmBoardSeq(11),
        },
        wokenMemberIds: [coordId, verifierId],
        coalescedDoorbellMemberIds: [],
      }),
      dispatchSwarmTurn: vi.fn().mockImplementation((_ws: unknown, _run: unknown, memberId: SwarmMemberId, req: { snapshotId: SnapshotId }) => {
        dispatchedIds.push(memberId);
        if (memberId === workerId) {
          outputsBySnapshot.set(req.snapshotId, 'Implemented src/a.ts');
        } else if (memberId === verifierId) {
          outputsBySnapshot.set(req.snapshotId, 'VERDICT: APPROVED');
        } else {
          outputsBySnapshot.set(req.snapshotId, 'Final delivery complete.');
        }
        const memberWire =
          memberId === workerId
            ? makeMemberWire(workerId, 'worker-1', 'WORKER', profWorker, 'WAITING')
            : memberId === verifierId
              ? makeMemberWire(verifierId, 'verifier-1', 'VERIFIER', profVerifier, 'WAITING')
              : makeMemberWire(coordId, 'coordinator', 'COORDINATOR', profCoord, 'WAITING');
        return Promise.resolve({
          wakeupBatch: { member: memberWire },
          committedSnapshot: { snapshotId: req.snapshotId },
          supervision: { status: 'EXITED', ledger: { state: { status: 'EXITED', exitCode: 0 } } },
          disposition: { kind: 'COMPLETED', member: memberWire },
        });
      }),
      async *streamSnapshotOutput(_ws: unknown, snapId: SnapshotId) {
        await Promise.resolve();
        const text = outputsBySnapshot.get(snapId) ?? '';
        yield { type: 'snapshot_prefix' as const, payload: { text } };
        yield { type: 'completed' as const, payload: { exitCode: 0 } };
      },
      recordSwarmVerdict: vi.fn().mockResolvedValue({}),
      convergeSwarmRun: vi.fn().mockImplementation(() => {
        converged = true;
        return Promise.resolve({
          settled: true,
          run: { state: 'SETTLED' },
        });
      }),
    } as unknown as GatewayClient;

    await resumeComposerSwarmRun({
      client: mockClient,
      scope: {
        workspace_id: WS_ID,
        workspace_revision: 1,
        locator: {
          location_id: '44444444-4444-4444-8444-444444444444',
          expected_revision: 1,
          relative_root: '/workspace/herterarchy',
        },
      } as never,
      swarmRunId: RUN_ID,
      approvalMode: 'full_access',
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
      signal: new AbortController().signal,
    });

    expect(dispatchedIds).toEqual([workerId, verifierId, coordId]);
    expect(converged).toBe(true);
  });
});
