import {
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type SubmitEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { deriveOrganizationPresetId } from '../../../api/organizationPresetClient';
import type {
  OrganizationPresetTeamSpec,
  UpsertOrganizationPresetInput,
} from '../../../api/organizationPresetTypes';
import { inferCliEngineFromModel } from '../../../api/teamPresetClient';
import type {
  TeamPresetCliEngine,
  TeamPresetItem,
  TeamPresetMemberSpec,
} from '../../../api/teamPresetTypes';
import {
  isRetiredBenchmarkModelId,
  useModelCatalog,
  type ModelCatalogSnapshot,
} from '../../../config/modelCatalog';
import {
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_FOCUS_RING,
  TW_INPUT,
  TW_MODAL_BACKDROP,
} from '../../../styles/twTokens';
import {
  CloseIcon,
  DownloadFileIcon,
  FolderClosedIcon,
  PlusIcon,
  ShieldIcon,
  TrashIcon,
} from '../../icons/MonolineIcons';
import type { WorkspaceSkillView } from '../../types/uiModels';
import {
  STANDARD_REASONING_TIERS,
  formatCatalogModelOptionLabel,
  formatReasoningOptionLabel,
  groupCatalogModelsByProvider,
  type ProviderModelGroup,
} from '../agentProfileModelOptions';
import {
  buildPersonaSkillOptionGroups,
  isValidPersonaSkillId,
  normalizePersonaSkillId,
  type PersonaSkillOptionGroups,
} from '../personaSkillOptions';
import { PersonaSkillOptionGroupsMarkup } from '../PersonaSkillSelectField';

interface OrganizationPresetModalProps {
  readonly mode: 'create' | 'edit';
  readonly initialPreset?: UpsertOrganizationPresetInput | undefined;
  readonly savedTeamPresets?: readonly TeamPresetItem[] | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly onSubmit: (input: UpsertOrganizationPresetInput) => Promise<void>;
  readonly onClose: () => void;
}

interface MemberDraft {
  readonly key: string;
  readonly displayName: string;
  readonly roleLabel: string;
  readonly cliEngine: TeamPresetCliEngine;
  readonly modelId: string;
  readonly reasoningEffort: string;
  readonly personaSkillId: string;
  readonly capabilitiesText: string;
}

interface TeamDraft {
  readonly key: string;
  readonly teamName: string;
  readonly purpose: string;
  readonly members: readonly MemberDraft[];
}

const MAX_TEAMS = 4;
const MAX_TEAM_SEATS = 8;
const INPUT_CLASS = `${TW_INPUT} focus:border-[var(--link)] ${TW_FOCUS_RING}`;
const SELECT_CLASS = `${INPUT_CLASS} cursor-pointer`;

function makeMemberDraft(
  key: string,
  modelId: string,
  effort: string,
  defaults?: Partial<Pick<MemberDraft, 'displayName' | 'roleLabel' | 'personaSkillId' | 'capabilitiesText'>>,
): MemberDraft {
  return {
    key,
    displayName: defaults?.displayName ?? '',
    roleLabel: defaults?.roleLabel ?? '',
    cliEngine: inferCliEngineFromModel(null, modelId),
    modelId,
    reasoningEffort: effort,
    personaSkillId: defaults?.personaSkillId ?? '',
    capabilitiesText: defaults?.capabilitiesText ?? '',
  };
}

function toMemberDraft(key: string, spec: TeamPresetMemberSpec): MemberDraft {
  return {
    key,
    displayName: spec.displayName,
    roleLabel: spec.roleLabel,
    cliEngine: spec.cliEngine,
    modelId: spec.modelId,
    reasoningEffort: spec.reasoningEffort,
    personaSkillId: spec.personaSkillId ?? '',
    capabilitiesText: spec.baseCapabilities.join(', '),
  };
}

function makeEmptyTeam(key: string, defaultModel: string, defaultEffort: string): TeamDraft {
  return {
    key,
    teamName: '',
    purpose: '',
    members: [
      makeMemberDraft(`${key}-m0`, defaultModel, defaultEffort),
      makeMemberDraft(`${key}-m1`, defaultModel, defaultEffort),
    ],
  };
}

function isBlankStarterTeam(team: TeamDraft): boolean {
  return (
    team.teamName.trim().length === 0 &&
    team.purpose.trim().length === 0 &&
    team.members.every((m) => m.displayName.trim().length === 0 && m.roleLabel.trim().length === 0)
  );
}

function resolveInitialOrchestrator(
  initialPreset: UpsertOrganizationPresetInput | undefined,
  fallbackModel: string,
  fallbackEffort: string,
  hasCeoSkill: boolean,
): MemberDraft {
  if (initialPreset !== undefined) {
    return toMemberDraft('orch', initialPreset.orchestrator);
  }
  return makeMemberDraft('orch', fallbackModel, fallbackEffort, {
    displayName: 'CEO 오케스트레이터',
    roleLabel: 'CEO · 조직 총괄',
    personaSkillId: hasCeoSkill ? 'persona-quant-ceo' : '',
    capabilitiesText: 'orchestrate',
  });
}

function resolveInitialTeams(
  initialPreset: UpsertOrganizationPresetInput | undefined,
  fallbackModel: string,
  fallbackEffort: string,
): readonly TeamDraft[] {
  if (initialPreset !== undefined && initialPreset.teams.length > 0) {
    return initialPreset.teams.map((team, idx) => ({
      key: `team-${String(idx)}`,
      teamName: team.team_name,
      purpose: team.purpose,
      members: team.members.map((m, mIdx) =>
        toMemberDraft(`team-${String(idx)}-m${String(mIdx)}`, m),
      ),
    }));
  }
  return [makeEmptyTeam('team-0', fallbackModel, fallbackEffort)];
}

function importTeamIntoList(
  prev: readonly TeamDraft[],
  chosen: TeamPresetItem,
  seq: number,
): readonly TeamDraft[] {
  const imported: TeamDraft = {
    key: `team-import-${String(seq)}`,
    teamName: chosen.displayName,
    purpose: chosen.description,
    members: chosen.members.map((m, idx) =>
      toMemberDraft(`team-import-${String(seq)}-m${String(idx)}`, m),
    ),
  };
  if (prev.length === 1 && prev[0] !== undefined && isBlankStarterTeam(prev[0])) {
    return [imported];
  }
  return prev.length >= MAX_TEAMS ? prev : [...prev, imported];
}

function updateTeamAt(
  prev: readonly TeamDraft[],
  teamIdx: number,
  updater: (team: TeamDraft) => TeamDraft,
): readonly TeamDraft[] {
  return prev.map((tItem, i) => (i === teamIdx ? updater(tItem) : tItem));
}

function canImportTeamSlot(teams: readonly TeamDraft[]): boolean {
  const firstTeam = teams[0];
  return (
    teams.length < MAX_TEAMS ||
    (teams.length === 1 && firstTeam !== undefined && isBlankStarterTeam(firstTeam))
  );
}

function validateMemberDraft(
  member: MemberDraft,
  retiredMsg: (model: string) => string,
): { readonly ok: true; readonly spec: TeamPresetMemberSpec } | { readonly ok: false; readonly error: string } {
  const displayName = member.displayName.trim();
  const roleLabel = member.roleLabel.trim();
  const modelId = member.modelId.trim();
  const reasoningEffort = member.reasoningEffort.trim();
  if (!displayName || !roleLabel || !modelId || !reasoningEffort) {
    return { ok: false, error: '모든 구성원의 이름, 역할, 모델, 추론 강도를 입력해 주세요.' };
  }
  if (isRetiredBenchmarkModelId(modelId)) {
    return { ok: false, error: retiredMsg(modelId) };
  }
  const persona = normalizePersonaSkillId(member.personaSkillId);
  if (persona !== null && !isValidPersonaSkillId(persona)) {
    return { ok: false, error: '유효하지 않은 페르소나 스킬 ID 형식입니다.' };
  }
  return {
    ok: true,
    spec: {
      displayName,
      roleLabel,
      cliEngine: member.cliEngine,
      modelId,
      reasoningEffort,
      personaSkillId: persona,
      baseCapabilities: member.capabilitiesText
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0),
    },
  };
}

