import { useCallback, useEffect, useRef, useState } from 'react';
import type { GatewayClient } from '../../../api/gatewayClient';
import type { NativeTeamLeadership } from '../../../api/nativeOrganizationTypes';
import type {
  GovernanceTeamScope,
  OrganizationGovernanceCommands,
  RecordBallotInput,
} from '../../../api/organizationGovernanceCommands';
import type {
  OrganizationGovernanceMutationResponse,
  OrganizationMotion,
  OrganizationTeamGovernance,
} from '../../../api/organizationGovernanceTypes';
import { isGovernanceDriftFailure } from '../../../api/organizationGovernanceWire';
import type {
  OwnerDecision,
  OwnerResolution,
  SuccessorAdvanceResult,
  SuccessorSelection,
} from '../../../api/organizationSuccessionTypes';
import { motionToShow } from './governanceRules';
import { selectionToShow } from './successionRules';

export type OrganizationGovernanceReader = Pick<
  GatewayClient,
  'getOrganizationTeamGovernance' | 'getOrganizationMotion' | 'getOrganizationSuccessorSelection'
>;

/** Governance capabilities owned for the app lifetime by the organization controller. */
export interface OrganizationGovernanceAccess {
  readonly reader: OrganizationGovernanceReader;
  readonly commands: OrganizationGovernanceCommands;
  /** Shows a leadership the server just returned in the Teams and Leadership views. */
  readonly applyTeamLeadership: (teamId: string, leadership: NativeTeamLeadership) => void;
}

export interface TeamGovernanceActions {
  readonly openRecall: (expectedLeadershipRevision: number) => Promise<void>;
  readonly recordBallot: (input: RecordBallotInput) => Promise<void>;
  readonly closeMotion: (expectedLeadershipRevision: number) => Promise<void>;
  /** Runs the successor selection steps that are due now. */
  readonly advance: () => Promise<SuccessorAdvanceResult>;
  readonly resolveOwnerDecision: (decision: OwnerDecision, resolution: OwnerResolution) => Promise<void>;
}

/** A detail (the motion or the selection on screen) that could not be read; the rest of the tab still shows. */
export interface GovernanceDetailFailure {
  readonly kind: DetailKind;
  readonly cause: unknown;
}

export interface TeamGovernanceController {
  readonly state: OrganizationTeamGovernance | null;
  /** The motion on screen: the open recall, or a closed one the operator chose to view. */
  readonly motion: OrganizationMotion | null;
  /** The selection on screen: the open one, or a closed one the operator chose to view. */
  readonly selection: SuccessorSelection | null;
  readonly loading: boolean;
  /** The last governance read failed; cleared by the next successful read. */
  readonly failure: { readonly cause: unknown } | null;
  readonly detailFailures: readonly GovernanceDetailFailure[];
  /** True after a command failed because the team's governance had moved on and was reloaded. */
  readonly changed: boolean;
  /** Reads now, replacing any read in flight. */
  readonly refresh: () => Promise<void>;
  /** Reads unless a read is already in flight (the panel's polling tick). */
  readonly poll: () => void;
  readonly viewMotion: (motionId: string | null) => void;
  readonly viewSelection: (selectionId: string | null) => void;
  readonly actions: TeamGovernanceActions;
}

type Signal = AbortSignal | undefined;
/** Sends one command, then reloads the governance whether it succeeded or not. */
type Mutate = <T>(send: (signal: Signal) => Promise<T>) => Promise<T>;
type DetailKind = 'motion' | 'selection';
type Focus = Readonly<Record<DetailKind, string | null>>;

interface Shown {
  readonly motion: OrganizationMotion | null;
  readonly selection: SuccessorSelection | null;
}

function requireMotion(motion: OrganizationMotion | null): string {
  if (motion === null) throw new Error('No motion is shown.');
  return motion.motionId;
}

