import { describe, expect, it } from 'vitest';
import {
  decodeDiscussionHarnessTemplate,
  decodeDiscussionListResponse,
  decodeDiscussionSessionResponse,
} from '../../src/renderer/api/decoders';
import {
  buildCreateDiscussionWireBody,
  buildForkDiscussionWireBody,
} from '../../src/renderer/api/discussionGatewayHelpers';
import {
  DISCUSSION_CONTEXT_BUDGETS,
  DISCUSSION_MAX_ATTACHED_SKILLS,
  DISCUSSION_PER_SKILL_CAP_TOKENS,
  computeDiscussionCallAndSkillSummary,
  estimateTokensUtf8,
  resolveDiscussionBudgetSpec,
  resolveDiscussionSkillLimits,
} from '../../src/renderer/components/center/discussionBudgetEstimator';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';
import { toCreateDiscussionSessionRequest } from '../../src/renderer/components/center/runDiscussion';
import { WireDecodeError } from '../../src/shared/decode';

function makeBaseRawSession(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const seat = {
    id: 'gpt-6.2-sol',
    label: 'GPT-6.2 Sol',
    provider: 'codex',
    modelId: 'gpt-6.2-sol',
    effect: 'high',
    assistantCount: 0,
    assistant: null,
  };
  return {
    sessionId: 'disc-budget-1',
    requestId: 'req-budget-1',
    title: '컨텍스트 예산 계약 검증',
    goal: '컨텍스트 예산 계약 검증',
    presetId: 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'completed',
    workspaceId: null,
    workspaceName: null,
    workspacePath: null,
    models: { a: seat, moderator: seat, b: seat },
    attachedSkills: [],
    enableWebSearch: true,
    roundCounter: 2,
    maxRounds: 4,
    steps: [],
    activeStep: null,
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: 1_796_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_796_000_000_000,
    updatedAtMs: 1_796_000_000_000,
    ...overrides,
  };
}

function makeBaseRawSummary(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const seat = {
    id: 'gpt-6.2-sol',
    label: 'GPT-6.2 Sol',
    provider: 'codex',
    modelId: 'gpt-6.2-sol',
    effect: 'high',
    assistantCount: 0,
    assistant: null,
  };
  return {
    sessionId: 'disc-budget-1',
    title: '컨텍스트 예산 계약 검증',
    goal: '컨텍스트 예산 계약 검증',
    presetId: 'standard-debate',
    status: 'completed',
    workspaceId: null,
    workspaceName: null,
    workspacePath: null,
    models: { a: seat, moderator: seat, b: seat },
    attachedSkills: [],
    roundCounter: 2,
    maxRounds: 4,
    turnCount: 6,
    unavailableMessage: null,
    stoppedByUser: false,
    favorite: false,
    revision: 1,
    startedAtMs: 1_796_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_796_000_000_000,
    updatedAtMs: 1_796_000_000_000,
    ...overrides,
  };
}

