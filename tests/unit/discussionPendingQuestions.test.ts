import { describe, expect, it } from 'vitest';
import type {
  DiscussionMultipartySessionFields,
  DiscussionPhasePlan,
  DiscussionPhasePlanAssignment,
  DiscussionStepAttribution,
} from '../../src/renderer/api/types';
import { collectPendingQuestionCards } from '../../src/renderer/components/center/discussionPendingQuestions';
import type { DiscussionStepSpec, DiscussionTurn } from '../../src/renderer/components/center/runDiscussion';
import { i18n } from '../../src/renderer/i18n';

const t = i18n.t.bind(i18n);

function assignment(
  overrides: Partial<DiscussionPhasePlanAssignment> &
    Pick<DiscussionPhasePlanAssignment, 'participantId' | 'issueId'>,
): DiscussionPhasePlanAssignment {
  return {
    sourceClaimId: null,
    sourceTurnSeq: 2,
    required: true,
    question: `${overrides.participantId} 질문`,
    parallelizable: false,
    maxResponseChars: null,
    ...overrides,
  };
}

function plan(
  planId: string,
  phaseId: string,
  assignments: readonly DiscussionPhasePlanAssignment[],
): DiscussionPhasePlan {
  return {
    planId,
    phaseId,
    cycleIndex: 1,
    baselineId: 'base-1',
    issues: [],
    deferredIssues: [],
    assignments,
  };
}

function stepAttribution(
  stepIndex: number,
  participantId: string,
  phaseId: string,
  assignedIssueIds: readonly string[],
): DiscussionStepAttribution {
  return {
    stepIndex,
    stepId: `step-${String(stepIndex)}`,
    participantId,
    phaseId,
    phaseKind: 'phase_3_cross_review',
    required: true,
    parallelGroup: null,
    baselineId: null,
    assignedIssueIds,
  };
}

function step(stepIndex: number, status: DiscussionStepSpec['status']): DiscussionStepSpec {
  return {
    stepIndex,
    round: 2,
    role: 'a',
    shortLabel: `S${String(stepIndex)}`,
    title: `Step ${String(stepIndex)}`,
    instruction: '',
    status,
  };
}

function turn(turnSeq: number, participantId: string, stepIndex: number, phaseId: string): DiscussionTurn {
  return {
    turnSeq,
    role: 'a',
    participantId,
    phaseId,
    stepIndex,
    model: 'm',
    text: '답변',
    jobId: `job-${String(turnSeq)}`,
  };
}

const CROSS = 'epoch-1:phase_3_cross_review';
const REBUTTAL = 'epoch-1:phase_3_rebuttal';

