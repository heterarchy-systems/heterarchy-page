// Domain API types (orchestration) — split from src/renderer/api/types.ts.


import type { DagRunEventId, DagRunEventSeq, DagRunId, DagRunMemberId, DagRunPanelId, DagRunVerdictId, LocationId, LocationRevision, RequestId, ScopeRevision, SseEpoch, SseSequence, WorkspaceId, WorkspaceRevision } from '../../../shared/ids';
import type { ConvergenceLoopSpec, ConvergenceRoundRecord, EdgeDispatchedPromptReceipt } from '../dagConvergenceTypes';
import type { DagRunAcceptanceCriterion, DagRunDriverStatus, DagRunEscalation, DagRunTerminalDisposition, DagSettlementMode, SettlementQualityKind } from '../dagRunDriverTypes';
import type { DagRunMember } from './dagRunEntities';
import type { ForgeDagRunSettlementGetResult } from './forge';
import type { DagRun, DagRunEventAuthorKind, DagRunPanelSeatKind, DagRunVerdictOutcome, RealtimeEventKind, RealtimeResyncReason } from './primitives';

export interface RegisteredWorkspaceScope {
  readonly workspaceId: WorkspaceId;
  readonly locationId: LocationId;
  readonly locationRevision: LocationRevision;
  readonly workspaceRevision: WorkspaceRevision;
  readonly locator: string;
  readonly active: boolean;
  readonly revision: ScopeRevision;
  readonly generation: number;
  readonly updatedAtMs: number;
  readonly replayed: boolean;
}

export interface RegisterWorkspaceScopeRequest {
  readonly requestId: RequestId;
  readonly expectedRevision: ScopeRevision;
  readonly scope: {
    readonly workspaceId: WorkspaceId;
    readonly locationId: LocationId;
    readonly locationRevision: LocationRevision;
    readonly workspaceRevision: WorkspaceRevision;
    readonly locator: string;
  };
}

export type DagRunRoleKindInput = 'coordinator' | 'researcher' | 'worker' | 'reviewer' | 'verifier' | 'synthesizer' | 'helper' | 'monitor';

export interface DagRunEvent {
  readonly eventId: DagRunEventId;
  readonly workspaceId: WorkspaceId;
  readonly dagRunId: DagRunId;
  readonly seq: DagRunEventSeq;
  readonly authorKind: DagRunEventAuthorKind;
  readonly authorMemberId: DagRunMemberId | null;
  readonly authorName: string;
  readonly authorEpoch: number | null;
  readonly body: string;
  readonly createdAtMs: number;
}

export interface DagRunVerificationPanel {
  readonly panelId: DagRunPanelId;
  readonly dagRunId: DagRunId;
  readonly workspaceId: WorkspaceId;
  readonly requiredQuorum: number;
  readonly autoCreated: boolean;
  readonly seats: readonly {
    readonly memberId: DagRunMemberId;
    readonly seatKind: DagRunPanelSeatKind;
    readonly assignedAtMs: number;
  }[];
  readonly createdAtMs: number;
  readonly replayed: boolean;
}

export interface DagRunVerdict {
  readonly verdictId: DagRunVerdictId;
  readonly requestId: RequestId;
  readonly panelId: DagRunPanelId;
  readonly dagRunId: DagRunId;
  readonly verifierMemberId: DagRunMemberId;
  readonly outcome: DagRunVerdictOutcome;
  readonly reviewedDiffDigestHex: string;
  readonly rationale: string;
  readonly recordedAtMs: number;
  readonly replayed: boolean;
}

export interface DagRunConvergenceGate {
  readonly panelId: DagRunPanelId;
  readonly dagRunId: DagRunId;
  readonly convergedDiffDigestHex: string;
  readonly requiredQuorum: number;
  readonly acceptedVerdicts: readonly DagRunVerdict[];
}

export interface DagRunInspection {
  readonly run: DagRun;
  readonly members: readonly DagRunMember[];
  readonly verificationPanel: DagRunVerificationPanel | null;
  readonly verdicts: readonly DagRunVerdict[];
  readonly driverStatus?: DagRunDriverStatus | undefined;
  readonly terminalDisposition?: DagRunTerminalDisposition | null | undefined;
  readonly terminalSummary?: string | null | undefined;
  readonly acceptanceCriteria: readonly DagRunAcceptanceCriterion[];
  readonly settlementMode?: DagSettlementMode | null | undefined;
  readonly settlementQuality?: SettlementQualityKind | null | undefined;
  readonly activeEscalation?: DagRunEscalation | null | undefined;
  readonly convergenceLoop?: ConvergenceLoopSpec | null | undefined;
  readonly convergenceRounds?: readonly ConvergenceRoundRecord[] | undefined;
  readonly promptReceipts?: readonly EdgeDispatchedPromptReceipt[] | undefined;
}

export interface DagRunEventsPage {
  readonly events: readonly DagRunEvent[];
  readonly nextAfterSeq: DagRunEventSeq | null;
  readonly hasMore: boolean;
}

export interface PostDagRunEventRequest {
  readonly eventId: DagRunEventId;
  readonly authorMemberId?: DagRunMemberId | null | undefined;
  readonly body: string;
}

export interface PostDagRunEventResponse {
  readonly event: DagRunEvent;
  readonly wokenMemberIds: readonly DagRunMemberId[];
  readonly coalescedWakeMemberIds: readonly DagRunMemberId[];
  readonly replayed: boolean;
}

export interface ConvergeDagRunResponse {
  readonly run: DagRun;
  readonly settled: boolean;
  readonly gate: DagRunConvergenceGate | null;
}

export interface MixedDagRunOverviewResponse {
  readonly workspaceId: WorkspaceId;
  readonly dagRunId: DagRunId;
  readonly forgeSettlement: ForgeDagRunSettlementGetResult;
  readonly orchestration: DagRunInspection;
}

export interface OrchestrationRealtimeEvent {
  readonly epoch: SseEpoch;
  readonly sequence: SseSequence;
  readonly kind: RealtimeEventKind;
  readonly resourceId: string;
  readonly resourceRevision: number;
  readonly workspaceId: WorkspaceId | null;
  readonly occurredAtMs: number;
}

export interface OrchestrationResyncNotice {
  readonly reason: RealtimeResyncReason;
  readonly currentEpoch: SseEpoch;
  readonly lastDeliveredSequence: SseSequence;
}

export type OrchestrationSseMessage =
  | {
      readonly type: 'state_changed';
      readonly id: string;
      readonly event: OrchestrationRealtimeEvent;
    }
  | {
      readonly type: 'resync_required';
      readonly retryMs: number | null;
      readonly notice: OrchestrationResyncNotice;
    };
