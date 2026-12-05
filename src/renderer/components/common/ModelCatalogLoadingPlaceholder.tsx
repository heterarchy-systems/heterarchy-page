import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshIcon } from '../icons/MonolineIcons';

export interface ModelCatalogLoadingPlaceholderProps {
  readonly testId: string;
  readonly fullHeight?: boolean | undefined;
}

/**
 * Calm Codex-style waiting surface rendered by catalog-dependent views (`DiscussionRoom`,
 * `DiscussionHandoffPanel`) while the authoritative model catalog has not hydrated yet,
 * preventing premature form entry that would be overwritten or lost on hydration.
 */
export function ModelCatalogLoadingPlaceholder({
  testId,
  fullHeight = false,
}: ModelCatalogLoadingPlaceholderProps): ReactElement {
  const { t } = useTranslation();

  return (
    <section
      role="status"
      aria-live="polite"
      data-testid={testId}
      className={
        fullHeight
          ? 'flex min-h-0 flex-1 items-center justify-center p-6'
          : 'w-full border-t border-[var(--border)]/60 py-6'
      }
    >
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-2 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-6 py-5 text-center">
        <RefreshIcon className="size-4 animate-spin text-[var(--muted-foreground)] motion-reduce:animate-none" />
        <p className="text-xs font-semibold text-[var(--foreground)]">
          {t('gateway.catalogLoading')}
        </p>
        <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
          {t('gateway.catalogLoadingHint')}
        </p>
      </div>
    </section>
  );
}
