import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GatewayClient } from '../../api/gatewayClient';
import {
  NativeOrganizationCommands,
  type CreateOrganizationInput,
  type CreateTeamInput,
} from '../../api/nativeOrganizationCommands';
import type {
  NativeOrganization,
  NativeOrganizationLedger,
  NativeTeamLeadership,
} from '../../api/nativeOrganizationTypes';
import { OrganizationMissionCommands } from '../../api/organizationMissionCommands';
import { OrganizationGovernanceCommands } from '../../api/organizationGovernanceCommands';
import { nativeOrganizationFailureCode } from '../../api/nativeOrganizationWire';
import {
  loadPersistedOrganizationId,
  savePersistedOrganizationId,
} from '../../api/organizationSelectionStorage';
import type { OrganizationMissionAccess } from './missions/useTeamMissions';
import type { OrganizationGovernanceAccess } from './governance/useTeamGovernance';

export interface OrganizationLoadFailure {
  readonly cause: unknown;
}

export interface NativeOrganizationsController {
  readonly organizations: readonly NativeOrganization[] | null;
  readonly selectedOrganizationId: string | null;
  readonly ledger: NativeOrganizationLedger | null;
  readonly loading: boolean;
  readonly failure: OrganizationLoadFailure | null;
  readonly refresh: () => Promise<void>;
  readonly selectOrganization: (organizationId: string) => void;
  readonly createOrganization: (input: CreateOrganizationInput) => Promise<NativeOrganization>;
  readonly createTeam: (input: CreateTeamInput) => Promise<void>;
  readonly addMember: (
    teamId: string,
    input: { readonly expectedTeamRevision: number; readonly profileId: string; readonly role: string | null },
  ) => Promise<void>;
  readonly removeMember: (
    teamId: string,
    input: { readonly expectedTeamRevision: number; readonly participationId: string },
  ) => Promise<void>;
  readonly retireTeam: (teamId: string, expectedTeamRevision: number) => Promise<void>;
  readonly missions: OrganizationMissionAccess;
  readonly governance: OrganizationGovernanceAccess;
}

type NativeOrganizationClient = Pick<
  GatewayClient,
  | 'listNativeOrganizations'
  | 'getNativeOrganizationLedger'
  | 'createNativeOrganization'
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

function resolveSelection(
  organizations: readonly NativeOrganization[],
  preferredId: string | null,
): string | null {
  if (preferredId !== null && organizations.some((org) => org.organizationId === preferredId)) {
    return preferredId;
  }
  const firstActive = organizations.find((org) => org.state === 'ACTIVE') ?? organizations[0];
  return firstActive?.organizationId ?? null;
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
 * Owner of native Organization state for the renderer. Native organizations emit no realtime events in
 * slice 1: data loads on demand (entering the screen, manual refresh) and after each successful mutation.
 * The selection is persisted and never follows the sidebar project.
 */
export function useNativeOrganizations(client: NativeOrganizationClient): NativeOrganizationsController {
  const [organizations, setOrganizations] = useState<readonly NativeOrganization[] | null>(null);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState<string | null>(
    loadPersistedOrganizationId,
  );
  const [ledger, setLedger] = useState<NativeOrganizationLedger | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<OrganizationLoadFailure | null>(null);
  const selectedRef = useRef(selectedOrganizationId);
  const loadControllerRef = useRef<AbortController | null>(null);
  const lifetimeRef = useRef<AbortController | null>(null);
  const commands = useMemo(() => new NativeOrganizationCommands(client), [client]);
  const missionCommands = useMemo(() => new OrganizationMissionCommands(client), [client]);
  const governanceCommands = useMemo(() => new OrganizationGovernanceCommands(client), [client]);

  useEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    return () => {
      lifetime.abort();
      loadControllerRef.current?.abort();
    };
  }, []);

  const load = useCallback(
    async (preferredId: string | null): Promise<void> => {
      loadControllerRef.current?.abort();
      const controller = new AbortController();
      loadControllerRef.current = controller;
      setLoading(true);
      setFailure(null);
      try {
        const list = await client.listNativeOrganizations(controller.signal);
        const nextId = resolveSelection(list.organizations, preferredId);
        const nextLedger =
          nextId !== null ? await client.getNativeOrganizationLedger(nextId, controller.signal) : null;
        if (controller.signal.aborted) return;
        selectedRef.current = nextId;
        savePersistedOrganizationId(nextId);
        setOrganizations(list.organizations);
        setSelectedOrganizationId(nextId);
        setLedger(nextLedger);
      } catch (cause: unknown) {
        if (!controller.signal.aborted) setFailure({ cause });
      } finally {
        if (loadControllerRef.current === controller) {
          loadControllerRef.current = null;
          setLoading(false);
        }
      }
    },
    [client],
  );

  const refresh = useCallback((): Promise<void> => load(selectedRef.current), [load]);

  const selectOrganization = useCallback(
    (organizationId: string): void => {
      if (organizationId === selectedRef.current) return;
      selectedRef.current = organizationId;
      setSelectedOrganizationId(organizationId);
      setLedger(null);
      void load(organizationId);
    },
    [load],
  );

  const requireSelected = (): string => {
    const organizationId = selectedRef.current;
    if (organizationId === null) throw new Error('No organization is selected.');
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
    const current = ledger?.teams.find((entry) => entry.team.teamId === teamId)?.leadership;
    if (current === undefined || current.revision >= leadership.revision) return;
    setLedger((previous) => (previous === null ? null : withTeamLeadership(previous, teamId, leadership)));
    void refresh();
  };

  return {
    organizations,
    selectedOrganizationId,
    ledger,
    loading,
    failure,
    refresh,
    selectOrganization,
    createOrganization: async (input) => {
      const created = await commands.createOrganization(input, signal());
      await load(created.organization.organizationId);
      return created.organization;
    },
    createTeam: async (input) => {
      await afterTeamMutation(commands.createTeam(requireSelected(), input, signal()));
    },
    addMember: async (teamId, input) => {
      await afterTeamMutation(commands.addMember(requireSelected(), teamId, input, signal()));
    },
    removeMember: async (teamId, input) => {
      await afterTeamMutation(commands.removeMember(requireSelected(), teamId, input, signal()));
    },
    retireTeam: async (teamId, expectedTeamRevision) => {
      const input = { expectedTeamRevision };
      await afterTeamMutation(commands.retireTeam(requireSelected(), teamId, input, signal()));
    },
    missions: { reader: client, commands: missionCommands, applyTeamLeadership },
    governance: { reader: client, commands: governanceCommands, applyTeamLeadership },
  };
}
