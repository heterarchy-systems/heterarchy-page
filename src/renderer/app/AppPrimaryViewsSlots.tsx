import type { ReactElement } from 'react';
import type {
  CreateScheduleRequest,
  SkillPackageItem,
  UpsertSkillPackageRequest,
} from '../api/types';
import { AgentProfilesView } from '../components/center/AgentProfilesView';
import { DiscussionRoom } from '../components/center/DiscussionRoom';
import { OrganizationModeView } from '../components/center/OrganizationModeView';
import { ProjectHomeView } from '../components/center/ProjectHomeView';
import { scheduledWorkspaceScope } from '../components/center/scheduledNavigation';
import { SkillsDirectoryView } from '../components/center/SkillsDirectoryView';
import { NotificationsTriageView } from '../components/notifications/NotificationsTriageView';
import { resolveLedgerOrganizationName, resolveProjectRecordForItem } from './appStateHelpers';
import { resolveDecisionBadgeCount } from './navigationLayout';
import type { AppDerivedViewState } from './useAppDerivedViewState';
import type { AppNavigationActions } from './useAppNavigationActions';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ComposerDraftState } from './useComposerDraftState';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import type { ProjectAndScheduleActions } from './useProjectAndScheduleActions';
import type { StableAppHandlers } from './useStableAppHandlers';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';
import { resolveWorkspaceHostPath } from './workspaceRecordMappers';

export interface PrimaryViewsContext {
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly derived: AppDerivedViewState;
  readonly nav: AppNavigationActions;
  readonly projectSchedule: ProjectAndScheduleActions;
  readonly handlers: StableAppHandlers;
}

export function SkillsRouteSlot({
  composer,
  domain,
  gateway,
  derived,
  nav,
}: PrimaryViewsContext): ReactElement {
  return (
    <SkillsDirectoryView
      skills={gateway.settingsCtrl.skills}
      equippedSkillIds={composer.equippedSkillIds}
      skillPackages={
        gateway.settingsCtrl.skillPackagesMeta !== null
          ? gateway.settingsCtrl.skillPackages
          : undefined
      }
      skillPackagesMeta={gateway.settingsCtrl.skillPackagesMeta}
      activeProjectName={derived.navContext.activeProjectName}
      isLoading={gateway.settingsCtrl.skillsLoading}
      gatewayOnline={gateway.gatewayHealth === 'online'}
      gatewayUrl={derived.resolvedGatewayUrl}
      truncated={gateway.settingsCtrl.skillsTruncated}
      errorMessage={gateway.settingsCtrl.skillsError}
      onToggleEquipSkill={composer.handleToggleEquipSkill}
      onApplySkillPackage={(pkg: SkillPackageItem) => {
        composer.setEquippedSkillIds((prev) => Array.from(new Set([...prev, ...pkg.skillIds])));
      }}
      onUpsertSkillPackage={async (req: UpsertSkillPackageRequest) => {
        const res = await gateway.client.upsertSkillPackage(req);
        gateway.settingsCtrl.setSkillPackages(res.packages);
        gateway.settingsCtrl.setSkillPackagesMeta(res);
      }}
      onDeleteSkillPackage={async (packageId: string) => {
        const res = await gateway.client.deleteSkillPackage(packageId);
        gateway.settingsCtrl.setSkillPackages(res.packages);
        gateway.settingsCtrl.setSkillPackagesMeta(res);
      }}
      onOpenProjectMcp={() => { nav.handleSelectRailEntry('project_settings'); }}
      onOpenGlobalMcp={() => {
        gateway.discussionCtrl.openGlobalSettingsSection('mcp');
        nav.handleSelectRailView('settings');
      }}
      onRefreshSkills={() => {
        void gateway.settingsCtrl.refreshSkills(domain.activeWorkspaceId);
        void gateway.settingsCtrl.refreshConsoleHub();
      }}
    />
  );
}

