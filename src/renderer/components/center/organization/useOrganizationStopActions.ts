import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isDagRunOpenState } from '../../../../shared/executionContracts';
import { DEFAULT_GATEWAY_URL } from '../../../../shared/ipc';
import type { NativeOrganizationLedger } from '../../../api/nativeOrganizationTypes';
import {
  stopEntireOrganization,
  stopOrganizationTeam,
} from '../../../api/organizationControlClient';
import type { ScheduledJobItem } from '../../../api/types';
import { describeOrganizationError, isRetiredTeam } from '../organizationLedgerUi';
import type {
  OrganizationCollaborationGraph,
  TeamActiveTaskSummary,
  TeamFolderActivityProjection,
} from './organizationViewContracts';

export interface OrganizationStopFeedback {
  readonly tone: 'success' | 'error';
  readonly message: string;
}

export interface OrganizationStopController {
  readonly stoppingTeamId: string | null;
  readonly stopAllOpen: boolean;
  readonly stopAllBusy: boolean;
  readonly stopAllError: string | null;
  readonly feedback: OrganizationStopFeedback | null;
  readonly requestStopTeam: (teamId: string) => void;
  readonly openStopAll: () => void;
  readonly closeStopAll: () => void;
  readonly confirmStopAll: () => void;
  readonly dismissFeedback: () => void;
}

export interface OrganizationStopTargetCounts {
  readonly runs: number;
  readonly schedules: number;
}

/** True when a team has any open/in-flight DAG run (`ACTIVE`, `CONVERGING`, `REPLAN_REQUESTED`, `HUMAN_REVIEW`). */
export function hasOpenTeamRun(activity: TeamFolderActivityProjection | undefined): boolean {
  if (activity === undefined) return false;
  if (activity.status === 'working' || activity.status === 'review') return true;
  if (activity.currentTask !== null && isDagRunOpenState(activity.currentTask.runState)) {
    return true;
  }
  return activity.recentTasks.some((task) => isDagRunOpenState(task.runState));
}

export function hasOwnedOpenTeamRun(
  activity: TeamFolderActivityProjection | undefined,
  teamId: string,
): boolean {
  if (activity === undefined) return false;
  const isOwnedOpenTask = (task: TeamActiveTaskSummary): boolean =>
    task.ownerTeamId === teamId && isDagRunOpenState(task.runState);
  if (activity.currentTask !== null && isOwnedOpenTask(activity.currentTask)) return true;
  return activity.recentTasks.some(isOwnedOpenTask);
}

/** Count unique open run ids and active schedules inside the Orchestration owner scope. */
export function countOwnedOrganizationStopTargets(params: {
  readonly ledger: NativeOrganizationLedger;
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly graph: OrganizationCollaborationGraph;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
}): OrganizationStopTargetCounts {
  const { ledger, teamsById, graph, schedules } = params;
  const organizationId = ledger.organization.organizationId;
  const teamIds = new Set(ledger.teams.map((entry) => entry.team.teamId));
  const runIds = new Set<string>();
  const includeOwnedOpenRun = (run: TeamActiveTaskSummary): void => {
    const isOrganizationOwner = run.ownerOrganizationId === organizationId;
    const isTeamOwner = run.ownerTeamId !== null && run.ownerTeamId !== undefined && teamIds.has(run.ownerTeamId);
    if ((isOrganizationOwner || isTeamOwner) && isDagRunOpenState(run.runState)) {
      runIds.add(run.dagRunId);
    }
  };
  for (const entry of ledger.teams) {
    const activity = teamsById.get(entry.team.teamId);
    if (activity === undefined) continue;
    if (activity.currentTask !== null) includeOwnedOpenRun(activity.currentTask);
    for (const task of activity.recentTasks) includeOwnedOpenRun(task);
  }
  for (const run of graph.availableRuns) includeOwnedOpenRun(run);
  if (
    runIds.size === 0 &&
    graph.activeCollabSession !== undefined &&
    graph.activeCollabSession !== null &&
    (graph.activeCollabSession.state === 'PLANNING' ||
      graph.activeCollabSession.state === 'ACTIVE' ||
      graph.activeCollabSession.state === 'HUMAN_REVIEW')
  ) {
    runIds.add(graph.activeCollabSession.collabSessionId);
  }
  const scheduleCount = schedules?.filter((job) =>
    job.enabled && (
      job.organizationId === organizationId ||
      (job.teamId !== null && teamIds.has(job.teamId))
    ),
  ).length ?? 0;
  return { runs: runIds.size, schedules: scheduleCount };
}

