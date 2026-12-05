import type { TFunction } from 'i18next';
import type {
  DiscussionAppliedPersonas,
  DiscussionMultipartySessionFields,
  DiscussionPhasePlan,
  DiscussionPhasePlanAssignment,
  DiscussionSpec,
  DiscussionStepAttribution,
} from '../../api/types';
import { formatParticipantDisplayNameById } from './discussionArenaPresentation';
import { formatQuestionStatusLabel } from './discussionMultipartyConfig';
import type { DiscussionStepSpec, DiscussionTurn } from './runDiscussion';

export interface DiscussionPendingQuestionCard {
  readonly id: string;
  readonly badgeLabel: string;
  readonly question: string;
  /** Who asked: the moderator (also for legacy plans without asker) or the critic seat of a rebuttal. */
  readonly askerLabel: string;
  readonly responderLabel: string;
  readonly reaskCount: number;
  /** Turn being questioned, used only for the "view original" link. */
  readonly sourceTurnSeq: number | null;
  readonly statusLabel: string;
}

export interface CollectPendingQuestionCardsInput {
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly turns: readonly DiscussionTurn[];
  readonly steps?: readonly DiscussionStepSpec[] | undefined;
  readonly running: boolean;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly t: TFunction;
}

const MODERATOR_PARTICIPANT_ID = 'moderator';

function resolveAskerLabel(
  askedByParticipantId: string | null | undefined,
  spec: DiscussionSpec | null | undefined,
  t: TFunction,
): string {
  const askedBy = askedByParticipantId?.trim() ?? '';
  const isModerator =
    askedBy.length === 0 ||
    askedBy === MODERATOR_PARTICIPANT_ID ||
    (spec?.participants ?? []).some(
      (seat) => seat.participantId === askedBy && seat.role === 'moderator',
    );
  return isModerator
    ? t('discussionArena.presentation.moderator')
    : formatParticipantDisplayNameById(askedBy, spec, t);
}

function isStepAttributionCommitted(
  attribution: DiscussionStepAttribution,
  input: CollectPendingQuestionCardsInput,
): boolean {
  const stepStatus = input.steps?.find((step) => step.stepIndex === attribution.stepIndex)?.status;
  if (stepStatus !== undefined && stepStatus !== 'completed') {
    return false;
  }
  const committedTurnSeqs = new Set(
    (input.multiparty?.turnAttributions ?? [])
      .filter((item) => item.stepId === attribution.stepId)
      .map((item) => item.turnSeq),
  );
  return input.turns.some(
    (turn) =>
      (turn.turnSeq !== undefined && committedTurnSeqs.has(turn.turnSeq)) ||
      (turn.stepIndex === attribution.stepIndex &&
        turn.participantId === attribution.participantId &&
        turn.phaseId === attribution.phaseId),
  );
}

function isAssignmentAnswered(
  plan: DiscussionPhasePlan,
  assignment: DiscussionPhasePlanAssignment,
  input: CollectPendingQuestionCardsInput,
): boolean {
  return (input.multiparty?.stepAttributions ?? []).some(
    (attribution) =>
      attribution.participantId === assignment.participantId &&
      attribution.phaseId === plan.phaseId &&
      attribution.assignedIssueIds.includes(assignment.issueId) &&
      isStepAttributionCommitted(attribution, input),
  );
}

function findPlanAssignment(
  plans: readonly DiscussionPhasePlan[],
  participantId: string,
  issueId: string,
): DiscussionPhasePlanAssignment | undefined {
  for (const plan of [...plans].reverse()) {
    const match = plan.assignments.find(
      (assignment) => assignment.participantId === participantId && assignment.issueId === issueId,
    );
    if (match !== undefined) {
      return match;
    }
  }
  return undefined;
}

function collectUnresolvedQuestionCards(
  input: CollectPendingQuestionCardsInput,
  awaitingLabel: string,
): readonly DiscussionPendingQuestionCard[] {
  const { multiparty, t } = input;
  const spec = multiparty?.spec;
  const plans = multiparty?.phasePlans ?? [];
  const unresolved = (multiparty?.outcomeAxes?.unresolvedQuestions ?? []).filter(
    (item) => item.status !== 'answered',
  );
  return unresolved.map((item, idx) => {
    const planAssignment = findPlanAssignment(plans, item.participantId, item.issueId);
    const linkedIssue = multiparty?.issues?.find((iss) => iss.issueId === item.issueId);
    const status =
      item.status === 'unanswered' ? awaitingLabel : formatQuestionStatusLabel(item.status);
    return {
      id: item.questionId,
      badgeLabel: t('discussionArena.presentation.questionBadge', { index: idx + 1, status }),
      question: item.question,
      askerLabel: resolveAskerLabel(planAssignment?.askedByParticipantId, spec, t),
      responderLabel: formatParticipantDisplayNameById(item.participantId, spec, t),
      reaskCount: item.reaskCount,
      sourceTurnSeq: planAssignment?.sourceTurnSeq ?? linkedIssue?.sourceTurnSeqs.at(-1) ?? null,
      statusLabel: status,
    };
  });
}

/**
 * Questions still waiting for an answer. While running, every plan assignment without a completed,
 * committed step for the same seat, phase and issue is listed. Once the session stops, only
 * questions the final outcome reports as unresolved remain.
 */
export function collectPendingQuestionCards(
  input: CollectPendingQuestionCardsInput,
): readonly DiscussionPendingQuestionCard[] {
  const { multiparty, t } = input;
  const awaitingLabel = input.running
    ? t('discussionArena.presentation.questionAwaiting')
    : formatQuestionStatusLabel('unanswered');
  const unresolvedCards = collectUnresolvedQuestionCards(input, awaitingLabel);
  if (unresolvedCards.length > 0 || !input.running) {
    return unresolvedCards;
  }

  const spec = multiparty?.spec;
  const cards: DiscussionPendingQuestionCard[] = [];
  for (const plan of multiparty?.phasePlans ?? []) {
    plan.assignments.forEach((assignment, assignmentIdx) => {
      if (
        assignment.question.trim().length === 0 ||
        isAssignmentAnswered(plan, assignment, input)
      ) {
        return;
      }
      cards.push({
        id: `${plan.planId}-${assignment.participantId}-${String(assignmentIdx)}`,
        badgeLabel: t('discussionArena.presentation.questionBadge', {
          index: cards.length + 1,
          status: awaitingLabel,
        }),
        question: assignment.question,
        askerLabel: resolveAskerLabel(assignment.askedByParticipantId, spec, t),
        responderLabel: formatParticipantDisplayNameById(assignment.participantId, spec, t),
        reaskCount: 0,
        sourceTurnSeq: assignment.sourceTurnSeq,
        statusLabel: awaitingLabel,
      });
    });
  }
  return cards;
}
