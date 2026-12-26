import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { HeterarchyDesktopBridge } from '../../shared/ipc';
import { dispatchSituationBoardDrillDown } from '../components/board/situationBoardNavigation';
import type { ComposerSubmitMeta } from '../components/center/composerDocumentAttachments';
import type {
  DiscussionPlannedExecutionPayload,
  DiscussionSessionSnapshot,
} from '../components/center/DiscussionRoom';
import type { ConsoleMediaUploader } from '../components/common/imageAttachments';
import type { ThreadSummary } from '../components/types/uiModels';
import { dispatchNotificationDeepLink } from './notificationNavigation';
import type { AppDerivedViewState } from './useAppDerivedViewState';
import type { AppNavigationActions } from './useAppNavigationActions';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ChatAndStudioActions } from './useChatAndStudioActions';
import type { ComposerDraftState } from './useComposerDraftState';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import { useGlobalNavigationShortcuts } from './useGlobalNavigationShortcuts';
import type { ProjectAndScheduleActions } from './useProjectAndScheduleActions';
import type { ThreadAndDagActions } from './useThreadAndDagActions';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';

export interface StableAppHandlersInput {
  readonly desktopBridge?: HeterarchyDesktopBridge | undefined;
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly derived: AppDerivedViewState;
  readonly nav: AppNavigationActions;
  readonly threadDag: ThreadAndDagActions;
  readonly chatStudio: ChatAndStudioActions;
  readonly projectSchedule: ProjectAndScheduleActions;
}

function buildHandlersSnapshot(input: StableAppHandlersInput) {
  const { rail, gateway, nav, threadDag, chatStudio, projectSchedule } = input;
  return {
    onNavigateBack: nav.handleNavigateBack,
    onNavigateForward: nav.handleNavigateForward,
    onNewChat: nav.handleNewProjectChat,
    onSelectThread: threadDag.handleSelectThread,
    onToggleFavoriteThread: threadDag.handleToggleFavoriteThread,
    onRenameThread: threadDag.handleRenameThread,
    onDeleteThread: threadDag.handleDeleteThread,
    onSubmitPrompt: chatStudio.handleSubmitPrompt,
    onRunSlashAction: threadDag.handleRunSlashAction,
    onCreateProject: projectSchedule.handleCreateProject,
    onDiscussionSessionChange: gateway.discussionCtrl.handleDiscussionSessionChange,
    onSelectDiscussionSessionById: projectSchedule.handleSelectDiscussionSessionById,
    onCreateDiscussionCompaction: gateway.discussionCtrl.handleCreateDiscussionCompaction,
    onOpenPersonaSettings: gateway.discussionCtrl.handleOpenPersonaSettings,
    onLaunchPlannedExecution: chatStudio.handleLaunchPlannedExecution,
    onSelectProject: nav.handleSelectProject,
    onRefreshDiscussionAvailability: (): void => {
      gateway.quotaUsage.refresh(true);
      void gateway.settingsCtrl.refreshCliSettings();
    },
    onOpenHealthPanel: (): void => {
      gateway.discussionCtrl.openGlobalSettingsSection('system');
      rail.setCenterView('settings');
      rail.setWorkspacePaneOpen(false);
      void gateway.bootstrapGateway();
    },
  };
}

function useNavigationAndThreadCallbacks(
  input: StableAppHandlersInput,
  stableHandlersRef: { readonly current: ReturnType<typeof buildHandlersSnapshot> },
) {
  const { gateway } = input;
  const handleOpenHealthPanel = useCallback((): void => {
    stableHandlersRef.current.onOpenHealthPanel();
  }, [stableHandlersRef]);
  const handleNavigateBackStable = useCallback((): void => {
    stableHandlersRef.current.onNavigateBack();
  }, [stableHandlersRef]);
  const handleNavigateForwardStable = useCallback((): void => {
    stableHandlersRef.current.onNavigateForward();
  }, [stableHandlersRef]);
  const handleNewChatStable = useCallback((): void => {
    stableHandlersRef.current.onNewChat();
  }, [stableHandlersRef]);
  const handleSelectThreadStable = useCallback((thread: ThreadSummary): void => {
    stableHandlersRef.current.onSelectThread(thread);
  }, [stableHandlersRef]);
  const handleToggleFavoriteThreadStable = useCallback((thread: ThreadSummary): void => {
    stableHandlersRef.current.onToggleFavoriteThread(thread);
  }, [stableHandlersRef]);
  const handleRenameThreadStable = useCallback((thread: ThreadSummary, newTitle: string): void => {
    stableHandlersRef.current.onRenameThread(thread, newTitle);
  }, [stableHandlersRef]);
  const handleDeleteThreadStable = useCallback((thread: ThreadSummary): void => {
    stableHandlersRef.current.onDeleteThread(thread);
  }, [stableHandlersRef]);
  const handleSubmitPromptStable = useCallback(
    async (draft: string, meta?: ComposerSubmitMeta): Promise<void> => {
      await stableHandlersRef.current.onSubmitPrompt(draft, meta);
    },
    [stableHandlersRef],
  );
  const handleUploadConsoleMediaStable = useMemo<ConsoleMediaUploader>(
    () => (images, signal) => gateway.client.uploadConsoleMedia(images, signal),
    [gateway.client],
  );
  const handleRunSlashActionStable = useCallback((actionId: string): void => {
    stableHandlersRef.current.onRunSlashAction(actionId);
  }, [stableHandlersRef]);

  return {
    handleOpenHealthPanel, handleNavigateBackStable, handleNavigateForwardStable,
    handleNewChatStable, handleSelectThreadStable, handleToggleFavoriteThreadStable,
    handleRenameThreadStable, handleDeleteThreadStable, handleSubmitPromptStable,
    handleUploadConsoleMediaStable, handleRunSlashActionStable,
  };
}

