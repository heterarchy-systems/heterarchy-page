import { memo, useRef, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'motion/react';
import type { ComposerDagTarget, ComposerDagAuthority } from '../../api/runComposerDag';
import type { SkillPackageItem } from '../../api/types';
import type { ModelAvailability } from '../../config/modelAvailability';
import type { BenchmarkModelSpec, ModelProviderFamilyTab } from '../../config/modelCatalog';
import type { ConsoleMediaUploader } from '../common/imageAttachments';
import { mapEngineToMcpCliTarget } from '../common/mcp-quick/mcpQuickClientAdapter';
import { McpQuickConnectTrigger } from '../common/mcp-quick/McpQuickConnectTrigger';
import { ArrowUpIcon, CloseIcon, PlusIcon, StopSquareIcon } from '../icons/MonolineIcons';
import type { AgentProfileView, ApprovalMode, WorkspaceSkillView } from '../types/uiModels';
import { AutopilotPreflightSection } from './AutopilotPreflightGateCard';
import {
  ComposerDagControlsBar,
  ComposerExecutionModeBar,
} from './ComposerDagControlsBar';
import {
  composerFormSurfaceClassName,
  mergeExpandedAttachmentIntoDraft,
  type ComposerSubmitMeta,
} from './composerDocumentAttachments';
import { ComposerDocumentAttachmentsBar } from './ComposerDocumentAttachmentsBar';
import {
  ComposerApprovalShieldButton,
  ComposerFullAccessModal,
} from './ComposerFullAccessModal';
import { ComposerPromptTextarea } from './ComposerPromptTextarea';
import type { ComposerExecutionMode } from './composerTypes';
import { ComposerUnifiedSkillPopover } from './ComposerUnifiedSkillPopover';
import { type ExecutionModelModeControl } from './ExecutionModelModePicker';
import {
  ElectricBoltIcon,
  ModelEffectPicker,
  type ElectricBoltIconProps,
} from './ModelEffectPicker';
import type { ComposerAgentSlotSpec } from './orchestrationPromptBuilders';
import type { OrganizationTeamOption } from './organizationTeamExecution';
import { UiMockupPillToggle } from './UiMockupPillToggle';
import { type EvaluatePreflightCoverageFn } from './useAutopilotPreflightGate';
import { useComposerDraftAndAttachments } from './useComposerDraftAndAttachments';
import { useComposerOrchestrationState } from './useComposerOrchestrationState';

export { ElectricBoltIcon, type ElectricBoltIconProps };
export type { BenchmarkModelSpec, ModelProviderFamilyTab };
export type { ComposerExecutionMode } from './composerTypes';

export interface FloatingComposerProps {
  readonly draftText: string;
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeWorkspaceName: string | null;
  readonly gatewayUrl?: string | undefined;
  readonly onOpenMcpSettings?: (() => void) | undefined;
  readonly worktreeIsolated: boolean;
  readonly approvalMode: ApprovalMode;
  readonly executionMode?: ComposerExecutionMode | undefined;
  readonly modelMode?: ExecutionModelModeControl | undefined;
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly dagAgentCount?: number | undefined;
  readonly dagAuthority?: ComposerDagAuthority | undefined;
  readonly onDagAuthorityChange?: ((authority: ComposerDagAuthority) => void) | undefined;
  readonly dagTarget?: ComposerDagTarget | undefined;
  readonly onDagTargetChange?: ((target: ComposerDagTarget) => void) | undefined;
  readonly organizationTeams?: readonly OrganizationTeamOption[] | undefined;
  readonly selectedTeamId?: string | null | undefined;
  readonly onChangeSelectedTeamId?: ((teamId: string | null) => void) | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly onChangeExcludedModelIds?: ((next: readonly string[]) => void) | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly onChangeAgentSlots?: ((next: readonly ComposerAgentSlotSpec[]) => void) | undefined;
  readonly equippedSkillIds: readonly string[];
  readonly skills: readonly WorkspaceSkillView[];
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly profiles: readonly AgentProfileView[];
  readonly selectedProfileId: string | null;
  readonly isSubmitting: boolean;
  readonly mutationsLocked: boolean;
  readonly onChangeDraftText: (nextText: string) => void;
  readonly onToggleWorktree: (isolated: boolean) => void;
  readonly enableUiMockups?: boolean | undefined;
  readonly onToggleUiMockups?: (() => void) | undefined;
  readonly onCycleApprovalMode: () => void;
  readonly onDelegateFullAccess?: (() => void) | undefined;
  readonly onChangeExecutionMode?: ((mode: ComposerExecutionMode) => void) | undefined;
  readonly onChangeDagAgentCount?: ((count: number) => void) | undefined;
  readonly onSelectProfile: (profileId: string) => void;
  readonly onAttachSkill: (skillId: string) => void;
  readonly onRemoveSkill: (skillId: string) => void;
  readonly onRunSlashAction: (actionId: string) => void;
  readonly onUploadMedia?: ConsoleMediaUploader | undefined;
  readonly onSubmitPrompt: (overridePromptText?: string, meta?: ComposerSubmitMeta) => Promise<void>;
  readonly onCancelSubmit?: (() => void) | undefined;
  /** Controlled Fast Mode. When omitted the composer keeps its own internal state. */
  readonly fastMode?: boolean | undefined;
  readonly onToggleFastMode?: ((next: boolean) => void) | undefined;
  /** Fired on mount and whenever model, provider tab, effect or Fast Mode changes. */
  readonly onSelectionChange?: ((selection: ComposerSelection) => void) | undefined;
  /** Optional G1 preflight interview gate check for DAG submissions. */
  readonly onEvaluatePreflightCoverage?: EvaluatePreflightCoverageFn | undefined;
}

export interface ComposerSelection {
  readonly modelId: string;
  readonly provider: string;
  readonly effect: string;
  readonly fastMode: boolean;
}

/** Codex floating bottom composer with unified `$` and `/` cmdk Skill & Action popover. */
function FloatingComposerImpl(props: FloatingComposerProps): ReactElement {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const documentFileInputRef = useRef<HTMLInputElement | null>(null);
  const popoverContainerRef = useRef<HTMLDivElement | null>(null);
  const plusButtonRef = useRef<HTMLButtonElement | null>(null);
  const controlsDisabled = props.mutationsLocked || props.isSubmitting;

  const orch = useComposerOrchestrationState({
    approvalMode: props.approvalMode,
    executionModeProp: props.executionMode,
    dagAgentCountProp: props.dagAgentCount,
    modelMode: props.modelMode,
    modelAvailability: props.modelAvailability,
    excludedModelIdsProp: props.excludedModelIds,
    onChangeExcludedModelIds: props.onChangeExcludedModelIds,
    agentSlotsProp: props.agentSlots,
    onChangeAgentSlots: props.onChangeAgentSlots,
    enableUiMockupsProp: props.enableUiMockups,
    onToggleUiMockups: props.onToggleUiMockups,
    onChangeExecutionMode: props.onChangeExecutionMode,
    onChangeDagAgentCount: props.onChangeDagAgentCount,
    profiles: props.profiles,
    onSelectProfile: props.onSelectProfile,
    onCycleApprovalMode: props.onCycleApprovalMode,
    onDelegateFullAccess: props.onDelegateFullAccess,
    fastModeProp: props.fastMode,
    onToggleFastMode: props.onToggleFastMode,
    onSelectionChange: props.onSelectionChange,
  });

  const draft = useComposerDraftAndAttachments({
    inputRef,
    documentFileInputRef,
    popoverContainerRef,
    plusButtonRef,
    draftText: props.draftText,
    executionMode: orch.executionMode,
    effectiveUiMockups: orch.effectiveUiMockups,
    equippedSkillIds: props.equippedSkillIds,
    skills: props.skills,
    skillPackages: props.skillPackages ?? [],
    catalogLoaded: orch.modelCatalog.loaded,
    hasModelMode: props.modelMode !== undefined,
    allowedModelCount: orch.exclusions.allowedBenchmarkModels.length,
    mutationsLocked: props.mutationsLocked,
    isSubmitting: props.isSubmitting,
    onChangeDraftText: props.onChangeDraftText,
    onAttachSkill: props.onAttachSkill,
    onRunSlashAction: props.onRunSlashAction,
    onUploadMedia: props.onUploadMedia,
    onSubmitPrompt: props.onSubmitPrompt,
    onEvaluatePreflightCoverage: props.onEvaluatePreflightCoverage,
  });

  const containerWidthClass =
    orch.executionMode === 'chat' ? 'max-w-5xl 2xl:max-w-6xl' : 'max-w-6xl 2xl:max-w-7xl';

  return (
    <div className="px-8 pb-5 pt-2 shrink-0">
      <div className={`relative mx-auto w-full space-y-1.5 ${containerWidthClass}`}>
        <ComposerUnifiedSkillPopover
          open={draft.popover.popoverOpen}
          popoverContainerRef={popoverContainerRef}
          trigger={draft.popover.trigger}
          activeValue={draft.popover.activeValue}
          orderedOptions={draft.popover.orderedOptions}
          matchingPackages={draft.popover.matchingPackages}
          matchingSkills={draft.popover.matchingSkills}
          matchingActions={draft.popover.matchingActions}
          onValueChange={draft.popover.setSelectedValue}
          onSelectPackage={draft.popover.handleSelectPackage}
          onSelectSkill={draft.popover.handleSelectSkill}
          onSelectAction={draft.popover.handleSelectAction}
        />

        <ComposerExecutionModeBar
          activeWorkspaceName={props.activeWorkspaceName}
          executionMode={orch.executionMode}
          modeBurstKey={orch.modeBurstKey}
          modeSelectionId={orch.modeSelectionId}
          reduceMotion={reduceMotion}
          modelMode={props.modelMode}
          unavailableModes={orch.exclusions.unavailableModes}
          activeAgentCount={orch.activeAgentCount}
          organizationTeams={props.organizationTeams ?? []}
          selectedTeamId={props.selectedTeamId ?? null}
          worktreeIsolated={props.worktreeIsolated}
          disabled={controlsDisabled}
          onSelectExecutionMode={orch.handleSelectExecutionMode}
          onSelectAgentCount={orch.slots.handleSelectAgentCount}
          onChangeSelectedTeamId={props.onChangeSelectedTeamId}
          onToggleWorktree={props.onToggleWorktree}
        />

        <AutopilotPreflightSection
          controller={draft.preflight}
          onDispatchPrompt={draft.dispatchCurrentPrompt}
        />

        <form
          onSubmit={(event) => {
            void draft.handleSubmit(event);
          }}
          onDragOver={draft.documentAttachments.handleDragOver}
          onDragLeave={draft.documentAttachments.handleDragLeave}
          onDrop={draft.documentAttachments.handleDrop}
          onPaste={draft.documentAttachments.handlePaste}
          data-execution-mode={orch.executionMode}
          className={composerFormSurfaceClassName(draft.documentAttachments.isDragOver)}
        >
          {props.modelMode !== undefined && orch.exclusions.allowedBenchmarkModels.length === 0 ? (
            <p role="status" className="text-xs text-[var(--error)]">{t('composer.noAllowedModels')}</p>
          ) : null}

          {orch.executionMode === 'dag' ? (
            <ComposerDagControlsBar
              modeBurstKey={orch.modeBurstKey}
              reduceMotion={reduceMotion}
              effectiveAgentSlots={orch.slots.effectiveAgentSlots}
              manualExclusionCount={orch.exclusions.manualExclusions.length}
              totalModelCount={orch.modelCatalog.models.length}
              allowedBenchmarkModels={orch.exclusions.allowedBenchmarkModels}
              pickerCandidateModels={orch.exclusions.pickerCandidateModels}
              effectiveExcludedModelIds={orch.exclusions.effectiveExcludedModelIds}
              lockedExclusions={orch.exclusions.lockedExclusions}
              modelAvailability={props.modelAvailability}
              isDagCoordinatorAutoMode={orch.slots.isDagCoordinatorAutoMode}
              allSlotsAuto={orch.slots.allSlotsAuto}
              dagCoordinatorSlot={orch.slots.dagCoordinatorSlot}
              dagCoordinatorModel={orch.slots.dagCoordinatorModel}
              dagCoordinatorEffect={orch.slots.dagCoordinatorEffect}
              acceptanceDraft={draft.acceptanceDraft}
              disabled={controlsDisabled}
              onChangeAcceptanceDraft={draft.setAcceptanceDraft}
              onToggleExcludedModel={orch.handleToggleExcludedModel}
              onToggleExcludedProvider={orch.handleToggleExcludedProvider}
              onToggleAutoAssignAllSlots={orch.slots.handleToggleAutoAssignAllSlots}
              onToggleSlotAutoMode={orch.slots.handleToggleSlotAutoMode}
              onUpdateSlotRole={orch.slots.handleUpdateSlotRole}
              onUpdateSlotModel={orch.slots.handleUpdateSlotModel}
              onUpdateSlotEffect={orch.slots.handleUpdateSlotEffect}
              onToggleSlotSubagents={orch.slots.handleToggleSlotSubagents}
              onSelectCoordinatorModel={orch.slots.handleSelectDagAutoCoordinatorModel}
              onSelectCoordinatorEffect={orch.slots.handleSelectDagAutoCoordinatorEffect}
            />
          ) : null}

          {props.equippedSkillIds.length > 0 ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              {props.equippedSkillIds.map((skillId) => (
                <span
                  key={skillId}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--secondary)] font-mono text-xs text-[var(--foreground)]"
                >
                  <span>${skillId}</span>
                  <button
                    type="button"
                    onClick={() => {
                      props.onRemoveSkill(skillId);
                    }}
                    aria-label={t('composer.removeSkill', { skill: skillId })}
                    className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  >
                    <CloseIcon className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}

          <ComposerDocumentAttachmentsBar
            fileInputRef={documentFileInputRef}
            items={draft.documentAttachments.items}
            images={draft.documentAttachments.images}
            error={draft.documentAttachments.error}
            isDragOver={draft.documentAttachments.isDragOver}
            disabled={controlsDisabled}
            onFileInputChange={draft.documentAttachments.handleFileInputChange}
            onRemoveItem={draft.documentAttachments.removeItem}
            onExpandItemToTextField={(doc) => {
              props.onChangeDraftText(mergeExpandedAttachmentIntoDraft(props.draftText, doc.content));
              draft.documentAttachments.removeItem(doc.id);
            }}
            onRemoveImage={draft.documentAttachments.removeImage}
            onDismissError={draft.documentAttachments.dismissError}
          />

          <ComposerPromptTextarea
            textareaRef={inputRef}
            value={props.draftText}
            executionMode={orch.executionMode}
            activeAgentCount={orch.activeAgentCount}
            onChange={(nextValue) => {
              draft.popover.setDismissedForText(null);
              props.onChangeDraftText(nextValue);
            }}
            onKeyDown={draft.popover.handleInputKeyDown}
            onPaste={draft.documentAttachments.handlePaste}
          />

          <div className="flex items-center justify-between pt-0.5 gap-2">
            <div className="flex items-center gap-1.5 text-[var(--muted-foreground)]">
              <button
                ref={plusButtonRef}
                type="button"
                onClick={() => {
                  draft.popover.setManualOpen((prev) => !prev);
                }}
                title={t('composer.openSkillsTitle')}
                aria-label={t('composer.openSkills')}
                aria-expanded={draft.popover.popoverOpen}
                className="w-7 h-7 rounded-full hover:bg-[var(--secondary)] hover:text-[var(--foreground)] flex items-center justify-center transition-colors duration-150"
              >
                <PlusIcon className="w-4 h-4" />
              </button>

              <ComposerApprovalShieldButton
                approvalMode={props.approvalMode}
                isUltraActive={orch.access.isUltraActive}
                onClick={orch.access.handleClickApprovalShield}
              />

              <McpQuickConnectTrigger
                workspaceId={props.activeWorkspaceId}
                workspaceName={props.activeWorkspaceName}
                activeCli={mapEngineToMcpCliTarget(orch.exclusions.activeModel?.provider)}
                gatewayUrl={props.gatewayUrl}
                placement="top-left"
                testId="composer-mcp-quick-trigger"
                onOpenFullSettings={props.onOpenMcpSettings}
              />
            </div>

            <div className="flex items-center gap-2.5">
              <ComposerFullAccessModal
                pendingTrigger={orch.access.pendingFullAccessTrigger}
                provider={orch.exclusions.activeModel?.provider ?? 'codex'}
                onCancel={orch.access.clearPendingFullAccessTrigger}
                onConfirm={orch.access.handleApproveFullAccessModal}
              />

              {orch.executionMode === 'chat' ? (
                <>
                  <UiMockupPillToggle
                    active={orch.effectiveUiMockups}
                    onToggle={orch.handleToggleUiMockups}
                    testId="composer-ui-mockup-toggle"
                    labelKey="composer.uiMockup"
                    titleKey="composer.uiMockupTitle"
                    disabled={controlsDisabled}
                    compact
                  />
                  <ModelEffectPicker
                    activeModel={orch.exclusions.activeModel}
                    activeEffect={orch.exclusions.activeEffect}
                    allowedModels={orch.exclusions.pickerCandidateModels}
                    modelAvailability={props.modelAvailability}
                    allowFastMode
                    fastMode={orch.access.fastMode}
                    sparkBurstKey={orch.access.sparkBurstKey}
                    onToggleFastMode={orch.access.handleToggleFastMode}
                    onSelectModel={orch.access.handleSelectBenchmarkModel}
                    onRequestEffectChange={orch.access.handleRequestEffectChange}
                    onResetEffect={orch.access.handleResetModelEffect}
                    onPopoverClose={orch.access.clearPendingFullAccessTrigger}
                    suspendOutsideDismiss={orch.access.isPendingFullAccessWarning}
                    disabled={!orch.modelCatalog.loaded}
                    size="md"
                    popoverPlacement="top-right"
                    testIdPrefix=""
                  />
                </>
              ) : null}

              <ComposerSubmitOrStopButton
                isSubmitting={props.isSubmitting}
                canSubmit={draft.canSubmit}
                catalogLoaded={orch.modelCatalog.loaded}
                onCancelSubmit={props.onCancelSubmit}
                stopLabel={t('composer.stop')}
                sendLabel={t('composer.send')}
                catalogLoadingTitle={t('gateway.catalogLoading')}
              />
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function ComposerSubmitOrStopButton({
  isSubmitting,
  canSubmit,
  catalogLoaded,
  onCancelSubmit,
  stopLabel,
  sendLabel,
  catalogLoadingTitle,
}: {
  readonly isSubmitting: boolean;
  readonly canSubmit: boolean;
  readonly catalogLoaded: boolean;
  readonly onCancelSubmit: (() => void) | undefined;
  readonly stopLabel: string;
  readonly sendLabel: string;
  readonly catalogLoadingTitle: string;
}): ReactElement {
  if (isSubmitting && onCancelSubmit !== undefined) {
    return (
      <button
        type="button"
        data-testid="composer-stop-button"
        onClick={onCancelSubmit}
        aria-label={stopLabel}
        title={stopLabel}
        className="w-7 h-7 rounded-full bg-[var(--error)] text-white flex items-center justify-center hover:opacity-90 transition-opacity duration-150"
      >
        <StopSquareIcon className="w-3.5 h-3.5" />
      </button>
    );
  }
  return (
    <button
      type="submit"
      disabled={!canSubmit}
      aria-label={sendLabel}
      title={catalogLoaded ? undefined : catalogLoadingTitle}
      className="w-7 h-7 rounded-full bg-[var(--foreground)] text-[var(--background)] flex items-center justify-center disabled:opacity-35 hover:opacity-90 transition-opacity duration-150"
    >
      <ArrowUpIcon className="w-4 h-4" />
    </button>
  );
}

export const FloatingComposer = memo(FloatingComposerImpl);
