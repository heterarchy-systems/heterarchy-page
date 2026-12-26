import { dagRunSnapshotFilter } from '../../api/dagRunSnapshot';
import type { DagRun, DagRunEvent, DagRunMember } from '../../api/types';
import type {
  DagNodeView,
  DagRunEventView,
  DagRunMemberView,
  DagRunRoleKindValue,
  DagRunVerdictView,
} from '../types/uiModels';
import type {
  WorkbenchNodeModel,
  WorkbenchNodeStatusTone,
  WorkbenchRoleBucket,
  WorkbenchSilentCheck,
  WorkbenchStageColumn,
  WorkbenchStageKind,
  WorkbenchStatusKey,
  WorkbenchVerdictBanner,
} from './workbenchTypes';

export type BaseWorkbenchNode = Omit<WorkbenchNodeModel, 'receivedPrompts' | 'outgoingHandoffs'>;

const STAGE_ORDER: readonly WorkbenchStageKind[] = ['prep', 'execute', 'verify', 'synthesize'];

const ROLE_TO_BUCKET: Readonly<Record<DagRunRoleKindValue, WorkbenchRoleBucket>> = {
  RESEARCHER: 'RESEARCHER',
  COORDINATOR: 'COORDINATOR',
  WORKER: 'WORKER',
  HELPER: 'WORKER',
  REVIEWER: 'REVIEWER',
  VERIFIER: 'VERIFIER',
  MONITOR: 'VERIFIER',
  SYNTHESIZER: 'SYNTHESIZER',
};

const BUCKET_TO_STAGE: Readonly<Record<WorkbenchRoleBucket, WorkbenchStageKind>> = {
  RESEARCHER: 'prep',
  COORDINATOR: 'prep',
  WORKER: 'execute',
  REVIEWER: 'verify',
  VERIFIER: 'verify',
  SYNTHESIZER: 'synthesize',
};

const COMPLETED_STATUS_KEY: Readonly<Record<WorkbenchRoleBucket, WorkbenchStatusKey>> = {
  COORDINATOR: 'dag.workbench.statusDispatched',
  RESEARCHER: 'dag.workbench.statusResearched',
  WORKER: 'dag.workbench.statusChecked',
  REVIEWER: 'dag.workbench.statusAudited',
  VERIFIER: 'dag.workbench.statusVerified',
  SYNTHESIZER: 'dag.workbench.statusSynthesized',
};

const LIVE_MEMBER_STATUS: Readonly<
  Partial<
    Record<
      DagRunMemberView['memberState'],
      { readonly tone: WorkbenchNodeStatusTone; readonly key: WorkbenchStatusKey }
    >
  >
> = {
  WORKING: { tone: 'active', key: 'dag.workbench.statusRunning' },
  WAKE_QUEUED: { tone: 'active', key: 'dag.workbench.statusQueued' },
  KILLED: { tone: 'error', key: 'dag.workbench.statusFailed' },
  SUSPENDED_QUOTA: { tone: 'error', key: 'dag.workbench.statusFailed' },
};

export function shortDigest(raw: string | null | undefined, head = 12): string {
  if (raw === null || raw === undefined || raw.length === 0) return '—';
  return raw.length <= head ? raw : raw.slice(0, head);
}

function formatMinutesSeconds(totalSeconds: number, isKo: boolean): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.round(totalSeconds % 60);
  const mText = isKo ? `${String(mins)}분` : `${String(mins)}m`;
  return secs === 0 ? mText : `${mText} ${String(secs)}${isKo ? '초' : 's'}`;
}

export function formatDurationCompact(durationMs: number | null, locale: string): string | null {
  if (durationMs === null || !Number.isFinite(durationMs) || durationMs <= 0) return null;
  const isKo = locale.toLowerCase().startsWith('ko');
  const totalSeconds = durationMs / 1000;
  if (totalSeconds >= 60) return formatMinutesSeconds(totalSeconds, isKo);
  const val = totalSeconds < 10 ? totalSeconds.toFixed(1) : String(Math.round(totalSeconds));
  return isKo ? `${val}초` : `${val}s`;
}

