import type { TFunction } from 'i18next';
import type {
  ForgeCanonicalDagStatus,
  ForgeDagProgressResponse,
  ForgeDashboardDagNode,
} from '../../../api/types';
import type { DagNodeView, DagRunView } from '../../types/uiModels';
import type { DagNodeVerdictView, EffectiveDagNodeStatus } from '../DagStudioStageGraph';

export interface CanonicalSettlementVerdictView {
  readonly status: ForgeCanonicalDagStatus | 'stale';
  readonly label: string;
  readonly badgeClass: string;
}

type NodeLifecycleOrStatusMatch = 'cancelled' | 'failed' | 'blocked' | 'completed' | 'pending';

interface NodeVerdictSpec {
  readonly labelKey:
    | 'dag.verdict.verified'
    | 'dag.verdict.stopped'
    | 'dag.verdict.running'
    | 'dag.verdict.pending'
    | 'dag.verdict.blocked'
    | 'dag.verdict.failed'
    | 'dag.verdict.cancelled'
    | 'dag.verdict.unknown';
  readonly shortLabelKey:
    | 'dag.verdict.verifiedShort'
    | 'dag.verdict.stoppedShort'
    | 'dag.verdict.runningShort'
    | 'dag.verdict.pendingShort'
    | 'dag.verdict.blocked'
    | 'dag.verdict.failedShort'
    | 'dag.verdict.cancelledShort'
    | 'dag.verdict.unknownShort';
  readonly badgeClass: string;
  readonly dotClass: string;
  readonly accentVar: string;
}

const NODE_VERDICT_SPECS: Readonly<Record<EffectiveDagNodeStatus, NodeVerdictSpec>> = {
  verified: {
    labelKey: 'dag.verdict.verified',
    shortLabelKey: 'dag.verdict.verifiedShort',
    badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]',
    dotClass: 'bg-[var(--success)]',
    accentVar: 'var(--success)',
  },
  stopped: {
    labelKey: 'dag.verdict.stopped',
    shortLabelKey: 'dag.verdict.stoppedShort',
    badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    dotClass: 'bg-[var(--warning)]',
    accentVar: 'var(--warning)',
  },
  running: {
    labelKey: 'dag.verdict.running',
    shortLabelKey: 'dag.verdict.runningShort',
    badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]',
    dotClass: 'bg-[var(--link)]',
    accentVar: 'var(--link)',
  },
  pending: {
    labelKey: 'dag.verdict.pending',
    shortLabelKey: 'dag.verdict.pendingShort',
    badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
    dotClass: 'bg-[var(--border)]',
    accentVar: 'var(--muted-foreground)',
  },
  blocked: {
    labelKey: 'dag.verdict.blocked',
    shortLabelKey: 'dag.verdict.blocked',
    badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    dotClass: 'bg-[var(--warning)]',
    accentVar: 'var(--warning)',
  },
  failed: {
    labelKey: 'dag.verdict.failed',
    shortLabelKey: 'dag.verdict.failedShort',
    badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]',
    dotClass: 'bg-[var(--error)]',
    accentVar: 'var(--error)',
  },
  cancelled: {
    labelKey: 'dag.verdict.cancelled',
    shortLabelKey: 'dag.verdict.cancelledShort',
    badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]',
    dotClass: 'bg-[var(--error)]',
    accentVar: 'var(--error)',
  },
  unknown: {
    labelKey: 'dag.verdict.unknown',
    shortLabelKey: 'dag.verdict.unknownShort',
    badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
    dotClass: 'bg-[var(--muted-foreground)]',
    accentVar: 'var(--muted-foreground)',
  },
};

function matchesNodeLifecycleOrStatus(
  node: DagNodeView,
  target: NodeLifecycleOrStatusMatch,
): boolean {
  return node.lifecycle === target || node.status === target;
}

