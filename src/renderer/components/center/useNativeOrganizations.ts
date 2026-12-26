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
  WorkspaceOrganizationEntry,
} from '../../api/nativeOrganizationTypes';
import { OrganizationMissionCommands } from '../../api/organizationMissionCommands';
import { OrganizationGovernanceCommands } from '../../api/organizationGovernanceCommands';
import { nativeOrganizationFailureCode } from '../../api/nativeOrganizationWire';
import { defaultCeoRoomStore } from '../../stores/ceoRoomStore';
import type { OrganizationMissionAccess } from './missions/useTeamMissions';
import type { OrganizationGovernanceAccess } from './governance/useTeamGovernance';
import { clearOrganizationLiveActivityCaches } from './organization/useOrganizationLiveActivity';

export interface OrganizationLoadFailure {
  readonly cause: unknown;
}

export interface NativeOrganizationsController {
  /** The selected project's active organization read; null until it loads (or with no project). */
  readonly projectOrganization: ProjectOrganization | null;
  /** All ACTIVE organizations in the selected project, ordered newest first. */
  readonly organizations: readonly WorkspaceOrganizationEntry[];
  readonly selectedOrganizationId: string | null;
  readonly creatingNew: boolean;
  readonly ledger: NativeOrganizationLedger | null;
  readonly loading: boolean;
  readonly failure: OrganizationLoadFailure | null;
  readonly refresh: () => Promise<void>;
  readonly selectOrganization: (organizationId: string) => void;
  readonly startCreatingOrganization: () => void;
  readonly cancelCreatingOrganization: () => void;
  readonly createOrganization: (input: CreateOrganizationInput) => Promise<NativeOrganization>;
  readonly deleteOrganization: (organizationId: string) => Promise<void>;
  readonly handleOrganizationsRemoved: (organizationIds: readonly string[]) => void;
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
  | 'fetchProjectOrganizations'
  | 'deleteOrganization'
>;

/** What was read for one project; dropped as soon as another project is selected. */
interface ProjectOrganizationSnapshot {
  readonly projectId: string;
  readonly workspaceId: string;
  readonly organizations: readonly WorkspaceOrganizationEntry[];
  readonly selectedOrganizationId: string | null;
  readonly read: ProjectOrganization;
  readonly ledger: NativeOrganizationLedger | null;
}

function buildProjectOrganizationRead(
  projectId: string,
  workspaceId: string,
  selectedEntry: WorkspaceOrganizationEntry | undefined,
): ProjectOrganization {
  return {
    projectId,
    workspaceId,
    organization: selectedEntry?.organization ?? null,
    activity: selectedEntry?.activity ?? null,
  };
}

async function fetchOrganizationsListWithFallback(
  client: NativeOrganizationClient,
  projectId: string,
  signal: AbortSignal,
): Promise<{
  readonly workspaceId: string;
  readonly organizations: readonly WorkspaceOrganizationEntry[];
}> {
  try {
    const response = await client.fetchProjectOrganizations(projectId, signal);
    return { workspaceId: response.workspaceId, organizations: response.organizations };
  } catch (error: unknown) {
    if (
      signal.aborted ||
      !(error instanceof GatewayHttpError && (error.status === 404 || error.status === 405))
    ) {
      throw error;
    }
  }
  const single = await client.getProjectOrganization(projectId, signal);
  const organizations: readonly WorkspaceOrganizationEntry[] =
    single.organization !== null && single.activity !== null
      ? [
          {
            organization: single.organization,
            activity: single.activity,
            latestWorkTitle: single.organization.displayName,
            hasActiveWork: Object.values(single.activity).some((count) => count > 0),
            activeTeamCount: 0,
            totalMemberCount: 0,
          },
        ]
      : [];
  return { workspaceId: single.workspaceId, organizations };
}

function pickSelectedOrganizationEntry(
  organizations: readonly WorkspaceOrganizationEntry[],
  preferredOrganizationId: string | null,
): WorkspaceOrganizationEntry | undefined {
  if (preferredOrganizationId !== null) {
    const exact = organizations.find(
      (entry) => entry.organization.organizationId === preferredOrganizationId,
    );
    if (exact !== undefined) return exact;
  }
  return organizations[0];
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

async function fetchProjectOrganizationSnapshotOnce(
  client: NativeOrganizationClient,
  projectId: string,
  preferredOrganizationId: string | null,
  signal: AbortSignal,
): Promise<ProjectOrganizationSnapshot> {
  const { workspaceId, organizations } = await fetchOrganizationsListWithFallback(client, projectId, signal);
  const chosen = pickSelectedOrganizationEntry(organizations, preferredOrganizationId);
  const selectedOrganizationId = chosen?.organization.organizationId ?? null;
  const ledger =
    selectedOrganizationId !== null
      ? await client.getNativeOrganizationLedger(selectedOrganizationId, signal)
      : null;
  return {
    projectId,
    workspaceId,
    organizations,
    selectedOrganizationId,
    read: buildProjectOrganizationRead(projectId, workspaceId, chosen),
    ledger,
  };
}

async function fetchProjectOrganizationSnapshotWithRetry(
  client: NativeOrganizationClient,
  projectId: string,
  preferredOrganizationId: string | null,
  signal: AbortSignal,
): Promise<ProjectOrganizationSnapshot | null> {
  const isAborted = (): boolean => signal.aborted;
  try {
    return await fetchProjectOrganizationSnapshotOnce(client, projectId, preferredOrganizationId, signal);
  } catch (firstError: unknown) {
    if (isAborted() || !isTransientOrganizationLoadError(firstError)) {
      throw firstError;
    }
    await waitAbortableDelay(300, signal);
    if (isAborted()) return null;
    return await fetchProjectOrganizationSnapshotOnce(client, projectId, preferredOrganizationId, signal);
  }
}

function applySelectedOrganizationToSnapshot(
  prev: ProjectOrganizationSnapshot | null,
  projectId: string | null,
  organizationId: string,
): ProjectOrganizationSnapshot | null {
  if (prev === null || prev.projectId !== projectId) return prev;
  const matched = prev.organizations.find(
    (entry) => entry.organization.organizationId === organizationId,
  );
  if (matched === undefined) return prev;
  return {
    ...prev,
    selectedOrganizationId: organizationId,
    read: buildProjectOrganizationRead(prev.projectId, prev.workspaceId, matched),
  };
}

function evictOrganizationsFromSnapshot(
  prev: ProjectOrganizationSnapshot | null,
  removedSet: ReadonlySet<string>,
): {
  readonly nextSnapshot: ProjectOrganizationSnapshot | null;
  readonly nextSelectedId: string | null;
} {
  if (prev === null) return { nextSnapshot: null, nextSelectedId: null };
  const surviving = prev.organizations.filter(
    (entry) => !removedSet.has(entry.organization.organizationId),
  );
  const chosen = pickSelectedOrganizationEntry(surviving, prev.selectedOrganizationId);
  const nextSelectedId = chosen?.organization.organizationId ?? null;
  const nextLedger =
    prev.ledger !== null && nextSelectedId === prev.ledger.organization.organizationId
      ? prev.ledger
      : null;
  return {
    nextSnapshot: {
      ...prev,
      organizations: surviving,
      selectedOrganizationId: nextSelectedId,
      read: buildProjectOrganizationRead(prev.projectId, prev.workspaceId, chosen),
      ledger: nextLedger,
    },
    nextSelectedId,
  };
}

function useOrganizationControllerActions(params: {
  readonly client: NativeOrganizationClient;
  readonly commands: NativeOrganizationCommands;
  readonly projectId: string | null;
  readonly current: ProjectOrganizationSnapshot | null;
  readonly ledger: NativeOrganizationLedger | null;
  readonly onCreated: () => void;
  readonly onMutationSettled: (() => void) | undefined;
  readonly loadForProject: (preferredOrganizationId?: string | null) => Promise<void>;
  readonly refresh: () => Promise<void>;
  readonly setCreatingNew: (active: boolean) => void;
  readonly evictOrganizationsLocally: (organizationIds: readonly string[]) => string | null;
  readonly applyLeadershipPatch: (teamId: string, leadership: NativeTeamLeadership) => void;
}): Pick<
  NativeOrganizationsController,
  | 'createOrganization'
  | 'deleteOrganization'
  | 'createTeam'
  | 'addMember'
  | 'removeMember'
  | 'retireTeam'
  | 'deleteTeam'
> & {
  readonly applyTeamLeadership: (teamId: string, leadership: NativeTeamLeadership) => void;
} {
  const {
    client,
    commands,
    projectId,
    current,
    ledger,
    onCreated,
    onMutationSettled,
    loadForProject,
    refresh,
    setCreatingNew,
    evictOrganizationsLocally,
    applyLeadershipPatch,
  } = params;
  const lifetimeRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    return () => {
      lifetime.abort();
    };
  }, []);

