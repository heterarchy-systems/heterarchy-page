import { useCallback, useMemo, useState } from 'react';
import type {
  OrganizationCollaborationGraph,
  TeamFolderActivityProjection,
} from './organizationViewContracts';

function applyTeamEviction(
  teamsById: ReadonlyMap<string, TeamFolderActivityProjection>,
  graph: OrganizationCollaborationGraph,
  evictedTeamIds: ReadonlySet<string>,
): {
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly graph: OrganizationCollaborationGraph;
} {
  if (evictedTeamIds.size === 0) return { teamsById, graph };
  const nextTeams = new Map<string, TeamFolderActivityProjection>();
  for (const [teamId, activity] of teamsById.entries()) {
    if (!evictedTeamIds.has(teamId)) nextTeams.set(teamId, activity);
  }
  const units = graph.units.filter(
    (unit) => unit.teamId === null || !evictedTeamIds.has(unit.teamId),
  );
  const validUnitIds = new Set(units.map((unit) => unit.unitId));
  const edges = graph.edges.filter(
    (edge) => validUnitIds.has(edge.fromUnitId) && validUnitIds.has(edge.toUnitId),
  );
  const exchanges = graph.exchanges.filter(
    (ex) => validUnitIds.has(ex.fromUnitId) && validUnitIds.has(ex.toUnitId),
  );
  return {
    teamsById: nextTeams,
    graph: { ...graph, units, edges, exchanges },
  };
}

/** Hides deleted teams at once, before the parent's next poll drops them from the projection. */
export function useEvictedTeamProjection(
  teamsById: ReadonlyMap<string, TeamFolderActivityProjection>,
  graph: OrganizationCollaborationGraph,
): {
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly graph: OrganizationCollaborationGraph;
  readonly evictTeam: (teamId: string) => void;
} {
  const [evictedTeamIds, setEvictedTeamIds] = useState<ReadonlySet<string>>(() => new Set());
  const evictTeam = useCallback((teamId: string): void => {
    setEvictedTeamIds((prev) => new Set(prev).add(teamId));
  }, []);
  const projection = useMemo(
    () => applyTeamEviction(teamsById, graph, evictedTeamIds),
    [teamsById, graph, evictedTeamIds],
  );
  return { ...projection, evictTeam };
}

export function hasActiveTeamWork(
  teamsById: ReadonlyMap<string, TeamFolderActivityProjection>,
  graph: OrganizationCollaborationGraph,
): boolean {
  for (const team of teamsById.values()) {
    if (team.status === 'working' || team.status === 'review') return true;
  }
  return graph.edges.some((edge) => edge.inFlight);
}
