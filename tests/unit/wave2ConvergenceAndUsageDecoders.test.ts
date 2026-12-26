import { describe, expect, it } from 'vitest';
import { decodeDagRunUsage } from '../../src/renderer/api/dagRunUsage';
import {
  decodeConsoleDagRunConvergenceResponse,
  decodeDagBlueprintHandoff,
  decodeDagRunInspection,
  decodeEdgeDispatchedPromptReceipt,
} from '../../src/renderer/api/decoders';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import {
  buildHybridStudioModel,
  computeEffectiveNodeStatusForRound,
  computeSimpleLineDiff,
  isEdgeSeqAvailableInRound,
} from '../../src/renderer/components/center/dag-studio/hybridStudioModel';
import { projectOrchestrationWaveToDagState } from '../../src/renderer/components/center/waveDagProjection';
import {
  buildBlueprintStudioPreview,
  extractBlueprintDraftsFromDiscussions,
} from '../../src/renderer/components/executions/executionsModel';
import type { DagNodeView, DagRunView } from '../../src/renderer/components/types/uiModels';
import { WireDecodeError } from '../../src/shared/decode';
import { parseDagRunId, parseSha256Hex, parseWorkspaceId } from '../../src/shared/ids';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const FOREIGN_WORKSPACE_ID = '99999999-9999-4999-8999-999999999999';
const DAG_RUN_ID = parseDagRunId('22222222-2222-4222-8222-222222222222');
const PROFILE_ID = '33333333-3333-4333-8333-333333333333';
const PARTICIPANT_ID = '44444444-4444-4444-8444-444444444444';
const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

function wireMember(
  id: string,
  rosterName: string,
  roleKind: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    memberId: id,
    dagRunId: DAG_RUN_ID,
    workspaceId: WORKSPACE_ID,
    rosterName,
    roleKind,
    parentMemberId: null,
    spawnDepth: 0,
    workspaceMode: 'INHERIT',
    worktreePath: null,
    memberState: 'WAITING',
    identity: {
      profileId: PROFILE_ID,
      participantId: PARTICIPANT_ID,
      principal: { kind: 'trusted_stdio', id: 'op' },
    },
    executionPreference: {
      cliEngine: 'codex',
      preferredModel: 'gpt-6.2-sol',
      preferredReasoning: 'high',
      capabilities: [],
      rolePromptDigestHex: null,
    },
    committedSeenSeq: 1,
    inflightTargetSeq: 1,
    activeSnapshotId: null,
    attemptEpoch: 1,
    turnsUsed: 1,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
    ...extra,
  };
}