describe('estimateTokensUtf8 & backend budget constant parity', () => {
  it('matches the cross-repo Rust/Python/TS golden vectors exactly', () => {
    expect(estimateTokensUtf8('')).toBe(0);
    expect(estimateTokensUtf8('a')).toBe(1);
    expect(estimateTokensUtf8('abcd')).toBe(2);
    expect(estimateTokensUtf8('가나다')).toBe(3);
    expect(estimateTokensUtf8('Hello 토론 123')).toBe(6);
  });

  it('aligns standard/deep prompt and skill budgets with orchestration and gateway', () => {
    expect(DISCUSSION_MAX_ATTACHED_SKILLS).toBe(32);
    expect(DISCUSSION_PER_SKILL_CAP_TOKENS).toBe(16_000);
    expect(DISCUSSION_CONTEXT_BUDGETS.standard).toEqual({
      preset: 'standard',
      promptTokens: 80_000,
      promptBytes: 240_000,
      perSeatSkillTokens: 24_000,
      sessionUniqueSkillTokens: 96_000,
    });
    expect(DISCUSSION_CONTEXT_BUDGETS.deep).toEqual({
      preset: 'deep',
      promptTokens: 200_000,
      promptBytes: 600_000,
      perSeatSkillTokens: 48_000,
      sessionUniqueSkillTokens: 160_000,
    });
  });

  it('prefers backend harness contextBudgets when present, falls back on null/omitted, and fails closed on invalid wire values', () => {
    const baseRawHarness = {
      schemaVersion: 1,
      harnessId: 'heterarchy-discussion-arena',
      version: '2.0.0',
      activePresetId: 'standard-debate',
      presets: [
        {
          id: 'standard-debate',
          displayName: '표준 3자 토론',
          description: '기본 3자 토론',
          defaultMaxRounds: 3,
        },
      ],
      defaultMaxRounds: 3,
      system: {
        participantPreamble: 'p',
        untrustedTurnsGuard: 'u',
        citationHarness: 'c',
        injectedSteeringPrefix: 's',
      },
      convergenceGate: {
        concludedTag: 'CONCLUDED',
        continueTag: 'CONTINUE_ROUND',
        gateInstructionTemplate: 'g',
        finalSynthesisInstruction: 'f',
      },
      initialSteps: [],
      adaptiveRoundSteps: [],
      humanFollowupSteps: [],
      injectedSteeringStep: {
        role: 'moderator',
        shortLabel: 's',
        title: 't',
        instruction: 'i',
      },
    };

    const legacyOmitted = decodeDiscussionHarnessTemplate(baseRawHarness);
    expect(legacyOmitted.contextBudgets).toBeUndefined();
    expect(resolveDiscussionBudgetSpec('standard', legacyOmitted.contextBudgets)).toEqual(
      DISCUSSION_CONTEXT_BUDGETS.standard,
    );

    const legacyNull = decodeDiscussionHarnessTemplate({
      ...baseRawHarness,
      contextBudgets: null,
    });
    expect(legacyNull.contextBudgets).toBeNull();
    expect(resolveDiscussionSkillLimits(legacyNull.contextBudgets)).toEqual({
      maxAttachedSkills: 32,
      perSkillCapTokens: 16_000,
    });

    const serverBudgets = {
      standard: {
        promptTokens: 100_000,
        promptBytes: 300_000,
        perSeatSkillTokens: 30_000,
        sessionUniqueSkillTokens: 120_000,
      },
      deep: {
        promptTokens: 250_000,
        promptBytes: 750_000,
        perSeatSkillTokens: 60_000,
        sessionUniqueSkillTokens: 180_000,
      },
      perSkillCapTokens: 20_000,
      maxAttachedSkills: 40,
    };
    const decoded = decodeDiscussionHarnessTemplate({
      ...baseRawHarness,
      contextBudgets: serverBudgets,
    });
    expect(decoded.contextBudgets).toEqual(serverBudgets);
    expect(resolveDiscussionBudgetSpec('deep', decoded.contextBudgets)).toEqual({
      preset: 'deep',
      ...serverBudgets.deep,
    });
    expect(resolveDiscussionSkillLimits(decoded.contextBudgets)).toEqual({
      maxAttachedSkills: 40,
      perSkillCapTokens: 20_000,
    });

    const summary = computeDiscussionCallAndSkillSummary(
      { maxRounds: 4, assistantCounts: { a: 0, b: 0 }, contextPreset: 'deep' },
      decoded.contextBudgets,
    );
    expect(summary.promptBudgetK).toBe(250);
    expect(summary.seatSkillCapK).toBe(60);
    expect(summary.sessionSkillCapK).toBe(180);

    expect(() =>
      decodeDiscussionHarnessTemplate({
        ...baseRawHarness,
        contextBudgets: { ...serverBudgets, maxAttachedSkills: 0 },
      }),
    ).toThrow(WireDecodeError);
  });
});

