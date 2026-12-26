import { useState, type ReactElement } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { ModelAvailability } from '../../config/modelAvailability';
import type { BenchmarkModelSpec, ModelProviderFamilyTab } from '../../config/modelCatalog';
import { AutoSparkIcon, ChevronDownIcon, GitBranchIcon } from '../icons/MonolineIcons';
import { AcceptanceCriteriaEditor } from './AcceptanceCriteriaEditor';
import type { AcceptanceCriteriaDraft } from './acceptanceCriteriaDraft';
import { ComposerAgentSlotRow } from './ComposerAgentSlotRow';
import type { ComposerExecutionMode } from './composerTypes';
import { DagExecutionPreview } from './DagExecutionPreview';
import { ExcludedModelsPicker } from './ExcludedModelsPicker';
import {
  ExecutionModelModePicker,
  type ExecutionModelModeControl,
} from './ExecutionModelModePicker';
import { ModelEffectPicker } from './ModelEffectPicker';
import {
  EXECUTION_AGENT_COUNT_OPTIONS,
  formatAgentCountTopologySummary,
  validateDagFileHazards,
  type ComposerAgentSlotSpec,
  type ComposerSlotRole,
  type DagHazardNodeInput,
} from './orchestrationPromptBuilders';
import type { OrganizationTeamOption } from './organizationTeamExecution';
import { SubagentPolicyToggle } from './SubagentPolicyToggle';
import { TeamStaffingSelect } from './TeamStaffingSelect';

function buildHazardNodesFromSlots(
  slots: readonly ComposerAgentSlotSpec[],
): readonly DagHazardNodeInput[] {
  if (slots.length === 0) {
    return [];
  }
  const coordinatorId = `slot-${String(slots[0]?.slotIndex ?? 1)}`;
  const workerIds = slots
    .filter((s) => s.role === 'WORKER' || s.role === 'LEADER_CANDIDATE')
    .map((s) => `slot-${String(s.slotIndex)}`);

  return slots.map((slot, idx): DagHazardNodeInput => {
    const id = `slot-${String(slot.slotIndex)}`;
    const dependencies: string[] =
      idx === 0
        ? []
        : slot.role === 'VERIFIER' && workerIds.length > 0
          ? workerIds
          : [coordinatorId];
    const writeFiles =
      slot.writeFiles !== undefined && slot.writeFiles.length > 0
        ? slot.writeFiles
        : slot.role === 'WORKER'
          ? [`src/slice-${String(slot.slotIndex)}`]
          : [];
    return {
      id,
      dependencies,
      readFiles: [],
      writeFiles,
    };
  });
}

export interface ComposerExecutionModeBarProps {
  readonly activeWorkspaceName: string | null;
  readonly executionMode: ComposerExecutionMode;
  readonly modeBurstKey: number;
  readonly modeSelectionId: string;
  readonly reduceMotion: boolean | null;
  readonly modelMode: ExecutionModelModeControl | undefined;
  readonly unavailableModes: ReadonlySet<ExecutionModelModeControl['value']>;
  readonly activeAgentCount: number;
  readonly organizationTeams: readonly OrganizationTeamOption[];
  readonly selectedTeamId: string | null;
  readonly worktreeIsolated: boolean;
  readonly disabled: boolean;
  readonly onSelectExecutionMode: (mode: ComposerExecutionMode) => void;
  readonly onSelectAgentCount: (count: number) => void;
  readonly onChangeSelectedTeamId: ((teamId: string | null) => void) | undefined;
  readonly onToggleWorktree: (isolated: boolean) => void;
}

