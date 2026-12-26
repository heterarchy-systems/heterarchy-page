import { useCallback, useEffect, useRef, useState } from 'react';
import { isGovernanceDriftFailure } from '../../../api/organizationGovernanceWire';

type Signal = AbortSignal | undefined;
/** Sends one command, then reloads the governance whether it succeeded or not. */
export type Mutate = <T>(send: (signal: Signal) => Promise<T>) => Promise<T>;
export type DetailKind = 'motion' | 'selection';
/** The vote and the selection the operator asked to see (null: whatever the state says is current). */
export type Focus = Readonly<Record<DetailKind, string | null>>;

/** A detail (the vote or the selection on screen) that could not be read; the rest still shows. */
export interface GovernanceDetailFailure {
  readonly kind: DetailKind;
  readonly cause: unknown;
}

/**
 * Where a governance view reads from: a team's governance or the organization's. The caller memoizes it on
 * the view's subject; a new source makes a new reader.
 */
export interface GovernanceSource<G, M, S> {
  readonly readState: (signal: AbortSignal) => Promise<G>;
  /** Hands a fresh read to the rest of the screen (for example the team's leadership). */
  readonly onState?: ((state: G) => void) | undefined;
  /** The vote and selection to show for this state and the operator's focus. */
  readonly toShow: (state: G, focus: Focus) => Focus;
  readonly readMotion: (id: string, signal: AbortSignal) => Promise<M>;
  readonly readSelection: (id: string, signal: AbortSignal) => Promise<S>;
  readonly motionId: (motion: M) => string;
  readonly selectionId: (selection: S) => string;
}

export interface GovernanceReads<G, M, S> {
  readonly state: G | null;
  /** The vote on screen: the open one, or a closed one the operator chose to view. */
  readonly motion: M | null;
  /** The selection on screen: the open one, or a closed one the operator chose to view. */
  readonly selection: S | null;
  readonly loading: boolean;
  /** The last governance read failed; cleared by the next successful read. */
  readonly failure: { readonly cause: unknown } | null;
  readonly detailFailures: readonly GovernanceDetailFailure[];
  /** True after a command failed because the governance had moved on and was reloaded. */
  readonly changed: boolean;
  /** Reads now, replacing any read in flight. */
  readonly refresh: () => Promise<void>;
  /** Reads unless a read is already in flight (the panel's polling tick). */
  readonly poll: () => void;
  readonly viewMotion: (motionId: string | null) => void;
  readonly viewSelection: (selectionId: string | null) => void;
  readonly mutate: Mutate;
}

interface Shown<M, S> {
  readonly motion: M | null;
  readonly selection: S | null;
}

type Loaded<T> = { readonly ok: true; readonly value: T | null } | { readonly ok: false; readonly cause: unknown };

async function loadOne<T>(id: string | null, load: (id: string) => Promise<T>): Promise<Loaded<T>> {
  if (id === null) return { ok: true, value: null };
  try {
    return { ok: true, value: await load(id) };
  } catch (cause: unknown) {
    return { ok: false, cause };
  }
}

interface DetailRead<M, S> {
  readonly requested: Focus;
  readonly motion: Loaded<M>;
  readonly selection: Loaded<S>;
}

/** The vote and the selection to show for a governance read, fetched side by side; each may fail alone. */
async function loadShown<G, M, S>(source: GovernanceSource<G, M, S>, next: G, focus: Focus, signal: AbortSignal): Promise<DetailRead<M, S>> {
  const requested = source.toShow(next, focus);
  const [motion, selection] = await Promise.all([
    loadOne(requested.motion, (id) => source.readMotion(id, signal)),
    loadOne(requested.selection, (id) => source.readSelection(id, signal)),
  ]);
  return { requested, motion, selection };
}

/**
 * What a detail read leaves on screen. A failed read keeps the same item if it was already shown (a poll
 * hiccup must not blank it) and drops the focus, so a history item that cannot be read stops being asked for.
 */