export function ProfilesRouteSlot({ gateway, derived }: PrimaryViewsContext): ReactElement {
  return (
    <AgentProfilesView
      profiles={gateway.settingsCtrl.profiles}
      availableSkills={derived.mergedComposerSkills}
      teamPresets={gateway.teamPresetsCtrl.viewBindings}
      activeWorkspaceId={derived.navContext.effectiveWorkspaceId}
      activeOrganizationName={resolveLedgerOrganizationName(gateway.nativeOrganizations.ledger)}
      selectedProfileId={gateway.settingsCtrl.selectedProfileId}
      isLoading={gateway.settingsCtrl.profilesLoading}
      gatewayOnline={gateway.gatewayHealth === 'online'}
      gatewayUrl={derived.resolvedGatewayUrl}
      errorMessage={gateway.settingsCtrl.profilesError}
      onSelectProfile={(pid) => { gateway.settingsCtrl.setSelectedProfileId(pid); }}
      onRefreshProfiles={() => {
        void gateway.settingsCtrl.refreshProfiles();
        void gateway.teamPresetsCtrl.refresh();
      }}
      onOrganizationApplied={() => {
        void gateway.settingsCtrl.refreshProfiles();
        void gateway.teamPresetsCtrl.refresh();
        void gateway.nativeOrganizations.refresh();
      }}
      onCreateProfile={gateway.settingsCtrl.handleCreateProfile}
      onUpdateProfile={gateway.settingsCtrl.handleUpdateProfile}
      onRetireProfile={gateway.settingsCtrl.handleRetireProfile}
      onRetireProfiles={gateway.settingsCtrl.handleRetireProfiles}
      onRecoverBrokerOwner={gateway.settingsCtrl.handleRecoverBrokerOwner}
    />
  );
}

export function ProjectHomeRouteSlot({
  domain,
  gateway,
  derived,
  nav,
  handlers,
}: PrimaryViewsContext): ReactElement | null {
  if (gateway.selectedProject === null) return null;
  const project = gateway.selectedProject;
  return (
    <ProjectHomeView
      project={project}
      client={gateway.client}
      gatewayHealth={gateway.gatewayHealth}
      realtimeStatus={gateway.realtimeState.status}
      inbox={gateway.ownerDecisionInbox}
      organizations={gateway.nativeOrganizations}
      profiles={gateway.settingsCtrl.profiles}
      rawRuns={
        domain.rawWorkspaceDagRuns.workspaceId === project.workspaceId
          ? domain.rawWorkspaceDagRuns
          : { status: 'loading', workspaceId: project.workspaceId, runs: [], error: null }
      }
      inspectedHistory={domain.dagRunHistory}
      projectSchedules={derived.projectSchedules}
      schedulesStatus={gateway.settingsCtrl.schedulesStatus}
      activeDiscussions={derived.navContext.activeDiscussions}
      recentNotifications={derived.notificationsTriage.items}
      unreadNotificationCount={derived.notificationsTriage.unreadCount}
      situationBoard={derived.situationBoard}
      onSituationDrillDown={handlers.handleSituationDrillDown}
      onRefreshRuns={() => {
        if (gateway.selectedProjectRecord !== null) {
          void gateway.loadWorkspaceDetail(gateway.selectedProjectRecord, gateway.settingsCtrl.profiles);
        }
      }}
      onRefreshSchedules={() => { void gateway.settingsCtrl.refreshSchedules(); }}
      onReconnectFolder={async () => {
        // A record that already holds a scope is not provisioned again, so ask without it.
        const target = { ...resolveProjectRecordForItem(domain.workspaces, project), scope: null };
        const ready = await gateway.ensureWorkspaceScopeReady(target, undefined, undefined, { swallowErrors: true });
        // Forge may answer with a workspace it already held for this folder: the listed project is then stale.
        if (ready !== null && ready.workspaceId !== project.workspaceId) gateway.reloadProjects();
      }}
      onOpenDagRun={nav.projectRun.open}
      onOpenScheduled={nav.handleOpenScheduledView}
      onOpenOrganization={() => { nav.handleSelectRailView('organization'); }}
      onOpenProjectSettings={() => { nav.handleSelectRailEntry('project_settings'); }}
      onOpenStartScreen={nav.openWorkspaceGate}
      onOpenInbox={() => { nav.handleSelectRailView('inbox'); }}
      onOpenNotifications={() => { nav.handleSelectRailView('notifications'); }}
      onSelectNotification={(item) => {
        derived.notificationsTriage.selectItem(item);
        nav.handleSelectRailView('notifications');
      }}
      onOpenExecutions={() => { nav.handleSelectRailView('executions'); }}
      onOpenDiscussions={() => { nav.handleSelectRailView('discussion'); }}
      onSelectDiscussion={handlers.handleSelectThreadStable}
      onQuickCreateChat={handlers.handleNewChatStable}
      onQuickCreateDiscussion={nav.handleStartNewDiscussion}
      onQuickCreateDag={nav.handleStartNewDagComposer}
      onQuickCreateSchedule={nav.handleStartNewSchedule}
    />
  );
}

