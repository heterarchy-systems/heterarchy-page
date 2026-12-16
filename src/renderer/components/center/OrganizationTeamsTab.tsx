import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../api/nativeOrganizationTypes';
import type { ScheduledJobItem } from '../../api/types';
import { TW_BTN_PRIMARY, TW_CARD } from '../../styles/twTokens';
import { OrganizationHierarchyIcon, PlusIcon } from '../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import { isRetiredTeam, teamCreateBlock, type TeamCreateBlock } from './organizationLedgerUi';
import type { OrganizationTeamActions } from './OrganizationTeamCard';
import { OrganizationCollaborationMap } from './organization/OrganizationCollaborationMap';
import { OrganizationDirectoryTree } from './organization/OrganizationDirectoryTree';
import { OrganizationOverviewTeamsGrid } from './organization/OrganizationOverviewTeamsGrid';
import { OrganizationTeamFolder } from './organization/OrganizationTeamFolder';
import { buildOrganizationLiveProjection } from './organization/organizationCollaborationModel';
import type {
  OrganizationCollaborationGraph,
  TeamFolderActivityProjection,
} from './organization/organizationViewContracts';
import type { ScheduleTeamTarget } from './scheduledFormHelpers';

export interface OrganizationTeamsTabProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly readOnly: boolean;
  readonly actions: OrganizationTeamActions;
  readonly onOpenBuilder: () => void;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
  readonly teamsActivityById?: ReadonlyMap<string, TeamFolderActivityProjection> | undefined;
  readonly collaborationGraph?: OrganizationCollaborationGraph | undefined;
  readonly onSelectRunId?: ((dagRunId: string | null) => void) | undefined;
  readonly onOpenExecutionRun?: ((dagRunId: string, nodeId?: string | null) => void) | undefined;
  readonly onOpenMultiTeamLaunch?: (() => void) | undefined;
  readonly canLaunchMultiTeam?: boolean | undefined;
}

const BLOCK_MESSAGE_KEYS = {
  teamCap: 'organization.teams.blockTeamCap',
  agentCap: 'organization.teams.blockAgentCap',
  noProfiles: 'organization.teams.blockNoProfiles',
} as const satisfies Record<TeamCreateBlock, string>;

function resolveFirstActiveTeamId(teams: readonly NativeOrganizationTeam[]): string | null {
  const firstActive = teams.find((entry) => !isRetiredTeam(entry));
  return firstActive?.team.teamId ?? teams[0]?.team.teamId ?? null;
}

function resolveBlockMessage(
  t: TFunction,
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
  readOnly: boolean,
): { readonly blocked: boolean; readonly blockText: string | null } {
  const block = readOnly ? null : teamCreateBlock(ledger, profiles);
  if (block === null) return { blocked: false, blockText: null };
  const limit = block === 'teamCap' ? ledger.capacity.teamsLimit : ledger.capacity.agentsLimit;
  return { blocked: true, blockText: t(BLOCK_MESSAGE_KEYS[block], { limit }) };
}

function computeCanLaunchMultiTeam(
  ledger: NativeOrganizationLedger,
  readOnly: boolean,
  onOpenMultiTeamLaunch: (() => void) | undefined,
  explicit: boolean | undefined,
): boolean {
  if (explicit !== undefined) return explicit;
  if (readOnly || onOpenMultiTeamLaunch === undefined) return false;
  return ledger.teams.filter((entry) => !isRetiredTeam(entry) && entry.members.length > 0).length >= 2;
}

function isFolderExpanded(
  teamId: string,
  activity: TeamFolderActivityProjection | undefined,
  firstActiveTeamId: string | null,
  teamCount: number,
  overrides: Readonly<Record<string, boolean>>,
): boolean {
  const explicit = overrides[teamId];
  if (explicit !== undefined) return explicit;
  return teamCount === 1 || teamId === firstActiveTeamId || activity?.status === 'working';
}

