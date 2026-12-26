import type { ReactElement } from 'react';
import { motion } from 'motion/react';
import { resolveRunApprovalMode, saveRunApprovalMode } from '../api/approvalModeStorage';
import { ActiveThreadStream } from '../components/center/ActiveThreadStream';
import { DagStudioCanvasView } from '../components/center/DagStudioCanvasView';
import {
  extractDagStateNodes,
  toggleDagNodeSubagentsInSlots,
} from '../components/center/dagNodeSubagentSlots';
import { IsolatedFloatingComposer } from '../components/center/IsolatedFloatingComposer';
import { useSkipInitialFetch } from '../config/bootstrapPolicy';
import { getReadyProjects, stripDagRunPrefix } from './appStateHelpers';
import { abortEscalatedDagRun, resumeEscalatedDagRun } from './escalationControlActions';
import { refreshEscalationAfterAction } from './AppWorkspaceRouteSlots';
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

export interface ConversationSlotsContext {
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
}

export function DagStudioRouteSlot({
  rail,
  composer,
  domain,
  gateway,
  derived,
  nav,
  threadDag,
  chatStudio,
}: ConversationSlotsContext): ReactElement {
  return (
    <DagStudioCanvasView
      dagState={derived.effectiveDagState}
      dagHistory={derived.effectiveDagHistory}
      activeDagRunId={derived.effectiveActiveDagRunId}
      selectedNodeId={domain.selectedNodeId}
      dagProgress={derived.effectiveDagProgress}
      dagProgressLoading={domain.dagProgressLoading}
      dagProgressError={domain.dagProgressError}
      gateError={domain.gateError}
      linkedDagRun={derived.studioLinkedDagRun}
      convergenceProjection={derived.studioConvergenceProjection}
      onRequestEdgeReceipt={derived.handleRequestStudioEdgeReceipt}
      onRefreshDagProgress={() => {
        rail.setStudioConvergenceNonce((n) => n + 1);
        if (
          gateway.activeWorkspace !== null &&
          gateway.gatewayHealth === 'online' &&
          derived.projectedWaveDag !== null &&
          !gateway.activeWorkspace.isLocalDraft
        ) {
          void threadDag.refreshDagRunForThread(
            gateway.activeWorkspace,
            derived.projectedWaveDag.dagRunId,
            true,
          );
        }
        threadDag.refreshActiveWorkspaceForgeDag();
      }}
      stream={derived.studioNodeStream}
      dagAgentCount={composer.dagAgentCount}
      onChangeDagAgentCount={composer.setDagAgentCount}
      modelMode={{ value: composer.dagModelMode, onChange: composer.setDagModelMode }}
      excludedModelIds={composer.dagExcludedModelIds}
      onChangeExcludedModelIds={composer.setDagExcludedModelIds}
      agentSlots={composer.dagAgentSlots}
      onChangeAgentSlots={composer.setDagAgentSlots}
      onToggleNodeSubagents={(nodeId) => {
        composer.setDagAgentSlots((prev) =>
          toggleDagNodeSubagentsInSlots({
            slots: prev,
            nodes: extractDagStateNodes(derived.effectiveDagState),
            nodeId,
          }),
        );
      }}
      onSelectDagRun={threadDag.handleOpenDagStudioForGoal}
      onSelectNode={threadDag.handleSelectDagNode}
      isProjectedWaveRun={derived.projectedWaveDag !== null}
      isDispatchingWave={derived.isCurrentDagDispatching}
      isPaused={derived.isDagRunPaused}
      onPauseDagRun={chatStudio.handlePauseDagRun}
      onRetryFromStage={chatStudio.handleRetryFromStage}
      mutationsLocked={gateway.realtimeState.mutationsLocked}
      isConverging={domain.isConverging}
      isSettling={domain.isSettling}
      onConvergeCandidate={chatStudio.handleConvergeCandidate}
      onForgeSettle={chatStudio.handleForgeSettle}
      onShutdownDagRun={
        derived.projectedWaveDag !== null
          ? async (dagOrRunId) => {
              const runId = stripDagRunPrefix(dagOrRunId);
              domain.setPausedRunIds((prev) => prev.filter((id) => id !== runId));
              const outcome = await threadDag.handleShutdownDagRun(runId);
              if (outcome.kind !== 'confirmed_aborted') {
                throw new Error(outcome.message);
              }
            }
          : undefined
      }
      onDeleteDagRun={threadDag.handleDeleteDagRun}
      approvalMode={resolveRunApprovalMode(derived.activeLinkedDagRunId, composer.approvalMode)}
      onChangeApprovalMode={(next) => {
        composer.setApprovalMode(next);
        saveRunApprovalMode(derived.activeLinkedDagRunId, next);
      }}
      onOpenDecisionInbox={nav.handleJumpFromStudioToDecisionInbox}
      online={gateway.gatewayHealth === 'online'}
      onResumeDagRun={async (workspaceId, dagRunId, signal) => {
        await resumeEscalatedDagRun({
          client: gateway.client,
          projects: getReadyProjects(gateway.projectSelection.projects),
          workspaceId,
          dagRunId,
          signal,
        });
        refreshEscalationAfterAction(gateway);
      }}
      onAbortDagRun={async (workspaceId, dagRunId, signal) => {
        await abortEscalatedDagRun({ client: gateway.client, workspaceId, dagRunId, signal });
        refreshEscalationAfterAction(gateway);
      }}
      onBackToConversation={() => { rail.setDagStudioOpen(false); }}
    />
  );
}

