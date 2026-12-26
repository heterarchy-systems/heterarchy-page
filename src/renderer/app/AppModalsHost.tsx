import type { ReactElement } from 'react';
import type { HeterarchyDesktopBridge } from '../../shared/ipc';
import { WorkspaceRemoval } from '../components/center/WorkspaceRemoval';
import { NotificationToastViewport } from '../components/common/NotificationCenterUi';
import { CommandPalette } from '../components/navigation/CommandPalette';
import { CreateProjectModal } from '../components/sidebar/CreateProjectModal';
import type { AppDerivedViewState } from './useAppDerivedViewState';
import type { AppNavigationActions } from './useAppNavigationActions';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ProjectAndScheduleActions } from './useProjectAndScheduleActions';
import type { StableAppHandlers } from './useStableAppHandlers';

export interface AppModalsHostProps {
  readonly desktopBridge?: HeterarchyDesktopBridge | undefined;
  readonly rail: AppRailAndModalsState;
  readonly derived: AppDerivedViewState;
  readonly nav: AppNavigationActions;
  readonly projectSchedule: ProjectAndScheduleActions;
  readonly handlers: StableAppHandlers;
}

export function AppModalsHost({
  desktopBridge,
  rail,
  derived,
  nav,
  projectSchedule,
  handlers,
}: AppModalsHostProps): ReactElement {
  return (
    <>
      <CreateProjectModal
        open={rail.createProjectOpen}
        isSubmitting={rail.createProjectBusy}
        errorMessage={rail.createProjectError}
        existingProjects={derived.existingProjectSummaries}
        nativePickerAvailable={desktopBridge !== undefined}
        onPickDirectory={handlers.handlePickDirectoryStable}
        onSelectExistingProject={handlers.handleSelectExistingProjectStable}
        onSubmit={handlers.handleSubmitCreateProjectStable}
        onClose={rail.handleCloseCreateProject}
      />
      {rail.removeTarget !== null ? (
        <WorkspaceRemoval
          project={rail.removeTarget}
          onDelete={projectSchedule.removeWorkspace}
          onClose={() => { rail.setRemoveTarget(null); }}
        />
      ) : null}
      <CommandPalette
        open={rail.commandPaletteOpen}
        activeProjectName={derived.navContext.activeProjectName}
        projects={derived.navContext.listedProjects}
        threads={derived.navContext.activeThreads}
        runs={derived.navContext.activeRuns}
        schedules={derived.projectSchedules}
        notifications={derived.notificationsTriage.items}
        onClose={() => { rail.setCommandPaletteOpen(false); }}
        onNavigate={nav.handleSelectRailEntry}
        onSelectProject={nav.handleSelectProject}
        onSelectThread={handlers.handleSelectThreadStable}
        onSelectRun={(runId, wsId) => { nav.projectRun.open(runId, wsId); }}
        onSelectSchedule={(scheduleId) => {
          nav.handleOpenScheduledView();
          rail.setScheduleFocusId(scheduleId);
        }}
        onSelectNotification={(item) => {
          derived.notificationsTriage.selectItem(item);
          nav.handleSelectRailView('notifications');
        }}
      />
      <NotificationToastViewport onSelectSession={handlers.handleSelectDiscussionSessionByIdStable} />
    </>
  );
}