  const signal = (): AbortSignal | undefined => lifetimeRef.current?.signal;

  const requireOrganization = (): string => {
    const organizationId = current?.selectedOrganizationId ?? current?.read.organization?.organizationId;
    if (organizationId === undefined) {
      throw new Error('This project has no organization.');
    }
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

  const applyTeamLeadership = (teamId: string, leadership: NativeTeamLeadership): void => {
    const shown = ledger?.teams.find((entry) => entry.team.teamId === teamId)?.leadership;
    if (shown === undefined || shown.revision >= leadership.revision) return;
    applyLeadershipPatch(teamId, leadership);
    void refresh();
  };

  return {
    createOrganization: async (input) => {
      if (projectId === null) throw new Error('No project is selected.');
      try {
        const created = await commands.createOrganization(projectId, input, signal());
        setCreatingNew(false);
        onCreated();
        await loadForProject(created.organization.organizationId);
        return created.organization;
      } finally {
        onMutationSettled?.();
      }
    },
    deleteOrganization: async (organizationId) => {
      await client.deleteOrganization(organizationId, signal());
      const nextSelected = evictOrganizationsLocally([organizationId]);
      setCreatingNew(false);
      onMutationSettled?.();
      await loadForProject(nextSelected);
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
      await afterTeamMutation(commands.retireTeam(requireOrganization(), teamId, { expectedTeamRevision }, signal()));
    },
    deleteTeam: async (teamId, expectedTeamRevision) => {
      await afterTeamMutation(commands.deleteTeam(requireOrganization(), teamId, { expectedTeamRevision }, signal()));
    },
    applyTeamLeadership,
  };
}

/**
 * Owner of the selected project's Organization state. Native organizations emit no realtime events: data
 * loads on demand (entering a screen, project change, organization switch, manual refresh) and after each
 * successful mutation. Supports multiple ACTIVE organizations per project.
 */
export function useNativeOrganizations(
  client: NativeOrganizationClient,
  projectId: string | null,
  /** Called after an organization is created, so the owner re-reads the project list (its workspace may be adopted). */
  onCreated: () => void,
  onMutationSettled?: () => void,
): NativeOrganizationsController {
  const [snapshot, setSnapshot] = useState<ProjectOrganizationSnapshot | null>(null);
  const [creatingNewState, setCreatingNewState] = useState<{
    readonly projectId: string | null;
    readonly active: boolean;
  }>({ projectId, active: false });
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<(OrganizationLoadFailure & { readonly projectId: string }) | null>(null);
  const projectRef = useRef(projectId);
  const selectedOrgIdRef = useRef<string | null>(null);
  const loadControllerRef = useRef<AbortController | null>(null);
  const commands = useMemo(() => new NativeOrganizationCommands(client), [client]);
  const missionCommands = useMemo(() => new OrganizationMissionCommands(client), [client]);
  const governanceCommands = useMemo(() => new OrganizationGovernanceCommands(client), [client]);
  const current = snapshot !== null && snapshot.projectId === projectId ? snapshot : null;
  const ledger = current?.ledger ?? null;

  useEffect(() => () => { loadControllerRef.current?.abort(); }, []);

  useEffect(() => {
    projectRef.current = projectId;
    selectedOrgIdRef.current = null;
    loadControllerRef.current?.abort();
  }, [projectId]);

  const loadForProject = useCallback(
    async (preferredOrganizationId?: string | null): Promise<void> => {
      const target = projectRef.current;
      loadControllerRef.current?.abort();
      if (target === null) return;
      if (preferredOrganizationId !== undefined) {
        selectedOrgIdRef.current = preferredOrganizationId;
      }
      const controller = new AbortController();
      loadControllerRef.current = controller;
      setLoading(true);
      setFailure(null);
      const effectivePreferred =
        preferredOrganizationId !== undefined ? preferredOrganizationId : selectedOrgIdRef.current;
      try {
        const nextSnapshot = await fetchProjectOrganizationSnapshotWithRetry(
          client,
          target,
          effectivePreferred,
          controller.signal,
        );
        if (nextSnapshot === null || controller.signal.aborted) return;
        selectedOrgIdRef.current = nextSnapshot.selectedOrganizationId;
        setSnapshot(nextSnapshot);
      } catch (cause: unknown) {
        if (!controller.signal.aborted) setFailure({ projectId: target, cause });
      } finally {
        if (loadControllerRef.current === controller) {
          loadControllerRef.current = null;
          setLoading(false);
        }
      }
    },
    [client],
  );

  const refresh = useCallback((): Promise<void> => loadForProject(), [loadForProject]);
  const setCreatingNew = useCallback((active: boolean): void => {
    setCreatingNewState({ projectId: projectRef.current, active });
  }, []);

  const selectOrganization = useCallback(
    (organizationId: string): void => {
      setCreatingNew(false);
      selectedOrgIdRef.current = organizationId;
      setSnapshot((prev) => applySelectedOrganizationToSnapshot(prev, projectRef.current, organizationId));
      void loadForProject(organizationId);
    },
    [loadForProject, setCreatingNew],
  );

  const startCreatingOrganization = useCallback((): void => { setCreatingNew(true); }, [setCreatingNew]);
  const cancelCreatingOrganization = useCallback((): void => { setCreatingNew(false); }, [setCreatingNew]);

  const evictOrganizationsLocally = useCallback((organizationIds: readonly string[]): string | null => {
    const removedSet = new Set(organizationIds);
    for (const id of removedSet) defaultCeoRoomStore.evictOrganization(id);
    clearOrganizationLiveActivityCaches();
    let nextSelected: string | null = selectedOrgIdRef.current;
    setSnapshot((prev) => {
      const result = evictOrganizationsFromSnapshot(prev, removedSet);
      nextSelected = result.nextSelectedId;
      return result.nextSnapshot;
    });
    if (nextSelected !== null && removedSet.has(nextSelected)) nextSelected = null;
    selectedOrgIdRef.current = nextSelected;
    return nextSelected;
  }, []);

  const handleOrganizationsRemoved = useCallback(
    (organizationIds: readonly string[]): void => {
      if (organizationIds.length === 0) return;
      const nextSelected = evictOrganizationsLocally(organizationIds);
      onMutationSettled?.();
      void loadForProject(nextSelected);
    },
    [evictOrganizationsLocally, loadForProject, onMutationSettled],
  );

  const { applyTeamLeadership, ...actions } = useOrganizationControllerActions({
    client,
    commands,
    projectId,
    current,
    ledger,
    onCreated,
    onMutationSettled,
    loadForProject,
    refresh,
    setCreatingNew,
    evictOrganizationsLocally,
    applyLeadershipPatch: (teamId, leadership) => {
      setSnapshot((prev) =>
        prev === null || prev.ledger === null
          ? prev
          : { ...prev, ledger: withTeamLeadership(prev.ledger, teamId, leadership) },
      );
    },
  });

  return {
    projectOrganization: current?.read ?? null,
    organizations: current?.organizations ?? [],
    selectedOrganizationId: current?.selectedOrganizationId ?? null,
    creatingNew: creatingNewState.projectId === projectId && creatingNewState.active,
    ledger,
    loading,
    failure: failure !== null && failure.projectId === projectId ? failure : null,
    refresh,
    selectOrganization,
    startCreatingOrganization,
    cancelCreatingOrganization,
    handleOrganizationsRemoved,
    ...actions,
    missions: { reader: client, commands: missionCommands, applyTeamLeadership },
    governance: { reader: client, commands: governanceCommands, applyTeamLeadership, onMutationSettled },
  };
}
