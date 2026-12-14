import type { ReactElement } from 'react';

export interface SettingsStatusBadgeProps {
  readonly ok: boolean;
  readonly label: string;
  readonly testId?: string | undefined;
}

export function SettingsStatusBadge({ ok, label, testId }: SettingsStatusBadgeProps): ReactElement {
  return (
    <span
      data-testid={testId}
      data-ok={ok ? 'true' : 'false'}
      className={
        ok
          ? 'inline-flex items-center gap-1 rounded-full bg-[var(--success)]/15 px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--success)]'
          : 'inline-flex items-center gap-1 rounded-full bg-[var(--error)]/15 px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--error)]'
      }
    >
      <span
        aria-hidden="true"
        className={
          ok
            ? 'h-1.5 w-1.5 rounded-full bg-[var(--success)]'
            : 'h-1.5 w-1.5 rounded-full bg-[var(--error)]'
        }
      />
      {label}
    </span>
  );
}
