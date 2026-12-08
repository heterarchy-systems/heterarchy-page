import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CliLoginState,
  CliPathSource,
  CliSettingsResponse,
  CliToolKey,
  CliToolStatus,
} from '../../api/types';
import { RefreshIcon } from '../icons/MonolineIcons';

export interface CliConnectionCardProps {
  readonly settings: CliSettingsResponse | null | undefined;
  readonly busy: boolean;
  readonly error: string | null | undefined;
  readonly onRefresh?: (() => void | Promise<void>) | undefined;
  readonly onSavePath?: ((tool: CliToolKey, path: string | null) => void | Promise<void>) | undefined;
  readonly onToggleEnabled?: ((tool: CliToolKey, enabled: boolean) => void | Promise<void>) | undefined;
}

const SOURCE_LABEL_KEYS = {
  configured: 'admin.cliConnection.source.configured',
  path: 'admin.cliConnection.source.path',
  login_shell: 'admin.cliConnection.source.loginShell',
  known_dir: 'admin.cliConnection.source.knownDir',
  configured_invalid: 'admin.cliConnection.source.configuredInvalid',
  not_found: 'admin.cliConnection.source.notFound',
} as const satisfies Readonly<Record<CliPathSource, string>>;

const LOGIN_LABEL_KEYS = {
  logged_in: 'admin.cliConnection.login.loggedIn',
  logged_out: 'admin.cliConnection.login.loggedOut',
  unknown: 'admin.cliConnection.login.unknown',
} as const satisfies Readonly<Record<CliLoginState, string>>;

function loginBadgeClass(state: CliLoginState): string {
  switch (state) {
    case 'logged_in':
      return 'px-2 py-0.5 rounded-full bg-[var(--success)]/15 text-[var(--success)] font-mono text-[11px] font-medium';
    case 'logged_out':
      return 'px-2 py-0.5 rounded-full bg-[var(--error)]/15 text-[var(--error)] font-mono text-[11px] font-medium';
    case 'unknown':
      return 'px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[var(--muted-foreground)] font-mono text-[11px] font-medium';
  }
}

function cliStatusDotClass(enabled: boolean, found: boolean): string {
  if (!enabled) {
    return 'w-2 h-2 rounded-full bg-[var(--muted-foreground)]/50 shrink-0';
  }
  return found
    ? 'w-2 h-2 rounded-full bg-[var(--success)] shrink-0'
    : 'w-2 h-2 rounded-full bg-[var(--error)] shrink-0';
}

function cliPathPlaceholder(tool: CliToolKey): string {
  if (tool === 'codex') return '/opt/homebrew/bin/codex';
  if (tool === 'claude') return '~/.local/bin/claude';
  return '/path/to/agy';
}

