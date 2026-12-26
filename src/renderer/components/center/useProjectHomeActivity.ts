import { useCallback, useEffect, useState } from 'react';
import type { GatewayClient } from '../../api/gatewayClient';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import type { OrchestratorGovernance } from '../../api/orchestratorGovernanceTypes';
import type { OrganizationTeamGovernance } from '../../api/organizationGovernanceTypes';
import type { OrganizationMissionSummary } from '../../api/organizationMissionTypes';
import type { GatewayOnlineStatus } from '../../app/ownerDecisionInboxState';
import { useSkipInitialFetch } from '../../config/bootstrapPolicy';
import { isRetiredTeam } from './organizationLedgerUi';
import type { NativeOrganizationsController } from './useNativeOrganizations';

const HOME_ORG_POLL_INTERVAL_MS = 15_000;

export type HomeActivityClient = Pick<
  GatewayClient,
  'listOrganizationMissions' | 'getOrchestratorGovernance' | 'getOrganizationTeamGovernance'
>;

export interface ProjectHomeActivityState {
  readonly missionsByTeam: ReadonlyMap<string, readonly OrganizationMissionSummary[]>;
  readonly orchestratorGovernance: OrchestratorGovernance | null;
  readonly teamGovernanceByTeam: ReadonlyMap<string, OrganizationTeamGovernance>;
  /** The open-mission reads for the current activity finished, so a missing-count remainder is real. */
  readonly missionsLoaded: boolean;
  readonly missionsLoading: boolean;
  readonly missionsFailed: boolean;
  readonly governanceLoading: boolean;
  readonly governanceFailed: boolean;
  readonly retryActivity: () => void;
}

interface MissionsFetchResult {
  readonly key: string | null;
  readonly orgId: string | null;
  readonly byTeam: ReadonlyMap<string, readonly OrganizationMissionSummary[]>;
  readonly failed: boolean;
}

interface GovernanceFetchResult {
  readonly key: string | null;
  readonly orgId: string | null;
  readonly orchestrator: OrchestratorGovernance | null;
  readonly byTeam: ReadonlyMap<string, OrganizationTeamGovernance>;
  readonly failed: boolean;
}

const EMPTY_MISSIONS_MAP: ReadonlyMap<string, readonly OrganizationMissionSummary[]> = new Map();
const EMPTY_GOV_MAP: ReadonlyMap<string, OrganizationTeamGovernance> = new Map();

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}

function activeTeamIds(ledger: NativeOrganizationLedger): readonly string[] {
  return ledger.teams.filter((entry) => !isRetiredTeam(entry)).map((entry) => entry.team.teamId);
}

function useHomeOrganizationPolling(
  active: boolean,
  selectedProjectId: string,
  refreshOrganizations: () => Promise<void>,
  onPolled: () => void,
): void {
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timerId: ReturnType<typeof setInterval> | null = null;
    const runPoll = (): void => {
      if (!isDocumentVisible()) return;
      void refreshOrganizations().then(() => {
        if (!cancelled) onPolled();
      });
    };
    const startIfVisible = (): void => {
      if (!isDocumentVisible()) return;
      runPoll();
      if (timerId === null) {
        timerId = setInterval(runPoll, HOME_ORG_POLL_INTERVAL_MS);
      }
    };
    const onVisibility = (): void => {
      if (isDocumentVisible()) startIfVisible();
      else if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
    };
    startIfVisible();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      if (timerId !== null) clearInterval(timerId);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active, selectedProjectId, refreshOrganizations, onPolled]);
}

function useHomeActivitySync(params: {
  readonly client: HomeActivityClient;
  readonly orgId: string | null;
  readonly teamIdsKey: string;
  readonly missionFetchKey: string | null;
  readonly governanceFetchKey: string | null;
}): {
  readonly missionsResult: MissionsFetchResult;
  readonly governanceResult: GovernanceFetchResult;
} {
  const { client, orgId, teamIdsKey, missionFetchKey, governanceFetchKey } = params;
  const [missionsResult, setMissionsResult] = useState<MissionsFetchResult>({
    key: null,
    orgId: null,
    byTeam: EMPTY_MISSIONS_MAP,
    failed: false,
  });
  const [governanceResult, setGovernanceResult] = useState<GovernanceFetchResult>({
    key: null,
    orgId: null,
    orchestrator: null,
    byTeam: EMPTY_GOV_MAP,
    failed: false,
  });

  useEffect(() => {
    if (orgId === null || (missionFetchKey === null && governanceFetchKey === null)) return;
    const controller = new AbortController();
    const ids = teamIdsKey.length > 0 ? teamIdsKey.split(',') : [];

    if (missionFetchKey !== null) {
      const targetKey = missionFetchKey;
      const targetOrgId = orgId;
      void Promise.all(
        ids.map(async (teamId) => [teamId, (await client.listOrganizationMissions(targetOrgId, teamId, controller.signal)).missions] as const),
      )
        .then((entries) => {
          if (!controller.signal.aborted) {
            setMissionsResult({ key: targetKey, orgId: targetOrgId, byTeam: new Map(entries), failed: false });
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setMissionsResult({ key: targetKey, orgId: targetOrgId, byTeam: EMPTY_MISSIONS_MAP, failed: true });
          }
        });
    }

    if (governanceFetchKey !== null) {
      const targetKey = governanceFetchKey;
      const targetOrgId = orgId;
      void Promise.all([
        client.getOrchestratorGovernance(targetOrgId, controller.signal),
        Promise.all(ids.map(async (teamId) => [teamId, await client.getOrganizationTeamGovernance(targetOrgId, teamId, controller.signal)] as const)),
      ])
        .then(([orchestrator, teamEntries]) => {
          if (!controller.signal.aborted) {
            setGovernanceResult({ key: targetKey, orgId: targetOrgId, orchestrator, byTeam: new Map(teamEntries), failed: false });
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setGovernanceResult({ key: targetKey, orgId: targetOrgId, orchestrator: null, byTeam: EMPTY_GOV_MAP, failed: true });
          }
        });
    }
    return () => {
      controller.abort();
    };
  }, [client, orgId, teamIdsKey, missionFetchKey, governanceFetchKey]);

  return { missionsResult, governanceResult };
}