/** Top header strip above FloatingComposer for workspace context, execution mode, agent count, team staffing, and worktree isolation. */
export function ComposerExecutionModeBar({
  activeWorkspaceName,
  executionMode,
  modeBurstKey,
  modeSelectionId,
  reduceMotion,
  modelMode,
  unavailableModes,
  activeAgentCount,
  organizationTeams,
  selectedTeamId,
  worktreeIsolated,
  disabled,
  onSelectExecutionMode,
  onSelectAgentCount,
  onChangeSelectedTeamId,
  onToggleWorktree,
}: ComposerExecutionModeBarProps): ReactElement {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[var(--muted-foreground)]">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="font-medium text-[var(--foreground)] truncate">
          {activeWorkspaceName ?? t('composer.noProject')}
        </span>
        <span className="hidden sm:inline">{t('composer.onMyComputer')}</span>
      </div>

      <div
        data-testid="composer-execution-mode-bar"
        className={`flex min-w-0 flex-wrap items-center gap-2 ${executionMode === 'chat' ? '' : 'w-full'}`}
      >
        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] shrink-0">
          {(
            [
              { id: 'chat', label: t('composer.mode.chat') },
              { id: 'dag', label: t('composer.mode.dag') },
            ] as const
          ).map((m) => {
            const active = executionMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                data-execution-mode={m.id}
                onClick={() => {
                  onSelectExecutionMode(m.id);
                }}
                className="execution-mode-choice relative isolate inline-flex shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--link)]"
              >
                {active ? (
                  <motion.span
                    {...(reduceMotion ? {} : { layoutId: modeSelectionId })}
                    initial={false}
                    transition={{ type: 'spring', stiffness: 370, damping: 34 }}
                    className="execution-mode-highlight absolute inset-0 rounded-lg"
                    aria-hidden="true"
                  />
                ) : null}
                <span className="execution-mode-label relative inline-flex items-center gap-1">
                  {m.id === 'dag' ? (
                    <GitBranchIcon
                      className="w-3.5 h-3.5 shrink-0"
                      active={active}
                      burstKey={active ? modeBurstKey : 0}
                    />
                  ) : null}
                  <span>{m.label}</span>
                </span>
              </button>
            );
          })}
        </div>

        {modelMode !== undefined && executionMode !== 'chat' ? (
          <motion.div
            className="min-w-0 max-w-full"
            initial={reduceMotion ? false : { opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
          >
            <ExecutionModelModePicker
              {...modelMode}
              scope="DAG"
              disabled={disabled}
              disabledModes={unavailableModes}
            />
          </motion.div>
        ) : null}

        {executionMode === 'dag' ? (
          <motion.div
            key={`agent-count-${executionMode}-${String(modeBurstKey)}`}
            data-testid="execution-agent-count-selector"
            initial={reduceMotion ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            className="inline-flex flex-wrap items-center gap-1.5 px-2 py-0.5 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] shrink-0"
          >
            <span className="text-[11px] font-semibold text-[var(--muted-foreground)] whitespace-nowrap">
              {t('composer.dagAgents')}
            </span>
            <div className="inline-flex flex-wrap items-center gap-0.5">
              {EXECUTION_AGENT_COUNT_OPTIONS.map((count) => {
                const isSelectedCount = activeAgentCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    data-testid={`agent-count-option-${String(count)}`}
                    aria-pressed={isSelectedCount}
                    aria-label={t('composer.agentCountAria', { count })}
                    onClick={() => {
                      onSelectAgentCount(count);
                    }}
                    className={
                      isSelectedCount
                        ? 'px-1.5 py-0.5 rounded-lg bg-[var(--foreground)] text-[var(--background)] text-[11px] font-bold tabular-nums transition-colors duration-150'
                        : 'px-1.5 py-0.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] text-[11px] font-medium tabular-nums transition-colors duration-150'
                    }
                  >
                    {t('composer.agentCount', { count })}
                  </button>
                );
              })}
            </div>
            <span
              data-testid="agent-count-topology-summary"
              className="px-1.5 py-0.5 rounded-lg bg-[var(--secondary)] font-mono text-[11px] text-[var(--foreground)] whitespace-nowrap"
            >
              {formatAgentCountTopologySummary(activeAgentCount)}
            </span>
          </motion.div>
        ) : null}

        {executionMode === 'dag' && organizationTeams.length > 0 ? (
          <TeamStaffingSelect
            variant="composer"
            teams={organizationTeams}
            selectedTeamId={selectedTeamId}
            disabled={disabled || onChangeSelectedTeamId === undefined}
            onChange={onChangeSelectedTeamId}
          />
        ) : null}

        <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap shrink-0">
          <input
            type="checkbox"
            checked={worktreeIsolated}
            onChange={(event) => {
              onToggleWorktree(event.target.checked);
            }}
            className="accent-[var(--foreground)]"
          />
          <span>{t('composer.worktreeIsolated')}</span>
        </label>
      </div>
    </div>
  );
}

