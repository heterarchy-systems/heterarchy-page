import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FIELD_LABEL, TW_INPUT_COMPACT } from '../../styles/twTokens';
import type {
  DiscussionPersonaItem,
  DiscussionRound1Mode,
  ModeratorSystemPromptItem,
  SkillPackageItem,
  UpsertDiscussionPersonaRequest,
} from '../../api/types';
import type { ModelAvailability } from '../../config/modelAvailability';
import { PlusIcon } from '../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import {
  PackBuilderDebaterSeatCard,
  PackBuilderModeratorCard,
} from './DiscussionPackBuilderSeatCards';
import {
  MAX_PACK_BUILDER_DEBATERS,
  createPackBuilderExtraDebaterDraft,
  derivePackSlugId,
  isPackDebaterCandidate,
  isPackModeratorCandidate,
  serializeDiscussionPackToml,
  validatePackBuilderDraft,
  type DiscussionPackBuilderDraft,
  type DiscussionPackBuilderSeatDraft,
  type PackValidationError,
} from './discussionPackSerializer';
import {
  DISCUSSION_PERSONA_CATEGORY_SUGGESTIONS,
  formatPersonaCategoryLabel,
} from './personaCategoryHelpers';
import { resolvePersonaDefaultBinding } from './discussionSeatProfileBinding';
import { describeError } from '../../api/gatewayErrors';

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
      {draft.debaters.length >= 3 ? (
        <label className="block space-y-1">
          <span className={TW_FIELD_LABEL}>{t('discussionSetup.packBuilder.round1Mode')}</span>
          <select
            aria-label={t('discussionSetup.packBuilder.round1Mode')}
            data-testid="discussion-pack-builder-round1-mode"
            value={draft.round1Mode}
            onChange={(event) => {
              const mode: DiscussionRound1Mode =
                event.target.value === 'sequential' ? 'sequential' : 'parallel';
              onPatchDraft({ round1Mode: mode });
            }}
            className={TW_INPUT_COMPACT}
          >
            <option value="parallel">{t('discussionSetup.packBuilder.round1ModeParallel')}</option>
            <option value="sequential">{t('discussionSetup.packBuilder.round1ModeSequential')}</option>
          </select>
        </label>
      ) : null}
      <div
        data-testid="pack-builder-category-suggestions-pills"
        className="flex flex-wrap items-center gap-1.5"
      >
        {DISCUSSION_PERSONA_CATEGORY_SUGGESTIONS.map((cat) => {
          const isSelected = draft.category.trim() === cat;
          return (
            <button
              key={cat}
              type="button"
              aria-pressed={isSelected}
              data-testid={`pack-builder-category-pill-${cat}`}
              onClick={() => {
                onPatchDraft({ category: cat });
              }}
              className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                isSelected
                  ? 'border-[var(--link)] bg-[var(--link-soft)] text-[var(--link)]'
                  : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {formatPersonaCategoryLabel(cat, t)}
            </button>
          );
        })}
      </div>
      <datalist id="pack-builder-category-suggestions">
        {DISCUSSION_PERSONA_CATEGORY_SUGGESTIONS.map((cat) => (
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
  const [draft, setDraft] = useState<DiscussionPackBuilderDraft>(() => ({
    ...initialDraft,
    debaters: initialDraft.debaters.slice(0, MAX_PACK_BUILDER_DEBATERS),
  }));
  const [manualIdEdited, setManualIdEdited] = useState(initialDraft.mode !== 'create');
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<PackBuilderError | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const existingIds = useMemo(() => new Set(personas.map((item) => item.personaId)), [personas]);
  const moderatorPersonas = useMemo(() => personas.filter(isPackModeratorCandidate), [personas]);
  const debaterPersonas = useMemo(() => personas.filter(isPackDebaterCandidate), [personas]);
  const previewToml = useMemo(() => serializeDiscussionPackToml(draft), [draft]);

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

  const handleAddDebater = (): void => {
    if (draft.debaters.length >= MAX_PACK_BUILDER_DEBATERS) {
      return;
    }
    setErrorMessage(null);
    setSuccessMessage(null);
    setDraft((prev) => {
      if (prev.debaters.length >= MAX_PACK_BUILDER_DEBATERS) {
        return prev;
      }
      const used = new Set(prev.debaters.map((seat) => seat.personaId).filter((id) => id.length > 0));
      const nextSeat = createPackBuilderExtraDebaterDraft({
        index: prev.debaters.length,
        usedPersonaIds: used,
        catalog: personas,
        profiles,
      });
      return { ...prev, debaters: [...prev.debaters, nextSeat] };
    });
  };

  const handleRemoveDebater = (index: number): void => {
    if (index < 2) {
      return;
    }
    setErrorMessage(null);
    setSuccessMessage(null);
    setDraft((prev) => ({
      ...prev,
      debaters: prev.debaters.filter((_, idx) => idx !== index),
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
        text: describeError(error, t('discussionSetup.packBuilder.saveFailed')),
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
            onRemove={
              idx >= 2
                ? () => {
                    handleRemoveDebater(idx);
                  }
                : undefined
            }
            onChangeSeat={(patch) => {
              handlePatchDebater(idx, patch);
            }}
          />
        ))}

        {draft.debaters.length < MAX_PACK_BUILDER_DEBATERS ? (
          <button
            type="button"
            data-testid="discussion-pack-builder-add-seat"
            onClick={handleAddDebater}
            className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)]/70 px-3 py-2 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:border-[var(--link)] hover:bg-[var(--card)] hover:text-[var(--foreground)]"
          >
            <PlusIcon className="size-3.5 shrink-0" />
            <span>{t('discussionSetup.setup.addDebater')}</span>
          </button>
        ) : null}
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
