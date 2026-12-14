import type { ConsoleProjectItem } from '../api/types';
import type { OpenProjectRunOptions } from './useProjectRun';
import type { AppNotificationItem } from '../stores/notificationCenterStore';
import {
  resolveNotificationJumpTarget,
  type ResolvedNotificationJumpTarget,
} from '../stores/notificationTriageModel';

export interface NotificationDeepLinkHandlers {
  readonly projects: readonly ConsoleProjectItem[];
  readonly selectedProjectId: string | null;
  readonly fallbackWorkspaceId?: string | null | undefined;
  readonly onSelectProject: (projectId: string) => void;
  readonly onOpenDagRun: (
    runId: string,
    workspaceId: string,
    options?: OpenProjectRunOptions,
  ) => void;
  readonly onOpenDiscussionOrSession: (sessionId: string, targetTurnSeq?: number) => void;
  readonly onOpenSchedule: (scheduleId: string | null) => void;
  readonly onOpenInbox: () => void;
  readonly onOpenHome: () => void;
}

function findMatchingProject(
  target: ResolvedNotificationJumpTarget,
  projects: readonly ConsoleProjectItem[],
): ConsoleProjectItem | undefined {
  if (target.projectId !== null) {
    const byProject = projects.find(
      (project) => project.projectId.toLowerCase() === target.projectId?.toLowerCase(),
    );
    if (byProject !== undefined) {
      return byProject;
    }
  }
  if (target.workspaceId !== null) {
    return projects.find(
      (project) => project.workspaceId.toLowerCase() === target.workspaceId?.toLowerCase(),
    );
  }
  return undefined;
}

function stripRunPrefix(raw: string): string {
  if (raw.startsWith('dag-run-')) {
    return raw.slice('dag-run-'.length);
  }
  if (raw.startsWith('exec-')) {
    return raw.slice('exec-'.length);
  }
  return raw;
}

function dispatchNotificationMode(
  target: ResolvedNotificationJumpTarget,
  resolvedWorkspaceId: string | null,
  matchedProjectId: string | null,
  afterProjectSwitch: boolean,
  handlers: NotificationDeepLinkHandlers,
): boolean {
  const sequence = target.eventSeq ?? undefined;
  switch (target.mode) {
    case 'inbox':
      handlers.onOpenInbox();
      return true;
    case 'home':
      handlers.onOpenHome();
      return true;
    case 'scheduled':
      handlers.onOpenSchedule(target.entityId ?? target.sessionId);
      return true;
    case 'executions': {
      const candidate = target.entityId ?? target.sessionId;
      if (candidate === null || resolvedWorkspaceId === null) {
        return false;
      }
      handlers.onOpenDagRun(stripRunPrefix(candidate), resolvedWorkspaceId, {
        targetNodeId: target.nodeId,
        expectedProjectId: matchedProjectId,
        afterProjectSwitch,
      });
      return true;
    }
    case 'discussion':
    case 'chat': {
      const sessionId = target.sessionId ?? target.entityId;
      if (sessionId === null) {
        return false;
      }
      handlers.onOpenDiscussionOrSession(sessionId, sequence);
      return true;
    }
  }
}

export function dispatchNotificationDeepLink(
  item: AppNotificationItem,
  handlers: NotificationDeepLinkHandlers,
): boolean {
  const target = resolveNotificationJumpTarget(item);
  if (target === null) {
    return false;
  }

  const matchedProject = findMatchingProject(target, handlers.projects);
  const switchedProject =
    matchedProject !== undefined && matchedProject.projectId !== handlers.selectedProjectId;
  if (switchedProject) {
    handlers.onSelectProject(matchedProject.projectId);
  }

  const resolvedWorkspaceId =
    matchedProject?.workspaceId ?? target.workspaceId ?? handlers.fallbackWorkspaceId ?? null;
  return dispatchNotificationMode(
    target,
    resolvedWorkspaceId,
    matchedProject?.projectId ?? null,
    switchedProject,
    handlers,
  );
}