function buildOrgPresetInput(
  presetId: string,
  displayName: string,
  description: string,
  purpose: string,
  orchestrator: MemberDraft,
  teams: readonly TeamDraft[],
  retiredMsg: (model: string) => string,
): { readonly ok: true; readonly input: UpsertOrganizationPresetInput } | { readonly ok: false; readonly error: string } {
  const orchResult = validateMemberDraft(orchestrator, retiredMsg);
  if (!orchResult.ok) return orchResult;
  if (teams.length === 0 || teams.length > MAX_TEAMS) {
    return { ok: false, error: '조직 프리셋에는 1~4개의 부서/팀이 필요합니다.' };
  }
  const builtTeams: OrganizationPresetTeamSpec[] = [];
  for (const team of teams) {
    const teamName = team.teamName.trim();
    if (!teamName) {
      return { ok: false, error: '모든 팀의 이름을 입력해 주세요.' };
    }
    if (team.members.length === 0) {
      return { ok: false, error: `"${teamName}" 팀에 최소 1명의 구성원이 필요합니다.` };
    }
    const members: TeamPresetMemberSpec[] = [];
    for (const member of team.members) {
      const mRes = validateMemberDraft(member, retiredMsg);
      if (!mRes.ok) return mRes;
      members.push(mRes.spec);
    }
    builtTeams.push({ team_name: teamName, purpose: team.purpose.trim(), members });
  }
  return {
    ok: true,
    input: {
      preset_id: presetId.trim() || deriveOrganizationPresetId(displayName),
      display_name: displayName.trim(),
      description: description.trim(),
      organization_purpose: purpose.trim() || description.trim(),
      orchestrator: orchResult.spec,
      teams: builtTeams,
    },
  };
}

