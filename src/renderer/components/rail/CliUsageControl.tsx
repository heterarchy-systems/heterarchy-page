import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { CliQuotaUsage } from '../../api/useCliQuotaUsage';
import { CliUsagePanel } from '../common/CliUsagePanel';

function UsageTrack({ remaining }: { readonly remaining: number | null }): ReactElement {
  return (
    <span className="h-0.5 w-4 overflow-hidden rounded-full bg-[var(--border)]">
      {remaining === null ? null : (
        <span
          className={'block h-full min-w-0.5 rounded-full ' + (remaining <= 10 ? 'bg-[var(--error)]' : 'bg-[var(--foreground)]')}
          style={{ width: String(remaining) + '%' }}
        />
      )}
    </span>
  );
}

export function CliUsageControl({ usage }: { readonly usage: CliQuotaUsage }): ReactElement {
  const { t } = useTranslation();
  const { data, busy, error, refresh } = usage;
  const [display, setDisplay] = useState<'hover' | 'pinned' | null>(null);
  const control = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const open = display !== null;
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent): void => {
      if (event.target instanceof Node && control.current?.contains(event.target) !== true) {
        setDisplay(null);
      }
    };
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setDisplay(null);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const codexWindows = [data?.primary, data?.secondary].filter((window) => window != null);
  const agyWindows = data?.antigravity?.windows ?? [];
  const agyFractions = agyWindows.flatMap((window) =>
    window.remainingFraction !== null ? [window.remainingFraction] : [],
  );
  const antigravityRemaining =
    agyFractions.length === 0 ? null : Math.max(0, Math.min(100, 100 * Math.min(...agyFractions)));
  const claudeWindows = data?.claude?.windows ?? [];
  const claudeRemaining =
    claudeWindows.length === 0
      ? null
      : Math.max(0, Math.min(100, Math.min(...claudeWindows.map((window) => 100 - window.usedPercent))));

  return (
    <div
      ref={control}
      className="relative app-no-drag"
      onPointerEnter={(event) => {
        if (event.pointerType !== 'mouse') return;
        refresh();
        setDisplay((current) => current ?? 'hover');
      }}
      onPointerLeave={() => {
        setDisplay((current) => current === 'hover' ? null : current);
      }}
    >
      <button
        type="button"
        aria-label={t('admin.cliUsage.title')}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          if (display === null) refresh();
          setDisplay((current) => current === 'pinned' ? null : 'pinned');
        }}
        className="flex size-8 items-center justify-center rounded-xl text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] focus-visible:outline-2 focus-visible:outline-[var(--link)] aria-expanded:bg-[var(--secondary)]"
      >
        <span aria-hidden="true" className="flex flex-col gap-1">
          <UsageTrack remaining={codexWindows.length === 0 ? null : 100 - Math.max(...codexWindows.map((window) => window.usedPercent))} />
          <UsageTrack remaining={antigravityRemaining} />
          <UsageTrack remaining={claudeRemaining} />
        </span>
      </button>
      {open ? (
        <div className="absolute bottom-0 left-full z-50 pl-2">
          <div
            id={panelId}
            role="region"
            aria-label={t('admin.cliUsage.detailsAria')}
            className="max-h-[calc(100dvh-2rem)] w-72 max-w-[calc(100vw-3.5rem)] overflow-y-auto rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3.5 py-3 text-xs text-[var(--foreground)] shadow-[var(--shadow-floating)]"
          >
            <CliUsagePanel data={data} busy={busy} error={error} onRefresh={() => { refresh(true); }} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
