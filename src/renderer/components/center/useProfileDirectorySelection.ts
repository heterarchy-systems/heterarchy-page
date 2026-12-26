import { useCallback, useMemo, useRef, useState } from 'react';
import type { AgentProfileViewItem } from './AgentProfileCard';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function retireProfileTargets(
  targets: readonly { readonly profileId: string; readonly revision: number }[],
  onRetireProfiles:
    | ((
        targets: readonly { readonly profileId: string; readonly revision: number }[],
      ) => void | Promise<void>)
    | undefined,
  onRetireProfile: ((profileId: string, revision: number) => void | Promise<void>) | undefined,
): Promise<void> {
  if (onRetireProfiles !== undefined) {
    await onRetireProfiles(targets);
    return;
  }
  if (onRetireProfile !== undefined) {
    for (const target of targets) {
      await onRetireProfile(target.profileId, target.revision);
    }
  }
}

function applyProfileToggle(
  prev: ReadonlySet<string>,
  visibleProfileIds: readonly string[],
  previousAnchor: number | null,
  profileId: string,
  index: number,
  shiftKey: boolean,
): Set<string> {
  const next = new Set(prev);
  const canRangeToggle =
    shiftKey &&
    previousAnchor !== null &&
    previousAnchor >= 0 &&
    previousAnchor < visibleProfileIds.length;
  if (!canRangeToggle) {
    if (next.has(profileId)) next.delete(profileId);
    else next.add(profileId);
    return next;
  }
  const start = Math.min(previousAnchor, index);
  const end = Math.max(previousAnchor, index);
  const targetChecked = !prev.has(profileId);
  for (let cursor = start; cursor <= end; cursor += 1) {
    const candidateId = visibleProfileIds[cursor];
    if (candidateId === undefined) continue;
    if (targetChecked) next.add(candidateId);
    else next.delete(candidateId);
  }
  return next;
}

export interface ProfileDirectorySelectionState {
  readonly selectMode: boolean;
  readonly selectedIds: ReadonlySet<string>;
  readonly effectiveSelectedIds: readonly string[];
  readonly allVisibleSelected: boolean;
  readonly isBulkRetiring: boolean;
  readonly isRecoveringOwner: boolean;
  readonly actionError: string | null;
  readonly exitSelectMode: () => void;
  readonly handleToggleSelectMode: () => void;
  readonly handleToggleProfileChecked: (profileId: string, index: number, shiftKey: boolean) => void;
  readonly handleToggleSelectAll: () => void;
  readonly handleBulkRetire: () => Promise<void>;
  readonly handleInlineRecoverOwner: () => Promise<void>;
  readonly handleRetireSingle: (profileId: string, revision: number) => void;
}

export interface UseProfileDirectorySelectionParams {
  readonly visibleProfiles: readonly AgentProfileViewItem[];
  readonly onRefreshProfiles: () => void;
  readonly onRetireProfile?: ((profileId: string, revision: number) => void | Promise<void>) | undefined;
  readonly onRetireProfiles?:
    | ((
        targets: readonly { readonly profileId: string; readonly revision: number }[],
      ) => void | Promise<void>)
    | undefined;
  readonly onRecoverBrokerOwner?: (() => void | Promise<void>) | undefined;
}

function selectRetireTargets(
  visibleProfiles: readonly AgentProfileViewItem[],
  effectiveSelectedIds: readonly string[],
): readonly { readonly profileId: string; readonly revision: number }[] {
  const selectedSet = new Set(effectiveSelectedIds);
  return visibleProfiles
    .filter((profile) => selectedSet.has(profile.profileId))
    .map((profile) => ({ profileId: profile.profileId, revision: profile.revision }));
}

export function useProfileDirectorySelection({
  visibleProfiles,
  onRefreshProfiles,
  onRetireProfile,
  onRetireProfiles,
  onRecoverBrokerOwner,
}: UseProfileDirectorySelectionParams): ProfileDirectorySelectionState {
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [isBulkRetiring, setIsBulkRetiring] = useState(false);
  const [isRecoveringOwner, setIsRecoveringOwner] = useState(false);
  const lastClickedIndexRef = useRef<number | null>(null);

  const visibleProfileIds = useMemo(
    () => visibleProfiles.map((profile) => profile.profileId),
    [visibleProfiles],
  );
  const effectiveSelectedIds = useMemo(
    () => visibleProfileIds.filter((id) => selectedIds.has(id)),
    [visibleProfileIds, selectedIds],
  );
  const allVisibleSelected =
    visibleProfileIds.length > 0 && effectiveSelectedIds.length === visibleProfileIds.length;

  const exitSelectMode = useCallback((): void => {
    setSelectMode(false);
    setSelectedIds(new Set());
    lastClickedIndexRef.current = null;
  }, []);

  const handleToggleSelectMode = useCallback((): void => {
    if (selectMode) {
      exitSelectMode();
      return;
    }
    setSelectedIds(new Set());
    lastClickedIndexRef.current = null;
    setSelectMode(true);
  }, [selectMode, exitSelectMode]);

  const handleToggleProfileChecked = useCallback(
    (profileId: string, index: number, shiftKey: boolean): void => {
      const previousAnchor = lastClickedIndexRef.current;
      lastClickedIndexRef.current = index;
      setSelectedIds((prev) =>
        applyProfileToggle(prev, visibleProfileIds, previousAnchor, profileId, index, shiftKey),
      );
    },
    [visibleProfileIds],
  );

  const handleToggleSelectAll = useCallback((): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of visibleProfileIds) {
        if (allVisibleSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }, [allVisibleSelected, visibleProfileIds]);

  const handleBulkRetire = async (): Promise<void> => {
    if (effectiveSelectedIds.length === 0 || isBulkRetiring) return;
    const targets = selectRetireTargets(visibleProfiles, effectiveSelectedIds);
    if (targets.length === 0) return;
    setIsBulkRetiring(true);
    setActionError(null);
    try {
      await retireProfileTargets(targets, onRetireProfiles, onRetireProfile);
      exitSelectMode();
    } catch (error: unknown) {
      setActionError(errorText(error));
    } finally {
      setIsBulkRetiring(false);
    }
  };

  const handleInlineRecoverOwner = async (): Promise<void> => {
    if (onRecoverBrokerOwner === undefined || isRecoveringOwner) return;
    setIsRecoveringOwner(true);
    setActionError(null);
    try {
      await onRecoverBrokerOwner();
      onRefreshProfiles();
    } catch (error: unknown) {
      setActionError(errorText(error));
    } finally {
      setIsRecoveringOwner(false);
    }
  };

  const handleRetireSingle = useCallback(
    (profileId: string, revision: number): void => {
      if (onRetireProfile === undefined) return;
      setActionError(null);
      void Promise.resolve(onRetireProfile(profileId, revision)).catch((error: unknown) => {
        setActionError(errorText(error));
      });
    },
    [onRetireProfile],
  );

  return {
    selectMode,
    selectedIds,
    effectiveSelectedIds,
    allVisibleSelected,
    isBulkRetiring,
    isRecoveringOwner,
    actionError,
    exitSelectMode,
    handleToggleSelectMode,
    handleToggleProfileChecked,
    handleToggleSelectAll,
    handleBulkRetire,
    handleInlineRecoverOwner,
    handleRetireSingle,
  };
}
