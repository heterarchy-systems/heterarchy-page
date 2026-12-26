import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_GATEWAY_URL } from '../../../shared/ipc';
import type { CreateOrganizationInput } from '../../api/nativeOrganizationCommands';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../api/nativeOrganizationTypes';
import {
  buildOrganizationPresetDraftFromLedger,
  upsertOrganizationPreset,
} from '../../api/organizationPresetClient';
import type { TeamPresetItem } from '../../api/teamPresetTypes';
import type { ComposerApprovalMode, ScheduledJobItem, UpdateProfileConfigRequest } from '../../api/types';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import type { OrganizationGovernanceFocus } from '../../app/ownerDecisionInboxState';
import { OrganizationCapacityStrip } from './OrganizationCapacityStrip';
import { OrganizationLeadershipTab } from './OrganizationLeadershipTab';
import { OrganizationMissionsTab } from './missions/OrganizationMissionsTab';
import type { OrganizationMissionFocus } from './missions/useTeamMissions';
import { OrganizationGovernanceTab } from './governance/OrganizationGovernanceTab';
import type { TeamLaunchDagRequest } from './organizationTeamExecution';
import type { ScheduleTeamTarget } from './scheduledFormHelpers';
import type { OrganizationTeamActions } from './organizationTeamExecution';
import { OrganizationTeamsTab, type OrganizationTeamsTabProps } from './OrganizationTeamsTab';
import type { NativeOrganizationsController } from './useNativeOrganizations';
import { CeoExecutiveRoomTab } from './organization/ceo/CeoExecutiveRoomTab';
import {
  CreatedNotice,
  OrganizationCreateArea,
  OrganizationLoadNotices,
  OrganizationModalsHost,
  OrganizationViewHeader,
} from './organization/OrganizationModeChrome';
import {
  launchOrganizationCollaborationDag,
  type OrganizationMultiTeamLaunchClient,
} from './organization/launchOrganizationCollaborationDag';
import type { OrganizationCollabCandidateIntentClient } from './organization/organizationCollabCandidateIntentClient';
import { deleteOrganizationCollaborationLive } from '../../api/organizationControlClient';
import { deleteRecords } from '../sidebar/recordFolders/recordFolderClient';
import type {
  OrganizationMultiTeamLaunchRequest,
  TeamActiveTaskSummary,
} from './organization/organizationViewContracts';
import {
  clearOrganizationLiveActivityCaches,
  useOrganizationLiveActivity,
  type OrganizationLiveClient,
} from './organization/useOrganizationLiveActivity';

export type OrganizationModeClient =
  OrganizationLiveClient &
  OrganizationMultiTeamLaunchClient &
  OrganizationCollabCandidateIntentClient;

export interface OrganizationModeViewProps {
  readonly organizations: NativeOrganizationsController;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly teamPresets?: readonly TeamPresetItem[] | undefined;
  readonly onDeployTeamPreset?: ((presetId: string) => Promise<void>) | undefined;
  readonly onSaveTeamAsPreset?: ((entry: NativeOrganizationTeam) => Promise<void>) | undefined;
  readonly onLaunchTeamDag: (request: TeamLaunchDagRequest) => Promise<void>;
  /** The project's schedules, to show what already runs as each team. */
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  /** Opens the Scheduled view's create form for a team. */
  readonly onScheduleTeam?: ((target: ScheduleTeamTarget) => void) | undefined;
  readonly governanceFocus?: OrganizationGovernanceFocus | null | undefined;
  readonly onGovernanceFocusConsumed?: (() => void) | undefined;
  readonly missionFocus?: OrganizationMissionFocus | null | undefined;
  readonly onMissionFocusConsumed?: (() => void) | undefined;
  readonly client?: OrganizationModeClient | undefined;
  readonly workspaceId?: string | null | undefined;
  readonly workspaceHostPath?: string | null | undefined;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly online?: boolean | undefined;
  readonly gatewayUrl?: string | undefined;
  readonly realtimeTick?: number | null | undefined;
  readonly onOpenExecutionRun?: ((dagRunId: string, nodeId?: string | null) => void) | undefined;
  readonly onControlStateChanged?: (() => void) | undefined;
  readonly onUpdateProfile?:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
}