function resolveFinishedStatus(
  roleBucket: WorkbenchRoleBucket,
  hasMarkdown: boolean,
): { readonly tone: WorkbenchNodeStatusTone; readonly key: WorkbenchStatusKey; readonly completed: boolean } {
  const key =
    roleBucket === 'WORKER' && hasMarkdown
      ? 'dag.workbench.statusReported'
      : COMPLETED_STATUS_KEY[roleBucket];
  return { tone: 'success', key, completed: true };
}

function isNodeCompleted(
  runState: DagRun['state'],
  memberState: DagRunMemberView['memberState'] | null,
  turnsUsed: number,
): boolean {
  return runState === 'SETTLED' || runState === 'CANDIDATE_READY' || memberState === 'STOPPED' || turnsUsed > 0;
}

function resolveStatusForNode(params: {
  readonly roleBucket: WorkbenchRoleBucket;
  readonly memberState: DagRunMemberView['memberState'] | null;
  readonly turnsUsed: number;
  readonly runState: DagRun['state'];
  readonly verdict: DagRunVerdictView | null;
  readonly hasMarkdown: boolean;
  readonly isBlueprint: boolean;
}): { readonly tone: WorkbenchNodeStatusTone; readonly key: WorkbenchStatusKey; readonly completed: boolean } {
  const { roleBucket, memberState, turnsUsed, runState, verdict, hasMarkdown, isBlueprint } = params;
  if (isBlueprint) return { tone: 'muted', key: 'dag.workbench.statusWaiting', completed: false };
  if (verdict !== null) {
    const accepted = verdict.outcome === 'ACCEPTED';
    return { tone: accepted ? 'success' : 'warning', key: accepted ? 'dag.workbench.statusAccepted' : 'dag.workbench.statusRejected', completed: accepted };
  }
  const live = memberState !== null ? LIVE_MEMBER_STATUS[memberState] : undefined;
  if (live !== undefined) return { ...live, completed: false };
  return isNodeCompleted(runState, memberState, turnsUsed)
    ? resolveFinishedStatus(roleBucket, hasMarkdown)
    : { tone: 'muted', key: 'dag.workbench.statusWaiting', completed: false };
}

function collectAuthoredBodies(
  memberId: string | null,
  cleanHandle: string,
  rawEvents: readonly DagRunEvent[],
  viewEvents: readonly DagRunEventView[],
): readonly string[] {
  if (rawEvents.length > 0) {
    return rawEvents
      .filter(
        (evt) =>
          (memberId !== null && evt.authorMemberId === memberId) ||
          evt.authorName.trim().toLowerCase().replace(/^@/, '') === cleanHandle,
      )
      .map((evt) => evt.body.trim())
      .filter((body) => body.length > 0);
  }
  return viewEvents
    .filter((evt) => evt.authorName.trim().toLowerCase().replace(/^@/, '') === cleanHandle)
    .map((evt) => evt.body.trim())
    .filter((body) => body.length > 0);
}

function resolveAuthorDeliverable(params: {
  readonly memberId: string | null;
  readonly handle: string;
  readonly rawEvents: readonly DagRunEvent[];
  readonly viewEvents: readonly DagRunEventView[];
  readonly verdict: DagRunVerdictView | null;
}): {
  readonly deliverableKind: 'markdown' | 'receipt';
  readonly deliverableMd: string;
  readonly verdictBanner: WorkbenchVerdictBanner | null;
} {
  const { memberId, handle, rawEvents, viewEvents, verdict } = params;
  const cleanHandle = handle.replace(/^@/, '').toLowerCase();
  const authoredBodies = collectAuthoredBodies(memberId, cleanHandle, rawEvents, viewEvents);
  const verdictBanner: WorkbenchVerdictBanner | null =
    verdict !== null
      ? { outcome: verdict.outcome, reviewedDiffDigestHex: verdict.reviewedDiffDigestHex, rationale: verdict.rationale }
      : null;

  if (verdict !== null && verdict.rationale.trim().length > 0) {
    return { deliverableKind: 'markdown', deliverableMd: verdict.rationale.trim(), verdictBanner };
  }
  if (authoredBodies.length > 0) {
    return { deliverableKind: 'markdown', deliverableMd: authoredBodies.join('\n\n---\n\n'), verdictBanner };
  }
  return { deliverableKind: 'receipt', deliverableMd: '', verdictBanner };
}

