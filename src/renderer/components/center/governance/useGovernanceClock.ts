import { useEffect, useRef } from 'react';
import { useNow } from '../missions/useNow';

/**
 * While something runs (or is due to open): the countdown ticks every second and the state reloads every 10
 * seconds, so opinions and ballots appear as they are recorded. While nothing runs but the system may open
 * something by itself, the state reloads on the idle tick, so it appears without Refresh.
 */
const OPEN_TICK_MS = 1_000;
const IDLE_TICK_MS = 30_000;
const OPEN_POLL_MS = 10_000;

/** What the loaded state says about polling; null while nothing is loaded. */
export interface GovernanceCadence {
  /** Something runs or is due at `nowMs` that the server moves on by itself. */
  readonly live: (nowMs: number) => boolean;
  /** Nothing runs, but the system may open a vote or decision by itself. */
  readonly idle: boolean;
  /** The next time the server moves on by itself without anything running (a reopen, a retry). */
  readonly nextChangeMs: number | null;
}

interface PollSlot {
  readonly cadence: 'live' | 'idle';
  readonly slot: number;
}

function pollSlotOf(cadence: GovernanceCadence | null, nowMs: number): PollSlot | null {
  if (cadence === null) return null;
  if (cadence.live(nowMs)) return { cadence: 'live', slot: Math.floor(nowMs / OPEN_POLL_MS) };
  return cadence.idle ? { cadence: 'idle', slot: Math.floor(nowMs / IDLE_TICK_MS) } : null;
}

/**
 * The clock of a governance panel. It loads on entering and on Refresh; it polls on each new slot of the
 * current cadence (never right after a load or a change of cadence). A timer the server waits on ticks every
 * second and polls once its time passes.
 */
export function useGovernanceClock(
  controller: { readonly refresh: () => Promise<void>; readonly poll: () => void },
  cadence: GovernanceCadence | null,
  refreshTick: number,
): number {
  const { refresh, poll } = controller;
  const changeMs = cadence?.nextChangeMs ?? null;
  // Something live without a timer is live at any time; one with a timer is covered by `changeMs`.
  const fast = cadence !== null && (changeMs !== null || cadence.live(Number.NEGATIVE_INFINITY));
  const nowMs = useNow(fast ? OPEN_TICK_MS : IDLE_TICK_MS);
  const current = pollSlotOf(cadence, nowMs);
  const mode = current?.cadence ?? null;
  const slot = current?.slot ?? null;
  const passed = changeMs !== null && nowMs >= changeMs;
  const lastSlot = useRef<PollSlot | null>(null);
  useEffect(() => {
    void refresh();
  }, [refresh, refreshTick]);
  useEffect(() => {
    const previous = lastSlot.current;
    lastSlot.current = mode === null || slot === null ? null : { cadence: mode, slot };
    if (previous !== null && previous.cadence === mode && previous.slot !== slot) poll();
  }, [poll, mode, slot]);
  useEffect(() => {
    if (passed) poll();
  }, [poll, passed]);
  return nowMs;
}