describe('Wave 2A G4 convergence, #seq receipts & R4 usage contracts', () => {
  it('enforces fail-closed invariants on fast-fail rounds, receipt digests, and Gateway scope', async () => {
    // Contradictory fast-fail verdict MUST fail closed
    expect(() =>
      decodeConsoleDagRunConvergenceResponse({
        workspaceId: WORKSPACE_ID,
        dagRunId: DAG_RUN_ID,
        convergenceLoop: { maxRounds: 3, requireReviewerGate: true },
        rounds: [
          {
            roundOrdinal: 1,
            workerAttempt: 1,
            reviewerVerdict: 'REJECTED',
            verifierOutcome: 'PASSED',
            verifierSkipped: false,
          },
        ],
        promptReceipts: [],
      }),
    ).toThrow(WireDecodeError);

    // Non-increasing roundOrdinal MUST fail closed
    expect(() =>
      decodeConsoleDagRunConvergenceResponse({
        workspaceId: WORKSPACE_ID,
        dagRunId: DAG_RUN_ID,
        rounds: [
          { roundOrdinal: 2, workerAttempt: 1 },
          { roundOrdinal: 1, workerAttempt: 2 },
        ],
      }),
    ).toThrow(WireDecodeError);

    // Blank node identifier in #seq receipt MUST fail closed
    expect(() =>
      decodeEdgeDispatchedPromptReceipt({
        eventSeq: 7,
        fromNodeId: '   ',
        toNodeId: 'worker-1',
        senderTurnSummary: 'summary',
        structuredHandoffPacket: {},
        assembledCliPrompt: 'prompt',
        dispatchedPromptSha256: SHA_A,
        roundOrdinal: 1,
        attemptOrdinal: 1,
      }),
    ).toThrow(WireDecodeError);

    // GatewayClient must reject mismatched convergence workspace scope and mismatched eventSeq
    const client = new GatewayClient({
      baseUrl: 'https://gateway.test',
      fetchImpl: (input) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        if (url.pathname.endsWith('/convergence')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                workspaceId: FOREIGN_WORKSPACE_ID,
                dagRunId: DAG_RUN_ID,
                rounds: [],
                promptReceipts: [],
              }),
              { status: 200 },
            ),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              eventSeq: 99,
              fromNodeId: 'reviewer-1',
              toNodeId: 'worker-1',
              senderTurnSummary: 'summary',
              structuredHandoffPacket: {},
              assembledCliPrompt: 'prompt',
              dispatchedPromptSha256: SHA_B,
              roundOrdinal: 1,
              attemptOrdinal: 1,
            }),
            { status: 200 },
          ),
        );
      },
    });

    await expect(client.getDagRunConvergence(WORKSPACE_ID, DAG_RUN_ID)).rejects.toThrow(
      WireDecodeError,
    );
    await expect(client.getEdgeDispatchedPromptReceipt(WORKSPACE_ID, DAG_RUN_ID, 7)).rejects.toThrow(
      WireDecodeError,
    );
  });

  it('decodes both snake_case and camelCase R4 usageReceipt cleanly and preserves legacy omission', () => {
    const inspected = decodeDagRunInspection({
      run: {
        dagRunId: DAG_RUN_ID,
        workspaceId: WORKSPACE_ID,
        title: '6-role run',
        state: 'ACTIVE',
        maxMembers: 6,
        maxSpawnDepth: 2,
        maxTotalTurns: 24,
        totalTurnsUsed: 4,
        requiredVerifierQuorum: 1,
        baselineCommitOid: 'a'.repeat(40),
        baselineTreeBlake3Hex: SHA_A,
        convergedCommitOid: null,
        convergedTreeBlake3Hex: null,
        convergedDiffDigestHex: null,
        settlementRequestId: null,
        revision: 1,
        createdAtMs: 1_000,
        updatedAtMs: 2_000,
        replayed: false,
      },
      members: [
        wireMember('55555555-5555-4555-8555-555555555551', 'researcher-1', 'RESEARCHER', {
          usage_receipt: {
            observed_model_id: 'gemini-4-carbon',
            input_tokens: 1400,
            cached_input_tokens: 600,
            output_tokens: 320,
            reasoning_tokens: 120,
            tool_call_count: 5,
            total_cost_usd: 0.018,
          },
        }),
        wireMember('55555555-5555-4555-8555-555555555552', 'worker-1', 'WORKER', {
          usageReceipt: {
            observedModelId: 'gpt-6.2-luna',
            inputTokens: 3200,
            outputTokens: 980,
            toolCallCount: 9,
          },
        }),
        wireMember('55555555-5555-4555-8555-555555555553', 'verifier-1', 'VERIFIER'),
      ],
      verificationPanel: null,
      verdicts: [],
      acceptanceCriteria: [],
    });

    expect(inspected.members[0]?.usageReceipt).toEqual({
      observedModelId: 'gemini-4-carbon',
      inputTokens: 1400,
      cachedInputTokens: 600,
      outputTokens: 320,
      reasoningTokens: 120,
      toolCallCount: 5,
      totalCostUsd: 0.018,
    });
    expect(inspected.members[1]?.usageReceipt).toEqual({
      observedModelId: 'gpt-6.2-luna',
      inputTokens: 3200,
      cachedInputTokens: null,
      outputTokens: 980,
      reasoningTokens: null,
      toolCallCount: 9,
      totalCostUsd: null,
    });
    expect(inspected.members[2]?.usageReceipt).toBeUndefined();
  });

  it('projects 6-role DAG waves, hybrid convergence round statuses, and blueprint drafts deterministically', () => {
    const dagRun: DagRunView = {
      dagRunId: DAG_RUN_ID,
      workspaceId: WORKSPACE_ID,
      title: 'Hybrid Studio Run',
      state: 'HUMAN_REVIEW',
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 12,
      maxTotalTurns: 30,
      committedSeenWatermark: 6,
      members: [
        'RESEARCHER',
        'COORDINATOR',
        'WORKER',
        'REVIEWER',
        'VERIFIER',
        'SYNTHESIZER',
      ].map((role, idx) => ({
        memberId: `66666666-6666-4666-8666-66666666660${String(idx + 1)}`,
        rosterName: `${role.toLowerCase()}-1`,
        roleKind: role as DagRunView['members'][number]['roleKind'],
        workspaceMode: 'INHERIT',
        worktreePath: null,
        memberState: 'WAITING',
        profileId: PROFILE_ID,
        modelLabel: 'gpt-6.2-sol · high',
        committedSeenSeq: idx + 1,
        inflightTargetSeq: idx + 1,
        activeSnapshotId: null,
        turnsUsed: 1,
      })),
      events: [],
      verdicts: [],
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
    };

    const projected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: null,
      activeDraftTurn: null,
      resolvedActiveThread: null,
      dagRun,
      dagRunHistory: [dagRun],
      activeWorkspaceId: WORKSPACE_ID,
    });

    expect(projected).not.toBeNull();
    expect(projected?.dagState.nodes.map((n) => n.roleKind)).toEqual([
      'RESEARCHER',
      'COORDINATOR',
      'WORKER',
      'REVIEWER',
      'VERIFIER',
      'SYNTHESIZER',
    ]);

    const hybrid = buildHybridStudioModel({
      nodes: projected?.dagState.nodes as readonly DagNodeView[],
      edges: projected?.dagState.edges ?? [],
      linkedDagRun: dagRun,
      convergenceProjection: {
        workspaceId: WORKSPACE_ID,
        dagRunId: DAG_RUN_ID,
        convergenceLoop: { maxRounds: 3, requireReviewerGate: true },
        rounds: [
          {
            roundOrdinal: 1,
            workerAttempt: 1,
            reviewerVerdict: 'REJECTED',
            verifierOutcome: 'SKIPPED_FAST_FAIL',
            circuitTrippedKind: 'OSCILLATION_DETECTED',
            candidateTreeBlake3Hex: null,
            diffDigestHex: null,
            verifierSkipped: true,
            rejectionSummary: 'Missing preflight guard',
          },
        ],
        promptReceipts: [],
      },
      selectedRoundOrdinal: 1,
      nodeStatusOf: () => 'verified',
    });

    expect(hybrid.hasHybridLoop).toBe(true);
    expect(hybrid.isEscalated).toBe(true);
    expect(hybrid.preNodes).toHaveLength(2);
    expect(hybrid.loopLeftNodes).toHaveLength(1);
    expect(hybrid.loopRightNodes).toHaveLength(2);
    expect(hybrid.postNodes).toHaveLength(1);

    // Round 1 fast-fail skips Verifier (`pending`) and marks Reviewer (`stopped`).
    expect(
      computeEffectiveNodeStatusForRound({
        baseStatus: 'verified',
        role: 'VERIFIER',
        activeRound: hybrid.activeRound,
        isLatestRound: false,
      }),
    ).toBe('pending');
    expect(
      computeEffectiveNodeStatusForRound({
        baseStatus: 'verified',
        role: 'REVIEWER',
        activeRound: hybrid.activeRound,
        isLatestRound: false,
      }),
    ).toBe('stopped');

    // Line diff tracks added engine lines accurately.
    const diff = computeSimpleLineDiff('Raw summary line', 'Raw summary line\n+ Policy guardrail');
    expect(diff.some((d) => d.kind === 'added' && d.text.includes('Policy guardrail'))).toBe(true);

    // Blueprint extraction & studio preview preserve 6 roles, Gateway HELPER slice role & convergence loop config.
    const blueprint = decodeDagBlueprintHandoff({
      slices: [
        {
          sliceId: 'slice-a',
          title: 'Research schema',
          waveIndex: 0,
          role: 'RESEARCHER',
          objective: 'Inspect sqlite migration',
        },
        {
          sliceId: 'slice-b',
          title: 'Implement binding',
          waveIndex: 1,
          role: 'WORKER',
          objective: 'Implement v79 table',
          writeFiles: ['src/store.rs'],
        },
        {
          sliceId: 'slice-helper',
          title: 'Helper subslice',
          waveIndex: 1,
          role: 'HELPER',
          objective: 'Support fixture updates',
          writeFiles: ['tests/fixture.rs'],
        },
      ],
      recommendedRoster: [
        { role: 'RESEARCHER', provider: 'agy', modelId: 'gemini-4-carbon', effect: 'medium' },
        { role: 'WORKER', provider: 'codex', modelId: 'gpt-6.2-luna', effect: 'max' },
      ],
      convergenceLoop: { maxRounds: 4, requireReviewerGate: true },
    });
    expect(blueprint.slices.map((s) => s.role)).toEqual(['RESEARCHER', 'WORKER', 'HELPER']);

    const drafts = extractBlueprintDraftsFromDiscussions({
      sessions: [
        {
          sessionId: 'sess-1',
          workspaceId: WORKSPACE_ID,
          planHistory: [
            {
              planId: 'plan-1',
              planTitle: 'v79 Schema Blueprint',
              planPrompt: 'Execute slices',
              recommendedMode: 'dag',
              moderatorModel: 'gpt-6.2-astra',
              citedPaths: ['src/store.rs'],
              dagBlueprint: blueprint,
              generatedAtMs: 5_000,
              launches: [],
            },
          ],
        },
      ],
      workspaceId: WORKSPACE_ID,
    });
    expect(drafts).toHaveLength(1);
    const [firstDraft] = drafts;
    expect(firstDraft).toBeDefined();
    if (firstDraft === undefined) return;
    const preview = buildBlueprintStudioPreview(firstDraft, WORKSPACE_ID);
    expect(preview.convergenceProjection?.convergenceLoop?.maxRounds).toBe(4);
    expect(preview.dagState.kind).toBe('found');
    if (preview.dagState.kind === 'found') {
      expect(preview.dagState.nodes.map((n) => n.roleKind)).toEqual(['RESEARCHER', 'WORKER', 'WORKER']);
    }

    // Round-2 receipt #7 must NOT leak into Round 1 even when Round 1 had zero receipts
    const nodes = projected?.dagState.nodes as readonly DagNodeView[];
    const edges = projected?.dagState.edges ?? [];
    const roundTwoOnlyConvergence = {
      workspaceId: WORKSPACE_ID,
      dagRunId: DAG_RUN_ID,
      convergenceLoop: { maxRounds: 3, requireReviewerGate: true },
      rounds: [
        {
          roundOrdinal: 1,
          workerAttempt: 1,
          reviewerVerdict: 'PENDING' as const,
          verifierOutcome: 'PENDING' as const,
          circuitTrippedKind: 'NONE' as const,
          candidateTreeBlake3Hex: null,
          diffDigestHex: null,
          verifierSkipped: false,
          rejectionSummary: null,
        },
        {
          roundOrdinal: 2,
          workerAttempt: 2,
          reviewerVerdict: 'APPROVED' as const,
          verifierOutcome: 'PASSED' as const,
          circuitTrippedKind: 'NONE' as const,
          candidateTreeBlake3Hex: null,
          diffDigestHex: null,
          verifierSkipped: false,
          rejectionSummary: null,
        },
      ],
      promptReceipts: [
        {
          eventSeq: 7,
          fromNodeId: nodes[3]?.nodeId ?? 'reviewer-1',
          toNodeId: nodes[2]?.nodeId ?? 'worker-1',
          senderTurnSummary: 'Round 2 receipt',
          structuredHandoffPacket: {
            writeFiles: [],
            acceptanceCriteria: [],
            rejectionFeedback: [],
            contextPackIds: [],
          },
          assembledCliPrompt: 'prompt',
          dispatchedPromptSha256: parseSha256Hex(SHA_B),
          roundOrdinal: 2,
          attemptOrdinal: 2,
        },
      ],
    };
    expect(
      isEdgeSeqAvailableInRound({
        eventSeq: 7,
        nodes,
        edges,
        linkedDagRun: dagRun,
        convergenceProjection: roundTwoOnlyConvergence,
        roundOrdinal: 1,
      }),
    ).toBe(false);
    expect(
      isEdgeSeqAvailableInRound({
        eventSeq: 7,
        nodes,
        edges,
        linkedDagRun: dagRun,
        convergenceProjection: roundTwoOnlyConvergence,
        roundOrdinal: 2,
      }),
    ).toBe(true);
  });
});