function MemberFieldsRow({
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
  const hasCatalog = catalog.models.length > 0;
  const knownModel = catalog.modelsById.has(member.modelId);
  const foundSpec = catalog.modelsById.get(member.modelId);
  const tiers = foundSpec !== undefined && foundSpec.effects.length > 0
    ? foundSpec.effects
    : STANDARD_REASONING_TIERS;

  const handleModelChange = (nextModel: string): void => {
    const spec = catalog.modelsById.get(nextModel);
    const nextTiers = spec !== undefined && spec.effects.length > 0 ? spec.effects : STANDARD_REASONING_TIERS;
    const nextEffort = nextTiers.includes(member.reasoningEffort)
      ? member.reasoningEffort
      : (spec?.defaultEffect ?? nextTiers[0] ?? 'medium');
    onChange({
      modelId: nextModel,
      cliEngine: spec !== undefined ? spec.provider : inferCliEngineFromModel(null, nextModel),
      reasoningEffort: nextEffort,
    });
  };

  return (
    <div data-testid={testId} className="rounded-xl bg-[var(--secondary)]/45 p-3 space-y-2.5">
      {badgeLabel !== undefined || canRemove === true ? (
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
            className={INPUT_CLASS}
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
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
        <div className="sm:col-span-1 space-y-1">
          <label htmlFor={`${idPrefix}-cli`} className="text-[11px] font-medium text-[var(--foreground)]">
            CLI
          </label>
          <select
            id={`${idPrefix}-cli`}
            value={member.cliEngine}
            onChange={(e) => { onChange({ cliEngine: e.target.value as TeamPresetCliEngine }); }}
            className={SELECT_CLASS}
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
              onChange={(e) => { handleModelChange(e.target.value); }}
              className={SELECT_CLASS}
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
              className={`${INPUT_CLASS} font-mono`}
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
            className={SELECT_CLASS}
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-persona`} className="text-[11px] font-medium text-[var(--foreground)]">
            임무 페르소나
          </label>
          <select
            id={`${idPrefix}-persona`}
            value={member.personaSkillId}
            onChange={(e) => { onChange({ personaSkillId: e.target.value }); }}
            className={SELECT_CLASS}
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
            className={`${INPUT_CLASS} font-mono`}
          />
        </div>
      </div>
    </div>
  );
}

function TeamDraftEditor({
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
            className={INPUT_CLASS}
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
            className={INPUT_CLASS}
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

function PresetHeaderFields({
  mode,
  displayName,
  presetId,
  purpose,
  description,
  onDisplayNameChange,
  onPresetIdChange,
  onPurposeChange,
  onDescriptionChange,
}: {
  readonly mode: 'create' | 'edit';
  readonly displayName: string;
  readonly presetId: string;
  readonly purpose: string;
  readonly description: string;
  readonly onDisplayNameChange: (value: string) => void;
  readonly onPresetIdChange: (value: string) => void;
  readonly onPurposeChange: (value: string) => void;
  readonly onDescriptionChange: (value: string) => void;
}): ReactElement {
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label htmlFor="org-preset-display-name" className="text-xs font-medium text-[var(--foreground)]">
            조직 프리셋 이름
          </label>
          <input
            id="org-preset-display-name"
            type="text"
            required
            value={displayName}
            onChange={(e) => { onDisplayNameChange(e.target.value); }}
            placeholder="예: Sky Quant 멀티전략 본부"
            className={INPUT_CLASS}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="org-preset-id" className="text-xs font-medium text-[var(--foreground)]">
            프리셋 ID
          </label>
          <input
            id="org-preset-id"
            type="text"
            required
            disabled={mode === 'edit'}
            value={presetId}
            onChange={(e) => { onPresetIdChange(e.target.value); }}
            className={`${INPUT_CLASS} font-mono`}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label htmlFor="org-preset-purpose" className="text-xs font-medium text-[var(--foreground)]">
            조직 설립 목적
          </label>
          <input
            id="org-preset-purpose"
            type="text"
            value={purpose}
            onChange={(e) => { onPurposeChange(e.target.value); }}
            placeholder="예: 거시·미시 리서치, 백테스트 검증, 실운용 총괄"
            className={INPUT_CLASS}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="org-preset-desc" className="text-xs font-medium text-[var(--foreground)]">
            블루프린트 설명 (선택)
          </label>
          <input
            id="org-preset-desc"
            type="text"
            value={description}
            onChange={(e) => { onDescriptionChange(e.target.value); }}
            placeholder="카드 목록에 표시할 요약 설명"
            className={INPUT_CLASS}
          />
        </div>
      </div>
    </>
  );
}

function TeamsSectionBlock({
  teams,
  savedTeamPresets,
  importPresetId,
  canImportMore,
  catalog,
  groupedModels,
  skillGroups,
  onSelectImportPreset,
  onImportTeamPreset,
  onAddTeam,
  onPatchTeam,
  onRemoveTeam,
  onAddSeat,
  onPatchSeat,
  onRemoveSeat,
}: {
  readonly teams: readonly TeamDraft[];
  readonly savedTeamPresets: readonly TeamPresetItem[];
  readonly importPresetId: string;
  readonly canImportMore: boolean;
  readonly catalog: ModelCatalogSnapshot;
  readonly groupedModels: readonly ProviderModelGroup[];
  readonly skillGroups: PersonaSkillOptionGroups;
  readonly onSelectImportPreset: (id: string) => void;
  readonly onImportTeamPreset: () => void;
  readonly onAddTeam: () => void;
  readonly onPatchTeam: (teamIdx: number, patch: Partial<Pick<TeamDraft, 'teamName' | 'purpose'>>) => void;
  readonly onRemoveTeam: (teamIdx: number) => void;
  readonly onAddSeat: (teamIdx: number) => void;
  readonly onPatchSeat: (teamIdx: number, seatIdx: number, patch: Partial<MemberDraft>) => void;
  readonly onRemoveSeat: (teamIdx: number, seatIdx: number) => void;
}): ReactElement {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--foreground)] tabular-nums">
          부서 · 팀 구성 ({teams.length}/{MAX_TEAMS} · 최소 1개 팀)
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {savedTeamPresets.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <select
                aria-label="기존 팀 프리셋 선택"
                data-testid="org-preset-import-team-select"
                value={importPresetId}
                onChange={(e) => { onSelectImportPreset(e.target.value); }}
                className="h-8 rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--foreground)] cursor-pointer"
              >
                {savedTeamPresets.map((tp) => (
                  <option key={tp.presetId} value={tp.presetId}>
                    {tp.displayName} ({tp.members.length}명)
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid="org-preset-import-team-btn"
                disabled={!canImportMore || importPresetId.length === 0}
                onClick={onImportTeamPreset}
                className={`${TW_BTN_SECONDARY} text-xs py-1.5 px-2.5`}
              >
                <DownloadFileIcon className="w-3.5 h-3.5" />
                <span>기존 팀 프리셋에서 불러오기</span>
              </button>
            </div>
          ) : null}
          {teams.length < MAX_TEAMS ? (
            <button
              type="button"
              data-testid="org-preset-add-team-btn"
              onClick={onAddTeam}
              className={`${TW_BTN_SECONDARY} text-xs`}
            >
              <PlusIcon className="w-3.5 h-3.5" />
              <span>팀 추가</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="space-y-3">
        {teams.map((team, tIdx) => (
          <TeamDraftEditor
            key={team.key}
            team={team}
            teamIndex={tIdx}
            canRemoveTeam={teams.length > 1}
            catalog={catalog}
            groupedModels={groupedModels}
            skillGroups={skillGroups}
            onPatchTeam={(patch) => { onPatchTeam(tIdx, patch); }}
            onRemoveTeam={() => { onRemoveTeam(tIdx); }}
            onAddSeat={() => { onAddSeat(tIdx); }}
            onPatchSeat={(seatIdx, patch) => { onPatchSeat(tIdx, seatIdx, patch); }}
            onRemoveSeat={(seatIdx) => { onRemoveSeat(tIdx, seatIdx); }}
          />
        ))}
      </div>
    </div>
  );
}

function resolveInitialPresetFields(
  initialPreset: UpsertOrganizationPresetInput | undefined,
  savedTeamPresets: readonly TeamPresetItem[],
  catalog: ModelCatalogSnapshot,
  hasCeoSkill: boolean,
): {
  readonly fallbackModel: string;
  readonly fallbackEffort: string;
  readonly displayName: string;
  readonly presetId: string;
  readonly idEdited: boolean;
  readonly purpose: string;
  readonly description: string;
  readonly orchestrator: MemberDraft;
  readonly teams: readonly TeamDraft[];
  readonly importPresetId: string;
} {
  const firstModel = catalog.models[0];
  const fallbackModel = firstModel?.id ?? 'claude-opus-5-5';
  const fallbackEffort = firstModel?.defaultEffect ?? 'high';
  return {
    fallbackModel,
    fallbackEffort,
    displayName: initialPreset?.display_name ?? '',
    presetId: initialPreset?.preset_id ?? '',
    idEdited: Boolean(initialPreset?.preset_id),
    purpose: initialPreset?.organization_purpose ?? '',
    description: initialPreset?.description ?? '',
    orchestrator: resolveInitialOrchestrator(initialPreset, fallbackModel, fallbackEffort, hasCeoSkill),
    teams: resolveInitialTeams(initialPreset, fallbackModel, fallbackEffort),
    importPresetId: savedTeamPresets[0]?.presetId ?? '',
  };
}

export function OrganizationPresetModal({
  mode,
  initialPreset,
  savedTeamPresets = [],
  availableSkills = [],
  onSubmit,
  onClose,
}: OrganizationPresetModalProps): ReactElement {
  const { t } = useTranslation();
  const catalog = useModelCatalog();
  const groupedModels = useMemo(() => groupCatalogModelsByProvider(catalog.models), [catalog.models]);
  const skillGroups = useMemo(() => buildPersonaSkillOptionGroups(availableSkills), [availableSkills]);
  const init = resolveInitialPresetFields(
    initialPreset,
    savedTeamPresets,
    catalog,
    skillGroups.allIds.has('persona-quant-ceo'),
  );

  const [displayName, setDisplayName] = useState(init.displayName);
  const [presetId, setPresetId] = useState(init.presetId);
  const [idEdited, setIdEdited] = useState(init.idEdited);
  const [purpose, setPurpose] = useState(init.purpose);
  const [description, setDescription] = useState(init.description);
  const [orchestrator, setOrchestrator] = useState<MemberDraft>(init.orchestrator);
  const [teams, setTeams] = useState<readonly TeamDraft[]>(init.teams);
  const [seqCounter, setSeqCounter] = useState(10);
  const [importPresetId, setImportPresetId] = useState(init.importPresetId);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleImportTeamPreset = (): void => {
    const chosen = savedTeamPresets.find((item) => item.presetId === importPresetId);
    if (chosen === undefined) return;
    const seq = seqCounter;
    setSeqCounter((n) => n + 1);
    setTeams((prev) => importTeamIntoList(prev, chosen, seq));
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (submitting || displayName.trim().length === 0) return;
    const built = buildOrgPresetInput(
      presetId,
      displayName,
      description,
      purpose,
      orchestrator,
      teams,
      (model) => t('admin.profiles.retiredModel', { model }),
    );
    if (!built.ok) {
      setSubmitError(built.error);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit(built.input);
      onClose();
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const canImportMore = canImportTeamSlot(teams);
  const titleText = mode === 'edit' ? '조직 프리셋 편집' : '조직 프리셋 만들기';

  return (
    <div
      className={TW_MODAL_BACKDROP}
      onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Escape' && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titleText}
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto codex-scroll rounded-3xl border border-[var(--card-border)] bg-[var(--card)] p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[var(--foreground)]">{titleText}</h3>
          <button
            type="button"
            aria-label="조직 프리셋 창 닫기"
            onClick={onClose}
            className={`rounded-lg p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => { void handleSubmit(e); }} className="space-y-4">
          <PresetHeaderFields
            mode={mode}
            displayName={displayName}
            presetId={presetId}
            purpose={purpose}
            description={description}
            onDisplayNameChange={(next) => {
              setDisplayName(next);
              if (!idEdited && mode === 'create') setPresetId(deriveOrganizationPresetId(next));
            }}
            onPresetIdChange={(next) => {
              setIdEdited(true);
              setPresetId(next);
            }}
            onPurposeChange={setPurpose}
            onDescriptionChange={setDescription}
          />

          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
              <ShieldIcon className="w-4 h-4 text-[var(--link)]" />
              <span>CEO 오케스트레이터 (일괄 세팅 시 자동 생성·배정)</span>
            </div>
            <MemberFieldsRow
              member={orchestrator}
              idPrefix="org-preset-ceo"
              testId="org-preset-ceo-fields"
              catalog={catalog}
              groupedModels={groupedModels}
              skillGroups={skillGroups}
              onChange={(patch) => { setOrchestrator((prev) => ({ ...prev, ...patch })); }}
            />
          </div>

          <TeamsSectionBlock
            teams={teams}
            savedTeamPresets={savedTeamPresets}
            importPresetId={importPresetId}
            canImportMore={canImportMore}
            catalog={catalog}
            groupedModels={groupedModels}
            skillGroups={skillGroups}
            onSelectImportPreset={setImportPresetId}
            onImportTeamPreset={handleImportTeamPreset}
            onAddTeam={() => {
              const seq = seqCounter;
              setSeqCounter((n) => n + 1);
              setTeams((prev) => [
                ...prev,
                makeEmptyTeam(`team-${String(seq)}`, init.fallbackModel, init.fallbackEffort),
              ]);
            }}
            onPatchTeam={(tIdx, patch) => {
              setTeams((prev) => updateTeamAt(prev, tIdx, (tItem) => ({ ...tItem, ...patch })));
            }}
            onRemoveTeam={(tIdx) => {
              setTeams((prev) => prev.filter((_, i) => i !== tIdx));
            }}
            onAddSeat={(tIdx) => {
              const seq = seqCounter;
              setSeqCounter((n) => n + 1);
              setTeams((prev) =>
                updateTeamAt(prev, tIdx, (tItem) => ({
                  ...tItem,
                  members: [
                    ...tItem.members,
                    makeMemberDraft(`seat-${String(seq)}`, init.fallbackModel, init.fallbackEffort),
                  ],
                })),
              );
            }}
            onPatchSeat={(tIdx, seatIdx, patch) => {
              setTeams((prev) =>
                updateTeamAt(prev, tIdx, (tItem) => ({
                  ...tItem,
                  members: tItem.members.map((m, mIdx) => (mIdx === seatIdx ? { ...m, ...patch } : m)),
                })),
              );
            }}
            onRemoveSeat={(tIdx, seatIdx) => {
              setTeams((prev) =>
                updateTeamAt(prev, tIdx, (tItem) => ({
                  ...tItem,
                  members: tItem.members.filter((_, mIdx) => mIdx !== seatIdx),
                })),
              );
            }}
          />

          {submitError !== null ? (
            <p role="alert" className="text-xs text-[var(--error)]">
              {submitError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className={TW_BTN_SECONDARY}>
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              data-testid="org-preset-submit-btn"
              disabled={submitting || displayName.trim().length === 0}
              className={TW_BTN_PRIMARY}
            >
              {submitting ? '저장 중…' : '조직 프리셋 저장'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
