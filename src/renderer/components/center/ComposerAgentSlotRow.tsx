import type { ReactElement } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import { AutoSparkIcon } from '../icons/MonolineIcons';
import {
  COMPOSER_FIRST_CLASS_ROLES,
  SLOT_ROLE_BADGE_META,
  resolveAllowedBenchmarkModel,
  type ComposerAgentSlotSpec,
  type ComposerSlotRole,
} from './orchestrationPromptBuilders';
import { SubagentPolicyToggle } from './SubagentPolicyToggle';

const SLOT_ROLE_OPTIONS: readonly { readonly value: ComposerSlotRole; readonly label: string }[] =
  COMPOSER_FIRST_CLASS_ROLES.map((role) => ({ value: role, label: role }));

export interface ComposerAgentSlotRowProps {
  readonly slot: ComposerAgentSlotSpec;
  readonly rowIdx: number;
  readonly allowedModels: readonly BenchmarkModelSpec[];
  readonly effectiveExcludedModelIds: readonly string[];
  readonly disabled: boolean;
  readonly onToggleAuto: (slotIndex: number) => void;
  readonly onChangeRole: (slotIndex: number, role: ComposerSlotRole) => void;
  readonly onChangeModel: (slotIndex: number, modelId: string) => void;
  readonly onChangeEffect: (slotIndex: number, effect: string) => void;
  readonly onToggleSubagents: (slotIndex: number) => void;
}

export function ComposerAgentSlotRow({
  slot,
  rowIdx,
  allowedModels,
  effectiveExcludedModelIds,
  disabled,
  onToggleAuto,
  onChangeRole,
  onChangeModel,
  onChangeEffect,
  onToggleSubagents,
}: ComposerAgentSlotRowProps): ReactElement {
  const { t } = useTranslation();
  const slotModel = resolveAllowedBenchmarkModel(slot.modelId, effectiveExcludedModelIds);
  const isSlotAuto = slot.selectionMode === 'auto';

  return (
    <motion.div
      data-testid={`composer-agent-slot-${String(slot.slotIndex)}`}
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{
        duration: 0.2,
        delay: Math.min(rowIdx * 0.03, 0.18),
        ease: [0.22, 1, 0.36, 1],
      }}
      className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-2 py-1 text-xs"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--foreground)] tabular-nums">
          #{String(slot.slotIndex).padStart(2, '0')}
        </span>
        <span
          data-testid={`composer-slot-role-badge-${String(slot.slotIndex)}`}
          className={`rounded-lg px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none ${SLOT_ROLE_BADGE_META[slot.role].badgeClass}`}
        >
          {SLOT_ROLE_BADGE_META[slot.role].shortTag}
        </span>
        <span className="truncate font-mono text-[11px] font-medium text-[var(--foreground)]">
          @{slot.rosterName}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid={`composer-slot-auto-toggle-${String(slot.slotIndex)}`}
          aria-pressed={isSlotAuto}
          aria-label={t('composer.slot.autoAria', { index: slot.slotIndex })}
          disabled={disabled}
          onClick={() => {
            onToggleAuto(slot.slotIndex);
          }}
          className={
            isSlotAuto
              ? 'inline-flex cursor-pointer items-center gap-0.5 rounded-lg bg-[var(--foreground)] px-2 py-0.5 text-[11px] font-semibold text-[var(--background)] transition-colors duration-150'
              : 'inline-flex cursor-pointer items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
          }
        >
          <AutoSparkIcon className="h-3 w-3 shrink-0" />
          <span>{t(isSlotAuto ? 'composer.slot.auto' : 'composer.slot.manual')}</span>
        </button>

        <select
          data-testid={`composer-slot-role-${String(slot.slotIndex)}`}
          aria-label={t('composer.slot.roleAria', { index: slot.slotIndex })}
          disabled={disabled}
          value={slot.role}
          onChange={(event) => {
            const nextRole = SLOT_ROLE_OPTIONS.find(
              (opt) => opt.value === event.currentTarget.value,
            )?.value;
            if (nextRole !== undefined) {
              onChangeRole(slot.slotIndex, nextRole);
            }
          }}
          className="rounded-xl border border-[var(--border)] bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
        >
          {SLOT_ROLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          data-testid={`composer-slot-model-${String(slot.slotIndex)}`}
          aria-label={t('composer.slot.modelAria', { index: slot.slotIndex })}
          disabled={disabled}
          value={slotModel.id}
          onChange={(event) => {
            onChangeModel(slot.slotIndex, event.currentTarget.value);
          }}
          className="rounded-xl border border-[var(--border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
        >
          {allowedModels.map((model) => (
            <option key={model.id} value={model.id}>
              {model.displayName} · {model.strengthLabel} ({model.provider.toUpperCase()})
            </option>
          ))}
        </select>

        <select
          data-testid={`composer-slot-effect-${String(slot.slotIndex)}`}
          aria-label={t('composer.slot.effectAria', { index: slot.slotIndex })}
          disabled={disabled}
          value={slot.effect}
          onChange={(event) => {
            onChangeEffect(slot.slotIndex, event.currentTarget.value);
          }}
          className="rounded-xl border border-[var(--border)] bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
        >
          {slotModel.effects.map((eff) => (
            <option key={eff} value={eff}>
              {formatNativeEffectTitle(eff)}
            </option>
          ))}
        </select>

        <SubagentPolicyToggle
          role={slot.role}
          enabled={slot.allowSubagents === true}
          disabled={disabled}
          size="xs"
          testId={`composer-slot-subagents-${String(slot.slotIndex)}`}
          ariaLabel={t('composer.slot.subagentsAria', { index: slot.slotIndex })}
          onToggle={() => {
            onToggleSubagents(slot.slotIndex);
          }}
        />
      </div>
    </motion.div>
  );
}
