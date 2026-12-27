import {
  useCallback,
  useMemo,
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
  SearchIcon,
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
import {
  useProfileDirectorySelection,
  type ProfileDirectorySelectionState,
} from './useProfileDirectorySelection';

export type { AgentProfileViewItem, OrganizationPresetsViewBindings, TeamPresetsViewBindings };

export type ProfileDirectorySection = 'individual' | 'team' | 'organization';

export interface AgentProfilesViewProps {
  readonly profiles: readonly AgentProfileViewItem[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly teamPresets?: TeamPresetsViewBindings | undefined;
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

function ProfileSectionTabBar({
  activeSection,
  individualCount,
  teamCount,
  organizationCount,
  query,
  onQueryChange,
  onSelectSection,
}: {
  readonly activeSection: ProfileDirectorySection;
  readonly individualCount: number;
  readonly teamCount: number;
  readonly organizationCount: number;
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly onSelectSection: (section: ProfileDirectorySection) => void;
}): ReactElement {
  const { t } = useTranslation();
  const segments: readonly {
    readonly id: ProfileDirectorySection;
    readonly label: string;
    readonly count: number;
    readonly icon: ReactElement;
  }[] = [
    { id: 'individual', label: '개인 단위', count: individualCount, icon: <ProfilesIcon className="w-3.5 h-3.5" /> },
    { id: 'team', label: '팀 단위', count: teamCount, icon: <PackageBoxIcon className="w-3.5 h-3.5" /> },
    { id: 'organization', label: '조직 단위', count: organizationCount, icon: <OrganizationHierarchyIcon className="w-3.5 h-3.5" /> },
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

      <div className="relative w-64 max-w-full">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
        <input
          type="search"
          data-testid="profiles-search"
          value={query}
          onChange={(event) => { onQueryChange(event.target.value); }}
          placeholder={t('admin.profiles.searchPlaceholder')}
          aria-label={t('admin.profiles.searchAria')}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] py-1.5 pr-3 pl-8 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
        />
      </div>
    </div>
  );
}

function IndividualProfilesSection({
  visibleProfiles,
  searching,
  ephemeralCount,
  showEphemeral,
  onToggleEphemeral,
  selectedProfileId,
  selection,
  isLoading,
  gatewayOnline,
  gatewayUrl,
  skillGroups,
  onSelectProfile,
  onUpdateProfile,
  hasRetireProfile,
}: {
  readonly visibleProfiles: readonly AgentProfileViewItem[];
  readonly searching: boolean;
  readonly ephemeralCount: number;
  readonly showEphemeral: boolean;
  readonly onToggleEphemeral: () => void;
  readonly selectedProfileId: string | null;
  readonly selection: ProfileDirectorySelectionState;
  readonly isLoading: boolean;
  readonly gatewayOnline: boolean;
  readonly gatewayUrl: string;
  readonly skillGroups: PersonaSkillOptionGroups;
  readonly onSelectProfile: (profileId: string) => void;
  readonly onUpdateProfile?:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
  readonly hasRetireProfile: boolean;
}): ReactElement {
  const { t } = useTranslation();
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

      {selection.selectMode ? (
        <ProfileBulkSelectToolbar
          allVisibleSelected={selection.allVisibleSelected}
          selectedCount={selection.effectiveSelectedIds.length}
          isBulkRetiring={selection.isBulkRetiring}
          onToggleSelectAll={selection.handleToggleSelectAll}
          onCancel={selection.exitSelectMode}
          onBulkRetire={() => { void selection.handleBulkRetire(); }}
        />
      ) : null}

      {visibleProfiles.length === 0 && searching ? (
        <p className="py-1 text-xs text-[var(--muted-foreground)]">{t('admin.profiles.searchNoMatch')}</p>
      ) : visibleProfiles.length === 0 ? (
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
              isChecked={selection.selectedIds.has(profile.profileId)}
              selectMode={selection.selectMode}
              skillGroups={skillGroups}
              onSelectProfile={onSelectProfile}
              onToggleChecked={selection.handleToggleProfileChecked}
              onUpdateProfile={onUpdateProfile}
              onRetireProfile={hasRetireProfile ? selection.handleRetireSingle : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ProfileDirectoryBody({
  activeSection,
  searchText,
  visibleProfiles,
  ephemeralCount,
  showEphemeral,
  onToggleEphemeral,
  selectedProfileId,
  selection,
  isLoading,
  gatewayOnline,
  gatewayUrl,
  skillGroups,
  teamPresets,
  orgBindings,
  profiles,
  availableSkills,
  activeWorkspaceId,
  activeOrganizationName,
  onSelectProfile,
  onUpdateProfile,
  hasRetireProfile,
  onRefreshProfiles,
  onOrganizationApplied,
}: {
  readonly activeSection: ProfileDirectorySection;
  /** Lower-cased search text; empty shows everything. */
  readonly searchText: string;
  readonly visibleProfiles: readonly AgentProfileViewItem[];
  readonly ephemeralCount: number;
  readonly showEphemeral: boolean;
  readonly onToggleEphemeral: () => void;
  readonly selectedProfileId: string | null;
  readonly selection: ProfileDirectorySelectionState;
  readonly isLoading: boolean;
  readonly gatewayOnline: boolean;
  readonly gatewayUrl: string;
  readonly skillGroups: PersonaSkillOptionGroups;
  readonly teamPresets: TeamPresetsViewBindings | undefined;
  readonly orgBindings: OrganizationPresetsViewBindings;
  readonly profiles: readonly AgentProfileViewItem[];
  readonly availableSkills: readonly WorkspaceSkillView[];
  readonly activeWorkspaceId: string | null;
  readonly activeOrganizationName: string | null;
  readonly onSelectProfile: (profileId: string) => void;
  readonly onUpdateProfile:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
  readonly hasRetireProfile: boolean;
  readonly onRefreshProfiles: () => void;
  readonly onOrganizationApplied:
    | ((receipt: ApplyOrganizationPresetResponse) => void | Promise<void>)
    | undefined;
}): ReactElement {
  if (activeSection === 'individual') {
    return (
      <IndividualProfilesSection
        visibleProfiles={visibleProfiles}
        searching={searchText !== ''}
        ephemeralCount={ephemeralCount}
        showEphemeral={showEphemeral}
        onToggleEphemeral={onToggleEphemeral}
        selectedProfileId={selectedProfileId}
        selection={selection}
        isLoading={isLoading}
        gatewayOnline={gatewayOnline}
        gatewayUrl={gatewayUrl}
        skillGroups={skillGroups}
        onSelectProfile={onSelectProfile}
        onUpdateProfile={onUpdateProfile}
        hasRetireProfile={hasRetireProfile}
      />
    );
  }
  if (activeSection === 'team') {
    return teamPresets !== undefined ? (
      <TeamPresetsSection
        bindings={teamPresets}
        profiles={profiles}
        availableSkills={availableSkills}
        searchText={searchText}
      />
    ) : (
      <div className={`${TW_CARD} p-6 text-center text-xs text-[var(--muted-foreground)]`}>
        팀 프리셋 컨트롤러가 연결되지 않았습니다.
      </div>
    );
  }
  const activeLedger = teamPresets?.activeLedger ?? null;
  return (
    <OrganizationPresetsSection
      bindings={orgBindings}
      savedTeamPresets={teamPresets?.presets ?? []}
      activeLedger={activeLedger}
      profiles={profiles}
      availableSkills={availableSkills}
      activeWorkspaceId={activeWorkspaceId ?? activeLedger?.organization.workspaceId ?? null}
      activeOrganizationName={activeOrganizationName ?? activeLedger?.organization.displayName ?? null}
      gatewayOnline={gatewayOnline}
      searchText={searchText}
      onAfterApply={async (receipt) => {
        onRefreshProfiles();
        await onOrganizationApplied?.(receipt);
      }}
    />
  );
}

/** Agent Profiles directory wired to GET /orchestrations/profiles and preset blueprints. */
export function AgentProfilesView({
  profiles,
  availableSkills = [],
  teamPresets,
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
  const [query, setQuery] = useState('');
  const searchText = query.trim().toLowerCase();

  const orgCtrl = useOrganizationPresetsController({
    gatewayUrl,
    gatewayOnline,
    shouldFetch: activeSection === 'organization' || teamPresets !== undefined,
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
    () =>
      (showEphemeral ? activeProfiles : userProfiles).filter((profile) =>
        `${profile.displayName} ${profile.stableName} ${profile.preferredModel ?? ''} ${profile.preferredReasoning ?? ''} ${profile.personaSkillId ?? ''} ${profile.baseCapabilities.join(' ')}`
          .toLowerCase()
          .includes(searchText),
      ),
    [activeProfiles, searchText, showEphemeral, userProfiles],
  );

  const selection = useProfileDirectorySelection({
    visibleProfiles,
    onRefreshProfiles,
    onRetireProfile,
    onRetireProfiles,
    onRecoverBrokerOwner,
  });
  const { exitSelectMode } = selection;

  const handleSelectSection = useCallback(
    (section: ProfileDirectorySection): void => {
      setActiveSection(section);
      if (section !== 'individual') exitSelectMode();
    },
    [exitSelectMode],
  );

  const canDeleteProfiles = onRetireProfiles !== undefined || onRetireProfile !== undefined;

  return (
    <section
      aria-label={t('pages.profilesAria')}
      onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
        if (event.key === 'Escape' && selection.selectMode && !selection.isBulkRetiring) {
          event.preventDefault();
          selection.exitSelectMode();
        }
      }}
      className="flex-1 overflow-y-auto codex-scroll px-8 py-6"
    >
      <div className="w-full space-y-5">
        <ProfileDirectoryHeader
          canSelectProfiles={
            activeSection === 'individual' && canDeleteProfiles && visibleProfiles.length > 0
          }
          selectMode={selection.selectMode}
          canCreateProfile={activeSection === 'individual' && onCreateProfile !== undefined}
          isLoading={isLoading}
          gatewayOnline={gatewayOnline}
          onToggleSelectMode={selection.handleToggleSelectMode}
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
          query={query}
          onQueryChange={setQuery}
          onSelectSection={handleSelectSection}
        />

        <ProfileErrorBanners
          errorMessage={errorMessage}
          actionError={selection.actionError}
          canRecoverOwner={onRecoverBrokerOwner !== undefined}
          isRecoveringOwner={selection.isRecoveringOwner}
          onRecoverOwner={() => { void selection.handleInlineRecoverOwner(); }}
        />

        <ProfileDirectoryBody
          activeSection={activeSection}
          searchText={searchText}
          visibleProfiles={visibleProfiles}
          ephemeralCount={ephemeralProfiles.length}
          showEphemeral={showEphemeral}
          onToggleEphemeral={() => { setShowEphemeral((prev) => !prev); }}
          selectedProfileId={selectedProfileId}
          selection={selection}
          isLoading={isLoading}
          gatewayOnline={gatewayOnline}
          gatewayUrl={gatewayUrl}
          skillGroups={skillGroups}
          teamPresets={teamPresets}
          orgBindings={orgCtrl.bindings}
          profiles={profiles}
          availableSkills={availableSkills}
          activeWorkspaceId={activeWorkspaceId}
          activeOrganizationName={activeOrganizationName}
          onSelectProfile={onSelectProfile}
          onUpdateProfile={onUpdateProfile}
          hasRetireProfile={onRetireProfile !== undefined}
          onRefreshProfiles={onRefreshProfiles}
          onOrganizationApplied={onOrganizationApplied}
        />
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
