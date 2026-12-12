import type { GovernanceDeepLinkTarget } from '../../app/ownerDecisionInboxState';
import type { SituationBoardDrillDown } from '../../api/situationBoardTypes';

export interface SituationBoardMissionTarget {
  readonly projectId: string;
  readonly organizationId: string;
  readonly teamId: string;
  readonly missionId: string;
}

export interface SituationBoardDrillDownHandlers {
  readonly projectId: string;
  readonly onOpenDagRun: (dagRunId: string) => void;
  readonly onOpenDecisionInbox: (organizationId: string, decisionId: string) => void;
  readonly onOpenGovernance: (target: GovernanceDeepLinkTarget) => void;
  readonly onOpenMission: (target: SituationBoardMissionTarget) => void;
  readonly onOpenDiscussion: (sessionId: string) => void;
  readonly onOpenSchedule: (scheduleId: string) => void;
}

export function dispatchSituationBoardDrillDown(
  drillDown: SituationBoardDrillDown,
  handlers: SituationBoardDrillDownHandlers,
): void {
  switch (drillDown.target) {
    case 'DAG_RUN':
      if (drillDown.dagRunId !== null) {
        handlers.onOpenDagRun(drillDown.dagRunId);
      }
      return;
    case 'DECISION_INBOX':
      if (drillDown.organizationId !== null && drillDown.decisionId !== null) {
        handlers.onOpenDecisionInbox(drillDown.organizationId, drillDown.decisionId);
      }
      return;
    case 'GOVERNANCE':
      handlers.onOpenGovernance({
        projectId: handlers.projectId,
        teamId: drillDown.teamId,
        decisionId: drillDown.decisionId,
      });
      return;
    case 'MISSION':
      if (
        drillDown.organizationId !== null &&
        drillDown.teamId !== null &&
        drillDown.missionId !== null
      ) {
        handlers.onOpenMission({
          projectId: handlers.projectId,
          organizationId: drillDown.organizationId,
          teamId: drillDown.teamId,
          missionId: drillDown.missionId,
        });
      }
      return;
    case 'DISCUSSION':
      if (drillDown.discussionSessionId !== null) {
        handlers.onOpenDiscussion(drillDown.discussionSessionId);
      }
      return;
    case 'SCHEDULE':
      if (drillDown.scheduleId !== null) handlers.onOpenSchedule(drillDown.scheduleId);
      return;
  }
}
