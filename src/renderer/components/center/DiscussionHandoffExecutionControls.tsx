import type { ReactElement } from 'react';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  BENCHMARK_MODELS,
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import {
  AntigravityBadgeIcon, AutoSparkIcon, CheckIcon, ChevronDownIcon, CloseIcon, CodexBadgeIcon, ShieldIcon,
} from '../icons/MonolineIcons';
import type { ApprovalMode } from '../types/uiModels';
import { ModelEffectPicker } from './ModelEffectPicker';
import {
  isModelExcluded, resolveAllowedBenchmarkModel, type ComposerAgentSlotSpec, type ComposerSlotRole,
} from './orchestrationPromptBuilders';
import { SubagentPolicyToggle } from './SubagentPolicyToggle';

const SLOT_ROLE_OPTIONS: readonly { readonly value: ComposerSlotRole; readonly label: string }[] = [
  { value: 'COORDINATOR', label: 'COORDINATOR' },
  { value: 'WORKER', label: 'WORKER' },
  { value: 'VERIFIER', label: 'VERIFIER' },
];

const PROVIDER_POOL_GROUPS: readonly {
  readonly provider: ModelProviderFamilyTab;
  readonly label: string;
  readonly models: readonly BenchmarkModelSpec[];
}[] = [
  { provider: 'codex', label: 'Codex', models: BENCHMARK_MODELS.filter((m) => m.provider === 'codex') },
  { provider: 'agy', label: 'AGY', models: BENCHMARK_MODELS.filter((m) => m.provider === 'agy') },
];

function approvalModeLabel(mode: ApprovalMode): string {
  switch (mode) {
    case 'approve_for_me':
      return 'Approve for me';
    case 'ask_for_approval':
      return 'Ask for approval';
    case 'full_access':
      return 'Full access';
  }
}

interface ModelPoolChipProps {
  readonly model: BenchmarkModelSpec;
  readonly included: boolean;
  readonly locked: boolean;
  readonly disabled: boolean;
  readonly onToggle: (modelId: string) => void;
}

