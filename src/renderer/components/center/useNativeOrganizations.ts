import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GatewayClient } from '../../api/gatewayClient';
import { GatewayHttpError } from '../../api/gatewayErrors';
import {
  NativeOrganizationCommands,
  type CreateOrganizationInput,
  type CreateTeamInput,
} from '../../api/nativeOrganizationCommands';
import type {
  NativeOrganization,
  NativeOrganizationLedger,
  NativeTeamLeadership,
  ProjectOrganization,
} from '../../api/nativeOrganizationTypes';
import { OrganizationMissionCommands } from '../../api/organizationMissionCommands';
import { OrganizationGovernanceCommands } from '../../api/organizationGovernanceCommands';
import { nativeOrganizationFailureCode } from '../../api/nativeOrganizationWire';
import type { OrganizationMissionAccess } from './missions/useTeamMissions';
import type { OrganizationGovernanceAccess } from './governance/useTeamGovernance';

export interface OrganizationLoadFailure {
  readonly cause: unknown;
}

export interface NativeOrganizationsController {
  /** The selected project's organization read; null until it loads (or with no project). */
  readonly projectOrganization: ProjectOrganization | null;
  readonly ledger: NativeOrganizationLedger | null;
  readonly loading: boolean;
  readonly failure: OrganizationLoadFailure | null;
  readonly refresh: () => Promise<void>;
  readonly createOrganization: (input: CreateOrganizationInput) => Promise<NativeOrganization>;
  readonly createTeam: (input: CreateTeamInput) => Promise<void>;
  readonly addMember: (
    teamId: string,
    input: {
      readonly expectedTeamRevision: number;
      readonly profileId: string;
      readonly role: string | null;
      readonly personaSkillId?: string | null | undefined;
    },
  ) => Promise<void>;
  readonly removeMember: (
    teamId: string,
    input: { readonly expectedTeamRevision: number; readonly participationId: string },
  ) => Promise<void>;
  readonly retireTeam: (teamId: string, expectedTeamRevision: number) => Promise<void>;
  readonly deleteTeam?: ((teamId: string, expectedTeamRevision: number) => Promise<void>) | undefined;
  readonly missions: OrganizationMissionAccess;
  readonly governance: OrganizationGovernanceAccess;
}

type NativeOrganizationClient = Pick<
  GatewayClient,
  | 'getProjectOrganization'
  | 'getNativeOrganizationLedger'
  | 'createProjectOrganization'
  | 'createNativeTeam'
  | 'mutateNativeTeam'
  | 'listOrganizationMissions'
  | 'getOrganizationMission'
  | 'sendOrganizationMissionCommand'
  | 'getOrganizationTeamGovernance'
  | 'getOrganizationMotion'
  | 'openOrganizationRecall'
  | 'getOrganizationSuccessorSelection'
  | 'advanceOrganizationGovernance'
  | 'resolveOrganizationOwnerDecision'
  | 'getOrchestratorGovernance'
  | 'getOrchestratorMotion'
  | 'getOrchestratorSelection'
  | 'openOrchestratorRecall'
  | 'advanceOrchestratorGovernance'
  | 'resolveOrchestratorDecision'
>;

/** What was read for one project; dropped as soon as another project is selected. */
interface ProjectOrganizationSnapshot {
  readonly projectId: string;
  readonly read: ProjectOrganization;
  readonly ledger: NativeOrganizationLedger | null;
}

function isTransientOrganizationLoadError(cause: unknown): boolean {
  return (
    cause instanceof GatewayHttpError &&
    (cause.status === 502 || cause.status === 503 || cause.status === 504)
  );
}

function waitAbortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** The ledger with one team's leadership replaced. */
function withTeamLeadership(
  ledger: NativeOrganizationLedger,
  teamId: string,
  leadership: NativeTeamLeadership,
): NativeOrganizationLedger {
  return {
    ...ledger,
    teams: ledger.teams.map((entry) => (entry.team.teamId === teamId ? { ...entry, leadership } : entry)),
  };
}

/**
 * Owner of the selected project's Organization state. Native organizations emit no realtime events: data
 * loads on demand (entering a screen, project change, manual refresh) and after each successful mutation.
 * There is no organization picker: the project has at most one ACTIVE organization.
 */
