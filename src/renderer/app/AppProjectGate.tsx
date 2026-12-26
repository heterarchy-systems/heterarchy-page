import type { ReactElement } from 'react';
import type { TFunction } from 'i18next';
import type { HeterarchyDesktopBridge } from '../../shared/ipc';
import { ProjectGateView } from '../components/center/ProjectGateView';
import type { AppDerivedViewState } from './useAppDerivedViewState';
import type { AppNavigationActions } from './useAppNavigationActions';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import type { ProjectAndScheduleActions } from './useProjectAndScheduleActions';

export interface AppProjectGateProps {
  readonly desktopBridge?: HeterarchyDesktopBridge | undefined;
  readonly rail: AppRailAndModalsState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly derived: AppDerivedViewState;
  readonly nav: AppNavigationActions;
  readonly projectSchedule: ProjectAndScheduleActions;
  readonly t: TFunction;
}

export function AppProjectGate({
  desktopBridge,
  rail,
  gateway,
  derived,
  nav,
  projectSchedule,
  t,
}: AppProjectGateProps): ReactElement {
  return (
    <ProjectGateView
      projects={gateway.projectSelection.projects}
      recentId={gateway.projectSelection.recentId}
      vanished={gateway.projectSelection.vanished}
      readFailed={gateway.projectSelection.readFailed}
      busy={rail.createProjectBusy || gateway.isRetryingGateway}
      error={rail.createProjectError}
      inboxBadge={gateway.ownerDecisionInbox.badgeState}
      notificationUnreadCount={derived.notificationsTriage.unreadCount}
      gatewayHealth={gateway.gatewayHealth}
      gatewayUrl={derived.resolvedGatewayUrl}
      onBrowseOffline={rail.handleOpenCreateProject}
      onOpen={nav.handleSelectProject}
      onSettings={() => { nav.handleSelectRailView('settings'); }}
      onInbox={() => { nav.handleSelectRailView('inbox'); }}
      onNotifications={() => { nav.handleSelectRailView('notifications'); }}
      onDelete={rail.setRemoveTarget}
      onPickWorkspace={() => {
        rail.setCreateProjectError(null);
        if (desktopBridge === undefined) {
          rail.handleOpenCreateProject();
          return;
        }
        void desktopBridge.pickDirectory().then(projectSchedule.handleRegisterFolder, () => {
          rail.setCreateProjectError(t('projects.create.pickerFailed'));
        });
      }}
      onDropFolder={
        desktopBridge === undefined
          ? null
          : (file) => {
              const path = desktopBridge.pathForDroppedFile(file);
              if (path) void projectSchedule.handleRegisterFolder(path);
              else rail.setCreateProjectError(t('projects.create.pickerFailed'));
            }
      }
      onRetry={() => { void gateway.bootstrapGateway(); }}
    />
  );
}