function useDiscussionAndProjectCallbacks(
  input: StableAppHandlersInput,
  stableHandlersRef: { readonly current: ReturnType<typeof buildHandlersSnapshot> },
) {
  const { desktopBridge, rail, domain, gateway } = input;
  const handleDiscussionSessionChangeStable = useCallback(
    (snapshot: DiscussionSessionSnapshot): void => {
      stableHandlersRef.current.onDiscussionSessionChange(snapshot);
    },
    [stableHandlersRef],
  );
  const handleOpenPersonaSettingsStable = useCallback((): void => {
    stableHandlersRef.current.onOpenPersonaSettings();
  }, [stableHandlersRef]);
  const handleLaunchPlannedExecutionStable = useCallback(
    async (payload: DiscussionPlannedExecutionPayload): Promise<void> => {
      await stableHandlersRef.current.onLaunchPlannedExecution(payload);
    },
    [stableHandlersRef],
  );
  const handleRefreshDiscussionAvailability = useCallback((): void => {
    stableHandlersRef.current.onRefreshDiscussionAvailability();
  }, [stableHandlersRef]);
  const handleSelectProfileStable = useCallback(
    (pid: string): void => { gateway.settingsCtrl.setSelectedProfileId(pid); },
    [gateway.settingsCtrl],
  );
  const { clearSelectedDiscussionId, openDiscussionCitationPreview } = gateway.discussionCtrl;
  const { setActiveThreadId } = domain;
  const handleClearActiveDiscussionSessionStable = useCallback((): void => {
    clearSelectedDiscussionId();
    setActiveThreadId(null);
  }, [clearSelectedDiscussionId, setActiveThreadId]);
  const handleSelectDiscussionSessionByIdStable = useCallback(
    (sessionId: string, targetTurnSeq?: number): void => {
      stableHandlersRef.current.onSelectDiscussionSessionById(sessionId, targetTurnSeq);
    },
    [stableHandlersRef],
  );
  const handleCreateDiscussionCompactionStable = useCallback(
    async (sessionId: string, focusNote?: string | null): Promise<void> => {
      await stableHandlersRef.current.onCreateDiscussionCompaction(sessionId, focusNote);
    },
    [stableHandlersRef],
  );
  const handleOpenDiscussionSourcesSidebarStable = useCallback((): void => {
    gateway.discussionCtrl.setDiscussionPaneTabRequest((prev) => ({
      tab: 'artifacts',
      nonce: (prev?.nonce ?? 0) + 1,
    }));
  }, [gateway.discussionCtrl]);
  const handlePickDirectoryStable = useCallback(async (): Promise<string | null> => {
    if (desktopBridge === undefined) return null;
    return desktopBridge.pickDirectory();
  }, [desktopBridge]);
  const { setCreateProjectError } = rail;
  const handleSelectExistingProjectStable = useCallback(
    (projectId: string): void => {
      setCreateProjectError(null);
      stableHandlersRef.current.onSelectProject(projectId);
    },
    [setCreateProjectError, stableHandlersRef],
  );
  const handleSubmitCreateProjectStable = useCallback(
    async (payload: { readonly displayName: string; readonly hostPath: string }): Promise<void> => {
      await stableHandlersRef.current.onCreateProject(payload);
    },
    [stableHandlersRef],
  );

  return {
    handleDiscussionSessionChangeStable, handleOpenPersonaSettingsStable,
    handleLaunchPlannedExecutionStable, handleRefreshDiscussionAvailability,
    handleSelectProfileStable, handleClearActiveDiscussionSessionStable,
    handleSelectDiscussionSessionByIdStable, handleCreateDiscussionCompactionStable,
    handleOpenDiscussionCitationPreviewStable: openDiscussionCitationPreview,
    handleOpenDiscussionSourcesSidebarStable, handlePickDirectoryStable,
    handleSelectExistingProjectStable, handleSubmitCreateProjectStable,
  };
}

