import { useRef, useState, type ChangeEvent, type ReactElement, type RefObject } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionPersonaItem,
  ModeratorSystemPromptItem,
  SkillPackageItem,
  UpsertDiscussionPersonaRequest,
} from '../../api/types';
import { CheckIcon, PlusIcon, RefreshIcon } from '../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import { DiscussionPackBuilderPanel } from './DiscussionPackBuilderPanel';
import { PersonaCatalogListColumn, type PersonaCatalogView } from './PersonaCatalogListColumn';
import { PersonaDefaultModelBindingControl } from './PersonaDefaultModelBindingControl';
import { PersonaTomlCategoryControl } from './PersonaTomlCategoryControl';
import {
  createEmptyPackBuilderDraft,
  personaItemToPackBuilderDraft,
  type DiscussionPackBuilderDraft,
} from './discussionPackSerializer';
import {
  buildDerivedPersonaToml,
  buildPersonaTomlDraft,
  formatPersonaRoleScopeLabel,
  PERSONA_TOML_EXAMPLES,
} from './personaCategoryHelpers';
import {
  MAX_PERSONA_TOML_BYTES,
  validatePersonaTomlDraft,
  type PersonaDraftPreview,
} from './personaTomlValidator';

export interface PersonaManagementWorkbenchProps {
  readonly personas: readonly DiscussionPersonaItem[] | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly moderatorPrompts?: readonly ModeratorSystemPromptItem[] | undefined;
  readonly onUpsert: ((request: UpsertDiscussionPersonaRequest) => Promise<void>) | undefined;
  readonly onDelete: ((personaId: string) => Promise<void>) | undefined;
  readonly onRefresh: (() => void) | undefined;
}

function UploadTrayIcon(): ReactElement {
  return (
    <svg
      className="size-3.5 shrink-0"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 11.5V3.5" />
      <path d="M5.75 6.75L9 3.5l3.25 3.25" />
      <path d="M3.25 12.25v1.5A1.25 1.25 0 004.5 15h9a1.25 1.25 0 001.25-1.25v-1.5" />
    </svg>
  );
}

/** Result banners shared by the TOML editor and the pack builder (e.g. catalog delete outcomes). */
function WorkbenchFeedback({
  errorMessage,
  successMessage,
}: {
  readonly errorMessage: string | null;
  readonly successMessage: string | null;
}): ReactElement {
  return (
    <>
      {errorMessage !== null ? (
        <div
          role="alert"
          data-testid="persona-error-alert"
          className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-3.5 py-2.5 text-xs text-[var(--error)]"
        >
          {errorMessage}
        </div>
      ) : null}
      {successMessage !== null ? (
        <div
          role="status"
          data-testid="persona-success-banner"
          className="rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-3.5 py-2.5 text-xs text-[var(--success)]"
        >
          {successMessage}
        </div>
      ) : null}
    </>
  );
}

