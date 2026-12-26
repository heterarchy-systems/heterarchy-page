import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { inferCliEngineFromModel } from '../../../api/teamPresetClient';
import type { ModelCatalogSnapshot } from '../../../config/modelCatalog';
import { TW_BTN_SECONDARY, TW_FOCUS_RING, TW_INPUT } from '../../../styles/twTokens';
import { FolderClosedIcon, PlusIcon, TrashIcon } from '../../icons/MonolineIcons';
import {
  STANDARD_REASONING_TIERS,
  formatCatalogModelOptionLabel,
  formatReasoningOptionLabel,
  type ProviderModelGroup,
} from '../agentProfileModelOptions';
import type { PersonaSkillOptionGroups } from '../personaSkillOptions';
import { PersonaSkillOptionGroupsMarkup } from '../PersonaSkillSelectField';
import {
  MAX_TEAM_SEATS,
  isTeamPresetCliEngine,
  type MemberDraft,
  type TeamDraft,
} from './organizationPresetDraft';

export const PRESET_INPUT_CLASS = `${TW_INPUT} focus:border-[var(--link)] ${TW_FOCUS_RING}`;
export const PRESET_SELECT_CLASS = `${PRESET_INPUT_CLASS} cursor-pointer`;

function resolveModelTiers(
  catalog: ModelCatalogSnapshot,
  modelId: string,
): readonly string[] {
  const foundSpec = catalog.modelsById.get(modelId);
  return foundSpec !== undefined && foundSpec.effects.length > 0
    ? foundSpec.effects
    : STANDARD_REASONING_TIERS;
}

function buildModelChangePatch(
  catalog: ModelCatalogSnapshot,
  nextModel: string,
  currentEffort: string,
): Partial<MemberDraft> {
  const spec = catalog.modelsById.get(nextModel);
  const nextTiers = resolveModelTiers(catalog, nextModel);
  const nextEffort = nextTiers.includes(currentEffort)
    ? currentEffort
    : (spec?.defaultEffect ?? nextTiers[0] ?? 'medium');
  return {
    modelId: nextModel,
    cliEngine: spec !== undefined ? spec.provider : inferCliEngineFromModel(null, nextModel),
    reasoningEffort: nextEffort,
  };
}