describe('computeDiscussionCallAndSkillSummary', () => {
  it('computes honest min/max call bounds with Smart Gate & Boss Delegation', () => {
    const noAssistants = computeDiscussionCallAndSkillSummary({
      maxRounds: 4,
      assistantCounts: { a: 0, b: 0 },
      contextPreset: 'standard',
    });
    expect(noAssistants.minCalls).toBe(6);
    expect(noAssistants.maxCalls).toBe(12);
    expect(noAssistants.seatSkillCapK).toBe(24);
    expect(noAssistants.promptBudgetK).toBe(80);
    expect(noAssistants.sessionSkillCapK).toBe(96);

    const mixedAssistants = computeDiscussionCallAndSkillSummary({
      maxRounds: 4,
      assistantCounts: { a: 2, b: 1 },
      contextPreset: 'deep',
    });
    // 3*4 + 2*((1+2) + (1+1)) = 12 + 10 = 22
    expect(mixedAssistants.minCalls).toBe(6);
    expect(mixedAssistants.maxCalls).toBe(22);
    expect(mixedAssistants.seatSkillCapK).toBe(48);
    expect(mixedAssistants.promptBudgetK).toBe(200);
    expect(mixedAssistants.sessionSkillCapK).toBe(160);

    // Out-of-range inputs are defensively clamped (`R >= 2`, `0 <= N <= 3`)
    const clamped = computeDiscussionCallAndSkillSummary({
      maxRounds: 1,
      assistantCounts: { a: 5, b: -2 },
      contextPreset: 'standard',
    });
    // R=2, N_a=3, N_b=0 => 3*2 + 2*(1+3 + 0) = 6 + 8 = 14
    expect(clamped.maxCalls).toBe(14);
  });

  it('detects duplicate cross-seat and room-vs-seat skill bindings while staying silent for shared-only bindings', () => {
    const cleanSharedOnly = computeDiscussionCallAndSkillSummary({
      maxRounds: 4,
      assistantCounts: { a: 1, b: 1 },
      contextPreset: 'standard',
      commonSkills: ['dev-skill-guide-pack'],
      seatASkills: ['seat-a-only'],
      seatBSkills: ['seat-b-only'],
    });
    expect(cleanSharedOnly.hasDuplicateSkills).toBe(false);
    expect(cleanSharedOnly.duplicateSkillIds).toEqual([]);
    expect(cleanSharedOnly.uniqueSkillCount).toBe(3);

    const duplicated = computeDiscussionCallAndSkillSummary({
      maxRounds: 4,
      assistantCounts: { a: 1, b: 1 },
      contextPreset: 'standard',
      commonSkills: ['shared-guide'],
      moderatorSkills: ['shared-guide'],
      seatASkills: ['$dup-pack'],
      seatBSkills: ['dup-pack'],
      seatAAssistantSkills: ['dup-pack'],
    });
    expect(duplicated.hasDuplicateSkills).toBe(true);
    expect(duplicated.duplicateSkillIds).toEqual(['shared-guide', 'dup-pack']);
    expect(duplicated.duplicateSlotsBySkill['shared-guide']).toEqual(['common', 'moderator']);
    expect(duplicated.duplicateSlotsBySkill['dup-pack']).toEqual([
      'seatA',
      'seatAAssistant',
      'seatB',
    ]);
  });
});

describe('contextPreset wire decoding & request forwarding boundaries', () => {
  it('defaults omitted contextPreset to standard, preserves deep, and rejects invalid values fail-closed', () => {
    const legacySession = decodeDiscussionSessionResponse(makeBaseRawSession(), 'session');
    expect(legacySession.contextPreset).toBe('standard');

    const deepSession = decodeDiscussionSessionResponse(
      makeBaseRawSession({ contextPreset: 'deep' }),
      'session',
    );
    expect(deepSession.contextPreset).toBe('deep');

    expect(() =>
      decodeDiscussionSessionResponse(makeBaseRawSession({ contextPreset: 'turbo' }), 'session'),
    ).toThrow(WireDecodeError);

    const list = decodeDiscussionListResponse(
      {
        sessions: [
          makeBaseRawSummary(),
          makeBaseRawSummary({ sessionId: 'disc-budget-2', contextPreset: 'deep' }),
        ],
      },
      'list',
    );
    expect(list.sessions[0]?.contextPreset).toBe('standard');
    expect(list.sessions[1]?.contextPreset).toBe('deep');

    expect(() =>
      decodeDiscussionListResponse(
        { sessions: [makeBaseRawSummary({ contextPreset: 'invalid' })] },
        'list',
      ),
    ).toThrow(WireDecodeError);
  });

  it('forwards optional contextPreset on create and fork wire bodies only when specified', () => {
    const defaultModel = getModelCatalogSnapshot().defaultModel;
    const baseReq = toCreateDiscussionSessionRequest({
      requestId: 'req-1',
      goal: '예산 검증',
      models: {
        a: defaultModel,
        moderator: defaultModel,
        b: defaultModel,
      },
    });
    const omittedCreateBody = buildCreateDiscussionWireBody(baseReq);
    expect('contextPreset' in omittedCreateBody).toBe(false);

    const deepReq = toCreateDiscussionSessionRequest({
      requestId: 'req-2',
      goal: '심층 예산 검증',
      contextPreset: 'deep',
      models: {
        a: defaultModel,
        moderator: defaultModel,
        b: defaultModel,
      },
    });
    expect(buildCreateDiscussionWireBody(deepReq).contextPreset).toBe('deep');

    const omittedForkBody = buildForkDiscussionWireBody({
      upToTurnSeq: 2,
      branchLabel: '기본 분기',
    });
    expect('contextPreset' in omittedForkBody).toBe(false);

    const deepForkBody = buildForkDiscussionWireBody({
      upToTurnSeq: 2,
      branchLabel: '심층 분기',
      contextPreset: 'deep',
    });
    expect(deepForkBody.contextPreset).toBe('deep');
  });
});
