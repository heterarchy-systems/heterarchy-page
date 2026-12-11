/**
 * Wire types for Project-First Phase 3 (P3) — Project Situation Board (`G7`).
 *
 * Authority: `wire-project-first-p3.md` §1–§4.
 */

export const SITUATION_BOARD_BUCKETS = [
  'NEEDS_OWNER',
  'READY_FOR_REVIEW',
  'IN_PROGRESS',
  'BLOCKED',
  'COMPLETED',
] as const;

export type SituationBoardBucket = (typeof SITUATION_BOARD_BUCKETS)[number];

export const SITUATION_BOARD_ITEM_KINDS = [
  'DAG_RUN',
  'MISSION',
  'GOVERNANCE_DECISION',
  'GOVERNANCE_PROCEDURE',
  'DISCUSSION',
  'SCHEDULE',
] as const;

export type SituationBoardItemKind = (typeof SITUATION_BOARD_ITEM_KINDS)[number];

export const SITUATION_BOARD_WAIT_REASONS = [
  'NONE',
  'OWNER_DECISION',
  'OWNER_SETTLEMENT',
  'DISPATCH_UNKNOWN',
  'PROVIDER_RATE_LIMIT',
  'BUDGET_LIMIT',
  'AGENT_RESPONSE',
  'UPSTREAM_DEPENDENCY',
  'PLAN_DRAFT',
  'WAITING_EXECUTOR',
  'NO_ACTIVE_WORKER',
  'SCHEDULE_BLOCKED',
  'DISCUSSION_PAUSED',
  'DISCUSSION_UNAVAILABLE',
] as const;

export type SituationBoardWaitReason = (typeof SITUATION_BOARD_WAIT_REASONS)[number];

export const SITUATION_BOARD_UPCOMING_KINDS = [
  'GOVERNANCE_OPINIONS_DEADLINE',
  'GOVERNANCE_BALLOTS_DEADLINE',
  'GOVERNANCE_STATEMENTS_DEADLINE',
  'GOVERNANCE_VERIFICATION_DEADLINE',
  'MISSION_SUBMISSION_CUTOFF',
  'MISSION_CHECKPOINT',
  'SCHEDULE_NEXT_RUN',
] as const;

export type SituationBoardUpcomingKind = (typeof SITUATION_BOARD_UPCOMING_KINDS)[number];

export const SITUATION_BOARD_DRILL_DOWN_TARGETS = [
  'DAG_RUN',
  'GOVERNANCE',
  'DECISION_INBOX',
  'MISSION',
  'DISCUSSION',
  'SCHEDULE',
] as const;

export type SituationBoardDrillDownTarget = (typeof SITUATION_BOARD_DRILL_DOWN_TARGETS)[number];

export interface SituationBoardBucketCounts {
  readonly needsOwner: number;
  readonly readyForReview: number;
  readonly inProgress: number;
  readonly blocked: number;
  readonly completed: number;
}

export interface SituationBoardDrillDown {
  readonly target: SituationBoardDrillDownTarget;
  readonly dagRunId: string | null;
  readonly organizationId: string | null;
  readonly teamId: string | null;
  readonly decisionId: string | null;
  readonly missionId: string | null;
  readonly discussionSessionId: string | null;
  readonly scheduleId: string | null;
}

export interface SituationBoardItem {
  readonly itemId: string;
  readonly kind: SituationBoardItemKind;
  readonly bucket: SituationBoardBucket;
  readonly waitReason: SituationBoardWaitReason;
  readonly title: string;
  readonly stateLabel: string;
  readonly statusDetail: string | null;
  readonly teamId: string | null;
  readonly teamName: string | null;
  readonly organizationId: string | null;
  readonly subjectId: string;
  readonly artifactHint: string | null;
  readonly startedAtMs: number;
  readonly waitingOwnerSinceMs: number | null;
  readonly lastActivityAtMs: number;
  readonly nextDeadlineAtMs: number | null;
  readonly drillDown: SituationBoardDrillDown;
}

export interface SituationBoardUpcomingItem {
  readonly eventId: string;
  readonly kind: SituationBoardUpcomingKind;
  readonly title: string;
  readonly dueAtMs: number;
  readonly teamId: string | null;
  readonly teamName: string | null;
  readonly itemId: string | null;
}

export interface ProjectSituationBoardResponse {
  readonly projectId: string;
  readonly projectName: string;
  readonly workspaceId: string;
  readonly organizationId: string | null;
  readonly organizationName: string | null;
  readonly generatedAtMs: number;
  readonly counts: SituationBoardBucketCounts;
  readonly items: readonly SituationBoardItem[];
  readonly upcoming: readonly SituationBoardUpcomingItem[];
}
