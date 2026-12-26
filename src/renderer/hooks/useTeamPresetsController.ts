import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GatewayClient } from '../api/gatewayClient';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../api/nativeOrganizationTypes';
import { buildPresetDraftFromOrganizationTeam } from '../api/teamPresetClient';
import type {
  ApplyTeamPresetResponse,
  TeamPresetItem,
  UpsertTeamPresetRequest,
} from '../api/teamPresetTypes';
import { describeError } from '../api/gatewayErrors';
import { isAborted } from '../app/appContracts';
import { useSkipInitialFetch } from '../config/bootstrapPolicy';
import type { TeamPresetsViewBindings } from '../components/center/TeamPresetsSection';
import type { GatewayHealthTone, RailDestination } from '../components/rail/LeftIconRail';
import type { AgentProfileView } from '../components/types/uiModels';

export interface TeamPresetsClient {
  readonly fetchTeamPresets: (
    signal?: AbortSignal,
  ) => Promise<{ readonly presets: readonly TeamPresetItem[] }>;
  readonly upsertTeamPreset: (
    request: UpsertTeamPresetRequest,
    signal?: AbortSignal,
  ) => Promise<{ readonly presets: readonly TeamPresetItem[] }>;
  readonly deleteTeamPreset: (
    presetId: string,
    signal?: AbortSignal,
  ) => Promise<{ readonly presets: readonly TeamPresetItem[] }>;
  readonly applyTeamPreset: (
    presetId: string,
    request: {
      readonly organizationId: string;
      readonly teamName?: string | null | undefined;
      readonly purpose?: string | null | undefined;
      readonly reuseIdleProfiles?: boolean | undefined;
    },
    signal?: AbortSignal,
  ) => Promise<ApplyTeamPresetResponse>;
}

export interface TeamPresetsController {
  readonly presets: readonly TeamPresetItem[];
  readonly viewBindings: TeamPresetsViewBindings;
  readonly deployToActiveOrg: ((presetId: string) => Promise<void>) | undefined;
  readonly saveOrganizationTeam: (entry: NativeOrganizationTeam) => Promise<void>;
  readonly refresh: (signal?: AbortSignal) => Promise<void>;
}

export function useTeamPresetsController(params: {
  readonly client: GatewayClient | TeamPresetsClient;
  readonly centerView: RailDestination;
  readonly gatewayHealth: GatewayHealthTone;
  readonly activeLedger?: NativeOrganizationLedger | null | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly onAfterApply?: (() => void | Promise<void>) | undefined;
}): TeamPresetsController {
  const skipInitialFetch = useSkipInitialFetch();
  const {
    client,
    centerView,
    gatewayHealth,
    activeLedger = null,
    profiles = [],
    onAfterApply,
  } = params;
  const [presets, setPresets] = useState<readonly TeamPresetItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Counts requests that answer with the whole list; only the newest answer may replace it.
  const latestRequestRef = useRef(0);
  const showLatest = useCallback(
    async (request: Promise<{ readonly presets: readonly TeamPresetItem[] }>, signal?: AbortSignal): Promise<void> => {
      const requestId = ++latestRequestRef.current;
      const res = await request;
      if (!isAborted(signal) && requestId === latestRequestRef.current) {
        setPresets(res.presets);
        setError(null);
      }
    },
    [],
  );

  const refresh = useCallback(
    async (signal?: AbortSignal): Promise<void> => {
      const shown = showLatest(client.fetchTeamPresets(signal), signal);
      const requestId = latestRequestRef.current;
      try {
        await shown;
      } catch (err: unknown) {
        // The last loaded presets stay on screen next to the error.
        if (!isAborted(signal) && requestId === latestRequestRef.current) setError(describeError(err));
      }
    },
    [client, showLatest],
  );

  useEffect(() => {
    if (skipInitialFetch || gatewayHealth !== 'online') return;
    if (centerView !== 'profiles' && centerView !== 'organization') return;
    const ac = new AbortController();
    void refresh(ac.signal);
    return () => {
      ac.abort();
    };
  }, [centerView, gatewayHealth, refresh, skipInitialFetch]);

  const upsert = useCallback(
    async (request: UpsertTeamPresetRequest): Promise<void> => {
      await showLatest(client.upsertTeamPreset(request));
    },
    [client, showLatest],
  );

  const remove = useCallback(
    async (presetId: string): Promise<void> => {
      await showLatest(client.deleteTeamPreset(presetId));
    },
    [client, showLatest],
  );

  const applyToOrganization = useCallback(
    async (
      presetId: string,
      organizationId: string,
      options?: { readonly teamName?: string | undefined; readonly purpose?: string | undefined },
    ): Promise<ApplyTeamPresetResponse> => {
      const res = await client.applyTeamPreset(presetId, {
        organizationId,
        teamName: options?.teamName ?? null,
        purpose: options?.purpose ?? null,
        reuseIdleProfiles: true,
      });
      await onAfterApply?.();
      return res;
    },
    [client, onAfterApply],
  );

  const activeOrgId =
    activeLedger !== null && activeLedger.organization.state === 'ACTIVE'
      ? activeLedger.organization.organizationId
      : null;

  const viewBindings = useMemo<TeamPresetsViewBindings>(
    () => ({
      presets,
      error,
      activeLedger,
      onUpsertPreset: upsert,
      onDeletePreset: remove,
      onApplyPreset:
        activeOrgId !== null
          ? (presetId: string) => applyToOrganization(presetId, activeOrgId)
          : undefined,
    }),
    [presets, error, activeLedger, upsert, remove, activeOrgId, applyToOrganization],
  );

  const deployToActiveOrg = useMemo(
    () =>
      activeOrgId !== null
        ? async (presetId: string): Promise<void> => {
            await applyToOrganization(presetId, activeOrgId);
          }
        : undefined,
    [activeOrgId, applyToOrganization],
  );

  const saveOrganizationTeam = useCallback(
    async (entry: NativeOrganizationTeam): Promise<void> => {
      await upsert(buildPresetDraftFromOrganizationTeam(entry, profiles));
    },
    [upsert, profiles],
  );

  return {
    presets,
    viewBindings,
    deployToActiveOrg,
    saveOrganizationTeam,
    refresh,
  };
}
