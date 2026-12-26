import type { ReactElement } from 'react';
import { useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { currentLocale } from './i18n';
import { SkipInitialFetchContext } from './config/bootstrapPolicy';
import type { HeterarchyDesktopBridge } from '../shared/ipc';
import type { GatewayClient } from './api/gatewayClient';
import type { ConsoleProjectItem } from './api/types';
import type { RailDestination } from './components/rail/LeftIconRail';
import type {
  ActiveThreadView,
  CodeDiffFileView,
  DagRunView,
  DagStateView,
  WorkspaceSkillView,
} from './components/types/uiModels';
import type { RealtimeSyncStore } from './stores/realtimeSyncStore';
import type { StreamBufferStore } from './stores/streamBufferStore';
import { AppCenterRouter } from './app/AppCenterRouter';
import { ComposerSlot } from './app/AppConversationSlots';
import { AppModalsHost } from './app/AppModalsHost';
import { AppProjectGate } from './app/AppProjectGate';
import { AppRightPaneSlot } from './app/AppRightPaneSlot';
import { AppHeaderAndBanner, AppLeftRailAndSidebar } from './app/AppShellChrome';
import { useAppDerivedViewState } from './app/useAppDerivedViewState';
import { useAppNavigationActions } from './app/useAppNavigationActions';
import { useAppRailAndModalsState } from './app/useAppRailAndModalsState';
import { useChatAndStudioActions } from './app/useChatAndStudioActions';
import { useComposerDraftState } from './app/useComposerDraftState';
import { useGatewayBootstrapAndWorkspace } from './app/useGatewayBootstrapAndWorkspace';
import { useProjectAndScheduleActions } from './app/useProjectAndScheduleActions';
import { useStableAppHandlers } from './app/useStableAppHandlers';
import { useThreadAndDagActions } from './app/useThreadAndDagActions';
import { useWorkspaceDomainState } from './app/useWorkspaceDomainState';

export { projectOrchestrationWaveToDagState } from './components/center/waveDagProjection';

export interface AppProps {
  readonly client?: GatewayClient | undefined;
  readonly streamStore?: StreamBufferStore | undefined;
  readonly realtimeStore?: RealtimeSyncStore | undefined;
  readonly desktopBridge?: HeterarchyDesktopBridge | undefined;
  readonly initialCenterView?: RailDestination | undefined;
  readonly initialThread?: ActiveThreadView | undefined;
  readonly initialDagState?: DagStateView | undefined;
  readonly initialDagRun?: DagRunView | undefined;
  readonly initialDiffFiles?: readonly CodeDiffFileView[] | undefined;
  readonly initialSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skipInitialFetch?: boolean | undefined;
  /** The selected gateway project when `skipInitialFetch` keeps the project list from loading. */
  readonly initialProject?: ConsoleProjectItem | undefined;
}

function AppShell(props: AppProps): ReactElement {
  const { t } = useTranslation();
  const desktopBridge = props.desktopBridge ?? window.heterarchyDesktop;
  const reduceMotion = useReducedMotion() === true;
  const initialView: RailDestination =
    props.initialCenterView ?? (props.initialProject !== undefined ? 'home' : 'workspaces');
  const rail = useAppRailAndModalsState({
    initialView,
    initiallyOpenWorkspacePane:
      props.initialDagState?.kind === 'found' || props.initialDagRun !== undefined,
  });
  const composer = useComposerDraftState();
  const domain = useWorkspaceDomainState(props);
  const gateway = useGatewayBootstrapAndWorkspace(
    {
      injectedClient: props.client,
      streamStore: props.streamStore,
      realtimeStore: props.realtimeStore,
      desktopBridge,
      initialSkills: props.initialSkills,
      initialProject: props.initialProject,
      initialProjectSelected: initialView !== 'workspaces',
      uiLocale: currentLocale(),
      t,
    },
    rail,
    domain,
  );
  const derived = useAppDerivedViewState({
    initialThread: props.initialThread,
    rail, composer, domain, gateway, t,
  });
  const nav = useAppNavigationActions({
    rail, composer, domain, gateway,
  });
  const threadDag = useThreadAndDagActions({ rail, composer, domain, gateway, derived });
  const chatStudio = useChatAndStudioActions({ rail, composer, domain, gateway, derived, threadDag, t });
  const projectSchedule = useProjectAndScheduleActions({
    rail, composer, domain, gateway, derived, nav, threadDag, chatStudio, t,
  });
  const handlers = useStableAppHandlers({
    desktopBridge, rail, composer, domain, gateway, derived, nav, threadDag, chatStudio, projectSchedule,
  });
  const isStart = rail.centerView === 'workspaces';
  const showComposer =
    !rail.dagStudioOpen &&
    gateway.selectedProject !== null &&
    (rail.centerView === 'empty' || rail.centerView === 'thread' || rail.centerView === 'home');
  const routerProps = {
    desktopBridge, reduceMotion,
    rail, composer, domain, gateway, derived, nav, threadDag, chatStudio, projectSchedule, handlers, t,
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[var(--background)] text-[var(--foreground)]">
      {isStart ? (
        <AppProjectGate
          desktopBridge={desktopBridge} rail={rail} gateway={gateway}
          derived={derived} nav={nav} projectSchedule={projectSchedule} t={t}
        />
      ) : (
        <AppLeftRailAndSidebar
          rail={rail} domain={domain} gateway={gateway}
          derived={derived} nav={nav} handlers={handlers}
        />
      )}
      <main className={isStart ? 'hidden' : 'flex-1 min-w-0 flex flex-col justify-between bg-[var(--background)]'}>
        <div className="flex-1 flex flex-col min-h-0">
          {!isStart ? (
            <AppHeaderAndBanner
              rail={rail} composer={composer} gateway={gateway}
              derived={derived} threadDag={threadDag} t={t}
            />
          ) : null}
          <AppCenterRouter {...routerProps} />
        </div>
        {showComposer ? <ComposerSlot {...routerProps} /> : null}
      </main>
      <AppRightPaneSlot
        rail={rail} composer={composer} domain={domain} gateway={gateway}
        derived={derived} threadDag={threadDag} chatStudio={chatStudio}
      />
      <AppModalsHost
        desktopBridge={desktopBridge} rail={rail} derived={derived}
        nav={nav} projectSchedule={projectSchedule} handlers={handlers}
      />
    </div>
  );
}

export default function App(props: AppProps = {}): ReactElement {
  return (
    <SkipInitialFetchContext.Provider value={props.skipInitialFetch === true}>
      <AppShell {...props} />
    </SkipInitialFetchContext.Provider>
  );
}
