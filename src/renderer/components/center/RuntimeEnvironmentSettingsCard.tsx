import { useId, useState, type ReactElement } from 'react';
import {
  validateRuntimeSettingsDraft,
  type ConsoleRuntimeSettingsResponse,
  type UpdateConsoleRuntimeSettingsRequest,
} from '../../api/runtimeSettingsHelpers';
import { FolderOpenIcon, RefreshIcon } from '../icons/MonolineIcons';

export interface RuntimeEnvironmentSettingsCardProps {
  readonly settings: ConsoleRuntimeSettingsResponse | null | undefined;
  readonly busy?: boolean | undefined;
  readonly error?: string | null | undefined;
  readonly onRefresh?: (() => void | Promise<void>) | undefined;
  readonly onSave?:
    | ((request: UpdateConsoleRuntimeSettingsRequest) => void | Promise<void>)
    | undefined;
  readonly onPickDirectory?: (() => Promise<string | null>) | undefined;
}

const SECONDARY_BTN_CLASS =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-50 transition-colors duration-150';

const PRIMARY_BTN_CLASS =
  'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-50 hover:opacity-90 transition-opacity duration-150';

const INPUT_CLASS =
  'w-full px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none';

function DomainLiveStatusBadge({
  publicDomain,
}: {
  readonly publicDomain: string | null | undefined;
}): ReactElement {
  const isRegistered =
    publicDomain !== null && publicDomain !== undefined && publicDomain.trim().length > 0;
  if (isRegistered) {
    return (
      <span
        data-testid="runtime-domain-status-badge"
        data-registered="true"
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--success)]/30 bg-[var(--success)]/15 text-[var(--success)] font-mono text-[11px] font-medium"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" />
        <span>도메인 적용됨 · MCP 활성</span>
      </span>
    );
  }
  return (
    <span
      data-testid="runtime-domain-status-badge"
      data-registered="false"
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--warning)]/30 bg-[var(--warning)]/15 text-[var(--warning)] font-mono text-[11px] font-medium"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-[var(--warning)]" aria-hidden="true" />
      <span>로컬 전용 (127.0.0.1:7979 · 원격 MCP 도메인 미등록)</span>
    </span>
  );
}

