import type { ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { ThreadHeader } from '../components/center/ThreadHeader';
import { GatewayBanner } from '../components/common/GatewayBanner';
import { LeftIconRail } from '../components/rail/LeftIconRail';
import { ProjectSidebar } from '../components/sidebar/ProjectSidebar';
import { ProjectSwitcher } from '../components/sidebar/ProjectSwitcher';
import { resolveSidebarChrome } from './navigationLayout';
import type { AppDerivedViewState } from './useAppDerivedViewState';
import type { AppNavigationActions } from './useAppNavigationActions';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ComposerDraftState } from './useComposerDraftState';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import type { StableAppHandlers } from './useStableAppHandlers';
import type { ThreadAndDagActions } from './useThreadAndDagActions';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';

export interface AppShellChromeProps {
  readonly rail: AppRailAndModalsState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly derived: AppDerivedViewState;
  readonly nav: AppNavigationActions;
  readonly handlers: StableAppHandlers;
}

export function AppLeftRailAndSidebar({
  rail,
  domain,
  gateway,
  derived,
  nav,
  handlers,
}: AppShellChromeProps): ReactElement {
  const sidebarChrome = resolveSidebarChrome(
    rail.centerView,
    rail.sidebarOpen,
    rail.handleToggleSidebar,
  );
  return (
    <>
      <LeftIconRail
        activeView={rail.centerView}
        projectName={derived.navContext.activeProjectName}
        sidebarOpen={sidebarChrome.sidebarOpen}
        gatewayHealth={gateway.gatewayHealth}
        gatewayUrl={derived.resolvedGatewayUrl}
        quotaUsage={gateway.quotaUsage}
        inboxBadge={gateway.ownerDecisionInbox.badgeState}
        notificationUnreadCount={derived.notificationsTriage.unreadCount}
        onToggleSidebar={sidebarChrome.onToggleSidebar}
        onSelectView={nav.handleSelectRailEntry}
        onOpenHealthPanel={handlers.handleOpenHealthPanel}
      />
      <ProjectSidebar
        open={sidebarChrome.sidebarOpen}
        sidebarMode={sidebarChrome.effectiveSidebarMode}
        switcher={
          <ProjectSwitcher
            projects={gateway.projectSelection.projects}
            selectedProjectId={gateway.selectedProjectId}
            vanished={gateway.projectSelection.vanished}
            readFailed={gateway.projectSelection.readFailed}
            inboxState={gateway.ownerDecisionInbox.switcherState}
            onSelectProject={nav.handleSelectProject}
            onOpenStartScreen={nav.openWorkspaceGate}
          />
        }
        projects={derived.selectedProjectView === null ? [] : [derived.selectedProjectView]}
        activeThreadId={domain.activeThreadId}
        recentThreads={derived.outsideThreads}
        workspaceRuns={derived.navContext.activeRuns}
        selectedRunId={rail.selectedExecutionRunId}
        dagDirectory={derived.dagDirectory}
        blueprintDrafts={derived.workspaceBlueprintDrafts}
        selectedBlueprintId={rail.selectedBlueprintId}
        workspaceSchedules={derived.projectSchedules}
        selectedScheduleId={rail.scheduleFocusId}
        notificationsPanel={derived.notificationsTriage.panelProps}
        organizationPanel={{
          organizations: gateway.nativeOrganizations.organizations,
          profiles: gateway.settingsCtrl.profiles,
          selectedOrganizationId: gateway.nativeOrganizations.selectedOrganizationId,
          onSelectOrganization: gateway.nativeOrganizations.selectOrganization,
          onNewOrganization: gateway.nativeOrganizations.startCreatingOrganization,
          onDeleteOrganization: gateway.nativeOrganizations.deleteOrganization,
          onOrganizationsRemoved: gateway.nativeOrganizations.handleOrganizationsRemoved,
          onOrganizationStopped: () => {
            void gateway.nativeOrganizations.refresh();
            void gateway.settingsCtrl.refreshConsoleHub();
          },
        }}
        onRunsDeleted={(dagRunIds) => {
          const removed = new Set(dagRunIds);
          domain.setRawWorkspaceDagRuns((prev) => ({
            ...prev,
            runs: prev.runs.filter((run) => !removed.has(run.dagRunId)),
          }));
          domain.setDagRunHistory((prev) => prev.filter((run) => !removed.has(run.dagRunId)));
          domain.setDagRun((curr) => (curr !== null && removed.has(curr.dagRunId) ? null : curr));
        }}
        gatewayHealth={gateway.gatewayHealth}
        gatewayUrl={derived.resolvedGatewayUrl}
        canNavigateBack={rail.viewHistoryIndex > 0}
        canNavigateForward={rail.viewHistoryIndex < rail.viewHistory.length - 1}
        onNavigateBack={handlers.handleNavigateBackStable}
        onNavigateForward={handlers.handleNavigateForwardStable}
        onNewChat={handlers.handleNewChatStable}
        onNewDiscussion={nav.handleStartNewDiscussion}
        onNewDagRun={nav.handleStartNewDagComposer}
        onNewSchedule={nav.handleStartNewSchedule}
        onSelectThread={handlers.handleSelectThreadStable}
        onSelectRun={(run) => {
          rail.setSelectedBlueprintId(null);
          rail.setSelectedExecutionRunId(run.dagRunId);
        }}
        onSelectBlueprint={(draft) => {
          rail.setSelectedBlueprintId(draft.id);
          nav.handleSelectRailView('executions');
        }}
        onSelectSchedule={(scheduleId) => { rail.setScheduleFocusId(scheduleId); }}
        onToggleFavoriteThread={handlers.handleToggleFavoriteThreadStable}
        onRenameThread={handlers.handleRenameThreadStable}
        onDeleteThread={handlers.handleDeleteThreadStable}
      />
    </>
  );
}