function buildFetchKey(
  prefix: string,
  orgId: string | null,
  count: number,
  historyExpanded: boolean,
  teamIdsKey: string,
  pollSeq: number,
  retrySeq: number,
): string | null {
  if (orgId === null) return null;
  if (count <= 0 && !historyExpanded) return null;
  return `${orgId}:${prefix}:${historyExpanded ? 1 : 0}:${count}:${teamIdsKey}:${pollSeq}:${retrySeq}`;
}

/** The organization whose ledger matches G1 (so team ids belong to it), or null while either is missing. */
function matchedOrganization(organizations: NativeOrganizationsController): {
  readonly orgId: string | null;
  readonly teamIdsKey: string;
  readonly openMissions: number;
  readonly openGovernance: number;
} {
  const org = organizations.projectOrganization?.organization ?? null;
  const activity = organizations.projectOrganization?.activity ?? null;
  const { ledger } = organizations;
  if (org === null || ledger?.organization.organizationId !== org.organizationId) {
    return { orgId: null, teamIdsKey: '', openMissions: 0, openGovernance: 0 };
  }
  return {
    orgId: org.organizationId,
    teamIdsKey: activeTeamIds(ledger).join(','),
    openMissions: activity?.openMissions ?? 0,
    openGovernance: activity?.openGovernance ?? 0,
  };
}

function resolveFetchStatus(
  fetchKey: string | null,
  orgId: string | null,
  result: { readonly key: string | null; readonly orgId: string | null; readonly failed: boolean },
): { readonly keepData: boolean; readonly loaded: boolean; readonly loading: boolean; readonly failed: boolean } {
  if (fetchKey === null) {
    return { keepData: false, loaded: false, loading: false, failed: false };
  }
  const exact = result.key === fetchKey;
  const retained = !exact && orgId !== null && result.orgId === orgId && !result.failed;
  return {
    keepData: exact || retained,
    loaded: (exact && !result.failed) || retained,
    loading: !exact,
    failed: exact && result.failed,
  };
}

function deriveActivityOutput(params: {
  readonly orgId: string | null;
  readonly missionFetchKey: string | null;
  readonly governanceFetchKey: string | null;
  readonly missionsResult: MissionsFetchResult;
  readonly governanceResult: GovernanceFetchResult;
  readonly retryActivity: () => void;
}): ProjectHomeActivityState {
  const { orgId, missionFetchKey, governanceFetchKey, missionsResult, governanceResult, retryActivity } = params;
  const missions = resolveFetchStatus(missionFetchKey, orgId, missionsResult);
  const gov = resolveFetchStatus(governanceFetchKey, orgId, governanceResult);

  return {
    missionsByTeam: missions.keepData ? missionsResult.byTeam : EMPTY_MISSIONS_MAP,
    orchestratorGovernance: gov.keepData ? governanceResult.orchestrator : null,
    teamGovernanceByTeam: gov.keepData ? governanceResult.byTeam : EMPTY_GOV_MAP,
    missionsLoaded: missions.loaded,
    missionsLoading: missions.loading,
    missionsFailed: missions.failed,
    governanceLoading: gov.loading,
    governanceFailed: gov.failed,
    retryActivity,
  };
}

/** Polls G1 + ledger every 15 s on Home and reads missions / governance only when activity says some are open. */
export function useProjectHomeActivity(params: {
  readonly client: HomeActivityClient;
  readonly selectedProjectId: string;
  readonly gatewayHealth: GatewayOnlineStatus;
  readonly organizations: NativeOrganizationsController;
  readonly historyExpanded: boolean;
}): ProjectHomeActivityState {
  const skipInitialFetch = useSkipInitialFetch();
  const { client, selectedProjectId, organizations, historyExpanded } = params;
  const active = params.gatewayHealth === 'online' && !skipInitialFetch;
  const [pollSeq, setPollSeq] = useState(0);
  const [retrySeq, setRetrySeq] = useState(0);
  const refreshOrganizations = organizations.refresh;
  const bumpPollSeq = useCallback((): void => {
    setPollSeq((n) => n + 1);
  }, []);

  useHomeOrganizationPolling(active, selectedProjectId, refreshOrganizations, bumpPollSeq);

  const matched = matchedOrganization(organizations);
  const orgId = active ? matched.orgId : null;
  const missionFetchKey = buildFetchKey('m', orgId, matched.openMissions, historyExpanded, matched.teamIdsKey, pollSeq, retrySeq);
  const governanceFetchKey = buildFetchKey('g', orgId, matched.openGovernance, historyExpanded, matched.teamIdsKey, pollSeq, retrySeq);

  const { missionsResult, governanceResult } = useHomeActivitySync({
    client,
    orgId,
    teamIdsKey: matched.teamIdsKey,
    missionFetchKey,
    governanceFetchKey,
  });

  const retryActivity = useCallback((): void => {
    void refreshOrganizations();
    setRetrySeq((n) => n + 1);
  }, [refreshOrganizations]);

  return deriveActivityOutput({
    orgId,
    missionFetchKey,
    governanceFetchKey,
    missionsResult,
    governanceResult,
    retryActivity,
  });
}