export function useNativeOrganizations(
  client: NativeOrganizationClient,
  projectId: string | null,
  /** Called after an organization is created, so the owner re-reads the project list (its workspace may be adopted). */
  onCreated: () => void,
  onMutationSettled?: () => void,
): NativeOrganizationsController {
  const [snapshot, setSnapshot] = useState<ProjectOrganizationSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<(OrganizationLoadFailure & { readonly projectId: string }) | null>(null);
  const projectRef = useRef(projectId);
  const loadControllerRef = useRef<AbortController | null>(null);
  const lifetimeRef = useRef<AbortController | null>(null);
  const commands = useMemo(() => new NativeOrganizationCommands(client), [client]);
  const missionCommands = useMemo(() => new OrganizationMissionCommands(client), [client]);
  const governanceCommands = useMemo(() => new OrganizationGovernanceCommands(client), [client]);
  const current = snapshot !== null && snapshot.projectId === projectId ? snapshot : null;
  const ledger = current?.ledger ?? null;

  useEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    return () => {
      lifetime.abort();
      loadControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    projectRef.current = projectId;
    loadControllerRef.current?.abort();
  }, [projectId]);

  const refresh = useCallback(async (): Promise<void> => {
    const target = projectRef.current;
    loadControllerRef.current?.abort();
    if (target === null) return;
    const controller = new AbortController();
    loadControllerRef.current = controller;
    setLoading(true);
    setFailure(null);
    const fetchSnapshotOnce = async (): Promise<ProjectOrganizationSnapshot> => {
      const read = await client.getProjectOrganization(target, controller.signal);
      const organizationId = read.organization?.organizationId ?? null;
      const nextLedger =
        organizationId !== null
          ? await client.getNativeOrganizationLedger(organizationId, controller.signal)
          : null;
      return { projectId: target, read, ledger: nextLedger };
    };
    const isAborted = (): boolean => controller.signal.aborted;
    try {
      let nextSnapshot: ProjectOrganizationSnapshot;
      try {
        nextSnapshot = await fetchSnapshotOnce();
      } catch (firstError: unknown) {
        if (isAborted() || !isTransientOrganizationLoadError(firstError)) {
          throw firstError;
        }
        await waitAbortableDelay(300, controller.signal);
        if (isAborted()) return;
        nextSnapshot = await fetchSnapshotOnce();
      }
      if (isAborted()) return;
      setSnapshot(nextSnapshot);
    } catch (cause: unknown) {
      if (!controller.signal.aborted) setFailure({ projectId: target, cause });
    } finally {
      if (loadControllerRef.current === controller) {
        loadControllerRef.current = null;
        setLoading(false);
      }
    }
  }, [client]);

  const requireOrganization = (): string => {
    const organizationId = current?.read.organization?.organizationId;
    if (organizationId === undefined) throw new Error('This project has no organization.');
    return organizationId;
  };

  const afterTeamMutation = async (mutation: Promise<unknown>): Promise<void> => {
    try {
      await mutation;
    } catch (error: unknown) {
      if (nativeOrganizationFailureCode(error) === 'STALE_TEAM_REVISION') await refresh();
      throw error;
    }
    await refresh();
  };

  const signal = (): AbortSignal | undefined => lifetimeRef.current?.signal;

  /** A newer leadership returned by a mission or governance command: shown at once, then the ledger is reloaded. */
  const applyTeamLeadership = (teamId: string, leadership: NativeTeamLeadership): void => {
    const shown = ledger?.teams.find((entry) => entry.team.teamId === teamId)?.leadership;
    if (shown === undefined || shown.revision >= leadership.revision) return;
    setSnapshot((previous) =>
      previous === null || previous.ledger === null
        ? previous
        : { ...previous, ledger: withTeamLeadership(previous.ledger, teamId, leadership) },
    );
    void refresh();
  };

  return {
    projectOrganization: current?.read ?? null,
    ledger,
    loading,
    failure: failure !== null && failure.projectId === projectId ? failure : null,
    refresh,
    createOrganization: async (input) => {
      if (projectId === null) throw new Error('No project is selected.');
      try {
        const created = await commands.createOrganization(projectId, input, signal());
        onCreated();
        await refresh();
        return created.organization;
      } finally {
        onMutationSettled?.();
      }
    },
    createTeam: async (input) => {
      await afterTeamMutation(commands.createTeam(requireOrganization(), input, signal()));
    },
    addMember: async (teamId, input) => {
      await afterTeamMutation(commands.addMember(requireOrganization(), teamId, input, signal()));
    },
    removeMember: async (teamId, input) => {
      await afterTeamMutation(commands.removeMember(requireOrganization(), teamId, input, signal()));
    },
    retireTeam: async (teamId, expectedTeamRevision) => {
      const input = { expectedTeamRevision };
      await afterTeamMutation(commands.retireTeam(requireOrganization(), teamId, input, signal()));
    },
    deleteTeam: async (teamId, expectedTeamRevision) => {
      const input = { expectedTeamRevision };
      await afterTeamMutation(commands.deleteTeam(requireOrganization(), teamId, input, signal()));
    },
    missions: { reader: client, commands: missionCommands, applyTeamLeadership },
    governance: { reader: client, commands: governanceCommands, applyTeamLeadership, onMutationSettled },
  };
}