function EffectiveRuntimeSummary({
  settings,
}: {
  readonly settings: ConsoleRuntimeSettingsResponse;
}): ReactElement {
  return (
    <div
      data-testid="runtime-effective-summary"
      className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3 space-y-2 text-[11px] font-mono"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[var(--muted-foreground)]">
          Gateway Origin:{' '}
          <span className="text-[var(--foreground)]">{settings.effectiveGatewayOrigin}</span>
        </span>
        <span className="text-[var(--muted-foreground)]">
          MCP Origin:{' '}
          <span className="text-[var(--foreground)]">
            {settings.effectiveMcpOrigin.length > 0
              ? settings.effectiveMcpOrigin
              : settings.effectiveGatewayOrigin}
          </span>
        </span>
      </div>
      {settings.effectiveExcludedBuildRoots.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[var(--muted-foreground)]">적용된 제외 경로:</span>
          {settings.effectiveExcludedBuildRoots.map((rootPath) => (
            <span
              key={rootPath}
              className="px-2 py-0.5 rounded-full bg-[var(--card)] border border-[var(--card-border)] text-[var(--foreground)] break-all"
            >
              {rootPath}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function RuntimeEnvironmentSettingsCard({
  settings,
  busy = false,
  error = null,
  onRefresh,
  onSave,
  onPickDirectory,
}: RuntimeEnvironmentSettingsCardProps): ReactElement {
  const domainInputId = useId();
  const buildRootInputId = useId();

  const [draftPublicDomain, setDraftPublicDomain] = useState<string>(
    () => settings?.publicDomain ?? '',
  );
  const [draftExcludedBuildRoot, setDraftExcludedBuildRoot] = useState<string>(
    () => settings?.excludedBuildRoot ?? '',
  );
  const [syncedSettings, setSyncedSettings] = useState(settings);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);

  if (settings !== syncedSettings) {
    setSyncedSettings(settings);
    if (settings !== null && settings !== undefined) {
      setDraftPublicDomain(settings.publicDomain ?? '');
      setDraftExcludedBuildRoot(settings.excludedBuildRoot ?? '');
      setValidationError(null);
    }
  }

  const handlePickFolder = async (): Promise<void> => {
    const picker =
      onPickDirectory ??
      (typeof window !== 'undefined' ? window.heterarchyDesktop?.pickDirectory : undefined);
    if (picker === undefined) {
      return;
    }
    const chosen = await picker();
    if (chosen !== null && chosen.trim().length > 0) {
      setDraftExcludedBuildRoot(chosen.trim());
      setValidationError(null);
      setSavedFeedback(false);
    }
  };

  const handleReset = (): void => {
    setDraftPublicDomain('');
    setDraftExcludedBuildRoot('');
    setValidationError(null);
    setSavedFeedback(false);
  };

  const handleSave = async (): Promise<void> => {
    setSavedFeedback(false);
    const validated = validateRuntimeSettingsDraft({
      publicDomain: draftPublicDomain,
      excludedBuildRoot: draftExcludedBuildRoot,
    });
    if (!validated.ok) {
      setValidationError(validated.error);
      return;
    }
    setValidationError(null);
    setDraftPublicDomain(validated.value.publicDomain ?? '');
    setDraftExcludedBuildRoot(validated.value.excludedBuildRoot ?? '');
    try {
      await onSave?.(validated.value);
      setSavedFeedback(true);
    } catch {
      // Upstream error is surfaced via the `error` prop.
    }
  };

  const displayError = validationError ?? error ?? null;

  return (
    <div
      data-testid="runtime-environment-settings-card"
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            공개 도메인 &amp; 외장 빌드·캐시 제외 경로
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DomainLiveStatusBadge publicDomain={settings?.publicDomain} />
          {onRefresh !== undefined ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void onRefresh();
              }}
              className={SECONDARY_BTN_CLASS}
            >
              <RefreshIcon className="w-3.5 h-3.5" />
              <span>환경 설정 새로고침</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="p-4 space-y-4">
        {displayError !== null ? (
          <div
            role="alert"
            data-testid="runtime-settings-error"
            className="px-4 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            {displayError}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label
            htmlFor={domainInputId}
            className="block text-xs font-semibold text-[var(--foreground)]"
          >
            사용할 공개 도메인 (Gateway · 원격 OAuth MCP 일괄 적용)
          </label>
          <input
            id={domainInputId}
            data-testid="runtime-public-domain-input"
            type="text"
            value={draftPublicDomain}
            disabled={busy}
            onChange={(event) => {
              setDraftPublicDomain(event.target.value);
              setValidationError(null);
              setSavedFeedback(false);
            }}
            placeholder="비워두면 로컬 127.0.0.1:7979 사용 (예: https://mcp.example.com)"
            className={INPUT_CLASS}
          />
          <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">
            도메인을 입력하지 않으면 로컬 기본값(http://127.0.0.1:7979)으로 동작하며, HTTPS 도메인을 등록하면 원격 접속 및 OAuth 2.0 MCP 엔드포인트(/.well-known/*, /mcp)에 일괄 적용됩니다.
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={buildRootInputId}
            className="block text-xs font-semibold text-[var(--foreground)]"
          >
            외장 빌드·캐시 제외 경로 (Rust Build / Staging Root)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id={buildRootInputId}
              data-testid="runtime-excluded-build-root-input"
              type="text"
              value={draftExcludedBuildRoot}
              disabled={busy}
              onChange={(event) => {
                setDraftExcludedBuildRoot(event.target.value);
                setValidationError(null);
                setSavedFeedback(false);
              }}
              placeholder="비워두면 환경변수(HETERARCHY_EXCLUDED_BUILD_ROOT)만 적용 (예: /Volumes/ExternalSSD/RustBuild)"
              className="flex-1 min-w-56 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
            />
            <button
              type="button"
              data-testid="pick-excluded-build-root-btn"
              disabled={busy}
              onClick={() => {
                void handlePickFolder();
              }}
              className={SECONDARY_BTN_CLASS}
            >
              <FolderOpenIcon className="w-3.5 h-3.5" />
              <span>폴더 선택</span>
            </button>
            <button
              type="button"
              data-testid="reset-runtime-settings-btn"
              disabled={busy}
              onClick={handleReset}
              className={SECONDARY_BTN_CLASS}
            >
              <span>초기화</span>
            </button>
            <button
              type="button"
              data-testid="save-runtime-settings-btn"
              disabled={busy || onSave === undefined}
              onClick={() => {
                void handleSave();
              }}
              className={PRIMARY_BTN_CLASS}
            >
              <span>{busy ? '저장 중...' : '환경 설정 저장'}</span>
            </button>
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">
            지정한 외장 빌드·캐시 경로는 에이전트 작업공간(worktree), CLI 실행 파일, 미디어 스테이징 경로에서 자동 제외됩니다.
          </p>
        </div>

        {savedFeedback && displayError === null ? (
          <div
            data-testid="runtime-settings-saved-notice"
            className="text-xs text-[var(--success)] font-medium"
          >
            환경 설정이 저장되었으며 Gateway 및 MCP 상태에 반영되었습니다.
          </div>
        ) : null}

        {settings !== null && settings !== undefined ? (
          <EffectiveRuntimeSummary settings={settings} />
        ) : null}
      </div>
    </div>
  );
}
