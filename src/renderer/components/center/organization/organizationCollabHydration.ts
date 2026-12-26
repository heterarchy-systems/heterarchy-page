import { isDagRunInProgressState } from '../../../../shared/executionContracts';
import type { GatewayClient } from '../../../api/gatewayClient';
import type {
  OrganizationCollabInspection,
  OrganizationCollabSession,
} from '../../../api/organizationCollabTypes';
import type { DagRun } from '../../../api/types';
import { isCollabSessionInProgress } from './organizationCollabPacketProjection';

const COLLAB_LIST_LIMIT = 10;
const MAX_CACHED_SETTLED_COLLABS = 16;

const SETTLED_COLLAB_CACHE = new Map<string, OrganizationCollabInspection>();

export type OrganizationCollabLiveClient = Pick<
  GatewayClient,
  'listOrganizationCollaborations' | 'inspectOrganizationCollaboration'
>;

export interface HydratedCollabState {
  readonly collabSessions: readonly OrganizationCollabSession[];
  readonly activeCollabInspection: OrganizationCollabInspection | null;
  readonly allCollabChildRunIds: ReadonlySet<string>;
}

export function clearOrganizationCollabCache(): void {
  SETTLED_COLLAB_CACHE.clear();
}

function putBoundedCollab(key: string, value: OrganizationCollabInspection): void {
  if (SETTLED_COLLAB_CACHE.has(key)) SETTLED_COLLAB_CACHE.delete(key);
  SETTLED_COLLAB_CACHE.set(key, value);
  while (SETTLED_COLLAB_CACHE.size > MAX_CACHED_SETTLED_COLLABS) {
    const oldest = SETTLED_COLLAB_CACHE.keys().next().value;
    if (oldest === undefined) break;
    SETTLED_COLLAB_CACHE.delete(oldest);
  }
}

function isSettledCollabState(state: OrganizationCollabSession['state']): boolean {
  return state === 'SETTLED' || state === 'FAILED' || state === 'ABORTED';
}

function compareCollabSessions(a: OrganizationCollabSession, b: OrganizationCollabSession): number {
  const liveA = isCollabSessionInProgress(a.state) ? 1 : 0;
  const liveB = isCollabSessionInProgress(b.state) ? 1 : 0;
  if (liveA !== liveB) return liveB - liveA;
  return b.updatedAtMs - a.updatedAtMs || b.createdAtMs - a.createdAtMs;
}

export function pickCollabSessionToInspect(
  sessions: readonly OrganizationCollabSession[],
  selectedRunId: string | null,
): OrganizationCollabSession | null {
  if (sessions.length === 0) return null;
  if (selectedRunId !== null) {
    const exact = sessions.find((s) => s.collabSessionId === selectedRunId);
    if (exact !== undefined) return exact;
  }
  const nonAborted = sessions.filter((s) => s.state !== 'ABORTED');
  const pool = nonAborted.length > 0 ? nonAborted : sessions;
  return [...pool].sort(compareCollabSessions)[0] ?? null;
}

async function inspectCachedCollabSession(
  client: OrganizationCollabLiveClient,
  organizationId: string,
  session: OrganizationCollabSession,
  signal: AbortSignal,
): Promise<OrganizationCollabInspection | null> {
  const cacheKey = `${organizationId}:${session.collabSessionId}:${String(session.updatedAtMs)}`;
  if (isSettledCollabState(session.state)) {
    const cached = SETTLED_COLLAB_CACHE.get(cacheKey);
    if (cached !== undefined) return cached;
  }
  const inspected = await client
    .inspectOrganizationCollaboration(organizationId, session.collabSessionId, signal)
    .catch(() => null);
  if (inspected !== null && isSettledCollabState(inspected.session.state)) {
    putBoundedCollab(cacheKey, inspected);
  }
  return inspected;
}

export async function loadOrganizationCollabState(
  client: OrganizationCollabLiveClient,
  organizationId: string,
  selectedRunId: string | null,
  signal: AbortSignal,
): Promise<HydratedCollabState> {
  const listResp = await client
    .listOrganizationCollaborations(organizationId, COLLAB_LIST_LIMIT, signal)
    .catch(() => null);
  const sessions = listResp !== null ? [...listResp.sessions].sort(compareCollabSessions) : [];
  const target = pickCollabSessionToInspect(sessions, selectedRunId);
  if (target === null) {
    return { collabSessions: sessions, activeCollabInspection: null, allCollabChildRunIds: new Set() };
  }
  const inspections = await Promise.all(
    sessions.map((session) => inspectCachedCollabSession(client, organizationId, session, signal)),
  );
  const allCollabChildRunIds = new Set<string>();
  let activeCollabInspection: OrganizationCollabInspection | null = null;
  for (let i = 0; i < sessions.length; i += 1) {
    const inspected = inspections[i] ?? null;
    if (inspected === null) continue;
    for (const teamRun of inspected.teamRuns) {
      allCollabChildRunIds.add(teamRun.dagRunId);
    }
    if (sessions[i]?.collabSessionId === target.collabSessionId) {
      activeCollabInspection = inspected;
    }
  }
  return { collabSessions: sessions, activeCollabInspection, allCollabChildRunIds };
}

export function selectRunsToInspectWithCollab(
  runs: readonly DagRun[],
  organizationId: string,
  selectedRunId: string | null,
  activeCollabInspection: OrganizationCollabInspection | null,
  maxInspectedRuns: number,
): readonly DagRun[] {
  const relevant = runs
    .filter(
      (run) =>
        run.organizationId === undefined ||
        run.organizationId === null ||
        run.organizationId === organizationId,
    )
    .sort((a, b) => {
      const liveA = isDagRunInProgressState(a.state) ? 1 : 0;
      const liveB = isDagRunInProgressState(b.state) ? 1 : 0;
      if (liveA !== liveB) return liveB - liveA;
      return b.updatedAtMs - a.updatedAtMs || b.createdAtMs - a.createdAtMs;
    });

  const prioritized: DagRun[] = [];
  const seen = new Set<string>();
  const pushRun = (run: DagRun | undefined): void => {
    if (run === undefined || seen.has(run.dagRunId)) return;
    seen.add(run.dagRunId);
    prioritized.push(run);
  };

  if (selectedRunId !== null) {
    pushRun(relevant.find((r) => r.dagRunId === selectedRunId));
  }
  if (activeCollabInspection !== null) {
    const orderedChildRuns = [...activeCollabInspection.teamRuns].sort(
      (a, b) => b.attemptRound - a.attemptRound || b.teamRunOrdinal - a.teamRunOrdinal,
    );
    for (const child of orderedChildRuns) {
      pushRun(relevant.find((r) => r.dagRunId === child.dagRunId));
    }
  }
  for (const run of relevant) pushRun(run);
  const limit = Math.max(maxInspectedRuns, activeCollabInspection?.teamRuns.length ?? 0);
  return prioritized.slice(0, Math.min(limit, 8));
}
