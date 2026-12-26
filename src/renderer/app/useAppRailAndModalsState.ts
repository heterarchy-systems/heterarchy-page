import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConsoleProjectItem } from '../api/types';
import type { DecisionInboxFocusTarget } from '../components/center/DecisionInboxView';
import type { OrganizationMissionFocus } from '../components/center/missions/useTeamMissions';
import type { ScheduleTeamTarget } from '../components/center/scheduledFormHelpers';
import type { ScopedExtraBlueprintDraft } from '../components/executions/executionsModel';
import type { RailDestination } from '../components/rail/LeftIconRail';
import type { WorkspaceTabId } from '../components/types/uiModels';
import { isRightPaneEligibleView } from './appContracts';

export function useAppRailAndModalsState(params: {
  readonly initialView: RailDestination;
  readonly initiallyOpenWorkspacePane: boolean;
}) {
  const { initialView, initiallyOpenWorkspacePane } = params;
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [chatEnableUiMockups, setChatEnableUiMockups] = useState(false);
  const [centerView, setCenterView] = useState<RailDestination>(initialView);
  const centerViewRef = useRef<RailDestination>(initialView);
  useEffect(() => {
    centerViewRef.current = centerView;
  }, [centerView]);

  const [viewHistory, setViewHistory] = useState<readonly RailDestination[]>([initialView]);
  const [viewHistoryIndex, setViewHistoryIndex] = useState<number>(0);
  const [workspacePaneOpen, setWorkspacePaneOpen] = useState(
    isRightPaneEligibleView(initialView) && initiallyOpenWorkspacePane,
  );
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTabId>('dag');

  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createProjectBusy, setCreateProjectBusy] = useState(false);
  const [createProjectError, setCreateProjectError] = useState<string | null>(null);
  const createProjectInFlightRef = useRef(false);
  const [removeTarget, setRemoveTarget] = useState<ConsoleProjectItem | null>(null);

  const [scheduledViewNonce, setScheduledViewNonce] = useState(0);
  const [scheduleCreateNonce, setScheduleCreateNonce] = useState(0);
  const [pendingScheduleTarget, setPendingScheduleTarget] = useState<ScheduleTeamTarget | null>(null);
  const [scheduleFocusId, setScheduleFocusId] = useState<string | null>(null);
  const [missionFocus, setMissionFocus] = useState<OrganizationMissionFocus | null>(null);
  const boardFocusNonceRef = useRef(0);
  const [inboxFocus, setInboxFocus] = useState<DecisionInboxFocusTarget | null>(null);

  const [selectedExecutionRunId, setSelectedExecutionRunId] = useState<string | null>(null);
  const [selectedBlueprintId, setSelectedBlueprintId] = useState<string | null>(null);
  const [extraBlueprintDrafts, setExtraBlueprintDrafts] = useState<readonly ScopedExtraBlueprintDraft[]>([]);
  const pendingBlueprintPromptRef = useRef<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [dagStudioOpen, setDagStudioOpen] = useState(false);
  const [selectedDiffFilePath, setSelectedDiffFilePath] = useState<string | null>(null);
  const [studioConvergenceNonce, setStudioConvergenceNonce] = useState(0);

  const consumeMissionFocus = useCallback((): void => {
    setMissionFocus(null);
  }, []);
  const setCenterViewRefValue = useCallback((view: RailDestination): void => {
    centerViewRef.current = view;
  }, []);
  const setPendingBlueprintPrompt = useCallback((text: string): void => {
    pendingBlueprintPromptRef.current = text;
  }, []);
  const consumePendingBlueprintPrompt = useCallback((): string | null => {
    const seeded = pendingBlueprintPromptRef.current;
    if (seeded === null) return null;
    pendingBlueprintPromptRef.current = null;
    return seeded;
  }, []);
  const handleToggleSidebar = useCallback((): void => {
    setSidebarOpen((prev) => !prev);
  }, []);
  const handleToggleCommandPalette = useCallback((): void => {
    setCommandPaletteOpen((prev) => !prev);
  }, []);
  const handleOpenCreateProject = useCallback((): void => {
    setCreateProjectError(null);
    setCreateProjectOpen(true);
  }, []);
  const handleCloseCreateProject = useCallback((): void => {
    setCreateProjectError(null);
    setCreateProjectOpen(false);
  }, []);
  const handleCloseWorkspacePaneStable = useCallback((): void => {
    setWorkspacePaneOpen(false);
  }, []);
  const handleSelectDiffFileStable = useCallback((path: string): void => {
    setSelectedDiffFilePath(path);
  }, []);
  const handleToggleHeaderWorkspacePane = useCallback((): void => {
    if (centerViewRef.current === 'discussion') return;
    setWorkspacePaneOpen((prev) => !prev);
  }, []);

  return {
    sidebarOpen, setSidebarOpen,
    chatEnableUiMockups, setChatEnableUiMockups,
    centerView, setCenterView, centerViewRef, setCenterViewRefValue,
    viewHistory, setViewHistory, viewHistoryIndex, setViewHistoryIndex,
    workspacePaneOpen, setWorkspacePaneOpen, workspaceTab, setWorkspaceTab,
    createProjectOpen, setCreateProjectOpen, createProjectBusy, setCreateProjectBusy,
    createProjectError, setCreateProjectError, createProjectInFlightRef,
    removeTarget, setRemoveTarget,
    scheduledViewNonce, setScheduledViewNonce, scheduleCreateNonce, setScheduleCreateNonce,
    pendingScheduleTarget, setPendingScheduleTarget, scheduleFocusId, setScheduleFocusId,
    missionFocus, setMissionFocus, consumeMissionFocus, boardFocusNonceRef,
    inboxFocus, setInboxFocus,
    selectedExecutionRunId, setSelectedExecutionRunId,
    selectedBlueprintId, setSelectedBlueprintId,
    extraBlueprintDrafts, setExtraBlueprintDrafts,
    pendingBlueprintPromptRef, setPendingBlueprintPrompt, consumePendingBlueprintPrompt,
    commandPaletteOpen, setCommandPaletteOpen,
    dagStudioOpen, setDagStudioOpen,
    selectedDiffFilePath, setSelectedDiffFilePath,
    studioConvergenceNonce, setStudioConvergenceNonce,
    handleToggleSidebar, handleToggleCommandPalette,
    handleOpenCreateProject, handleCloseCreateProject,
    handleCloseWorkspacePaneStable, handleSelectDiffFileStable,
    handleToggleHeaderWorkspacePane,
  };
}

export type AppRailAndModalsState = ReturnType<typeof useAppRailAndModalsState>;
