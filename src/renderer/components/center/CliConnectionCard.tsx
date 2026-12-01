import { useState, type ReactElement } from 'react';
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
}

const SOURCE_LABELS: Readonly<Record<CliPathSource, string>> = {
  configured: '직접 등록',
  path: 'PATH 자동 감지',
  login_shell: '로그인 셸 자동 감지',
  known_dir: '알려진 설치 위치 자동 감지',
  configured_invalid: '등록 경로 오류',
  not_found: '찾지 못함',
};

const LOGIN_LABELS: Readonly<Record<CliLoginState, string>> = {
  logged_in: '로그인됨',
  logged_out: '로그인 필요',
  unknown: '로그인 상태 미확인',
};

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

function CliToolRow({
  status,
  busy,
  onSavePath,
}: {
  readonly status: CliToolStatus;
  readonly busy: boolean;
  readonly onSavePath: CliConnectionCardProps['onSavePath'];
}): ReactElement {
  const [draftPath, setDraftPath] = useState(status.configuredPath ?? '');
  const found = status.executableValid;
  const trimmed = draftPath.trim();

  return (
    <div
      data-testid={`cli-tool-${status.tool}`}
      className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={
              found
                ? 'w-2 h-2 rounded-full bg-[var(--success)] shrink-0'
                : 'w-2 h-2 rounded-full bg-[var(--error)] shrink-0'
            }
            aria-hidden="true"
          />
          <span className="text-sm font-semibold text-[var(--foreground)]">{status.displayName}</span>
          <span
            data-testid={`cli-source-${status.tool}`}
            className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-[11px] text-[var(--muted-foreground)]"
          >
            {SOURCE_LABELS[status.source]}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {status.version !== null ? (
            <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-[11px] text-[var(--foreground)]">
              {status.version}
            </span>
          ) : null}
          <span data-testid={`cli-login-${status.tool}`} className={loginBadgeClass(status.loginState)}>
            {LOGIN_LABELS[status.loginState]}
          </span>
        </div>
      </div>

      <div className="space-y-1 text-[11px] font-mono text-[var(--muted-foreground)]">
        <div className="break-all">
          사용 경로:{' '}
          <span className="text-[var(--foreground)]">{status.effectivePath ?? '없음'}</span>
        </div>
        <div className="break-words">{status.loginDetail}</div>
        <div className="break-words">
          JSON 이벤트 모드: <span className="text-[var(--foreground)]">{status.jsonStreamMode}</span>
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={`cli-path-input-${status.tool}`}
          className="block text-[11px] font-semibold text-[var(--muted-foreground)]"
        >
          실행 파일 경로 직접 등록 (절대 경로)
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
            placeholder={status.tool === 'codex' ? '/opt/homebrew/bin/codex' : '/path/to/agy'}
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
            경로 등록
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
            등록 해제 (자동 감지로 복귀)
          </button>
        </div>
      </div>

      {status.detectedCandidates.length > 0 ? (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[var(--muted-foreground)]">
            자동 감지된 후보 (클릭하면 입력란에 채워집니다)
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
          PATH, 로그인 셸, 알려진 설치 위치에서 실행 파일을 찾지 못했습니다. 경로를 직접 등록하세요.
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

/** CLI connection card: auto-detects and registers the Codex and Antigravity executables. */
export function CliConnectionCard({
  settings,
  busy,
  error,
  onRefresh,
  onSavePath,
}: CliConnectionCardProps): ReactElement {
  return (
    <div
      data-testid="cli-connection-card"
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            CLI 연결 (Codex · Antigravity)
          </h3>
          <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
            실행 파일을 자동으로 찾고, 필요하면 경로를 직접 등록합니다.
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
          <span>{busy ? '감지 중...' : '다시 감지'}</span>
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
          {busy ? 'CLI 상태를 감지하는 중...' : 'CLI 상태를 아직 불러오지 못했습니다.'}
        </div>
      ) : (
        <div className="space-y-3">
          {settings.tools.map((tool) => (
            <CliToolRow
              key={`${tool.tool}-${tool.configuredPath ?? ''}-${tool.effectivePath ?? ''}`}
              status={tool}
              busy={busy}
              onSavePath={onSavePath}
            />
          ))}
        </div>
      )}
    </div>
  );
}
