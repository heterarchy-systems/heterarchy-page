import {
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type SubmitEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { deriveTeamPresetId, inferCliEngineFromModel } from '../../api/teamPresetClient';
import type { TeamPresetMemberSpec, UpsertTeamPresetRequest } from '../../api/teamPresetTypes';
import { isRetiredBenchmarkModelId, useModelCatalog } from '../../config/modelCatalog';
import {
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_FOCUS_RING,
  TW_INPUT,
  TW_MODAL_BACKDROP,
} from '../../styles/twTokens';
import { CloseIcon, PlusIcon } from '../icons/MonolineIcons';
import type { WorkspaceSkillView } from '../types/uiModels';
import { groupCatalogModelsByProvider } from './agentProfileModelOptions';
import {
  buildPersonaSkillOptionGroups,
  isValidPersonaSkillId,
  normalizePersonaSkillId,
} from './personaSkillOptions';
import { TeamPresetSeatRow, type SeatDraft } from './TeamPresetSeatRow';
import { describeError } from '../../api/gatewayErrors';

interface TeamPresetModalProps {
  readonly mode: 'create' | 'edit';
  readonly initialPreset?: UpsertTeamPresetRequest | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly onSubmit: (request: UpsertTeamPresetRequest) => Promise<void>;
  readonly onClose: () => void;
}

const INPUT_CLASS = `${TW_INPUT} focus:border-[var(--link)] ${TW_FOCUS_RING}`;
const MIN_SEATS = 2;
const MAX_SEATS = 8;

function makeEmptySeat(key: string, defaultModelId: string, defaultEffort: string): SeatDraft {
  return {
    key,
    displayName: '',
    roleLabel: '',
    cliEngine: inferCliEngineFromModel(null, defaultModelId),
    modelId: defaultModelId,
    reasoningEffort: defaultEffort,
    personaSkillId: '',
    capabilitiesText: '',
  };
}

function toInitialSeats(
  initial: UpsertTeamPresetRequest | undefined,
  defaultModelId: string,
  defaultEffort: string,
): readonly SeatDraft[] {
  if (initial !== undefined && initial.members.length >= MIN_SEATS) {
    return initial.members.map((member, idx) => ({
      key: `seat-${String(idx)}`,
      displayName: member.displayName,
      roleLabel: member.roleLabel,
      cliEngine: member.cliEngine,
      modelId: member.modelId,
      reasoningEffort: member.reasoningEffort,
      personaSkillId: member.personaSkillId ?? '',
      capabilitiesText: member.baseCapabilities.join(', '),
    }));
  }
  return [
    makeEmptySeat('seat-0', defaultModelId, defaultEffort),
    makeEmptySeat('seat-1', defaultModelId, defaultEffort),
  ];
}

function validateAndBuildPreset(
  presetId: string,
  displayName: string,
  description: string,
  seats: readonly SeatDraft[],
  t: TFunction,
): { readonly ok: true; readonly request: UpsertTeamPresetRequest } | { readonly ok: false; readonly error: string } {
  if (seats.length < MIN_SEATS) {
    return { ok: false, error: t('admin.teamPresets.validationMinSeats') };
  }
  const members: TeamPresetMemberSpec[] = [];
  for (const seat of seats) {
    const name = seat.displayName.trim();
    const role = seat.roleLabel.trim();
    const model = seat.modelId.trim();
    const effort = seat.reasoningEffort.trim();
    if (name.length === 0 || role.length === 0 || model.length === 0 || effort.length === 0) {
      return { ok: false, error: t('admin.teamPresets.validationSeatFields') };
    }
    if (isRetiredBenchmarkModelId(model)) {
      return { ok: false, error: t('admin.profiles.retiredModel', { model }) };
    }
    const persona = normalizePersonaSkillId(seat.personaSkillId);
    if (persona !== null && !isValidPersonaSkillId(persona)) {
      return { ok: false, error: t('admin.profiles.personaSkillInvalid') };
    }
    members.push({
      displayName: name,
      roleLabel: role,
      cliEngine: inferCliEngineFromModel(seat.cliEngine, model),
      modelId: model,
      reasoningEffort: effort,
      personaSkillId: persona,
      baseCapabilities: seat.capabilitiesText
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0),
    });
  }
  return {
    ok: true,
    request: {
      presetId: presetId.trim() || deriveTeamPresetId(displayName),
      displayName: displayName.trim(),
      description: description.trim(),
      members,
    },
  };
}

