import type { ReactElement } from 'react';
import type { TFunction } from 'i18next';
import type { HeterarchyDesktopBridge } from '../../shared/ipc';
import { EmptyStarterCanvas } from '../components/center/EmptyStarterCanvas';
import { DagStudioRouteSlot, ThreadCanvasSlot } from './AppConversationSlots';
import {
  DiscussionRouteSlot,
  NotificationsRouteSlot,
  OrganizationRouteSlot,
  ProfilesRouteSlot,
  ProjectHomeRouteSlot,
  SkillsRouteSlot,
} from './AppPrimaryViewsSlots';
import { AppProjectGate } from './AppProjectGate';
import {
  DecisionInboxRouteSlot,
  ProjectRunsRouteSlot,
  ProjectSettingsRouteSlot,
  ScheduledRouteSlot,
  SettingsRouteSlot,
} from './AppWorkspaceRouteSlots';
import type { AppDerivedViewState } from './useAppDerivedViewState';
import type { AppNavigationActions } from './useAppNavigationActions';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ChatAndStudioActions } from './useChatAndStudioActions';
import type { ComposerDraftState } from './useComposerDraftState';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import type { ProjectAndScheduleActions } from './useProjectAndScheduleActions';
import type { StableAppHandlers } from './useStableAppHandlers';
import type { ThreadAndDagActions } from './useThreadAndDagActions';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';

export interface AppCenterRouterProps {
  readonly desktopBridge?: HeterarchyDesktopBridge | undefined;
  readonly reduceMotion: boolean;
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly derived: AppDerivedViewState;
  readonly nav: AppNavigationActions;
  readonly threadDag: ThreadAndDagActions;
  readonly chatStudio: ChatAndStudioActions;
  readonly projectSchedule: ProjectAndScheduleActions;
  readonly handlers: StableAppHandlers;
  readonly t: TFunction;
}

function HubAndSettingsRoutes(props: AppCenterRouterProps): ReactElement {
  const { rail, gateway, derived, nav, t } = props;
  const { centerView, dagStudioOpen } = rail;
  const { projectGateActive, unifiedHomeActive } = derived;
  return (
    <>
      {centerView === 'skills' ? <SkillsRouteSlot {...props} /> : null}
      {centerView === 'profiles' ? <ProfilesRouteSlot {...props} /> : null}
      {projectGateActive ? <AppProjectGate {...props} /> : null}
      {nav.projectRun.notice !== null ? (
        <div className="flex items-center justify-between gap-2 bg-[var(--secondary)] px-5 py-2 text-xs" role="status">
          <span>{t(`executions.${nav.projectRun.notice}`)}</span>
          <button type="button" className="font-medium underline" onClick={nav.projectRun.cancel}>
            {t(nav.projectRun.notice === 'opening' ? 'common.cancel' : 'common.done')}
          </button>
        </div>
      ) : null}
      {centerView === 'executions' && gateway.selectedProject !== null ? (
        <ProjectRunsRouteSlot {...props} />
      ) : null}
      {unifiedHomeActive ? <ProjectHomeRouteSlot {...props} /> : null}
      {centerView === 'notifications' && !dagStudioOpen ? (
        <NotificationsRouteSlot {...props} />
      ) : null}
      {centerView === 'inbox' && !dagStudioOpen ? (
        <DecisionInboxRouteSlot {...props} />
      ) : null}
    </>
  );
}

function AdminAndDiscussionRoutes(props: AppCenterRouterProps): ReactElement {
  const { rail, derived } = props;
  const { centerView } = rail;
  const { projectGateActive } = derived;
  return (
    <>
      {centerView === 'organization' && !projectGateActive ? (
        <OrganizationRouteSlot {...props} />
      ) : null}
      <DiscussionRouteSlot {...props} />
      {centerView === 'scheduled' && !projectGateActive ? (
        <ScheduledRouteSlot {...props} />
      ) : null}
      <ProjectSettingsRouteSlot {...props} />
      {centerView === 'settings' ? <SettingsRouteSlot {...props} /> : null}
    </>
  );
}

function ChatCanvasRoutes(props: AppCenterRouterProps): ReactElement {
  const { rail, composer, gateway, derived } = props;
  const { centerView, dagStudioOpen } = rail;
  const { projectGateActive, resolvedActiveThread } = derived;
  const isChatView = centerView === 'empty' || centerView === 'thread';
  const showEmptyStarter =
    !dagStudioOpen &&
    !projectGateActive &&
    (centerView === 'empty' || (centerView === 'thread' && resolvedActiveThread === null));
  const showActiveThread =
    !dagStudioOpen && centerView === 'thread' && resolvedActiveThread !== null;
  return (
    <>
      {dagStudioOpen && isChatView ? <DagStudioRouteSlot {...props} /> : null}
      {showEmptyStarter ? (
        <EmptyStarterCanvas
          activeWorkspaceName={gateway.activeWorkspace?.displayName ?? null}
          onPickStarterPrompt={composer.handlePickStarterPrompt}
        />
      ) : null}
      {showActiveThread ? <ThreadCanvasSlot {...props} /> : null}
    </>
  );
}

export function AppCenterRouter(props: AppCenterRouterProps): ReactElement {
  return (
    <>
      <HubAndSettingsRoutes {...props} />
      <AdminAndDiscussionRoutes {...props} />
      <ChatCanvasRoutes {...props} />
    </>
  );
}