export function NotificationsRouteSlot({
  rail,
  gateway,
  derived,
  nav,
  handlers,
}: PrimaryViewsContext): ReactElement {
  return (
    <NotificationsTriageView
      items={derived.notificationsTriage.filteredItems}
      selectedItem={derived.notificationsTriage.selectedItem}
      openDecisionCount={resolveDecisionBadgeCount(gateway.ownerDecisionInbox.badgeState)}
      redisConnected={derived.notificationsTriage.redisConnected}
      pubsubChannel={derived.notificationsTriage.pubsubChannel}
      workspaceNameById={derived.notificationsTriage.workspaceNameById}
      keyboardDisabled={rail.commandPaletteOpen}
      onSelectItem={derived.notificationsTriage.selectItem}
      onToggleRead={derived.notificationsTriage.toggleRead}
      onArchiveItem={derived.notificationsTriage.archiveItem}
      onUnarchiveItem={derived.notificationsTriage.unarchiveItem}
      onDeleteItem={derived.notificationsTriage.deleteItem}
      onOpenSource={handlers.handleOpenNotificationSource}
      onOpenDecisionInbox={() => { nav.handleSelectRailView('inbox'); }}
    />
  );
}

export function OrganizationRouteSlot({
  rail,
  composer,
  gateway,
  derived,
  nav,
  projectSchedule,
}: PrimaryViewsContext): ReactElement {
  return (
    <OrganizationModeView
      organizations={gateway.nativeOrganizations}
      profiles={gateway.settingsCtrl.profiles}
      availableSkills={derived.mergedComposerSkills}
      teamPresets={gateway.teamPresetsCtrl.presets}
      onDeployTeamPreset={gateway.teamPresetsCtrl.deployToActiveOrg}
      onSaveTeamAsPreset={gateway.teamPresetsCtrl.saveOrganizationTeam}
      onLaunchTeamDag={projectSchedule.handleLaunchOrganizationTeamDag}
      schedules={derived.projectSchedules}
      onScheduleTeam={nav.handleOpenScheduledViewForTeam}
      governanceFocus={gateway.ownerDecisionInbox.governanceFocus}
      onGovernanceFocusConsumed={gateway.ownerDecisionInbox.consumeGovernanceFocus}
      missionFocus={rail.missionFocus}
      onMissionFocusConsumed={rail.consumeMissionFocus}
      client={gateway.client}
      workspaceId={derived.navContext.effectiveWorkspaceId}
      workspaceHostPath={resolveWorkspaceHostPath(gateway.selectedProjectRecord)}
      approvalMode={composer.approvalMode}
      online={gateway.gatewayHealth === 'online'}
      gatewayUrl={derived.resolvedGatewayUrl}
      realtimeTick={derived.rightPaneFooterMeta.sseSequence}
      onOpenExecutionRun={(dagRunId, nodeId) => {
        nav.projectRun.open(dagRunId, undefined, { targetNodeId: nodeId });
      }}
      onControlStateChanged={() => { void gateway.settingsCtrl.refreshConsoleHub(); }}
      onUpdateProfile={gateway.settingsCtrl.handleUpdateProfile}
    />
  );
}

