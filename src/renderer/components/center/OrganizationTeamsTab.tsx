import { useCallback, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../api/nativeOrganizationTypes';
import type { TeamPresetItem } from '../../api/teamPresetTypes';
import type { DagRun, ScheduledJobItem } from '../../api/types';
import type { SnapshotStreamClient } from '../../stores/streamBufferStore';
import { TW_BTN_PRIMARY, TW_CARD } from '../../styles/twTokens';
import { OrganizationHierarchyIcon, PlusIcon } from '../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import { isRetiredTeam, teamCreateBlock, type TeamCreateBlock } from './organizationLedgerUi';
import type { OrganizationTeamActions } from './organizationTeamExecution';
import { OrganizationCollaborationMap } from './organization/OrganizationCollaborationMap';
import { OrganizationDirectoryTree } from './organization/OrganizationDirectoryTree';
import { OrganizationTeamFolder } from './organization/OrganizationTeamFolder';
import type { InspectorTabId } from './organization/TeamMemberInspectorTabs';
import { TeamDeleteModalHost } from './organization/DeleteTeamDialog';
import { useTeamDeleteModal } from './organization/useTeamDeleteModal';
import {
  OrganizationStopAllButton,
  OrganizationStopAllDialog,
  OrganizationStopFeedbackBanner,
} from './organization/OrganizationStopControls';
import {
  hasActiveOrganizationTeams,
  countOwnedOrganizationStopTargets,
  useOrganizationLiveSync,
  useOrganizationStopActions,
  type OrganizationLiveSyncResult,
  type OrganizationStopController,
} from './organization/useOrganizationLiveSync';
import { deleteOrganizationCollaborationLive } from '../../api/organizationControlClient';
import { deleteRecords } from '../sidebar/recordFolders/recordFolderClient';
import { clearOrganizationLiveActivityCaches } from './organization/useOrganizationLiveActivity';
import type {
  OrganizationCollaborationGraph,
  TeamActiveTaskSummary,
  TeamFolderActivityProjection,
} from './organization/organizationViewContracts';
import type { ScheduleTeamTarget } from './scheduledFormHelpers';
import { OrganizationTeamPresetShelf } from './TeamPresetsSection';

export interface OrganizationTeamsTabProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly teamPresets?: readonly TeamPresetItem[] | undefined;
  readonly onDeployTeamPreset?: ((presetId: string) => Promise<void>) | undefined;
  readonly onSaveTeamAsPreset?: ((entry: NativeOrganizationTeam) => Promise<void>) | undefined;
  readonly readOnly: boolean;
  readonly actions: OrganizationTeamActions;
  readonly onOpenBuilder: () => void;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
  readonly teamsActivityById?: ReadonlyMap<string, TeamFolderActivityProjection> | undefined;
  readonly collaborationGraph?: OrganizationCollaborationGraph | undefined;
  readonly streamClient?: SnapshotStreamClient | undefined;
  readonly onSelectRunId?: ((dagRunId: string | null) => void) | undefined;
  readonly onDeleteRun?: ((run: TeamActiveTaskSummary) => Promise<void>) | undefined;
  readonly onOpenExecutionRun?: ((dagRunId: string, nodeId?: string | null) => void) | undefined;
  readonly onOpenMultiTeamLaunch?: (() => void) | undefined;
  readonly canLaunchMultiTeam?: boolean | undefined;
  readonly gatewayUrl?: string | undefined;
  readonly dagRuns?: readonly DagRun[] | undefined;
  readonly online?: boolean | undefined;
  readonly liveSyncEnabled?: boolean | undefined;
  readonly onTeamCascadeDeleted?: ((teamId: string) => void) | undefined;
  readonly onOrganizationStopped?: (() => void) | undefined;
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
  return ledger.teams.filter((entry) => !isRetiredTeam(entry) && entry.members.length > 0).length >= 1;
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

function canShowTeamPresetShelf(
  ledger: NativeOrganizationLedger,
  readOnly: boolean,
  teamPresets: readonly TeamPresetItem[],
  onDeployTeamPreset: ((presetId: string) => Promise<void>) | undefined,
): onDeployTeamPreset is (presetId: string) => Promise<void> {
  return (
    !readOnly &&
    onDeployTeamPreset !== undefined &&
    teamPresets.length > 0 &&
    ledger.teams.length < ledger.capacity.teamsLimit
  );
}

function renderTeamPresetShelf(
  ledger: NativeOrganizationLedger,
  readOnly: boolean,
  teamPresets: readonly TeamPresetItem[],
  onDeployTeamPreset: ((presetId: string) => Promise<void>) | undefined,
): ReactElement | null {
  if (!canShowTeamPresetShelf(ledger, readOnly, teamPresets, onDeployTeamPreset)) {
    return null;
  }
  return <OrganizationTeamPresetShelf presets={teamPresets} onDeployPreset={onDeployTeamPreset} />;
}
type OrganizationPageSelection =
  | { readonly kind: 'overview' }
  | { readonly kind: 'team'; readonly teamId: string }
  | null;

function resolveOpenedTeamEntry(
  ledger: NativeOrganizationLedger,
  pageSelection: OrganizationPageSelection,
): NativeOrganizationTeam | null {
  const effectiveTeamId =
    pageSelection?.kind === 'overview'
      ? null
      : pageSelection?.kind === 'team'
        ? pageSelection.teamId
        : ledger.teams.length === 1
          ? (ledger.teams[0]?.team.teamId ?? null)
          : null;
  if (effectiveTeamId === null) return null;
  return ledger.teams.find((entry) => entry.team.teamId === effectiveTeamId) ?? null;
}

function OrganizationTeamsMainPanel(props: {
  readonly openedTeamEntry: NativeOrganizationTeam | null;
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly live: OrganizationLiveSyncResult;
  readonly stopCtrl: OrganizationStopController;
  readonly stopAllAction: ReactElement | null;
  readonly selectedEdgeId: string | null;
  readonly collabCollapsed: boolean;
  readonly launchEnabled: boolean;
  readonly selectedMemberByTeam: Readonly<Record<string, string | null>>;
  readonly streamClient?: SnapshotStreamClient | undefined;
  readonly jumpTargetTab?: InspectorTabId | undefined;
  readonly jumpTabNonce: number;
  readonly readOnly: boolean;
  readonly actions: OrganizationTeamActions;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
  readonly onSaveTeamAsPreset?: ((entry: NativeOrganizationTeam) => Promise<void>) | undefined;
  readonly onRequestDeleteTeam?: ((entry: NativeOrganizationTeam) => void) | undefined;
  readonly onToggleCollabCollapsed: () => void;
  readonly onSelectRunId?: ((dagRunId: string | null) => void) | undefined;
  readonly onDeleteRun?: ((run: TeamActiveTaskSummary) => Promise<void>) | undefined;
  readonly onSelectEdge: (edgeId: string | null) => void;
  readonly onOpenTeamPage: (teamId: string, profileId?: string | null, initialTab?: InspectorTabId) => void;
  readonly onBackToOverview: () => void;
  readonly onSelectMemberProfile: (teamId: string, profileId: string | null) => void;
  readonly onOpenExecutionRun?: ((dagRunId: string, nodeId?: string | null) => void) | undefined;
  readonly onOpenMultiTeamLaunch?: (() => void) | undefined;
}): ReactElement {
  const { openedTeamEntry, live, stopCtrl } = props;
  const liveSyncActive = live.hasLiveRun || live.sseConnected;
  const stopTeamHandler = props.readOnly ? undefined : stopCtrl.requestStopTeam;

  if (openedTeamEntry === null) {
    return (
      <OrganizationCollaborationMap
        graph={live.collaborationGraph}
        selectedEdgeId={props.selectedEdgeId}
        selectedTeamId={null}
        activeTeamId={null}
        canLaunchMultiTeam={props.launchEnabled}
        collapsed={props.collabCollapsed}
        liveSyncActive={liveSyncActive}
        stopAllAction={props.stopAllAction}
        onToggleCollapsed={props.onToggleCollabCollapsed}
        onSelectRunId={(dagRunId) => {
          props.onSelectEdge(null);
          props.onSelectRunId?.(dagRunId);
        }}
        onDeleteRun={props.onDeleteRun}
        onSelectEdge={props.onSelectEdge}
        onSelectTeamFolder={props.onOpenTeamPage}
        onOpenMultiTeamLaunch={() => props.onOpenMultiTeamLaunch?.()}
      />
    );
  }
  const teamId = openedTeamEntry.team.teamId;
  return (
    <OrganizationTeamFolder
      key={teamId}
      entry={openedTeamEntry}
      ledger={props.ledger}
      profiles={props.profiles}
      availableSkills={props.availableSkills}
      activity={live.teamsById.get(teamId)}
      streamClient={props.streamClient}
      selectedRunId={live.collaborationGraph.selectedRunId}
      selectedMemberProfileId={props.selectedMemberByTeam[teamId] ?? null}
      initialInspectorTab={props.jumpTargetTab}
      focusTabNonce={props.jumpTabNonce}
      onBackToOverview={props.onBackToOverview}
      onSelectRunId={props.onSelectRunId}
      onSelectMemberProfile={(profileId) => props.onSelectMemberProfile(teamId, profileId)}
      onOpenRunInWorkbench={props.onOpenExecutionRun}
      onJumpToRecipient={(toTeamId, toProfileId, initialTab) => {
        if (toTeamId !== null) props.onOpenTeamPage(toTeamId, toProfileId, initialTab);
      }}
      readOnly={props.readOnly}
      actions={props.actions}
      schedules={props.schedules}
      onScheduleTeam={props.onScheduleTeam}
      onSaveTeamAsPreset={props.onSaveTeamAsPreset}
      onRequestDeleteTeam={props.onRequestDeleteTeam}
      stoppingTeam={stopCtrl.stoppingTeamId === teamId}
      onStopTeam={stopTeamHandler}
      liveSyncActive={liveSyncActive}
      stopAllAction={props.stopAllAction}
    />
  );
}

export function OrganizationTeamsTab({
  ledger,
  profiles,
  availableSkills,
  teamPresets = [],
  onDeployTeamPreset,
  onSaveTeamAsPreset,
  readOnly,
  actions,
  onOpenBuilder,
  schedules,
  onScheduleTeam,
  teamsActivityById,
  collaborationGraph,
  streamClient,
  onSelectRunId,
  onDeleteRun,
  onOpenExecutionRun,
  onOpenMultiTeamLaunch,
  canLaunchMultiTeam,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  dagRuns,
  online = true,
  liveSyncEnabled,
  onTeamCascadeDeleted,
  onOrganizationStopped,
}: OrganizationTeamsTabProps): ReactElement {
  const { t } = useTranslation();
  const [expandedOverrides, setExpandedOverrides] = useState<Readonly<Record<string, boolean>>>({});
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [pageSelection, setPageSelection] = useState<OrganizationPageSelection>(null);
  const [collabCollapsed, setCollabCollapsed] = useState(false);
  const [selectedMemberByTeam, setSelectedMemberByTeam] = useState<
    Readonly<Record<string, string | null>>
  >({});
  const [jumpTargetTab, setJumpTargetTab] = useState<InspectorTabId | undefined>(undefined);
  const [jumpTabNonce, setJumpTabNonce] = useState(0);

  const live = useOrganizationLiveSync({
    ledger,
    profiles,
    gatewayUrl,
    online,
    enabled: liveSyncEnabled,
    selectedRunId: collaborationGraph?.selectedRunId ?? null,
    parentDagRuns: dagRuns,
    parentTeamsActivityById: teamsActivityById,
    parentCollaborationGraph: collaborationGraph,
  });
  const handleAfterStop = useCallback((): void => {
    live.refreshNow();
    onOrganizationStopped?.();
  }, [live, onOrganizationStopped]);
  const handleDeleteRun = useCallback(
    async (run: TeamActiveTaskSummary): Promise<void> => {
      if (onDeleteRun !== undefined) {
        await onDeleteRun(run);
      } else if (run.entryKind === 'collab_session') {
        await deleteOrganizationCollaborationLive(
          gatewayUrl,
          ledger.organization.organizationId,
          run.collabSessionId ?? run.dagRunId,
        );
      } else {
        await deleteRecords('dag', [run.dagRunId], ledger.organization.workspaceId, { gatewayUrl });
      }
      clearOrganizationLiveActivityCaches();
      live.evictRun(run.dagRunId);
      setSelectedEdgeId(null);
      if (onDeleteRun === undefined && live.collaborationGraph.selectedRunId === run.dagRunId) {
        onSelectRunId?.(null);
      }
      onOrganizationStopped?.();
    },
    [
      onDeleteRun,
      gatewayUrl,
      ledger.organization.organizationId,
      ledger.organization.workspaceId,
      live,
      onSelectRunId,
      onOrganizationStopped,
    ],
  );
  const stopCtrl = useOrganizationStopActions({
    gatewayUrl,
    organizationId: ledger.organization.organizationId,
    readOnly,
    onAfterStop: handleAfterStop,
  });
  const { blocked, blockText } = resolveBlockMessage(t, ledger, profiles, readOnly);
  const presetShelf = renderTeamPresetShelf(ledger, readOnly, teamPresets, onDeployTeamPreset);
  const deleteModal = useTeamDeleteModal(
    readOnly,
    actions,
    (deletedTeamId) => {
      live.evictTeam(deletedTeamId);
      setPageSelection({ kind: 'overview' });
    },
    onTeamCascadeDeleted,
  );
  const requestDeleteHandler = deleteModal.canDelete ? deleteModal.requestDelete : undefined;

  if (ledger.teams.length === 0) {
    return (
      <div className="space-y-4">
        {presetShelf}
        <EmptyTeamsState
          readOnly={readOnly}
          blocked={blocked}
          blockText={blockText}
          onOpenBuilder={onOpenBuilder}
        />
      </div>
    );
  }

const stopTargets = countOwnedOrganizationStopTargets({
  ledger,
  teamsById: live.teamsById,
  graph: live.collaborationGraph,
  schedules,
});
const hasOwnedWork = stopTargets.runs > 0 || stopTargets.schedules > 0;
const showStopAll = !readOnly && hasActiveOrganizationTeams(ledger);
  const stopAllAction = showStopAll ? (
    <OrganizationStopAllButton
      highlighted={hasOwnedWork}
      busy={stopCtrl.stopAllBusy}
      onClick={stopCtrl.openStopAll}
    />
  ) : null;
  const firstActiveTeamId = resolveFirstActiveTeamId(ledger.teams);
  const openedTeamEntry = resolveOpenedTeamEntry(ledger, pageSelection);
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
  const setAllFolders = (expanded: boolean): void => {
    const next: Record<string, boolean> = {};
    for (const entry of ledger.teams) next[entry.team.teamId] = expanded;
    setExpandedOverrides(next);
  };
  const openTeamPage = (
    teamId: string,
    profileId?: string | null,
    initialTab?: InspectorTabId,
  ): void => {
    setPageSelection({ kind: 'team', teamId });
    setExpandedOverrides((prev) => ({ ...prev, [teamId]: true }));
    if (profileId !== undefined) {
      setSelectedMemberByTeam((prev) => ({ ...prev, [teamId]: profileId }));
    }
    if (initialTab !== undefined) {
      setJumpTargetTab(initialTab);
      setJumpTabNonce((prev) => prev + 1);
    }
  };

  return (
    <div className="space-y-4">
      {presetShelf}
      <OrganizationStopFeedbackBanner
        feedback={stopCtrl.feedback}
        onDismiss={stopCtrl.dismissFeedback}
      />
      <div
        data-testid="org-workbench-shell"
        className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-6 items-start min-h-[560px]"
      >
        <OrganizationDirectoryTree
          ledger={ledger}
          profiles={profiles}
          teamsById={live.teamsById}
          selectedTeamId={openedTeamEntry?.team.teamId ?? null}
          selectedMemberByTeam={selectedMemberByTeam}
          expandedStates={expandedStates}
          allExpanded={expandedStates.every(Boolean)}
          allCollapsed={expandedStates.every((value) => !value)}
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
          onRequestDeleteTeam={requestDeleteHandler}
          stoppingTeamId={stopCtrl.stoppingTeamId}
          onStopTeam={readOnly ? undefined : stopCtrl.requestStopTeam}
        />

        <div className="flex flex-col min-w-0">
          <OrganizationTeamsMainPanel
            openedTeamEntry={openedTeamEntry}
            ledger={ledger}
            profiles={profiles}
            availableSkills={availableSkills}
            live={live}
            stopCtrl={stopCtrl}
            stopAllAction={stopAllAction}
            selectedEdgeId={selectedEdgeId}
            collabCollapsed={collabCollapsed}
            launchEnabled={launchEnabled}
            selectedMemberByTeam={selectedMemberByTeam}
            streamClient={streamClient}
            jumpTargetTab={jumpTargetTab}
            jumpTabNonce={jumpTabNonce}
            readOnly={readOnly}
            actions={actions}
            schedules={schedules}
            onScheduleTeam={onScheduleTeam}
            onSaveTeamAsPreset={onSaveTeamAsPreset}
            onRequestDeleteTeam={requestDeleteHandler}
            onToggleCollabCollapsed={() => setCollabCollapsed((prev) => !prev)}
            onSelectRunId={onSelectRunId}
            onDeleteRun={readOnly ? undefined : handleDeleteRun}
            onSelectEdge={setSelectedEdgeId}
            onOpenTeamPage={openTeamPage}
            onBackToOverview={() => setPageSelection({ kind: 'overview' })}
            onSelectMemberProfile={(teamId, profileId) => {
              setSelectedMemberByTeam((prev) => ({ ...prev, [teamId]: profileId }));
            }}
            onOpenExecutionRun={onOpenExecutionRun}
            onOpenMultiTeamLaunch={onOpenMultiTeamLaunch}
          />
        </div>
      </div>
      <TeamDeleteModalHost modal={deleteModal} />
      {stopCtrl.stopAllOpen ? (
        <OrganizationStopAllDialog
          organizationName={ledger.organization.displayName}
          targetRunCount={stopTargets.runs}
          targetScheduleCount={stopTargets.schedules}
          busy={stopCtrl.stopAllBusy}
          errorMessage={stopCtrl.stopAllError}
          onCancel={stopCtrl.closeStopAll}
          onConfirm={stopCtrl.confirmStopAll}
        />
      ) : null}
    </div>
  );
}
