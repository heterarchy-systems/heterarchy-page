import { organizationGovernanceFailureCode } from '../api/organizationGovernanceWire';
import {
  inboxItemDecisionId,
  type GatewayOpenOwnerDecisionItem,
  type OwnerDecisionInbox,
  type ProjectOpenDecisionCount,
} from '../api/ownerDecisionInboxTypes';

export type GatewayOnlineStatus = 'online' | 'checking' | 'offline';

export type InboxLoadState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'loaded'; readonly inbox: OwnerDecisionInbox }
  | { readonly kind: 'error'; readonly message: string };

export type InboxBadgeState =
  | { readonly kind: 'unknown' }
  | { readonly kind: 'loaded'; readonly totalCount: number };

export type InboxSwitcherState =
  | { readonly kind: 'unknown' }
  | { readonly kind: 'loaded'; readonly byProject: readonly ProjectOpenDecisionCount[] };

export interface ClosingRefusalEntry {
  readonly decisionId: string;
  readonly refusedAtMs: number;
  readonly seqAtRefusal: number;
  readonly message: string;
}

export interface ResolvedDecisionReceipt {
  readonly decisionId: string;
  readonly sortAnchorOpenedAtMs: number;
  readonly projectId: string | null;
  readonly projectName: string | null;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly workspaceId: string | null;
  readonly teamId: string | null;
  readonly teamName: string | null;
  readonly heading: string;
  readonly resolutionLabel: string;
  readonly closedAtMs: number | null;
}

export interface GovernanceDeepLinkTarget {
  readonly projectId: string;
  readonly teamId: string | null;
  readonly decisionId: string | null;
}

export interface OrganizationGovernanceFocus {
  readonly teamId: string | null;
  readonly decisionId: string | null;
  readonly nonce: number;
}

export const CLOSING_RECHECK_WINDOW_MS = 5_000;

export function isClosingDriftCode(error: unknown): boolean {
  const code = organizationGovernanceFailureCode(error);
  return (
    code === 'OWNER_DECISION_NOT_OPEN' ||
    code === 'OWNER_DECISION_NOT_FOUND' ||
    code === 'ORGANIZATION_NOT_FOUND'
  );
}

export function reconcileRefusalsAfterInboxRead(params: {
  readonly closingRefusals: ReadonlyMap<string, ClosingRefusalEntry>;
  readonly retainedDriftNotes: ReadonlyMap<string, string>;
  readonly inbox: OwnerDecisionInbox;
  readonly readSeq: number;
  readonly readIssuedAtMs: number;
}): {
  readonly closingRefusals: ReadonlyMap<string, ClosingRefusalEntry>;
  readonly retainedDriftNotes: ReadonlyMap<string, string>;
} {
  const presentIds = new Set(params.inbox.decisions.map(inboxItemDecisionId));
  const nextClosing = new Map<string, ClosingRefusalEntry>();
  const nextRetained = new Map<string, string>();

  for (const [id, note] of params.retainedDriftNotes) {
    if (presentIds.has(id)) {
      nextRetained.set(id, note);
    }
  }

  for (const [id, entry] of params.closingRefusals) {
    const issuedAfterRefusal = params.readSeq > entry.seqAtRefusal;
    if (!presentIds.has(id)) {
      if (!issuedAfterRefusal) {
        nextClosing.set(id, entry);
      }
      continue;
    }
    if (issuedAfterRefusal && params.readIssuedAtMs - entry.refusedAtMs > CLOSING_RECHECK_WINDOW_MS) {
      nextRetained.set(id, entry.message);
      continue;
    }
    nextClosing.set(id, entry);
  }

  return { closingRefusals: nextClosing, retainedDriftNotes: nextRetained };
}

export function deriveInboxBadgeState(
  loadState: InboxLoadState,
  gatewayHealth: GatewayOnlineStatus,
): InboxBadgeState {
  if (gatewayHealth !== 'online' || loadState.kind !== 'loaded') {
    return { kind: 'unknown' };
  }
  const { inbox } = loadState;
  return {
    kind: 'loaded',
    totalCount: inbox.totalCount + inbox.dagRunEscalations.length + inbox.scheduleCircuits.length,
  };
}

export function deriveInboxSwitcherState(
  loadState: InboxLoadState,
  gatewayHealth: GatewayOnlineStatus,
): InboxSwitcherState {
  if (gatewayHealth !== 'online' || loadState.kind !== 'loaded') {
    return { kind: 'unknown' };
  }
  return { kind: 'loaded', byProject: loadState.inbox.byProject };
}

export function inboxDecisionsForWorkspace(
  decisions: readonly GatewayOpenOwnerDecisionItem[],
  workspaceId: string,
): readonly GatewayOpenOwnerDecisionItem[] {
  const normalized = workspaceId.toLowerCase();
  return decisions.filter(
    (item) => (item.organization.workspaceId ?? '').toLowerCase() === normalized,
  );
}

export function projectSwitcherOptionText(
  displayName: string,
  entry: ProjectOpenDecisionCount | undefined,
  formatScheduleAttention: (count: number) => string,
): string {
  if (entry === undefined) return displayName;
  const gov = entry.openDecisionCount > 0 ? ` (${entry.openDecisionCount})` : '';
  const sched =
    entry.scheduleAttentionCount > 0
      ? ` · ${formatScheduleAttention(entry.scheduleAttentionCount)}`
      : '';
  return `${displayName}${gov}${sched}`;
}

export function switcherGovernanceWarningCount(
  projectIds: readonly string[],
  byProject: readonly ProjectOpenDecisionCount[],
): number {
  const byId = new Map(byProject.map((entry) => [entry.projectId, entry]));
  const seenWorkspaces = new Map<string, number>();
  for (const projectId of projectIds) {
    const entry = byId.get(projectId);
    if (entry !== undefined && !seenWorkspaces.has(entry.workspaceId)) {
      seenWorkspaces.set(entry.workspaceId, entry.openDecisionCount);
    }
  }
  let total = 0;
  for (const count of seenWorkspaces.values()) {
    total += count;
  }
  return total;
}
