import type { ReactElement } from 'react';
import type {
  CreateScheduleRequest,
  ScheduleOccurrenceResolution,
  SkillPackageItem,
  UpdateScheduleRequest,
} from '../api/types';
import { DecisionInboxView } from '../components/center/DecisionInboxView';
import { ProjectSettingsView } from '../components/center/ProjectSettingsView';
import { openScheduledOccurrence, scheduledWorkspaceScope } from '../components/center/scheduledNavigation';
import { ScheduledView } from '../components/center/ScheduledView';
import { SettingsView, type SettingsSectionId } from '../components/center/SettingsView';
import { ProjectRunsView } from '../components/executions/ProjectRunsView';
import { getReadyProjects } from './appStateHelpers';
import {
  abortEscalatedDagRun,
  canResumeEscalatedProject,
  refreshEscalationState,
  resumeEscalatedDagRun,
} from './escalationControlActions';
import { resolveSidebarChrome } from './navigationLayout';
import type { AppDerivedViewState } from './useAppDerivedViewState';
import type { AppNavigationActions } from './useAppNavigationActions';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ComposerDraftState } from './useComposerDraftState';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import type { ProjectAndScheduleActions } from './useProjectAndScheduleActions';
import type { ThreadAndDagActions } from './useThreadAndDagActions';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';
import { resolveWorkspaceHostPath } from './workspaceRecordMappers';

export interface WorkspaceRoutesContext {
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly derived: AppDerivedViewState;
  readonly nav: AppNavigationActions;
  readonly threadDag: ThreadAndDagActions;
  readonly projectSchedule: ProjectAndScheduleActions;
}

export function refreshEscalationAfterAction(gateway: GatewayBootstrapAndWorkspace): void {
  const activeWorkspace = gateway.activeWorkspace;
  refreshEscalationState({
    refreshConsoleHub: gateway.settingsCtrl.refreshConsoleHub,
    notifyInboxSettled: gateway.ownerDecisionInbox.notifyMutationSettled,
    refreshActiveWorkspace:
      activeWorkspace !== null
        ? () => gateway.loadWorkspaceDetail(activeWorkspace, gateway.settingsCtrl.profilesRef.current)
        : undefined,
  });
}

export function ProjectRunsRouteSlot({
  rail,
  composer,
  domain,
  gateway,
  derived,
  nav,
  projectSchedule,
}: WorkspaceRoutesContext): ReactElement | null {
  if (gateway.selectedProject === null) return null;
  const sidebarChrome = resolveSidebarChrome(
    rail.centerView,
    rail.sidebarOpen,
    rail.handleToggleSidebar,
  );
  return (
    <ProjectRunsView
      client={gateway.client}
      project={gateway.selectedProject}
      online={gateway.gatewayHealth === 'online'}
      selectedRunId={rail.selectedExecutionRunId}
      selectedNodeId={domain.selectedNodeId}
      hideRunList={sidebarChrome.hideExecutionRunList}
      dagDirectory={derived.dagDirectory}
      dagRunHistory={domain.dagRunHistory}
      blueprintDrafts={derived.workspaceBlueprintDrafts}
      selectedBlueprintId={rail.selectedBlueprintId}
      agentSlots={composer.dagAgentSlots}
      approvalMode={composer.approvalMode}
      onSelectRun={(run) => {
        rail.setSelectedBlueprintId(null);
        rail.setSelectedExecutionRunId(run.dagRunId);
      }}
      onTerminalRunObserved={gateway.handleTerminalRunObserved}
      onLaunchBlueprint={projectSchedule.handleLaunchBlueprintDraft}
      onOpenDecisionInbox={nav.handleJumpFromStudioToDecisionInbox}
      onResumeRun={async (workspaceId, dagRunId, signal) => {
        await resumeEscalatedDagRun({
          client: gateway.client,
          projects: getReadyProjects(gateway.projectSelection.projects),
          workspaceId,
          dagRunId,
          signal,
        });
        refreshEscalationAfterAction(gateway);
      }}
      onAbortRun={async (workspaceId, dagRunId, signal) => {
        await abortEscalatedDagRun({ client: gateway.client, workspaceId, dagRunId, signal });
        refreshEscalationAfterAction(gateway);
      }}
      onOpen={nav.projectRun.open}
    />
  );
}

