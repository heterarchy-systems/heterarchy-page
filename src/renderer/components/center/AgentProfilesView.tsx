import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import type { CreateProfileRequest, UpdateProfileConfigRequest } from '../../api/types';
import type { WorkspaceSkillView } from '../types/uiModels';
import { AddAgentProfileModal } from './AddAgentProfileModal';
import { AgentProfileCard, type AgentProfileViewItem } from './AgentProfileCard';
import {
  ProfileBulkSelectToolbar,
  ProfileDirectoryHeader,
  ProfileEmptyState,
  ProfileErrorBanners,
} from './AgentProfilesToolbar';
import { buildPersonaSkillOptionGroups } from './personaSkillOptions';

export type { AgentProfileViewItem };

export interface AgentProfilesViewProps {
  readonly profiles: readonly AgentProfileViewItem[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly selectedProfileId: string | null;
  readonly isLoading: boolean;
  readonly gatewayOnline: boolean;
  readonly gatewayUrl?: string | undefined;
  readonly errorMessage: string | null;
  readonly onSelectProfile: (profileId: string) => void;
  readonly onRefreshProfiles: () => void;
  readonly onCreateProfile?: ((req: CreateProfileRequest) => void | Promise<void>) | undefined;
  readonly onUpdateProfile?:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
  readonly onRetireProfile?: ((profileId: string, revision: number) => void | Promise<void>) | undefined;
  readonly onRetireProfiles?:
    | ((
        targets: readonly { readonly profileId: string; readonly revision: number }[],
      ) => void | Promise<void>)
    | undefined;
  readonly onRecoverBrokerOwner?: (() => void | Promise<void>) | undefined;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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
    if (next.has(profileId)) {
      next.delete(profileId);
    } else {
      next.add(profileId);
    }
    return next;
  }
  const start = Math.min(previousAnchor, index);
  const end = Math.max(previousAnchor, index);
  const targetChecked = !prev.has(profileId);
  for (let cursor = start; cursor <= end; cursor += 1) {
    const candidateId = visibleProfileIds[cursor];
    if (candidateId === undefined) {
      continue;
    }
    if (targetChecked) {
      next.add(candidateId);
    } else {
      next.delete(candidateId);
    }
  }
  return next;
}

/** Agent Profiles directory wired to GET /orchestrations/profiles. */
export function AgentProfilesView({
  profiles,
  availableSkills = [],
  selectedProfileId,
  isLoading,
  gatewayOnline,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  errorMessage,
  onSelectProfile,
  onRefreshProfiles,
  onCreateProfile,
  onUpdateProfile,
  onRetireProfile,
  onRetireProfiles,
  onRecoverBrokerOwner,
}: AgentProfilesViewProps): ReactElement {
  const { t } = useTranslation();
  const [addOpen, setAddOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [isBulkRetiring, setIsBulkRetiring] = useState(false);
  const [isRecoveringOwner, setIsRecoveringOwner] = useState(false);
  const lastClickedIndexRef = useRef<number | null>(null);
  const skillGroups = useMemo(
    () => buildPersonaSkillOptionGroups(availableSkills),
    [availableSkills],
  );

  const visibleProfiles = useMemo(
    () => profiles.filter((profile) => profile.lifecycleState.toLowerCase() !== 'retired'),
    [profiles],
  );
  const canDeleteProfiles = onRetireProfiles !== undefined || onRetireProfile !== undefined;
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
        if (allVisibleSelected) {
          next.delete(id);
        } else {
          next.add(id);
        }
      }
      return next;
    });
  }, [allVisibleSelected, visibleProfileIds]);

  const handleBulkRetire = async (): Promise<void> => {
    if (effectiveSelectedIds.length === 0 || isBulkRetiring) {
      return;
    }
    const selectedSet = new Set(effectiveSelectedIds);
    const targets = visibleProfiles
      .filter((profile) => selectedSet.has(profile.profileId))
      .map((profile) => ({ profileId: profile.profileId, revision: profile.revision }));
    if (targets.length === 0) {
      return;
    }
    setIsBulkRetiring(true);
    setActionError(null);
    try {
      if (onRetireProfiles !== undefined) {
        await onRetireProfiles(targets);
      } else if (onRetireProfile !== undefined) {
        for (const target of targets) {
          await onRetireProfile(target.profileId, target.revision);
        }
      }
      exitSelectMode();
    } catch (error: unknown) {
      setActionError(errorText(error));
    } finally {
      setIsBulkRetiring(false);
    }
  };

  const handleInlineRecoverOwner = async (): Promise<void> => {
    if (onRecoverBrokerOwner === undefined || isRecoveringOwner) {
      return;
    }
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
      if (onRetireProfile === undefined) {
        return;
      }
      setActionError(null);
      void Promise.resolve(onRetireProfile(profileId, revision)).catch((error: unknown) => {
        setActionError(errorText(error));
      });
    },
    [onRetireProfile],
  );

  return (
    <section
      aria-label={t('pages.profilesAria')}
      onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
        if (event.key === 'Escape' && selectMode && !isBulkRetiring) {
          event.preventDefault();
          exitSelectMode();
        }
      }}
      className="flex-1 overflow-y-auto codex-scroll px-8 py-6"
    >
      <div className="w-full space-y-5">
        <ProfileDirectoryHeader
          canSelectProfiles={canDeleteProfiles && visibleProfiles.length > 0}
          selectMode={selectMode}
          canCreateProfile={onCreateProfile !== undefined}
          isLoading={isLoading}
          gatewayOnline={gatewayOnline}
          onToggleSelectMode={handleToggleSelectMode}
          onOpenAddModal={() => {
            setAddOpen(true);
          }}
          onRefreshProfiles={onRefreshProfiles}
        />

        <ProfileErrorBanners
          errorMessage={errorMessage}
          actionError={actionError}
          canRecoverOwner={onRecoverBrokerOwner !== undefined}
          isRecoveringOwner={isRecoveringOwner}
          onRecoverOwner={() => {
            void handleInlineRecoverOwner();
          }}
        />

        {selectMode ? (
          <ProfileBulkSelectToolbar
            allVisibleSelected={allVisibleSelected}
            selectedCount={effectiveSelectedIds.length}
            isBulkRetiring={isBulkRetiring}
            onToggleSelectAll={handleToggleSelectAll}
            onCancel={exitSelectMode}
            onBulkRetire={() => {
              void handleBulkRetire();
            }}
          />
        ) : null}

        {visibleProfiles.length === 0 ? (
          <ProfileEmptyState
            isLoading={isLoading}
            gatewayOnline={gatewayOnline}
            gatewayUrl={gatewayUrl}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
            {visibleProfiles.map((profile, index) => (
              <AgentProfileCard
                key={profile.profileId}
                profile={profile}
                index={index}
                isSelected={selectedProfileId === profile.profileId}
                isChecked={selectedIds.has(profile.profileId)}
                selectMode={selectMode}
                skillGroups={skillGroups}
                onSelectProfile={onSelectProfile}
                onToggleChecked={handleToggleProfileChecked}
                onUpdateProfile={onUpdateProfile}
                onRetireProfile={onRetireProfile !== undefined ? handleRetireSingle : undefined}
              />
            ))}
          </div>
        )}
      </div>

      {addOpen && onCreateProfile !== undefined ? (
        <AddAgentProfileModal
          availableSkills={availableSkills}
          onSubmit={onCreateProfile}
          onClose={() => {
            setAddOpen(false);
          }}
        />
      ) : null}
    </section>
  );
}