function isLinkedRunCompletedMember(
  node: DagNodeView,
  linkedDagRun: DagRunView | null | undefined,
): boolean {
  if (linkedDagRun === null || linkedDagRun === undefined) {
    return false;
  }
  if (linkedDagRun.state === 'SETTLED') {
    return true;
  }
  return linkedDagRun.members.some(
    (member) => member.memberId === node.nodeId && member.turnsUsed > 0,
  );
}

function resolveAuthoritativeNodeStatus(
  node: DagNodeView,
  authoritativeNode: ForgeDashboardDagNode | undefined,
  hasAuthoritativeProgress: boolean,
): EffectiveDagNodeStatus | null {
  if (authoritativeNode !== undefined) {
    return authoritativeNode.nodeRevision === node.revision
      ? authoritativeNode.status
      : 'unknown';
  }
  return hasAuthoritativeProgress ? 'unknown' : null;
}

function resolveUnverifiedNodeStatus(
  node: DagNodeView,
  isRunAborted: boolean,
  linkedDagRun: DagRunView | null | undefined,
): EffectiveDagNodeStatus {
  if (isRunAborted || matchesNodeLifecycleOrStatus(node, 'cancelled')) return 'cancelled';
  if (matchesNodeLifecycleOrStatus(node, 'failed')) return 'failed';
  if (matchesNodeLifecycleOrStatus(node, 'blocked')) return 'blocked';
  if (matchesNodeLifecycleOrStatus(node, 'completed')) {
    return isLinkedRunCompletedMember(node, linkedDagRun) ? 'verified' : 'unknown';
  }
  return matchesNodeLifecycleOrStatus(node, 'pending') ? 'pending' : 'running';
}

export function resolveEffectiveNodeStatus(
  node: DagNodeView,
  authoritativeNode: ForgeDashboardDagNode | undefined,
  hasAuthoritativeProgress: boolean,
  isRunAborted: boolean,
  linkedDagRun?: DagRunView | null,
): EffectiveDagNodeStatus {
  return (
    resolveAuthoritativeNodeStatus(node, authoritativeNode, hasAuthoritativeProgress) ??
    resolveUnverifiedNodeStatus(node, isRunAborted, linkedDagRun)
  );
}

export function humanNodeVerdict(
  t: TFunction,
  status: EffectiveDagNodeStatus,
  projected = false,
): DagNodeVerdictView {
  const spec = NODE_VERDICT_SPECS[status];
  if (status === 'verified' && projected) {
    return {
      status,
      label: t('dag.verdict.turnDone'),
      shortLabel: t('dag.verdict.turnDone'),
      badgeClass: spec.badgeClass,
      dotClass: spec.dotClass,
      accentVar: spec.accentVar,
    };
  }
  return {
    status,
    label: t(spec.labelKey),
    shortLabel: t(spec.shortLabelKey),
    badgeClass: spec.badgeClass,
    dotClass: spec.dotClass,
    accentVar: spec.accentVar,
  };
}

export function canonicalSettlementVerdict(
  t: TFunction,
  progress: ForgeDagProgressResponse | null | undefined,
  matchesCurrent: boolean,
): CanonicalSettlementVerdictView {
  if (!matchesCurrent || progress === null || progress === undefined) {
    return {
      status: 'unknown',
      label: t('dag.canonical.unknown'),
      badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
    };
  }
  if (progress.sourceState === 'stale') {
    return {
      status: 'stale',
      label: t('dag.canonical.stale'),
      badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    };
  }
  if (progress.sourceState === 'current' && progress.canonical.status === 'settled') {
    return {
      status: 'settled',
      label: t('dag.canonical.settled'),
      badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]',
    };
  }
  if (progress.sourceState === 'current' && progress.canonical.status === 'pending') {
    return {
      status: 'pending',
      label: t('dag.canonical.pending'),
      badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    };
  }
  return {
    status: 'unknown',
    label: t('dag.canonical.unknown'),
    badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
  };
}