interface ComposerDagCoordinatorCardProps {
  readonly slotCount: number;
  readonly coordinatorSlot: ComposerAgentSlotSpec | undefined;
  readonly coordinatorModel: BenchmarkModelSpec | null;
  readonly coordinatorEffect: string;
  readonly pickerCandidateModels: readonly BenchmarkModelSpec[];
  readonly modelAvailability: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly disabled: boolean;
  readonly onToggleSubagents: (slotIndex: number) => void;
  readonly onSelectModel: (model: BenchmarkModelSpec) => void;
  readonly onSelectEffect: (effect: string) => void;
}

function ComposerDagCoordinatorCard({
  slotCount,
  coordinatorSlot,
  coordinatorModel,
  coordinatorEffect,
  pickerCandidateModels,
  modelAvailability,
  disabled,
  onToggleSubagents,
  onSelectModel,
  onSelectEffect,
}: ComposerDagCoordinatorCardProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="composer-dag-coordinator-card"
      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)]"
    >
      <div className="flex-1 min-w-0 space-y-0.5">
        <div className="text-sm font-semibold text-[var(--foreground)]">{t('composer.pickCoordinator')}</div>
        <p className="text-[11px] text-[var(--muted-foreground)] leading-snug">
          {t('composer.coordinatorAutoHint', { count: slotCount })}
        </p>
      </div>

      <div className="inline-flex flex-wrap items-center gap-2 shrink-0">
        <SubagentPolicyToggle
          role="COORDINATOR"
          enabled={coordinatorSlot?.allowSubagents === true}
          disabled={disabled}
          size="sm"
          testId="dag-coordinator-subagents-toggle"
          ariaLabel={t('composer.dagCoordinatorSubagents')}
          onToggle={() => {
            onToggleSubagents(coordinatorSlot?.slotIndex ?? 1);
          }}
        />

        <ModelEffectPicker
          activeModel={coordinatorModel}
          activeEffect={coordinatorEffect}
          allowedModels={pickerCandidateModels}
          modelAvailability={modelAvailability}
          allowFastMode={false}
          size="lg"
          popoverPlacement="top-right"
          testIdPrefix="dag-coordinator-"
          triggerAriaLabel={t('composer.dagCoordinatorModel')}
          disabled={disabled}
          onSelectModel={onSelectModel}
          onRequestEffectChange={onSelectEffect}
          onResetEffect={() => {
            if (coordinatorModel !== null) onSelectEffect(coordinatorModel.defaultEffect);
          }}
        />
      </div>
    </div>
  );
}

export interface ComposerDagControlsBarProps {
  readonly modeBurstKey: number;
  readonly reduceMotion: boolean | null;
  readonly effectiveAgentSlots: readonly ComposerAgentSlotSpec[];
  readonly manualExclusionCount: number;
  readonly totalModelCount: number;
  readonly allowedBenchmarkModels: readonly BenchmarkModelSpec[];
  readonly pickerCandidateModels: readonly BenchmarkModelSpec[];
  readonly effectiveExcludedModelIds: readonly string[];
  readonly lockedExclusions: readonly string[];
  readonly modelAvailability: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly isDagCoordinatorAutoMode: boolean;
  readonly allSlotsAuto: boolean;
  readonly dagCoordinatorSlot: ComposerAgentSlotSpec | undefined;
  readonly dagCoordinatorModel: BenchmarkModelSpec | null;
  readonly dagCoordinatorEffect: string;
  readonly acceptanceDraft: AcceptanceCriteriaDraft;
  readonly disabled: boolean;
  readonly onChangeAcceptanceDraft: (draft: AcceptanceCriteriaDraft) => void;
  readonly onToggleExcludedModel: (modelId: string) => void;
  readonly onToggleExcludedProvider: (
    provider: ModelProviderFamilyTab,
    nextExclude: boolean,
    models: readonly BenchmarkModelSpec[],
  ) => void;
  readonly onToggleAutoAssignAllSlots: () => void;
  readonly onToggleSlotAutoMode: (slotIndex: number) => void;
  readonly onUpdateSlotRole: (slotIndex: number, role: ComposerSlotRole) => void;
  readonly onUpdateSlotModel: (slotIndex: number, modelId: string) => void;
  readonly onUpdateSlotEffect: (slotIndex: number, effect: string) => void;
  readonly onToggleSlotSubagents: (slotIndex: number) => void;
  readonly onSelectCoordinatorModel: (model: BenchmarkModelSpec) => void;
  readonly onSelectCoordinatorEffect: (effect: string) => void;
}