describe('collectPendingQuestionCards', () => {
  it('names the moderator as asker and drops an assignment once its step committed a turn', () => {
    const multiparty: DiscussionMultipartySessionFields = {
      phasePlans: [
        plan('plan-1', CROSS, [
          assignment({ participantId: 'seat-2', issueId: 'iss-1' }),
          assignment({ participantId: 'seat-3', issueId: 'iss-1', askedByParticipantId: 'moderator' }),
        ]),
      ],
      stepAttributions: [stepAttribution(4, 'seat-2', CROSS, ['iss-1'])],
      turnAttributions: [
        {
          turnSeq: 7,
          participantId: 'seat-2',
          stepId: 'step-4',
          phaseId: CROSS,
          baselineId: null,
          legacyTriad: false,
          envelopeValid: true,
          proseText: null,
          formatRepaired: false,
        },
      ],
    };
    const cards = collectPendingQuestionCards({
      multiparty,
      turns: [turn(7, 'seat-2', 4, CROSS)],
      steps: [step(4, 'completed')],
      running: true,
      t,
    });
    expect(cards).toHaveLength(1);
    expect(cards[0]?.askerLabel).toBe('중재자');
    expect(cards[0]?.responderLabel).toBe('seat-3');
    expect(cards[0]?.statusLabel).toBe('응답 대기');
  });

  it('keeps a question pending when its step did not complete, even if a turn was attempted', () => {
    const multiparty: DiscussionMultipartySessionFields = {
      phasePlans: [plan('plan-1', CROSS, [assignment({ participantId: 'seat-2', issueId: 'iss-1' })])],
      stepAttributions: [stepAttribution(4, 'seat-2', CROSS, ['iss-1'])],
    };
    const cards = collectPendingQuestionCards({
      multiparty,
      turns: [turn(7, 'seat-2', 4, CROSS)],
      steps: [step(4, 'failed')],
      running: true,
      t,
    });
    expect(cards).toHaveLength(1);
  });

  it('shows the critic as asker for a rebuttal and tracks every plan, not only the last', () => {
    const multiparty: DiscussionMultipartySessionFields = {
      phasePlans: [
        plan('plan-1', CROSS, [assignment({ participantId: 'seat-2', issueId: 'iss-1' })]),
        plan('plan-rebuttal', REBUTTAL, [
          assignment({
            participantId: 'seat-3',
            issueId: 'iss-1',
            askedByParticipantId: 'seat-2',
            sourceTurnSeq: 5,
          }),
        ]),
      ],
      stepAttributions: [stepAttribution(4, 'seat-2', CROSS, ['iss-1'])],
    };
    const cards = collectPendingQuestionCards({
      multiparty,
      turns: [turn(7, 'seat-2', 4, CROSS)],
      steps: [step(4, 'completed')],
      running: true,
      t,
    });
    expect(cards.map((card) => `${card.askerLabel} → ${card.responderLabel}`)).toEqual([
      'seat-2 → seat-3',
    ]);
    expect(cards[0]?.sourceTurnSeq).toBe(5);
  });

  it('does not treat an earlier epoch\'s answered step as answering the follow-up epoch question', () => {
    const epoch1Cross = 'epoch-1:phase_3_cross_review';
    const epoch2Cross = 'epoch-2:phase_3_cross_review';
    const multiparty: DiscussionMultipartySessionFields = {
      phasePlans: [plan('plan-e2', epoch2Cross, [assignment({ participantId: 'seat-2', issueId: 'iss-1' })])],
      stepAttributions: [stepAttribution(4, 'seat-2', epoch1Cross, ['iss-1'])],
    };
    const cards = collectPendingQuestionCards({
      multiparty,
      turns: [turn(7, 'seat-2', 4, epoch1Cross)],
      steps: [step(4, 'completed')],
      running: true,
      t,
    });
    expect(cards.map((card) => card.responderLabel)).toEqual(['seat-2']);
  });

  it('is empty after completion when everything was answered or nothing is unresolved', () => {
    const multiparty: DiscussionMultipartySessionFields = {
      phasePlans: [plan('plan-1', CROSS, [assignment({ participantId: 'seat-2', issueId: 'iss-1' })])],
      stepAttributions: [stepAttribution(4, 'seat-2', CROSS, ['iss-1'])],
    };
    const cards = collectPendingQuestionCards({
      multiparty,
      turns: [turn(7, 'seat-2', 4, CROSS)],
      steps: [step(4, 'completed')],
      running: false,
      t,
    });
    expect(cards).toEqual([]);
  });

  it('keeps outcome-reported unresolved questions after completion with the asker from the plan and a distinct finished label', () => {
    const multiparty: DiscussionMultipartySessionFields = {
      phasePlans: [
        plan('plan-1', CROSS, [assignment({ participantId: 'seat-2', issueId: 'iss-1' })]),
        plan('plan-rebuttal', REBUTTAL, [
          assignment({ participantId: 'seat-2', issueId: 'iss-1', askedByParticipantId: 'seat-3' }),
        ]),
      ],
      outcomeAxes: {
        terminationAxis: 'completed',
        issueOutcomes: [],
        participationCompleteness: { complete: true, requiredTotal: 0, requiredCompleted: 0, missing: [] },
        evidenceStatus: 'unverified',
        unreviewedIssueIds: [],
        unresolvedQuestions: [
          {
            questionId: 'q-1',
            issueId: 'iss-1',
            participantId: 'seat-2',
            question: '남은 질문',
            status: 'unanswered',
            reaskCount: 1,
            reasonCode: null,
          },
          {
            questionId: 'q-2',
            issueId: 'iss-1',
            participantId: 'seat-9',
            question: '답한 질문',
            status: 'answered',
            reaskCount: 0,
            reasonCode: null,
          },
        ],
      },
    };
    const finished = collectPendingQuestionCards({ multiparty, turns: [], running: false, t });
    expect(finished).toHaveLength(1);
    expect(finished[0]?.askerLabel).toBe('seat-3');
    expect(finished[0]?.statusLabel).toBe('미응답');
    expect(finished[0]?.badgeLabel).toContain('미응답');

    const live = collectPendingQuestionCards({ multiparty, turns: [], running: true, t });
    expect(live[0]?.statusLabel).toBe('응답 대기');
  });
});
