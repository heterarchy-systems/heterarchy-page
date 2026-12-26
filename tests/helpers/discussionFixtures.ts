import type { DiscussionSessionSnapshot } from '../../src/renderer/components/center/discussionSessionTypes';
import type { DiscussionTurn } from '../../src/renderer/components/center/runDiscussion';
import { requireLoadedModelCatalog } from '../../src/renderer/config/modelCatalog';

export const TEST_DISCUSSION_EFFECTS = {
  a: 'high',
  moderator: 'medium',
  b: 'high',
} as const;

export function createDiscussionTurnFixture(
  overrides: Partial<DiscussionTurn> & Pick<DiscussionTurn, 'role'>,
): DiscussionTurn {
  const turnSeq = overrides.turnSeq ?? 1;
  return {
    turnSeq,
    stepIndex: Math.max(0, turnSeq - 1),
    phaseTitle: `Turn ${String(turnSeq)}`,
    model: overrides.role === 'b' ? 'claude-sonnet-4-6' : 'gpt-5.4',
    effect: 'high',
    text: `Output for turn ${String(turnSeq)}`,
    jobId: `job-${String(turnSeq)}`,
    ...overrides,
  };
}

export function createDiscussionSessionSnapshotFixture(
  overrides: Partial<DiscussionSessionSnapshot> = {},
): DiscussionSessionSnapshot {
  const model = requireLoadedModelCatalog().defaultModel;
  const sessionId = overrides.sessionId ?? 'disc-fixture-1';
  return {
    sessionId,
    workspaceId: '11111111-1111-4111-8111-111111111111',
    workspaceName: 'fixture-workspace',
    workspacePath: '/tmp/fixture-workspace',
    title: 'Fixture discussion',
    goal: 'Evaluate contract invariants',
    maxRounds: 2,
    models: { a: model, moderator: model, b: model },
    effects: { ...TEST_DISCUSSION_EFFECTS },
    attachedSkillIds: [],
    steps: [],
    turns: [],
    activeStep: null,
    activeSteps: [],
    status: 'completed',
    result: null,
    unavailableMessage: null,
    roundCounter: 1,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}
