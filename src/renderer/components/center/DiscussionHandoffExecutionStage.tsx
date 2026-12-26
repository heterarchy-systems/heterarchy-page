import type { ReactElement } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  EXECUTION_MODE_FAMILIES,
  type ExecutionModelFamily,
  type ExecutionModelMode,
} from '../../config/executionModelMode';
import type { ModelAvailability } from '../../config/modelAvailability';
import type { BenchmarkModelSpec } from '../../config/modelCatalog';
import { TW_BTN_PRIMARY } from '../../styles/twTokens';
import { FullAccessConfirmModal } from '../common/FullAccessConfirmModal';
import { MarkdownContent } from '../common/MarkdownContent';
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  ClaudeBadgeIcon,
  CodexBadgeIcon,
  EditPencilIcon,
  GeminiBadgeIcon,
  GitBranchIcon,
  PlayIcon,
} from '../icons/MonolineIcons';
import type { ApprovalMode } from '../types/uiModels';
import {
  HandoffAllowedModelsPanel,
  HandoffCoordinatorAndPoolBar,
  HandoffDagSlotsPanel,
} from './DiscussionHandoffExecutionControls';
import { COMPACT_AGENT_COUNTS, MODEL_MODE_PILLS } from './discussionHandoffTypes';
import { resolveCoordinatorSlotAllowSubagents } from './dagNodeSubagentSlots';
import type { ComposerAgentSlotSpec, ComposerSlotRole } from './orchestrationPromptBuilders';
import type { OrganizationTeamOption } from './organizationTeamExecution';
import { TeamStaffingSelect } from './TeamStaffingSelect';

const FAMILY_ICON_MAP: Readonly<Record<ExecutionModelFamily, typeof CodexBadgeIcon>> = {
  gpt: CodexBadgeIcon,
  gemini: GeminiBadgeIcon,
  claude: ClaudeBadgeIcon,
};

interface HandoffExecutionStripProps {
  readonly activeModelMode: ExecutionModelMode;
  readonly unavailableModes: ReadonlySet<ExecutionModelMode>;
  readonly activeAgentCount: number;
  readonly launchableTeams: readonly OrganizationTeamOption[];
  readonly selectedTeamId: string | null;
  readonly worktreeIsolated: boolean;
  readonly slotsExpanded: boolean;
  readonly slotCount: number;
  readonly launching: boolean;
  readonly mutationsLocked: boolean;
  readonly onSelectModelMode: (mode: ExecutionModelMode) => void;
  readonly onChangeTeam: (teamId: string | null) => void;
  readonly onSelectAgentCount: (count: number) => void;
  readonly onToggleWorktree: (next: boolean) => void;
  readonly onToggleSlotsExpanded: () => void;
}

