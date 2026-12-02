import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FIELD_LABEL, TW_INPUT_COMPACT } from '../../styles/twTokens';
import type {
  DiscussionPersonaItem,
  ModeratorSystemPromptItem,
  SkillPackageItem,
  UpsertDiscussionPersonaRequest,
} from '../../api/types';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  BENCHMARK_MODELS,
  DEFAULT_BENCHMARK_MODEL,
  DEFAULT_DISCUSSION_ASSISTANT_MODEL,
} from '../../config/modelCatalog';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import {
  PackBuilderDebaterSeatCard,
  PackBuilderModeratorCard,
} from './DiscussionPackBuilderSeatCards';
import { PackBuilderAddDebaterControl } from './PackBuilderAddDebaterControl';
import { MAX_DEBATER_COUNT, MIN_DEBATER_COUNT } from './discussionMultipartyConfig';
import {
  derivePackSlugId,
  isPackDebaterCandidate,
  isPackModeratorCandidate,
  serializeDiscussionPackToml,
  validatePackBuilderDraft,
  type DiscussionPackBuilderDraft,
  type DiscussionPackBuilderSeatDraft,
  type PackValidationError,
} from './discussionPackSerializer';
import { formatPersonaCategoryLabel } from './personaCategoryHelpers';
import { resolvePersonaDefaultBinding } from './discussionSeatProfileBinding';

