import { useEffect, useRef, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import type { TerminalCapabilityStatus } from '../../../shared/ipc';
import { CloseIcon } from '../icons/MonolineIcons';

export interface TerminalDrawerProps {
  readonly open: boolean;
  readonly workspacePath: string | null;
  readonly capability: TerminalCapabilityStatus | null;
  readonly lines: readonly string[];
  readonly onRunCommand: ((command: string) => Promise<void>) | null;
  readonly onClose: () => void;
}

/** Optional bottom-docked @xterm/xterm terminal drawer for workspace diagnostics. */
export function TerminalDrawer({
  open,
  workspacePath,
  capability,
  lines,
  onRunCommand,
  onClose,
}: TerminalDrawerProps): ReactElement | null {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const writtenCountRef = useRef<number>(0);

  useEffect(() => {
    if (!open) {
      return;
    }
    const hostEl = containerRef.current;
    if (hostEl === null) {
      return;
    }

    if (typeof window.matchMedia !== 'function') {
      return;
    }

    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      fontSize: 12,
      lineHeight: 1.35,
      rows: 8,
      theme: {
        background: '#f7f7f8',
        foreground: '#141417',
        cursor: '#141417',
        selectionBackground: '#dbeafe',
      },
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    try {
      terminal.open(hostEl);
      fitAddon.fit();
    } catch {
      terminal.dispose();
      return;
    }

    if (capability !== null) {
      terminal.writeln(`shell: ${capability.defaultShell} (${capability.mode})`);
      terminal.writeln(capability.reason);
    } else {
      terminal.writeln('shell: zsh (status-only diagnostics)');
      terminal.writeln(
        'Sandboxed renderer active — execution logs stream from heterarchy-gateway.',
      );
    }
    terminal.write('% ');

    terminalRef.current = terminal;
    writtenCountRef.current = 0;

    let commandBuffer = '';
    const dataDisposable = terminal.onData((chunk) => {
      if (chunk === '\r') {
        terminal.write('\r\n');
        const trimmed = commandBuffer.trim();
        commandBuffer = '';
        if (trimmed.length > 0 && onRunCommand !== null) {
          void onRunCommand(trimmed);
        } else if (trimmed.length > 0) {
          terminal.writeln(
            capability !== null
              ? `status-only mode (${capability.mode}): ${capability.reason}`
              : `status-only mode: ${trimmed}`,
          );
          terminal.write('% ');
        } else {
          terminal.write('% ');
        }
        return;
      }
      if (chunk === '\u007f') {
        if (commandBuffer.length > 0) {
          commandBuffer = commandBuffer.slice(0, -1);
          terminal.write('\b \b');
        }
        return;
      }
      commandBuffer += chunk;
      terminal.write(chunk);
    });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            try {
              fitAddon.fit();
            } catch {
              // ignore unmounted or zero-size layout passes
            }
          })
        : null;
    resizeObserver?.observe(hostEl);

    return () => {
      resizeObserver?.disconnect();
      dataDisposable.dispose();
      terminal.dispose();
      terminalRef.current = null;
      writtenCountRef.current = 0;
    };
  }, [open, capability, onRunCommand]);

  useEffect(() => {
    const terminal = terminalRef.current;
    if (!open || terminal === null) {
      return;
    }
    const pendingLines = lines.slice(writtenCountRef.current);
    if (pendingLines.length > 0) {
      for (const line of pendingLines) {
        terminal.writeln(line);
      }
      terminal.write('% ');
      writtenCountRef.current = lines.length;
    }
  }, [open, lines]);

  if (!open) {
    return null;
  }

  const shellLabel = capability?.defaultShell ?? 'zsh';
  const modeLabel = capability?.mode ?? 'status-only';
  const statusHint = capability?.reason ?? t('terminal.sandboxHint');

  return (
    <section
      aria-label={t('terminal.aria')}
      className="border-t border-[var(--card-border)] bg-[var(--sidebar)] px-5 py-2.5 space-y-2 shrink-0"
    >
      <div className="flex items-center justify-between gap-3 text-xs text-[var(--muted-foreground)] font-mono">
        <span className="truncate">
          {shellLabel} · {workspacePath ?? t('terminal.noWorkspace')} · {modeLabel}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('terminal.close')}
          className="p-1 rounded-lg hover:bg-[var(--secondary)] hover:text-[var(--foreground)] shrink-0 transition-colors duration-150"
        >
          <CloseIcon className="w-3.5 h-3.5" />
        </button>
      </div>
      <div
        ref={containerRef}
        data-testid="xterm-container"
        className="h-36 w-full rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] overflow-hidden p-1"
      >
        {typeof window.matchMedia !== 'function' ? (
          <pre className="p-2 font-mono text-[11px] text-[var(--muted-foreground)] whitespace-pre-wrap">
            {`${shellLabel} (${modeLabel})\n${statusHint}`}
          </pre>
        ) : null}
      </div>
      <div className="text-[11px] text-[var(--muted-foreground)] font-mono truncate">
        {statusHint}
      </div>
    </section>
  );
}