function HandoffExecutionStrip({
  activeModelMode,
  unavailableModes,
  activeAgentCount,
  launchableTeams,
  selectedTeamId,
  worktreeIsolated,
  slotsExpanded,
  slotCount,
  launching,
  mutationsLocked,
  onSelectModelMode,
  onChangeTeam,
  onSelectAgentCount,
  onToggleWorktree,
  onToggleSlotsExpanded,
}: HandoffExecutionStripProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-y border-[var(--border)]/60 py-3">
      <div
        role="group"
        aria-label={t('discussionOutcome.handoff.execModeAria')}
        className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--secondary)]/80 p-0.5"
      >
        <span
          data-execution-mode="dag"
          className="inline-flex items-center gap-1 rounded-full bg-[var(--foreground)] px-3 py-1 text-xs font-semibold text-[var(--primary-foreground)]"
        >
          <GitBranchIcon className="size-3.5 shrink-0" active />
          <span>{t('discussionOutcome.handoff.execModeDag')}</span>
        </span>
      </div>

      <div
        role="group"
        aria-label={t('discussionOutcome.handoff.modelPoolAria')}
        className="inline-flex flex-wrap items-center gap-1"
      >
        {MODEL_MODE_PILLS.map((pill) => {
          const selected = activeModelMode === pill.value;
          const pillUnavailable = unavailableModes.has(pill.value);
          return (
            <button
              key={pill.value}
              type="button"
              aria-pressed={selected}
              disabled={launching || pillUnavailable}
              title={
                pillUnavailable
                  ? t('discussionSetup.executionMode.modeUnavailableTitle', { mode: t(pill.labelKey) })
                  : undefined
              }
              onClick={() => { onSelectModelMode(pill.value); }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
                selected
                  ? 'bg-[var(--secondary)] font-semibold text-[var(--foreground)]'
                  : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)]/60 hover:text-[var(--foreground)]'
              }`}
            >
              <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-0.5">
                {EXECUTION_MODE_FAMILIES[pill.value].map((family) => {
                  const Icon = FAMILY_ICON_MAP[family];
                  return <Icon key={family} className="size-3 shrink-0" />;
                })}
              </span>
              <span>{t(pill.labelKey)}</span>
            </button>
          );
        })}
      </div>

      {launchableTeams.length > 0 ? (
        <TeamStaffingSelect
          variant="handoff"
          teams={launchableTeams}
          selectedTeamId={selectedTeamId}
          disabled={mutationsLocked || launching}
          onChange={onChangeTeam}
        />
      ) : null}

      <div
        role="group"
        aria-label={t('discussionOutcome.handoff.agentCountAria')}
        className="inline-flex flex-wrap items-center gap-1"
      >
        {COMPACT_AGENT_COUNTS.map((count) => {
          const selected = activeAgentCount === count;
          return (
            <button
              key={count}
              type="button"
              data-testid={`agent-count-option-${String(count)}`}
              aria-pressed={selected}
              disabled={launching}
              onClick={() => { onSelectAgentCount(count); }}
              className={`cursor-pointer rounded-full px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums transition-colors duration-150 ${
                selected
                  ? 'bg-[var(--foreground)] font-semibold text-[var(--background)]'
                  : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
              }`}
            >
              {t('discussionOutcome.handoff.agentCount', { count })}
            </button>
          );
        })}
      </div>

      <label className="inline-flex cursor-pointer select-none items-center gap-1.5 text-xs font-medium text-[var(--foreground)]">
        <input
          type="checkbox"
          checked={worktreeIsolated}
          disabled={launching}
          onChange={(event) => { onToggleWorktree(event.target.checked); }}
          className="accent-[var(--foreground)]"
        />
        <span>{t('discussionOutcome.handoff.worktreeIsolation')}</span>
      </label>

      <button
        type="button"
        data-testid="discussion-handoff-slots-toggle"
        aria-expanded={slotsExpanded}
        onClick={onToggleSlotsExpanded}
        className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
      >
        <span>{t('discussionOutcome.handoff.slotSettings')}</span>
        <span className="font-mono tabular-nums">({String(slotCount)})</span>
        <ChevronDownIcon className={`size-3 shrink-0 transition-transform duration-150 ${slotsExpanded ? 'rotate-180' : ''}`} />
      </button>
    </div>
  );
}

interface HandoffExecPromptEditorProps {
  readonly activeWorkspaceName: string | null;
  readonly defaultProvider: string;
  readonly activeAgentCount: number;
  readonly execPromptViewMode: 'preview' | 'edit';
  readonly editedPrompt: string;
  readonly launching: boolean;
  readonly onChangeViewMode: (mode: 'preview' | 'edit') => void;
  readonly onChangePrompt: (next: string) => void;
}

function HandoffExecPromptEditor({
  activeWorkspaceName,
  defaultProvider,
  activeAgentCount,
  execPromptViewMode,
  editedPrompt,
  launching,
  onChangeViewMode,
  onChangePrompt,
}: HandoffExecPromptEditorProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="discussion-handoff-exec-prompt" className="text-xs font-semibold text-[var(--foreground)]">
          {t('discussionOutcome.handoff.execPromptLabel')}
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {activeWorkspaceName ?? defaultProvider} · DAG · {t('discussionOutcome.handoff.agentCount', { count: activeAgentCount })}
          </span>
          <div
            role="group"
            aria-label={t('discussionOutcome.handoff.execPromptViewToggleAria')}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)]/80 p-0.5"
          >
            <button
              type="button"
              data-testid="discussion-handoff-exec-mode-preview"
              aria-pressed={execPromptViewMode === 'preview'}
              onClick={() => { onChangeViewMode('preview'); }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                execPromptViewMode === 'preview'
                  ? 'bg-[var(--background)] text-[var(--foreground)]'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              <span>{t('discussionOutcome.modals.adrPreview')}</span>
            </button>
            <button
              type="button"
              data-testid="discussion-handoff-exec-mode-edit"
              aria-pressed={execPromptViewMode === 'edit'}
              onClick={() => { onChangeViewMode('edit'); }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                execPromptViewMode === 'edit'
                  ? 'bg-[var(--background)] text-[var(--foreground)]'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              <EditPencilIcon className="size-3 shrink-0" />
              <span>{t('discussionOutcome.handoff.editPromptDirect')}</span>
            </button>
          </div>
        </div>
      </div>

      {execPromptViewMode === 'preview' ? (
        <div data-testid="discussion-handoff-exec-markdown-preview" className="codex-scroll max-h-64 overflow-y-auto border-b border-[var(--border)]/60 py-2.5">
          <MarkdownContent text={editedPrompt} />
        </div>
      ) : (
        <textarea
          id="discussion-handoff-exec-prompt"
          aria-label={t('discussionOutcome.handoff.execPromptLabel')}
          data-testid="discussion-handoff-exec-textarea"
          rows={6}
          disabled={launching}
          value={editedPrompt}
          onChange={(event) => { onChangePrompt(event.target.value); }}
          className="codex-scroll w-full resize-y border-0 border-b border-[var(--border)]/70 bg-transparent px-0 py-1.5 font-mono text-xs leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none"
        />
      )}
    </div>
  );
}

export interface DiscussionHandoffExecutionStageProps {
  readonly reduceMotion: boolean;
  readonly activeModelMode: ExecutionModelMode;
  readonly unavailableModes: ReadonlySet<ExecutionModelMode>;
  readonly activeAgentCount: number;
  readonly launchableTeams: readonly OrganizationTeamOption[];
  readonly selectedTeamId: string | null;
  readonly worktreeIsolated: boolean;
  readonly slotsExpanded: boolean;
  readonly modelPoolExpanded: boolean;
  readonly approvalMode: ApprovalMode;
  readonly pendingFullAccessConfirm: boolean;
  readonly equippedSkillIds: readonly string[];
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly coordinatorModel: BenchmarkModelSpec;
  readonly coordinatorEffect: string;
  readonly allowedModels: readonly BenchmarkModelSpec[];
  readonly unlockedPoolCount: number;
  readonly manualExclusionCount: number;
  readonly effectiveExcludedModelIds: readonly string[];
  readonly lockedExcludedModelIds: readonly string[];
  readonly reconciledSlots: readonly ComposerAgentSlotSpec[];
  readonly allSlotsAuto: boolean;
  readonly activeWorkspaceName: string | null;
  readonly defaultProvider: string;
  readonly execPromptViewMode: 'preview' | 'edit';
  readonly editedPrompt: string;
  readonly launching: boolean;
  readonly mutationsLocked: boolean;
  readonly canLaunch: boolean;
  readonly onSelectModelMode: (mode: ExecutionModelMode) => void;
  readonly onChangeTeam: (teamId: string | null) => void;
  readonly onSelectAgentCount: (count: number) => void;
  readonly onToggleWorktree: (next: boolean) => void;
  readonly onToggleSlotsExpanded: () => void;
  readonly onToggleModelPool: () => void;
  readonly onSelectCoordinatorModel: (model: BenchmarkModelSpec) => void;
  readonly onSelectCoordinatorEffect: (effect: string) => void;
  readonly onCycleApproval: () => void;
  readonly onCancelFullAccess: () => void;
  readonly onConfirmFullAccess: () => void;
  readonly onRemoveSkill: (skillId: string) => void;
  readonly onToggleCoordinatorSubagents: () => void;
  readonly onToggleModel: (modelId: string) => void;
  readonly onToggleProviderModels: (modelIds: readonly string[], include: boolean) => void;
  readonly onAllowAllModels: () => void;
  readonly onToggleAutoAll: () => void;
  readonly onToggleSlotAuto: (slotIndex: number) => void;
  readonly onChangeSlotRole: (slotIndex: number, role: ComposerSlotRole) => void;
  readonly onChangeSlotModel: (slotIndex: number, modelId: string) => void;
  readonly onChangeSlotEffect: (slotIndex: number, effect: string) => void;
  readonly onToggleSlotSubagents: (slotIndex: number) => void;
  readonly onChangeExecPromptViewMode: (mode: 'preview' | 'edit') => void;
  readonly onChangeEditedPrompt: (next: string) => void;
  readonly onBackToReview: () => void;
  readonly onSubmitExecution: () => void;
}

export function DiscussionHandoffExecutionStage(
  props: DiscussionHandoffExecutionStageProps,
): ReactElement {
  const { t } = useTranslation();
  const controlsDisabled = props.mutationsLocked || props.launching;
  return (
    <motion.div
      key="handoff-stage-execution-setup"
      data-testid="discussion-handoff-execution-stage"
      initial={props.reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={props.reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
      transition={{ duration: props.reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-4 pt-1"
    >
      <HandoffExecutionStrip
        activeModelMode={props.activeModelMode}
        unavailableModes={props.unavailableModes}
        activeAgentCount={props.activeAgentCount}
        launchableTeams={props.launchableTeams}
        selectedTeamId={props.selectedTeamId}
        worktreeIsolated={props.worktreeIsolated}
        slotsExpanded={props.slotsExpanded}
        slotCount={props.reconciledSlots.length}
        launching={props.launching}
        mutationsLocked={props.mutationsLocked}
        onSelectModelMode={props.onSelectModelMode}
        onChangeTeam={props.onChangeTeam}
        onSelectAgentCount={props.onSelectAgentCount}
        onToggleWorktree={props.onToggleWorktree}
        onToggleSlotsExpanded={props.onToggleSlotsExpanded}
      />

      <HandoffCoordinatorAndPoolBar
        executionMode="dag"
        agentCount={props.activeAgentCount}
        coordinatorModel={props.coordinatorModel}
        coordinatorEffect={props.coordinatorEffect}
        allowedModels={props.allowedModels}
        unlockedPoolCount={props.unlockedPoolCount}
        manualExclusionCount={props.manualExclusionCount}
        modelPoolExpanded={props.modelPoolExpanded}
        approvalMode={props.approvalMode}
        equippedSkillIds={props.equippedSkillIds}
        modelAvailability={props.modelAvailability}
        disabled={controlsDisabled}
        launching={props.launching}
        onSelectCoordinatorModel={props.onSelectCoordinatorModel}
        onSelectCoordinatorEffect={props.onSelectCoordinatorEffect}
        onCycleApproval={props.onCycleApproval}
        onToggleModelPool={props.onToggleModelPool}
        onRemoveSkill={props.onRemoveSkill}
        coordinatorAllowSubagents={resolveCoordinatorSlotAllowSubagents(props.reconciledSlots)}
        onToggleCoordinatorSubagents={props.onToggleCoordinatorSubagents}
      />

      <FullAccessConfirmModal
        open={props.pendingFullAccessConfirm}
        badgeLabel={t('fullAccess.badge', { provider: 'Codex · AGY · Claude' })}
        providerLabel="Codex / Antigravity / Claude Code"
        testIdPrefix="handoff-full-access"
        titleId="handoff-full-access-modal-title"
        onCancel={props.onCancelFullAccess}
        onConfirm={props.onConfirmFullAccess}
      />

      {props.modelPoolExpanded ? (
        <HandoffAllowedModelsPanel
          executionMode="dag"
          effectiveExcludedModelIds={props.effectiveExcludedModelIds}
          lockedExcludedModelIds={props.lockedExcludedModelIds}
          manualExclusionCount={props.manualExclusionCount}
          disabled={controlsDisabled}
          onToggleModel={props.onToggleModel}
          onToggleProviderModels={props.onToggleProviderModels}
          onAllowAllModels={props.onAllowAllModels}
        />
      ) : null}

      {props.slotsExpanded ? (
        <HandoffDagSlotsPanel
          slots={props.reconciledSlots}
          allowedModels={props.allowedModels}
          effectiveExcludedModelIds={props.effectiveExcludedModelIds}
          allSlotsAuto={props.allSlotsAuto}
          disabled={controlsDisabled}
          onToggleAutoAll={props.onToggleAutoAll}
          onToggleSlotAuto={props.onToggleSlotAuto}
          onChangeSlotRole={props.onChangeSlotRole}
          onChangeSlotModel={props.onChangeSlotModel}
          onChangeSlotEffect={props.onChangeSlotEffect}
          onToggleSlotSubagents={props.onToggleSlotSubagents}
        />
      ) : null}

      {props.allowedModels.length === 0 ? (
        <p role="status" className="text-xs text-[var(--error)]">
          {t('discussionOutcome.handoff.noAllowedModels')}
        </p>
      ) : null}

      <HandoffExecPromptEditor
        activeWorkspaceName={props.activeWorkspaceName}
        defaultProvider={props.defaultProvider}
        activeAgentCount={props.activeAgentCount}
        execPromptViewMode={props.execPromptViewMode}
        editedPrompt={props.editedPrompt}
        launching={props.launching}
        onChangeViewMode={props.onChangeExecPromptViewMode}
        onChangePrompt={props.onChangeEditedPrompt}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          data-testid="discussion-handoff-back-to-review"
          disabled={props.launching}
          onClick={props.onBackToReview}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
        >
          <ArrowLeftIcon className="size-3.5 shrink-0" />
          <span>{t('discussionOutcome.handoff.backToPlan')}</span>
        </button>

        <button
          type="button"
          data-testid="discussion-handoff-launch-button"
          aria-label={t('discussionOutcome.handoff.sendAria')}
          disabled={!props.canLaunch}
          onClick={props.onSubmitExecution}
          className={`${TW_BTN_PRIMARY} cursor-pointer px-4 py-2`}
        >
          <PlayIcon className="size-3.5 shrink-0" />
          <span>{t(props.launching ? 'discussionOutcome.handoff.launching' : 'discussionOutcome.handoff.launch')}</span>
        </button>
      </div>
    </motion.div>
  );
}
