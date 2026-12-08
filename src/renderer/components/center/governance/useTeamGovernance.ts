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
import { motionToShow } from './governanceRules';

export type OrganizationGovernanceReader = Pick<GatewayClient, 'getOrganizationTeamGovernance' | 'getOrganizationMotion'>;

/** Governance capabilities owned for the app lifetime by the organization controller. */
export interface OrganizationGovernanceAccess {
  readonly reader: OrganizationGovernanceReader;
  readonly commands: OrganizationGovernanceCommands;
  /** Shows a leadership the server just returned in the Teams and Leadership views. */
  readonly applyTeamLeadership: (teamId: string, leadership: NativeTeamLeadership) => void;
}

export interface TeamGovernanceActions {
  readonly openRecall: (expectedLeadershipRevision: number) => Promise<void>;
  readonly openSuccessorElection: (expectedLeadershipRevision: number, nomineeParticipationId: string) => Promise<void>;
  readonly recordBallot: (input: RecordBallotInput) => Promise<void>;
  readonly closeMotion: (expectedLeadershipRevision: number) => Promise<void>;
}

export interface TeamGovernanceController {
  readonly state: OrganizationTeamGovernance | null;
  /** The motion on screen: the open one, or a closed one the operator chose to view. */
  readonly motion: OrganizationMotion | null;
  readonly loading: boolean;
  readonly failure: { readonly cause: unknown } | null;
  /** True after a command failed because the team's governance had moved on and was reloaded. */
  readonly changed: boolean;
  readonly refresh: () => Promise<void>;
  readonly viewMotion: (motionId: string | null) => void;
  readonly actions: TeamGovernanceActions;
}

type Signal = AbortSignal | undefined;
type Send = (signal: Signal) => Promise<OrganizationGovernanceMutationResponse>;
type Mutate = (send: Send) => Promise<void>;

function requireMotion(motion: OrganizationMotion | null): string {
  if (motion === null) throw new Error('No motion is shown.');
  return motion.motionId;
}

function bindActions(
  commands: OrganizationGovernanceCommands,
  scope: GovernanceTeamScope,
  motion: OrganizationMotion | null,
  mutate: Mutate,
): TeamGovernanceActions {
  return {
    openRecall: (revision) => mutate((signal) => commands.openRecall(scope, revision, signal)),
    openSuccessorElection: (revision, nomineeParticipationId) =>
      mutate((signal) =>
        commands.openSuccessorElection(scope, { expectedLeadershipRevision: revision, nomineeParticipationId }, signal),
      ),
    recordBallot: (input) => mutate((signal) => commands.recordBallot(scope, requireMotion(motion), input, signal)),
    closeMotion: (revision) => mutate((signal) => commands.closeMotion(scope, requireMotion(motion), revision, signal)),
  };
}

interface GovernanceData {
  readonly state: OrganizationTeamGovernance | null;
  readonly motion: OrganizationMotion | null;
  readonly loading: boolean;
  readonly failure: { readonly cause: unknown } | null;
  readonly changed: boolean;
  readonly refresh: () => Promise<void>;
  readonly viewMotion: (motionId: string | null) => void;
  readonly mutate: Mutate;
}

function useGovernanceData(access: OrganizationGovernanceAccess, scope: GovernanceTeamScope): GovernanceData {
  const [state, setState] = useState<OrganizationTeamGovernance | null>(null);
  const [motion, setMotion] = useState<OrganizationMotion | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ readonly cause: unknown } | null>(null);
  const [changed, setChanged] = useState(false);
  const focusRef = useRef<string | null>(null);
  const loadRef = useRef<AbortController | null>(null);
  const lifetimeRef = useRef<AbortController | null>(null);
  const { reader, applyTeamLeadership } = access;
  const { organizationId, teamId } = scope;

  const refresh = useCallback(async (): Promise<void> => {
    loadRef.current?.abort();
    const controller = new AbortController();
    loadRef.current = controller;
    setLoading(true);
    setFailure(null);
    try {
      const next = await reader.getOrganizationTeamGovernance(organizationId, teamId, controller.signal);
      const focus = motionToShow(next, focusRef.current);
      const shown = focus !== null ? await reader.getOrganizationMotion(organizationId, teamId, focus, controller.signal) : null;
      if (controller.signal.aborted) return;
      focusRef.current = shown?.motionId ?? null;
      setState(next);
      setMotion(shown);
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
      const response = await send(lifetimeRef.current?.signal);
      focusRef.current = response.motion.motionId;
      setMotion(response.motion);
      applyTeamLeadership(teamId, response.leadership);
    } catch (error: unknown) {
      if (isGovernanceDriftFailure(error)) setChanged(true);
      throw error;
    } finally {
      await refresh();
    }
  };

  const viewMotion = (motionId: string | null): void => {
    focusRef.current = motionId;
    if (motionId === null) setMotion(null);
    else void refresh();
  };

  return { state, motion, loading, failure, changed, refresh, viewMotion, mutate };
}

/**
 * Governance of one team. The view loads it on entering, on the screen's Refresh, after every command
 * (whether it succeeded or failed) and, while a motion is open, on the panel's polling tick. Each command
 * response replaces the motion and the leadership; nothing is applied optimistically. A failure meaning
 * the governance moved on sets `changed`.
 */
export function useTeamGovernance(access: OrganizationGovernanceAccess, scope: GovernanceTeamScope): TeamGovernanceController {
  const data = useGovernanceData(access, scope);
  const { mutate, ...rest } = data;
  return { ...rest, actions: bindActions(access.commands, scope, data.motion, mutate) };
}