export function DecisionInboxRouteSlot({
  rail,
  gateway,
  derived,
  nav,
}: WorkspaceRoutesContext): ReactElement {
  return (
    <DecisionInboxView
      client={gateway.client}
      focusTarget={rail.inboxFocus}
      onFocusConsumed={() => rail.setInboxFocus(null)}
      inbox={gateway.ownerDecisionInbox}
      gatewayHealth={gateway.gatewayHealth}
      governance={gateway.nativeOrganizations.governance}
      profiles={gateway.settingsCtrl.profiles}
      unreadNotificationCount={derived.notificationsTriage.unreadCount}
      onOpenNotifications={() => { nav.handleSelectRailView('notifications'); }}
      canResumeProject={(workspaceId, projectId) =>
        canResumeEscalatedProject(
          getReadyProjects(gateway.projectSelection.projects),
          workspaceId,
          projectId,
        )
      }
      onOpenDagRun={nav.projectRun.open}
      onResumeDagRun={async (workspaceId, dagRunId, projectId, signal) => {
        await resumeEscalatedDagRun({
          client: gateway.client,
          projects: getReadyProjects(gateway.projectSelection.projects),
          workspaceId,
          dagRunId,
          projectId,
          signal,
        });
        refreshEscalationAfterAction(gateway);
      }}
      onAbortDagRun={async (workspaceId, dagRunId, signal) => {
        await abortEscalatedDagRun({ client: gateway.client, workspaceId, dagRunId, signal });
        refreshEscalationAfterAction(gateway);
      }}
      onResolveScheduleOccurrence={async (occurrenceId, resolution) => {
        gateway.settingsCtrl.setSchedules(
          (await gateway.client.resolveScheduleOccurrence(occurrenceId, resolution, null)).schedules,
        );
        refreshEscalationAfterAction(gateway);
      }}
      onOpenScheduled={() => { nav.handleSelectRailView('scheduled'); }}
    />
  );
}