/** DAG-mode per-agent slot configurator, hazard summary, excluded-models drawer, and acceptance editor. */
export function ComposerDagControlsBar({
  modeBurstKey,
  reduceMotion,
  effectiveAgentSlots,
  manualExclusionCount,
  totalModelCount,
  allowedBenchmarkModels,
  pickerCandidateModels,
  effectiveExcludedModelIds,
  lockedExclusions,
  modelAvailability,
  isDagCoordinatorAutoMode,
  allSlotsAuto,
  dagCoordinatorSlot,
  dagCoordinatorModel,
  dagCoordinatorEffect,
  acceptanceDraft,
  disabled,
  onChangeAcceptanceDraft,
  onToggleExcludedModel,
  onToggleExcludedProvider,
  onToggleAutoAssignAllSlots,
  onToggleSlotAutoMode,
  onUpdateSlotRole,
  onUpdateSlotModel,
  onUpdateSlotEffect,
  onToggleSlotSubagents,
  onSelectCoordinatorModel,
  onSelectCoordinatorEffect,
}: ComposerDagControlsBarProps): ReactElement {
  const { t } = useTranslation();
  const [excludedModelsPanelOpen, setExcludedModelsPanelOpen] = useState(false);
  const [slotsPanelOpen, setSlotsPanelOpen] = useState(true);
  const dagHazardCheck = validateDagFileHazards(buildHazardNodesFromSlots(effectiveAgentSlots));

  return (
    <motion.div
      key={`composer-slots-bar-dag-${String(modeBurstKey)}`}
      data-testid="composer-agent-slots-bar"
      data-mode-motion="dag"
      initial={reduceMotion ? false : { opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
      className="dag-mode-wave-surface p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] space-y-2"
    >
      <DagExecutionPreview />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            data-testid="composer-dag-hazard-badge"
            className={
              dagHazardCheck.valid
                ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--link-soft)] text-[var(--link)] font-mono text-[11px] font-semibold'
                : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--error-soft)] text-[var(--error)] font-mono text-[11px] font-semibold'
            }
          >
            <GitBranchIcon className="w-3.5 h-3.5 shrink-0" active burstKey={modeBurstKey} />
            <span>
              {dagHazardCheck.valid
                ? t('composer.dagHazardFree', { waves: dagHazardCheck.waves.length })
                : t('composer.dagHazardConflicts', { count: dagHazardCheck.hazards.length })}
            </span>
          </span>

          <span className="px-2 py-0.5 rounded-lg bg-[var(--card)] border border-[var(--card-border)] text-[11px] text-[var(--muted-foreground)]">
            {t('composer.forgeLeaseAuto')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="composer-excluded-models-toggle"
            aria-expanded={excludedModelsPanelOpen}
            onClick={() => {
              setExcludedModelsPanelOpen((prev) => !prev);
            }}
            className={
              manualExclusionCount > 0
                ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--error)]/40 bg-[var(--error-soft)] text-[11px] font-semibold text-[var(--error)] transition-colors duration-150'
                : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] text-[var(--foreground)] transition-colors duration-150'
            }
          >
            <span>{t('composer.excludedModels', { count: manualExclusionCount })}</span>
            <ChevronDownIcon className="w-3 h-3 shrink-0" />
          </button>

          <button
            type="button"
            data-testid="composer-agent-slots-toggle"
            aria-expanded={slotsPanelOpen}
            onClick={() => {
              setSlotsPanelOpen((prev) => !prev);
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] text-[var(--foreground)] transition-colors duration-150"
          >
            <span>{t('composer.slotSettings', { count: effectiveAgentSlots.length })}</span>
            <ChevronDownIcon className="w-3 h-3 shrink-0" />
          </button>
        </div>
      </div>

      {excludedModelsPanelOpen ? (
        <motion.div
          data-testid="composer-excluded-models-panel"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)]">
            <span>{t('composer.excludedDagHint')}</span>
            <span className="tabular-nums shrink-0">
              {t('composer.allowedCount', {
                allowed: allowedBenchmarkModels.length,
                total: totalModelCount,
              })}
            </span>
          </div>
          <ExcludedModelsPicker
            excludedModelIds={effectiveExcludedModelIds}
            lockedExcludedModelIds={lockedExclusions}
            onToggleModel={(model) => {
              onToggleExcludedModel(model.id);
            }}
            onToggleProvider={onToggleExcludedProvider}
            chipTestIdPrefix="composer-exclude-model-"
            groupTestIdPrefix="composer-excluded-models-group"
            disabled={disabled}
            variant="compact"
            surfaceTone="sidebar"
          />
        </motion.div>
      ) : null}

      {slotsPanelOpen ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5 px-1">
            <span className="text-[11px] text-[var(--muted-foreground)]">
              {t(isDagCoordinatorAutoMode ? 'composer.dagAutoHint' : 'composer.dagManualHint')}
            </span>
            <button
              type="button"
              data-testid="composer-slots-auto-select-btn"
              aria-pressed={isDagCoordinatorAutoMode || allSlotsAuto}
              disabled={disabled}
              onClick={onToggleAutoAssignAllSlots}
              className={
                isDagCoordinatorAutoMode || allSlotsAuto
                  ? 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--foreground)] text-[var(--background)] font-mono text-[11px] font-semibold transition-colors duration-150'
                  : 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] font-mono text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150'
              }
            >
              <AutoSparkIcon className="w-3 h-3 shrink-0" />
              <span>{t(isDagCoordinatorAutoMode ? 'composer.manualSlots' : 'composer.autoSlots')}</span>
            </button>
          </div>

          {isDagCoordinatorAutoMode ? (
            <ComposerDagCoordinatorCard
              slotCount={effectiveAgentSlots.length}
              coordinatorSlot={dagCoordinatorSlot}
              coordinatorModel={dagCoordinatorModel}
              coordinatorEffect={dagCoordinatorEffect}
              pickerCandidateModels={pickerCandidateModels}
              modelAvailability={modelAvailability}
              disabled={disabled}
              onToggleSubagents={onToggleSlotSubagents}
              onSelectModel={onSelectCoordinatorModel}
              onSelectEffect={onSelectCoordinatorEffect}
            />
          ) : (
            <div
              data-testid="composer-agent-slots-list"
              className="max-h-44 overflow-y-auto codex-scroll space-y-1 pr-0.5"
            >
              {effectiveAgentSlots.map((slot, rowIdx) => (
                <ComposerAgentSlotRow
                  key={slot.slotIndex}
                  slot={slot}
                  rowIdx={rowIdx}
                  allowedModels={allowedBenchmarkModels}
                  effectiveExcludedModelIds={effectiveExcludedModelIds}
                  disabled={disabled}
                  onToggleAuto={onToggleSlotAutoMode}
                  onChangeRole={onUpdateSlotRole}
                  onChangeModel={onUpdateSlotModel}
                  onChangeEffect={onUpdateSlotEffect}
                  onToggleSubagents={onToggleSlotSubagents}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}

      <AcceptanceCriteriaEditor
        draft={acceptanceDraft}
        onChange={onChangeAcceptanceDraft}
        disabled={disabled}
        testIdPrefix="composer-acceptance"
      />
    </motion.div>
  );
}
