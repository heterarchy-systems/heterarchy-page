import type { ReactElement } from 'react';
import { RightWorkspacePane } from '../components/workspace/RightWorkspacePane';
import type { AppDerivedViewState } from './useAppDerivedViewState';
import type { AppRailAndModalsState } from './useAppRailAndModalsState';
import type { ChatAndStudioActions } from './useChatAndStudioActions';
import type { ComposerDraftState } from './useComposerDraftState';
import type { GatewayBootstrapAndWorkspace } from './useGatewayBootstrapAndWorkspace';
import type { ThreadAndDagActions } from './useThreadAndDagActions';
import type { WorkspaceDomainState } from './useWorkspaceDomainState';

export interface AppRightPaneSlotProps {
  readonly rail: AppRailAndModalsState;
  readonly composer: ComposerDraftState;
  readonly domain: WorkspaceDomainState;
  readonly gateway: GatewayBootstrapAndWorkspace;
  readonly derived: AppDerivedViewState;
  readonly threadDag: ThreadAndDagActions;
  readonly chatStudio: ChatAndStudioActions;
}

export function AppRightPaneSlot({
  rail,
  composer,
  domain,
  gateway,
  derived,
  threadDag,
  chatStudio,
}: AppRightPaneSlotProps): ReactElement {
  return (
    <RightWorkspacePane
      open={rail.workspacePaneOpen}
      activeTab={rail.workspaceTab}
      dagState={derived.effectiveDagState}
      dagHistory={derived.effectiveDagHistory}
      activeDagRunId={derived.effectiveActiveDagRunId}
      selectedNodeId={domain.selectedNodeId}
      dagRun={domain.dagRun}
      diffFiles={domain.diffFiles}
      selectedDiffFilePath={rail.selectedDiffFilePath}
      branchLabel={composer.worktreeIsolated ? 'worktree/isolated' : 'main'}
      mutationsLocked={gateway.realtimeState.mutationsLocked}
      isConverging={domain.isConverging}
      isSettling={domain.isSettling}
      gateError={domain.gateError}
      footerMeta={derived.rightPaneFooterMeta}
      onClose={rail.handleCloseWorkspacePaneStable}
      onSelectTab={rail.setWorkspaceTab}
      onSelectDagNode={threadDag.handleSelectDagNode}
      onOpenDagRun={threadDag.handleOpenDagStudioForGoal}
      onToggleFavoriteDagRun={threadDag.handleToggleFavoriteDagRun}
      onRenameDagRun={threadDag.handleRenameDagRun}
      onDeleteDagRun={threadDag.handleDeleteDagRun}
      onSelectDiffFile={rail.handleSelectDiffFileStable}
      onConvergeCandidate={chatStudio.handleConvergeCandidate}
      onForgeSettle={chatStudio.handleForgeSettle}
    />
  );
}
