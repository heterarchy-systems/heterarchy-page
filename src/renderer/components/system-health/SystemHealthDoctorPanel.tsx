import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { GatewayClient } from '../../api/gatewayClient';
import { CANONICAL_DOCTOR_ACTIONS } from '../../api/wave2ConsoleDecoders';
import type {
  ConsoleDoctorReceiptResponse,
  ConsoleSystemHealthResponse,
  DoctorActionKind,
  SubsystemHealthEntry,
  SubsystemHealthState,
} from '../../api/types';
import type { GatewayOnlineStatus } from '../../app/ownerDecisionInboxState';
import { useSkipInitialFetch } from '../../config/bootstrapPolicy';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD } from '../../styles/twTokens';
import { AlertIcon, CheckIcon, PlayIcon, RefreshIcon, ShieldIcon } from '../icons/MonolineIcons';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import { describeError } from '../../api/gatewayErrors';

export type SystemHealthClient = Partial<
  Pick<GatewayClient, 'getSystemHealth' | 'runDoctorPlaybook'>
>;

export interface SystemHealthDoctorPanelProps {
  readonly client?: SystemHealthClient | undefined;
  readonly gatewayHealth: GatewayHealthTone | GatewayOnlineStatus;
  readonly projectId?: string | null | undefined;
  readonly compact?: boolean | undefined;
}

function statusBadgeStyle(status: SubsystemHealthState): {
  readonly dotClass: string;
  readonly pillClass: string;
} {
  if (status === 'HEALTHY') {
    return {
      dotClass: 'bg-[var(--success)]',
      pillClass: 'bg-[var(--success-soft)] text-[var(--success)]',
    };
  }
  if (status === 'DEGRADED') {
    return {
      dotClass: 'bg-[var(--warning)]',
      pillClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    };
  }
  return {
    dotClass: 'bg-[var(--error)]',
    pillClass: 'bg-[var(--error-soft)] text-[var(--error)]',
  };
}

