import type { ForgeDashboardDagNodeStatus } from '../../../api/types';

/** Leaf type module breaking type-only Cycle #3 around waveDagProjection & DagStudioStageGraph. */
export type WaveRoleKind =
  | 'RESEARCHER'
  | 'COORDINATOR'
  | 'WORKER'
  | 'REVIEWER'
  | 'VERIFIER'
  | 'SYNTHESIZER';

export type EffectiveDagNodeStatus = ForgeDashboardDagNodeStatus | 'cancelled' | 'blocked';
