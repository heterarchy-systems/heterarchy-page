import type { TFunction } from 'i18next';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { describeMissionError, isCommittedButUnconfirmed } from './missionErrors';

export interface MissionActionState {
  readonly busy: boolean;
  readonly error: string | null;
  /** The server may have committed the last action without confirming it: offer "Try again". */
  readonly unconfirmed: boolean;
  readonly run: (action: () => Promise<void>, onDone?: () => void) => void;
  readonly retry: () => void;
}

/**
 * Busy/error state of one form's mission action; "Try again" resends the same action (same ids).
 * `describe` maps a failure to its message (mission codes by default; governance passes its own).
 */
export function useMissionAction(
  describe: (t: TFunction, error: unknown) => string = describeMissionError,
): MissionActionState {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const lastRef = useRef<{ action: () => Promise<void>; onDone?: (() => void) | undefined } | null>(null);

  const run = (action: () => Promise<void>, onDone?: () => void): void => {
    lastRef.current = { action, onDone };
    setBusy(true);
    setError(null);
    setUnconfirmed(false);
    void action()
      .then(() => {
        lastRef.current = null;
        onDone?.();
      })
      .catch((failure: unknown) => {
        setError(describe(t, failure));
        setUnconfirmed(isCommittedButUnconfirmed(failure));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const retry = (): void => {
    const last = lastRef.current;
    if (last !== null) run(last.action, last.onDone);
  };

  return { busy, error, unconfirmed, run, retry };
}
