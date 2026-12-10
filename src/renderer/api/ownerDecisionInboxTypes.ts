import type { NativeOrganization } from './nativeOrganizationTypes';
import type { OrchestratorDecision } from './orchestratorGovernanceTypes';
import type { NamedActor, RecallReview } from './organizationRecallTypes';
import type { OwnerDecision } from './organizationSuccessionTypes';

export interface ProjectOpenDecisionCount {
  readonly projectId: string;
  readonly workspaceId: string;
  readonly openDecisionCount: number;
  readonly scheduleAttentionCount: number;
}

export interface OwnerDecisionInboxBase {
  readonly projectId: string | null;
  readonly projectName: string | null;
  readonly organization: NativeOrganization;
}

export interface TeamOwnerDecisionInboxItem extends OwnerDecisionInboxBase {
  readonly teamId: string;
  readonly teamName: string;
  readonly teamDecision: OwnerDecision;
  readonly review: RecallReview | null;
  readonly leader: NamedActor | null;
  readonly orchestratorDecision: null;
}

export interface OrchestratorOwnerDecisionInboxItem extends OwnerDecisionInboxBase {
  readonly teamId: null;
  readonly teamName: null;
  readonly teamDecision: null;
  readonly review: null;
  readonly leader: null;
  readonly orchestratorDecision: OrchestratorDecision;
}

export type GatewayOpenOwnerDecisionItem =
  | TeamOwnerDecisionInboxItem
  | OrchestratorOwnerDecisionInboxItem;

export interface OwnerDecisionInbox {
  readonly totalCount: number;
  readonly byProject: readonly ProjectOpenDecisionCount[];
  readonly decisions: readonly GatewayOpenOwnerDecisionItem[];
}

export function inboxItemDecisionId(item: GatewayOpenOwnerDecisionItem): string {
  return item.teamDecision !== null ? item.teamDecision.decisionId : item.orchestratorDecision.decisionId;
}

export function inboxItemOpenedAtMs(item: GatewayOpenOwnerDecisionItem): number {
  return item.teamDecision !== null ? item.teamDecision.openedAtMs : item.orchestratorDecision.openedAtMs;
}
