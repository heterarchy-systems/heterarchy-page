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

export interface TeamGovernanceController {
  readonly state: OrganizationTeamGovernance | null;
  /** The motion on screen: the open recall, or a closed one the operator chose to view. */
  readonly motion: OrganizationMotion | null;
  /** The selection on screen: the open one, or a closed one the operator chose to view. */
  readonly selection: SuccessorSelection | null;
  readonly loading: boolean;
  readonly failure: { readonly cause: unknown } | null;
  /** True after a command failed because the team's governance had moved on and was reloaded. */
  readonly changed: boolean;
  readonly refresh: () => Promise<void>;
  readonly viewMotion: (motionId: string | null) => void;
  readonly viewSelection: (selectionId: string | null) => void;
  readonly actions: TeamGovernanceActions;
}

type Signal = AbortSignal | undefined;
/** Sends one command, then reloads the governance whether it succeeded or not. */
type Mutate = <T>(send: (signal: Signal) => Promise<T>) => Promise<T>;

interface Focus {
  motion: string | null;
  selection: string | null;
}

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
  const { commands, applyTeamLeadership } = access;
  const motionCommand = async (send: (signal: Signal) => Promise<OrganizationGovernanceMutationResponse>): Promise<void> => {
    const response = await mutate(send);
    applyTeamLeadership(scope.teamId, response.leadership);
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

/** The recall and the selection to show for a governance read, fetched side by side. */
async function loadShown(
  reader: OrganizationGovernanceReader,
  scope: GovernanceTeamScope,
  next: OrganizationTeamGovernance,
  focus: Focus,
  signal: AbortSignal,
): Promise<Shown> {
  const { organizationId, teamId } = scope;
  const motionId = motionToShow(next, focus.motion);
  const selectionId = selectionToShow(next.governance.openSelection, next.selections, focus.selection);
  const [motion, selection] = await Promise.all([
    motionId === null ? null : reader.getOrganizationMotion(organizationId, teamId, motionId, signal),
    selectionId === null ? null : reader.getOrganizationSuccessorSelection(organizationId, teamId, selectionId, signal),
  ]);
  return { motion, selection };
}

interface GovernanceData extends Omit<TeamGovernanceController, 'actions'> {
  readonly mutate: Mutate;
}

function useGovernanceData(access: OrganizationGovernanceAccess, scope: GovernanceTeamScope): GovernanceData {
  const [state, setState] = useState<OrganizationTeamGovernance | null>(null);
  const [shown, setShown] = useState<Shown>({ motion: null, selection: null });
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ readonly cause: unknown } | null>(null);
  const [changed, setChanged] = useState(false);
  const focusRef = useRef<Focus>({ motion: null, selection: null });
  const loadRef = useRef<AbortController | null>(null);
  const lifetimeRef = useRef<AbortController | null>(null);
  const { reader } = access;
  const { organizationId, teamId } = scope;

  const refresh = useCallback(async (): Promise<void> => {
    loadRef.current?.abort();
    const controller = new AbortController();
    loadRef.current = controller;
    setLoading(true);
    setFailure(null);
    try {
      const next = await reader.getOrganizationTeamGovernance(organizationId, teamId, controller.signal);
      const loaded = await loadShown(reader, { organizationId, teamId }, next, focusRef.current, controller.signal);
      if (controller.signal.aborted) return;
      focusRef.current = { motion: loaded.motion?.motionId ?? null, selection: loaded.selection?.selectionId ?? null };
      setState(next);
      setShown(loaded);
    } catch (cause: unknown) {
      if (!controller.signal.aborted) setFailure({ cause });
    } finally {
      if (loadRef.current === controller) {
        loadRef.current = null;
        setLoading(false);
      }
    }
  }, [reader, organizationId, teamId]);

  useEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    return () => {
      lifetime.abort();
      loadRef.current?.abort();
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
      await refresh();
    }
  };

  const view = (kind: keyof Focus, id: string | null): void => {
    focusRef.current = { ...focusRef.current, [kind]: id };
    if (id === null) setShown((current) => ({ ...current, [kind]: null }));
    else void refresh();
  };
  const viewMotion = (id: string | null): void => {
    view('motion', id);
  };
  const viewSelection = (id: string | null): void => {
    view('selection', id);
  };

  return { state, ...shown, loading, failure, changed, refresh, viewMotion, viewSelection, mutate };
}

/**
 * Governance of one team. The view loads it on entering, on the screen's Refresh, after every command
 * (whether it succeeded or failed) and, while a recall or a successor selection is running, on the panel's
 * polling tick. Each recall command response replaces the leadership shown elsewhere; nothing is applied
 * optimistically. A failure meaning the governance moved on sets `changed`.
 */
export function useTeamGovernance(access: OrganizationGovernanceAccess, scope: GovernanceTeamScope): TeamGovernanceController {
  const data = useGovernanceData(access, scope);
  const { mutate, ...rest } = data;
  return { ...rest, actions: bindActions(access, scope, data.motion, mutate) };
}
