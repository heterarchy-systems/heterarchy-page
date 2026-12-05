import type {
  DiscussionContextPreset,
  DiscussionHarnessContextBudgets,
} from '../../api/types';
import { normalizeDiscussionSkillList } from './discussionAssistantConfig';

const UTF8_ENCODER = new TextEncoder();

export const DISCUSSION_MAX_ATTACHED_SKILLS = 32;
export const DISCUSSION_PER_SKILL_CAP_TOKENS = 16_000;
export const DISCUSSION_MIN_ESTIMATED_CALLS = 6;
const SMART_GATE_DEFAULT_OPEN_ROUNDS = 2;

export interface DiscussionContextBudgetSpec {
  readonly preset: DiscussionContextPreset;
  readonly promptTokens: number;
  readonly promptBytes: number;
  readonly perSeatSkillTokens: number;
  readonly sessionUniqueSkillTokens: number;
}

export const DISCUSSION_CONTEXT_BUDGETS: Readonly<
  Record<DiscussionContextPreset, DiscussionContextBudgetSpec>
> = {
  standard: {
    preset: 'standard',
    promptTokens: 80_000,
    promptBytes: 240_000,
    perSeatSkillTokens: 24_000,
    sessionUniqueSkillTokens: 96_000,
  },
  deep: {
    preset: 'deep',
    promptTokens: 200_000,
    promptBytes: 600_000,
    perSeatSkillTokens: 48_000,
    sessionUniqueSkillTokens: 160_000,
  },
};

export function resolveDiscussionBudgetSpec(
  preset: DiscussionContextPreset,
  contextBudgets?: DiscussionHarnessContextBudgets | null,
): DiscussionContextBudgetSpec {
  if (contextBudgets !== undefined && contextBudgets !== null) {
    const wireSpec = contextBudgets[preset];
    return {
      preset,
      promptTokens: wireSpec.promptTokens,
      promptBytes: wireSpec.promptBytes,
      perSeatSkillTokens: wireSpec.perSeatSkillTokens,
      sessionUniqueSkillTokens: wireSpec.sessionUniqueSkillTokens,
    };
  }
  return DISCUSSION_CONTEXT_BUDGETS[preset];
}

export function resolveDiscussionSkillLimits(
  contextBudgets?: DiscussionHarnessContextBudgets | null,
): { readonly maxAttachedSkills: number; readonly perSkillCapTokens: number } {
  if (contextBudgets !== undefined && contextBudgets !== null) {
    return {
      maxAttachedSkills: contextBudgets.maxAttachedSkills,
      perSkillCapTokens: contextBudgets.perSkillCapTokens,
    };
  }
  return {
    maxAttachedSkills: DISCUSSION_MAX_ATTACHED_SKILLS,
    perSkillCapTokens: DISCUSSION_PER_SKILL_CAP_TOKENS,
  };
}

export type DiscussionSkillSlotKey =
  | 'common'
  | 'moderator'
  | 'seatA'
  | 'seatAAssistant'
  | 'seatB'
  | 'seatBAssistant';

export interface DiscussionCallAndSkillSummaryInput {
  readonly maxRounds: number;
  readonly assistantCounts: {
    readonly a: number;
    readonly b: number;
  };
  readonly contextPreset: DiscussionContextPreset;
  readonly contextBudgets?: DiscussionHarnessContextBudgets | null | undefined;
  readonly commonSkills?: readonly string[] | undefined;
  readonly moderatorSkills?: readonly string[] | undefined;
  readonly seatASkills?: readonly string[] | undefined;
  readonly seatAAssistantSkills?: readonly string[] | undefined;
  readonly seatBSkills?: readonly string[] | undefined;
  readonly seatBAssistantSkills?: readonly string[] | undefined;
}

export interface DiscussionCallAndSkillSummary {
  readonly contextPreset: DiscussionContextPreset;
  readonly budget: DiscussionContextBudgetSpec;
  readonly promptBudgetK: number;
  readonly seatSkillCapK: number;
  readonly sessionSkillCapK: number;
  readonly minCalls: number;
  readonly maxCalls: number;
  readonly totalSkillBindings: number;
  readonly uniqueSkillCount: number;
  readonly duplicateSkillIds: readonly string[];
  readonly duplicateSlotsBySkill: Readonly<Record<string, readonly DiscussionSkillSlotKey[]>>;
  readonly hasDuplicateSkills: boolean;
}