function FormTeamButton({
  readOnly,
  disabled,
  onClick,
}: {
  readonly readOnly: boolean;
  readonly disabled: boolean;
  readonly onClick: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (readOnly) return null;
  return (
    <button
      type="button"
      data-testid="org-form-team"
      disabled={disabled}
      onClick={onClick}
      className={TW_BTN_PRIMARY}
    >
      <PlusIcon className="w-3.5 h-3.5" />
      <span>{t('organization.teams.newTeam')}</span>
    </button>
  );
}

function EmptyTeamsState({
  readOnly,
  blocked,
  blockText,
  onOpenBuilder,
}: {
  readonly readOnly: boolean;
  readonly blocked: boolean;
  readonly blockText: string | null;
  readonly onOpenBuilder: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className={`${TW_CARD} p-6 text-center space-y-3`}>
      <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
        <OrganizationHierarchyIcon className="w-4 h-4" />
      </div>
      <div className="text-sm font-medium text-[var(--foreground)]">{t('organization.teams.emptyTitle')}</div>
      <p className="mx-auto max-w-md text-xs text-[var(--muted-foreground)] leading-relaxed">
        {t('organization.teams.emptyBody')}
      </p>
      {blockText !== null ? (
        <p data-testid="org-team-create-block" className="text-xs text-[var(--foreground)]">
          {blockText}
        </p>
      ) : null}
      <div className="flex justify-center">
        <FormTeamButton readOnly={readOnly} disabled={blocked} onClick={onOpenBuilder} />
      </div>
    </div>
  );
}

function useEffectiveLiveProjection(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
  teamsActivityById: ReadonlyMap<string, TeamFolderActivityProjection> | undefined,
  collaborationGraph: OrganizationCollaborationGraph | undefined,
): {
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly graph: OrganizationCollaborationGraph;
} {
  const fallback = useMemo(
    () =>
      teamsActivityById !== undefined && collaborationGraph !== undefined
        ? null
        : buildOrganizationLiveProjection({ ledger, profiles, inspectedRuns: [] }),
    [ledger, profiles, teamsActivityById, collaborationGraph],
  );
  return {
    teamsById: teamsActivityById ?? (fallback?.teamsById ?? new Map()),
    graph: collaborationGraph ?? (fallback?.collaborationGraph ?? {
      units: [],
      edges: [],
      exchanges: [],
      availableRuns: [],
      selectedRunId: null,
    }),
  };
}

/**
 * 2-Page Organization Workbench:
 * - Overview Page (`selectedTeamId === null`): Live inter-team collaboration flow + compact folder launchpad.
 * - Team Folder Page (`selectedTeamId !== null`): Dedicated full-pane page showing how specialists in that folder work.
 */
type OrganizationPageSelection =
  | { readonly kind: 'overview' }
  | { readonly kind: 'team'; readonly teamId: string }
  | null;

export function OrganizationTeamsTab({
  ledger,
  profiles,
  availableSkills,
  readOnly,
  actions,
  onOpenBuilder,
  schedules,
  onScheduleTeam,
  teamsActivityById,
  collaborationGraph,
  onSelectRunId,
  onOpenExecutionRun,
  onOpenMultiTeamLaunch,
  canLaunchMultiTeam,
}: OrganizationTeamsTabProps): ReactElement {
  const { t } = useTranslation();
  const [expandedOverrides, setExpandedOverrides] = useState<Readonly<Record<string, boolean>>>({});
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [pageSelection, setPageSelection] = useState<OrganizationPageSelection>(null);
  const [collabCollapsed, setCollabCollapsed] = useState(false);
  const [selectedMemberByTeam, setSelectedMemberByTeam] = useState<
    Readonly<Record<string, string | null>>
  >({});

  const live = useEffectiveLiveProjection(ledger, profiles, teamsActivityById, collaborationGraph);
  const { blocked, blockText } = resolveBlockMessage(t, ledger, profiles, readOnly);

  if (ledger.teams.length === 0) {
    return (
      <EmptyTeamsState
        readOnly={readOnly}
        blocked={blocked}
        blockText={blockText}
        onOpenBuilder={onOpenBuilder}
      />
    );
  }

  const firstActiveTeamId = resolveFirstActiveTeamId(ledger.teams);
  const effectiveTeamId =
    pageSelection?.kind === 'overview'
      ? null
      : pageSelection?.kind === 'team'
        ? pageSelection.teamId
        : ledger.teams.length === 1
          ? (ledger.teams[0]?.team.teamId ?? null)
          : null;
  const openedTeamEntry =
    effectiveTeamId !== null
      ? (ledger.teams.find((entry) => entry.team.teamId === effectiveTeamId) ?? null)
      : null;
  const openedTeamId = openedTeamEntry?.team.teamId ?? null;
  const launchEnabled = computeCanLaunchMultiTeam(
    ledger,
    readOnly,
    onOpenMultiTeamLaunch,
    canLaunchMultiTeam,
  );
  const expandedStates = ledger.teams.map((entry) =>
    isFolderExpanded(
      entry.team.teamId,
      live.teamsById.get(entry.team.teamId),
      firstActiveTeamId,
      ledger.teams.length,
      expandedOverrides,
    ),
  );
  const allExpanded = expandedStates.every(Boolean);
  const allCollapsed = expandedStates.every((value) => !value);

  const setAllFolders = (expanded: boolean): void => {
    const next: Record<string, boolean> = {};
    for (const entry of ledger.teams) next[entry.team.teamId] = expanded;
    setExpandedOverrides(next);
  };

  const openTeamPage = (teamId: string, profileId?: string | null): void => {
    setPageSelection({ kind: 'team', teamId });
    setExpandedOverrides((prev) => ({ ...prev, [teamId]: true }));
    if (profileId !== undefined) {
      setSelectedMemberByTeam((prev) => ({ ...prev, [teamId]: profileId }));
    }
  };

  return (
    <div
      data-testid="org-workbench-shell"
      className="grid grid-cols-1 lg:grid-cols-[308px_minmax(0,1fr)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--card-border)] rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden min-h-[580px]"
    >
      <OrganizationDirectoryTree
        ledger={ledger}
        profiles={profiles}
        teamsById={live.teamsById}
        selectedTeamId={openedTeamId}
        selectedMemberByTeam={selectedMemberByTeam}
        expandedStates={expandedStates}
        allExpanded={allExpanded}
        allCollapsed={allCollapsed}
        readOnly={readOnly}
        blocked={blocked}
        blockText={blockText}
        onOpenBuilder={onOpenBuilder}
        onExpandAll={() => setAllFolders(true)}
        onCollapseAll={() => setAllFolders(false)}
        onFocusOrchestrator={() => {
          setPageSelection({ kind: 'overview' });
          setCollabCollapsed(false);
          setSelectedEdgeId(null);
        }}
        onToggleTeamExpand={(teamId) => {
          const idx = ledger.teams.findIndex((entry) => entry.team.teamId === teamId);
          const current = idx >= 0 ? (expandedStates[idx] ?? false) : false;
          setExpandedOverrides((prev) => ({ ...prev, [teamId]: !current }));
        }}
        onSelectTeam={(teamId) => openTeamPage(teamId)}
        onSelectMember={(teamId, profileId) => openTeamPage(teamId, profileId)}
      />

      <div className="flex flex-col min-w-0 bg-[var(--card)]">
        {openedTeamEntry === null ? (
          <>
            <OrganizationCollaborationMap
              graph={live.graph}
              selectedEdgeId={selectedEdgeId}
              selectedTeamId={null}
              activeTeamId={null}
              canLaunchMultiTeam={launchEnabled}
              collapsed={collabCollapsed}
              onToggleCollapsed={() => setCollabCollapsed((prev) => !prev)}
              onSelectRunId={(dagRunId) => {
                setSelectedEdgeId(null);
                onSelectRunId?.(dagRunId);
              }}
              onSelectEdge={setSelectedEdgeId}
              onSelectTeamFolder={(teamId, profileId) => openTeamPage(teamId, profileId)}
              onOpenMultiTeamLaunch={() => onOpenMultiTeamLaunch?.()}
            />
            <OrganizationOverviewTeamsGrid
              organizationId={ledger.organization.organizationId}
              teams={ledger.teams}
              profiles={profiles}
              teamsById={live.teamsById}
              readOnly={readOnly}
              schedules={schedules}
              onScheduleTeam={onScheduleTeam}
              onOpenTeamPage={(teamId) => openTeamPage(teamId)}
            />
          </>
        ) : (
          <OrganizationTeamFolder
            key={openedTeamEntry.team.teamId}
            entry={openedTeamEntry}
            ledger={ledger}
            profiles={profiles}
            availableSkills={availableSkills}
            activity={live.teamsById.get(openedTeamEntry.team.teamId)}
            selectedRunId={live.graph.selectedRunId}
            selectedMemberProfileId={selectedMemberByTeam[openedTeamEntry.team.teamId] ?? null}
            onBackToOverview={() => setPageSelection({ kind: 'overview' })}
            onSelectRunId={onSelectRunId}
            onSelectMemberProfile={(profileId) => {
              setSelectedMemberByTeam((prev) => ({
                ...prev,
                [openedTeamEntry.team.teamId]: profileId,
              }));
            }}
            onOpenRunInWorkbench={onOpenExecutionRun}
            onJumpToRecipient={(toTeamId, toProfileId) => {
              if (toTeamId !== null) openTeamPage(toTeamId, toProfileId);
            }}
            readOnly={readOnly}
            actions={actions}
            schedules={schedules}
            onScheduleTeam={onScheduleTeam}
          />
        )}
      </div>
    </div>
  );
}