export function AppHeaderAndBanner({
  rail,
  composer,
  gateway,
  derived,
  threadDag,
  t,
}: {
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly derived: AppDerivedViewState;
  readonly threadDag: ThreadAndDagActions;
  readonly t: TFunction;
}): ReactElement {
  const sidebarChrome = resolveSidebarChrome(
    rail.centerView,
    rail.sidebarOpen,
    rail.handleToggleSidebar,
  );
  return (
    <>
      <ThreadHeader
        title={
          rail.dagStudioOpen
            ? t('header.dagStudioTitle', { title: derived.headerTitle })
            : derived.headerTitle
        }
        sidebarOpen={sidebarChrome.sidebarOpen}
        workspacePaneOpen={derived.discussionChrome.workspacePaneOpen}
        dagStudioOpen={rail.dagStudioOpen}
        workspaceToggleLabel={derived.discussionChrome.workspaceToggleLabel}
        workspaceBadgeCount={derived.discussionChrome.workspaceBadgeCount}
        onToggleSidebar={sidebarChrome.onToggleSidebar}
        onOpenCommandPalette={rail.handleToggleCommandPalette}
        onToggleDagStudio={
          derived.headerStudioToggles.showDagToggle
            ? () => {
                const nextOpen = !rail.dagStudioOpen;
                rail.setDagStudioOpen(nextOpen);
                if (nextOpen) {
                  composer.setExecutionMode('dag');
                  rail.setWorkspacePaneOpen(false);
                  threadDag.refreshActiveWorkspaceForgeDag();
                }
              }
            : undefined
        }
        onToggleWorkspacePane={
          derived.discussionChrome.hideWorkspaceToggle
            ? undefined
            : rail.handleToggleHeaderWorkspacePane
        }
      />
      <GatewayBanner
        gatewayUrl={derived.resolvedGatewayUrl}
        gatewayOfflineMessage={gateway.gatewayOfflineMessage}
        isRetryingGateway={gateway.isRetryingGateway}
        onRetryGateway={() => { void gateway.bootstrapGateway(); }}
        resyncBanner={derived.resyncBanner}
        isResyncing={gateway.realtimeState.status === 'connecting'}
        onTriggerResync={() => { void gateway.realtimeStore.triggerCanonicalResync(); }}
        modelCatalogBanner={gateway.modelCatalogSync.banner}
      />
    </>
  );
}
