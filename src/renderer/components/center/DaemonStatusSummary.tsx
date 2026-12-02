import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { GatewayHealthTone } from '../rail/LeftIconRail';

interface DaemonStatusSummaryProps {
  readonly gatewayHealth: GatewayHealthTone;
  readonly gatewayUrl: string;
  readonly logDirectory: string | undefined;
}

export function DaemonStatusSummary({ gatewayHealth, gatewayUrl, logDirectory }: DaemonStatusSummaryProps): ReactElement {
  const { t } = useTranslation();
  return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span className="font-mono">Gateway (BFF)</span>
              <span
                className={
                  gatewayHealth === 'online'
                    ? 'px-2 py-0.5 rounded-full bg-[var(--success)]/15 text-[var(--success)] font-mono text-[11px] font-medium'
                    : 'px-2 py-0.5 rounded-full bg-[var(--error)]/15 text-[var(--error)] font-mono text-[11px] font-medium'
                }
              >
                {gatewayHealth}
              </span>
            </div>
            <div className="text-xs font-semibold font-mono text-[var(--foreground)] truncate">
              {gatewayUrl}
            </div>
            <div className="text-[11px] font-mono text-[var(--muted-foreground)]">
              bind: 127.0.0.1:7979
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span className="font-mono">Forge Backend</span>
              <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-[11px] text-[var(--foreground)]">
                127.0.0.1:8797
              </span>
            </div>
            <div className="text-xs font-semibold font-mono text-[var(--foreground)]">
              /api/v1 · {t('admin.daemonSummary.nativeBinary')}
            </div>
            <div className="text-[11px] font-mono text-[var(--muted-foreground)] leading-relaxed break-words">
              {t('admin.daemonSummary.internalDisk')}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span className="font-mono">Orchestration Backend</span>
              <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-[11px] text-[var(--foreground)]">
                127.0.0.1:8798
              </span>
            </div>
            <div className="text-xs font-semibold font-mono text-[var(--foreground)]">
              Swarm · Autonomy · SSE
            </div>
            <div className="text-[11px] font-mono text-[var(--muted-foreground)] leading-relaxed break-all">
              {t('admin.daemonSummary.logDir')} {logDirectory ?? '~/.heterarchy/runtime/logs'}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span className="font-mono">CLI Runner</span>
              <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] font-mono text-[11px] text-[var(--foreground)]">
                127.0.0.1:8800
              </span>
            </div>
            <div className="text-xs font-semibold font-mono text-[var(--foreground)]">
              Codex · Agy · SSE
            </div>
            <div className="text-[11px] font-mono text-[var(--muted-foreground)] leading-relaxed break-words">
              {t('admin.daemonSummary.isolatedRunner')}
            </div>
          </div>
        </div>
  );
}
