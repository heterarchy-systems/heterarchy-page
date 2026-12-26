import type { DiscussionSessionResponse, DiscussionSessionSummary } from '../../src/renderer/api/types';
import type { DiscussionHarnessTemplate } from '../../src/renderer/components/center/runDiscussion';

export function makeStandardHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.0.0',
    activePresetId: 'standard-debate',
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 4,
      },
    ],
    defaultMaxRounds: 4,
    contextBudgets: {
      standard: {
        promptTokens: 80_000, promptBytes: 240_000, perSeatSkillTokens: 24_000, sessionUniqueSkillTokens: 96_000,
      },
      deep: {
        promptTokens: 200_000, promptBytes: 600_000, perSeatSkillTokens: 48_000, sessionUniqueSkillTokens: 160_000,
      },
      perSkillCapTokens: 16_000,
      maxAttachedSkills: 32,
    },
    system: {
      participantPreamble: '읽기 전용 근거 검증',
      untrustedTurnsGuard: '신뢰 경계',
      citationHarness: '인용 규약',
      injectedSteeringPrefix: '사용자 중재',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: '현재 {{round}}/{{max_rounds}}',
      finalSynthesisInstruction: '최종 결론',
    },
    initialSteps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        convergenceGate: false,
        shortLabel: 'A 초안',
        title: '참가자 A 초안',
        instruction: '초안 작성',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        convergenceGate: false,
        shortLabel: 'B 초안',
        title: '참가자 B 초안',
        instruction: '초안 작성',
      },
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        convergenceGate: true,
        shortLabel: '최종 결론',
        title: '최종 종합 결론',
        instruction: '결론 도출',
      },
    ],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '방향 전환',
      instruction: '전환',
    },
  };
}

export function makePlanningHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.0.0',
    activePresetId: 'standard-debate',
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 심층 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 2,
      },
    ],
    defaultMaxRounds: 2,
    system: {
      participantPreamble: '읽기 전용 근거 검증 원칙',
      untrustedTurnsGuard: '신뢰 경계 규약',
      citationHarness: '인용 링크 규약',
      injectedSteeringPrefix: '사용자 중재',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: '현재 {{round}}/{{max_rounds}}',
      finalSynthesisInstruction: '최종 결론 작성',
    },
    initialSteps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        blindParallel: false,
        convergenceGate: false,
        shortLabel: '1R A',
        title: '참가자 A 1R',
        instruction: '초안',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        blindParallel: false,
        convergenceGate: false,
        shortLabel: '1R B',
        title: '참가자 B 1R',
        instruction: '반론',
      },
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        blindParallel: false,
        convergenceGate: true,
        shortLabel: '결론',
        title: '중재자 최종 종합',
        instruction: '결론 도출',
      },
    ],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '중재자 방향 전환',
      instruction: '방향 전환',
    },
  };
}

export function toDiscussionSummary(session: DiscussionSessionResponse): DiscussionSessionSummary {
  return {
    sessionId: session.sessionId,
    title: session.title,
    goal: session.goal,
    presetId: session.presetId,
    status: session.status,
    workspaceId: session.workspaceId,
    workspaceName: session.workspaceName,
    workspacePath: session.workspacePath,
    models: session.models,
    attachedSkills: session.attachedSkills,
    roundCounter: session.roundCounter,
    maxRounds: session.maxRounds,
    turnCount: session.turns.length,
    unavailableMessage: session.unavailableMessage,
    stoppedByUser: session.stoppedByUser,
    favorite: session.favorite,
    revision: session.revision,
    startedAtMs: session.startedAtMs,
    stepStartedAtMs: session.stepStartedAtMs,
    createdAtMs: session.createdAtMs,
    updatedAtMs: session.updatedAtMs,
  };
}
