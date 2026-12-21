import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  applyOrganizationPreset,
  deleteOrganizationPreset,
  fetchOrganizationPresets,
  fetchWorkspaceProjectOptions,
  upsertOrganizationPreset,
} from '../../../api/organizationPresetClient';
import type {
  ApplyOrganizationPresetInput,
  ApplyOrganizationPresetResponse,
  OrganizationPresetItem,
  UpsertOrganizationPresetInput,
} from '../../../api/organizationPresetTypes';
import type { ConsoleProjectItem } from '../../../api/types';
import { isAborted } from '../../../app/appContracts';

export interface OrganizationPresetsViewBindings {
  readonly presets: readonly OrganizationPresetItem[];
  readonly loading?: boolean | undefined;
  readonly error?: string | null | undefined;
  readonly projects?: readonly ConsoleProjectItem[] | undefined;
  readonly onRefreshPresets?: (() => Promise<void>) | undefined;
  readonly onLoadProjects?: (() => Promise<readonly ConsoleProjectItem[]>) | undefined;
  readonly onUpsertPreset: (input: UpsertOrganizationPresetInput) => Promise<void>;
  readonly onDeletePreset: (presetId: string) => Promise<void>;
  readonly onApplyPreset: (
    presetId: string,
    input: ApplyOrganizationPresetInput,
  ) => Promise<ApplyOrganizationPresetResponse>;
}

export interface OrganizationPresetsController {
  readonly bindings: OrganizationPresetsViewBindings;
  readonly refresh: (signal?: AbortSignal) => Promise<void>;
}

export function useOrganizationPresetsController(params: {
  readonly gatewayUrl: string;
  readonly gatewayOnline: boolean;
  readonly shouldFetch: boolean;
  readonly externalBindings?: OrganizationPresetsViewBindings | undefined;
}): OrganizationPresetsController {
  const { gatewayUrl, gatewayOnline, shouldFetch, externalBindings } = params;
  const [presets, setPresets] = useState<readonly OrganizationPresetItem[]>([]);
  const [projects, setProjects] = useState<readonly ConsoleProjectItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (signal?: AbortSignal): Promise<void> => {
      if (externalBindings !== undefined) {
        await externalBindings.onRefreshPresets?.();
        return;
      }
      if (!gatewayOnline) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchOrganizationPresets(gatewayUrl, signal);
        if (!isAborted(signal)) setPresets(res.presets);
      } catch (err: unknown) {
        if (!isAborted(signal)) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!isAborted(signal)) setLoading(false);
      }
    },
    [externalBindings, gatewayOnline, gatewayUrl],
  );

  useEffect(() => {
    if (externalBindings !== undefined || !gatewayOnline || !shouldFetch) return;
    const ac = new AbortController();
    void fetchOrganizationPresets(gatewayUrl, ac.signal)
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
  }, [externalBindings, gatewayOnline, gatewayUrl, shouldFetch]);

  const loadProjects = useCallback(async (): Promise<readonly ConsoleProjectItem[]> => {
    if (externalBindings?.onLoadProjects !== undefined) {
      return externalBindings.onLoadProjects();
    }
    if (!gatewayOnline) return [];
    const list = await fetchWorkspaceProjectOptions(gatewayUrl);
    setProjects(list);
    return list;
  }, [externalBindings, gatewayOnline, gatewayUrl]);

  const upsert = useCallback(
    async (input: UpsertOrganizationPresetInput): Promise<void> => {
      const res = await upsertOrganizationPreset(gatewayUrl, input);
      setPresets(res.presets);
      setError(null);
    },
    [gatewayUrl],
  );

  const remove = useCallback(
    async (presetId: string): Promise<void> => {
      const res = await deleteOrganizationPreset(gatewayUrl, presetId);
      setPresets(res.presets);
      setError(null);
    },
    [gatewayUrl],
  );

  const apply = useCallback(
    async (
      presetId: string,
      input: ApplyOrganizationPresetInput,
    ): Promise<ApplyOrganizationPresetResponse> => applyOrganizationPreset(gatewayUrl, presetId, input),
    [gatewayUrl],
  );

  const internalBindings = useMemo<OrganizationPresetsViewBindings>(
    () => ({
      presets,
      loading,
      error,
      projects,
      onRefreshPresets: refresh,
      onLoadProjects: loadProjects,
      onUpsertPreset: upsert,
      onDeletePreset: remove,
      onApplyPreset: apply,
    }),
    [presets, loading, error, projects, refresh, loadProjects, upsert, remove, apply],
  );

  const bindings = externalBindings ?? internalBindings;
  return { bindings, refresh };
}
