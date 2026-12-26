import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { ALL_MCP_CLI_TARGETS, type McpAccessClass, type McpCliEngineTarget } from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FOCUS_RING, TW_INPUT } from '../../styles/twTokens';
import { AlertIcon, PlugIcon, PlusIcon } from '../icons/MonolineIcons';
import { McpCliTargetSelector } from './McpCliSyncPills';
import { parseQuickMcpInput, type ParsedQuickMcpDraft, type QuickMcpParseResult } from './mcpQuickPasteParser';

export interface McpQuickPasteBoxProps {
  readonly defaultTargetClis?: readonly McpCliEngineTarget[] | undefined;
  readonly busy?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly compact?: boolean | undefined;
  readonly onQuickConnect: (
    drafts: readonly ParsedQuickMcpDraft[],
    accessClass: McpAccessClass,
    targetClis: readonly McpCliEngineTarget[],
  ) => Promise<boolean>;
  readonly onFillForm?:
    | ((draft: ParsedQuickMcpDraft, accessClass: McpAccessClass, targetClis: readonly McpCliEngineTarget[]) => void)
    | undefined;
}

function QuickPastePreview({ parsed }: { readonly parsed: QuickMcpParseResult }): ReactElement {
  const { t } = useTranslation();
  if (!parsed.ok) {
    return (
      <p role="alert" data-testid="mcp-quick-paste-error" className="text-[11px] text-[var(--error)]">
        {t(parsed.errorKey)}
      </p>
    );
  }
  return (
    <div className="space-y-1.5" data-testid="mcp-quick-paste-preview">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-semibold text-[var(--success)]">
          {t('mcpCatalog.quickPastePreviewCount', { count: parsed.drafts.length })}
        </span>
        {parsed.drafts.map((draft) => (
          <span
            key={draft.serverId}
            className="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
          >
            {draft.serverId} · {draft.transport}
          </span>
        ))}
      </div>
      {parsed.redactedEnvNotice ? (
        <p
          data-testid="mcp-quick-paste-redacted-env"
          className="flex items-center gap-1.5 rounded-lg bg-[var(--warning-soft)] px-2.5 py-1 text-[11px] text-[var(--warning)]"
        >
          <AlertIcon className="size-3 shrink-0" />
          <span>{t('mcpCatalog.quickPasteRedactedEnv')}</span>
        </p>
      ) : null}
    </div>
  );
}

export function McpQuickPasteBox({
  defaultTargetClis = ALL_MCP_CLI_TARGETS,
  busy = false,
  disabled = false,
  compact = false,
  onQuickConnect,
  onFillForm,
}: McpQuickPasteBoxProps): ReactElement {
  const { t } = useTranslation();
  const [rawText, setRawText] = useState('');
  const [accessClass, setAccessClass] = useState<McpAccessClass>('read_only');
  const [targetClis, setTargetClis] = useState<readonly McpCliEngineTarget[]>(defaultTargetClis);

  const hasInput = rawText.trim().length > 0;
  const parsed = useMemo(() => (hasInput ? parseQuickMcpInput(rawText) : null), [hasInput, rawText]);
  const canConnect = !busy && !disabled && parsed !== null && parsed.ok;
  const singleDraft = parsed !== null && parsed.ok && parsed.drafts.length === 1 ? parsed.drafts[0] : undefined;

  const handleSubmit = async (): Promise<void> => {
    if (busy || disabled || parsed === null || !parsed.ok) return;
    const succeeded = await onQuickConnect(parsed.drafts, accessClass, targetClis);
    if (succeeded) setRawText('');
  };

  return (
    <div
      data-testid="mcp-quick-paste-box"
      className={`rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] space-y-2.5 ${compact ? 'p-3' : 'p-3.5'}`}
    >
      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
        <PlugIcon className="size-3.5 shrink-0 text-[var(--link)]" />
        <span>{t('mcpCatalog.quickPasteTitle')}</span>
      </div>

      <textarea
        rows={compact ? 3 : 4}
        value={rawText}
        disabled={busy || disabled}
        data-testid="mcp-quick-paste-input"
        aria-label={t('mcpCatalog.quickPasteTitle')}
        placeholder={t('mcpCatalog.quickPastePlaceholder')}
        onChange={(event) => { setRawText(event.target.value); }}
        className={`${TW_INPUT} resize-y font-mono leading-relaxed`}
      />

      {parsed !== null ? <QuickPastePreview parsed={parsed} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t('mcpCatalog.accessClass')} className="inline-flex items-center gap-0.5 rounded-xl bg-[var(--secondary)] p-0.5">
            {(['read_only', 'write_capable'] as const).map((option) => (
              <button
                key={option}
                type="button"
                disabled={busy || disabled}
                aria-pressed={accessClass === option}
                data-testid={`mcp-quick-paste-access-${option}`}
                onClick={() => { setAccessClass(option); }}
                className={`rounded-lg px-2 py-0.5 font-mono text-[11px] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING} ${
                  accessClass === option
                    ? 'bg-[var(--background)] font-semibold text-[var(--foreground)] shadow-xs'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {option}
              </button>
            ))}
          </div>
          <McpCliTargetSelector
            selectedClis={targetClis}
            onChange={setTargetClis}
            disabled={busy || disabled}
            compact
            testIdPrefix="mcp-quick-paste-cli"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {onFillForm !== undefined && singleDraft !== undefined ? (
            <button
              type="button"
              disabled={busy || disabled}
              data-testid="mcp-quick-paste-fill-btn"
              onClick={() => {
                onFillForm(singleDraft, accessClass, targetClis);
                setRawText('');
              }}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
            >
              {t('mcpCatalog.quickPasteFillForm')}
            </button>
          ) : null}
          <button
            type="button"
            disabled={!canConnect}
            data-testid="mcp-quick-paste-submit"
            onClick={() => { void handleSubmit(); }}
            className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING} cursor-pointer`}
          >
            <PlusIcon className="size-3 shrink-0" />
            <span>{t(busy ? 'mcpCatalog.quickPasteConnecting' : 'mcpCatalog.quickPasteConnect')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
