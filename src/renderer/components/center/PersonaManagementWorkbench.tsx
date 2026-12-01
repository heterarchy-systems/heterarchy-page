import { useRef, useState, type ChangeEvent, type ReactElement } from 'react';
import type { DiscussionPersonaItem, UpsertDiscussionPersonaRequest } from '../../api/types';
import { CheckIcon, RefreshIcon } from '../icons/MonolineIcons';
import { PersonaCatalogListColumn } from './PersonaCatalogListColumn';
import {
  buildDerivedPersonaToml,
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

export function PersonaManagementWorkbench({
  personas = [],
  onUpsert,
  onDelete,
  onRefresh,
}: PersonaManagementWorkbenchProps): ReactElement {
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
      setErrorMessage('TOML 파일 크기는 32 KiB를 초과할 수 없습니다.');
      if (fileInputRef.current !== null) {
        fileInputRef.current.value = '';
      }
      return;
    }
    try {
      const content =
        typeof file.text === 'function' ? await file.text() : await new Response(file).text();
      setFileName(file.name);
      setSourceCaption(`가져온 파일: ${file.name}`);
      setTomlContent(content);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : '선택한 .toml 파일을 읽지 못했습니다.',
      );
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
    setFileName(preset.fileName);
    setSourceCaption(preset.caption);
    setTomlContent(preset.toml);
    setExampleIndex((prev) => (prev + 1) % PERSONA_TOML_EXAMPLES.length);
  };

  const handleVerify = (): PersonaDraftPreview | null => {
    setSuccessMessage(null);
    const result = validatePersonaTomlDraft(tomlContent, personas);
    if (!result.ok) {
      setVerifiedState(null);
      setErrorMessage(result.error);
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
    setBusy(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const trimmedFile = fileName.trim();
      await onUpsert({
        fileName: trimmedFile.length > 0 ? trimmedFile : `${preview.id}.toml`,
        tomlContent: tomlContent.trim(),
      });
      setTomlContent('');
      setFileName('');
      setSourceCaption(null);
      setVerifiedState(null);
      setSuccessMessage(`페르소나 "${preview.displayName}"(${preview.id})가 등록되었습니다.`);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : '페르소나 .toml 등록에 실패했습니다.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete =
    onDelete === undefined
      ? undefined
      : async (personaId: string): Promise<void> => {
          setErrorMessage(null);
          setSuccessMessage(null);
          try {
            await onDelete(personaId);
            setSuccessMessage(`페르소나 "${personaId}"를 삭제했습니다.`);
          } catch (error: unknown) {
            setErrorMessage(
              error instanceof Error ? error.message : '페르소나 삭제에 실패했습니다.',
            );
          }
        };

  const handleLoadDerivedToml = (persona: DiscussionPersonaItem): void => {
    const derived = buildDerivedPersonaToml(persona);
    resetFeedback();
    setFileName(derived.fileName);
    setSourceCaption(`"${persona.displayName}" 기반 사본 초안`);
    setTomlContent(derived.toml);
  };

  return (
    <div data-testid="discussion-persona-settings-card" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">
            페르소나 관리
          </h3>
          <p className="text-xs text-[var(--muted-foreground)]">
            TOML로 관점과 지침을 등록하고, 역할과 분야를 관리합니다.
          </p>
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
            <span>목록 새로고침</span>
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)] lg:grid-cols-12">
        <PersonaCatalogListColumn
          personas={personas}
          busy={busy}
          onDelete={handleDelete}
          onLoadDerivedToml={handleLoadDerivedToml}
        />

        <div className="flex flex-col justify-between space-y-4 p-5 sm:p-6 lg:col-span-7">
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-[var(--foreground)]">페르소나 등록</h4>
                <p className="text-xs text-[var(--muted-foreground)]">
                  파일을 가져오거나 TOML을 붙여넣은 뒤 내용을 확인하세요.
                </p>
              </div>
              <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                .toml · 최대 32 KiB
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="persona-toml-file-input"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)]"
              >
                <UploadTrayIcon />
                <span>.toml 파일 가져오기</span>
                <input
                  ref={fileInputRef}
                  id="persona-toml-file-input"
                  data-testid="persona-toml-file-input"
                  type="file"
                  accept=".toml,text/plain"
                  disabled={busy}
                  onChange={(event) => {
                    void handleFileChange(event);
                  }}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                data-testid="fill-persona-toml-example-btn"
                disabled={busy}
                onClick={handleCycleExample}
                className="rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-50"
              >
                예제 불러오기
              </button>
            </div>

            <div className="space-y-1.5">
              <textarea
                data-testid="persona-toml-textarea"
                aria-label="페르소나 TOML 내용"
                rows={13}
                value={tomlContent}
                disabled={busy}
                placeholder={
                  'schema_version = 1\nid = "market-experiment-designer"\ndisplay_name = "시장 실험 설계자"\ndescription = "사업 가설을 작은 실험과 판단 기준으로 바꿉니다."\nrole_scope = "debater"\ncategories = ["창업·비즈니스"]\ninstructions = """\n주장에 포함된 가설과 아직 확인하지 못한 사실을 구분합니다.\n"""'
                }
                onChange={(event) => {
                  setTomlContent(event.target.value);
                  setErrorMessage(null);
                  setSuccessMessage(null);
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
                    {`${activePreview.displayName} (${activePreview.id}) · ${formatPersonaRoleScopeLabel(activePreview.roleScope)} · ${activePreview.summaryDetail}`}
                  </span>
                </div>
                {activePreview.categories.length > 0 ? (
                  <span className="font-mono text-[11px]">
                    {activePreview.categories.join(', ')}
                  </span>
                ) : null}
              </div>
            ) : null}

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
                aria-live="polite"
                data-testid="persona-success-banner"
                className="rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-3.5 py-2.5 text-xs text-[var(--success)]"
              >
                {successMessage}
              </div>
            ) : null}
          </div>

          <div className="space-y-2.5 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                data-testid="verify-persona-toml-btn"
                disabled={busy || tomlContent.trim().length === 0}
                onClick={() => {
                  handleVerify();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] disabled:opacity-50"
              >
                내용 확인
              </button>

              <button
                type="button"
                data-testid="save-persona-toml-btn"
                disabled={busy || activePreview === null || onUpsert === undefined}
                onClick={() => {
                  void handleSave();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--foreground)] px-4 py-1.5 text-xs font-medium text-[var(--background)] transition-opacity duration-150 hover:opacity-90 disabled:opacity-40"
              >
                {busy ? '등록 중...' : '페르소나 등록'}
              </button>
            </div>

            <p className="text-[11px] text-[var(--muted-foreground)]">
              기존 페르소나를 같은 ID로 덮어쓰지 않습니다.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