type OrganizationTab = 'teams' | 'ceo' | 'leadership' | 'missions' | 'governance';

function resolveInitialOrganizationTab(
  governanceFocus: OrganizationGovernanceFocus | null,
  missionFocus: OrganizationMissionFocus | null,
): OrganizationTab {
  if (governanceFocus !== null) return 'governance';
  if (missionFocus !== null) return 'missions';
  return 'teams';
}

const TABS = [
  { id: 'teams', labelKey: 'organization.view.tabTeams' },
  { id: 'ceo', labelKey: 'organization.view.tabCeoRoom' },
  { id: 'leadership', labelKey: 'organization.view.tabLeadership' },
  { id: 'missions', labelKey: 'organizationMission.tab' },
  { id: 'governance', labelKey: 'organizationGovernance.tab' },
] as const satisfies readonly { readonly id: OrganizationTab; readonly labelKey: string }[];

function OrganizationTabPanel(props: {
  readonly tab: OrganizationTab;
  readonly ledger: NativeOrganizationLedger;
  readonly readOnly: boolean;
  readonly refreshTick: number;
  readonly workspaceId: string | null;
  readonly workspaceHostPath?: string | null | undefined;
  readonly gatewayUrl?: string | undefined;
  readonly governanceFocus: OrganizationGovernanceFocus | null;
  readonly missionFocus: OrganizationMissionFocus | null;
  readonly controller: NativeOrganizationsController;
  readonly teamsTab: Omit<OrganizationTeamsTabProps, 'ledger' | 'readOnly'>;
  readonly onUpdateProfile?:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
}): ReactElement {
  const { tab, ledger, readOnly } = props;
  if (tab === 'teams') return <OrganizationTeamsTab ledger={ledger} readOnly={readOnly} {...props.teamsTab} />;
  if (tab === 'ceo') {
    const openRun = props.teamsTab.onOpenExecutionRun;
    const ceoWorkspaceId = props.workspaceId ?? ledger.organization.workspaceId;
    if (ceoWorkspaceId === null || ceoWorkspaceId.trim().length === 0) {
      return (
        <div
          role="alert"
          data-testid="ceo-room-missing-workspace"
          className="rounded-2xl border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-4 py-3 text-xs text-[var(--warning)]"
        >
          조직에 연결된 워크스페이스 ID가 없어 CEO 1:1 집무실을 열 수 없습니다.
        </div>
      );
    }
    return (
      <CeoExecutiveRoomTab
        ledger={ledger}
        profiles={props.teamsTab.profiles}
        workspaceId={ceoWorkspaceId}
        workspaceHostPath={props.workspaceHostPath}
        gatewayUrl={props.gatewayUrl}
        readOnly={readOnly}
        onOpenExecutionRun={openRun ? (dagRunId) => { openRun(dagRunId); } : undefined}
      />
    );
  }
  if (tab === 'leadership') {
    return (
      <OrganizationLeadershipTab
        ledger={ledger}
        profiles={props.teamsTab.profiles}
        readOnly={readOnly}
        onUpdateProfile={props.onUpdateProfile}
      />
    );
  }
  if (tab === 'governance') {
    return (
      <OrganizationGovernanceTab
        ledger={ledger}
        profiles={props.teamsTab.profiles}
        access={props.controller.governance}
        readOnly={readOnly}
        refreshTick={props.refreshTick}
        governanceFocus={props.governanceFocus}
      />
    );
  }
  return (
    <OrganizationMissionsTab
      ledger={ledger}
      profiles={props.teamsTab.profiles}
      access={props.controller.missions}
      readOnly={readOnly}
      refreshTick={props.refreshTick}
      missionFocus={props.missionFocus}
    />
  );
}

