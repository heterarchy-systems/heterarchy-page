import { useId, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  validateRuntimeSettingsDraft,
  type RuntimeSettingsView,
  type UpdateConsoleRuntimeSettingsRequest,
} from '../../api/runtimeSettingsHelpers';
import { FolderOpenIcon, RefreshIcon } from '../icons/MonolineIcons';

export interface RuntimeEnvironmentSettingsCardProps {
  readonly settings: RuntimeSettingsView | null | undefined;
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
  const { t } = useTranslation();
  const isRegistered =
    publicDomain !== null && publicDomain !== undefined && publicDomain.trim().length > 0;
  if (isRegistered) {
    return (
      <span
        data-testid="runtime-domain-status-badge"
        data-registered="true"
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--success)]/30 bg-[var(--success)]/15 text-[var(--success)] text-[11px] font-medium"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" />
        <span>{t('admin.runtimeEnv.domainApplied')}</span>
      </span>
    );
  }
  return (
    <span
      data-testid="runtime-domain-status-badge"
      data-registered="false"
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--warning)]/30 bg-[var(--warning)]/15 text-[var(--warning)] text-[11px] font-medium"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-[var(--warning)]" aria-hidden="true" />
      <span>{t('admin.runtimeEnv.localOnly')}</span>
    </span>
  );
}

function EffectiveRuntimeSummary({
  settings,
}: {
  readonly settings: RuntimeSettingsView;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="runtime-effective-summary"
      className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3 space-y-2 text-[11px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[var(--muted-foreground)]">
          Gateway Origin:{' '}
          <span className="font-mono text-[var(--foreground)]">{settings.effectiveGatewayOrigin}</span>
        </span>
        <span className="text-[var(--muted-foreground)]">
          MCP Origin:{' '}
          <span className="font-mono text-[var(--foreground)]">
            {settings.effectiveMcpOrigin.length > 0
              ? settings.effectiveMcpOrigin
              : settings.effectiveGatewayOrigin}
          </span>
        </span>
      </div>
      {settings.effectiveExcludedBuildRoots.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[var(--muted-foreground)]">{t('admin.runtimeEnv.excludedInEffect')}</span>
          {settings.effectiveExcludedBuildRoots.map((rootPath) => (
            <span
              key={rootPath}
              className="px-2 py-0.5 rounded-full bg-[var(--card)] border border-[var(--card-border)] font-mono text-[var(--foreground)] break-all"
            >
              {rootPath}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The domain is the only editable value on a desktop copy; saving it unchanged could clear the stored one. */
function isUnchangedDesktopCopy(settings: RuntimeSettingsView, draftPublicDomain: string): boolean {
  return (
    settings.source === 'desktop' && draftPublicDomain.trim() === (settings.publicDomain ?? '')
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
  const { t } = useTranslation();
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

  const isLoaded = settings !== null && settings !== undefined;
  // Before a load the empty inputs are not the stored values; saving them would erase those.
  const locked = busy || !isLoaded;
  // The desktop copy of this path may be stale and is never sent, so it cannot be edited.
  const rootLocked = locked || settings.source === 'desktop';
  if (settings !== syncedSettings) {
    setSyncedSettings(settings);
    if (isLoaded) {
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
    if (!rootLocked) {
      setDraftExcludedBuildRoot('');
    }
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
      setValidationError(t(validated.error));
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

  const displayError = validationError ?? error;

  return (
    <div
      data-testid="runtime-environment-settings-card"
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('admin.runtimeEnv.title')}</h3>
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
              <span>{t('admin.runtimeEnv.refresh')}</span>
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
            {t('admin.runtimeEnv.domainLabel')}
          </label>
          <input
            id={domainInputId}
            data-testid="runtime-public-domain-input"
            type="text"
            value={draftPublicDomain}
            disabled={locked}
            onChange={(event) => {
              setDraftPublicDomain(event.target.value);
              setValidationError(null);
              setSavedFeedback(false);
            }}
            placeholder={t('admin.runtimeEnv.domainPlaceholder')}
            className={INPUT_CLASS}
          />
          <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t('admin.runtimeEnv.domainHint')}</p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={buildRootInputId}
            className="block text-xs font-semibold text-[var(--foreground)]"
          >
            {t('admin.runtimeEnv.rootLabel')}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id={buildRootInputId}
              data-testid="runtime-excluded-build-root-input"
              type="text"
              value={draftExcludedBuildRoot}
              disabled={rootLocked}
              onChange={(event) => {
                setDraftExcludedBuildRoot(event.target.value);
                setValidationError(null);
                setSavedFeedback(false);
              }}
              placeholder={t('admin.runtimeEnv.rootPlaceholder')}
              className="flex-1 min-w-56 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
            />
            <button
              type="button"
              data-testid="pick-excluded-build-root-btn"
              disabled={rootLocked}
              onClick={() => {
                void handlePickFolder();
              }}
              className={SECONDARY_BTN_CLASS}
            >
              <FolderOpenIcon className="w-3.5 h-3.5" />
              <span>{t('admin.runtimeEnv.chooseFolder')}</span>
            </button>
            <button
              type="button"
              data-testid="reset-runtime-settings-btn"
              disabled={locked}
              onClick={handleReset}
              className={SECONDARY_BTN_CLASS}
            >
              <span>{t('admin.runtimeEnv.reset')}</span>
            </button>
            <button
              type="button"
              data-testid="save-runtime-settings-btn"
              disabled={
                locked || onSave === undefined || isUnchangedDesktopCopy(settings, draftPublicDomain)
              }
              onClick={() => {
                void handleSave();
              }}
              className={PRIMARY_BTN_CLASS}
            >
              <span>{busy ? t('admin.runtimeEnv.saving') : t('admin.runtimeEnv.save')}</span>
            </button>
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t('admin.runtimeEnv.rootHint')}</p>
        </div>

        {savedFeedback && displayError === null ? (
          <div
            data-testid="runtime-settings-saved-notice"
            className="text-xs text-[var(--success)] font-medium"
          >
            {t('admin.runtimeEnv.saved')}
          </div>
        ) : null}

        {isLoaded ? (
          <EffectiveRuntimeSummary settings={settings} />
        ) : null}
      </div>
    </div>
  );
}
