import { useCallback, useEffect, useRef, useState } from 'react';
import type { GatewayClient } from '../../../api/gatewayClient';
import type { NativeTeamLeadership } from '../../../api/nativeOrganizationTypes';
import type {
  EvaluateDispositionInput,
  MissionTeamScope,
  OrganizationMissionCommands,
  PublishPlanInput,
  RecordEvidenceInput,
  RecordSubmissionInput,
  RecordVerdictInput,
  ReplanInput,
} from '../../../api/organizationMissionCommands';
import type {
  CandidateResponse,
  OrganizationMission,
  OrganizationMissionList,
  OrganizationMissionMutationResponse,
} from '../../../api/organizationMissionTypes';
import { isMissionDriftFailure } from '../../../api/organizationMissionWire';

export type OrganizationMissionReader = Pick<GatewayClient, 'listOrganizationMissions' | 'getOrganizationMission'>;

/** Mission capabilities owned for the app lifetime by the organization controller. */
export interface OrganizationMissionAccess {
  readonly reader: OrganizationMissionReader;
  readonly commands: OrganizationMissionCommands;
  /** Shows a leadership the server just returned in the Teams and Leadership views. */
  readonly applyTeamLeadership: (teamId: string, leadership: NativeTeamLeadership) => void;
}

export interface TeamMissionActions {
  readonly createMission: (purpose: string) => Promise<void>;
  readonly closeMission: () => Promise<void>;
  readonly publishPlan: (input: PublishPlanInput) => Promise<void>;
  readonly startPlan: (expectedPlanRevision: number) => Promise<void>;
  readonly recordSubmission: (input: RecordSubmissionInput) => Promise<void>;
  readonly recordVerdict: (input: RecordVerdictInput) => Promise<void>;
  readonly recordCandidateResponse: (participationId: string, response: CandidateResponse) => Promise<void>;
  readonly recordCandidateEvidence: (participationId: string, input: RecordEvidenceInput) => Promise<void>;
  readonly evaluate: (input: EvaluateDispositionInput) => Promise<void>;
  readonly replan: (input: ReplanInput) => Promise<void>;
}

export interface OrganizationMissionFocus {
  readonly organizationId: string;
  readonly teamId: string;
  readonly missionId: string;
  readonly nonce: number;
}

export interface TeamMissionFocus {
  readonly missionId: string;
  readonly nonce: number;
}

export interface TeamMissionsController {
  readonly overview: OrganizationMissionList | null;
  /** The mission on screen: the open one, or a closed one the operator chose to view. */
  readonly mission: OrganizationMission | null;
  readonly loading: boolean;
  readonly failure: { readonly cause: unknown } | null;
  /** True after a mutation failed because the mission had moved on and was reloaded. */
  readonly changed: boolean;
  readonly refresh: () => Promise<void>;
  readonly viewMission: (missionId: string | null) => void;
  readonly actions: TeamMissionActions;
}

type Signal = AbortSignal | undefined;
type Send = (missionId: string, signal: Signal) => Promise<OrganizationMissionMutationResponse>;
type Mutate = (send: (signal: Signal) => Promise<OrganizationMissionMutationResponse>) => Promise<void>;

function requireMission(mission: OrganizationMission | null): string {
  if (mission === null) throw new Error('No mission is open.');
  return mission.missionId;
}

function bindActions(
  access: OrganizationMissionAccess,
  scope: MissionTeamScope,
  mission: OrganizationMission | null,
  mutate: Mutate,
): TeamMissionActions {
  const { commands } = access;
  const onMission = (send: Send) => mutate((signal) => send(requireMission(mission), signal));
  return {
    createMission: (purpose) => mutate((signal) => commands.createMission(scope, { purpose }, signal)),
    closeMission: () => onMission((id, signal) => commands.closeMission(scope, id, signal)),
    publishPlan: (input) => onMission((id, signal) => commands.publishPlan(scope, id, input, signal)),
    startPlan: (revision) => onMission((id, signal) => commands.startPlan(scope, id, revision, signal)),
    recordSubmission: (input) => onMission((id, signal) => commands.recordSubmission(scope, id, input, signal)),
    recordVerdict: (input) => onMission((id, signal) => commands.recordVerdict(scope, id, input, signal)),
    recordCandidateResponse: (pid, response) =>
      onMission((id, signal) => commands.recordCandidateResponse(scope, id, pid, response, signal)),
    recordCandidateEvidence: (pid, input) =>
      onMission((id, signal) => commands.recordCandidateEvidence(scope, id, pid, input, signal)),
    evaluate: (input) => onMission((id, signal) => commands.evaluateDisposition(scope, id, input, signal)),
    replan: (input) => onMission((id, signal) => commands.replan(scope, id, input, signal)),
  };
}

