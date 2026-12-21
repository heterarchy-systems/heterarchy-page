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
import type { ApplyOrganizationPresetResponse } from '../../api/organizationPresetTypes';
import type { CreateProfileRequest, UpdateProfileConfigRequest } from '../../api/types';
import { TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import {
  OrganizationHierarchyIcon,
  PackageBoxIcon,
  ProfilesIcon,
} from '../icons/MonolineIcons';
import type { WorkspaceSkillView } from '../types/uiModels';
import { AddAgentProfileModal } from './AddAgentProfileModal';
import { AgentProfileCard, type AgentProfileViewItem } from './AgentProfileCard';
import {
  ProfileBulkSelectToolbar,
  ProfileDirectoryHeader,
  ProfileEmptyState,
  ProfileErrorBanners,
} from './AgentProfilesToolbar';
import { buildPersonaSkillOptionGroups, type PersonaSkillOptionGroups } from './personaSkillOptions';
import { OrganizationPresetsSection } from './presets/OrganizationPresetsSection';
import {
  useOrganizationPresetsController,
  type OrganizationPresetsViewBindings,
} from './presets/useOrganizationPresetsController';
import { TeamPresetsSection, type TeamPresetsViewBindings } from './TeamPresetsSection';

export type { AgentProfileViewItem, OrganizationPresetsViewBindings, TeamPresetsViewBindings };

export type ProfileDirectorySection = 'individual' | 'team' | 'organization';

export interface AgentProfilesViewProps {
  readonly profiles: readonly AgentProfileViewItem[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly teamPresets?: TeamPresetsViewBindings | undefined;
  readonly organizationPresets?: OrganizationPresetsViewBindings | undefined;
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeOrganizationName?: string | null | undefined;
  readonly selectedProfileId: string | null;
  readonly isLoading: boolean;
  readonly gatewayOnline: boolean;
  readonly gatewayUrl?: string | undefined;
  readonly errorMessage: string | null;
  readonly onSelectProfile: (profileId: string) => void;
  readonly onRefreshProfiles: () => void;
  readonly onOrganizationApplied?:
    | ((receipt: ApplyOrganizationPresetResponse) => void | Promise<void>)
    | undefined;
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

function ProfileSectionTabBar({
  activeSection,
  individualCount,
  teamCount,
  organizationCount,
  onSelectSection,
}: {
  readonly activeSection: ProfileDirectorySection;
  readonly individualCount: number;
  readonly teamCount: number;
  readonly organizationCount: number;
  readonly onSelectSection: (section: ProfileDirectorySection) => void;
}): ReactElement {
  const segments: readonly {
    readonly id: ProfileDirectorySection;
    readonly label: string;
    readonly count: number;
    readonly badgeHint?: string;
    readonly icon: ReactElement;
  }[] = [
    {
      id: 'individual',
      label: '개인 단위',
      count: individualCount,
      icon: <ProfilesIcon className="w-3.5 h-3.5" />,
    },
    {
      id: 'team',
      label: '팀 단위',
      count: teamCount,
      icon: <PackageBoxIcon className="w-3.5 h-3.5" />,
    },
    {
      id: 'organization',
      label: '조직 단위',
      count: organizationCount,
      badgeHint: 'CEO 포함 일괄 세팅',
      icon: <OrganizationHierarchyIcon className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div
        role="tablist"
        aria-label="에이전트 프로필 섹션"
        data-testid="profiles-section-tabs"
        className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--card-border)] bg-[var(--secondary)] p-0.5"
      >
        {segments.map((segment) => {
          const selected = activeSection === segment.id;
          return (
            <button
              key={segment.id}
              type="button"
              role="tab"
              aria-selected={selected}
              data-testid={`profiles-tab-${segment.id}`}
              onClick={() => { onSelectSection(segment.id); }}
              className={
                selected
                  ? `inline-flex items-center gap-1.5 rounded-lg bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] shadow-xs transition-colors cursor-pointer ${TW_FOCUS_RING}`
                  : `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer ${TW_FOCUS_RING}`
              }
            >
              {segment.icon}
              <span>{segment.label}</span>
              <span className="rounded-full bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {segment.count}
              </span>
            </button>
          );
        })}
      </div>

      {activeSection === 'organization' ? (
        <span className="text-xs text-[var(--muted-foreground)]">
          CEO 오케스트레이터와 부서 구성을 한 번에 프로비저닝합니다.
        </span>
      ) : null}
    </div>
  );
}

function IndividualProfilesSection({
  visibleProfiles,
  ephemeralCount,
  showEphemeral,
  onToggleEphemeral,
  selectedProfileId,
  selectedIds,
  selectMode,
  allVisibleSelected,
  effectiveSelectedCount,
  isBulkRetiring,
  isLoading,
  gatewayOnline,
  gatewayUrl,
  skillGroups,
  onToggleSelectAll,
  onExitSelectMode,
  onBulkRetire,
  onSelectProfile,
  onToggleProfileChecked,
  onUpdateProfile,
  onRetireProfile,
}: {
  readonly visibleProfiles: readonly AgentProfileViewItem[];
  readonly ephemeralCount: number;
  readonly showEphemeral: boolean;
  readonly onToggleEphemeral: () => void;
  readonly selectedProfileId: string | null;
  readonly selectedIds: ReadonlySet<string>;
  readonly selectMode: boolean;
  readonly allVisibleSelected: boolean;
  readonly effectiveSelectedCount: number;
  readonly isBulkRetiring: boolean;
  readonly isLoading: boolean;
  readonly gatewayOnline: boolean;
  readonly gatewayUrl: string;
  readonly skillGroups: PersonaSkillOptionGroups;
  readonly onToggleSelectAll: () => void;
  readonly onExitSelectMode: () => void;
  readonly onBulkRetire: () => void;
  readonly onSelectProfile: (profileId: string) => void;
  readonly onToggleProfileChecked: (profileId: string, index: number, shiftKey: boolean) => void;
  readonly onUpdateProfile?:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
  readonly onRetireProfile?: ((profileId: string, revision: number) => void) | undefined;
}): ReactElement {
  return (
    <div data-testid="individual-profiles-section" className="space-y-3">
      {ephemeralCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[var(--muted-foreground)]">
            상시 등록된 개인 에이전트 프로필을 관리합니다.
          </p>
          <button
            type="button"
            data-testid="toggle-ephemeral-profiles"
            aria-pressed={showEphemeral}
            onClick={onToggleEphemeral}
            className={
              showEphemeral
                ? `inline-flex items-center gap-1.5 rounded-full border border-[var(--link)]/40 bg-[var(--link-soft)] px-3 py-1 text-xs font-medium text-[var(--link)] tabular-nums cursor-pointer ${TW_FOCUS_RING}`
                : `inline-flex items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] px-3 py-1 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] tabular-nums cursor-pointer ${TW_FOCUS_RING}`
            }
          >
            <span>런타임 임시 프로필 ({ephemeralCount})</span>
          </button>
        </div>
      ) : null}

      {selectMode ? (
        <ProfileBulkSelectToolbar
          allVisibleSelected={allVisibleSelected}
          selectedCount={effectiveSelectedCount}
          isBulkRetiring={isBulkRetiring}
          onToggleSelectAll={onToggleSelectAll}
          onCancel={onExitSelectMode}
          onBulkRetire={onBulkRetire}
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
              onToggleChecked={onToggleProfileChecked}
              onUpdateProfile={onUpdateProfile}
              onRetireProfile={onRetireProfile}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Agent Profiles directory wired to GET /orchestrations/profiles and preset blueprints. */
export function AgentProfilesView({
  profiles,
  availableSkills = [],
  teamPresets,
  organizationPresets,
  activeWorkspaceId = null,
  activeOrganizationName = null,
  selectedProfileId,
  isLoading,
  gatewayOnline,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  errorMessage,
  onSelectProfile,
  onRefreshProfiles,
  onOrganizationApplied,
  onCreateProfile,
  onUpdateProfile,
  onRetireProfile,
  onRetireProfiles,
  onRecoverBrokerOwner,
}: AgentProfilesViewProps): ReactElement {
  const { t } = useTranslation();
  const [activeSection, setActiveSection] = useState<ProfileDirectorySection>('individual');
  const [showEphemeral, setShowEphemeral] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [isBulkRetiring, setIsBulkRetiring] = useState(false);
  const [isRecoveringOwner, setIsRecoveringOwner] = useState(false);
  const lastClickedIndexRef = useRef<number | null>(null);

  const orgCtrl = useOrganizationPresetsController({
    gatewayUrl,
    gatewayOnline,
    shouldFetch: activeSection === 'organization' || teamPresets !== undefined,
    externalBindings: organizationPresets,
  });

  const skillGroups = useMemo(
    () => buildPersonaSkillOptionGroups(availableSkills),
    [availableSkills],
  );
  const activeProfiles = useMemo(
    () => profiles.filter((profile) => profile.lifecycleState.toLowerCase() !== 'retired'),
    [profiles],
  );
  const ephemeralProfiles = useMemo(
    () => activeProfiles.filter((profile) => profile.stableName.startsWith('dag-run-')),
    [activeProfiles],
  );
  const userProfiles = useMemo(
    () => activeProfiles.filter((profile) => !profile.stableName.startsWith('dag-run-')),
    [activeProfiles],
  );
  const visibleProfiles = useMemo(
    () => (showEphemeral ? activeProfiles : userProfiles),
    [activeProfiles, showEphemeral, userProfiles],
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

  const handleSelectSection = useCallback(
    (section: ProfileDirectorySection): void => {
      setActiveSection(section);
      if (section !== 'individual') exitSelectMode();
    },
    [exitSelectMode],
  );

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
    const selectedSet = new Set(effectiveSelectedIds);
    const targets = visibleProfiles
      .filter((profile) => selectedSet.has(profile.profileId))
      .map((profile) => ({ profileId: profile.profileId, revision: profile.revision }));
    if (targets.length === 0) return;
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
          canSelectProfiles={
            activeSection === 'individual' && canDeleteProfiles && visibleProfiles.length > 0
          }
          selectMode={selectMode}
          canCreateProfile={activeSection === 'individual' && onCreateProfile !== undefined}
          isLoading={isLoading}
          gatewayOnline={gatewayOnline}
          onToggleSelectMode={handleToggleSelectMode}
          onOpenAddModal={() => { setAddOpen(true); }}
          onRefreshProfiles={() => {
            onRefreshProfiles();
            if (activeSection === 'organization') void orgCtrl.refresh();
          }}
        />

        <ProfileSectionTabBar
          activeSection={activeSection}
          individualCount={userProfiles.length}
          teamCount={teamPresets?.presets.length ?? 0}
          organizationCount={orgCtrl.bindings.presets.length}
          onSelectSection={handleSelectSection}
        />

        <ProfileErrorBanners
          errorMessage={errorMessage}
          actionError={actionError}
          canRecoverOwner={onRecoverBrokerOwner !== undefined}
          isRecoveringOwner={isRecoveringOwner}
          onRecoverOwner={() => { void handleInlineRecoverOwner(); }}
        />

        {activeSection === 'individual' ? (
          <IndividualProfilesSection
            visibleProfiles={visibleProfiles}
            ephemeralCount={ephemeralProfiles.length}
            showEphemeral={showEphemeral}
            onToggleEphemeral={() => { setShowEphemeral((prev) => !prev); }}
            selectedProfileId={selectedProfileId}
            selectedIds={selectedIds}
            selectMode={selectMode}
            allVisibleSelected={allVisibleSelected}
            effectiveSelectedCount={effectiveSelectedIds.length}
            isBulkRetiring={isBulkRetiring}
            isLoading={isLoading}
            gatewayOnline={gatewayOnline}
            gatewayUrl={gatewayUrl}
            skillGroups={skillGroups}
            onToggleSelectAll={handleToggleSelectAll}
            onExitSelectMode={exitSelectMode}
            onBulkRetire={() => { void handleBulkRetire(); }}
            onSelectProfile={onSelectProfile}
            onToggleProfileChecked={handleToggleProfileChecked}
            onUpdateProfile={onUpdateProfile}
            onRetireProfile={onRetireProfile !== undefined ? handleRetireSingle : undefined}
          />
        ) : null}

        {activeSection === 'team' ? (
          teamPresets !== undefined ? (
            <TeamPresetsSection
              bindings={teamPresets}
              profiles={profiles}
              availableSkills={availableSkills}
            />
          ) : (
            <div className={`${TW_CARD} p-6 text-center text-xs text-[var(--muted-foreground)]`}>
              팀 프리셋 컨트롤러가 연결되지 않았습니다.
            </div>
          )
        ) : null}

        {activeSection === 'organization' ? (
          <OrganizationPresetsSection
            bindings={orgCtrl.bindings}
            savedTeamPresets={teamPresets?.presets ?? []}
            activeLedger={teamPresets?.activeLedger ?? null}
            profiles={profiles}
            availableSkills={availableSkills}
            activeWorkspaceId={
              activeWorkspaceId ?? teamPresets?.activeLedger?.organization.workspaceId ?? null
            }
            activeOrganizationName={
              activeOrganizationName ?? teamPresets?.activeLedger?.organization.displayName ?? null
            }
            gatewayOnline={gatewayOnline}
            onAfterApply={async (receipt) => {
              onRefreshProfiles();
              await onOrganizationApplied?.(receipt);
            }}
          />
        ) : null}
      </div>

      {addOpen && onCreateProfile !== undefined ? (
        <AddAgentProfileModal
          availableSkills={availableSkills}
          onSubmit={onCreateProfile}
          onClose={() => { setAddOpen(false); }}
        />
      ) : null}
    </section>
  );
}