function OrganizationLedgerSection(props: {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly readOnly: boolean;
  readonly justCreated: boolean;
  readonly tab: OrganizationTab;
  readonly onTab: (tab: OrganizationTab) => void;
  readonly onFormTeam: () => void;
  readonly onUpdateProfile?:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { ledger, tab } = props;
  return (
    <div className="space-y-5">
      {props.justCreated && ledger.teams.length === 0 ? <CreatedNotice onFormTeam={props.onFormTeam} /> : null}
      {props.readOnly ? <p className="text-xs text-[var(--muted-foreground)]">{t('organization.view.archivedNotice')}</p> : null}
      <OrganizationCapacityStrip
        ledger={ledger}
        profiles={props.profiles}
        readOnly={props.readOnly}
        onUpdateProfile={props.onUpdateProfile}
      />
      <div role="tablist" aria-label={t('organization.view.tabsAria')} className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--secondary)]/55">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`org-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`org-panel-${item.id}`}
            onClick={() => { props.onTab(item.id); }}
            className={
              tab === item.id
                ? 'px-3.5 py-1.5 rounded-lg bg-[var(--background)] text-xs font-semibold text-[var(--foreground)] shadow-xs cursor-pointer'
                : 'px-3.5 py-1.5 rounded-lg text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150 cursor-pointer'
            }
          >
            {t(item.labelKey)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`org-panel-${tab}`} aria-labelledby={`org-tab-${tab}`}>
        {props.children}
      </div>
    </div>
  );
}

function useOrganizationFocusSync({
  governanceFocus,
  onGovernanceFocusConsumed,
  missionFocus,
  onMissionFocusConsumed,
}: {
  readonly governanceFocus: OrganizationGovernanceFocus | null | undefined;
  readonly onGovernanceFocusConsumed: (() => void) | undefined;
  readonly missionFocus: OrganizationMissionFocus | null | undefined;
  readonly onMissionFocusConsumed: (() => void) | undefined;
}) {
  const [focus] = useState(governanceFocus ?? null);
  const [activeMissionFocus, setActiveMissionFocus] = useState<OrganizationMissionFocus | null>(missionFocus ?? null);
  const [seenMissionNonce, setSeenMissionNonce] = useState<number | null>(missionFocus?.nonce ?? null);
  const [tab, setTab] = useState<OrganizationTab>(() => resolveInitialOrganizationTab(focus, activeMissionFocus));

  if (missionFocus !== null && missionFocus !== undefined && missionFocus.nonce !== seenMissionNonce) {
    setSeenMissionNonce(missionFocus.nonce);
    setActiveMissionFocus(missionFocus);
    setTab('missions');
  }
  useEffect(() => { onGovernanceFocusConsumed?.(); }, [onGovernanceFocusConsumed]);
  useEffect(() => {
    if (missionFocus !== null && missionFocus !== undefined) onMissionFocusConsumed?.();
  }, [missionFocus, onMissionFocusConsumed]);

  return { focus, activeMissionFocus, tab, setTab };
}

function useSaveActiveOrganizationPreset(params: {
  readonly gatewayUrl: string;
  readonly ledger: NativeOrganizationLedger | null;
  readonly profiles: readonly AgentProfileView[];
  readonly formatSavedNotice: (name: string) => string;
}) {
  const [savingPreset, setSavingPreset] = useState(false);
  const [savedPresetNotice, setSavedPresetNotice] = useState<string | null>(null);

  const savePreset = async (): Promise<void> => {
    if (params.ledger === null || savingPreset) return;
    setSavingPreset(true);
    setSavedPresetNotice(null);
    try {
      const draft = buildOrganizationPresetDraftFromLedger(params.ledger, params.profiles);
      await upsertOrganizationPreset(params.gatewayUrl, draft);
      setSavedPresetNotice(params.formatSavedNotice(params.ledger.organization.displayName));
    } catch (err: unknown) {
      setSavedPresetNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingPreset(false);
    }
  };

  return { savingPreset, savedPresetNotice, savePreset };
}

function resolveEffectiveWorkspaceId(
  workspaceId: string | null | undefined,
  ledger: NativeOrganizationLedger | null,
): string | null {
  return workspaceId ?? ledger?.organization.workspaceId ?? null;
}

function resolveActiveRunId(
  runFilterMode: 'auto' | 'all' | 'pin',
  selectedRunId: string | null,
): string | null {
  return runFilterMode === 'pin' ? selectedRunId : null;
}

