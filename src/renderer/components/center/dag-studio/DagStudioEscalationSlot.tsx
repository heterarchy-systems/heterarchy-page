import type { ReactElement } from 'react';
import type { ConsoleDagRunConvergenceResponse } from '../../../api/types';
import { DagWorkbenchEscalationBanner } from '../../executions/DagWorkbenchEscalationBanner';
import { collectRunLevelHoldAlerts, shouldRenderEscalationBanner } from '../../executions/workbenchModel';
import type { WorkbenchModel } from '../../executions/workbenchTypes';
import type { DagRunView } from '../../types/uiModels';

export interface DagStudioEscalationSlotProps {
  readonly embeddedInExecutions: boolean;
  readonly linkedDagRun: DagRunView | null;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
  readonly online?: boolean | undefined;
  readonly onResumeRun?: ((workspaceId: string, dagRunId: string, signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onAbortRun?: ((workspaceId: string, dagRunId: string, signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
}

function buildStudioEscalationModel(
  run: DagRunView,
  convergenceProjection: ConsoleDagRunConvergenceResponse | null,
): WorkbenchModel {
  const activeEscalation = run.activeEscalation ?? null;
  const runLevelAlerts = collectRunLevelHoldAlerts(run.events);
  const rounds = convergenceProjection?.rounds ?? run.convergenceRounds ?? [];
  const hasCircuitTrip = rounds.some(
    (round) => round.circuitTrippedKind !== null && round.circuitTrippedKind !== 'NONE',
  );
  return {
    isBlueprint: false,
    runId: run.dagRunId,
    workspaceId: run.workspaceId,
    title: run.title,
    state: run.state,
    completedCount: 0,
    totalNodes: 0,
    totalTurnsUsed: run.totalTurnsUsed,
    maxTotalTurns: run.maxTotalTurns,
    durationMs: null,
    baselineCommitOid: null,
    baselineTreeBlake3Hex: null,
    convergedCommitOid: run.convergedCommitOid,
    convergedTreeBlake3Hex: run.convergedTreeBlake3Hex,
    convergedDiffDigestHex: run.convergedDiffDigestHex,
    createdAtMs: run.timestampMs ?? 0,
    updatedAtMs: run.endedAtMs ?? run.timestampMs ?? 0,
    hasLoopChrome:
      rounds.length > 0 ||
      (convergenceProjection?.convergenceLoop !== null &&
        convergenceProjection?.convergenceLoop !== undefined),
    loopSpec: convergenceProjection?.convergenceLoop ?? run.convergenceLoop ?? null,
    rounds,
    isEscalated: run.state === 'HUMAN_REVIEW' || activeEscalation !== null || hasCircuitTrip,
    activeEscalation,
    settlementMode: run.settlementMode ?? null,
    settlementQuality: run.settlementQuality ?? null,
    runLevelAlerts,
    hasFeedbackEdge: false,
    stages: [],
    nodes: [],
    edges: [],
    fallbackEvents: [],
  };
}

export function DagStudioEscalationSlot(
  props: DagStudioEscalationSlotProps,
): ReactElement | null {
  if (props.embeddedInExecutions || props.linkedDagRun === null) {
    return null;
  }
  const run = props.linkedDagRun;
  const model = buildStudioEscalationModel(run, props.convergenceProjection);
  if (!shouldRenderEscalationBanner(model)) {
    return null;
  }
  return (
    <DagWorkbenchEscalationBanner
      model={model}
      online={props.online}
      onResumeRun={
        props.onResumeRun !== undefined
          ? (signal) => props.onResumeRun?.(run.workspaceId, run.dagRunId, signal) ?? Promise.resolve()
          : undefined
      }
      onAbortRun={
        props.onAbortRun !== undefined
          ? (signal) => props.onAbortRun?.(run.workspaceId, run.dagRunId, signal) ?? Promise.resolve()
          : undefined
      }
      onOpenDecisionInbox={props.onOpenDecisionInbox}
    />
  );
}