export function DiscussionRouteSlot({
  rail,
  composer,
  domain,
  gateway,
  derived,
  nav,
  projectSchedule,
  handlers,
}: PrimaryViewsContext): ReactElement {
  const focusTurn = gateway.discussionCtrl.focusDiscussionTurn;
  return (
    <DiscussionRoom
      active={rail.centerView === 'discussion' && !derived.projectGateActive}
      activeWorkspaceId={gateway.activeWorkspace?.workspaceId ?? null}
      activeWorkspaceName={gateway.activeWorkspace?.displayName ?? null}
      activeWorkspacePath={resolveWorkspaceHostPath(gateway.activeWorkspace)}
      activeWorkspaceScope={scheduledWorkspaceScope(gateway.activeWorkspace)}
      scheduleDefaultSelection={composer.composerSelection}
      onCreateSchedule={async (req: CreateScheduleRequest) => {
        const nextSchedules = (await gateway.client.createSchedule(req)).schedules;
        gateway.settingsCtrl.setSchedules(nextSchedules);
        gateway.ownerDecisionInbox.notifyMutationSettled();
        return nextSchedules;
      }}
      onOpenScheduledView={nav.handleOpenScheduledView}
      newSessionNonce={gateway.discussionCtrl.discussionSessionNonce}
      controllerRef={gateway.discussionCtrl.discussionRoomRef}
      onSessionChange={handlers.handleDiscussionSessionChangeStable}
      onClearActiveSession={handlers.handleClearActiveDiscussionSessionStable}
      skills={derived.mergedComposerSkills}
      skillPackages={gateway.settingsCtrl.skillPackages}
      profiles={gateway.settingsCtrl.profiles}
      discussionPersonas={gateway.discussionCtrl.discussionPersonas}
      moderatorSystemPrompts={gateway.discussionCtrl.moderatorPrompts.prompts}
      onUpsertPersona={gateway.discussionCtrl.handleUpsertDiscussionPersona}
      onDeletePersona={gateway.discussionCtrl.handleDeleteDiscussionPersona}
      onOpenPersonaSettings={handlers.handleOpenPersonaSettingsStable}
      onOpenSourcesSidebar={handlers.handleOpenDiscussionSourcesSidebarStable}
      handoffDefaults={derived.discussionHandoffDefaults}
      planExecutionStatusIndex={derived.planExecutionStatusIndex}
      onLaunchPlannedExecution={handlers.handleLaunchPlannedExecutionStable}
      onOpenBlueprintInStudio={projectSchedule.handleOpenDiscussionBlueprintInStudio}
      quotaUsage={gateway.quotaUsage}
      cliSettings={gateway.settingsCtrl.cliSettings}
      modelAvailability={gateway.modelAvailability}
      organizationTeams={derived.activeOrganizationTeams}
      onRefreshAvailability={
        gateway.gatewayHealth === 'online'
          ? handlers.handleRefreshDiscussionAvailability
          : undefined
      }
      discussionClient={gateway.discussionCtrl.discussionRoomClient}
      focusTurnSeq={
        focusTurn !== null && focusTurn.sessionId === domain.activeThreadId
          ? focusTurn.turnSeq
          : null
      }
      focusTurnNonce={focusTurn?.nonce ?? 0}
      allSessions={gateway.discussionCtrl.discussionSessions}
      compactionBusy={gateway.discussionCtrl.discussionCompactionBusy}
      externalRightTabRequest={gateway.discussionCtrl.discussionPaneTabRequest}
      onSelectSession={handlers.handleSelectDiscussionSessionByIdStable}
      onCreateCompaction={handlers.handleCreateDiscussionCompactionStable}
      onOpenCitationPreview={handlers.handleOpenDiscussionCitationPreviewStable}
    />
  );
}
