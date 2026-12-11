import type { SituationBoardDrillDown } from '../../api/situationBoardTypes';

export interface SituationBoardDrillDownHandlers {
  readonly projectId: string;
  readonly onOpenDagRun: (dagRunId: string) => void;
  readonly onOpenDecisionInbox: () => void;
  readonly onOpenGovernance: (target: {
    readonly projectId: string;
    readonly teamId: string | null;
    readonly decisionId: string;
  }) => void;
  readonly onOpenMission: () => void;
  readonly onOpenDiscussion: (sessionId: string) => void;
  readonly onOpenSchedule: () => void;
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
      handlers.onOpenDecisionInbox();
      return;
    case 'GOVERNANCE':
      handlers.onOpenGovernance({
        projectId: handlers.projectId,
        teamId: drillDown.teamId,
        decisionId: drillDown.decisionId ?? '',
      });
      return;
    case 'MISSION':
      handlers.onOpenMission();
      return;
    case 'DISCUSSION':
      if (drillDown.discussionSessionId !== null) {
        handlers.onOpenDiscussion(drillDown.discussionSessionId);
      }
      return;
    case 'SCHEDULE':
      handlers.onOpenSchedule();
      return;
  }
}
