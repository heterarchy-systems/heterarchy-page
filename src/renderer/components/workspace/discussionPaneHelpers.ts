import type { DiscussionCompactionItem } from '../../api/types';
import type { DiscussionSessionSnapshot } from '../center/DiscussionRoom';
import {
  deriveClientFallbackCompactions,
  type DiscussionParticipantRole,
  type DiscussionTurn,
} from '../center/runDiscussion';

export interface ResolvedCompactionState {
  readonly compactions: readonly DiscussionCompactionItem[];
  readonly usingClientFallback: boolean;
}

export function resolveDiscussionCompactionState(
  goal: string,
  turns: readonly DiscussionTurn[],
  compactions?: readonly DiscussionCompactionItem[],
): ResolvedCompactionState {
  if (compactions !== undefined && compactions.length > 0) {
    return { compactions, usingClientFallback: false };
  }
  const fallback = deriveClientFallbackCompactions(goal, turns);
  return { compactions: fallback, usingClientFallback: fallback.length > 0 };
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
  readonly hasActiveDiscussionSession: boolean;
  readonly discussionPaneOpen: boolean;
  readonly workspacePaneOpen: boolean;
  readonly activeDiscussionCompactionCount: number;
}): {
  readonly showOuterDiscussionPane: boolean;
  readonly workspacePaneOpen: boolean;
  readonly workspaceToggleLabel: string | undefined;
  readonly workspaceBadgeCount: number | undefined;
  readonly hideWorkspaceToggle: boolean;
} {
  if (input.centerView === 'discussion') {
    return {
      showOuterDiscussionPane: false,
      workspacePaneOpen: false,
      workspaceToggleLabel: undefined,
      workspaceBadgeCount: undefined,
      hideWorkspaceToggle: true,
    };
  }
  return {
    showOuterDiscussionPane: false,
    workspacePaneOpen: input.workspacePaneOpen,
    workspaceToggleLabel: undefined,
    workspaceBadgeCount: undefined,
    hideWorkspaceToggle: false,
  };
}
