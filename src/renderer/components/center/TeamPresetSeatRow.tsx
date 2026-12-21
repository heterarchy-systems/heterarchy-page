import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { inferCliEngineFromModel } from '../../api/teamPresetClient';
import type { TeamPresetCliEngine } from '../../api/teamPresetTypes';
import type { ModelCatalogSnapshot } from '../../config/modelCatalog';
import { TW_BTN_SECONDARY, TW_FOCUS_RING, TW_INPUT } from '../../styles/twTokens';
import { TrashIcon } from '../icons/MonolineIcons';
import {
  STANDARD_REASONING_TIERS,
  formatCatalogModelOptionLabel,
  formatReasoningOptionLabel,
  type ProviderModelGroup,
} from './agentProfileModelOptions';
import { PersonaSkillOptionGroupsMarkup } from './PersonaSkillSelectField';
import type { PersonaSkillOptionGroups } from './personaSkillOptions';

export interface SeatDraft {
  readonly key: string;
  readonly displayName: string;
  readonly roleLabel: string;
  readonly cliEngine: TeamPresetCliEngine;
  readonly modelId: string;
  readonly reasoningEffort: string;
  readonly personaSkillId: string;
  readonly capabilitiesText: string;
}

interface TeamPresetSeatRowProps {
  readonly seat: SeatDraft;
  readonly index: number;
  readonly canRemove: boolean;
  readonly catalog: ModelCatalogSnapshot;
  readonly groupedModels: readonly ProviderModelGroup[];
  readonly skillGroups: PersonaSkillOptionGroups;
  readonly onChange: (patch: Partial<SeatDraft>) => void;
  readonly onRemove: () => void;
}

const INPUT_CLASS = `${TW_INPUT} focus:border-[var(--link)] ${TW_FOCUS_RING}`;
const SELECT_CLASS = `${INPUT_CLASS} cursor-pointer`;

function resolveReasoningTiers(catalog: ModelCatalogSnapshot, modelId: string): readonly string[] {
  const found = catalog.modelsById.get(modelId);
  return found !== undefined && found.effects.length > 0 ? found.effects : STANDARD_REASONING_TIERS;
}

export function TeamPresetSeatRow({
  seat,
  index,
  canRemove,
  catalog,
  groupedModels,
  skillGroups,
  onChange,
  onRemove,
}: TeamPresetSeatRowProps): ReactElement {
  const { t } = useTranslation();
  const hasCatalog = catalog.models.length > 0;
  const knownInCatalog = catalog.modelsById.has(seat.modelId);
  const reasoningTiers = resolveReasoningTiers(catalog, seat.modelId);
  const idPrefix = `team-preset-seat-${String(index)}`;

  const handleModelSelect = (nextModelId: string): void => {
    const spec = catalog.modelsById.get(nextModelId);
    const nextTiers = spec !== undefined && spec.effects.length > 0 ? spec.effects : STANDARD_REASONING_TIERS;
    const nextReasoning = nextTiers.includes(seat.reasoningEffort)
      ? seat.reasoningEffort
      : (spec?.defaultEffect ?? nextTiers[0] ?? 'medium');
    onChange({
      modelId: nextModelId,
      cliEngine: spec !== undefined ? spec.provider : inferCliEngineFromModel(null, nextModelId),
      reasoningEffort: nextReasoning,
    });
  };

  return (
    <div
      data-testid={`team-preset-seat-${String(index)}`}
      className="rounded-xl bg-[var(--secondary)]/50 p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-semibold text-[var(--muted-foreground)] tabular-nums">
          #{String(index + 1)}
        </span>
        {canRemove ? (
          <button
            type="button"
            aria-label={t('admin.teamPresets.removeSeatAria', { index: index + 1 })}
            onClick={onRemove}
            className={`${TW_BTN_SECONDARY} px-2 py-1 text-xs`}
          >
            <TrashIcon className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-name`} className="text-xs font-medium text-[var(--foreground)]">
            {t('admin.teamPresets.seatDisplayName')}
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            value={seat.displayName}
            onChange={(e) => { onChange({ displayName: e.target.value }); }}
            placeholder={t('admin.teamPresets.seatDisplayNamePlaceholder')}
            className={INPUT_CLASS}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-role`} className="text-xs font-medium text-[var(--foreground)]">
            {t('admin.teamPresets.seatRole')}
          </label>
          <input
            id={`${idPrefix}-role`}
            type="text"
            value={seat.roleLabel}
            onChange={(e) => { onChange({ roleLabel: e.target.value }); }}
            placeholder={t('admin.teamPresets.seatRolePlaceholder')}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
        <div className="sm:col-span-3 space-y-1">
          <label htmlFor={`${idPrefix}-model`} className="text-xs font-medium text-[var(--foreground)]">
            {t('admin.teamPresets.seatModel')}
          </label>
          {hasCatalog ? (
            <select
              id={`${idPrefix}-model`}
              value={seat.modelId}
              onChange={(e) => { handleModelSelect(e.target.value); }}
              className={SELECT_CLASS}
            >
              {!knownInCatalog && seat.modelId.length > 0 ? (
                <option value={seat.modelId}>{seat.modelId}</option>
              ) : null}
              {groupedModels.map((group) => (
                <optgroup key={group.provider} label={group.label}>
                  {group.models.map((model) => (
                    <option key={model.id} value={model.id}>
                      {formatCatalogModelOptionLabel(model)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          ) : (
            <input
              id={`${idPrefix}-model`}
              type="text"
              value={seat.modelId}
              onChange={(e) => {
                const next = e.target.value;
                onChange({ modelId: next, cliEngine: inferCliEngineFromModel(null, next) });
              }}
              className={`${INPUT_CLASS} font-mono`}
            />
          )}
        </div>

        <div className="sm:col-span-2 space-y-1">
          <label htmlFor={`${idPrefix}-effort`} className="text-xs font-medium text-[var(--foreground)]">
            {t('admin.teamPresets.seatReasoning')}
          </label>
          <select
            id={`${idPrefix}-effort`}
            value={seat.reasoningEffort}
            onChange={(e) => { onChange({ reasoningEffort: e.target.value }); }}
            className={SELECT_CLASS}
          >
            {!reasoningTiers.includes(seat.reasoningEffort) && seat.reasoningEffort.length > 0 ? (
              <option value={seat.reasoningEffort}>{seat.reasoningEffort}</option>
            ) : null}
            {reasoningTiers.map((tier) => (
              <option key={tier} value={tier}>
                {formatReasoningOptionLabel(tier, catalog)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-persona`} className="text-xs font-medium text-[var(--foreground)]">
            {t('admin.teamPresets.seatPersona')}
          </label>
          <select
            id={`${idPrefix}-persona`}
            value={seat.personaSkillId}
            onChange={(e) => { onChange({ personaSkillId: e.target.value }); }}
            className={SELECT_CLASS}
          >
            <option value="">{t('admin.profiles.personaSkillUnset')}</option>
            <PersonaSkillOptionGroupsMarkup groups={skillGroups} retainedSkillId={seat.personaSkillId} />
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-caps`} className="text-xs font-medium text-[var(--foreground)]">
            {t('admin.teamPresets.seatCapabilities')}
          </label>
          <input
            id={`${idPrefix}-caps`}
            type="text"
            value={seat.capabilitiesText}
            onChange={(e) => { onChange({ capabilitiesText: e.target.value }); }}
            className={INPUT_CLASS}
          />
        </div>
      </div>
    </div>
  );
}
