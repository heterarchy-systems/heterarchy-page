import { normalizeDiscussionSkillList } from './discussionAssistantConfig';

const DISCUSSION_MIN_ESTIMATED_CALLS = 6;
const SMART_GATE_DEFAULT_OPEN_ROUNDS = 2;

export interface DiscussionCallAndSkillSummaryInput {
  readonly maxRounds: number;
  readonly activeDebaterCount?: number | undefined;
  readonly assistantCounts: {
    readonly a: number;
    readonly b: number;
    readonly c?: number | undefined;
    readonly d?: number | undefined;
    readonly e?: number | undefined;
  };
  readonly commonSkills?: readonly string[] | undefined;
  readonly moderatorSkills?: readonly string[] | undefined;
  readonly seatASkills?: readonly string[] | undefined;
  readonly seatAAssistantSkills?: readonly string[] | undefined;
  readonly seatBSkills?: readonly string[] | undefined;
  readonly seatBAssistantSkills?: readonly string[] | undefined;
  readonly seatCSkills?: readonly string[] | undefined;
  readonly seatCAssistantSkills?: readonly string[] | undefined;
  readonly seatDSkills?: readonly string[] | undefined;
  readonly seatDAssistantSkills?: readonly string[] | undefined;
  readonly seatESkills?: readonly string[] | undefined;
  readonly seatEAssistantSkills?: readonly string[] | undefined;
}

export interface DiscussionCallAndSkillSummary {
  readonly minCalls: number;
  readonly maxCalls: number;
  readonly duplicateSkillIds: readonly string[];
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

/** A skill bound in two or more slots spends its token cap more than once. */
function findDuplicateSkillIds(slots: readonly (readonly string[] | undefined)[]): readonly string[] {
  const slotCountBySkill = new Map<string, number>();
  for (const rawSkills of slots) {
    for (const skillId of normalizeDiscussionSkillList(rawSkills)) {
      slotCountBySkill.set(skillId, (slotCountBySkill.get(skillId) ?? 0) + 1);
    }
  }
  return [...slotCountBySkill].filter(([, count]) => count >= 2).map(([skillId]) => skillId);
}

function resolveActiveDebaterCount(input: DiscussionCallAndSkillSummaryInput): number {
  if (input.activeDebaterCount !== undefined && Number.isFinite(input.activeDebaterCount)) {
    return Math.max(2, Math.min(5, Math.trunc(input.activeDebaterCount)));
  }
  const extraCount =
    (input.assistantCounts.c !== undefined ? 1 : 0) +
    (input.assistantCounts.d !== undefined ? 1 : 0) +
    (input.assistantCounts.e !== undefined ? 1 : 0);
  return 2 + extraCount;
}

export function computeDiscussionCallAndSkillSummary(
  input: DiscussionCallAndSkillSummaryInput,
): DiscussionCallAndSkillSummary {
  const rounds = clampRounds(input.maxRounds);
  const debaterCount = resolveActiveDebaterCount(input);
  const assistantCounts = [
    clampAssistantCount(input.assistantCounts.a),
    clampAssistantCount(input.assistantCounts.b),
    ...(input.assistantCounts.c !== undefined ? [clampAssistantCount(input.assistantCounts.c)] : []),
    ...(input.assistantCounts.d !== undefined ? [clampAssistantCount(input.assistantCounts.d)] : []),
    ...(input.assistantCounts.e !== undefined ? [clampAssistantCount(input.assistantCounts.e)] : []),
  ];

  const speakingAndModeratorCalls = (debaterCount + 1) * rounds;
  const delegationPerRound = assistantCounts.reduce(
    (sum, count) => sum + seatDelegationUpperBound(count),
    0,
  );
  const delegationAndAssistantCalls = SMART_GATE_DEFAULT_OPEN_ROUNDS * delegationPerRound;
  const maxCalls = speakingAndModeratorCalls + delegationAndAssistantCalls;
  const minCalls = debaterCount > 2 ? debaterCount + 1 : DISCUSSION_MIN_ESTIMATED_CALLS;

  return {
    minCalls,
    maxCalls,
    duplicateSkillIds: findDuplicateSkillIds([
      input.commonSkills, input.moderatorSkills,
      input.seatASkills, input.seatAAssistantSkills,
      input.seatBSkills, input.seatBAssistantSkills,
      input.seatCSkills, input.seatCAssistantSkills,
      input.seatDSkills, input.seatDAssistantSkills,
      input.seatESkills, input.seatEAssistantSkills,
    ]),
  };
}