function OrganizationMainArea(props: {
  readonly hasProjectOrg: boolean;
  readonly hasOrganization: boolean;
  readonly creatingNew: boolean;
  readonly ledger: NativeOrganizationLedger | null;
  readonly profiles: readonly AgentProfileView[];
  readonly readOnly: boolean;
  readonly createdId: string | null;
  readonly tab: OrganizationTab;
  readonly onTab: (tab: OrganizationTab) => void;
  readonly onFormTeam: () => void;
  readonly onCreate: (input: CreateOrganizationInput) => Promise<void>;
  readonly onCancelCreate: () => void;
  readonly refreshTick: number;
  readonly workspaceId: string | null;
  readonly workspaceHostPath: string | null | undefined;
  readonly gatewayUrl: string;
  readonly governanceFocus: OrganizationGovernanceFocus | null;
  readonly missionFocus: OrganizationMissionFocus | null;
  readonly controller: NativeOrganizationsController;
  readonly onUpdateProfile:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
  readonly teamsTab: Omit<OrganizationTeamsTabProps, 'ledger' | 'readOnly'>;
}): ReactElement | null {
  if (props.creatingNew) {
    return (
      <OrganizationCreateArea
        profiles={props.profiles}
        onCreate={props.onCreate}
        startOpen={true}
        onCancelCreate={props.onCancelCreate}
      />
    );
  }
  if (props.hasProjectOrg && !props.hasOrganization) {
    return <OrganizationCreateArea profiles={props.profiles} onCreate={props.onCreate} />;
  }
  if (!props.hasOrganization || props.ledger === null) {
    return null;
  }
  return (
    <OrganizationLedgerSection
      key={props.ledger.organization.organizationId}
      ledger={props.ledger}
      profiles={props.profiles}
      readOnly={props.readOnly}
      justCreated={props.createdId === props.ledger.organization.organizationId}
      tab={props.tab}
      onTab={props.onTab}
      onFormTeam={props.onFormTeam}
      onUpdateProfile={props.onUpdateProfile}
    >
      <OrganizationTabPanel
        tab={props.tab}
        ledger={props.ledger}
        readOnly={props.readOnly}
        refreshTick={props.refreshTick}
        workspaceId={props.workspaceId}
        workspaceHostPath={props.workspaceHostPath}
        gatewayUrl={props.gatewayUrl}
        governanceFocus={props.governanceFocus}
        missionFocus={props.missionFocus}
        controller={props.controller}
        onUpdateProfile={props.onUpdateProfile}
        teamsTab={props.teamsTab}
      />
    </OrganizationLedgerSection>
  );
}

function buildOrganizationTeamsTabProps(params: {
  readonly controller: NativeOrganizationsController;
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills: readonly WorkspaceSkillView[] | undefined;
  readonly teamPresets: readonly TeamPresetItem[] | undefined;
  readonly onDeployTeamPreset: ((presetId: string) => Promise<void>) | undefined;
  readonly onSaveTeamAsPreset: ((entry: NativeOrganizationTeam) => Promise<void>) | undefined;
  readonly onLaunchTeamDag: (request: TeamLaunchDagRequest) => Promise<void>;
  readonly onOpenBuilder: () => void;
  readonly schedules: readonly ScheduledJobItem[] | undefined;
  readonly onScheduleTeam: ((target: ScheduleTeamTarget) => void) | undefined;
  readonly liveActivity: ReturnType<typeof useOrganizationLiveActivity>;
  readonly streamClient?: OrganizationModeClient | undefined;
  readonly onSelectRunId: (dagRunId: string | null) => void;
  readonly onDeleteRun?: ((run: TeamActiveTaskSummary) => Promise<void>) | undefined;
  readonly onOpenExecutionRun: ((dagRunId: string, nodeId?: string | null) => void) | undefined;
  readonly onOpenMultiTeamLaunch: (() => void) | undefined;
  readonly gatewayUrl: string;
  readonly online: boolean;
  readonly onControlStateChanged: (() => void) | undefined;
}): Omit<OrganizationTeamsTabProps, 'ledger' | 'readOnly'> {
  const actions: OrganizationTeamActions = {
    addMember: params.controller.addMember,
    removeMember: params.controller.removeMember,
    retireTeam: params.controller.retireTeam,
    deleteTeam: params.controller.deleteTeam,
    launchTeamDag: params.onLaunchTeamDag,
  };
  return {
    profiles: params.profiles,
    availableSkills: params.availableSkills,
    teamPresets: params.teamPresets,
    onDeployTeamPreset: params.onDeployTeamPreset,
    onSaveTeamAsPreset: params.onSaveTeamAsPreset,
    actions,
    onOpenBuilder: params.onOpenBuilder,
    schedules: params.schedules,
    onScheduleTeam: params.onScheduleTeam,
    teamsActivityById: params.liveActivity.teamsById,
    collaborationGraph: params.liveActivity.collaborationGraph,
    streamClient: params.streamClient,
    onSelectRunId: params.onSelectRunId,
    onDeleteRun: params.onDeleteRun,
    onOpenExecutionRun: params.onOpenExecutionRun,
    onOpenMultiTeamLaunch: params.onOpenMultiTeamLaunch,
    gatewayUrl: params.gatewayUrl,
    online: params.online,
    onTeamCascadeDeleted: () => {
      params.liveActivity.refresh();
      params.onControlStateChanged?.();
    },
    onOrganizationStopped: () => {
      void params.controller.refresh();
      params.liveActivity.refresh();
      params.onControlStateChanged?.();
    },
  };
}