export function ScheduledRouteSlot({
  rail,
  composer,
  domain,
  gateway,
  derived,
  nav,
  threadDag,
  projectSchedule,
}: WorkspaceRoutesContext): ReactElement {
  return (
    <ScheduledView
      key={`scheduled:${String(rail.scheduledViewNonce)}`}
      gatewayOnline={gateway.gatewayHealth === 'online'}
      activeWorkspaceId={gateway.selectedProject?.workspaceId ?? null}
      activeWorkspaceName={gateway.selectedProjectRecord?.displayName ?? ''}
      activeWorkspacePath={resolveWorkspaceHostPath(gateway.selectedProjectRecord)}
      activeWorkspaceScope={scheduledWorkspaceScope(gateway.selectedProjectRecord)}
      schedules={derived.projectSchedules}
      outsideSchedules={derived.outsideSchedules}
      skillPackages={gateway.settingsCtrl.skillPackages}
      organizationSource={gateway.nativeOrganizations}
      profiles={gateway.settingsCtrl.profiles}
      initialCreateTarget={rail.pendingScheduleTarget}
      openCreateNonce={rail.scheduleCreateNonce}
      focusScheduleId={rail.scheduleFocusId}
      defaultSelection={composer.composerSelection}
      defaultChatApprovalMode={composer.approvalMode}
      defaultDagApprovalMode={composer.approvalMode}
      defaultDagCount={composer.dagAgentCount}
      defaultDagSlots={composer.dagAgentSlots}
      excludedModelIds={composer.dagExcludedModelIds}
      onRefreshSchedules={async () => {
        gateway.settingsCtrl.setSchedules((await gateway.client.fetchSchedules()).schedules);
      }}
      onCreateSchedule={async (req: CreateScheduleRequest) => {
        projectSchedule.commitSchedulesAndInbox((await gateway.client.createSchedule(req)).schedules);
      }}
      onUpdateSchedule={async (scheduleId: string, req: UpdateScheduleRequest) => {
        projectSchedule.commitSchedulesAndInbox(
          (await gateway.client.updateSchedule(scheduleId, req)).schedules,
        );
      }}
      onDecideScheduleApproval={projectSchedule.handleDecideScheduleApproval}
      onResolveScheduleOccurrence={async (
        occurrenceId: string,
        resolution: ScheduleOccurrenceResolution,
        note?: string | null,
      ) => {
        gateway.settingsCtrl.setSchedules(
          (await gateway.client.resolveScheduleOccurrence(occurrenceId, resolution, note ?? null))
            .schedules,
        );
        refreshEscalationAfterAction(gateway);
      }}
      onToggleSchedule={async (scheduleId: string, enabled: boolean) => {
        projectSchedule.commitSchedulesAndInbox(
          (await gateway.client.toggleSchedule(scheduleId, enabled)).schedules,
        );
      }}
      onRunScheduleNow={async (scheduleId: string, requestId: string) => {
        gateway.settingsCtrl.setSchedules(
          (await gateway.client.runScheduleNow(scheduleId, requestId)).schedules,
        );
      }}
      onDeleteSchedule={async (scheduleId: string) => {
        projectSchedule.commitSchedulesAndInbox(
          (await gateway.client.deleteSchedule(scheduleId)).schedules,
        );
      }}
      onOpenOccurrence={(job, occurrence) =>
        openScheduledOccurrence(job, occurrence, {
          client: gateway.client,
          onOpenDagRun: nav.projectRun.open,
          refreshDiscussionSessions: gateway.discussionCtrl.refreshDiscussionSessions,
          onDraftLoaded: (draft) =>
            domain.setDraftThreads((prev) => [
              ...prev.filter((item) => item.threadId !== draft.threadId),
              draft,
            ]),
          onSelectThread: threadDag.handleSelectThread,
        })
      }
    />
  );
}

export function ProjectSettingsRouteSlot({
  rail,
  composer,
  domain,
  gateway,
  derived,
  nav,
}: WorkspaceRoutesContext): ReactElement | null {
  if (rail.centerView !== 'project_settings' || gateway.selectedProject === null) return null;
  const project = gateway.selectedProject;
  return (
    <ProjectSettingsView
      key={project.projectId}
      project={project}
      projects={derived.navContext.listedProjects}
      client={gateway.client}
      gatewayHealth={gateway.gatewayHealth}
      skills={gateway.settingsCtrl.skills}
      equippedSkillIds={composer.equippedSkillIds}
      skillPackages={gateway.settingsCtrl.skillPackages}
      onToggleEquipSkill={composer.handleToggleEquipSkill}
      onApplySkillPackage={(pkg: SkillPackageItem) => {
        composer.setEquippedSkillIds((prev) => Array.from(new Set([...prev, ...pkg.skillIds])));
      }}
      onRefreshSkills={() => {
        void gateway.settingsCtrl.refreshSkills(domain.activeWorkspaceId);
        void gateway.settingsCtrl.refreshConsoleHub();
      }}
      onOpenSkillsDirectory={() => { nav.handleSelectRailView('skills'); }}
      onOpenGlobalSettings={(targetSection?: SettingsSectionId) => {
        gateway.discussionCtrl.openGlobalSettingsSection(targetSection ?? 'appearance');
        nav.handleSelectRailView('settings');
      }}
    />
  );
}

