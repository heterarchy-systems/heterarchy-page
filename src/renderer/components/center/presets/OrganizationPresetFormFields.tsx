import type { ReactElement } from 'react';
import type { TeamPresetItem } from '../../../api/teamPresetTypes';
import type { ModelCatalogSnapshot } from '../../../config/modelCatalog';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { DownloadFileIcon, PlusIcon } from '../../icons/MonolineIcons';
import type { ProviderModelGroup } from '../agentProfileModelOptions';
import type { PersonaSkillOptionGroups } from '../personaSkillOptions';
import { MAX_TEAMS, type MemberDraft, type TeamDraft } from './organizationPresetDraft';
import { PRESET_INPUT_CLASS, TeamDraftEditor } from './OrganizationPresetMemberFields';

export function PresetHeaderFields({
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
            className={PRESET_INPUT_CLASS}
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
            className={`${PRESET_INPUT_CLASS} font-mono`}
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
            className={PRESET_INPUT_CLASS}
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
            className={PRESET_INPUT_CLASS}
          />
        </div>
      </div>
    </>
  );
}

export function TeamsSectionBlock({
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