describe('DAG-run usage decoder boundaries', () => {
  const usageWs = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
  const usageRun = parseDagRunId('22222222-2222-4222-8222-222222222222');
  const receipt = {
    snapshotId: '33333333-3333-4333-8333-333333333333',
    observedResultCaptured: true,
    usageReceiptCaptured: true,
    inputTokens: 10,
    cachedInputTokens: 4,
    outputTokens: 3,
  };
  const payload = () => ({
    workspaceId: usageWs,
    dagRunId: usageRun,
    snapshotCount: 2,
    scannedSnapshotCount: 1,
    unavailableSnapshotCount: 0,
    usageReceiptCount: 1,
    receipts: [receipt],
    totals: {
      inputTokens: { total: 10, receiptCount: 1 },
      cachedInputTokens: { total: 4, receiptCount: 1 },
      outputTokens: { total: 3, receiptCount: 1 },
    },
    currentContextUsage: {
      threadId: 'provider-thread',
      turnId: 'provider-turn',
      lastTotalTokens: 40,
      modelContextWindow: 100,
      observedAtMs: 7,
    },
  });

  it('preserves incomplete coverage and rejects cross-run, duplicate, or unsafe totals', () => {
    const usage = decodeDagRunUsage(payload(), { workspaceId: usageWs, dagRunId: usageRun });
    expect(usage.snapshotCount).toBe(2);
    expect(usage.scannedSnapshotCount).toBe(1);
    expect(usage.totals.inputTokens.total).toBe(10);
    expect(usage.currentContextUsage?.lastTotalTokens).toBe(40);
    expect(() =>
      decodeDagRunUsage({ ...payload(), dagRunId: '44444444-4444-4444-8444-444444444444' }, { workspaceId: usageWs, dagRunId: usageRun }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeDagRunUsage({ ...payload(), scannedSnapshotCount: 2, usageReceiptCount: 2, receipts: [receipt, receipt] }, { workspaceId: usageWs, dagRunId: usageRun }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeDagRunUsage({ ...payload(), totals: { inputTokens: { total: Number.MAX_SAFE_INTEGER + 1, receiptCount: 1 }, cachedInputTokens: { total: 4, receiptCount: 1 }, outputTokens: { total: 3, receiptCount: 1 } } }, { workspaceId: usageWs, dagRunId: usageRun }),
    ).toThrow(WireDecodeError);
  });
});
