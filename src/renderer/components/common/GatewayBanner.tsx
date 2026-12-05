import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModelCatalogBannerState } from '../../api/modelCatalogBootstrap';
import { AlertIcon, RefreshIcon } from '../icons/MonolineIcons';

export interface GatewayBannerProps {
  readonly gatewayUrl: string;
  readonly gatewayOfflineMessage: string | null;
  readonly isRetryingGateway: boolean;
  readonly onRetryGateway: () => void;
  readonly resyncBanner: {
    readonly reason: string;
    readonly currentEpoch: number;
    readonly lastDeliveredSequence: number;
  } | null;
  readonly isResyncing: boolean;
  readonly onTriggerResync: () => void;
  readonly modelCatalogBanner?: ModelCatalogBannerState | null | undefined;
}

function ModelCatalogStatusRow({
  banner,
}: {
  readonly banner: ModelCatalogBannerState;
}): ReactElement {
  const { t } = useTranslation();
  const hasError = banner.errorMessage !== null;

  return (
    <div
      role={hasError ? 'alert' : 'status'}
      data-testid="model-catalog-banner"
      className={
        hasError
          ? 'flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-soft)]'
          : 'flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl border border-[var(--card-border)] bg-[var(--card)]'
      }
    >
      <div className="flex items-center gap-2.5 flex-1 min-w-0">
        {hasError ? (
          <AlertIcon className="w-4 h-4 text-[var(--warning)] shrink-0" />
        ) : (
          <RefreshIcon className="w-3.5 h-3.5 animate-spin text-[var(--muted-foreground)] shrink-0 motion-reduce:animate-none" />
        )}
        <div className="flex-1 min-w-0 text-xs leading-relaxed break-words">
          <span
            className={
              hasError ? 'font-semibold text-[var(--warning)]' : 'font-medium text-[var(--foreground)]'
            }
          >
            {hasError ? t('gateway.catalogUnavailable') : t('gateway.catalogLoading')}
          </span>
          <span className="text-[var(--muted-foreground)] ml-1.5">
            {hasError
              ? t('gateway.catalogUnavailableHint', { message: banner.errorMessage })
              : t('gateway.catalogLoadingHint')}
          </span>
        </div>
      </div>

      <button
        type="button"
        data-testid="model-catalog-retry-button"
        onClick={banner.onRetry}
        disabled={banner.syncing}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-50 shrink-0 transition-colors duration-150"
      >
        <RefreshIcon className="w-3.5 h-3.5" />
        <span>{banner.syncing ? t('common.retrying') : t('gateway.catalogRetry')}</span>
      </button>
    </div>
  );
}

/** Calm Codex-style status banners for honest offline Gateway, SSE resync, and catalog sync states. */
export function GatewayBanner({
  gatewayUrl,
  gatewayOfflineMessage,
  isRetryingGateway,
  onRetryGateway,
  resyncBanner,
  isResyncing,
  onTriggerResync,
  modelCatalogBanner = null,
}: GatewayBannerProps): ReactElement | null {
  const { t } = useTranslation();
  if (
    gatewayOfflineMessage === null &&
    resyncBanner === null &&
    modelCatalogBanner === null
  ) {
    return null;
  }

  return (
    <div className="px-5 py-2 border-b border-[var(--card-border)] bg-[var(--sidebar)] space-y-1.5 shrink-0">
      {gatewayOfflineMessage !== null ? (
        <div
          role="status"
          className="flex items-start justify-between gap-3 px-3.5 py-2 rounded-xl border border-[var(--card-border)] bg-[var(--card)]"
        >
          <div className="flex items-start gap-2.5 flex-1 min-w-0">
            <span
              className="w-2 h-2 mt-1.5 rounded-full bg-[var(--error)] shrink-0"
              aria-hidden="true"
            />
            <div className="flex-1 min-w-0 text-xs leading-relaxed break-words">
              <span className="font-medium text-[var(--foreground)]">
                {t('gateway.disconnected', { url: gatewayUrl })}
              </span>
              <span className="text-[var(--muted-foreground)] ml-1.5">
                {t('gateway.offlineHint', { message: gatewayOfflineMessage })}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onRetryGateway}
            disabled={isRetryingGateway}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-50 shrink-0 transition-colors duration-150"
          >
            <RefreshIcon className="w-3.5 h-3.5" />
            <span>{isRetryingGateway ? t('common.retrying') : t('common.retry')}</span>
          </button>
        </div>
      ) : null}

      {resyncBanner !== null ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-soft)]"
        >
          <div className="flex items-center gap-2 min-w-0 text-[var(--warning)]">
            <AlertIcon className="w-4 h-4 shrink-0" />
            <div className="min-w-0 text-xs">
              <span className="font-semibold">{t('gateway.resyncTitle')}</span>
              <span className="ml-2 font-mono">
                reason={resyncBanner.reason} · epoch {resyncBanner.currentEpoch} · seq{' '}
                {resyncBanner.lastDeliveredSequence}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onTriggerResync}
            disabled={isResyncing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-50 shrink-0 hover:opacity-90 transition-opacity duration-150"
          >
            <RefreshIcon className="w-3.5 h-3.5" />
            <span>{isResyncing ? t('gateway.reloading') : t('gateway.reload')}</span>
          </button>
        </div>
      ) : null}
      {modelCatalogBanner !== null ? <ModelCatalogStatusRow banner={modelCatalogBanner} /> : null}
    </div>
  );
}
