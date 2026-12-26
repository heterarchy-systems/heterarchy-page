import { useEffect, useId, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { GatewayClient } from '../../api/gatewayClient';
import { describeError, isAbortError } from '../../api/gatewayErrors';
import type { TurnLimitsResponse } from '../../api/types';
import { useSkipInitialFetch } from '../../config/bootstrapPolicy';
import { i18n } from '../../i18n';
import { TW_BTN_PRIMARY, TW_CARD, TW_FOCUS_RING, TW_INPUT } from '../../styles/twTokens';

export type TurnLimitsClient = Partial<Pick<GatewayClient, 'getTurnLimits' | 'updateTurnLimits'>>;

interface TurnLimitsSettingsCardProps {
  readonly client: TurnLimitsClient | undefined;
}

/** A new client gets a new card, so a late answer from the old client changes nothing on screen. */
export function TurnLimitsSettingsCard({ client }: TurnLimitsSettingsCardProps): ReactElement {
  const [shown, setShown] = useState({ client, generation: 0 });
  if (shown.client !== client) {
    setShown({ client, generation: shown.generation + 1 });
  }
  return <ClientTurnLimitsCard key={shown.generation} client={client} />;
}

function ClientTurnLimitsCard({ client }: TurnLimitsSettingsCardProps): ReactElement {
  const { t } = useTranslation();
  const inputId = useId();
  const skipInitialFetch = useSkipInitialFetch();
  const [limits, setLimits] = useState<TurnLimitsResponse | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (skipInitialFetch || client?.getTurnLimits === undefined) return undefined;
    const controller = new AbortController();
    client.getTurnLimits(controller.signal).then(
      (loaded) => {
        if (controller.signal.aborted) return;
        setLimits(loaded);
        setDraft(String(loaded.verdictTurnMinutes));
      },
      (reason: unknown) => {
        if (isAbortError(reason, controller.signal)) return;
        setError(describeError(reason, i18n.t('admin.turnLimits.loadFailed')));
      },
    );
    return () => { controller.abort(); };
  }, [client, skipInitialFetch]);

  const locked = saving || limits === null;

  const handleSave = async (): Promise<void> => {
    if (limits === null || client?.updateTurnLimits === undefined) return;
    setSaved(false);
    const minutes = Number(draft);
    if (!/^\d+$/.test(draft) || minutes < limits.minMinutes || minutes > limits.maxMinutes) {
      setError(t('admin.turnLimits.outOfRange', { min: limits.minMinutes, max: limits.maxMinutes }));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await client.updateTurnLimits(minutes);
      setLimits(updated);
      setDraft(String(updated.verdictTurnMinutes));
      setSaved(true);
    } catch (reason: unknown) {
      setError(describeError(reason, t('admin.turnLimits.saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section data-testid="turn-limits-settings-card" className={`${TW_CARD} overflow-hidden`}>
      <div className="border-b border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-3">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('admin.turnLimits.title')}</h3>
      </div>
      <div className="space-y-4 p-4">
        {error !== null ? (
          <div
            role="alert"
            data-testid="turn-limits-error"
            className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-4 py-2.5 text-xs text-[var(--error)]"
          >
            {error}
          </div>
        ) : null}
        <div className="space-y-1.5">
          <label htmlFor={inputId} className="block text-xs font-semibold text-[var(--foreground)]">
            {t('admin.turnLimits.label')}
          </label>
          <div className="flex items-center gap-2">
            <div className="w-28">
              <input
                id={inputId}
                data-testid="turn-limits-minutes-input"
                type="number"
                min={limits?.minMinutes}
                max={limits?.maxMinutes}
                step={1}
                value={draft}
                disabled={locked}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setSaved(false);
                  setError(null);
                }}
                className={`${TW_INPUT} font-mono tabular-nums`}
              />
            </div>
            <button
              type="button"
              data-testid="save-turn-limits-btn"
              disabled={locked}
              onClick={() => { void handleSave(); }}
              className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING} cursor-pointer`}
            >
              {saving ? t('admin.turnLimits.saving') : t('admin.turnLimits.save')}
            </button>
          </div>
          {limits !== null ? (
            <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
              {t('admin.turnLimits.range', {
                min: limits.minMinutes,
                max: limits.maxMinutes,
                standard: limits.defaultVerdictTurnMinutes,
              })}
            </p>
          ) : null}
          <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">{t('admin.turnLimits.hint')}</p>
        </div>
        {saved ? (
          <div role="status" className="text-xs font-medium text-[var(--success)]">
            {t('admin.turnLimits.saved')}
          </div>
        ) : null}
      </div>
    </section>
  );
}
