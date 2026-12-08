import { describe, expect, it } from 'vitest';
import {
  parseWeight,
  publishInputFromDraft,
  validatePlanDraft,
  type PlanContext,
  type PlanDraft,
} from '../../src/renderer/components/center/missions/missionPlanDraft';
import { MEMBER_A_PARTICIPATION_ID, MEMBER_B_PARTICIPATION_ID } from '../fixtures/nativeOrganizationWire';

const NOW = new Date('2026-12-10T09:00').getTime();
const CONTEXT: PlanContext = {
  nowMs: NOW,
  memberIds: new Set([MEMBER_A_PARTICIPATION_ID, MEMBER_B_PARTICIPATION_ID]),
  candidatesAllowed: true,
};

function draft(overrides: Partial<PlanDraft> = {}): PlanDraft {
  return {
    submissionDeadline: '2026-12-10T13:00',
    decisionCheckpoint: '2026-12-10T15:00',
    obligations: [
      { key: 'a', assigneeParticipationId: MEMBER_A_PARTICIPATION_ID, weight: '3', acceptanceCriteria: 'Ship' },
    ],
    candidateParticipationIds: [MEMBER_A_PARTICIPATION_ID],
    ...overrides,
  };
}

describe('plan draft validation', () => {
  it('accepts a complete draft and converts it to an exact publish input', () => {
    const valid = draft();
    expect(validatePlanDraft(valid, CONTEXT)).toEqual({ issues: [], obligationIssues: new Map() });
    expect(publishInputFromDraft(valid, null, CONTEXT)).toEqual({
      planId: null,
      expectedPlanRevision: 0,
      t1SubmissionCutoffMs: new Date('2026-12-10T13:00').getTime(),
      t2CheckpointMs: new Date('2026-12-10T15:00').getTime(),
      candidateParticipationIds: [MEMBER_A_PARTICIPATION_ID],
      obligations: [{ assigneeParticipationId: MEMBER_A_PARTICIPATION_ID, weight: 3, acceptanceCriteria: 'Ship' }],
    });
  });

  it('rejects a candidate without an obligation and candidates on a team that already had a leader', () => {
    const notAssignee = draft({ candidateParticipationIds: [MEMBER_B_PARTICIPATION_ID] });
    expect(validatePlanDraft(notAssignee, CONTEXT).issues).toEqual(['candidateNotAssignee']);
    expect(publishInputFromDraft(notAssignee, null, CONTEXT)).toBeNull();
    expect(validatePlanDraft(draft(), { ...CONTEXT, candidatesAllowed: false }).issues).toEqual(['candidatesNotAllowed']);
  });

  it('rejects a decision checkpoint before the submission deadline and a deadline that is not in the future', () => {
    const reversed = draft({ decisionCheckpoint: '2026-12-10T12:59' });
    expect(validatePlanDraft(reversed, CONTEXT).issues).toEqual(['checkpointBeforeDeadline']);
    const sameTime = draft({ decisionCheckpoint: '2026-12-10T13:00' });
    expect(validatePlanDraft(sameTime, CONTEXT).issues).toEqual([]);
    const past = draft({ submissionDeadline: '2026-12-10T09:00', decisionCheckpoint: '2026-12-10T10:00' });
    expect(validatePlanDraft(past, CONTEXT).issues).toEqual(['submissionDeadlinePast']);
  });

  it('rejects a decision checkpoint more than 366 days from now, as the server does', () => {
    const atHorizon = draft({ decisionCheckpoint: '2027-12-11T09:00' });
    expect(validatePlanDraft(atHorizon, CONTEXT).issues).toEqual([]);
    const beyond = draft({ decisionCheckpoint: '2027-12-11T09:01' });
    expect(validatePlanDraft(beyond, CONTEXT).issues).toEqual(['checkpointTooFar']);
    expect(publishInputFromDraft(beyond, null, CONTEXT)).toBeNull();
  });

  it('rejects control characters other than tab and newline in the acceptance criteria', () => {
    const row = (acceptanceCriteria: string) => ({ key: 'x', assigneeParticipationId: MEMBER_A_PARTICIPATION_ID, weight: '1', acceptanceCriteria });
    const issuesOf = (text: string) =>
      validatePlanDraft(draft({ obligations: [row(text)], candidateParticipationIds: [] }), CONTEXT).obligationIssues.get('x');
    expect(issuesOf('Ship\tthe\nrelease')).toBeUndefined();
    expect(['Ship\u0007', 'Ship\r\n', 'Ship\u007f'].map(issuesOf)).toEqual([['criteriaInvalid'], ['criteriaInvalid'], ['criteriaInvalid']]);
  });

  it('accepts only whole weights from 1 to 1,000,000 and members of the team', () => {
    expect(['1', '1000000'].map(parseWeight)).toEqual([1, 1_000_000]);
    expect(['0', '1000001', '1.5', '-1', '1e3', ''].map(parseWeight)).toEqual([null, null, null, null, null, null]);
    const row = { key: 'x', assigneeParticipationId: 'not-a-member', weight: '0', acceptanceCriteria: ' ' };
    const result = validatePlanDraft(draft({ obligations: [row], candidateParticipationIds: [] }), CONTEXT);
    expect(result.obligationIssues.get('x')).toEqual(['assigneeRequired', 'weightInvalid', 'criteriaInvalid']);
  });
});
