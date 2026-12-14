import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { OAuthMcpStatusResponse } from '../../api/types';
import { TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import { RefreshIcon } from '../icons/MonolineIcons';
import { SettingsStatusBadge } from './SettingsStatusBadge';

export interface OAuthMcpStatusCardProps {
  readonly status: OAuthMcpStatusResponse | null | undefined;
  readonly error: string | null | undefined;
  readonly onRefresh: (() => void | Promise<void>) | undefined;
}

function UrlRow({
  label,
  value,
  testId,
}: {
  readonly label: string;
  readonly value: string;
  readonly testId: string;
}): ReactElement {
  return (
    <div className="space-y-0.5">
      <div className="text-[11px] text-[var(--muted-foreground)]">{label}</div>
      <div
        data-testid={testId}
        className="break-all rounded-lg border border-[var(--card-border)] bg-[var(--background)] px-3 py-1.5 font-mono text-xs text-[var(--foreground)]"
      >
        {value}
      </div>
    </div>
  );
}

function OAuthStatusDetails({ status }: { readonly status: OAuthMcpStatusResponse }): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      {!status.oauthEnabled ? (
        <div
          data-testid="oauth-domain-unregistered-notice"
          className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-4 py-2.5 text-xs leading-relaxed text-[var(--foreground)]"
        >
          {t('admin.settings.oauthDomainMissing')}
        </div>
      ) : null}

      <div className="space-y-2">
        <UrlRow
          label="Protected Resource Metadata (/.well-known/oauth-protected-resource/mcp)"
          value={status.protectedResourceUrl}
          testId="oauth-protected-resource-url"
        />
        <UrlRow
          label="Authorization Server Metadata (/.well-known/oauth-authorization-server)"
          value={status.authorizationServerUrl}
          testId="oauth-authorization-server-url"
        />
        <UrlRow
          label="Remote MCP Endpoint (/mcp)"
          value={status.mcpEndpointUrl}
          testId="oauth-mcp-endpoint-url"
        />
      </div>

      <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-xs">
        <div className="flex items-baseline gap-2">
          <dt className="text-[var(--muted-foreground)]">{t('admin.settings.registeredClients')}</dt>
          <dd
            data-testid="oauth-registered-clients"
            className="font-semibold text-[var(--foreground)] tabular-nums"
          >
            {String(status.registeredClientsCount)}
          </dd>
        </div>
        <div className="flex items-baseline gap-2">
          <dt className="text-[var(--muted-foreground)]">{t('admin.settings.activeTokens')}</dt>
          <dd
            data-testid="oauth-active-tokens"
            className="font-semibold text-[var(--foreground)] tabular-nums"
          >
            {String(status.activeTokensCount)}
          </dd>
        </div>
      </dl>

      <div className="space-y-1.5">
        <div className="text-[11px] text-[var(--muted-foreground)]">
          {t('admin.settings.supportedScopes')}
        </div>
        <div data-testid="oauth-scopes" className="flex flex-wrap gap-1.5">
          {status.supportedScopes.length === 0 ? (
            <span className="text-xs text-[var(--muted-foreground)]">{t('admin.settings.none')}</span>
          ) : (
            status.supportedScopes.map((scope) => (
              <span
                key={scope}
                className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
              >
                {scope}
              </span>
            ))
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] text-[var(--muted-foreground)]">
          {t('admin.settings.registeredTools', { n: status.mcpTools.length })}
        </div>
        {status.mcpTools.length === 0 ? (
          <div className="text-xs text-[var(--muted-foreground)]">
            {t('admin.settings.noTools')}
          </div>
        ) : (
          <ul data-testid="oauth-mcp-tools" className="flex flex-wrap gap-1.5">
            {status.mcpTools.map((tool) => (
              <li
                key={tool}
                className="rounded-lg border border-[var(--card-border)] px-2 py-1 font-mono text-[11px] text-[var(--foreground)]"
              >
                {tool}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

export function OAuthMcpStatusCard({
  status,
  error,
  onRefresh,
}: OAuthMcpStatusCardProps): ReactElement {
  const { t } = useTranslation();
  return (
    <section data-testid="oauth-mcp-card" className={`${TW_CARD} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-3">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">
          {t('admin.settings.oauthTitle')}
        </h3>
        <div className="flex items-center gap-2">
          {status !== null && status !== undefined ? (
            <SettingsStatusBadge
              ok={status.oauthEnabled}
              label={
                status.oauthEnabled
                  ? t('admin.settings.oauthEnabled')
                  : t('admin.settings.oauthDisabled')
              }
              testId="oauth-enabled-badge"
            />
          ) : null}
          <button
            type="button"
            onClick={() => {
              void onRefresh?.();
            }}
            disabled={onRefresh === undefined}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
          >
            <RefreshIcon className="h-3.5 w-3.5" />
            <span>{t('admin.settings.refreshStatus')}</span>
          </button>
        </div>
      </div>

      <div className="space-y-4 p-4">
        {error !== null && error !== undefined ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-4 py-2.5 text-xs text-[var(--error)]"
          >
            {error}
          </div>
        ) : null}

        {status === null || status === undefined ? (
          <div
            data-testid="oauth-mcp-empty"
            className="p-6 text-center text-xs text-[var(--muted-foreground)]"
          >
            {t('admin.settings.oauthNotLoaded')}
          </div>
        ) : (
          <OAuthStatusDetails status={status} />
        )}
      </div>
    </section>
  );
}