function useCoreStableCallbacks(
  input: StableAppHandlersInput,
  stableHandlersRef: { readonly current: ReturnType<typeof buildHandlersSnapshot> },
) {
  return {
    ...useNavigationAndThreadCallbacks(input, stableHandlersRef),
    ...useDiscussionAndProjectCallbacks(input, stableHandlersRef),
  };
}

export function useStableAppHandlers(input: StableAppHandlersInput) {
  const { rail, composer, gateway, derived, nav } = input;
  const stableHandlersRef = useRef(buildHandlersSnapshot(input));
  useEffect(() => {
    stableHandlersRef.current = buildHandlersSnapshot(input);
  });

  useGlobalNavigationShortcuts({
    activeView: rail.centerView,
    hasSelectedProject: gateway.selectedProject !== null,
    onToggleCommandPalette: rail.handleToggleCommandPalette,
    onToggleSidebar: rail.handleToggleSidebar,
    onNavigate: nav.handleSelectRailEntry,
  });

  const { consumePendingBlueprintPrompt, centerView } = rail;
  const { composerBridgeRef } = composer;
  useEffect(() => {
    if (centerView !== 'empty' && centerView !== 'thread') return;
    const seeded = consumePendingBlueprintPrompt();
    if (seeded !== null) composerBridgeRef.current?.setText(seeded);
  }, [centerView, consumePendingBlueprintPrompt, composerBridgeRef]);

  const callbacks = useCoreStableCallbacks(input, stableHandlersRef);
  const { handleSelectDiscussionSessionByIdStable } = callbacks;

  const handleOpenNotificationSource = (
    item: (typeof derived.notificationsTriage.items)[number],
  ): void => {
    derived.notificationsTriage.selectItem(item);
    dispatchNotificationDeepLink(item, {
      projects: derived.navContext.listedProjects,
      selectedProjectId: gateway.selectedProjectId,
      fallbackWorkspaceId: derived.navContext.effectiveWorkspaceId,
      onSelectProject: nav.handleSelectProject,
      onOpenDagRun: nav.projectRun.open,
      onOpenDiscussionOrSession: handleSelectDiscussionSessionByIdStable,
      onOpenSchedule: (scheduleId) => {
        nav.handleOpenScheduledView();
        rail.setScheduleFocusId(scheduleId);
      },
      onOpenInbox: () => { nav.handleSelectRailView('inbox'); },
      onOpenHome: () => { nav.handleSelectRailView('home'); },
    });
  };

  const handleSituationDrillDown = (
    drillDown: Parameters<typeof dispatchSituationBoardDrillDown>[0],
  ): void => {
    if (gateway.selectedProject === null) return;
    dispatchSituationBoardDrillDown(drillDown, {
      projectId: gateway.selectedProject.projectId,
      onOpenDagRun: nav.projectRun.open,
      onOpenDecisionInbox: (organizationId, decisionId) => {
        nav.handleSelectRailView('inbox');
        rail.setInboxFocus({ organizationId, decisionId, nonce: ++rail.boardFocusNonceRef.current });
        void gateway.ownerDecisionInbox.refresh('replace');
      },
      onOpenGovernance: gateway.ownerDecisionInbox.openGovernanceFocus,
      onOpenMission: (target) => {
        const nonce = ++rail.boardFocusNonceRef.current;
        rail.setMissionFocus({
          organizationId: target.organizationId,
          teamId: target.teamId,
          missionId: target.missionId,
          nonce,
        });
        nav.handleSelectRailView('organization');
      },
      onOpenDiscussion: (sessionId) => { handleSelectDiscussionSessionByIdStable(sessionId); },
      onOpenSchedule: (scheduleId) => {
        nav.handleOpenScheduledView();
        rail.setScheduleFocusId(scheduleId);
      },
    });
  };

  return {
    ...callbacks,
    handleOpenNotificationSource,
    handleSituationDrillDown,
  };
}

export type StableAppHandlers = ReturnType<typeof useStableAppHandlers>;