function MemberRuntimeFields({
  member,
  idPrefix,
  catalog,
  groupedModels,
  onChange,
}: {
  readonly member: MemberDraft;
  readonly idPrefix: string;
  readonly catalog: ModelCatalogSnapshot;
  readonly groupedModels: readonly ProviderModelGroup[];
  readonly onChange: (patch: Partial<MemberDraft>) => void;
}): ReactElement {
  const hasCatalog = catalog.models.length > 0;
  const knownModel = catalog.modelsById.has(member.modelId);
  const tiers = resolveModelTiers(catalog, member.modelId);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
      <div className="sm:col-span-1 space-y-1">
        <label htmlFor={`${idPrefix}-cli`} className="text-[11px] font-medium text-[var(--foreground)]">
          CLI
        </label>
        <select
          id={`${idPrefix}-cli`}
          value={member.cliEngine}
          onChange={(e) => {
            const next = e.target.value;
            if (isTeamPresetCliEngine(next)) {
              onChange({ cliEngine: next });
            }
          }}
          className={PRESET_SELECT_CLASS}
        >
          <option value="claude">claude</option>
          <option value="agy">agy</option>
          <option value="codex">codex</option>
        </select>
      </div>

      <div className="sm:col-span-3 space-y-1">
        <label htmlFor={`${idPrefix}-model`} className="text-[11px] font-medium text-[var(--foreground)]">
          모델
        </label>
        {hasCatalog ? (
          <select
            id={`${idPrefix}-model`}
            value={member.modelId}
            onChange={(e) => {
              onChange(buildModelChangePatch(catalog, e.target.value, member.reasoningEffort));
            }}
            className={PRESET_SELECT_CLASS}
          >
            {!knownModel && member.modelId.length > 0 ? (
              <option value={member.modelId}>{member.modelId}</option>
            ) : null}
            {groupedModels.map((group) => (
              <optgroup key={group.provider} label={group.label}>
                {group.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {formatCatalogModelOptionLabel(m)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        ) : (
          <input
            id={`${idPrefix}-model`}
            type="text"
            value={member.modelId}
            onChange={(e) => {
              const next = e.target.value;
              onChange({ modelId: next, cliEngine: inferCliEngineFromModel(null, next) });
            }}
            className={`${PRESET_INPUT_CLASS} font-mono`}
          />
        )}
      </div>

      <div className="sm:col-span-2 space-y-1">
        <label htmlFor={`${idPrefix}-effort`} className="text-[11px] font-medium text-[var(--foreground)]">
          추론 강도
        </label>
        <select
          id={`${idPrefix}-effort`}
          value={member.reasoningEffort}
          onChange={(e) => { onChange({ reasoningEffort: e.target.value }); }}
          className={PRESET_SELECT_CLASS}
        >
          {!tiers.includes(member.reasoningEffort) && member.reasoningEffort.length > 0 ? (
            <option value={member.reasoningEffort}>{member.reasoningEffort}</option>
          ) : null}
          {tiers.map((tier) => (
            <option key={tier} value={tier}>
              {formatReasoningOptionLabel(tier, catalog)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function MemberFieldsRow({
  member,
  idPrefix,
  testId,
  badgeLabel,
  canRemove,
  catalog,
  groupedModels,
  skillGroups,
  onChange,
  onRemove,
}: {
  readonly member: MemberDraft;
  readonly idPrefix: string;
  readonly testId: string;
  readonly badgeLabel?: string | undefined;
  readonly canRemove?: boolean | undefined;
  readonly catalog: ModelCatalogSnapshot;
  readonly groupedModels: readonly ProviderModelGroup[];
  readonly skillGroups: PersonaSkillOptionGroups;
  readonly onChange: (patch: Partial<MemberDraft>) => void;
  readonly onRemove?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const showHeader = badgeLabel !== undefined || canRemove === true;

  return (
    <div data-testid={testId} className="rounded-xl bg-[var(--secondary)]/45 p-3 space-y-2.5">
      {showHeader ? (
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold text-[var(--muted-foreground)] tabular-nums">
            {badgeLabel ?? ''}
          </span>
          {canRemove === true && onRemove !== undefined ? (
            <button
              type="button"
              aria-label="좌석 제거"
              onClick={onRemove}
              className={`${TW_BTN_SECONDARY} px-2 py-1 text-xs`}
            >
              <TrashIcon className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-name`} className="text-[11px] font-medium text-[var(--foreground)]">
            에이전트 이름
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            value={member.displayName}
            onChange={(e) => { onChange({ displayName: e.target.value }); }}
            placeholder="예: 퀀트 CEO / 거시 분석가"
            className={PRESET_INPUT_CLASS}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-role`} className="text-[11px] font-medium text-[var(--foreground)]">
            역할 라벨
          </label>
          <input
            id={`${idPrefix}-role`}
            type="text"
            value={member.roleLabel}
            onChange={(e) => { onChange({ roleLabel: e.target.value }); }}
            placeholder="예: CEO · 총괄"
            className={PRESET_INPUT_CLASS}
          />
        </div>
      </div>

      <MemberRuntimeFields
        member={member}
        idPrefix={idPrefix}
        catalog={catalog}
        groupedModels={groupedModels}
        onChange={onChange}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-persona`} className="text-[11px] font-medium text-[var(--foreground)]">
            임무 페르소나
          </label>
          <select
            id={`${idPrefix}-persona`}
            value={member.personaSkillId}
            onChange={(e) => { onChange({ personaSkillId: e.target.value }); }}
            className={PRESET_SELECT_CLASS}
          >
            <option value="">{t('admin.profiles.personaSkillUnset')}</option>
            <PersonaSkillOptionGroupsMarkup groups={skillGroups} retainedSkillId={member.personaSkillId} />
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-caps`} className="text-[11px] font-medium text-[var(--foreground)]">
            역량 태그 (쉼표 구분)
          </label>
          <input
            id={`${idPrefix}-caps`}
            type="text"
            value={member.capabilitiesText}
            onChange={(e) => { onChange({ capabilitiesText: e.target.value }); }}
            placeholder="예: orchestrate, research"
            className={`${PRESET_INPUT_CLASS} font-mono`}
          />
        </div>
      </div>
    </div>
  );
}

export function TeamDraftEditor({
  team,
  teamIndex,
  canRemoveTeam,
  catalog,
  groupedModels,
  skillGroups,
  onPatchTeam,
  onRemoveTeam,
  onAddSeat,
  onPatchSeat,
  onRemoveSeat,
}: {
  readonly team: TeamDraft;
  readonly teamIndex: number;
  readonly canRemoveTeam: boolean;
  readonly catalog: ModelCatalogSnapshot;
  readonly groupedModels: readonly ProviderModelGroup[];
  readonly skillGroups: PersonaSkillOptionGroups;
  readonly onPatchTeam: (patch: Partial<Pick<TeamDraft, 'teamName' | 'purpose'>>) => void;
  readonly onRemoveTeam: () => void;
  readonly onAddSeat: () => void;
  readonly onPatchSeat: (seatIdx: number, patch: Partial<MemberDraft>) => void;
  readonly onRemoveSeat: (seatIdx: number) => void;
}): ReactElement {
  const prefix = `org-preset-team-${String(teamIndex)}`;
  return (
    <div
      data-testid={prefix}
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--background)] p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
          <FolderClosedIcon className="w-4 h-4 text-[var(--link)]" />
          <span className="tabular-nums">팀 #{String(teamIndex + 1)}</span>
          <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {team.members.length}명
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {team.members.length < MAX_TEAM_SEATS ? (
            <button type="button" onClick={onAddSeat} className={`${TW_BTN_SECONDARY} text-xs py-1 px-2.5`}>
              <PlusIcon className="w-3 h-3" />
              <span>좌석 추가</span>
            </button>
          ) : null}
          {canRemoveTeam ? (
            <button
              type="button"
              aria-label={`팀 ${String(teamIndex + 1)} 삭제`}
              onClick={onRemoveTeam}
              className={`${TW_BTN_SECONDARY} text-xs py-1 px-2`}
            >
              <TrashIcon className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <label htmlFor={`${prefix}-name`} className="text-[11px] font-medium text-[var(--foreground)]">
            부서 · 팀 이름
          </label>
          <input
            id={`${prefix}-name`}
            type="text"
            value={team.teamName}
            onChange={(e) => { onPatchTeam({ teamName: e.target.value }); }}
            placeholder="예: 정세·매크로 리서치팀"
            className={PRESET_INPUT_CLASS}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${prefix}-purpose`} className="text-[11px] font-medium text-[var(--foreground)]">
            팀 목적
          </label>
          <input
            id={`${prefix}-purpose`}
            type="text"
            value={team.purpose}
            onChange={(e) => { onPatchTeam({ purpose: e.target.value }); }}
            placeholder="부서가 담당하는 핵심 임무"
            className={PRESET_INPUT_CLASS}
          />
        </div>
      </div>

      <div className="space-y-2">
        {team.members.map((member, seatIdx) => (
          <MemberFieldsRow
            key={member.key}
            member={member}
            idPrefix={`${prefix}-seat-${String(seatIdx)}`}
            testId={`${prefix}-seat-${String(seatIdx)}`}
            badgeLabel={`좌석 #${String(seatIdx + 1)}`}
            canRemove={team.members.length > 1}
            catalog={catalog}
            groupedModels={groupedModels}
            skillGroups={skillGroups}
            onChange={(patch) => { onPatchSeat(seatIdx, patch); }}
            onRemove={() => { onRemoveSeat(seatIdx); }}
          />
        ))}
      </div>
    </div>
  );
}
