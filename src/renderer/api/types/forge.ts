// Domain API types (forge) — split from src/renderer/api/types.ts.


import type { ActivityId, GoalId, LocationId, LocationRevision, NodeId, WorkspaceId, WorkspaceRevision } from '../../../shared/ids';
import type { LocationState } from './primitives';

export interface HealthzResponse {
  readonly status: 'alive';
  readonly requestId: string;
}

export interface ForgeLocationEntry {
  readonly location_id: LocationId;
  readonly display_name: string;
  readonly revision: LocationRevision;
  readonly state: LocationState;
}

export interface ForgeWorkspaceEntry {
  readonly locator: string;
  readonly display_name: string;
  readonly workspace_id: WorkspaceId;
  readonly workspace_revision: WorkspaceRevision;
}

type ForgeDashboardDagSourceState = 'current' | 'unknown' | 'stale';

export type ForgeDashboardDagNodeStatus =
  | 'pending'
  | 'running'
  | 'stopped'
  | 'verified'
  | 'failed'
  | 'unknown';

export type ForgeCanonicalDagStatus = 'pending' | 'settled' | 'unknown';

export interface ForgeDashboardDagNode {
  readonly nodeId: NodeId;
  readonly title: string;
  readonly nodeRevision: number;
  readonly status: ForgeDashboardDagNodeStatus;
}

export interface ForgeDashboardDagCounts {
  readonly pending: number;
  readonly running: number;
  readonly stopped: number;
  readonly verified: number;
  readonly failed: number;
  readonly unknown: number;
}

export interface ForgeCanonicalDagSettlement {
  readonly status: ForgeCanonicalDagStatus;
}

export interface ForgeDagProgressResponse {
  readonly workspaceId: WorkspaceId;
  readonly activityId: ActivityId;
  readonly goalId: GoalId;
  readonly goalRevision: number | null;
  readonly dagRevision: number | null;
  readonly revisionId: string | null;
  readonly sourceState: ForgeDashboardDagSourceState;
  readonly nodes: readonly ForgeDashboardDagNode[];
  readonly counts: ForgeDashboardDagCounts;
  readonly canonical: ForgeCanonicalDagSettlement;
}

export interface ForgeErrorDetails {
  readonly code: string;
  readonly message: string;
  readonly category: string;
  readonly retryable: boolean;
  readonly recovery_action: string;
  readonly recovery_hint: string;
}