function buildSilentTurnChecks(params: {
  readonly snapshotId: string | null;
  readonly turnsUsed: number;
  readonly workspaceMode: string;
  readonly committedSeenSeq: number;
  readonly isZeroDiff: boolean;
}): readonly WorkbenchSilentCheck[] {
  const checks: WorkbenchSilentCheck[] = [];
  if (params.snapshotId !== null) {
    checks.push({
      key: 'dag.workbench.silentCheckSnapshot',
      params: { snapshot: shortDigest(params.snapshotId, 13), turns: Math.max(1, params.turnsUsed) },
    });
  }
  checks.push({ key: 'dag.workbench.silentCheckWorkspace', params: { mode: params.workspaceMode } });
  if (params.isZeroDiff) checks.push({ key: 'dag.workbench.silentCheckZeroDiff' });
  if (params.committedSeenSeq > 0) {
    checks.push({ key: 'dag.workbench.silentCheckWatermark', params: { seq: params.committedSeenSeq } });
  }
  checks.push({ key: 'dag.workbench.silentCheckNoDelta' });
  return checks;
}

function pickFirstString(
  a: string | null | undefined,
  b: string | null | undefined,
): string | null {
  return a ?? b ?? null;
}

function pickMemberMeta(member: DagRunMemberView, rawMember: DagRunMember | undefined): {
  readonly engine: string | null;
  readonly model: string | null;
  readonly reasoning: string | null;
  readonly durationMs: number | null;
  readonly snapshotId: string | null;
} {
  const pref = rawMember?.executionPreference;
  const elapsed =
    rawMember !== undefined && rawMember.updatedAtMs > rawMember.createdAtMs
      ? rawMember.updatedAtMs - rawMember.createdAtMs
      : null;
  return {
    engine: pickFirstString(member.cliEngine, pref?.cliEngine),
    model: pickFirstString(member.preferredModel, pref?.preferredModel),
    reasoning: pickFirstString(member.preferredReasoning, pref?.preferredReasoning),
    durationMs: elapsed,
    snapshotId: pickFirstString(member.latestSnapshotId, member.activeSnapshotId),
  };
}

function mapSingleMemberNode(params: {
  readonly run: DagRun;
  readonly member: DagRunMemberView;
  readonly rawMember: DagRunMember | undefined;
  readonly latestVerdict: DagRunVerdictView | null;
  readonly rawEvents: readonly DagRunEvent[];
  readonly viewEvents: readonly DagRunEventView[];
  readonly isZeroDiff: boolean;
}): BaseWorkbenchNode {
  const { run, member, rawMember, latestVerdict, rawEvents, viewEvents, isZeroDiff } = params;
  const roleBucket = ROLE_TO_BUCKET[member.roleKind];
  const handle = member.rosterName.startsWith('@') ? member.rosterName : `@${member.rosterName}`;
  const deliverable = resolveAuthorDeliverable({ memberId: member.memberId, handle, rawEvents, viewEvents, verdict: latestVerdict });
  const status = resolveStatusForNode({
    roleBucket,
    memberState: member.memberState,
    turnsUsed: member.turnsUsed,
    runState: run.state,
    verdict: latestVerdict,
    hasMarkdown: deliverable.deliverableKind === 'markdown',
    isBlueprint: false,
  });
  const meta = pickMemberMeta(member, rawMember);
  const snapshotFilter =
    member.snapshotFilter ?? (rawMember !== undefined ? dagRunSnapshotFilter(run, rawMember) : null);

  return {
    nodeId: member.memberId,
    memberId: member.memberId,
    handle,
    roleBucket,
    rawRoleKind: member.roleKind,
    stageKind: BUCKET_TO_STAGE[roleBucket],
    subtitle: '',
    ...meta,
    workspaceId: run.workspaceId,
    snapshotFilter,
    modelLabel: member.modelLabel,
    workspaceMode: member.workspaceMode,
    statusTone: status.tone,
    statusKey: status.key,
    completed: status.completed,
    turnsUsed: member.turnsUsed,
    ...deliverable,
    silentChecks: buildSilentTurnChecks({
      snapshotId: meta.snapshotId,
      turnsUsed: member.turnsUsed,
      workspaceMode: member.workspaceMode,
      committedSeenSeq: member.committedSeenSeq,
      isZeroDiff,
    }),
    usageReceipt: member.usageReceipt ?? null,
    writeFiles: [],
    acceptance: [],
  };
}

