import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  parseActivityId,
  parseGoalId,
  parseRequestId,
  parseWorkspaceId,
} from '../../../../shared/ids';
import { WireDecodeError } from '../../../../shared/decode';
import { synthesizeRegisteredForgeScope } from '../../../api/dagRunScopeRecovery';
import { decodeOrganizationCollabCandidateScopeCapsule } from '../../../api/organizationCollabDecoders';
import type {
  OrganizationCollabCandidateIntent,
  OrganizationCollabCandidateScopeCapsule,
} from '../../../api/organizationCollabTypes';
import type { NativeOrganizationLedger, NativeOrganizationTeam } from '../../../api/nativeOrganizationTypes';
import type {
  ForgeActivityProjection,
  ForgeDagCurrentFoundResult,
  ForgeDagNode,
  ForgeGoal,
  ForgeWorkspaceEntry,
  ForgeDashboardScope,
} from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import { TW_BTN_SECONDARY, TW_FOCUS_RING } from '../../../styles/twTokens';
import { isRetiredTeam } from '../organizationLedgerUi';
import {
  CandidateIntentEditor,
  CandidateIntentSummaryList,
  type CandidateMemberOption,
  type ForgeCandidateContext,
  type VerifiedWriterLease,
} from './OrganizationCollabCandidateIntentViews';
import {
  isCandidateWriterLeaseReadback,
  type OrganizationCollabCandidateIntentClient,
} from './organizationCollabCandidateIntentClient';

type CandidateCapsuleParseResult =
  | { readonly kind: 'empty' }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'missing-agent-context' }
  | { readonly kind: 'valid'; readonly value: OrganizationCollabCandidateScopeCapsule };

interface OrganizationCollabCandidateIntentBuilderProps {
  readonly client: OrganizationCollabCandidateIntentClient;
  readonly workspaceId: string;
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly selectionMode: 'CEO_AUTONOMOUS' | 'EXPLICIT_TEAMS';
  readonly selectedTeamIds: readonly string[];
  readonly candidateIntents: readonly OrganizationCollabCandidateIntent[];
  readonly busy: boolean;
  readonly onAdd: (candidate: OrganizationCollabCandidateIntent) => void;
  readonly onRemove: (teamId: string) => void;
}

async function loadForgeCandidateContext(
  client: OrganizationCollabCandidateIntentClient,
  workspaceId: string,
  signal: AbortSignal,
): Promise<ForgeCandidateContext> {
  const parsedWorkspaceId = parseWorkspaceId(workspaceId);
  const scopes = await client.listWorkspaceScopes(signal);
  const activeScopes = scopes.filter(
    (scope) => scope.workspaceId === parsedWorkspaceId && scope.active,
  );
  const [registeredScope] = activeScopes;
  if (activeScopes.length !== 1 || registeredScope === undefined) {
    throw new Error('active_workspace_scope_unavailable');
  }
  const forgeScope = synthesizeRegisteredForgeScope(
    registeredScope,
    [],
    new Map<string, readonly ForgeWorkspaceEntry[]>(),
  );
  if (forgeScope === null) throw new Error('active_workspace_scope_unavailable');
  const dashboardScope: ForgeDashboardScope = {
    workspaceId: registeredScope.workspaceId,
    locationId: registeredScope.locationId,
    locationRevision: registeredScope.locationRevision,
    workspaceRevision: registeredScope.workspaceRevision,
    locator: registeredScope.locator,
  };
  const activityResult = await client.listForgeActivities(
    {
      locator: dashboardScope.locator,
      workspace_id: dashboardScope.workspaceId,
      workspace_revision: dashboardScope.workspaceRevision,
      limit: 50,
    },
    signal,
  );
  const activities = activityResult.activities.filter(
    (activity) =>
      activity.state === 'open' && (activity.liveness === 'available' || activity.liveness === 'live'),
  );
  return { forgeScope, dashboardScope, activities };
}