function SubsystemRow({
  entry,
  busyAction,
  canRunDoctor,
  onRunDoctor,
}: {
  readonly entry: SubsystemHealthEntry;
  readonly busyAction: DoctorActionKind | null;
  readonly canRunDoctor: boolean;
  readonly onRunDoctor: (action: DoctorActionKind) => void;
}): ReactElement {
  const { t } = useTranslation();
  const visual = statusBadgeStyle(entry.status);
  return (
    <div
      data-testid={`system-health-entry-${entry.subsystem}`}
      className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-3 py-2.5 text-xs"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${visual.dotClass}`} />
          <span className="font-medium text-[var(--foreground)]">
            {t(`systemHealth.subsystems.${entry.subsystem}`)}
          </span>
          <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${visual.pillClass}`}>
            {entry.status}
          </span>
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
            {entry.reasonCode}
          </span>
          {entry.latencyMs !== null ? (
            <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
              {t('systemHealth.latencyMs', { ms: entry.latencyMs })}
            </span>
          ) : null}
        </div>
        <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">{entry.summary}</p>
        {entry.impact !== null && entry.impact.trim().length > 0 ? (
          <p className="text-[11px] font-medium text-[var(--warning)]">{entry.impact}</p>
        ) : null}
      </div>

      {entry.recommendedAction !== null && canRunDoctor ? (
        <button
          type="button"
          data-testid={`system-health-recommend-${entry.subsystem}`}
          disabled={busyAction !== null}
          onClick={() => {
            if (entry.recommendedAction !== null) {
              onRunDoctor(entry.recommendedAction);
            }
          }}
          className={`${TW_BTN_SECONDARY} shrink-0 cursor-pointer text-[11px]`}
        >
          <PlayIcon className="size-3 shrink-0" />
          <span>{t(`systemHealth.actions.${entry.recommendedAction}`)}</span>
        </button>
      ) : null}
    </div>
  );
}

function DoctorReceiptPanel({
  receipt,
}: {
  readonly receipt: ConsoleDoctorReceiptResponse;
}): ReactElement {
  const { t } = useTranslation();
  const isOk = receipt.status === 'SUCCEEDED';
  return (
    <div
      data-testid="doctor-receipt-panel"
      role="status"
      className="space-y-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[var(--foreground)]">
            {t('systemHealth.doctorReceiptTitle')}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
              isOk
                ? 'bg-[var(--success-soft)] text-[var(--success)]'
                : 'bg-[var(--warning-soft)] text-[var(--warning)]'
            }`}
          >
            {receipt.status}
          </span>
          {receipt.beforeStatus !== null && receipt.afterStatus !== null ? (
            <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
              {receipt.beforeStatus} -&gt; {receipt.afterStatus}
            </span>
          ) : null}
        </div>
        <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
          {t('systemHealth.receiptId', { id: receipt.receiptId })}
        </span>
      </div>

      <p className="text-[11px] leading-relaxed text-[var(--foreground)]">{receipt.summary}</p>

      {receipt.steps.length > 0 ? (
        <ul className="space-y-1">
          {receipt.steps.map((step, idx) => (
            <li
              key={`${step.name}-${String(idx)}`}
              className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-[var(--background)] px-2.5 py-1.5 text-[11px]"
            >
              <span className="font-mono font-medium text-[var(--foreground)]">
                {step.name} · {step.status} ({step.reasonCode})
              </span>
              <span className="min-w-0 flex-1 text-right text-[var(--muted-foreground)]">
                {step.detail}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {receipt.recommendedCommands.length > 0 ? (
        <div className="space-y-1">
          <span className="block text-[11px] font-semibold text-[var(--muted-foreground)]">
            {t('systemHealth.commandsLabel')}
          </span>
          {receipt.recommendedCommands.map((cmd, idx) => (
            <code
              key={`${cmd}-${String(idx)}`}
              className="block rounded-lg bg-[var(--background)] px-2.5 py-1 font-mono text-[11px] text-[var(--foreground)]"
            >
              {cmd}
            </code>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function HealthSummaryBadges({
  health,
}: {
  readonly health: ConsoleSystemHealthResponse | null;
}): ReactElement | null {
  const { t } = useTranslation();
  if (health === null) {
    return null;
  }
  return (
    <>
      <span
        data-testid="system-health-core-pill"
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
          health.coreOperational
            ? 'bg-[var(--success-soft)] text-[var(--success)]'
            : 'bg-[var(--error-soft)] text-[var(--error)]'
        }`}
      >
        {health.coreOperational ? (
          <CheckIcon className="size-3 shrink-0" />
        ) : (
          <AlertIcon className="size-3 shrink-0" />
        )}
        <span>
          {t(health.coreOperational ? 'systemHealth.coreOperational' : 'systemHealth.coreImpaired')}
        </span>
      </span>
      {health.degradedAuxiliaryCount > 0 ? (
        <span
          data-testid="system-health-degraded-aux-pill"
          className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--warning)]"
        >
          <ShieldIcon className="size-3 shrink-0" />
          <span>{t('systemHealth.auxDegradedBanner', { count: health.degradedAuxiliaryCount })}</span>
        </span>
      ) : (
        <span
          data-testid="system-health-healthy-aux-pill"
          className="rounded-full bg-[var(--secondary)] px-2.5 py-0.5 text-[11px] text-[var(--muted-foreground)]"
        >
          {t('systemHealth.auxHealthyBadge')}
        </span>
      )}
    </>
  );
}

function DoctorActionsStrip({
  actions,
  busyAction,
  canRunDoctor,
  onRunDoctor,
}: {
  readonly actions: readonly DoctorActionKind[];
  readonly busyAction: DoctorActionKind | null;
  readonly canRunDoctor: boolean;
  readonly onRunDoctor: (action: DoctorActionKind) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!canRunDoctor) {
    return null;
  }
  return (
    <div className="space-y-1.5 border-t border-[var(--card-border)] pt-3">
      <span className="block text-[11px] font-semibold text-[var(--muted-foreground)]">
        {t('systemHealth.doctorTitle')}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        {actions.map((action) => (
          <button
            key={action}
            type="button"
            data-testid={`doctor-run-${action}`}
            disabled={busyAction !== null}
            onClick={() => {
              onRunDoctor(action);
            }}
            className={
              busyAction === action
                ? `${TW_BTN_PRIMARY} cursor-pointer`
                : `${TW_BTN_SECONDARY} cursor-pointer`
            }
          >
            <PlayIcon className="size-3 shrink-0" />
            <span>
              {busyAction === action
                ? t('systemHealth.doctorRunning')
                : t(`systemHealth.actions.${action}`)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function selectVisibleHealthEntries(
  health: ConsoleSystemHealthResponse | null,
  compact: boolean,
): readonly SubsystemHealthEntry[] {
  if (health === null) {
    return [];
  }
  const auxiliary = compact
    ? health.auxiliary.filter((entry) => entry.status !== 'HEALTHY')
    : health.auxiliary;
  return [...health.core, ...auxiliary];
}

function useSystemHealthPanelController(params: {
  readonly client: SystemHealthClient | undefined;
  readonly gatewayHealth: GatewayHealthTone | GatewayOnlineStatus;
  readonly projectId: string | null | undefined;
  readonly skipInitialFetch: boolean;
}) {
  const { client, gatewayHealth, projectId, skipInitialFetch } = params;
  const { t } = useTranslation();
  const [health, setHealth] = useState<ConsoleSystemHealthResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<DoctorActionKind | null>(null);
  const [receipt, setReceipt] = useState<ConsoleDoctorReceiptResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const fetchHealth = client?.getSystemHealth;
  const executeDoctor = client?.runDoctorPlaybook;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const loadHealth = useCallback(
    async (explicit: boolean): Promise<void> => {
      if (gatewayHealth !== 'online' || fetchHealth === undefined) {
        return;
      }
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      try {
        const res = await fetchHealth.call(client, projectId, controller.signal);
        if (!controller.signal.aborted && mountedRef.current) {
          setHealth(res);
          setErrorMessage(null);
        }
      } catch (error: unknown) {
        if (!controller.signal.aborted && mountedRef.current && explicit && error instanceof Error) {
          setErrorMessage(error.message);
        }
      } finally {
        if (!controller.signal.aborted && mountedRef.current) {
          setLoading(false);
        }
      }
    },
    [client, fetchHealth, gatewayHealth, projectId],
  );

  useEffect(() => {
    if (gatewayHealth !== 'online' || skipInitialFetch || fetchHealth === undefined) {
      return undefined;
    }
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    void fetchHealth
      .call(client, projectId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && mountedRef.current) {
          setHealth(res);
          setErrorMessage(null);
        }
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [client, fetchHealth, gatewayHealth, projectId, skipInitialFetch]);

  const handleRunDoctor = async (action: DoctorActionKind): Promise<void> => {
    if (gatewayHealth !== 'online' || executeDoctor === undefined || busyAction !== null) {
      return;
    }
    setBusyAction(action);
    setErrorMessage(null);
    try {
      const nextReceipt = await executeDoctor.call(client, {
        action,
        projectId: projectId ?? null,
      });
      if (!mountedRef.current) return;
      setReceipt(nextReceipt);
      await loadHealth(false);
    } catch (error: unknown) {
      if (mountedRef.current) {
        setErrorMessage(describeError(error, t('errors.unknownGateway')));
      }
    } finally {
      if (mountedRef.current) {
        setBusyAction(null);
      }
    }
  };

  return {
    health,
    loading,
    busyAction,
    receipt,
    errorMessage,
    hasClient: fetchHealth !== undefined || executeDoctor !== undefined,
    canRunDoctor: gatewayHealth === 'online' && executeDoctor !== undefined,
    loadHealth,
    handleRunDoctor,
  };
}

function SystemHealthDoctorPanelInner({
  client,
  gatewayHealth,
  projectId,
  compact = false,
}: SystemHealthDoctorPanelProps): ReactElement | null {
  const { t } = useTranslation();
  const skipInitialFetch = useSkipInitialFetch();
  const state = useSystemHealthPanelController({
    client,
    gatewayHealth,
    projectId,
    skipInitialFetch,
  });

  if (!state.hasClient) {
    return null;
  }
  if (compact && state.health === null && state.receipt === null && state.errorMessage === null) {
    return null;
  }

  const actions = state.health?.availableDoctorActions ?? CANONICAL_DOCTOR_ACTIONS;
  const visibleEntries = selectVisibleHealthEntries(state.health, compact);

  return (
    <section
      data-testid="system-health-doctor-panel"
      aria-label={t('systemHealth.title')}
      className={`${TW_CARD} space-y-3 p-4`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xs font-semibold text-[var(--foreground)]">
              {t('systemHealth.title')}
            </h2>
            <HealthSummaryBadges health={state.health} />
          </div>
          <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
            {t('systemHealth.subtitle')}
          </p>
        </div>

        <button
          type="button"
          data-testid="system-health-refresh-btn"
          disabled={gatewayHealth !== 'online' || state.loading}
          onClick={() => {
            void state.loadHealth(true);
          }}
          className={`${TW_BTN_SECONDARY} shrink-0 cursor-pointer`}
        >
          <RefreshIcon className={`size-3.5 ${state.loading ? 'animate-spin motion-reduce:animate-none' : ''}`} />
          <span>{t(state.loading ? 'systemHealth.loading' : 'systemHealth.refresh')}</span>
        </button>
      </div>

      {state.errorMessage !== null ? (
        <p role="alert" className="text-xs text-[var(--error)]">
          {state.errorMessage}
        </p>
      ) : null}

      {visibleEntries.length > 0 ? (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {visibleEntries.map((entry) => (
            <SubsystemRow
              key={entry.subsystem}
              entry={entry}
              busyAction={state.busyAction}
              canRunDoctor={state.canRunDoctor}
              onRunDoctor={(action) => {
                void state.handleRunDoctor(action);
              }}
            />
          ))}
        </div>
      ) : null}

      <DoctorActionsStrip
        actions={actions}
        busyAction={state.busyAction}
        canRunDoctor={state.canRunDoctor}
        onRunDoctor={(action) => {
          void state.handleRunDoctor(action);
        }}
      />

      {state.receipt !== null ? <DoctorReceiptPanel receipt={state.receipt} /> : null}
    </section>
  );
}

/** Keyed on projectId so project switches reset health status, receipts, and errors cleanly. */
export function SystemHealthDoctorPanel(
  props: SystemHealthDoctorPanelProps,
): ReactElement | null {
  return <SystemHealthDoctorPanelInner key={props.projectId ?? '__global__'} {...props} />;
}