export function hasActiveOrganizationTeams(ledger: NativeOrganizationLedger): boolean {
  return ledger.teams.some((entry) => !isRetiredTeam(entry));
}

/** Manages team-level stop and organization-wide emergency stop actions with immediate live refresh. */
export function useOrganizationStopActions(params: {
  readonly gatewayUrl?: string | undefined;
  readonly organizationId: string;
  readonly readOnly: boolean;
  readonly onAfterStop: (() => void) | undefined;
}): OrganizationStopController {
  const { gatewayUrl = DEFAULT_GATEWAY_URL, organizationId, readOnly, onAfterStop } = params;
  const { t } = useTranslation();
  const [stoppingTeamId, setStoppingTeamId] = useState<string | null>(null);
  const [stopAllOpen, setStopAllOpen] = useState(false);
  const [stopAllBusy, setStopAllBusy] = useState(false);
  const [stopAllError, setStopAllError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<OrganizationStopFeedback | null>(null);

  const requestStopTeam = useCallback(
    (teamId: string): void => {
      if (readOnly || stoppingTeamId !== null || stopAllBusy) return;
      setStoppingTeamId(teamId);
      setFeedback(null);
      void stopOrganizationTeam(gatewayUrl, organizationId, teamId, false)
        .then((res) => {
          const abortedCount = res.aborted_dag_run_ids.length;
          setFeedback({
            tone: abortedCount === 0 ? 'error' : 'success',
            message: abortedCount === 0
              ? t('organization.stop.noTargets')
              : t('organization.stop.teamStopped', { count: abortedCount }),
          });
          onAfterStop?.();
        })
        .catch((err: unknown) => {
          setFeedback({ tone: 'error', message: describeOrganizationError(t, err) });
        })
        .finally(() => {
          setStoppingTeamId(null);
        });
    },
    [gatewayUrl, organizationId, readOnly, stoppingTeamId, stopAllBusy, onAfterStop, t],
  );

  const openStopAll = useCallback((): void => {
    if (readOnly || stopAllBusy) return;
    setStopAllError(null);
    setStopAllOpen(true);
  }, [readOnly, stopAllBusy]);

  const closeStopAll = useCallback((): void => {
    if (stopAllBusy) return;
    setStopAllError(null);
    setStopAllOpen(false);
  }, [stopAllBusy]);

  const confirmStopAll = useCallback((): void => {
    if (readOnly || stopAllBusy) return;
    setStopAllBusy(true);
    setStopAllError(null);
    void stopEntireOrganization(gatewayUrl, organizationId, true)
      .then((res) => {
        const abortedCount = res.aborted_dag_run_ids.length;
        const pausedCount = res.paused_schedule_ids.length;
        if (abortedCount === 0 && pausedCount === 0) {
          setStopAllError(t('organization.stop.noTargets'));
          onAfterStop?.();
          return;
        }
        setStopAllOpen(false);
        setFeedback({
          tone: 'success',
          message: t('organization.stop.organizationStopped', {
            runs: abortedCount,
            schedules: pausedCount,
          }),
        });
        onAfterStop?.();
      })
      .catch((err: unknown) => {
        setStopAllError(describeOrganizationError(t, err));
      })
      .finally(() => {
        setStopAllBusy(false);
      });
  }, [gatewayUrl, organizationId, readOnly, stopAllBusy, onAfterStop, t]);

  const dismissFeedback = useCallback((): void => {
    setFeedback(null);
  }, []);

  return {
    stoppingTeamId,
    stopAllOpen,
    stopAllBusy,
    stopAllError,
    feedback,
    requestStopTeam,
    openStopAll,
    closeStopAll,
    confirmStopAll,
    dismissFeedback,
  };
}