function ModelPoolChip({ model, included, locked, disabled, onToggle }: ModelPoolChipProps): ReactElement {
  return (
    <button
      type="button"
      data-testid={`handoff-allow-model-${model.id}`}
      aria-pressed={included}
      aria-label={`모델 사용 ${model.displayName}`}
      disabled={disabled || locked}
      title={`${model.displayName} · ${model.strengthLabel}`}
      onClick={() => { onToggle(model.id); }}
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1 font-mono text-[11px] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
        included
          ? 'border-[var(--border)] bg-[var(--card)] font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]'
          : 'border-[var(--border)]/50 bg-transparent text-[var(--muted-foreground)] opacity-60 hover:opacity-100'
      }`}
    >
      {included ? (
        <CheckIcon className="size-3 shrink-0 text-[var(--success)]" />
      ) : (
        <span className="size-3 shrink-0 rounded-full border border-[var(--border)]" />
      )}
      <span>{model.displayName}</span>
    </button>
  );
}

export interface HandoffAllowedModelsPanelProps {
  readonly executionMode: 'dag' | 'swarm';
  readonly effectiveExcludedModelIds: readonly string[];
  readonly lockedExcludedModelIds: readonly string[];
  readonly manualExclusionCount: number;
  readonly disabled: boolean;
  readonly onToggleModel: (modelId: string) => void;
  readonly onAllowAllModels: () => void;
}

export function HandoffAllowedModelsPanel({
  executionMode, effectiveExcludedModelIds, lockedExcludedModelIds,
  manualExclusionCount, disabled, onToggleModel, onAllowAllModels,
}: HandoffAllowedModelsPanelProps): ReactElement {
  const visibleGroups = PROVIDER_POOL_GROUPS.filter((group) =>
    group.models.some((m) => !isModelExcluded(m.id, lockedExcludedModelIds)),
  );
  const groupsToRender = visibleGroups.length > 0 ? visibleGroups : PROVIDER_POOL_GROUPS;

  return (
    <div data-testid="discussion-handoff-model-pool-panel" className="space-y-2.5 border-b border-[var(--border)]/50 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)]">
        <span>
          {executionMode === 'swarm'
            ? '선택된 모델 풀 안에서 Coordinator가 작업에 필요한 워커·검증자를 자율 투입합니다.'
            : '선택된 모델 풀 안에서 Coordinator가 하위 Wave의 역할·모델·추론 강도를 자율 편성합니다.'}
        </span>
        {manualExclusionCount > 0 ? (
          <button
            type="button"
            data-testid="handoff-allow-all-models-btn"
            disabled={disabled}
            onClick={onAllowAllModels}
            className="cursor-pointer rounded-full bg-[var(--secondary)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--border)]/60 disabled:opacity-45"
          >
            전체 선택 복원
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {groupsToRender.map((group) => {
          const unlockedModels = group.models.filter((m) => !isModelExcluded(m.id, lockedExcludedModelIds));
          const enabledCount = unlockedModels.filter((m) => !isModelExcluded(m.id, effectiveExcludedModelIds)).length;

          return (
            <div
              key={group.provider}
              data-testid={`handoff-allowed-models-group-${group.provider}`}
              className="space-y-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-2.5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--card-border)] pb-1.5">
                <div className="inline-flex min-w-0 items-center gap-1.5">
                  {group.provider === 'codex' ? (
                    <CodexBadgeIcon className="size-3.5 shrink-0 text-[var(--foreground)]" />
                  ) : (
                    <AntigravityBadgeIcon className="size-3.5 shrink-0 text-[var(--foreground)]" />
                  )}
                  <span className="font-mono text-[11px] font-semibold text-[var(--foreground)]">{group.label}</span>
                </div>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                  사용 {String(enabledCount)}/{String(unlockedModels.length)}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {group.models.map((model) => (
                  <ModelPoolChip
                    key={model.id}
                    model={model}
                    included={!isModelExcluded(model.id, effectiveExcludedModelIds)}
                    locked={isModelExcluded(model.id, lockedExcludedModelIds)}
                    disabled={disabled}
                    onToggle={onToggleModel}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface HandoffDagSlotRowProps {
  readonly slot: ComposerAgentSlotSpec;
  readonly allowedModels: readonly BenchmarkModelSpec[];
  readonly effectiveExcludedModelIds: readonly string[];
  readonly disabled: boolean;
  readonly onToggleAuto: (slotIndex: number) => void;
  readonly onChangeRole: (slotIndex: number, role: ComposerSlotRole) => void;
  readonly onChangeModel: (slotIndex: number, modelId: string) => void;
  readonly onChangeEffect: (slotIndex: number, effect: string) => void;
  readonly onToggleSubagents?: ((slotIndex: number) => void) | undefined;
}

function HandoffDagSlotRow({
  slot, allowedModels, effectiveExcludedModelIds, disabled,
  onToggleAuto, onChangeRole, onChangeModel, onChangeEffect, onToggleSubagents,
}: HandoffDagSlotRowProps): ReactElement {
  const slotModel = resolveAllowedBenchmarkModel(slot.modelId, effectiveExcludedModelIds);
  const isSlotAuto = slot.selectionMode === 'auto';

  return (
    <div
      data-testid={`handoff-slot-row-${String(slot.slotIndex)}`}
      className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="font-mono text-[11px] font-semibold text-[var(--muted-foreground)] tabular-nums">
          #{String(slot.slotIndex).padStart(2, '0')}
        </span>
        <span className="truncate font-mono text-[11px] font-medium text-[var(--foreground)]">
          @{slot.rosterName}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-pressed={isSlotAuto}
          aria-label={`Slot ${String(slot.slotIndex)} 자동 선택`}
          disabled={disabled}
          onClick={() => { onToggleAuto(slot.slotIndex); }}
          className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] transition-colors duration-150 ${
            isSlotAuto
              ? 'bg-[var(--foreground)] font-semibold text-[var(--background)]'
              : 'bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
          }`}
        >
          <AutoSparkIcon className="size-3 shrink-0" />
          <span>{isSlotAuto ? '자동' : '수동'}</span>
        </button>

        <select
          aria-label={`Slot ${String(slot.slotIndex)} role`}
          disabled={disabled}
          value={slot.role}
          onChange={(event) => {
            const nextRole = SLOT_ROLE_OPTIONS.find((opt) => opt.value === event.currentTarget.value)?.value;
            if (nextRole !== undefined) {
              onChangeRole(slot.slotIndex, nextRole);
            }
          }}
          className="border-0 border-b border-[var(--border)]/70 bg-transparent px-1 py-0.5 font-mono text-[11px] text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
        >
          {SLOT_ROLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>

        <select
          aria-label={`Slot ${String(slot.slotIndex)} model`}
          disabled={disabled}
          value={slotModel.id}
          onChange={(event) => { onChangeModel(slot.slotIndex, event.currentTarget.value); }}
          className="border-0 border-b border-[var(--border)]/70 bg-transparent px-1 py-0.5 font-mono text-[11px] text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
        >
          {allowedModels.map((m) => (
            <option key={m.id} value={m.id}>{m.displayName}</option>
          ))}
        </select>

        <select
          aria-label={`Slot ${String(slot.slotIndex)} effect`}
          disabled={disabled}
          value={slot.effect}
          onChange={(event) => { onChangeEffect(slot.slotIndex, event.currentTarget.value); }}
          className="border-0 border-b border-[var(--border)]/70 bg-transparent px-1 py-0.5 font-mono text-[11px] text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
        >
          {slotModel.effects.map((eff) => (
            <option key={eff} value={eff}>{formatNativeEffectTitle(eff)}</option>
          ))}
        </select>

        {onToggleSubagents !== undefined ? (
          <SubagentPolicyToggle
            role={slot.role}
            enabled={slot.allowSubagents === true}
            disabled={disabled}
            size="xs"
            testId={`handoff-slot-subagents-${String(slot.slotIndex)}`}
            ariaLabel={`Slot ${String(slot.slotIndex)} 서브에이전트 허용`}
            onToggle={() => { onToggleSubagents(slot.slotIndex); }}
          />
        ) : null}
      </div>
    </div>
  );
}