function PersonaWorkbenchHeader({
  editorMode,
  busy,
  t,
  onSelectPackMode,
  onSelectTomlMode,
  onRefresh,
}: {
  readonly editorMode: 'toml' | 'pack';
  readonly busy: boolean;
  readonly t: TFunction;
  readonly onSelectPackMode: () => void;
  readonly onSelectTomlMode: () => void;
  readonly onRefresh: (() => void) | undefined;
}): ReactElement {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">
          {t('discussionSetup.workbench.title')}
        </h3>
        <p className="text-xs text-[var(--muted-foreground)]">{t('discussionSetup.workbench.subtitle')}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label={t('discussionSetup.workbench.modeAria')}
          data-testid="persona-workbench-mode-switch"
          className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--sidebar)] p-0.5"
        >
          <button
            type="button"
            data-testid="persona-workbench-mode-pack"
            aria-pressed={editorMode === 'pack'}
            onClick={onSelectPackMode}
            className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              editorMode === 'pack'
                ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            {t('discussionSetup.workbench.modePack')}
          </button>
          <button
            type="button"
            data-testid="persona-workbench-mode-toml"
            aria-pressed={editorMode === 'toml'}
            onClick={onSelectTomlMode}
            className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              editorMode === 'toml'
                ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            {t('discussionSetup.workbench.modeToml')}
          </button>
        </div>

        {onRefresh !== undefined ? (
          <button
            type="button"
            data-testid="refresh-personas-btn"
            onClick={onRefresh}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] disabled:opacity-50"
          >
            <RefreshIcon className="size-3.5" />
            <span>{t('discussionSetup.workbench.refreshList')}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

function PersonaTomlEditorPane({
  t,
  busy,
  isEditing,
  tomlContent,
  sourceCaption,
  activePreview,
  errorMessage,
  successMessage,
  profiles,
  canSave,
  fileInputRef,
  onFileChange,
  onCycleExample,
  onResetNewDraft,
  onChangeToml,
  onVerify,
  onSave,
}: {
  readonly t: TFunction;
  readonly busy: boolean;
  readonly isEditing: boolean;
  readonly tomlContent: string;
  readonly sourceCaption: string | null;
  readonly activePreview: PersonaDraftPreview | null;
  readonly errorMessage: string | null;
  readonly successMessage: string | null;
  readonly profiles: readonly AgentProfileView[];
  readonly canSave: boolean;
  readonly fileInputRef: RefObject<HTMLInputElement | null>;
  readonly onFileChange: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  readonly onCycleExample: () => void;
  readonly onResetNewDraft: () => void;
  readonly onChangeToml: (nextToml: string) => void;
  readonly onVerify: () => void;
  readonly onSave: () => Promise<void>;
}): ReactElement {
  const bindingSuffix =
    activePreview !== null &&
    activePreview.bindingSummary !== undefined &&
    activePreview.bindingSummary !== null
      ? ` · ${t(activePreview.bindingSummary.key, { replace: activePreview.bindingSummary.params })}`
      : '';
  const saveLabelKey = busy
    ? isEditing
      ? 'discussionSetup.workbench.savingEdit'
      : 'discussionSetup.workbench.registering'
    : isEditing
      ? 'discussionSetup.workbench.saveEditButton'
      : 'discussionSetup.workbench.registerButton';

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <h4 className="text-sm font-semibold text-[var(--foreground)]">
              {t(isEditing ? 'discussionSetup.workbench.editTitle' : 'discussionSetup.workbench.registerTitle')}
            </h4>
            <p className="text-xs text-[var(--muted-foreground)]">{t('discussionSetup.workbench.registerHint')}</p>
          </div>
          <span className="text-[11px] text-[var(--muted-foreground)]">{t('discussionSetup.workbench.sizeHint')}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="persona-toml-file-input"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
          >
            <UploadTrayIcon />
            <span>{t('discussionSetup.workbench.importFile')}</span>
            <input
              ref={fileInputRef}
              id="persona-toml-file-input"
              data-testid="persona-toml-file-input"
              type="file"
              accept=".toml,text/plain"
              disabled={busy}
              onChange={(event) => {
                void onFileChange(event);
              }}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            data-testid="fill-persona-toml-example-btn"
            disabled={busy}
            onClick={onCycleExample}
            className="rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-50"
          >
            {t('discussionSetup.workbench.loadExample')}
          </button>

          {isEditing ? (
            <button
              type="button"
              data-testid="new-persona-toml-btn"
              disabled={busy}
              onClick={onResetNewDraft}
              className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] disabled:opacity-50"
            >
              {t('discussionSetup.workbench.newDraftButton')}
            </button>
          ) : null}
        </div>

        <PersonaTomlCategoryControl
          tomlContent={tomlContent}
          disabled={busy}
          onChangeToml={onChangeToml}
        />

        <PersonaDefaultModelBindingControl
          tomlContent={tomlContent}
          profiles={profiles}
          disabled={busy}
          onChangeToml={onChangeToml}
        />

        <div className="space-y-1.5">
          <textarea
            data-testid="persona-toml-textarea"
            aria-label={t('discussionSetup.workbench.textareaAria')}
            rows={13}
            value={tomlContent}
            disabled={busy}
            placeholder={
              'schema_version = 1\nid = "market-experiment-designer"\ndisplay_name = "시장 실험 설계자"\ndescription = "사업 가설을 작은 실험과 판단 기준으로 바꿉니다."\nrole_scope = "debater"\ncategories = ["창업·전략"]\ninstructions = """\n주장에 포함된 가설과 아직 확인하지 못한 사실을 구분합니다.\n"""'
            }
            onChange={(event) => {
              onChangeToml(event.target.value);
            }}
            className="codex-scroll w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 font-mono text-xs leading-relaxed text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--foreground)]/40 focus:outline-none disabled:opacity-60"
          />
          {sourceCaption !== null ? (
            <div
              data-testid="persona-source-caption"
              className="text-[11px] text-[var(--muted-foreground)]"
            >
              {sourceCaption}
            </div>
          ) : null}
        </div>

        {activePreview !== null ? (
          <div
            data-testid="persona-validation-preview"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-3.5 py-2.5 text-xs text-[var(--success)]"
          >
            <div className="flex items-center gap-2 font-medium">
              <CheckIcon className="size-3.5 shrink-0" />
              <span>
                {`${activePreview.displayName} (${activePreview.id}) · ${formatPersonaRoleScopeLabel(activePreview.roleScope, t)} · ${t(activePreview.summaryDetail.key, { replace: activePreview.summaryDetail.params })}${bindingSuffix}`}
              </span>
            </div>
            {activePreview.categories.length > 0 ? (
              <span className="font-mono text-[11px]">{activePreview.categories.join(', ')}</span>
            ) : null}
          </div>
        ) : null}

        <WorkbenchFeedback errorMessage={errorMessage} successMessage={successMessage} />
      </div>

      <div className="space-y-2.5 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            data-testid="verify-persona-toml-btn"
            disabled={busy || tomlContent.trim().length === 0}
            onClick={onVerify}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] disabled:opacity-50"
          >
            {t('discussionSetup.workbench.verify')}
          </button>

          <button
            type="button"
            data-testid="save-persona-toml-btn"
            disabled={busy || activePreview === null || !canSave}
            onClick={() => {
              void onSave();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--foreground)] px-4 py-1.5 text-xs font-medium text-[var(--background)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-40"
          >
            {t(saveLabelKey)}
          </button>
        </div>

        <p className="text-[11px] text-[var(--muted-foreground)]">
          {t(isEditing ? 'discussionSetup.workbench.editingHint' : 'discussionSetup.workbench.noOverwrite')}
        </p>
      </div>
    </>
  );
}

