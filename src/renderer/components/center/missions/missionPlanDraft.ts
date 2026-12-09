import type { PublishPlanInput } from '../../../api/organizationMissionCommands';
import type { MissionPlan } from '../../../api/organizationMissionTypes';
import {
  ACCEPTANCE_CRITERIA_MAX_BYTES,
  PLAN_CANDIDATES_MAX,
  PLAN_CHECKPOINT_HORIZON_MS,
  PLAN_OBLIGATIONS_MAX,
  isBoundedText,
  isValidObligationStars,
} from '../../../api/organizationMissionWire';
import { fromLocalInputValue, toLocalInputValue } from './missionPhase';

/** One editable obligation row. `key` is a local row identity, never sent. */
export interface ObligationDraft {
  readonly key: string;
  readonly assigneeParticipationId: string;
  readonly weight: string;
  readonly acceptanceCriteria: string;
}

export interface PlanDraft {
  readonly submissionDeadline: string;
  readonly decisionCheckpoint: string;
  readonly obligations: readonly ObligationDraft[];
  readonly candidateParticipationIds: readonly string[];
}

export type PlanIssue =
  | 'submissionDeadlineRequired'
  | 'submissionDeadlinePast'
  | 'checkpointRequired'
  | 'checkpointBeforeDeadline'
  | 'checkpointTooFar'
  | 'obligationsRequired'
  | 'obligationsTooMany'
  | 'candidateNotAssignee'
  | 'candidatesTooMany'
  | 'candidatesNotAllowed';

export type ObligationIssue = 'assigneeRequired' | 'weightInvalid' | 'criteriaInvalid';

export interface PlanValidation {
  readonly issues: readonly PlanIssue[];
  /** Issues of each obligation row, by row key. */
  readonly obligationIssues: ReadonlyMap<string, readonly ObligationIssue[]>;
}

export interface PlanContext {
  readonly nowMs: number;
  /** Participation ids of the team's current members. */
  readonly memberIds: ReadonlySet<string>;
  readonly candidatesAllowed: boolean;
}

export function newObligationDraft(): ObligationDraft {
  return { key: globalThis.crypto.randomUUID(), assigneeParticipationId: '', weight: '1', acceptanceCriteria: '' };
}

export function emptyPlanDraft(): PlanDraft {
  return { submissionDeadline: '', decisionCheckpoint: '', obligations: [newObligationDraft()], candidateParticipationIds: [] };
}

/** Draft that reproduces the latest published version, so an edit starts from what was published. */
export function draftFromPlan(plan: MissionPlan): PlanDraft {
  return {
    submissionDeadline: toLocalInputValue(plan.t1SubmissionCutoffMs),
    decisionCheckpoint: toLocalInputValue(plan.t2CheckpointMs),
    obligations: plan.obligations.map((obligation) => ({
      ...newObligationDraft(),
      assigneeParticipationId: obligation.assigneeParticipationId,
      weight: String(obligation.weight),
      acceptanceCriteria: obligation.acceptanceCriteria,
    })),
    candidateParticipationIds: plan.candidates.map((candidate) => candidate.participationId),
  };
}

/** Difficulty stars of a draft row (1 to 5); a legacy weight carried over from an older plan is not valid. */
export function parseWeight(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const weight = Number(trimmed);
  return isValidObligationStars(weight) ? weight : null;
}

export function draftAssigneeIds(draft: PlanDraft): ReadonlySet<string> {
  return new Set(draft.obligations.map((row) => row.assigneeParticipationId).filter((id) => id.length > 0));
}

function obligationRowIssues(row: ObligationDraft, context: PlanContext): readonly ObligationIssue[] {
  const issues: ObligationIssue[] = [];
  if (!context.memberIds.has(row.assigneeParticipationId)) issues.push('assigneeRequired');
  if (parseWeight(row.weight) === null) issues.push('weightInvalid');
  if (!isBoundedText(row.acceptanceCriteria, ACCEPTANCE_CRITERIA_MAX_BYTES)) issues.push('criteriaInvalid');
  return issues;
}

function timelineIssues(draft: PlanDraft, nowMs: number): readonly PlanIssue[] {
  const t1 = fromLocalInputValue(draft.submissionDeadline);
  const t2 = fromLocalInputValue(draft.decisionCheckpoint);
  const issues: PlanIssue[] = [];
  if (t1 === null) issues.push('submissionDeadlineRequired');
  else if (t1 <= nowMs) issues.push('submissionDeadlinePast');
  if (t2 === null) issues.push('checkpointRequired');
  else if (t1 !== null && t2 < t1) issues.push('checkpointBeforeDeadline');
  else if (t2 > nowMs + PLAN_CHECKPOINT_HORIZON_MS) issues.push('checkpointTooFar');
  return issues;
}

function candidateIssues(draft: PlanDraft, context: PlanContext): readonly PlanIssue[] {
  const candidates = draft.candidateParticipationIds;
  if (candidates.length === 0) return [];
  if (!context.candidatesAllowed) return ['candidatesNotAllowed'];
  const issues: PlanIssue[] = [];
  const assignees = draftAssigneeIds(draft);
  if (candidates.some((id) => !assignees.has(id))) issues.push('candidateNotAssignee');
  if (candidates.length > PLAN_CANDIDATES_MAX) issues.push('candidatesTooMany');
  return issues;
}

export function validatePlanDraft(draft: PlanDraft, context: PlanContext): PlanValidation {
  const issues: PlanIssue[] = [...timelineIssues(draft, context.nowMs)];
  if (draft.obligations.length === 0) issues.push('obligationsRequired');
  if (draft.obligations.length > PLAN_OBLIGATIONS_MAX) issues.push('obligationsTooMany');
  issues.push(...candidateIssues(draft, context));
  const obligationIssues = new Map<string, readonly ObligationIssue[]>();
  for (const row of draft.obligations) {
    const rowIssues = obligationRowIssues(row, context);
    if (rowIssues.length > 0) obligationIssues.set(row.key, rowIssues);
  }
  return { issues, obligationIssues };
}

export function isPlanValid(validation: PlanValidation): boolean {
  return validation.issues.length === 0 && validation.obligationIssues.size === 0;
}

/** Publish input of a valid draft; null when the draft is not valid. */
export function publishInputFromDraft(
  draft: PlanDraft,
  plan: MissionPlan | null,
  context: PlanContext,
): PublishPlanInput | null {
  const t1 = fromLocalInputValue(draft.submissionDeadline);
  const t2 = fromLocalInputValue(draft.decisionCheckpoint);
  if (t1 === null || t2 === null || !isPlanValid(validatePlanDraft(draft, context))) return null;
  return {
    planId: plan?.planId ?? null,
    expectedPlanRevision: plan?.revision ?? 0,
    t1SubmissionCutoffMs: t1,
    t2CheckpointMs: t2,
    candidateParticipationIds: [...draft.candidateParticipationIds],
    obligations: draft.obligations.map((row) => ({
      assigneeParticipationId: row.assigneeParticipationId,
      weight: parseWeight(row.weight) ?? 0,
      acceptanceCriteria: row.acceptanceCriteria,
    })),
  };
}

/** Whether the draft differs from the published version (ignoring local row keys). */
export function draftDiffersFromPlan(draft: PlanDraft, plan: MissionPlan | null): boolean {
  if (plan === null) return true;
  const strip = (value: PlanDraft): string =>
    JSON.stringify({
      ...value,
      obligations: value.obligations.map((row) => [row.assigneeParticipationId, row.weight, row.acceptanceCriteria]),
    });
  return strip(draft) !== strip(draftFromPlan(plan));
}