/** Organization screen: the selected project's organization, or the create area when it has none. */
export function OrganizationModeView({
  organizations: controller,
  profiles,
  availableSkills,
  teamPresets,
  onDeployTeamPreset,
  onSaveTeamAsPreset,
  onLaunchTeamDag,
  schedules,
  onScheduleTeam,
  governanceFocus,
  onGovernanceFocusConsumed,
  missionFocus,
  onMissionFocusConsumed,
  client,
  workspaceId,
  workspaceHostPath,
  approvalMode,
  online = true,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  realtimeTick = 0,
  onOpenExecutionRun,
  onControlStateChanged,
  onUpdateProfile,
}: OrganizationModeViewProps): ReactElement {
  const { t } = useTranslation();
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [collabOpen, setCollabOpen] = useState(false);
  const [runFilterMode, setRunFilterMode] = useState<'auto' | 'all' | 'pin'>('auto');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const { focus, activeMissionFocus, tab, setTab } = useOrganizationFocusSync({
    governanceFocus,
    onGovernanceFocusConsumed,
    missionFocus,
    onMissionFocusConsumed,
  });

  const { projectOrganization, ledger } = controller;
  const activeOrgId = ledger?.organization.organizationId ?? null;
  const [trackedOrgId, setTrackedOrgId] = useState<string | null>(activeOrgId);
  if (trackedOrgId !== activeOrgId) {
    setTrackedOrgId(activeOrgId);
    setRunFilterMode('auto');
    setSelectedRunId(null);
  }
  const orgRecord = projectOrganization?.organization ?? null;
  const readOnly = ledger?.organization.state !== 'ACTIVE';
  const effectiveWorkspaceId = resolveEffectiveWorkspaceId(workspaceId, ledger);
  const candidateClient = client;
  const orgPresetSaver = useSaveActiveOrganizationPreset({
    gatewayUrl,
    ledger,
    profiles,
    formatSavedNotice: (name) => t('organization.view.savedOrgPresetNotice', { name }),
  });
  const liveActivity = useOrganizationLiveActivity({
    client,
    workspaceId: effectiveWorkspaceId,
    ledger,
    profiles,
    missionsAccess: controller.missions,
    online,
    refreshTick,
    realtimeTick: realtimeTick ?? 0,
    selectedRunId: resolveActiveRunId(runFilterMode, selectedRunId),
    defaultToLatestRun: runFilterMode === 'auto',
  });

  const canLaunchCollab =
    client !== undefined && effectiveWorkspaceId !== null && ledger !== null && !readOnly;
  const canSavePreset = ledger !== null && !readOnly;

  const handleCreate = async (input: CreateOrganizationInput): Promise<void> => {
    const created = await controller.createOrganization(input);
    setCreatedId(created.organizationId);
    setTab('teams');
  };

  const handleLaunchMultiTeam = async (request: OrganizationMultiTeamLaunchRequest): Promise<void> => {
    if (client === undefined || effectiveWorkspaceId === null || ledger === null) return;
    const launched = await launchOrganizationCollaborationDag({
      client,
      workspaceId: effectiveWorkspaceId,
      workspaceHostPath,
      approvalMode,
      ledger,
      profiles,
      request,
    });
    setCollabOpen(false);
    setRunFilterMode('pin');
    setSelectedRunId(launched.run.dagRunId);
    liveActivity.refresh();
  };

  const handleDeleteRun = async (run: TeamActiveTaskSummary): Promise<void> => {
    if (ledger === null) return;
    if (run.entryKind === 'collab_session') {
      const collabId = run.collabSessionId ?? run.dagRunId;
      if (client !== undefined) {
        await client.deleteOrganizationCollaboration(ledger.organization.organizationId, collabId);
      } else {
        await deleteOrganizationCollaborationLive(
          gatewayUrl,
          ledger.organization.organizationId,
          collabId,
        );
      }
    } else {
      await deleteRecords('dag', [run.dagRunId], effectiveWorkspaceId, { gatewayUrl });
    }
    if (selectedRunId === run.dagRunId || liveActivity.collaborationGraph.selectedRunId === run.dagRunId) {
      setRunFilterMode('auto');
      setSelectedRunId(null);
    }
    clearOrganizationLiveActivityCaches();
    liveActivity.refresh();
    void controller.refresh();
    onControlStateChanged?.();
  };

  const teamsTabProps = buildOrganizationTeamsTabProps({
    controller,
    profiles,
    availableSkills,
    teamPresets,
    onDeployTeamPreset,
    onSaveTeamAsPreset,
    onLaunchTeamDag,
    onOpenBuilder: () => { setBuilderOpen(true); },
    schedules,
    onScheduleTeam,
    liveActivity,
    streamClient: client,
    onSelectRunId: (dagRunId) => {
      setRunFilterMode(dagRunId === null ? 'all' : 'pin');
      setSelectedRunId(dagRunId);
    },
    onDeleteRun: readOnly ? undefined : handleDeleteRun,
    onOpenExecutionRun,
    onOpenMultiTeamLaunch: canLaunchCollab ? () => { setCollabOpen(true); } : undefined,
    gatewayUrl,
    online,
    onControlStateChanged,
  });

  return (
    <section aria-label={t('organization.view.aria')} className="flex-1 overflow-y-auto codex-scroll">
      <div className="w-full px-8 py-6 space-y-5">
        <OrganizationViewHeader
          loading={controller.loading}
          onRefresh={() => {
            void controller.refresh();
            setRefreshTick((tick) => tick + 1);
            liveActivity.refresh();
            onControlStateChanged?.();
          }}
          onSaveOrganizationPreset={canSavePreset ? () => { void orgPresetSaver.savePreset(); } : undefined}
          savingPreset={orgPresetSaver.savingPreset}
          savedPresetNotice={orgPresetSaver.savedPresetNotice}
          workspaceId={effectiveWorkspaceId}
          gatewayUrl={gatewayUrl}
          online={online}
        />
        <OrganizationLoadNotices controller={controller} />
        <OrganizationMainArea
          hasProjectOrg={projectOrganization !== null}
          hasOrganization={orgRecord !== null}
          creatingNew={controller.creatingNew}
          ledger={ledger}
          profiles={profiles}
          readOnly={readOnly}
          createdId={createdId}
          tab={tab}
          onTab={setTab}
          onFormTeam={() => { setBuilderOpen(true); }}
          onCreate={handleCreate}
          onCancelCreate={controller.cancelCreatingOrganization}
          refreshTick={refreshTick}
          workspaceId={effectiveWorkspaceId}
          workspaceHostPath={workspaceHostPath}
          gatewayUrl={gatewayUrl}
          governanceFocus={focus}
          missionFocus={activeMissionFocus}
          controller={controller}
          onUpdateProfile={onUpdateProfile}
          teamsTab={teamsTabProps}
        />
      </div>
      <OrganizationModalsHost
        builderOpen={builderOpen}
        collabOpen={collabOpen}
        ledger={ledger}
        readOnly={readOnly}
        profiles={profiles}
        candidateClient={candidateClient}
        workspaceId={effectiveWorkspaceId}
        approvalMode={approvalMode}
        availableSkills={availableSkills}
        onCreateTeam={controller.createTeam}
        onCloseBuilder={() => { setBuilderOpen(false); }}
        onSubmitCollab={handleLaunchMultiTeam}
        onCloseCollab={() => { setCollabOpen(false); }}
      />
    </section>
  );
}