export function extractNodeModelSubtitle(node: DagNodeView): string | null {
  for (const item of node.acceptance) {
    if (!item.startsWith('모델:')) continue;
    const value = item.slice('모델:'.length).trim();
    if (value.length > 0) {
      return value;
    }
  }
  return null;
}

const STREAM_BADGE_TEMPLATES: Readonly<
  Partial<
    Record<
      EffectiveDagNodeStatus,
      {
        readonly className: string;
        readonly key:
          | 'dag.streamBadge.verified'
          | 'dag.streamBadge.stopped'
          | 'dag.streamBadge.failed'
          | 'dag.streamBadge.live';
      }
    >
  >
> = {
  verified: {
    className: 'text-[11px] text-[var(--success)] font-medium tabular-nums',
    key: 'dag.streamBadge.verified',
  },
  stopped: {
    className: 'text-[11px] text-[var(--warning)] font-medium tabular-nums',
    key: 'dag.streamBadge.stopped',
  },
  failed: {
    className: 'text-[11px] text-[var(--error)] font-medium tabular-nums',
    key: 'dag.streamBadge.failed',
  },
  running: {
    className: 'text-[11px] text-[var(--link)] font-medium tabular-nums',
    key: 'dag.streamBadge.live',
  },
};

export function resolveStreamHeaderBadge(
  t: TFunction,
  status: EffectiveDagNodeStatus,
  isRunAborted: boolean,
  offset: number,
): { readonly className: string; readonly label: string } {
  const bytes = `0..${String(offset)}B`;
  if (status === 'verified' || status === 'stopped') {
    const spec = STREAM_BADGE_TEMPLATES[status];
    if (spec !== undefined) {
      return { className: spec.className, label: t(spec.key, { bytes }) };
    }
  }
  if (isRunAborted || status === 'cancelled') {
    return {
      className: 'text-[11px] text-[var(--error)] font-medium tabular-nums',
      label: t('dag.streamBadge.shutdown', { bytes }),
    };
  }
  const spec = STREAM_BADGE_TEMPLATES[status];
  if (spec !== undefined) {
    return { className: spec.className, label: t(spec.key, { bytes }) };
  }
  return {
    className: 'text-[11px] text-[var(--muted-foreground)]',
    label: humanNodeVerdict(t, status).label,
  };
}

export function emptyStreamPlaceholderText(t: TFunction, status: EffectiveDagNodeStatus): string {
  if (status === 'running') {
    return t('dag.emptyStream.running');
  }
  if (status === 'pending' || status === 'blocked') {
    return t('dag.emptyStream.pending');
  }
  return t('dag.emptyStream.ended');
}

export function resolveDagStreamStatusLabel(
  t: TFunction,
  isRunAborted: boolean,
  isPaused: boolean,
  fallback: string,
): string {
  if (isRunAborted) {
    return t('dag.streamStatus.aborted');
  }
  return isPaused ? t('dag.streamStatus.paused') : fallback;
}

export type DagElapsedLabelKey =
  | 'dag.studio.elapsedShutdownRequesting'
  | 'dag.studio.elapsedPaused'
  | 'dag.studio.elapsedRunning'
  | 'dag.studio.elapsedAborted'
  | 'dag.studio.elapsedCompleted'
  | 'dag.studio.elapsed';

export function resolveElapsedLabelKey(params: {
  readonly isShutdownRequesting: boolean;
  readonly isPaused: boolean;
  readonly isRunActive: boolean;
  readonly isRunAborted: boolean;
  readonly isFlowCompleted: boolean;
}): DagElapsedLabelKey {
  if (params.isShutdownRequesting) return 'dag.studio.elapsedShutdownRequesting';
  if (params.isPaused) return 'dag.studio.elapsedPaused';
  if (params.isRunActive) return 'dag.studio.elapsedRunning';
  if (params.isRunAborted) return 'dag.studio.elapsedAborted';
  return params.isFlowCompleted ? 'dag.studio.elapsedCompleted' : 'dag.studio.elapsed';
}