function bindActions(
  access: OrganizationGovernanceAccess,
  scope: GovernanceTeamScope,
  motion: OrganizationMotion | null,
  mutate: Mutate,
): TeamGovernanceActions {
  const { commands } = access;
  const motionCommand = async (send: (signal: Signal) => Promise<OrganizationGovernanceMutationResponse>): Promise<void> => {
    await mutate(send);
  };
  return {
    openRecall: (revision) => motionCommand((signal) => commands.openRecall(scope, revision, signal)),
    recordBallot: (input) => motionCommand((signal) => commands.recordBallot(scope, requireMotion(motion), input, signal)),
    closeMotion: (revision) => motionCommand((signal) => commands.closeMotion(scope, requireMotion(motion), revision, signal)),
    advance: async () => (await mutate((signal) => commands.advanceSuccession(scope, signal))).advance,
    resolveOwnerDecision: async (decision, resolution) => {
      await mutate((signal) => commands.resolveOwnerDecision(scope, decision, resolution, signal));
    },
  };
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

interface DetailRead {
  readonly requested: Focus;
  readonly motion: Loaded<OrganizationMotion>;
  readonly selection: Loaded<SuccessorSelection>;
}

/** The recall and the selection to show for a governance read, fetched side by side; each may fail alone. */
async function loadShown(
  reader: OrganizationGovernanceReader,
  scope: GovernanceTeamScope,
  next: OrganizationTeamGovernance,
  focus: Focus,
  signal: AbortSignal,
): Promise<DetailRead> {
  const { organizationId, teamId } = scope;
  const requested: Focus = {
    motion: motionToShow(next, focus.motion),
    selection: selectionToShow(next.governance.openSelection, next.selections, focus.selection),
  };
  const [motion, selection] = await Promise.all([
    loadOne(requested.motion, (id) => reader.getOrganizationMotion(organizationId, teamId, id, signal)),
    loadOne(requested.selection, (id) => reader.getOrganizationSuccessorSelection(organizationId, teamId, id, signal)),
  ]);
  return { requested, motion, selection };
}

function shownId(shown: Shown, kind: DetailKind): string | null {
  return kind === 'motion' ? (shown.motion?.motionId ?? null) : (shown.selection?.selectionId ?? null);
}

/**
 * What a detail read leaves on screen. A failed read keeps the same item if it was already shown (a poll
 * hiccup must not blank it) and drops the focus, so a history item that cannot be read stops being asked for.
 */
function applyDetailRead(read: DetailRead, current: Shown): { readonly shown: Shown; readonly focus: Focus; readonly failures: readonly GovernanceDetailFailure[] } {
  const failures: GovernanceDetailFailure[] = [];
  const settle = <T,>(kind: DetailKind, loaded: Loaded<T>, previous: T | null): T | null => {
    if (loaded.ok) return loaded.value;
    failures.push({ kind, cause: loaded.cause });
    return shownId(current, kind) === read.requested[kind] ? previous : null;
  };
  const motion = settle('motion', read.motion, current.motion);
  const selection = settle('selection', read.selection, current.selection);
  return {
    shown: { motion, selection },
    focus: {
      motion: read.motion.ok ? (motion?.motionId ?? null) : null,
      selection: read.selection.ok ? (selection?.selectionId ?? null) : null,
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

interface GovernanceData extends Omit<TeamGovernanceController, 'actions'> {
  readonly mutate: Mutate;
}

function useGovernanceData(access: OrganizationGovernanceAccess, scope: GovernanceTeamScope): GovernanceData {
  const [state, setState] = useState<OrganizationTeamGovernance | null>(null);
  const [shown, setShown] = useState<Shown>({ motion: null, selection: null });
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ readonly cause: unknown } | null>(null);
  const [detailFailures, setDetailFailures] = useState<readonly GovernanceDetailFailure[]>([]);
  const focusRef = useRef<Focus>({ motion: null, selection: null });
  const shownRef = useRef<Shown>({ motion: null, selection: null });
  const loadRef = useRef<AbortController | null>(null);
  const applyLeadershipRef = useRef(access.applyTeamLeadership);
  const { reader } = access;
  const { organizationId, teamId } = scope;

  useEffect(() => {
    applyLeadershipRef.current = access.applyTeamLeadership;
  });

  const read = useCallback(async (): Promise<void> => {
    loadRef.current?.abort();
    const controller = new AbortController();
    loadRef.current = controller;
    const superseded = (): boolean => controller.signal.aborted;
    setLoading(true);
    try {
      const next = await reader.getOrganizationTeamGovernance(organizationId, teamId, controller.signal);
      if (superseded()) return;
      setState(next);
      setFailure(null);
      applyLeadershipRef.current(teamId, next.leadership);
      const details = await loadShown(reader, { organizationId, teamId }, next, focusRef.current, controller.signal);
      if (superseded()) return;
      const applied = applyDetailRead(details, shownRef.current);
      focusRef.current = applied.focus;
      shownRef.current = applied.shown;
      setShown(applied.shown);
      setDetailFailures((current) => mergeDetailFailures(current, details.requested, applied.failures));
    } catch (cause: unknown) {
      if (!superseded()) setFailure({ cause });
    } finally {
      if (loadRef.current === controller) {
        loadRef.current = null;
        setLoading(false);
      }
    }
  }, [reader, organizationId, teamId]);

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
    setDetailFailures((current) => current.filter((item) => item.kind !== kind));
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

/**
 * Governance of one team. The view loads it on entering, on the screen's Refresh, after every command
 * (whether it succeeded or failed) and, while something runs, on the panel's polling tick. Every read hands
 * its leadership to the Teams, Leadership and Missions views (newer revisions only); nothing is applied
 * optimistically. A failure meaning the governance moved on sets `changed`.
 */
export function useTeamGovernance(access: OrganizationGovernanceAccess, scope: GovernanceTeamScope): TeamGovernanceController {
  const data = useGovernanceData(access, scope);
  const { mutate, ...rest } = data;
  return { ...rest, actions: bindActions(access, scope, data.motion, mutate) };
}
