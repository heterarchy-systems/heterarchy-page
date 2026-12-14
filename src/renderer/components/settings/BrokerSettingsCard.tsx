import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  BrokerClusterNodeSpec,
  BrokerMode,
  BrokerSettingsRequest,
  BrokerSettingsResponse,
} from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import { RefreshIcon } from '../icons/MonolineIcons';
import { BrokerHeaderBadges, BrokerProbedNodesPanel } from './BrokerStatusPanels';
import {
  BROKER_MODE_OPTIONS,
  buildBrokerRequest,
  formFromBroker,
  presetForMode,
  type BrokerFormState,
} from './brokerSettingsModel';

const INPUT_CLASS =
  'w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none disabled:opacity-60';

function BrokerModeAndTlsRow({
  mode,
  tlsEnabled,
  busy,
  onSelectMode,
  onToggleTls,
}: {
  readonly mode: BrokerMode;
  readonly tlsEnabled: boolean;
  readonly busy: boolean;
  readonly onSelectMode: (mode: BrokerMode) => void;
  readonly onToggleTls: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div
        role="radiogroup"
        aria-label={t('admin.settings.brokerMode')}
        className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-1"
      >
        {BROKER_MODE_OPTIONS.map((option) => {
          const active = mode === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={busy}
              onClick={() => {
                onSelectMode(option.id);
              }}
              className={`cursor-pointer rounded-lg px-3 py-1 text-xs transition-colors duration-150 ${TW_FOCUS_RING} ${
                active
                  ? 'bg-[var(--card)] font-medium text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {t(option.labelKey)}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5">
        <span className="text-xs text-[var(--foreground)]">TLS</span>
        <button
          type="button"
          role="switch"
          aria-checked={tlsEnabled}
          aria-label="TLS"
          disabled={busy}
          onClick={onToggleTls}
          className={`relative h-5 w-9 cursor-pointer rounded-full transition-colors duration-150 disabled:opacity-50 ${TW_FOCUS_RING} ${
            tlsEnabled
              ? 'bg-[var(--success)]'
              : 'border border-[var(--border)] bg-[var(--secondary)]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full transition-transform duration-150 ${
              tlsEnabled
                ? 'translate-x-4 bg-[var(--background)]'
                : 'translate-x-0 bg-[var(--muted-foreground)]'
            }`}
          />
        </button>
      </div>
    </div>
  );
}

function BrokerClusterNodesEditor({
  nodes,
  busy,
  onUpdateNode,
}: {
  readonly nodes: readonly BrokerClusterNodeSpec[];
  readonly busy: boolean;
  readonly onUpdateNode: (
    index: number,
    patch: Partial<Pick<BrokerClusterNodeSpec, 'brokerAddress' | 'operationsAddress'>>,
  ) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="broker-cluster-nodes"
      className="divide-y divide-[var(--card-border)] rounded-xl border border-[var(--card-border)]"
    >
      {nodes.map((node, index) => (
        <div
          key={node.nodeId}
          className="grid grid-cols-1 items-center gap-2 p-3 sm:grid-cols-[5rem_1fr_1fr]"
        >
          <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
            {node.nodeId}
          </span>
          <input
            type="text"
            value={node.brokerAddress}
            disabled={busy}
            aria-label={t('admin.settings.nodeBrokerAddress', { node: node.nodeId })}
            onChange={(event) => {
              onUpdateNode(index, { brokerAddress: event.target.value });
            }}
            className={INPUT_CLASS}
          />
          <input
            type="text"
            value={node.operationsAddress}
            disabled={busy}
            aria-label={t('admin.settings.nodeOperationsAddress', { node: node.nodeId })}
            onChange={(event) => {
              onUpdateNode(index, { operationsAddress: event.target.value });
            }}
            className={INPUT_CLASS}
          />
        </div>
      ))}
    </div>
  );
}

export interface BrokerSettingsCardProps {
  readonly broker: BrokerSettingsResponse | null | undefined;
  readonly busy: boolean;
  readonly error: string | null | undefined;
  readonly onProbe: (() => void | Promise<void>) | undefined;
  readonly onRecoverOwner: (() => void | Promise<void>) | undefined;
  readonly onSave: ((request: BrokerSettingsRequest) => void | Promise<void>) | undefined;
}

export function BrokerSettingsCard({
  broker,
  busy,
  error,
  onProbe,
  onRecoverOwner,
  onSave,
}: BrokerSettingsCardProps): ReactElement {
  const { t } = useTranslation();
  const [form, setForm] = useState<BrokerFormState>(() => formFromBroker(broker));
  const [syncedBroker, setSyncedBroker] = useState(broker);
  const [validationError, setValidationError] = useState<string | null>(null);

  if (broker !== syncedBroker) {
    setSyncedBroker(broker);
    if (broker !== null && broker !== undefined) {
      setForm(formFromBroker(broker));
      setValidationError(null);
    }
  }

  const isCluster = form.mode === 'cluster';

  const selectMode = (mode: BrokerMode): void => {
    if (mode === form.mode) return;
    setForm((previous) => presetForMode(mode, previous));
    setValidationError(null);
  };

  const updateNode = (
    index: number,
    patch: Partial<Pick<BrokerClusterNodeSpec, 'brokerAddress' | 'operationsAddress'>>,
  ): void => {
    setForm((previous) => ({
      ...previous,
      brokerAddress:
        index === 0 ? (patch.brokerAddress ?? previous.brokerAddress) : previous.brokerAddress,
      operationsAddress:
        index === 0
          ? (patch.operationsAddress ?? previous.operationsAddress)
          : previous.operationsAddress,
      nodes: previous.nodes.map((node, nodeIndex) =>
        nodeIndex === index ? { ...node, ...patch } : node,
      ),
    }));
  };

  const updatePrimary = (
    patch: Partial<Pick<BrokerClusterNodeSpec, 'brokerAddress' | 'operationsAddress'>>,
  ): void => {
    setForm((previous) => ({
      ...previous,
      ...patch,
      nodes:
        previous.mode === 'cluster'
          ? previous.nodes.map((node, nodeIndex) =>
              nodeIndex === 0 ? { ...node, ...patch } : node,
            )
          : previous.nodes,
    }));
  };

  const handleSave = (): void => {
    const built = buildBrokerRequest(form, broker);
    if ('error' in built) {
      setValidationError(t(built.error));
      return;
    }
    setValidationError(null);
    void onSave?.(built.request);
  };

  const alertMessage = validationError ?? error ?? null;

  return (
    <section data-testid="broker-settings-card" className={`${TW_CARD} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-3">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">
          {t('admin.settings.brokerTitle')}
        </h3>
        <BrokerHeaderBadges broker={broker} />
      </div>

      <div className="space-y-4 p-4">
        <BrokerModeAndTlsRow
          mode={form.mode}
          tlsEnabled={form.tlsEnabled}
          busy={busy}
          onSelectMode={selectMode}
          onToggleTls={() => {
            setForm((prev) => ({ ...prev, tlsEnabled: !prev.tlsEnabled }));
          }}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
              {isCluster
                ? t('admin.settings.brokerAddressPrimary')
                : t('admin.settings.brokerAddress')}
            </span>
            <input
              type="text"
              value={form.brokerAddress}
              disabled={busy}
              aria-label={t('admin.settings.brokerAddress')}
              onChange={(event) => {
                updatePrimary({ brokerAddress: event.target.value });
              }}
              className={INPUT_CLASS}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
              {isCluster
                ? t('admin.settings.operationsAddressPrimary')
                : t('admin.settings.operationsAddress')}
            </span>
            <input
              type="text"
              value={form.operationsAddress}
              disabled={busy}
              aria-label={t('admin.settings.operationsAddress')}
              onChange={(event) => {
                updatePrimary({ operationsAddress: event.target.value });
              }}
              className={INPUT_CLASS}
            />
          </label>
        </div>

        {isCluster ? (
          <BrokerClusterNodesEditor nodes={form.nodes} busy={busy} onUpdateNode={updateNode} />
        ) : null}

        {alertMessage !== null ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-4 py-2.5 text-xs text-[var(--error)]"
          >
            {alertMessage}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void onProbe?.();
            }}
            disabled={busy || onProbe === undefined}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
          >
            <RefreshIcon className="h-3.5 w-3.5" />
            <span>{t('admin.settings.probe')}</span>
          </button>
          {onRecoverOwner !== undefined ? (
            <button
              type="button"
              data-testid="recover-broker-owner-btn"
              onClick={() => {
                void onRecoverOwner();
              }}
              disabled={busy}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>{t('admin.settings.recoverOwner')}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleSave}
            disabled={busy || onSave === undefined}
            className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING} cursor-pointer`}
          >
            <span>{t('admin.settings.save')}</span>
          </button>
          {busy ? (
            <span role="status" className="text-[11px] text-[var(--muted-foreground)]">
              {t('admin.settings.brokerBusy')}
            </span>
          ) : null}
        </div>

        <BrokerProbedNodesPanel broker={broker} />
      </div>
    </section>
  );
}
