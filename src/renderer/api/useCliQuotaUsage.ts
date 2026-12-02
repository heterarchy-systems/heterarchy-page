import { useEffect, useRef, useState } from 'react';
import { i18n } from '../i18n';
import { GatewayHttpError, type GatewayClient } from './gatewayClient';
import type { CliQuotasResponse } from './types';

type QuotaClient = Pick<GatewayClient, 'getCliQuotas'>;
const STALE_AFTER_MS = 60_000;

export interface CliQuotaUsage {
  readonly data: CliQuotasResponse | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly refresh: (force?: boolean) => void;
}

interface QuotaReading {
  readonly client: QuotaClient;
  readonly data: CliQuotasResponse | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly fetchedAtMs: number;
}

function resetPassed(reading: QuotaReading, now: number): boolean {
  const { data, fetchedAtMs } = reading;
  if (data === null) return false;
  const windows = [
    data.primary,
    data.secondary,
    ...(data.antigravity?.windows.filter((window) => window.remainingFraction !== null) ?? []),
  ];
  return windows.some((window) => {
    const reset = window?.resetsAtSec;
    return reset != null && reset * 1000 > fetchedAtMs && reset * 1000 <= now;
  });
}

export function useCliQuotaUsage(client: QuotaClient): CliQuotaUsage {
  const [reading, setReading] = useState<QuotaReading | null>(null);
  const inFlight = useRef<{ client: QuotaClient; controller: AbortController } | null>(null);
  const current = reading?.client === client ? reading : null;

  useEffect(() => () => {
    if (inFlight.current?.client === client) {
      inFlight.current.controller.abort();
      inFlight.current = null;
    }
  }, [client]);

  function refresh(force = false): void {
    if (inFlight.current?.client === client) return;
    const now = Date.now();
    if (!force && current !== null && current.error === null &&
        now - current.fetchedAtMs < STALE_AFTER_MS && !resetPassed(current, now)) return;

    const controller = new AbortController();
    const request = { client, controller };
    const data = current?.data ?? null;
    const fetchedAtMs = current?.fetchedAtMs ?? 0;
    inFlight.current = request;
    setReading({ client, data, fetchedAtMs, busy: true, error: null });

    void client.getCliQuotas(controller.signal).then(
      (result) => {
        if (inFlight.current !== request || controller.signal.aborted) return;
        setReading({ client, data: result, fetchedAtMs: Date.now(), busy: false, error: null });
      },
      (error: unknown) => {
        if (inFlight.current !== request || controller.signal.aborted) return;
        const message = error instanceof GatewayHttpError && error.status === 404
          ? i18n.t('availability.quotaUpdateRequired')
          : i18n.t('availability.quotaUnavailable');
        setReading({ client, data, fetchedAtMs, busy: false, error: message });
      },
    ).finally(() => {
      if (inFlight.current === request) inFlight.current = null;
    });
  }

  return { data: current?.data ?? null, busy: current?.busy ?? false, error: current?.error ?? null, refresh };
}
