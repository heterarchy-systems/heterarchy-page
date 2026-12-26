import type { Dispatch, ReactElement, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY, TW_FOCUS_RING, TW_FIELD_LABEL, TW_INPUT } from '../../styles/twTokens';
import { PlusIcon } from '../icons/MonolineIcons';
import type { McpCatalogFormState } from './mcpCatalogValidation';

export interface McpPinnedToolsEditorProps {
  readonly form: McpCatalogFormState;
  readonly setForm: Dispatch<SetStateAction<McpCatalogFormState>>;
  readonly busy: boolean;
  readonly reviewRequired: boolean;
  readonly httpsUnsupported: boolean;
  readonly onSyncPins?: (() => void) | undefined;
}

export function McpPinnedToolsEditor({
  form,
  setForm,
  busy,
  reviewRequired,
  httpsUnsupported,
  onSyncPins,
}: McpPinnedToolsEditorProps): ReactElement {
  const { t } = useTranslation();
  const updatePin = (
    index: number,
    change: (pin: McpCatalogFormState['pinnedTools'][number]) => McpCatalogFormState['pinnedTools'][number],
  ): void => {
    setForm((previous) => ({
      ...previous,
      pinnedTools: previous.pinnedTools.map((pin, pinIndex) =>
        pinIndex === index ? change(pin) : pin,
      ),
      pinnedToolsTouched: true,
      reviewedPinsForTarget: false,
    }));
  };

  return (
    <section
      data-testid="mcp-form-pinned-tools"
      className="space-y-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3 sm:col-span-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h5 className="text-[11px] font-semibold text-[var(--foreground)]">
            {t('mcpCatalog.pinnedToolsHeading')}
          </h5>
          <p className="text-[11px] text-[var(--muted-foreground)]">
            {t('mcpCatalog.pinnedToolsManualNote')}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onSyncPins !== undefined && !httpsUnsupported ? (
            <button
              type="button"
              data-testid="mcp-form-sync-pins-btn"
              disabled={busy}
              onClick={onSyncPins}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer disabled:cursor-not-allowed disabled:opacity-45`}
            >
              {t('mcpCatalog.pinnedToolsScan')}
            </button>
          ) : null}
          {form.pinnedTools.length > 0 ? (
            <button
              type="button"
              data-testid="mcp-form-clear-pinned-tools"
              disabled={busy}
              onClick={() => {
                setForm((previous) => ({
                  ...previous,
                  pinnedTools: [],
                  pinnedToolsTouched: true,
                  reviewedPinsForTarget: false,
                }));
              }}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
            >
              {t('mcpCatalog.pinnedToolsClear')}
            </button>
          ) : null}
          <button
            type="button"
            data-testid="mcp-form-add-pinned-tool"
            disabled={busy || httpsUnsupported}
            onClick={() => {
              setForm((previous) => ({
                ...previous,
                pinnedTools: [...previous.pinnedTools, { toolName: '', inputSchemaHash: '', access: 'READ' }],
                pinnedToolsTouched: true,
                reviewedPinsForTarget: false,
              }));
            }}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer disabled:cursor-not-allowed disabled:opacity-45`}
          >
            <PlusIcon className="size-3.5 shrink-0" />
            <span>{t('mcpCatalog.pinnedToolsAdd')}</span>
          </button>
        </div>
      </div>

      {httpsUnsupported ? (
        <p data-testid="mcp-pinned-tools-https-warning" role="note" className="text-[11px] text-[var(--warning)]">
          {t('mcpCatalog.validationPinnedToolsHttps')}
        </p>
      ) : null}

      {form.pinnedTools.length === 0 ? (
        <p className="text-[11px] text-[var(--muted-foreground)]">{t('mcpCatalog.pinnedToolsEmpty')}</p>
      ) : (
        <div className="space-y-2">
          {form.pinnedTools.map((pin, index) => (
            <div
              key={index}
              className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto_auto]"
            >
              <label className="space-y-1">
                <span className={TW_FIELD_LABEL}>{t('mcpCatalog.pinnedToolName')}</span>
                <input
                  type="text"
                  data-testid={`mcp-form-pin-name-${String(index)}`}
                  disabled={busy}
                  value={pin.toolName}
                  onChange={(event) => {
                    const toolName = event.target.value;
                    updatePin(index, (current) => ({ ...current, toolName }));
                  }}
                  className={TW_INPUT}
                />
              </label>
              <label className="space-y-1">
                <span className={TW_FIELD_LABEL}>{t('mcpCatalog.pinnedToolSchemaHash')}</span>
                <input
                  type="text"
                  data-testid={`mcp-form-pin-hash-${String(index)}`}
                  disabled={busy}
                  maxLength={64}
                  spellCheck={false}
                  autoComplete="off"
                  value={pin.inputSchemaHash}
                  placeholder={t('mcpCatalog.pinnedToolHashHint')}
                  onChange={(event) => {
                    const inputSchemaHash = event.target.value;
                    updatePin(index, (current) => ({ ...current, inputSchemaHash }));
                  }}
                  className={TW_INPUT}
                />
              </label>
              <label className="space-y-1">
                <span className={TW_FIELD_LABEL}>{t('mcpCatalog.pinnedToolAccess')}</span>
                <select
                  data-testid={`mcp-form-pin-access-${String(index)}`}
                  disabled={busy}
                  value={pin.access}
                  onChange={(event) => {
                    const access = event.target.value === 'WRITE' ? 'WRITE' : 'READ';
                    updatePin(index, (current) => ({ ...current, access }));
                  }}
                  className={TW_INPUT}
                >
                  <option value="READ">{t('mcpCatalog.pinnedToolAccessRead')}</option>
                  <option value="WRITE" disabled={form.accessClass === 'read_only'}>
                    {t('mcpCatalog.pinnedToolAccessWrite')}
                  </option>
                </select>
              </label>
              <button
                type="button"
                data-testid={`mcp-form-pin-remove-${String(index)}`}
                disabled={busy}
                onClick={() => {
                  setForm((previous) => ({
                    ...previous,
                    pinnedTools: previous.pinnedTools.filter((_, itemIndex) => itemIndex !== index),
                    pinnedToolsTouched: true,
                    reviewedPinsForTarget: false,
                  }));
                }}
                className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} self-end cursor-pointer disabled:cursor-not-allowed disabled:opacity-45`}
              >
                {t('mcpCatalog.pinnedToolsRemove')}
              </button>
            </div>
          ))}
        </div>
      )}

      {reviewRequired ? (
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-3 py-2 text-[11px] text-[var(--foreground)]">
          <input
            type="checkbox"
            data-testid="mcp-form-pin-review"
            checked={form.reviewedPinsForTarget}
            disabled={busy}
            onChange={(event) => {
              setForm((previous) => ({ ...previous, reviewedPinsForTarget: event.target.checked }));
            }}
            className="mt-0.5 accent-[var(--warning)]"
          />
          <span>{t('mcpCatalog.pinnedToolsReviewLabel')}</span>
        </label>
      ) : null}
    </section>
  );
}