export function PersonaManagementWorkbench({
  personas = [],
  profiles = [],
  availableSkills,
  skillPackages,
  moderatorPrompts = [],
  onUpsert,
  onDelete,
  onRefresh,
}: PersonaManagementWorkbenchProps): ReactElement {
  const { t } = useTranslation();
  const [editorMode, setEditorMode] = useState<'toml' | 'pack'>('toml');
  const [catalogView, setCatalogView] = useState<PersonaCatalogView>('personas');
  /** Saved pack currently loaded in the builder (edit target); null for new drafts and clones. */
  const [activePackId, setActivePackId] = useState<string | null>(null);
  /** Custom single persona currently loaded in the TOML editor for in-place overwrite. */
  const [editingPersonaId, setEditingPersonaId] = useState<string | null>(null);
  const [packBuilderDraft, setPackBuilderDraft] = useState<DiscussionPackBuilderDraft | null>(null);
  const [packDraftNonce, setPackDraftNonce] = useState(0);
  const [fileName, setFileName] = useState('');
  const [sourceCaption, setSourceCaption] = useState<string | null>(null);
  const [exampleIndex, setExampleIndex] = useState(0);
  const [tomlContent, setTomlContent] = useState('');
  const [verifiedState, setVerifiedState] = useState<{
    readonly source: string;
    readonly preview: PersonaDraftPreview;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activePreview: PersonaDraftPreview | null =
    verifiedState !== null && verifiedState.source === tomlContent && tomlContent.trim().length > 0
      ? verifiedState.preview
      : null;

  const resetFeedback = (): void => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setVerifiedState(null);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    if (file === undefined) {
      return;
    }
    resetFeedback();
    if (file.size > MAX_PERSONA_TOML_BYTES) {
      setErrorMessage(t('discussionSetup.workbench.fileTooLarge'));
      if (fileInputRef.current !== null) {
        fileInputRef.current.value = '';
      }
      return;
    }
    try {
      const content =
        typeof file.text === 'function' ? await file.text() : await new Response(file).text();
      setEditingPersonaId(null);
      setFileName(file.name);
      setSourceCaption(t('discussionSetup.workbench.importedFile', { name: file.name }));
      setTomlContent(content);
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : t('discussionSetup.workbench.readFailed'));
    } finally {
      if (fileInputRef.current !== null) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleCycleExample = (): void => {
    const preset = PERSONA_TOML_EXAMPLES[exampleIndex % PERSONA_TOML_EXAMPLES.length];
    if (preset === undefined) {
      return;
    }
    resetFeedback();
    setEditingPersonaId(null);
    setFileName(preset.fileName);
    setSourceCaption(t(preset.captionKey));
    setTomlContent(preset.toml);
    setExampleIndex((prev) => (prev + 1) % PERSONA_TOML_EXAMPLES.length);
  };

  const handleResetNewTomlDraft = (): void => {
    resetFeedback();
    setEditingPersonaId(null);
    setFileName('');
    setSourceCaption(null);
    setTomlContent('');
  };

  const handleVerify = (): PersonaDraftPreview | null => {
    setSuccessMessage(null);
    const result = validatePersonaTomlDraft(tomlContent, personas, editingPersonaId);
    if (!result.ok) {
      setVerifiedState(null);
      setErrorMessage(t(result.error.key, { replace: result.error.params }));
      return null;
    }
    setErrorMessage(null);
    setVerifiedState({ source: tomlContent, preview: result.preview });
    return result.preview;
  };

  const handleSave = async (): Promise<void> => {
    if (onUpsert === undefined) {
      return;
    }
    const preview = activePreview ?? handleVerify();
    if (preview === null) {
      return;
    }
    const isOverwriteEdit = editingPersonaId !== null && preview.id === editingPersonaId;
    setBusy(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const trimmedFile = fileName.trim();
      await onUpsert({
        fileName: trimmedFile.length > 0 ? trimmedFile : `${preview.id}.toml`,
        tomlContent: tomlContent.trim(),
        ...(isOverwriteEdit ? { overwrite: true } : {}),
      });
      setEditingPersonaId(null);
      setTomlContent('');
      setFileName('');
      setSourceCaption(null);
      setVerifiedState(null);
      setSuccessMessage(
        t(isOverwriteEdit ? 'discussionSetup.workbench.updated' : 'discussionSetup.workbench.registered', {
          name: preview.displayName,
          id: preview.id,
        }),
      );
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : t('discussionSetup.workbench.registerFailed'));
    } finally {
      setBusy(false);
    }
  };

  function startNewPackDraft(): void {
    setPackBuilderDraft(
      createEmptyPackBuilderDraft({
        catalog: personas,
        profiles,
        existingIds: new Set(personas.map((item) => item.personaId)),
      }),
    );
    setPackDraftNonce((prev) => prev + 1);
    setActivePackId(null);
  }

  const handleDelete =
    onDelete === undefined
      ? undefined
      : async (personaId: string): Promise<void> => {
          setErrorMessage(null);
          setSuccessMessage(null);
          try {
            await onDelete(personaId);
            if (personaId === activePackId) {
              // The builder must not keep editing (and later silently re-create) a deleted pack.
              startNewPackDraft();
            }
            if (personaId === editingPersonaId) {
              handleResetNewTomlDraft();
            }
            setSuccessMessage(t('discussionSetup.workbench.deleted', { id: personaId }));
          } catch (error: unknown) {
            setErrorMessage(error instanceof Error ? error.message : t('discussionSetup.workbench.deleteFailed'));
          }
        };

  const handleEditPersona = (persona: DiscussionPersonaItem): void => {
    if (persona.builtIn) {
      return;
    }
    const draft = buildPersonaTomlDraft(persona, {
      mode: 'edit',
      catalog: personas,
      profiles,
    });
    resetFeedback();
    setEditorMode('toml');
    setEditingPersonaId(persona.personaId);
    setFileName(draft.fileName);
    setSourceCaption(
      t('discussionSetup.workbench.editingCaption', {
        name: persona.displayName,
        id: persona.personaId,
      }),
    );
    setTomlContent(draft.toml);
  };

  const handleLoadDerivedToml = (persona: DiscussionPersonaItem): void => {
    const derived = buildDerivedPersonaToml(persona, { catalog: personas, profiles });
    resetFeedback();
    setEditorMode('toml');
    setEditingPersonaId(null);
    setFileName(derived.fileName);
    setSourceCaption(t('discussionSetup.workbench.derivedCaption', { name: persona.displayName }));
    setTomlContent(derived.toml);
  };

  const handleSwitchToPackBuilder = (): void => {
    if (packBuilderDraft === null) {
      startNewPackDraft();
    }
    setEditorMode('pack');
    setCatalogView('packs');
  };

  const handleOpenPackInBuilder = (pack: DiscussionPersonaItem): void => {
    resetFeedback();
    setPackBuilderDraft(personaItemToPackBuilderDraft(pack, { catalog: personas, profiles }));
    setPackDraftNonce((prev) => prev + 1);
    setActivePackId(pack.builtIn ? null : pack.personaId);
    setEditorMode('pack');
  };

  return (
    <div data-testid="discussion-persona-settings-card" className="space-y-4">
      <PersonaWorkbenchHeader
        editorMode={editorMode}
        busy={busy}
        t={t}
        onSelectPackMode={handleSwitchToPackBuilder}
        onSelectTomlMode={() => {
          setEditorMode('toml');
        }}
        onRefresh={onRefresh}
      />

      <div className="grid grid-cols-1 items-start rounded-2xl border border-[var(--card-border)] bg-[var(--card)] lg:grid-cols-12">
        <PersonaCatalogListColumn
          personas={personas}
          busy={busy}
          view={catalogView}
          activePackId={editorMode === 'pack' ? activePackId : null}
          activeEditingPersonaId={editorMode === 'toml' ? editingPersonaId : null}
          onChangeView={setCatalogView}
          onDelete={handleDelete}
          onEditPersona={handleEditPersona}
          onLoadDerivedToml={handleLoadDerivedToml}
          onOpenPackInBuilder={onUpsert === undefined ? undefined : handleOpenPackInBuilder}
        />

        <div className="flex min-w-0 flex-col space-y-4 p-5 [--pack-save-inset:1.75rem] sm:p-6 lg:col-span-7 lg:border-l lg:border-[var(--card-border)]">
          {editorMode === 'pack' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--muted-foreground)]">{t('discussionSetup.packBuilder.intro')}</p>
                <button
                  type="button"
                  data-testid="persona-workbench-new-pack-btn"
                  onClick={() => {
                    resetFeedback();
                    startNewPackDraft();
                  }}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]"
                >
                  <PlusIcon className="size-3 shrink-0" />
                  <span>{t('discussionSetup.packBuilder.newPack')}</span>
                </button>
              </div>
              <WorkbenchFeedback errorMessage={errorMessage} successMessage={successMessage} />
              {packBuilderDraft !== null && onUpsert !== undefined ? (
                <DiscussionPackBuilderPanel
                  key={`workbench-pack-${String(packDraftNonce)}-${packBuilderDraft.id}`}
                  initialDraft={packBuilderDraft}
                  personas={personas}
                  profiles={profiles}
                  moderatorPrompts={moderatorPrompts}
                  availableSkills={availableSkills}
                  skillPackages={skillPackages}
                  onSave={onUpsert}
                  onSavedSuccess={setActivePackId}
                />
              ) : (
                <p className="text-xs text-[var(--muted-foreground)]">{t('discussionSetup.packBuilder.unavailable')}</p>
              )}
            </div>
          ) : (
            <PersonaTomlEditorPane
              t={t}
              busy={busy}
              isEditing={editingPersonaId !== null}
              tomlContent={tomlContent}
              sourceCaption={sourceCaption}
              activePreview={activePreview}
              errorMessage={errorMessage}
              successMessage={successMessage}
              profiles={profiles}
              canSave={onUpsert !== undefined}
              fileInputRef={fileInputRef}
              onFileChange={handleFileChange}
              onCycleExample={handleCycleExample}
              onResetNewDraft={handleResetNewTomlDraft}
              onChangeToml={(nextToml) => {
                setTomlContent(nextToml);
                setErrorMessage(null);
                setSuccessMessage(null);
              }}
              onVerify={() => {
                handleVerify();
              }}
              onSave={handleSave}
            />
          )}
        </div>
      </div>
    </div>
  );
}