export interface DiscussionPackBuilderPanelProps {
  readonly initialDraft: DiscussionPackBuilderDraft;
  readonly personas: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly moderatorPrompts: readonly ModeratorSystemPromptItem[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onSave: (request: UpsertDiscussionPersonaRequest) => Promise<void>;
  readonly onCancel?: (() => void) | undefined;
  readonly onSavedSuccess?: ((savedId: string) => void) | undefined;
}

const MAX_ROUND_OPTIONS = [2, 3, 4, 5, 6] as const;
const CATEGORY_SUGGESTIONS = ['창업·비즈니스', '소프트웨어·아키텍처', '전략·기획', '연구·분석'] as const;

function buildNextDebaterSeatDraft(input: {
  readonly nextNumber: number;
  readonly personaId: string;
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
}): DiscussionPackBuilderSeatDraft {
  const persona = input.catalog.find((item) => item.personaId === input.personaId);
  const binding = resolvePersonaDefaultBinding(persona, input.profiles);
  const fallbackModel =
    BENCHMARK_MODELS[(input.nextNumber - 1) % BENCHMARK_MODELS.length] ?? DEFAULT_BENCHMARK_MODEL;
  return {
    key: `debater-${String(input.nextNumber)}-${String(Date.now())}`,
    personaId: input.personaId,
    profileId: binding?.profileId ?? null,
    model: binding?.model ?? fallbackModel,
    effect: binding?.effect ?? fallbackModel.defaultEffect,
    attachedSkills: [],
    assistantCount: 0,
    assistantModel: DEFAULT_DISCUSSION_ASSISTANT_MODEL,
    assistantEffect: DEFAULT_DISCUSSION_ASSISTANT_MODEL.defaultEffect,
    assistantSkills: [],
  };
}

/** Validation failures stay as keys so the message follows the active locale; save failures carry server text. */
type PackBuilderError =
  | { readonly kind: 'validation'; readonly error: PackValidationError }
  | { readonly kind: 'text'; readonly text: string };

const SECTION_TITLE_CLASS = 'text-sm font-semibold text-[var(--foreground)]';

function PackStepOneMetadata({
  draft,
  idLocked,
  onChangeName,
  onChangeId,
  onPatchDraft,
}: {
  readonly draft: DiscussionPackBuilderDraft;
  readonly idLocked: boolean;
  readonly onChangeName: (value: string) => void;
  readonly onChangeId: (value: string) => void;
  readonly onPatchDraft: (patch: Partial<DiscussionPackBuilderDraft>) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section className="space-y-3">
      <h5 className={SECTION_TITLE_CLASS}>{t('discussionSetup.packBuilder.infoTitle')}</h5>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>{t('discussionSetup.packBuilder.name')}</span>
          <input
            type="text"
            data-testid="discussion-pack-builder-name"
            value={draft.displayName}
            placeholder={t('discussionSetup.packBuilder.namePlaceholder')}
            onChange={(event) => {
              onChangeName(event.target.value);
            }}
            className={TW_INPUT_COMPACT}
          />
        </label>
        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>{t('discussionSetup.packBuilder.id')}</span>
          <input
            type="text"
            data-testid="discussion-pack-builder-id"
            value={draft.id}
            disabled={idLocked}
            placeholder="pack-custom-v1"
            onChange={(event) => {
              onChangeId(event.target.value);
            }}
            className={`${TW_INPUT_COMPACT} font-mono`}
          />
        </label>
      </div>

      <label className="block space-y-1">
        <span className={TW_FIELD_LABEL}>{t('discussionSetup.packBuilder.description')}</span>
        <input
          type="text"
          data-testid="discussion-pack-builder-description"
          value={draft.description}
          placeholder={t('discussionSetup.packBuilder.descriptionPlaceholder')}
          onChange={(event) => {
            onPatchDraft({ description: event.target.value });
          }}
          className={TW_INPUT_COMPACT}
        />
      </label>

      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>{t('discussionSetup.packBuilder.category')}</span>
          <input
            type="text"
            list="pack-builder-category-suggestions"
            data-testid="discussion-pack-builder-category"
            value={draft.category}
            onChange={(event) => {
              onPatchDraft({ category: event.target.value });
            }}
            className={TW_INPUT_COMPACT}
          />
        </label>

        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>{t('discussionSetup.packBuilder.rounds')}</span>
          <select
            aria-label={t('discussionSetup.packBuilder.rounds')}
            data-testid="discussion-pack-builder-max-rounds"
            value={String(draft.maxRounds)}
            onChange={(event) => {
              onPatchDraft({ maxRounds: Number(event.target.value) });
            }}
            className={TW_INPUT_COMPACT}
          >
            {MAX_ROUND_OPTIONS.map((r) => (
              <option key={r} value={String(r)}>
                {t('discussionSetup.packBuilder.roundOption', { n: r })}
              </option>
            ))}
          </select>
        </label>

        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--foreground)]">
          <input
            type="checkbox"
            data-testid="discussion-pack-builder-web-search"
            checked={draft.enableWebSearch}
            onChange={(event) => {
              onPatchDraft({ enableWebSearch: event.target.checked });
            }}
            className="size-3.5 accent-[var(--foreground)]"
          />
          <span>{t('discussionSetup.packBuilder.webSearch')}</span>
        </label>
      </div>
      <datalist id="pack-builder-category-suggestions">
        {CATEGORY_SUGGESTIONS.map((cat) => (
          <option key={cat} value={cat} label={formatPersonaCategoryLabel(cat, t)} />
        ))}
      </datalist>
    </section>
  );
}

/**
 * Reusable 3-step visual Discussion Pack Builder mounted in both `설정 >> 페르소나`
 * and the `새 토론 구성 -> 토론 구성 팩` modal.
 */