export function buildNodesFromMemberViews(params: {
  readonly run: DagRun;
  readonly members: readonly DagRunMemberView[];
  readonly inspectedMembers: readonly DagRunMember[];
  readonly verdicts: readonly DagRunVerdictView[];
  readonly rawEvents: readonly DagRunEvent[];
  readonly viewEvents: readonly DagRunEventView[];
}): readonly BaseWorkbenchNode[] {
  const inspectedById = new Map<string, DagRunMember>(
    params.inspectedMembers.map((m) => [m.memberId, m]),
  );
  const isZeroDiff =
    params.run.convergedCommitOid !== null &&
    params.run.baselineCommitOid === params.run.convergedCommitOid;

  return params.members.map((member) =>
    mapSingleMemberNode({
      run: params.run,
      member,
      rawMember: inspectedById.get(member.memberId),
      latestVerdict: params.verdicts.filter((v) => v.verifierMemberId === member.memberId).at(-1) ?? null,
      rawEvents: params.rawEvents,
      viewEvents: params.viewEvents,
      isZeroDiff,
    }),
  );
}

export function buildNodesFromDagViews(params: {
  readonly runState: DagRun['state'];
  readonly dagNodes: readonly DagNodeView[];
  readonly rawEvents: readonly DagRunEvent[];
  readonly viewEvents: readonly DagRunEventView[];
  readonly isBlueprint: boolean;
}): readonly BaseWorkbenchNode[] {
  return params.dagNodes.map((node) => {
    const rawRole = node.roleKind ?? 'WORKER';
    const roleBucket = ROLE_TO_BUCKET[rawRole];
    const turnsUsed = node.evidenceCount ?? 0;
    const handle = node.title.startsWith('@') ? (node.title.split(' · ')[0] ?? node.title) : `@${node.nodeId}`;
    const deliverable = resolveAuthorDeliverable({
      memberId: null,
      handle,
      rawEvents: params.rawEvents,
      viewEvents: params.viewEvents,
      verdict: null,
    });
    const status = resolveStatusForNode({
      roleBucket,
      memberState: null,
      turnsUsed,
      runState: params.runState,
      verdict: null,
      hasMarkdown: deliverable.deliverableKind === 'markdown',
      isBlueprint: params.isBlueprint,
    });
    return {
      nodeId: node.nodeId,
      memberId: null,
      handle,
      roleBucket,
      rawRoleKind: rawRole,
      stageKind: BUCKET_TO_STAGE[roleBucket],
      subtitle: node.objective,
      engine: null,
      model: null,
      reasoning: null,
      modelLabel: node.acceptance[0] ?? 'auto',
      workspaceMode: 'INHERIT',
      statusTone: status.tone,
      statusKey: status.key,
      completed: status.completed,
      turnsUsed,
      durationMs: null,
      snapshotId: node.snapshotId,
      deliverableKind: deliverable.deliverableKind,
      deliverableMd: deliverable.deliverableMd,
      verdictBanner: null,
      silentChecks: buildSilentTurnChecks({
        snapshotId: node.snapshotId,
        turnsUsed,
        workspaceMode: 'INHERIT',
        committedSeenSeq: 0,
        isZeroDiff: false,
      }),
      usageReceipt: node.usageReceipt ?? null,
      writeFiles: node.writeFiles ?? [],
      acceptance: node.acceptance,
    };
  });
}

export function buildStageColumns(
  nodes: readonly WorkbenchNodeModel[],
  requiredQuorum: number,
): readonly WorkbenchStageColumn[] {
  const columns: WorkbenchStageColumn[] = [];
  let stageNumber = 0;
  for (const stageKind of STAGE_ORDER) {
    const stageNodes = nodes.filter((node) => node.stageKind === stageKind);
    if (stageNodes.length === 0) continue;
    stageNumber += 1;
    const isVerify = stageKind === 'verify';
    columns.push({
      stageKind,
      stageNumber,
      nodes: stageNodes,
      quorumMet: isVerify ? stageNodes.filter((n) => n.verdictBanner?.outcome === 'ACCEPTED').length : 0,
      quorumRequired: isVerify ? requiredQuorum : 0,
    });
  }
  return columns;
}
