import { useCallback, useEffect, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { CoalescedWorkspaceRefresher } from './realtimeWorkspaceSync';
import type { GatewayClient } from '../../api/gatewayClient';
import {
  loadOrganizationLedger,
  retireOrganizationTeamWithScope,
  runOperatorLeadershipRecovery,
  type OrganizationProfileDecoration,
} from '../../api/organizationLedgerLoader';
import type { OrganizationLedgerSnapshot, RegisteredWorkspaceScope } from '../../api/types';

export interface UseOrganizationLedgerParams {
  readonly client: GatewayClient;
  readonly activeWorkspaceId: string | null;
  readonly activeRegisteredScope: RegisteredWorkspaceScope | null;
  readonly profilesRef: RefObject<readonly OrganizationProfileDecoration[]>;
}

export interface OrganizationLedgerController {
  readonly ledger: OrganizationLedgerSnapshot | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly refresh: (workspaceId: string | null, signal?: AbortSignal) => Promise<void>;
  readonly scheduleRealtimeRefresh: (workspaceId: string) => void;
  readonly cancelPendingRefresh: () => void;
  readonly retireTeam: (teamId: string, expectedTeamRevision: number) => Promise<void>;
  readonly failoverLeadership: (
    teamId: string | null,
    expectedLeadershipRevision: number,
  ) => Promise<void>;
  readonly vacateLeadership: (
    teamId: string | null,
    expectedLeadershipRevision: number,
  ) => Promise<void>;
}

export function useOrganizationLedger({
  client,
  activeWorkspaceId,
  activeRegisteredScope,
  profilesRef,
}: UseOrganizationLedgerParams): OrganizationLedgerController {
  const { t } = useTranslation();
  const [ledger, setLedger] = useState<OrganizationLedgerSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refresher] = useState<CoalescedWorkspaceRefresher>(
    () => new CoalescedWorkspaceRefresher(150),
  );

  useEffect(() => {
    return () => {
      refresher.cancel();
    };
  }, [refresher]);

  const refresh = useCallback(
    async (workspaceId: string | null, signal?: AbortSignal): Promise<void> => {
      setLoading(true);
      setError(null);
      try {
        const snapshot = await loadOrganizationLedger({
          client,
          workspaceId,
          profiles: profilesRef.current,
          signal,
        });
        if (signal?.aborted !== true) {
          setLedger(snapshot);
        }
      } catch (failure: unknown) {
        if (signal?.aborted !== true) {
          setError(failure instanceof Error ? failure.message : t('errors.loadGovernance'));
        }
      } finally {
        if (signal?.aborted !== true) {
          setLoading(false);
        }
      }
    },
    [client, profilesRef, t],
  );

  const scheduleRealtimeRefresh = useCallback(
    (workspaceId: string): void => {
      refresher.schedule(workspaceId, (signal) => refresh(workspaceId, signal));
    },
    [refresh, refresher],
  );

  const cancelPendingRefresh = useCallback((): void => {
    refresher.cancel();
  }, [refresher]);

  const retireTeam = useCallback(
    async (teamId: string, expectedTeamRevision: number): Promise<void> => {
      await retireOrganizationTeamWithScope({
        client,
        workspaceId: activeWorkspaceId,
        cachedScope: activeRegisteredScope,
        teamId,
        expectedTeamRevision,
      });
      await refresh(activeWorkspaceId);
    },
    [activeRegisteredScope, activeWorkspaceId, client, refresh],
  );

  const runRecovery = useCallback(
    async (
      action: 'failover' | 'vacate',
      teamId: string | null,
      expectedLeadershipRevision: number,
    ): Promise<void> => {
      await runOperatorLeadershipRecovery({
        client,
        workspaceId: activeWorkspaceId,
        cachedScope: activeRegisteredScope,
        teamId,
        expectedLeadershipRevision,
        action,
      });
      await refresh(activeWorkspaceId);
    },
    [activeRegisteredScope, activeWorkspaceId, client, refresh],
  );

  const failoverLeadership = useCallback(
    (teamId: string | null, expectedLeadershipRevision: number): Promise<void> =>
      runRecovery('failover', teamId, expectedLeadershipRevision),
    [runRecovery],
  );

  const vacateLeadership = useCallback(
    (teamId: string | null, expectedLeadershipRevision: number): Promise<void> =>
      runRecovery('vacate', teamId, expectedLeadershipRevision),
    [runRecovery],
  );

  return {
    ledger,
    loading,
    error,
    refresh,
    scheduleRealtimeRefresh,
    cancelPendingRefresh,
    retireTeam,
    failoverLeadership,
    vacateLeadership,
  };
}