export function SettingsRouteSlot({
  gateway,
  derived,
  nav,
}: WorkspaceRoutesContext): ReactElement {
  return (
    <SettingsView
      client={gateway.client}
      projects={derived.navContext.listedProjects}
      activeWorkspaceId={derived.navContext.effectiveWorkspaceId}
      activeProjectName={derived.navContext.activeProjectName}
      onOpenProjectSettings={() => { nav.handleSelectRailEntry('project_settings'); }}
      quotaUsage={gateway.quotaUsage}
      gatewayHealth={gateway.gatewayHealth}
      gatewayUrl={derived.resolvedGatewayUrl}
      daemonLogs={gateway.settingsCtrl.daemonLogs}
      isLoadingLogs={gateway.settingsCtrl.daemonLogsLoading}
      logsError={gateway.settingsCtrl.daemonLogsError}
      onRefreshLogs={() => { void gateway.settingsCtrl.refreshDaemonLogs(); }}
      onRetryGateway={() => { void gateway.bootstrapGateway(); }}
      broker={gateway.settingsCtrl.broker}
      brokerBusy={gateway.settingsCtrl.brokerBusy}
      brokerError={gateway.settingsCtrl.brokerError}
      onProbeBroker={gateway.settingsCtrl.handleProbeBroker}
      onRecoverBrokerOwner={gateway.settingsCtrl.handleRecoverBrokerOwner}
      onSaveBroker={gateway.settingsCtrl.handleSaveBroker}
      oauthMcpStatus={gateway.settingsCtrl.oauthMcpStatus}
      oauthMcpError={gateway.settingsCtrl.oauthMcpError}
      onRefreshOAuthMcpStatus={() => gateway.settingsCtrl.refreshOAuthMcpStatus()}
      runtimeSettings={gateway.settingsCtrl.runtimeSettingsState.settings}
      runtimeSettingsBusy={gateway.settingsCtrl.runtimeSettingsState.busy}
      runtimeSettingsError={gateway.settingsCtrl.runtimeSettingsState.error}
      onRefreshRuntimeSettings={() => gateway.settingsCtrl.runtimeSettingsState.refresh()}
      onSaveRuntimeSettings={gateway.settingsCtrl.runtimeSettingsState.save}
      onPickDirectory={gateway.settingsCtrl.runtimeSettingsState.pickDirectory}
      cliSettings={gateway.settingsCtrl.cliSettings}
      cliBusy={gateway.settingsCtrl.cliBusy}
      cliError={gateway.settingsCtrl.cliError}
      onRefreshCli={() => { void gateway.settingsCtrl.refreshCliSettings(); }}
      onSaveCliPath={gateway.settingsCtrl.handleSaveCliPath}
      onToggleCliEnabled={gateway.settingsCtrl.handleToggleCliEnabled}
      initialSection={gateway.discussionCtrl.settingsInitialSection}
      sectionNonce={gateway.discussionCtrl.settingsSectionNonce}
      profiles={gateway.settingsCtrl.profiles}
      discussionPersonas={gateway.discussionCtrl.discussionPersonas}
      moderatorSystemPrompts={gateway.discussionCtrl.moderatorPrompts.prompts}
      availableSkills={derived.mergedComposerSkills}
      skillPackages={gateway.settingsCtrl.skillPackages}
      onUpsertDiscussionPersona={gateway.discussionCtrl.handleUpsertDiscussionPersona}
      onDeleteDiscussionPersona={gateway.discussionCtrl.handleDeleteDiscussionPersona}
      onUpsertModeratorSystemPrompt={gateway.discussionCtrl.moderatorPrompts.upsert}
      onDeleteModeratorSystemPrompt={gateway.discussionCtrl.moderatorPrompts.remove}
      onRefreshModeratorSystemPrompts={() => { void gateway.discussionCtrl.moderatorPrompts.refresh(); }}
      onRefreshDiscussionPersonas={() => {
        void gateway.discussionCtrl.refreshDiscussionPersonas();
        void gateway.settingsCtrl.refreshConsoleHub();
      }}
    />
  );
}