export function ThreadCanvasSlot({
  reduceMotion,
  derived,
  threadDag,
  chatStudio,
}: ConversationSlotsContext): ReactElement | null {
  const thread = derived.resolvedActiveThread;
  if (thread === null) return null;
  return (
    <motion.div
      key={`thread-stage-${thread.threadId}`}
      initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.992 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <ActiveThreadStream
        thread={thread}
        onOpenFileDiff={threadDag.handleOpenFileDiff}
        onOpenDagTab={threadDag.handleOpenDagTab}
        onOpenDagStudioForRun={threadDag.handleOpenDagStudioForGoal}
        onShutdownDagRun={(runId) => { void threadDag.handleShutdownDagRun(runId); }}
        onSubmitDagUserDecision={(msg) => { void chatStudio.handleSubmitDagUserDecision(msg); }}
      />
    </motion.div>
  );
}

export function ComposerSlot({
  rail,
  composer,
  gateway,
  derived,
  chatStudio,
  projectSchedule,
  handlers,
}: ConversationSlotsContext): ReactElement {
  const skipInitialFetch = useSkipInitialFetch();
  const isDag = composer.executionMode === 'dag';
  return (
    <IsolatedFloatingComposer
      controllerRef={composer.composerBridgeRef}
      activeWorkspaceId={gateway.activeWorkspace?.workspaceId ?? null}
      activeWorkspaceName={gateway.activeWorkspace?.displayName ?? null}
      gatewayUrl={derived.resolvedGatewayUrl}
      onOpenMcpSettings={() => {
        gateway.discussionCtrl.openGlobalSettingsSection('mcp');
      }}
      modelAvailability={gateway.modelAvailability}
      worktreeIsolated={composer.worktreeIsolated}
      approvalMode={composer.approvalMode}
      executionMode={composer.executionMode}
      dagAgentCount={composer.dagAgentCount}
      dagAuthority={composer.dagAuthority}
      onDagAuthorityChange={composer.setDagAuthority}
      dagTarget={composer.dagTarget}
      onDagTargetChange={composer.setDagTarget}
      organizationTeams={derived.activeOrganizationTeams}
      selectedTeamId={derived.effectiveSelectedDagTeamId}
      onChangeSelectedTeamId={composer.setSelectedDagTeamId}
      modelMode={
        isDag ? { value: composer.dagModelMode, onChange: composer.setDagModelMode } : undefined
      }
      excludedModelIds={isDag ? composer.dagExcludedModelIds : composer.excludedModelIds}
      onChangeExcludedModelIds={
        isDag ? composer.setDagExcludedModelIds : composer.setExcludedModelIds
      }
      agentSlots={isDag ? composer.dagAgentSlots : undefined}
      onChangeAgentSlots={isDag ? composer.setDagAgentSlots : undefined}
      equippedSkillIds={composer.equippedSkillIds}
      skills={derived.mergedComposerSkills}
      skillPackages={gateway.settingsCtrl.skillPackages}
      profiles={gateway.settingsCtrl.profiles}
      selectedProfileId={gateway.settingsCtrl.selectedProfileId}
      isSubmitting={derived.isCurrentViewSubmitting}
      onCancelSubmit={chatStudio.handleCancelActiveSubmission}
      mutationsLocked={gateway.realtimeState.mutationsLocked}
      onToggleWorktree={composer.setWorktreeIsolated}
      enableUiMockups={rail.chatEnableUiMockups}
      onToggleUiMockups={() => rail.setChatEnableUiMockups((prev) => !prev)}
      onCycleApprovalMode={composer.handleCycleApprovalModeStable}
      onDelegateFullAccess={composer.handleDelegateFullAccessStable}
      onChangeExecutionMode={(mode) => {
        composer.setExecutionMode(mode);
        if (
          mode === 'dag' &&
          gateway.nativeOrganizations.ledger === null &&
          !skipInitialFetch &&
          gateway.gatewayHealth === 'online'
        ) {
          void gateway.nativeOrganizations.refresh();
        }
      }}
      onChangeDagAgentCount={composer.setDagAgentCount}
      onSelectProfile={handlers.handleSelectProfileStable}
      onAttachSkill={composer.handleAttachSkillStable}
      onRemoveSkill={composer.handleRemoveSkillStable}
      onRunSlashAction={handlers.handleRunSlashActionStable}
      onUploadMedia={handlers.handleUploadConsoleMediaStable}
      onSubmitDraft={handlers.handleSubmitPromptStable}
      onEvaluatePreflightCoverage={projectSchedule.handleEvaluateDagPreflightCoverage}
      onSelectionChange={composer.setComposerSelection}
    />
  );
}
