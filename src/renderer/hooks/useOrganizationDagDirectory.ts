import { useEffect, useMemo, useRef, useState } from 'react';
import type { NativeOrganizationLedger } from '../api/nativeOrganizationTypes';
import type { DagRun } from '../api/types';
import { isAborted } from '../app/appContracts';
import { useSkipInitialFetch } from '../config/bootstrapPolicy';
import {
  buildOrganizationDagDirectory,
  type OrganizationDagDirectory,
} from '../components/executions/dagRunFolderGrouping';
import type { GatewayHealthTone } from '../components/rail/LeftIconRail';

export interface OrganizationLedgerLookupClient {
  readonly getNativeOrganizationLedger: (
    organizationId: string,
    signal?: AbortSignal,
  ) => Promise<NativeOrganizationLedger>;
}

const MAX_ARCHIVED_ORGS_TO_RESOLVE = 8;

export function useOrganizationDagDirectory(params: {
  readonly client: OrganizationLedgerLookupClient;
  readonly activeLedger: NativeOrganizationLedger | null | undefined;
  readonly runs: readonly DagRun[];
  readonly gatewayHealth: GatewayHealthTone;
}): OrganizationDagDirectory {
  const skipInitialFetch = useSkipInitialFetch();
  const { client, activeLedger, runs, gatewayHealth } = params;
  const gatewayOnline = gatewayHealth === 'online';
  const cacheRef = useRef<Map<string, NativeOrganizationLedger>>(new Map());
  const failedRef = useRef<Set<string>>(new Set());
  const [archivedLedgers, setArchivedLedgers] = useState<readonly NativeOrganizationLedger[]>([]);

  const activeOrgId = activeLedger?.organization.organizationId ?? null;
  const candidateOrgIdsKey = useMemo(() => {
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const run of runs) {
      const orgId = run.organizationId ?? null;
      if (orgId === null || orgId === activeOrgId || seen.has(orgId)) continue;
      seen.add(orgId);
      ids.push(orgId);
      if (ids.length >= MAX_ARCHIVED_ORGS_TO_RESOLVE) break;
    }
    return ids.join(',');
  }, [runs, activeOrgId]);

  useEffect(() => {
    // A lookup that failed around an outage gets another try after reconnecting.
    if (!gatewayOnline) failedRef.current.clear();
    if (skipInitialFetch || !gatewayOnline || candidateOrgIdsKey.length === 0) {
      return;
    }
    const targets = candidateOrgIdsKey
      .split(',')
      .filter((id) => id.length > 0 && !cacheRef.current.has(id) && !failedRef.current.has(id));
    if (targets.length === 0) return;

    const ac = new AbortController();

    void Promise.allSettled(
      targets.map((orgId) => client.getNativeOrganizationLedger(orgId, ac.signal)),
    ).then((results) => {
      if (isAborted(ac.signal)) return;
      let addedCount = 0;
      results.forEach((res, idx) => {
        const orgId = targets[idx];
        if (orgId === undefined) return;
        if (res.status === 'fulfilled') {
          cacheRef.current.set(orgId, res.value);
          addedCount += 1;
        } else {
          failedRef.current.add(orgId);
        }
      });
      if (addedCount > 0) {
        setArchivedLedgers(Array.from(cacheRef.current.values()));
      }
    });

    return () => {
      ac.abort();
    };
  }, [client, gatewayOnline, candidateOrgIdsKey, skipInitialFetch]);

  return useMemo(
    () => buildOrganizationDagDirectory(activeLedger, archivedLedgers),
    [activeLedger, archivedLedgers],
  );
}