function CliEnabledTogglePill({
  status,
  busy,
  isLastEnabled,
  onToggleEnabled,
}: {
  readonly status: CliToolStatus;
  readonly busy: boolean;
  readonly isLastEnabled: boolean;
  readonly onToggleEnabled: CliConnectionCardProps['onToggleEnabled'];
}): ReactElement {
  const { t } = useTranslation();
  const toggleDisabled = busy || onToggleEnabled === undefined || isLastEnabled;
  const toggleTitle = isLastEnabled
    ? t('admin.cliConnection.lastEnabledGuard')
    : t('admin.cliConnection.toggleEnabledTitle', { tool: status.displayName });

  return (
    <label
      title={toggleTitle}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-mono text-[11px] font-medium select-none transition-colors duration-150 ${
        status.enabled
          ? 'border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]'
          : 'border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]'
      } ${toggleDisabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <input
        type="checkbox"
        data-testid={`cli-enabled-toggle-${status.tool}`}
        checked={status.enabled}
        disabled={toggleDisabled}
        title={toggleTitle}
        aria-label={t('admin.cliConnection.toggleEnabledAria', { tool: status.displayName })}
        onChange={(event) => {
          void onToggleEnabled?.(status.tool, event.target.checked);
        }}
        className="accent-[var(--foreground)] cursor-pointer disabled:cursor-not-allowed"
      />
      <span data-testid={`cli-enabled-badge-${status.tool}`}>
        {t(status.enabled ? 'admin.cliConnection.enabledBadge' : 'admin.cliConnection.disabledBadge')}
      </span>
    </label>
  );
}

function CliToolRow({
  status,
  busy,
  isLastEnabled,
  onSavePath,
  onToggleEnabled,
}: {
  readonly status: CliToolStatus;
  readonly busy: boolean;
  readonly isLastEnabled: boolean;
  readonly onSavePath: CliConnectionCardProps['onSavePath'];
  readonly onToggleEnabled: CliConnectionCardProps['onToggleEnabled'];
}): ReactElement {
  const { t } = useTranslation();
  const [draftPath, setDraftPath] = useState(status.configuredPath ?? '');
  const trimmed = draftPath.trim();

  return (
    <div
      data-testid={`cli-tool-${status.tool}`}
      data-enabled={status.enabled ? 'true' : 'false'}
      className={
        status.enabled
          ? 'rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-4 space-y-3 transition-opacity duration-150'
          : 'rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/55 opacity-75 p-4 space-y-3 transition-opacity duration-150'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={cliStatusDotClass(status.enabled, status.executableValid)}
            aria-hidden="true"
          />
          <span className="text-sm font-semibold text-[var(--foreground)]">{status.displayName}</span>
          <span
            data-testid={`cli-source-${status.tool}`}
            className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-[11px] text-[var(--muted-foreground)]"
          >
            {t(SOURCE_LABEL_KEYS[status.source])}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {status.version !== null ? (
            <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-[11px] text-[var(--foreground)]">
              {status.version}
            </span>
          ) : null}
          <span data-testid={`cli-login-${status.tool}`} className={loginBadgeClass(status.loginState)}>
            {t(LOGIN_LABEL_KEYS[status.loginState])}
          </span>
          <CliEnabledTogglePill
            status={status}
            busy={busy}
            isLastEnabled={isLastEnabled}
            onToggleEnabled={onToggleEnabled}
          />
        </div>
      </div>

      {!status.enabled ? (
        <div
          data-testid={`cli-disabled-notice-${status.tool}`}
          className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)]/70 text-[11px] text-[var(--muted-foreground)]"
        >
          {t('admin.cliConnection.disabledNotice')}
        </div>
      ) : null}

      <div className="space-y-1 text-[11px] text-[var(--muted-foreground)]">
        <div className="break-all">
          {t('admin.cliConnection.pathInUse')}{' '}
          <span className="font-mono text-[var(--foreground)]">{status.effectivePath ?? t('admin.cliConnection.none')}</span>
        </div>
        <div className="break-words">{status.loginDetail}</div>
        <div className="break-words">
          {t('admin.cliConnection.jsonMode')} <span className="font-mono text-[var(--foreground)]">{status.jsonStreamMode}</span>
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={`cli-path-input-${status.tool}`}
          className="block text-[11px] font-semibold text-[var(--muted-foreground)]"
        >
          {t('admin.cliConnection.pathLabel')}
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={`cli-path-input-${status.tool}`}
            data-testid={`cli-path-input-${status.tool}`}
            type="text"
            value={draftPath}
            onChange={(event) => {
              setDraftPath(event.target.value);
            }}
            placeholder={cliPathPlaceholder(status.tool)}
            className="flex-1 min-w-48 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
          />
          <button
            type="button"
            data-testid={`cli-save-${status.tool}`}
            disabled={busy || trimmed.length === 0 || onSavePath === undefined}
            onClick={() => {
              void onSavePath?.(status.tool, trimmed);
            }}
            className="px-3 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-50 hover:opacity-90 transition-opacity duration-150"
          >
            {t('admin.cliConnection.savePath')}
          </button>
          <button
            type="button"
            data-testid={`cli-clear-${status.tool}`}
            disabled={busy || status.configuredPath === null || onSavePath === undefined}
            onClick={() => {
              setDraftPath('');
              void onSavePath?.(status.tool, null);
            }}
            className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-50 transition-colors duration-150"
          >
            {t('admin.cliConnection.clearPath')}
          </button>
        </div>
      </div>

      {status.detectedCandidates.length > 0 ? (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[var(--muted-foreground)]">
            {t('admin.cliConnection.candidates')}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {status.detectedCandidates.map((candidate, index) => (
              <button
                key={candidate}
                type="button"
                data-testid={`cli-candidate-${status.tool}-${String(index)}`}
                onClick={() => {
                  setDraftPath(candidate);
                }}
                className="px-2 py-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] font-mono text-[11px] text-[var(--foreground)] break-all text-left transition-colors duration-150"
              >
                {candidate}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="text-[11px] text-[var(--muted-foreground)]">
          {t('admin.cliConnection.noCandidates')}
        </div>
      )}

      {status.notes.length > 0 ? (
        <ul className="space-y-0.5 text-[11px] text-[var(--muted-foreground)] list-disc pl-4">
          {status.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** CLI connection card: auto-detects and registers the Codex, Antigravity, and Claude Code executables. */
export function CliConnectionCard({
  settings,
  busy,
  error,
  onRefresh,
  onSavePath,
  onToggleEnabled,
}: CliConnectionCardProps): ReactElement {
  const { t } = useTranslation();
  const enabledToolCount = settings?.tools.filter((tool) => tool.enabled).length ?? 0;
  return (
    <div
      data-testid="cli-connection-card"
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            {t('admin.cliConnection.title')}
          </h3>
          <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
            {t('admin.cliConnection.subtitle')}
          </p>
        </div>
        <button
          type="button"
          data-testid="cli-refresh"
          disabled={busy || onRefresh === undefined}
          onClick={() => {
            void onRefresh?.();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-50 transition-colors duration-150"
        >
          <RefreshIcon className="w-3.5 h-3.5" />
          <span>{busy ? t('admin.cliConnection.detecting') : t('admin.cliConnection.detectAgain')}</span>
        </button>
      </div>

      {error !== null && error !== undefined ? (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
        >
          {error}
        </div>
      ) : null}

      {settings === null || settings === undefined ? (
        <div className="p-6 text-center text-xs text-[var(--muted-foreground)]">
          {busy ? t('admin.cliConnection.loadingStatus') : t('admin.cliConnection.notLoaded')}
        </div>
      ) : (
        <div className="space-y-3">
          {settings.tools.map((tool) => (
            <CliToolRow
              key={`${tool.tool}-${tool.configuredPath ?? ''}-${tool.effectivePath ?? ''}`}
              status={tool}
              busy={busy}
              isLastEnabled={tool.enabled && enabledToolCount <= 1}
              onSavePath={onSavePath}
              onToggleEnabled={onToggleEnabled}
            />
          ))}
        </div>
      )}
    </div>
  );
}
