import {
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type SubmitEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { deriveOrganizationPresetId } from '../../../api/organizationPresetClient';
import type { UpsertOrganizationPresetInput } from '../../../api/organizationPresetTypes';
import type { TeamPresetItem } from '../../../api/teamPresetTypes';
import { useModelCatalog } from '../../../config/modelCatalog';
import {
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_FOCUS_RING,
  TW_MODAL_BACKDROP,
} from '../../../styles/twTokens';
import { CloseIcon, ShieldIcon } from '../../icons/MonolineIcons';
import type { WorkspaceSkillView } from '../../types/uiModels';
import { groupCatalogModelsByProvider } from '../agentProfileModelOptions';
import { buildPersonaSkillOptionGroups } from '../personaSkillOptions';
import {
  buildOrgPresetInput,
  canImportTeamSlot,
  importTeamIntoList,
  makeEmptyTeam,
  makeMemberDraft,
  resolveInitialPresetFields,
  updateTeamAt,
  type MemberDraft,
  type TeamDraft,
} from './organizationPresetDraft';
import { PresetHeaderFields, TeamsSectionBlock } from './OrganizationPresetFormFields';
import { MemberFieldsRow } from './OrganizationPresetMemberFields';
import { describeError } from '../../../api/gatewayErrors';

interface OrganizationPresetModalProps {
  readonly mode: 'create' | 'edit';
  readonly initialPreset?: UpsertOrganizationPresetInput | undefined;
  readonly savedTeamPresets?: readonly TeamPresetItem[] | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly onSubmit: (input: UpsertOrganizationPresetInput) => Promise<void>;
  readonly onClose: () => void;
}

function useTeamsDraftActions(fallbackModel: string, fallbackEffort: string, initialTeams: readonly TeamDraft[]) {
  const [teams, setTeams] = useState<readonly TeamDraft[]>(initialTeams);
  const [seqCounter, setSeqCounter] = useState(10);

  const nextSeq = (): number => {
    const seq = seqCounter;
    setSeqCounter((n) => n + 1);
    return seq;
  };

  return {
    teams,
    importPreset: (chosen: TeamPresetItem): void => {
      const seq = nextSeq();
      setTeams((prev) => importTeamIntoList(prev, chosen, seq));
    },
    addTeam: (): void => {
      const seq = nextSeq();
      setTeams((prev) => [...prev, makeEmptyTeam(`team-${String(seq)}`, fallbackModel, fallbackEffort)]);
    },
    patchTeam: (tIdx: number, patch: Partial<Pick<TeamDraft, 'teamName' | 'purpose'>>): void => {
      setTeams((prev) => updateTeamAt(prev, tIdx, (tItem) => ({ ...tItem, ...patch })));
    },
    removeTeam: (tIdx: number): void => {
      setTeams((prev) => prev.filter((_, i) => i !== tIdx));
    },
    addSeat: (tIdx: number): void => {
      const seq = nextSeq();
      setTeams((prev) =>
        updateTeamAt(prev, tIdx, (tItem) => ({
          ...tItem,
          members: [...tItem.members, makeMemberDraft(`seat-${String(seq)}`, fallbackModel, fallbackEffort)],
        })),
      );
    },
    patchSeat: (tIdx: number, seatIdx: number, patch: Partial<MemberDraft>): void => {
      setTeams((prev) =>
        updateTeamAt(prev, tIdx, (tItem) => ({
          ...tItem,
          members: tItem.members.map((m, mIdx) => (mIdx === seatIdx ? { ...m, ...patch } : m)),
        })),
      );
    },
    removeSeat: (tIdx: number, seatIdx: number): void => {
      setTeams((prev) =>
        updateTeamAt(prev, tIdx, (tItem) => ({
          ...tItem,
          members: tItem.members.filter((_, mIdx) => mIdx !== seatIdx),
        })),
      );
    },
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
  const [importPresetId, setImportPresetId] = useState(init.importPresetId);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const teamDrafts = useTeamsDraftActions(init.fallbackModel, init.fallbackEffort, init.teams);

  const handleImportTeamPreset = (): void => {
    const chosen = savedTeamPresets.find((item) => item.presetId === importPresetId);
    if (chosen !== undefined) teamDrafts.importPreset(chosen);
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
      teamDrafts.teams,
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
      setSubmitError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const canImportMore = canImportTeamSlot(teamDrafts.teams);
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
            teams={teamDrafts.teams}
            savedTeamPresets={savedTeamPresets}
            importPresetId={importPresetId}
            canImportMore={canImportMore}
            catalog={catalog}
            groupedModels={groupedModels}
            skillGroups={skillGroups}
            onSelectImportPreset={setImportPresetId}
            onImportTeamPreset={handleImportTeamPreset}
            onAddTeam={teamDrafts.addTeam}
            onPatchTeam={teamDrafts.patchTeam}
            onRemoveTeam={teamDrafts.removeTeam}
            onAddSeat={teamDrafts.addSeat}
            onPatchSeat={teamDrafts.patchSeat}
            onRemoveSeat={teamDrafts.removeSeat}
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