export function TeamPresetModal({
  mode,
  initialPreset,
  availableSkills = [],
  onSubmit,
  onClose,
}: TeamPresetModalProps): ReactElement {
  const { t } = useTranslation();
  const catalog = useModelCatalog();
  const firstCatalogModel = catalog.models[0];
  const fallbackModel = firstCatalogModel?.id ?? 'claude-sonnet-5-5';
  const fallbackEffort = firstCatalogModel?.defaultEffect ?? 'medium';

  const [displayName, setDisplayName] = useState(initialPreset?.displayName ?? '');
  const [presetId, setPresetId] = useState(initialPreset?.presetId ?? '');
  const [idEdited, setIdEdited] = useState(Boolean(initialPreset?.presetId));
  const [description, setDescription] = useState(initialPreset?.description ?? '');
  const [seats, setSeats] = useState<readonly SeatDraft[]>(() =>
    toInitialSeats(initialPreset, fallbackModel, fallbackEffort),
  );
  const [nextSeatSeq, setNextSeatSeq] = useState(seats.length);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const groupedModels = useMemo(() => groupCatalogModelsByProvider(catalog.models), [catalog.models]);
  const skillGroups = useMemo(() => buildPersonaSkillOptionGroups(availableSkills), [availableSkills]);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (submitting || displayName.trim().length === 0) return;
    const built = validateAndBuildPreset(presetId, displayName, description, seats, t);
    if (!built.ok) {
      setSubmitError(built.error);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit(built.request);
      onClose();
    } catch (err: unknown) {
      setSubmitError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  };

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
        aria-label={t(mode === 'edit' ? 'admin.teamPresets.modalEditTitle' : 'admin.teamPresets.modalCreateTitle')}
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto codex-scroll rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[var(--foreground)]">
            {t(mode === 'edit' ? 'admin.teamPresets.modalEditTitle' : 'admin.teamPresets.modalCreateTitle')}
          </h3>
          <button
            type="button"
            aria-label={t('admin.teamPresets.modalCloseAria')}
            onClick={onClose}
            className={`rounded-lg p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => { void handleSubmit(e); }} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="preset-team-name" className="text-xs font-medium text-[var(--foreground)]">
                {t('admin.teamPresets.fieldTeamName')}
              </label>
              <input
                id="preset-team-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => {
                  const next = e.target.value;
                  setDisplayName(next);
                  if (!idEdited && mode === 'create') setPresetId(deriveTeamPresetId(next));
                }}
                placeholder={t('admin.teamPresets.fieldTeamNamePlaceholder')}
                className={INPUT_CLASS}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="preset-slug-id" className="text-xs font-medium text-[var(--foreground)]">
                {t('admin.teamPresets.fieldPresetId')}
              </label>
              <input
                id="preset-slug-id"
                type="text"
                required
                disabled={mode === 'edit'}
                value={presetId}
                onChange={(e) => {
                  setIdEdited(true);
                  setPresetId(e.target.value);
                }}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="preset-purpose" className="text-xs font-medium text-[var(--foreground)]">
              {t('admin.teamPresets.fieldPurpose')}
            </label>
            <input
              id="preset-purpose"
              type="text"
              value={description}
              onChange={(e) => { setDescription(e.target.value); }}
              placeholder={t('admin.teamPresets.fieldPurposePlaceholder')}
              className={INPUT_CLASS}
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--foreground)] tabular-nums">
                {t('admin.teamPresets.seatsHeading', { count: seats.length })}
              </span>
              {seats.length < MAX_SEATS ? (
                <button
                  type="button"
                  onClick={() => {
                    const key = `seat-${String(nextSeatSeq)}`;
                    setNextSeatSeq((n) => n + 1);
                    setSeats((prev) => [...prev, makeEmptySeat(key, fallbackModel, fallbackEffort)]);
                  }}
                  className={`${TW_BTN_SECONDARY} text-xs`}
                >
                  <PlusIcon className="w-3.5 h-3.5" />
                  <span>{t('admin.teamPresets.addSeat')}</span>
                </button>
              ) : null}
            </div>

            <div className="space-y-2.5">
              {seats.map((seat, idx) => (
                <TeamPresetSeatRow
                  key={seat.key}
                  seat={seat}
                  index={idx}
                  canRemove={seats.length > MIN_SEATS}
                  catalog={catalog}
                  groupedModels={groupedModels}
                  skillGroups={skillGroups}
                  onChange={(patch) => {
                    setSeats((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
                  }}
                  onRemove={() => {
                    setSeats((prev) => prev.filter((_, i) => i !== idx));
                  }}
                />
              ))}
            </div>
          </div>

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
              disabled={submitting || displayName.trim().length === 0}
              className={TW_BTN_PRIMARY}
            >
              {t(submitting ? 'admin.teamPresets.saving' : 'admin.teamPresets.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