/**
 * Canonical cross-repo UTF-8 byte-based token estimator matching
 * Rust (`text.len().div_ceil(3)`) and Python (`(len(text.encode("utf-8")) + 2) // 3`).
 */
export function estimateTokensUtf8(text: string): number {
  const byteLength = UTF8_ENCODER.encode(text).byteLength;
  return Math.ceil(byteLength / 3);
}

function clampRounds(rawRounds: number): number {
  if (!Number.isFinite(rawRounds)) {
    return 2;
  }
  return Math.max(2, Math.trunc(rawRounds));
}

function clampAssistantCount(rawCount: number): number {
  if (!Number.isFinite(rawCount)) {
    return 0;
  }
  return Math.max(0, Math.min(3, Math.trunc(rawCount)));
}

function seatDelegationUpperBound(assistantCount: number): number {
  return assistantCount > 0 ? 1 + assistantCount : 0;
}

function collectSkillSlotUsage(
  slots: readonly (readonly [DiscussionSkillSlotKey, readonly string[] | undefined])[],
): {
  readonly totalSkillBindings: number;
  readonly uniqueSkillCount: number;
  readonly duplicateSkillIds: readonly string[];
  readonly duplicateSlotsBySkill: Readonly<Record<string, readonly DiscussionSkillSlotKey[]>>;
} {
  const slotsBySkill = new Map<string, DiscussionSkillSlotKey[]>();
  let totalSkillBindings = 0;

  for (const [slotKey, rawSkills] of slots) {
    const normalized = normalizeDiscussionSkillList(rawSkills);
    totalSkillBindings += normalized.length;
    for (const skillId of normalized) {
      const existing = slotsBySkill.get(skillId);
      if (existing === undefined) {
        slotsBySkill.set(skillId, [slotKey]);
      } else {
        existing.push(slotKey);
      }
    }
  }

  const duplicateSkillIds: string[] = [];
  const duplicateSlotsBySkill: Record<string, readonly DiscussionSkillSlotKey[]> = {};
  for (const [skillId, matchedSlots] of slotsBySkill.entries()) {
    if (matchedSlots.length >= 2) {
      duplicateSkillIds.push(skillId);
      duplicateSlotsBySkill[skillId] = matchedSlots;
    }
  }

  return {
    totalSkillBindings,
    uniqueSkillCount: slotsBySkill.size,
    duplicateSkillIds,
    duplicateSlotsBySkill,
  };
}

export function computeDiscussionCallAndSkillSummary(
  input: DiscussionCallAndSkillSummaryInput,
  contextBudgets?: DiscussionHarnessContextBudgets | null,
): DiscussionCallAndSkillSummary {
  const rounds = clampRounds(input.maxRounds);
  const countA = clampAssistantCount(input.assistantCounts.a);
  const countB = clampAssistantCount(input.assistantCounts.b);
  const budget = resolveDiscussionBudgetSpec(
    input.contextPreset,
    contextBudgets ?? input.contextBudgets ?? null,
  );

  const speakingAndModeratorCalls = 3 * rounds;
  const delegationAndAssistantCalls =
    SMART_GATE_DEFAULT_OPEN_ROUNDS *
    (seatDelegationUpperBound(countA) + seatDelegationUpperBound(countB));
  const maxCalls = speakingAndModeratorCalls + delegationAndAssistantCalls;

  const skillUsage = collectSkillSlotUsage([
    ['common', input.commonSkills],
    ['moderator', input.moderatorSkills],
    ['seatA', input.seatASkills],
    ['seatAAssistant', input.seatAAssistantSkills],
    ['seatB', input.seatBSkills],
    ['seatBAssistant', input.seatBAssistantSkills],
  ]);

  return {
    contextPreset: input.contextPreset,
    budget,
    promptBudgetK: budget.promptTokens / 1_000,
    seatSkillCapK: budget.perSeatSkillTokens / 1_000,
    sessionSkillCapK: budget.sessionUniqueSkillTokens / 1_000,
    minCalls: DISCUSSION_MIN_ESTIMATED_CALLS,
    maxCalls,
    totalSkillBindings: skillUsage.totalSkillBindings,
    uniqueSkillCount: skillUsage.uniqueSkillCount,
    duplicateSkillIds: skillUsage.duplicateSkillIds,
    duplicateSlotsBySkill: skillUsage.duplicateSlotsBySkill,
    hasDuplicateSkills: skillUsage.duplicateSkillIds.length > 0,
  };
}