/** The focused/viewed mission if listed, else the open mission if there is one. */
function missionToShow(list: OrganizationMissionList, viewing: string | null): string | null {
  if (viewing !== null) {
    const target = viewing.toLowerCase();
    const matched = list.missions.find((summary) => summary.missionId.toLowerCase() === target);
    if (matched !== undefined) return matched.missionId;
  }
  const open = list.missions.find((summary) => summary.state === 'OPEN');
  return open?.missionId ?? null;
}

interface TeamMissionData {
  readonly overview: OrganizationMissionList | null;
  readonly mission: OrganizationMission | null;
  readonly loading: boolean;
  readonly failure: { readonly cause: unknown } | null;
  readonly changed: boolean;
  readonly refresh: () => Promise<void>;
  readonly viewMission: (missionId: string | null) => void;
  readonly mutate: Mutate;
}

function useTeamMissionData(
  access: OrganizationMissionAccess,
  scope: MissionTeamScope,
  focus?: TeamMissionFocus | null,
): TeamMissionData {
  const [overview, setOverview] = useState<OrganizationMissionList | null>(null);
  const [mission, setMission] = useState<OrganizationMission | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ readonly cause: unknown } | null>(null);
  const [changed, setChanged] = useState(false);
  const focusRef = useRef<string | null>(focus?.missionId ?? null);
  const appliedFocusNonceRef = useRef<number | null>(focus?.nonce ?? null);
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
      const list = await reader.listOrganizationMissions(organizationId, teamId, controller.signal);
      const focus = missionToShow(list, focusRef.current);
      const next =
        focus !== null ? await reader.getOrganizationMission(organizationId, teamId, focus, controller.signal) : null;
      if (controller.signal.aborted) return;
      focusRef.current = next?.missionId ?? null;
      setOverview(list);
      setMission(next);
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
    if (focus !== null && focus !== undefined && appliedFocusNonceRef.current !== focus.nonce) {
      appliedFocusNonceRef.current = focus.nonce;
      focusRef.current = focus.missionId;
      void refresh();
    }
  }, [focus, refresh]);

  useEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    return () => {
      lifetime.abort();
      loadRef.current?.abort();
    };
  }, []);

  const mutate: Mutate = async (send) => {
    const signal = lifetimeRef.current?.signal;
    setChanged(false);
    let response: OrganizationMissionMutationResponse;
    try {
      response = await send(signal);
    } catch (error: unknown) {
      if (isMissionDriftFailure(error)) {
        await refresh();
        setChanged(true);
      }
      throw error;
    }
    // A load that started before this change would show the mission as it was.
    loadRef.current?.abort();
    focusRef.current = response.mission.missionId;
    setMission(response.mission);
    applyTeamLeadership(teamId, response.leadership);
    const list = await reader.listOrganizationMissions(organizationId, teamId, signal).catch(() => null);
    setOverview((previous) => list ?? (previous === null ? null : { ...previous, leadership: response.leadership }));
  };

  const viewMission = (missionId: string | null): void => {
    focusRef.current = missionId;
    if (missionId === null) setMission(null);
    else void refresh();
  };

  return { overview, mission, loading, failure, changed, refresh, viewMission, mutate };
}

/**
 * Missions of one team. The view loads them on entering and on the screen's Refresh; every mutation reloads
 * the history; no polling. Each mutation response replaces the mission and the leadership; nothing is
 * applied optimistically. A failure meaning the mission moved on reloads it and sets `changed`.
 */
export function useTeamMissions(
  access: OrganizationMissionAccess,
  scope: MissionTeamScope,
  focus?: TeamMissionFocus | null,
): TeamMissionsController {
  const data = useTeamMissionData(access, scope, focus);
  const { mutate, ...rest } = data;
  return { ...rest, actions: bindActions(access, scope, data.mission, mutate) };
}