export interface HandoffDagSlotsPanelProps {
  readonly slots: readonly ComposerAgentSlotSpec[];
  readonly allowedModels: readonly BenchmarkModelSpec[];
  readonly effectiveExcludedModelIds: readonly string[];
  readonly allSlotsAuto: boolean;
  readonly disabled: boolean;
  readonly onToggleAutoAll: () => void;
  readonly onToggleSlotAuto: (slotIndex: number) => void;
  readonly onChangeSlotRole: (slotIndex: number, role: ComposerSlotRole) => void;
  readonly onChangeSlotModel: (slotIndex: number, modelId: string) => void;
  readonly onChangeSlotEffect: (slotIndex: number, effect: string) => void;
  readonly onToggleSlotSubagents?: ((slotIndex: number) => void) | undefined;
}

export function HandoffDagSlotsPanel({
  slots, allowedModels, effectiveExcludedModelIds, allSlotsAuto, disabled,
  onToggleAutoAll, onToggleSlotAuto, onChangeSlotRole, onChangeSlotModel, onChangeSlotEffect, onToggleSlotSubagents,
}: HandoffDagSlotsPanelProps): ReactElement {
  return (
    <div data-testid="discussion-handoff-slots-panel" className="space-y-2.5 border-b border-[var(--border)]/50 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-[var(--muted-foreground)]">
          DAG 단계별 슬롯의 역할·모델·추론 강도를 직접 지정하거나 역할 특성에 맞춰 자동 배정합니다.
        </span>

        <button
          type="button"
          data-testid="discussion-handoff-auto-select-btn"
          aria-pressed={allSlotsAuto}
          disabled={disabled}
          onClick={onToggleAutoAll}
          className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[11px] font-medium transition-colors duration-150 ${
            allSlotsAuto
              ? 'bg-[var(--foreground)] font-semibold text-[var(--background)]'
              : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
          }`}
        >
          <AutoSparkIcon className="size-3 shrink-0" />
          <span>{allSlotsAuto ? '역할·특성 자동 선택 켜짐' : '역할·특성 자동 선택'}</span>
        </button>
      </div>

      <div className="codex-scroll max-h-48 divide-y divide-[var(--border)]/40 overflow-y-auto pr-1">
        {slots.map((slot) => (
          <HandoffDagSlotRow
            key={slot.slotIndex}
            slot={slot}
            allowedModels={allowedModels}
            effectiveExcludedModelIds={effectiveExcludedModelIds}
            disabled={disabled}
            onToggleAuto={onToggleSlotAuto}
            onChangeRole={onChangeSlotRole}
            onChangeModel={onChangeSlotModel}
            onChangeEffect={onChangeSlotEffect}
            onToggleSubagents={onToggleSlotSubagents}
          />
        ))}
      </div>
    </div>
  );
}

export interface HandoffCoordinatorAndPoolBarProps {
  readonly executionMode: 'dag' | 'swarm';
  readonly agentCount: number;
  readonly coordinatorModel: BenchmarkModelSpec;
  readonly coordinatorEffect: string;
  readonly allowedModels: readonly BenchmarkModelSpec[];
  readonly unlockedPoolCount: number;
  readonly manualExclusionCount: number;
  readonly modelPoolExpanded: boolean;
  readonly approvalMode: ApprovalMode;
  readonly equippedSkillIds: readonly string[];
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly disabled: boolean;
  readonly launching: boolean;
  readonly onSelectCoordinatorModel: (model: BenchmarkModelSpec) => void;
  readonly onSelectCoordinatorEffect: (effect: string) => void;
  readonly onCycleApproval: () => void;
  readonly onToggleModelPool: () => void;
  readonly onRemoveSkill: (skillId: string) => void;
  readonly coordinatorAllowSubagents?: boolean | undefined;
  readonly onToggleCoordinatorSubagents?: (() => void) | undefined;
}

function resolveShieldIconColorClass(mode: ApprovalMode): string {
  if (mode === 'full_access') {
    return 'size-3 shrink-0 text-[var(--full-access-purple)]';
  }
  return mode === 'approve_for_me'
    ? 'size-3 shrink-0 text-[var(--link)]'
    : 'size-3 shrink-0 text-[var(--muted-foreground)]';
}

export function HandoffCoordinatorAndPoolBar({
  executionMode, agentCount, coordinatorModel, coordinatorEffect, allowedModels,
  unlockedPoolCount, manualExclusionCount, modelPoolExpanded, approvalMode, equippedSkillIds,
  modelAvailability, disabled, launching, onSelectCoordinatorModel, onSelectCoordinatorEffect,
  onCycleApproval, onToggleModelPool, onRemoveSkill, coordinatorAllowSubagents, onToggleCoordinatorSubagents,
}: HandoffCoordinatorAndPoolBarProps): ReactElement {
  const isSwarm = executionMode === 'swarm';
  const pickerPrefix = isSwarm ? 'handoff-exec-' : 'handoff-dag-coordinator-';
  const pickerAriaLabel = isSwarm
    ? 'Swarm Coordinator 모델 및 추론 수준 선택'
    : 'DAG Coordinator 모델 및 추론 수준 선택';
  const isFullAccess = approvalMode === 'full_access';

  return (
    <div data-testid="discussion-handoff-coordinator-strip" className="space-y-2 border-b border-[var(--border)]/50 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[var(--foreground)]">Coordinator 모델</span>

          <ModelEffectPicker
            activeModel={coordinatorModel}
            activeEffect={coordinatorEffect}
            allowedModels={allowedModels}
            modelAvailability={modelAvailability}
            allowFastMode={false}
            size="md"
            popoverPlacement="bottom-left"
            testIdPrefix={pickerPrefix}
            triggerAriaLabel={pickerAriaLabel}
            disabled={disabled}
            onSelectModel={onSelectCoordinatorModel}
            onRequestEffectChange={onSelectCoordinatorEffect}
            onResetEffect={() => { onSelectCoordinatorEffect(coordinatorModel.defaultEffect); }}
          />

          <span className="text-[11px] text-[var(--muted-foreground)]">
            {isSwarm
              ? `최대 ${String(agentCount)}인 범위에서 워커·검증자 자율 편성`
              : `최대 ${String(agentCount)}인 범위에서 Coordinator가 하위 단계 자율 편성`}
          </span>

          <button
            type="button"
            data-testid="handoff-approval-mode-button"
            data-approval-mode={approvalMode}
            data-full-access={isFullAccess ? 'true' : 'false'}
            aria-label={`Approval mode: ${approvalModeLabel(approvalMode)}`}
            disabled={launching}
            onClick={onCycleApproval}
            className={
              isFullAccess
                ? 'full-access-shield-pill inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--full-access-purple-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--full-access-purple)] transition-colors duration-150 disabled:opacity-45'
                : 'inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45'
            }
          >
            <ShieldIcon className={resolveShieldIconColorClass(approvalMode)} />
            <span>{approvalModeLabel(approvalMode)}</span>
          </button>

          {onToggleCoordinatorSubagents !== undefined ? (
            <SubagentPolicyToggle
              role="COORDINATOR"
              enabled={coordinatorAllowSubagents === true}
              disabled={disabled}
              size="sm"
              testId="handoff-coordinator-subagents-toggle"
              ariaLabel="Coordinator 서브에이전트 허용"
              onToggle={onToggleCoordinatorSubagents}
            />
          ) : null}
        </div>

        <button
          type="button"
          data-testid="discussion-handoff-model-pool-toggle"
          aria-expanded={modelPoolExpanded}
          onClick={onToggleModelPool}
          className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors duration-150 ${
            manualExclusionCount > 0
              ? 'bg-[var(--secondary)] font-semibold text-[var(--foreground)]'
              : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
          }`}
        >
          <span>사용할 모델 ({String(allowedModels.length)}/{String(unlockedPoolCount)})</span>
          <ChevronDownIcon className={`size-3 shrink-0 transition-transform duration-150 ${modelPoolExpanded ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {equippedSkillIds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">첨부 스킬</span>
          {equippedSkillIds.map((skillId) => (
            <span
              key={skillId}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
            >
              <span>${skillId}</span>
              <button
                type="button"
                aria-label={`Remove skill ${skillId}`}
                disabled={launching}
                onClick={() => { onRemoveSkill(skillId); }}
                className="cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--foreground)] disabled:opacity-45"
              >
                <CloseIcon className="size-3" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