export function DiscussionPackBuilderPanel({
  initialDraft,
  personas,
  profiles,
  moderatorPrompts,
  availableSkills,
  skillPackages,
  availabilityMap,
  onSave,
  onCancel,
  onSavedSuccess,
}: DiscussionPackBuilderPanelProps): ReactElement {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<DiscussionPackBuilderDraft>(initialDraft);
  const [lastAddedKey, setLastAddedKey] = useState<string | null>(null);
  const [manualIdEdited, setManualIdEdited] = useState(initialDraft.mode !== 'create');
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<PackBuilderError | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const existingIds = useMemo(() => new Set(personas.map((item) => item.personaId)), [personas]);
  const moderatorPersonas = useMemo(() => personas.filter(isPackModeratorCandidate), [personas]);
  const debaterPersonas = useMemo(() => personas.filter(isPackDebaterCandidate), [personas]);
  const selectedDebaterIds = useMemo(
    () => new Set(draft.debaters.map((seat) => seat.personaId).filter((id) => id.length > 0)),
    [draft.debaters],
  );
  const quickAddPersonas = useMemo(
    () => debaterPersonas.filter((p) => !selectedDebaterIds.has(p.personaId)),
    [debaterPersonas, selectedDebaterIds],
  );
  const previewToml = useMemo(() => serializeDiscussionPackToml(draft), [draft]);
  const canAddMoreDebaters = draft.debaters.length < MAX_DEBATER_COUNT;

  const patchDraft = (patch: Partial<DiscussionPackBuilderDraft>): void => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const handleChangeName = (displayName: string): void => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setDraft((prev) => ({
      ...prev,
      displayName,
      ...(!manualIdEdited && prev.mode === 'create'
        ? { id: derivePackSlugId(displayName, existingIds, 'pack-custom-v1') }
        : {}),
    }));
  };

  const handleChangeId = (id: string): void => {
    setManualIdEdited(true);
    patchDraft({ id });
  };

  const handleAppendDebater = (personaId: string): void => {
    if (!canAddMoreDebaters) {
      return;
    }
    const nextSeat = buildNextDebaterSeatDraft({
      nextNumber: draft.debaters.length + 1,
      personaId,
      catalog: personas,
      profiles,
    });
    setLastAddedKey(nextSeat.key);
    patchDraft({ debaters: [...draft.debaters, nextSeat] });
  };

  const handlePatchDebater = (index: number, patch: Partial<DiscussionPackBuilderSeatDraft>): void => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setDraft((prev) => ({
      ...prev,
      debaters: prev.debaters.map((seat, idx) => {
        if (idx !== index) {
          return seat;
        }
        if (patch.personaId !== undefined && patch.model === undefined && patch.profileId === undefined) {
          const persona = personas.find((p) => p.personaId === patch.personaId);
          const binding = resolvePersonaDefaultBinding(persona, profiles);
          if (binding !== null) {
            return {
              ...seat,
              ...patch,
              model: binding.model,
              effect: binding.effect,
              profileId: binding.profileId,
            };
          }
        }
        return { ...seat, ...patch };
      }),
    }));
  };

  const handleSave = async (): Promise<void> => {
    const validation = validatePackBuilderDraft(draft, existingIds);
    if (!validation.ok) {
      setErrorMessage({ kind: 'validation', error: validation.error });
      return;
    }
    const tomlContent = serializeDiscussionPackToml(draft);
    const savedId = draft.id.trim();
    setBusy(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await onSave({
        fileName: `${savedId}.toml`,
        tomlContent,
        ...(draft.mode === 'edit' ? { overwrite: true } : {}),
      });
      setSuccessMessage(t('discussionSetup.packBuilder.saved', { name: draft.displayName.trim(), id: savedId }));
      // The pack now exists: further saves must overwrite it rather than re-create it under the same id.
      setDraft((prev) => (prev.mode === 'edit' ? prev : { ...prev, id: savedId, mode: 'edit' }));
      setManualIdEdited(true);
      onSavedSuccess?.(savedId);
    } catch (error: unknown) {
      setErrorMessage({
        kind: 'text',
        text: error instanceof Error ? error.message : t('discussionSetup.packBuilder.saveFailed'),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="discussion-pack-builder-panel" className="flex flex-col gap-6">
      <PackStepOneMetadata
        draft={draft}
        idLocked={draft.mode === 'edit'}
        onChangeName={handleChangeName}
        onChangeId={handleChangeId}
        onPatchDraft={patchDraft}
      />

      <section className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h5 className={SECTION_TITLE_CLASS}>{t('discussionSetup.packBuilder.seatsTitle')}</h5>
          <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
            {t('discussionSetup.packBuilder.seatsCount', { count: draft.debaters.length })}
          </span>
        </div>

        <PackBuilderModeratorCard
          seat={draft.moderator}
          moderatorPromptId={draft.moderatorPromptId}
          moderatorPersonas={moderatorPersonas}
          moderatorPrompts={moderatorPrompts}
          profiles={profiles}
          availableSkills={availableSkills}
          skillPackages={skillPackages}
          availabilityMap={availabilityMap}
          onChangeModeratorPromptId={(moderatorPromptId) => {
            patchDraft({ moderatorPromptId });
          }}
          onChangeSeat={(patch) => {
            patchDraft({ moderator: { ...draft.moderator, ...patch } });
          }}
        />

        {draft.debaters.map((seat, idx) => (
          <PackBuilderDebaterSeatCard
            key={seat.key}
            index={idx}
            seat={seat}
            debaterPersonas={debaterPersonas}
            profiles={profiles}
            availableSkills={availableSkills}
            skillPackages={skillPackages}
            availabilityMap={availabilityMap}
            removable={draft.debaters.length > MIN_DEBATER_COUNT}
            defaultOpen={seat.key === lastAddedKey}
            onChangeSeat={(patch) => {
              handlePatchDebater(idx, patch);
            }}
            onRemove={() => {
              patchDraft({ debaters: draft.debaters.filter((_, i) => i !== idx) });
            }}
          />
        ))}

        <PackBuilderAddDebaterControl
          personas={quickAddPersonas}
          disabled={busy}
          atLimit={!canAddMoreDebaters}
          maxDebaters={MAX_DEBATER_COUNT}
          onAdd={handleAppendDebater}
        />
      </section>

      <details className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/40 px-3.5 py-2.5">
        <summary className="cursor-pointer text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
          {t('discussionSetup.packBuilder.tomlPreview')}
        </summary>
        <pre
          data-testid="discussion-pack-builder-toml-preview"
          className="codex-scroll mt-2.5 max-h-52 overflow-auto rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3 font-mono text-[11px] leading-relaxed text-[var(--foreground)]"
        >
          {previewToml}
        </pre>
      </details>

      {errorMessage !== null ? (
        <div
          role="alert"
          data-testid="discussion-pack-builder-error"
          className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-3.5 py-2.5 text-xs text-[var(--error)]"
        >
          {errorMessage.kind === 'validation'
            ? t(errorMessage.error.key, errorMessage.error.params)
            : errorMessage.text}
        </div>
      ) : null}

      {successMessage !== null ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="discussion-pack-builder-success"
          className="rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-3.5 py-2.5 text-xs text-[var(--success)]"
        >
          {successMessage}
        </div>
      ) : null}

      <div className="sticky bottom-[calc(-1*var(--pack-save-inset,0px))] z-10 -mx-1 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--card-border)] bg-[var(--card)]/95 px-1 py-3 backdrop-blur-sm">
        {onCancel !== undefined ? (
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] disabled:opacity-50"
          >
            {t('discussionSetup.packBuilder.cancel')}
          </button>
        ) : null}
        <button
          type="button"
          data-testid="discussion-pack-builder-save-btn"
          disabled={busy}
          onClick={() => {
            void handleSave();
          }}
          className="cursor-pointer rounded-xl bg-[var(--foreground)] px-4 py-1.5 text-xs font-medium text-[var(--background)] transition-opacity hover:opacity-90 disabled:opacity-45"
        >
          {t(busy ? 'discussionSetup.packBuilder.saving' : draft.mode === 'edit' ? 'discussionSetup.packBuilder.saveEdit' : 'discussionSetup.packBuilder.save')}
        </button>
      </div>
    </div>
  );
}
