import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GatewayClient } from '../api/gatewayClient';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../api/nativeOrganizationTypes';
import { buildPresetDraftFromOrganizationTeam } from '../api/teamPresetClient';
import type {
  ApplyTeamPresetResponse,
  TeamPresetItem,
  UpsertTeamPresetRequest,
} from '../api/teamPresetTypes';
import { isAborted } from '../app/appContracts';
import type { TeamPresetsViewBindings } from '../components/center/TeamPresetsSection';
import type { GatewayHealthTone, RailDestination } from '../components/rail/LeftIconRail';
import type { AgentProfileView } from '../components/types/uiModels';

export interface TeamPresetsClient {
  readonly fetchTeamPresets?: ((signal?: AbortSignal) => Promise<{ readonly presets: readonly TeamPresetItem[] }>) | undefined;
  readonly upsertTeamPreset?: ((request: UpsertTeamPresetRequest, signal?: AbortSignal) => Promise<{ readonly presets: readonly TeamPresetItem[] }>) | undefined;
  readonly deleteTeamPreset?: ((presetId: string, signal?: AbortSignal) => Promise<{ readonly presets: readonly TeamPresetItem[] }>) | undefined;
  readonly applyTeamPreset?: ((
    presetId: string,
    request: {
      readonly organizationId: string;
      readonly teamName?: string | null | undefined;
      readonly purpose?: string | null | undefined;
      readonly reuseIdleProfiles?: boolean | undefined;
    },
    signal?: AbortSignal,
  ) => Promise<ApplyTeamPresetResponse>) | undefined;
}

export interface TeamPresetsController {
  readonly presets: readonly TeamPresetItem[];
  readonly loading: boolean;
  readonly error: string | null;
  readonly viewBindings: TeamPresetsViewBindings;
  readonly deployToActiveOrg: ((presetId: string) => Promise<void>) | undefined;
  readonly saveOrganizationTeam: (entry: NativeOrganizationTeam) => Promise<void>;
  readonly refresh: (signal?: AbortSignal) => Promise<void>;
  readonly upsert: (request: UpsertTeamPresetRequest) => Promise<void>;
  readonly remove: (presetId: string) => Promise<void>;
  readonly applyToOrganization: (
    presetId: string,
    organizationId: string,
    options?: { readonly teamName?: string | undefined; readonly purpose?: string | undefined },
  ) => Promise<ApplyTeamPresetResponse>;
}

export function useTeamPresetsController(params: {
  readonly client: GatewayClient | TeamPresetsClient;
  readonly centerView: RailDestination;
  readonly gatewayHealth: GatewayHealthTone;
  readonly skipInitialFetch: boolean | undefined;
  readonly activeLedger?: NativeOrganizationLedger | null | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly onAfterApply?: (() => void | Promise<void>) | undefined;
}): TeamPresetsController {
  const {
    client,
    centerView,
    gatewayHealth,
    skipInitialFetch,
    activeLedger = null,
    profiles = [],
    onAfterApply,
  } = params;
  const [presets, setPresets] = useState<readonly TeamPresetItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (signal?: AbortSignal): Promise<void> => {
      if (typeof client.fetchTeamPresets !== 'function') return;
      setLoading(true);
      setError(null);
      try {
        const res = await client.fetchTeamPresets(signal);
        if (!isAborted(signal)) setPresets(res.presets);
      } catch (err: unknown) {
        if (!isAborted(signal)) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!isAborted(signal)) setLoading(false);
      }
    },
    [client],
  );

  useEffect(() => {
    if (skipInitialFetch === true || gatewayHealth !== 'online') return;
    if (centerView !== 'profiles' && centerView !== 'organization') return;
    if (typeof client.fetchTeamPresets !== 'function') return;
    const ac = new AbortController();
    void client
      .fetchTeamPresets(ac.signal)
      .then((res) => {
        if (!isAborted(ac.signal)) {
          setPresets(res.presets);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!isAborted(ac.signal)) {
          setError(err instanceof Error ? err.message : String(err));
        }
      });
    return () => {
      ac.abort();
    };
  }, [centerView, client, gatewayHealth, skipInitialFetch]);

  const upsert = useCallback(
    async (request: UpsertTeamPresetRequest): Promise<void> => {
      if (typeof client.upsertTeamPreset !== 'function') return;
      const res = await client.upsertTeamPreset(request);
      setPresets(res.presets);
      setError(null);
    },
    [client],
  );

  const remove = useCallback(
    async (presetId: string): Promise<void> => {
      if (typeof client.deleteTeamPreset !== 'function') return;
      const res = await client.deleteTeamPreset(presetId);
      setPresets(res.presets);
      setError(null);
    },
    [client],
  );

  const applyToOrganization = useCallback(
    async (
      presetId: string,
      organizationId: string,
      options?: { readonly teamName?: string | undefined; readonly purpose?: string | undefined },
    ): Promise<ApplyTeamPresetResponse> => {
      if (typeof client.applyTeamPreset !== 'function') {
        throw new Error('Team preset deployment is unavailable on this client.');
      }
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
      activeLedger,
      onUpsertPreset: upsert,
      onDeletePreset: remove,
      onApplyPreset:
        activeOrgId !== null
          ? (presetId: string) => applyToOrganization(presetId, activeOrgId)
          : undefined,
    }),
    [presets, activeLedger, upsert, remove, activeOrgId, applyToOrganization],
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
    loading,
    error,
    viewBindings,
    deployToActiveOrg,
    saveOrganizationTeam,
    refresh,
    upsert,
    remove,
    applyToOrganization,
  };
}
