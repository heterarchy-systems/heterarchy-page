import type { DiscussionCompactionItem } from '../../api/types';
import type { DiscussionSessionSnapshot } from '../center/DiscussionRoom';
import type { DiscussionParticipantRole } from '../center/runDiscussion';

export type DiscussionRightTabId = 'issues' | 'compaction' | 'artifacts';

export function resolveDiscussionCompactionState(
  compactions?: readonly DiscussionCompactionItem[],
): readonly DiscussionCompactionItem[] {
  return compactions ?? [];
}

export function formatKiB(bytes: number): string {
  const kib = bytes / 1024;
  if (kib >= 100 || Number.isInteger(kib)) {
    return `${String(Math.round(kib))} KiB`;
  }
  return `${kib.toFixed(1)} KiB`;
}

export function budgetBarColorClass(percent: number): string {
  if (percent >= 95) {
    return 'bg-[var(--error)]';
  }
  if (percent >= 80) {
    return 'bg-[var(--warning)]';
  }
  return 'bg-[var(--link)]';
}

const DISCUSSION_SESSION_STATUS_LABEL_KEY = {
  running: 'discussionOutcome.sessionStatus.running',
  completed: 'discussionOutcome.sessionStatus.completed',
  partial: 'discussionOutcome.sessionStatus.partial',
  unavailable: 'discussionOutcome.sessionStatus.unavailable',
} as const satisfies Readonly<Record<DiscussionSessionSnapshot['status'], string>>;

/** i18n key for a discussion session status badge; the rendering component translates it. */
export function discussionSessionStatusLabelKey(
  status: DiscussionSessionSnapshot['status'],
): (typeof DISCUSSION_SESSION_STATUS_LABEL_KEY)[DiscussionSessionSnapshot['status']] {
  return DISCUSSION_SESSION_STATUS_LABEL_KEY[status];
}

export function discussionRoleDotColorClass(role: DiscussionParticipantRole): string {
  switch (role) {
    case 'a':
      return 'bg-[var(--warning)]';
    case 'b':
      return 'bg-[var(--success)]';
    case 'c':
      return 'bg-[var(--debate-sky-accent)]';
    case 'd':
      return 'bg-[var(--debate-rose-accent)]';
    case 'e':
      return 'bg-[var(--debate-amber-accent)]';
    case 'moderator':
      return 'bg-[var(--link)]';
  }
}

export function formatCitationRangeBadgeLabel(
  startLine: number | null,
  endLine: number | null,
): string | null {
  if (startLine === null) {
    return null;
  }
  if (endLine !== null && endLine > startLine) {
    return `L${String(startLine)}-${String(endLine)}`;
  }
  return `L${String(startLine)}`;
}

export function resolveDiscussionChromeState(input: {
  readonly centerView: string;
  readonly workspacePaneOpen: boolean;
}): {
  readonly workspacePaneOpen: boolean;
  readonly workspaceToggleLabel: string | undefined;
  readonly workspaceBadgeCount: number | undefined;
  readonly hideWorkspaceToggle: boolean;
} {
  if (input.centerView === 'discussion') {
    return {
      workspacePaneOpen: false,
      workspaceToggleLabel: undefined,
      workspaceBadgeCount: undefined,
      hideWorkspaceToggle: true,
    };
  }
  return {
    workspacePaneOpen: input.workspacePaneOpen,
    workspaceToggleLabel: undefined,
    workspaceBadgeCount: undefined,
    hideWorkspaceToggle: false,
  };
}