function applyDetailRead<G, M, S>(
  source: GovernanceSource<G, M, S>,
  read: DetailRead<M, S>,
  current: Shown<M, S>,
): { readonly shown: Shown<M, S>; readonly focus: Focus; readonly failures: readonly GovernanceDetailFailure[] } {
  const failures: GovernanceDetailFailure[] = [];
  const shownMotion = current.motion === null ? null : source.motionId(current.motion);
  const shownSelection = current.selection === null ? null : source.selectionId(current.selection);
  const settle = <T,>(kind: DetailKind, loaded: Loaded<T>, previous: T | null, previousId: string | null): T | null => {
    if (loaded.ok) return loaded.value;
    failures.push({ kind, cause: loaded.cause });
    return previousId === read.requested[kind] ? previous : null;
  };
  const motion = settle('motion', read.motion, current.motion, shownMotion);
  const selection = settle('selection', read.selection, current.selection, shownSelection);
  return {
    shown: { motion, selection },
    focus: {
      motion: read.motion.ok && motion !== null ? source.motionId(motion) : null,
      selection: read.selection.ok && selection !== null ? source.selectionId(selection) : null,
    },
    failures,
  };
}

/** A history item that failed stays reported until the operator views something else of its kind. */
function mergeDetailFailures(
  current: readonly GovernanceDetailFailure[],
  requested: Focus,
  fresh: readonly GovernanceDetailFailure[],
): readonly GovernanceDetailFailure[] {
  const kept = current.filter((item) => requested[item.kind] === null && !fresh.some((next) => next.kind === item.kind));
  return [...kept, ...fresh];
}

/** Runs commands under the view's lifetime; each is followed by a read, and drift marks the view changed. */
function useCommands(read: () => Promise<void>): { readonly changed: boolean; readonly mutate: Mutate } {
  const [changed, setChanged] = useState(false);
  const lifetimeRef = useRef<AbortController | null>(null);
  useEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    return () => {
      lifetime.abort();
    };
  }, []);
  const mutate: Mutate = async (send) => {
    setChanged(false);
    try {
      return await send(lifetimeRef.current?.signal);
    } catch (error: unknown) {
      if (isGovernanceDriftFailure(error)) setChanged(true);
      throw error;
    } finally {
      await read();
    }
  };
  return { changed, mutate };
}

/**
 * One governance view's reads: the state, then the vote and selection on screen. The view reads on entering,
 * on Refresh, after every command (whether it succeeded or failed) and on the panel's polling tick; nothing
 * is applied optimistically.
 */
export function useGovernanceReads<G, M, S>(source: GovernanceSource<G, M, S>): GovernanceReads<G, M, S> {
  const [state, setState] = useState<G | null>(null);
  const [shown, setShown] = useState<Shown<M, S>>({ motion: null, selection: null });
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ readonly cause: unknown } | null>(null);
  const [detailFailures, setDetailFailures] = useState<readonly GovernanceDetailFailure[]>([]);
  const focusRef = useRef<Focus>({ motion: null, selection: null });
  const shownRef = useRef<Shown<M, S>>({ motion: null, selection: null });
  const loadRef = useRef<AbortController | null>(null);
  const read = useCallback(async (): Promise<void> => {
    loadRef.current?.abort();
    const controller = new AbortController();
    loadRef.current = controller;
    const superseded = (): boolean => controller.signal.aborted;
    setLoading(true);
    try {
      const next = await source.readState(controller.signal);
      if (superseded()) return;
      setState(next);
      setFailure(null);
      source.onState?.(next);
      const details = await loadShown(source, next, focusRef.current, controller.signal);
      if (superseded()) return;
      const applied = applyDetailRead(source, details, shownRef.current);
      focusRef.current = applied.focus;
      shownRef.current = applied.shown;
      setShown(applied.shown);
      setDetailFailures((items) => mergeDetailFailures(items, details.requested, applied.failures));
    } catch (cause: unknown) {
      if (!superseded()) setFailure({ cause });
    } finally {
      if (loadRef.current === controller) {
        loadRef.current = null;
        setLoading(false);
      }
    }
  }, [source]);

  const poll = useCallback((): void => {
    if (loadRef.current === null) void read();
  }, [read]);

  useEffect(
    () => () => {
      loadRef.current?.abort();
    },
    [],
  );
  const { changed, mutate } = useCommands(read);

  const view = (kind: DetailKind, id: string | null): void => {
    focusRef.current = { ...focusRef.current, [kind]: id };
    setDetailFailures((items) => items.filter((item) => item.kind !== kind));
    if (id !== null) {
      void read();
      return;
    }
    shownRef.current = { ...shownRef.current, [kind]: null };
    setShown(shownRef.current);
  };
  const viewMotion = (id: string | null): void => {
    view('motion', id);
  };
  const viewSelection = (id: string | null): void => {
    view('selection', id);
  };

  return { state, ...shown, loading, failure, detailFailures, changed, refresh: read, poll, viewMotion, viewSelection, mutate };
}