function useForgeCandidateContext(
  client: OrganizationCollabCandidateIntentClient,
  workspaceId: string,
  enabled: boolean,
  retryCount: number,
): { readonly context: ForgeCandidateContext | null; readonly state: 'idle' | 'loading' | 'error' } {
  const requestKey = `${workspaceId}:${String(retryCount)}`;
  const [resolved, setResolved] = useState<{
    readonly key: string;
    readonly context: ForgeCandidateContext | null;
    readonly error: boolean;
  } | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    let active = true;
    void loadForgeCandidateContext(client, workspaceId, controller.signal)
      .then((loaded) => {
        if (!active) return;
        setResolved({ key: requestKey, context: loaded, error: false });
      })
      .catch(() => {
        if (active && !controller.signal.aborted) {
          setResolved({ key: requestKey, context: null, error: true });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [client, enabled, requestKey, workspaceId]);
  const current = enabled && resolved?.key === requestKey ? resolved : null;
  return {
    context: current?.context ?? null,
    state: !enabled ? 'idle' : current === null ? 'loading' : current.error ? 'error' : 'idle',
  };
}

function useForgeCandidateGoals(
  client: OrganizationCollabCandidateIntentClient,
  context: ForgeCandidateContext | null,
  activityId: string,
): { readonly goals: readonly ForgeGoal[]; readonly loading: boolean } {
  const [resolved, setResolved] = useState<{
    readonly key: string;
    readonly goals: readonly ForgeGoal[];
  } | null>(null);
  const parsedActivityId = useMemo(() => {
    if (activityId.length === 0) return null;
    try {
      return parseActivityId(activityId);
    } catch {
      return null;
    }
  }, [activityId]);
  const requestKey =
    context === null || parsedActivityId === null
      ? null
      : `${context.dashboardScope.workspaceId}:${String(context.dashboardScope.workspaceRevision)}:${activityId}`;
  useEffect(() => {
    if (context === null || parsedActivityId === null || requestKey === null) return undefined;
    const controller = new AbortController();
    let active = true;
    void client
      .listForgeGoals(
        { scope: context.dashboardScope, sessionId: null, activityId: parsedActivityId, limit: 50 },
        controller.signal,
      )
      .then((result) => {
        if (active) setResolved({ key: requestKey, goals: result.goals });
      })
      .catch(() => {
        if (active && !controller.signal.aborted) setResolved({ key: requestKey, goals: [] });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [client, context, parsedActivityId, requestKey]);
  const ready = requestKey !== null && resolved?.key === requestKey;
  return { goals: ready ? resolved.goals : [], loading: requestKey !== null && !ready };
}

function useForgeCandidateDag(
  client: OrganizationCollabCandidateIntentClient,
  context: ForgeCandidateContext | null,
  goalId: string,
): { readonly dag: ForgeDagCurrentFoundResult | null; readonly loading: boolean } {
  const [resolved, setResolved] = useState<{
    readonly key: string;
    readonly dag: ForgeDagCurrentFoundResult | null;
  } | null>(null);
  const parsedGoalId = useMemo(() => {
    if (goalId.length === 0) return null;
    try {
      return parseGoalId(goalId);
    } catch {
      return null;
    }
  }, [goalId]);
  const requestKey =
    context === null || parsedGoalId === null
      ? null
      : `${context.forgeScope.workspace_id}:${String(context.forgeScope.workspace_revision)}:${goalId}`;
  useEffect(() => {
    if (context === null || parsedGoalId === null || requestKey === null) return undefined;
    const controller = new AbortController();
    let active = true;
    void client
      .readCurrentDag(context.forgeScope, parsedGoalId, controller.signal)
      .then((result) => {
        if (active) setResolved({ key: requestKey, dag: result.found ? result : null });
      })
      .catch(() => {
        if (active && !controller.signal.aborted) setResolved({ key: requestKey, dag: null });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [client, context, parsedGoalId, requestKey]);
  const ready = requestKey !== null && resolved?.key === requestKey;
  return { dag: ready ? resolved.dag : null, loading: requestKey !== null && !ready };
}

function useForgeCandidateLease(
  client: OrganizationCollabCandidateIntentClient,
  context: ForgeCandidateContext | null,
  activityId: string,
  profileId: string,
): {
  readonly lease: VerifiedWriterLease | null;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly reset: () => void;
  readonly verify: (writerLeaseId: string, revisionText: string) => Promise<void>;
} {
  const scopeKey =
    context === null
      ? ''
      : `${context.forgeScope.workspace_id}:${String(context.forgeScope.workspace_revision)}:${context.forgeScope.locator.location_id}:${String(context.forgeScope.locator.expected_revision)}:${context.forgeScope.locator.relative_root}`;
  const requestKey = `${scopeKey}:${activityId}:${profileId}`;
  const [resolved, setResolved] = useState<{
    readonly key: string;
    readonly lease: VerifiedWriterLease | null;
    readonly loading: boolean;
    readonly failed: boolean;
  } | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );
  useEffect(() => () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, [requestKey]);
  const current =
    resolved?.key === requestKey
      ? resolved
      : { key: requestKey, lease: null, loading: false, failed: false };
  const reset = (): void => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setResolved({ key: requestKey, lease: null, loading: false, failed: false });
  };
  const verify = async (writerLeaseId: string, revisionText: string): Promise<void> => {
    if (context === null || activityId.length === 0 || profileId.length === 0) return;
    const revision = Number(revisionText.trim());
    if (!Number.isSafeInteger(revision) || revision < 1) {
      setResolved({ key: requestKey, lease: null, loading: false, failed: true });
      return;
    }
    let parsedLeaseId: string;
    try {
      parsedLeaseId = parseRequestId(writerLeaseId.trim(), 'WriterLeaseId');
    } catch {
      setResolved({ key: requestKey, lease: null, loading: false, failed: true });
      return;
    }
    reset();
    const controller = new AbortController();
    controllerRef.current = controller;
    setResolved({ key: requestKey, lease: null, loading: true, failed: false });
    try {
      const result = await client.readForgeWriterLease(
        { scope: context.forgeScope, writerLeaseId: parsedLeaseId, expectedRevision: revision },
        controller.signal,
      );
      if (
        !isCandidateWriterLeaseReadback(result, {
          scope: context.forgeScope,
          activityId,
          writerLeaseId: parsedLeaseId,
          revision,
        })
      ) {
        setResolved({ key: requestKey, lease: null, loading: false, failed: true });
        return;
      }
      setResolved({
        key: requestKey,
        lease: { writerLeaseId: result.writer_lease_id, revision: result.revision, agentId: result.agent_id },
        loading: false,
        failed: false,
      });
    } catch {
      if (!controller.signal.aborted) {
        setResolved({ key: requestKey, lease: null, loading: false, failed: true });
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setResolved((previous) =>
          previous?.key === requestKey ? { ...previous, loading: false } : previous,
        );
      }
    }
  };
  return { lease: current.lease, loading: current.loading, failed: current.failed, reset, verify };
}

function candidateMemberOptions(
  team: NativeOrganizationTeam | undefined,
  profiles: readonly AgentProfileView[],
  orchestratorProfileId: string,
): readonly CandidateMemberOption[] {
  return (team?.members ?? []).flatMap((member) => {
    if (
      member.profileId === null ||
      member.profileId === team?.leadership.leaderProfileId ||
      member.profileId === orchestratorProfileId
    ) {
      return [];
    }
    const profile = profiles.find((candidate) => candidate.profileId === member.profileId);
    return profile === undefined ? [] : [{ profile, label: member.displayName ?? profile.displayName }];
  });
}

function selectedProfileForTeam(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
  teamId: string,
  profileId: string,
  orchestratorProfileId: string,
): AgentProfileView | null {
  const team = ledger.teams.find((entry) => entry.team.teamId === teamId);
  if (team === undefined || isRetiredTeam(team)) return null;
  const isCandidateWriter =
    profileId !== team.leadership.leaderProfileId && profileId !== orchestratorProfileId;
  const isJoined = isCandidateWriter && team.members.some((member) => member.profileId === profileId);
  return isJoined ? profiles.find((profile) => profile.profileId === profileId) ?? null : null;
}

function buildCandidateIntent(params: {
  readonly team: NativeOrganizationTeam | undefined;
  readonly profile: AgentProfileView | null;
  readonly activity: ForgeActivityProjection | undefined;
  readonly goal: ForgeGoal | undefined;
  readonly dag: ForgeDagCurrentFoundResult | null;
  readonly node: ForgeDagNode | undefined;
  readonly lease: VerifiedWriterLease | null;
  readonly capsule: OrganizationCollabCandidateScopeCapsule | null;
}): OrganizationCollabCandidateIntent | null {
  const { team, profile, activity, goal, dag, node, lease, capsule } = params;
  if (
    team === undefined ||
    profile === null ||
    activity === undefined ||
    goal === undefined ||
    dag === null ||
    dag.base_goal_revision !== goal.revision ||
    node === undefined ||
    lease === null ||
    capsule === null ||
    capsule.agentId !== lease.agentId
  ) {
    return null;
  }
  return {
    teamId: team.team.teamId,
    memberProfileId: profile.profileId,
    activityId: activity.activity_id,
    goalId: goal.goalId,
    expectedGoalRevision: goal.revision,
    dagRevision: dag.dag_revision,
    nodeId: node.node_id,
    expectedNodeRevision: node.revision,
    writerLeaseId: lease.writerLeaseId,
    expectedWriterLeaseRevision: lease.revision,
    expectedAgentRevision: capsule.expectedAgentRevision,
    scopedSource: capsule.scopedSource,
    allowedPaths: capsule.allowedPaths,
  };
}

export function OrganizationCollabCandidateIntentBuilder({
  client,
  workspaceId,
  ledger,
  profiles,
  selectionMode,
  selectedTeamIds,
  candidateIntents,
  busy,
  onAdd,
  onRemove,
}: OrganizationCollabCandidateIntentBuilderProps): ReactElement {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [selectedActivityId, setSelectedActivityId] = useState('');
  const [selectedGoalId, setSelectedGoalId] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState('');
  const [leaseId, setLeaseId] = useState('');
  const [leaseRevision, setLeaseRevision] = useState('');
  const [capsuleText, setCapsuleText] = useState('');
  const { context, state: contextState } = useForgeCandidateContext(client, workspaceId, expanded, retryCount);
  const activities = context?.activities ?? [];
  const selectedActivity = activities.find((activity) => activity.activity_id === selectedActivityId);
  const { goals, loading: goalsLoading } = useForgeCandidateGoals(client, context, selectedActivityId);
  const selectedGoal = goals.find((goal) => goal.goalId === selectedGoalId);
  const { dag, loading: dagLoading } = useForgeCandidateDag(client, context, selectedGoalId);
  const activeNodes =
    dag !== null && selectedGoal !== undefined && dag.base_goal_revision === selectedGoal.revision
      ? dag.nodes.filter((node) => node.lifecycle === 'active')
      : [];
  const selectedNode = activeNodes.find((node) => node.node_id === selectedNodeId);
  const selectedTeams = useMemo(
    () =>
      ledger.teams.filter(
        (entry) =>
          !isRetiredTeam(entry) &&
          entry.members.length > 0 &&
          selectedTeamIds.includes(entry.team.teamId) &&
          !candidateIntents.some((candidate) => candidate.teamId === entry.team.teamId),
      ),
    [candidateIntents, ledger.teams, selectedTeamIds],
  );
  const selectedTeam = selectedTeams.find((entry) => entry.team.teamId === selectedTeamId);
  const orchestratorProfileId = ledger.organization.orchestrator.profileId;
  const memberOptions = candidateMemberOptions(selectedTeam, profiles, orchestratorProfileId);
  const selectedProfile = selectedProfileForTeam(
    ledger,
    profiles,
    selectedTeamId,
    selectedProfileId,
    orchestratorProfileId,
  );
  const lease = useForgeCandidateLease(
    client,
    context,
    selectedActivityId,
    selectedProfileId,
  );
  const parsedCapsule = useMemo<CandidateCapsuleParseResult>(() => {
    if (capsuleText.trim().length === 0) return { kind: 'empty' };
    try {
      return { kind: 'valid', value: decodeOrganizationCollabCandidateScopeCapsule(capsuleText) };
    } catch (error: unknown) {
      if (
        error instanceof WireDecodeError &&
        error.path === 'organization.collab.candidateScope.agentContext'
      ) {
        return { kind: 'missing-agent-context' };
      }
      return { kind: 'invalid' };
    }
  }, [capsuleText]);
  const capsule = parsedCapsule.kind === 'valid' ? parsedCapsule.value : null;
  const capsuleError = parsedCapsule.kind === 'invalid';
  const capsuleMissingAgentContext = parsedCapsule.kind === 'missing-agent-context';
  const capsuleLeaseMismatch =
    capsule !== null && lease.lease !== null && capsule.agentId !== lease.lease.agentId;
  const hasExactTeamSelection = selectionMode === 'EXPLICIT_TEAMS' && selectedTeamIds.length > 0;
  const candidateDraft = buildCandidateIntent({
    team: selectedTeam,
    profile: selectedProfile,
    activity: selectedActivity,
    goal: selectedGoal,
    dag,
    node: selectedNode,
    lease: lease.lease,
    capsule,
  });
  const resetTarget = (): void => {
    setSelectedGoalId('');
    setSelectedNodeId('');
  };
  const handleAdd = (): void => {
    if (candidateDraft === null || !hasExactTeamSelection) return;
    onAdd(candidateDraft);
    setSelectedTeamId('');
    setSelectedProfileId('');
    setSelectedActivityId('');
    setSelectedGoalId('');
    setSelectedNodeId('');
    setLeaseId('');
    setLeaseRevision('');
    setCapsuleText('');
  };
  const teamConflict = candidateIntents.some((candidate) => !selectedTeamIds.includes(candidate.teamId));
  const delegationConflict = candidateIntents.length > 0 && selectionMode !== 'EXPLICIT_TEAMS';

  return (
    <section className="space-y-3 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5">
      <button
        type="button"
        aria-expanded={expanded}
        data-testid="org-collab-candidate-toggle"
        disabled={busy}
        onClick={() => setExpanded((value) => !value)}
        className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING}`}
      >
        {t(expanded ? 'organization.collab.candidateHide' : 'organization.collab.candidateShow', {
          count: candidateIntents.length,
        })}
      </button>
      <CandidateIntentSummaryList
        candidates={candidateIntents}
        ledger={ledger}
        profiles={profiles}
        busy={busy}
        onRemove={onRemove}
      />
      {teamConflict ? (
        <p role="alert" className="text-xs text-[var(--warning)]">
          {t('organization.collab.candidateSelectedTeamChanged')}
        </p>
      ) : null}
      {delegationConflict ? (
        <p role="alert" className="text-xs text-[var(--warning)]">
          {t('organization.collab.candidateDisableFullDelegation')}
        </p>
      ) : null}
      {expanded ? (
        <CandidateIntentEditor
          selectedTeams={selectedTeams}
          memberOptions={memberOptions}
          context={context}
          contextState={contextState}
          activities={activities}
          goals={goals}
          dag={dag}
          activeNodes={activeNodes}
          selectedTeamId={selectedTeamId}
          selectedProfileId={selectedProfileId}
          selectedActivityId={selectedActivityId}
          selectedGoalId={selectedGoalId}
          selectedNodeId={selectedNodeId}
          goalsLoading={goalsLoading}
          dagLoading={dagLoading}
          leaseId={leaseId}
          leaseRevision={leaseRevision}
          lease={lease.lease}
          leaseLoading={lease.loading}
          leaseFailed={lease.failed}
          capsuleText={capsuleText}
          capsule={capsule}
          capsuleError={capsuleError}
        capsuleMissingAgentContext={capsuleMissingAgentContext}
        capsuleLeaseMismatch={capsuleLeaseMismatch}
          canVerifyLease={context !== null && selectedActivity !== undefined && selectedProfile !== null}
          canAdd={candidateDraft !== null && hasExactTeamSelection}
          busy={busy}
          onRetryForge={() => setRetryCount((count) => count + 1)}
          onTeamChange={(value) => {
            setSelectedTeamId(value);
            setSelectedProfileId('');
            lease.reset();
          }}
          onProfileChange={(value) => {
            setSelectedProfileId(value);
            lease.reset();
          }}
          onActivityChange={(value) => {
            setSelectedActivityId(value);
            resetTarget();
            lease.reset();
          }}
          onGoalChange={(value) => {
            setSelectedGoalId(value);
            setSelectedNodeId('');
          }}
          onNodeChange={setSelectedNodeId}
          onLeaseIdChange={(value) => {
            setLeaseId(value);
            lease.reset();
          }}
          onLeaseRevisionChange={(value) => {
            setLeaseRevision(value);
            lease.reset();
          }}
          onVerifyLease={() => void lease.verify(leaseId, leaseRevision)}
          onCapsuleChange={setCapsuleText}
          onAdd={handleAdd}
        />
      ) : null}
    </section>
  );
}
